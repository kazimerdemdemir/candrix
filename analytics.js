/* Candrix analytics: pure functions shared by the browser and Node's tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CandrixAnalytics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function period(n) {
    if (!Number.isInteger(n) || n < 1) throw new RangeError('Invalid period');
  }
  function sma(values, n) {
    period(n);
    const result = Array(values.length).fill(null);
    let sum = 0;
    values.forEach((v, i) => {
      sum += v;
      if (i >= n) sum -= values[i - n];
      if (i >= n - 1) result[i] = sum / n;
    });
    return result;
  }
  function ema(values, n) {
    period(n);
    const result = Array(values.length).fill(null);
    if (values.length < n) return result;
    let last = values.slice(0, n).reduce((a, b) => a + b, 0) / n;
    result[n - 1] = last;
    for (let i = n; i < values.length; i++) {
      last += (values[i] - last) * 2 / (n + 1);
      result[i] = last;
    }
    return result;
  }
  function rsi(values, n = 14) {
    period(n);
    const result = Array(values.length).fill(null);
    let gain = 0, loss = 0;
    const score = () => gain === 0 && loss === 0 ? 50 : loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    for (let i = 1; i < values.length; i++) {
      const diff = values[i] - values[i - 1], up = Math.max(diff, 0), down = Math.max(-diff, 0);
      if (i <= n) {
        gain += up; loss += down;
        if (i === n) { gain /= n; loss /= n; result[i] = score(); }
      } else {
        gain = (gain * (n - 1) + up) / n;
        loss = (loss * (n - 1) + down) / n;
        result[i] = score();
      }
    }
    return result;
  }
  function bollinger(values, n = 20, factor = 2) {
    const mid = sma(values, n), upper = [], lower = [];
    mid.forEach((value, i) => {
      if (value === null) { upper.push(null); lower.push(null); return; }
      const variance = values.slice(i - n + 1, i + 1).reduce((sum, v) => sum + (v - value) ** 2, 0) / n;
      upper.push(value + factor * Math.sqrt(variance));
      lower.push(value - factor * Math.sqrt(variance));
    });
    return { mid, upper, lower };
  }
  function macd(values) {
    const fast = ema(values, 12), slow = ema(values, 26);
    const line = values.map((_, i) => slow[i] === null ? null : fast[i] - slow[i]);
    const first = line.findIndex(v => v !== null), signal = Array(values.length).fill(null);
    if (first >= 0) ema(line.slice(first), 9).forEach((value, i) => { signal[first + i] = value; });
    return { line, signal, histogram: line.map((value, i) => value === null || signal[i] === null ? null : value - signal[i]) };
  }
  function signals(bars, kind, settings) {
    const values = bars.map(bar => bar.close), orders = Array(bars.length).fill(0);
    let fast = null, slow = null;
    if (kind === 'sma') {
      if (settings.fast >= settings.slow) throw new RangeError('The fast period must be shorter than the slow period.');
      fast = sma(values, settings.fast); slow = sma(values, settings.slow);
      for (let i = 1; i < values.length; i++) {
        if (slow[i - 1] === null || fast[i - 1] === null) continue;
        if (fast[i - 1] <= slow[i - 1] && fast[i] > slow[i]) orders[i] = 1;
        if (fast[i - 1] >= slow[i - 1] && fast[i] < slow[i]) orders[i] = -1;
      }
    } else if (kind === 'rsi') {
      const oscillator = rsi(values, settings.period);
      for (let i = 1; i < values.length; i++) {
        if (oscillator[i - 1] === null) continue;
        if (oscillator[i - 1] >= settings.low && oscillator[i] < settings.low) orders[i] = 1;
        if (oscillator[i - 1] <= settings.high && oscillator[i] > settings.high) orders[i] = -1;
      }
    } else throw new RangeError('Unknown strategy');
    return { orders, fast, slow };
  }
  function backtest(allBars, orders, { initial = 1000, fee = 0.001, slippage = 0 } = {}) {
    if (!Number.isFinite(initial) || initial <= 0 || !Number.isFinite(fee) || fee < 0 || fee >= 1 ||
        !Number.isFinite(slippage) || slippage < 0 || slippage >= 1) throw new RangeError('Invalid costs');
    // Unfinished candles never create signals, fills or equity observations.
    const indexed = allBars.map((bar, i) => ({ bar, order: orders[i] || 0 })).filter(({ bar }) => bar.closed === true);
    let cash = initial, units = 0, entry = null, peak = initial, maxDrawdown = 0, fees = 0;
    const equity = [], benchmark = [], trades = [], markers = [];
    if (!indexed.length) return { equity, benchmark, trades, markers, return: 0, benchmarkReturn: 0,
      maxDrawdown: 0, wins: 0, openPosition: null, fees: 0, barsUsed: 0 };
    const holdUnits = initial / (indexed[0].bar.open * (1 + slippage) * (1 + fee));
    indexed.forEach(({ bar }, i) => {
      const previousSignal = i === 0 ? 0 : indexed[i - 1].order;
      if (previousSignal === 1 && units === 0) {
        const price = bar.open * (1 + slippage), capital = cash;
        units = capital / (price * (1 + fee));
        const paidFee = units * price * fee;
        fees += paidFee;
        entry = { time: bar.time, price, capital, units, fee: paidFee };
        cash = 0;
        markers.push({ time: bar.time, position: 'belowBar', shape: 'arrowUp', text: 'Buy' });
      } else if (previousSignal === -1 && units > 0) {
        const price = bar.open * (1 - slippage), paidFee = units * price * fee;
        cash = units * price - paidFee;
        fees += paidFee;
        trades.push({ entryTime: entry.time, exitTime: bar.time, entryPrice: entry.price, exitPrice: price,
          units, profit: cash - entry.capital, return: cash / entry.capital - 1, fees: entry.fee + paidFee });
        units = 0; entry = null;
        markers.push({ time: bar.time, position: 'aboveBar', shape: 'arrowDown', text: 'Sell' });
      }
      const value = cash + units * bar.close;
      peak = Math.max(peak, value);
      maxDrawdown = Math.max(maxDrawdown, (peak - value) / peak);
      equity.push({ time: bar.time, value });
      benchmark.push({ time: bar.time, value: holdUnits * bar.close });
    });
    return { equity, benchmark, trades, markers, return: equity.at(-1).value / initial - 1,
      benchmarkReturn: benchmark.at(-1).value / initial - 1, maxDrawdown,
      wins: trades.filter(trade => trade.profit > 0).length,
      openPosition: entry ? { ...entry, value: units * indexed.at(-1).bar.close } : null,
      fees, barsUsed: indexed.length };
  }
  return { sma, ema, rsi, bollinger, macd, signals, backtest };
});
