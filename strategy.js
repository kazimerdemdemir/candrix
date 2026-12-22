/* EMA 50 breakout / confirmation / retest simulator. No broker orders. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./analytics.js'));
  else root.CandrixStrategy = factory(root.CandrixAnalytics);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (A) {
  'use strict';
  const TIMEFRAME = 900;
  function analyse(bars, { period = 50, stopReference = 'setup' } = {}) {
    if (period !== 50) throw new RangeError('The counter-trend strategy requires EMA 50');
    if (!['breakout', 'setup'].includes(stopReference)) throw new RangeError('Invalid stop reference');
    const closes = bars.map(bar => bar.close);
    const average = A.ema(closes, period), fast = A.ema(closes, 20), slow = A.ema(closes, 200);
    const trendAt = index => {
      if (index < 0 || bars[index].closed !== true || [fast[index], average[index], slow[index]].some(value => value == null)) return null;
      const direction = fast[index] > average[index] && average[index] > slow[index] ? 1 : fast[index] < average[index] && average[index] < slow[index] ? -1 : 0;
      return { name: direction === 1 ? 'Uptrend' : direction === -1 ? 'Downtrend' : 'Mixed', direction,
        candleTime: bars[index].time, closeTime: Number.isFinite(bars[index].closeTime) ? bars[index].closeTime : bars[index].time + TIMEFRAME,
        ema20: fast[index], ema50: average[index], ema200: slow[index] };
    };
    const setups = Array(bars.length).fill(null);
    let candidate = null, lastClosed = -1;
    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i], value = average[i];
      if (bar.closed !== true || value === null) continue;
      lastClosed = i;
      if (candidate) {
        const sameSide = candidate.direction * (bar.close - value) > 0;
        const reverseClose = candidate.direction * (bar.close - value) < 0;
        const retest = bar.low <= value && bar.high >= value;
        if (reverseClose) candidate = null;
        if (candidate && sameSide && retest) {
          setups[i] = { side: candidate.direction === 1 ? 'Long' : 'Short', direction: candidate.direction,
            trendBeforeBreakout: candidate.trendBeforeBreakout,
            breakoutTime: candidate.bar.time, confirmationTime: bar.time, retestTime: bar.time,
            stopPrice: candidate.direction === 1 ? Math.min(candidate.bar.low, stopReference === 'setup' ? bar.low : candidate.bar.low) : Math.max(candidate.bar.high, stopReference === 'setup' ? bar.high : candidate.bar.high),
            stopReference, retestHigh: bar.high, retestLow: bar.low,
            breakoutHigh: candidate.bar.high, breakoutLow: candidate.bar.low, ema: value };
          candidate = null;
          continue; // One setup per candle; the retest cannot become a duplicate breakout.
        }
      }
      if (!candidate) {
        const direction = bar.open < value && bar.close > value ? 1 : bar.open > value && bar.close < value ? -1 : 0;
        const priorTrend = trendAt(i - 1);
        // Freeze the completed pre-breakout stack. The breakout or retest may change it afterwards.
        if (direction && priorTrend && priorTrend.direction === -direction) candidate = { index: i, bar, direction, trendBeforeBreakout: priorTrend };
      }
    }
    return { average, setups, currentTrend: trendAt(lastClosed), pending: candidate ? { side: candidate.direction === 1 ? 'Long' : 'Short',
      trendBeforeBreakout: candidate.trendBeforeBreakout,
      stage: 'Awaiting EMA 50 retest and close',
      breakoutTime: candidate.bar.time } : null };
  }
  function backtest(allBars, { period = 50, stopReference = 'setup', initial = 1000, risk = 0.01,
    fee = 0.001, slippage = 0.0002 } = {}) {
    if (!Number.isFinite(initial) || initial <= 0 || !Number.isFinite(risk) || risk <= 0 || risk > 1 ||
      !Number.isFinite(fee) || fee < 0 || fee >= 1 || !Number.isFinite(slippage) || slippage < 0 || slippage >= 1) throw new RangeError('Invalid backtest settings');
    const analysis = analyse(allBars, { period, stopReference });
    const closed = allBars.map((bar, index) => ({ bar, setup: analysis.setups[index] })).filter(({ bar }) => bar.closed === true);
    const equity = [], benchmark = [], trades = [], markers = [];
    let balance = initial, position = null, peak = initial, maxDrawdown = 0, fees = 0, skipped = 0, ambiguous = 0;
    const holdUnits = closed.length ? initial / (closed[0].bar.open * (1 + slippage) * (1 + fee)) : 0;
    const exit = (bar, rawPrice, reason) => {
      const p = position, price = rawPrice * (1 - p.direction * slippage), exitFee = p.units * price * fee;
      balance += p.direction * p.units * (price - p.price) - exitFee;
      fees += exitFee;
      const profit = balance - p.capital;
      trades.push({ entryTime: p.time, entryCandleTime: p.entryCandleTime, exitTime: bar.time, entryPrice: p.price, exitPrice: price, units: p.units,
        trendBeforeBreakout: p.trendBeforeBreakout,
        side: p.side, direction: p.direction, stopPrice: p.stopPrice, targetPrice: p.targetPrice,
        profit, return: profit / p.capital, rMultiple: profit / p.initialRisk, reason,
        fees: p.fee + exitFee, breakoutTime: p.breakoutTime, confirmationTime: p.confirmationTime, retestTime: p.retestTime });
      markers.push({ time: bar.time, position: p.direction === 1 ? 'aboveBar' : 'belowBar',
        shape: 'circle', text: reason.startsWith('SL') ? 'SL' : '3R', kind: 'exit', profit });
      position = null;
    };
    closed.forEach(({ bar, setup }) => {
      // A position enters at the preceding candle close. Only later candles can trigger its stop/target.
      if (position) {
        const p = position, d = p.direction;
        const gapStop = d * (bar.open - p.stopPrice) <= 0;
        const gapTarget = d * (bar.open - p.targetPrice) >= 0;
        const hitStop = d === 1 ? bar.low <= p.stopPrice : bar.high >= p.stopPrice;
        const hitTarget = d === 1 ? bar.high >= p.targetPrice : bar.low <= p.targetPrice;
        if (gapStop) exit(bar, bar.open, 'SL gap');
        else if (gapTarget) exit(bar, p.targetPrice, 'TP 3R');
        else if (hitStop) {
          if (hitTarget) ambiguous++;
          exit(bar, p.stopPrice, hitTarget ? 'SL; both levels touched' : 'SL');
        } else if (hitTarget) exit(bar, p.targetPrice, 'TP 3R');
      }
      if (!position && setup && balance > 0) {
        const d = setup.direction, price = bar.close * (1 + d * slippage), distance = d * (price - setup.stopPrice);
        const target = price + d * 3 * distance;
        const stopFill = setup.stopPrice * (1 - d * slippage);
        const riskPerUnit = d * (price - stopFill) + fee * (price + stopFill);
        if (distance <= 0 || target <= 0 || riskPerUnit <= 0 || !Number.isFinite(riskPerUnit)) skipped++;
        else {
          // Risk budget includes entry+stop costs; exposure is capped at 1x equity.
          const units = Math.min(balance * risk / riskPerUnit, balance / (price * (1 + fee)));
          const capital = balance, entryFee = units * price * fee;
          balance -= entryFee; fees += entryFee;
          position = { time: Number.isFinite(bar.closeTime) ? bar.closeTime : bar.time + TIMEFRAME,
            entryCandleTime: bar.time, price, units, capital, side: setup.side, direction: d,
            trendBeforeBreakout: setup.trendBeforeBreakout,
            stopPrice: setup.stopPrice, targetPrice: target, fee: entryFee,
            initialRisk: units * distance, plannedRisk: units * riskPerUnit,
            breakoutTime: setup.breakoutTime, confirmationTime: setup.confirmationTime, retestTime: setup.retestTime };
          markers.push({ time: bar.time, position: d === 1 ? 'belowBar' : 'aboveBar',
            shape: d === 1 ? 'arrowUp' : 'arrowDown', text: d === 1 ? 'Buy' : 'Sell', kind: 'entry', direction: d });
        }
      }
      const value = balance + (position ? position.direction * position.units * (bar.close - position.price) : 0);
      peak = Math.max(peak, value); maxDrawdown = Math.max(maxDrawdown, (peak - value) / peak);
      equity.push({ time: bar.time, value }); benchmark.push({ time: bar.time, value: holdUnits * bar.close });
    });
    return { equity, benchmark, trades, markers, analysis, return: equity.length ? equity.at(-1).value / initial - 1 : 0,
      benchmarkReturn: benchmark.length ? benchmark.at(-1).value / initial - 1 : 0,
      maxDrawdown, wins: trades.filter(trade => trade.profit > 0).length, fees, barsUsed: closed.length,
      openPosition: position, skipped, ambiguous, initial, risk, reward: 3 };
  }
  return { analyse, backtest, TIMEFRAME };
});
