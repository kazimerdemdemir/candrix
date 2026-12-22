(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  if (!window.LightweightCharts || !window.CandrixAnalytics || !window.CandrixStrategy) {
    $('#empty-text').textContent = 'Chart files could not be loaded. Extract the full package and start it with python3 server.py.';
    $('#status').textContent = 'Application files are missing.';
    return;
  }
  const A = window.CandrixAnalytics, S = window.CandrixStrategy, LW = window.LightweightCharts;
  const instruments = [
    ['BTCUSDT', 'BTC / USDT', 'Bitcoin', 'crypto', 2, 90000],
    ['ETHUSDT', 'ETH / USDT', 'Ethereum', 'crypto', 2, 3000],
    ['SOLUSDT', 'SOL / USDT', 'Solana', 'crypto', 3, 150],
    ['BNBUSDT', 'BNB / USDT', 'BNB', 'crypto', 2, 600],
    ['XRPUSDT', 'XRP / USDT', 'XRP', 'crypto', 4, 2],
    ['ADAUSDT', 'ADA / USDT', 'Cardano', 'crypto', 4, 0.8],
    ['XAUUSD', 'XAU / USD', 'Gold', 'forex', 2, 2600],
    ['XAGUSD', 'XAG / USD', 'Silver', 'forex', 3, 30],
    ['EURUSD', 'EUR / USD', 'Euro / US dollar', 'forex', 5, 1.08],
    ['GBPUSD', 'GBP / USD', 'British pound / US dollar', 'forex', 5, 1.28],
    ['USDJPY', 'USD / JPY', 'US dollar / Japanese yen', 'forex', 3, 150]
  ].map(([symbol, label, name, market, decimals, example]) => ({ symbol, label, name, market, decimals, example }));
  const catalog = Object.fromEntries(instruments.map(item => [item.symbol, item]));
  const seconds = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 };
  const indicatorLabels = { ema20: 'EMA 20', ema50: 'EMA 50', ema200: 'EMA 200', bb: 'Bollinger', vol: 'Volume', rsi: 'RSI', macd: 'MACD' };
  const strategies = {
    ema50: [{ key: 'risk', label: 'Risk budget per trade (%)', min: 0.25, max: 3, step: 0.25, value: 1 }],
    sma: [{ key: 'fast', label: 'Fast MA (candles)', min: 3, max: 50, value: 10 }, { key: 'slow', label: 'Slow MA (candles)', min: 20, max: 200, value: 40 }],
    rsi: [{ key: 'period', label: 'RSI period (candles)', min: 5, max: 30, value: 14 }, { key: 'low', label: 'Buy threshold', min: 15, max: 40, value: 30 }, { key: 'high', label: 'Sell threshold', min: 60, max: 85, value: 70 }]
  };
  let saved = {};
  try {
    const current = localStorage.getItem('candrix-v3');
    saved = JSON.parse(current || localStorage.getItem('candrix-v2') || '{}') || {};
    if (!current && typeof saved === 'object') { saved.strategy = 'ema50'; saved.interval = '15m'; }
  } catch (_) { /* Optional storage. */ }
  if (typeof saved !== 'object' || Array.isArray(saved)) saved = {};
  const state = {
    symbol: catalog[saved.symbol] ? saved.symbol : 'BTCUSDT',
    interval: seconds[saved.interval] ? saved.interval : '15m', mode: 'market',
    theme: saved.theme === 'light' ? 'light' : 'dark',
    strategy: ['ema50', 'sma', 'rsi'].includes(saved.strategy) ? saved.strategy : 'ema50',
    stopReference: saved.stopReference === 'breakout' ? 'breakout' : 'setup',
    indicators: Object.fromEntries(Object.keys(indicatorLabels).map(key => [key, typeof saved.indicators?.[key] === 'boolean' ? saved.indicators[key] : ['ema20', 'ema50', 'ema200', 'rsi', 'macd'].includes(key)])),
    settings: {}, bars: [], result: null, meta: null, loadedKey: '', stale: false
  };
  for (const [kind, params] of Object.entries(strategies)) {
    state.settings[kind] = {};
    for (const p of params) {
      const value = saved.settings?.[kind]?.[p.key];
      state.settings[kind][p.key] = Number.isFinite(value) && value >= p.min && value <= p.max && (p.step ? Math.abs((value - p.min) / p.step - Math.round((value - p.min) / p.step)) < 1e-8 : Number.isInteger(value)) ? value : p.value;
    }
  }
  if (state.settings.sma.fast >= state.settings.sma.slow) state.settings.sma.fast = state.settings.sma.slow - 1;
  const persist = () => {
    try { localStorage.setItem('candrix-v3', JSON.stringify({ symbol: state.symbol, interval: state.interval,
      theme: state.theme, strategy: state.strategy, stopReference: state.stopReference, indicators: state.indicators, settings: state.settings,
      fee: costs.fee, slippage: costs.slippage })); } catch (_) { /* Private mode / full storage. */ }
  };
  for (const key of ['fee', 'slippage']) {
    const value = saved[key], input = $('#' + key);
    if (Number.isFinite(value) && value >= Number(input.min) && value <= Number(input.max)) input.value = value;
  }
  const costs = { fee: Number($('#fee').value), slippage: Number($('#slippage').value) };
  if (state.strategy === 'ema50') state.interval = '15m';
  document.documentElement.dataset.theme = state.theme;
  const pct = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 });
  const fmtPrice = (value, item = catalog[state.symbol]) => Number.isFinite(value) ? value.toLocaleString('en-US', { minimumFractionDigits: item.decimals, maximumFractionDigits: item.decimals }) : '—';
  const unit = () => state.symbol.endsWith('USDT') ? 'USDT' : state.symbol.slice(3);
  const stamp = value => new Intl.DateTimeFormat('en-US', { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23', timeZone: 'UTC' }).format(new Date(value * 1000));
  const colors = () => {
    const style = getComputedStyle(document.documentElement);
    return Object.fromEntries(['panel', 'muted', 'line', 'up', 'down', 'accent'].map(key => [key, style.getPropertyValue('--' + key).trim()]));
  };
  const options = () => {
    const c = colors();
    return { autoSize: true, layout: { background: { type: 'solid', color: c.panel }, textColor: c.muted, fontFamily: 'system-ui, sans-serif', fontSize: 10 },
      grid: { vertLines: { color: c.line + '55' }, horzLines: { color: c.line + '70' } },
      rightPriceScale: { borderColor: c.line, minimumWidth: 65 },
      localization: { locale: 'en-US', timeFormatter: time => stamp(time) + ' UTC' },
      timeScale: { borderColor: c.line, timeVisible: state.interval !== '1d', secondsVisible: false } };
  };
  const main = LW.createChart($('#main'), options()), rc = LW.createChart($('#rsiC'), options()),
    mc = LW.createChart($('#macdC'), options()), eq = LW.createChart($('#eq'), options());
  const charts = [main, rc, mc, eq];
  const line = (chart, color, width = 2) => chart.addLineSeries({ color, lineWidth: width, priceLineVisible: false, lastValueVisible: false });
  const candle = main.addCandlestickSeries({ borderVisible: false });
  const fastLine = line(main, '#8e9bff'), slowLine = line(main, '#8da2aa');
  const e20 = line(main, '#dca850'), e50 = line(main, '#ac8deb'), e200 = line(main, '#4e9bd6');
  const bUpper = line(main, '#7b929c', 1), bMid = line(main, '#7b929c', 1), bLower = line(main, '#7b929c', 1);
  const volume = main.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false });
  main.priceScale('vol').applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
  const rsiLine = line(rc, '#4e9bd6'), macdLine = line(mc, '#dca850'), macdSignal = line(mc, '#ac8deb');
  const macdHistogram = mc.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
  const equityLine = eq.addLineSeries({ lineWidth: 2, priceLineVisible: false }), benchmarkLine = eq.addLineSeries({ lineWidth: 1, lineStyle: 2, priceLineVisible: false, lastValueVisible: false });
  [30, 50, 70].forEach(price => rsiLine.createPriceLine({ price, color: '#72858d', lineStyle: 2, axisLabelVisible: false }));
  let syncLock = false, drawing = false;
  let planLines = [];
  for (const chart of charts) chart.timeScale().subscribeVisibleTimeRangeChange(range => {
    if (!range || syncLock || drawing || !state.bars.length) return;
    syncLock = true;
    try { for (const target of charts) if (target !== chart) target.timeScale().setVisibleRange(range); }
    finally { syncLock = false; }
  });
  const clearCharts = () => {
    planLines.forEach(item => candle.removePriceLine(item)); planLines = [];
    drawing = true;
    try {
      for (const series of [candle, fastLine, slowLine, e20, e50, e200, bUpper, bMid, bLower, volume, rsiLine, macdLine, macdSignal, macdHistogram, equityLine, benchmarkLine]) series.setData([]);
      candle.setMarkers([]);
    } finally { drawing = false; }
  };
  const theme = () => {
    const c = colors();
    charts.forEach(chart => chart.applyOptions(options()));
    candle.applyOptions({ upColor: c.up, downColor: c.down, wickUpColor: c.up, wickDownColor: c.down });
    equityLine.applyOptions({ color: c.accent }); benchmarkLine.applyOptions({ color: c.muted });
    $('#theme').textContent = state.theme === 'dark' ? 'Light theme' : 'Dark theme';
    document.querySelector('meta[name="theme-color"]').content = c.panel;
  };
  const row = (label, value, cls = '') => `<div><dt>${label}</dt><dd class="${cls}">${value}</dd></div>`;
  function showOHLC(bar) {
    $('#ohlc').textContent = bar ? `O ${fmtPrice(bar.open)}   H ${fmtPrice(bar.high)}   L ${fmtPrice(bar.low)}   C ${fmtPrice(bar.close)}` : 'No candle data.';
  }
  main.subscribeCrosshairMove(event => showOHLC(event.seriesData?.get(candle) || state.bars.at(-1)));
  function renderParams() {
    const isEMA = state.strategy === 'ema50';
    $('#ema-options').hidden = !isEMA; $('#trade-plan').hidden = !isEMA; $('#iv').disabled = isEMA;
    $('#iv').title = isEMA ? '15-minute counter-trend strategy. EMA 20/50/200 order must qualify before the breakout.' : 'Chart timeframe';
    $('#stop-reference').value = state.stopReference;
    $('#ema-rule-note').textContent = 'Entry at the confirmed retest close. Stop: ' + (state.stopReference === 'breakout' ? 'first breakout extreme.' : 'breakout and retest extreme.') + ' Target: 3R before costs.';
    $('#entry-time-label').textContent = isEMA ? 'Entry close (UTC)' : 'Entry (UTC)';
    $('#model-note').textContent = isEMA ? 'Paper simulation · long and short · close-based entries · maximum exposure 1× equity. Risk budget is adjustable.' : 'Baseline: long positions only, no leverage. Signals form at the close and execute at the next candle open.';
    $('#execution-note').hidden = !isEMA;
    const current = state.settings[state.strategy];
    $('#params').innerHTML = strategies[state.strategy].map(p => `<label class="param"><span>${p.label}</span><output id="o-${p.key}">${current[p.key]}</output><input type="range" id="p-${p.key}" min="${p.min}" max="${p.max}" step="${p.step || 1}" value="${current[p.key]}" aria-label="${p.label}"></label>`).join('');
    const syncLimits = () => {
      if (state.strategy !== 'sma') return;
      $('#p-fast').max = Math.min(50, current.slow - 1);
      $('#p-slow').min = Math.max(20, current.fast + 1);
    };
    syncLimits();
    for (const p of strategies[state.strategy]) $('#p-' + p.key).addEventListener('input', event => {
      current[p.key] = Number(event.target.value); $('#o-' + p.key).textContent = current[p.key];
      syncLimits(); persist(); render();
    });
    document.querySelectorAll('#strat button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.s === state.strategy)));
  }
  function renderIndicators() {
    $('#inds').innerHTML = Object.entries(indicatorLabels).map(([key, label]) => `<button type="button" data-ind="${key}" aria-pressed="${state.indicators[key]}">${label}</button>`).join('');
    document.querySelectorAll('[data-ind]').forEach(button => button.addEventListener('click', () => {
      state.indicators[button.dataset.ind] = !state.indicators[button.dataset.ind];
      button.setAttribute('aria-pressed', String(state.indicators[button.dataset.ind])); persist(); render();
    }));
  }
  function render() {
    if (!state.bars.length) return;
    const c = colors(), bars = state.bars, close = bars.map(bar => bar.close);
    const point = values => bars.map((bar, i) => values[i] === null ? { time: bar.time } : { time: bar.time, value: values[i] });
    const indicator = (series, key, values) => series.setData(state.indicators[key] ? point(values) : []);
    const isEMA = state.strategy === 'ema50';
    const signal = isEMA ? { fast: null, slow: null } : A.signals(bars, state.strategy, state.settings[state.strategy]);
    const result = isEMA ? S.backtest(bars, { risk: state.settings.ema50.risk / 100, stopReference: state.stopReference, fee: costs.fee / 100, slippage: costs.slippage / 100 }) : A.backtest(bars, signal.orders, { fee: costs.fee / 100, slippage: costs.slippage / 100 });
    state.result = result;
    const previousRange = main.timeScale().getVisibleRange();
    drawing = true;
    try {
      const precision = catalog[state.symbol].decimals;
      candle.applyOptions({ priceFormat: { type: 'price', precision, minMove: 10 ** -precision } });
      candle.setData(bars.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));
      candle.setMarkers(result.markers.map(marker => ({ ...marker, color: marker.kind === 'exit' ? (marker.profit >= 0 ? c.up : c.down) : marker.text === 'Buy' ? c.up : c.down })));
      planLines.forEach(item => candle.removePriceLine(item)); planLines = [];
      if (isEMA && result.openPosition) {
        const p = result.openPosition;
        for (const [title, price, color] of [['Entry', p.price, c.accent], ['SL', p.stopPrice, c.down], ['3R', p.targetPrice, c.up]]) planLines.push(candle.createPriceLine({ title, price, color, lineStyle: 2, axisLabelVisible: true }));
      }
      fastLine.setData(signal.fast ? point(signal.fast) : []); slowLine.setData(signal.slow ? point(signal.slow) : []);
      indicator(e20, 'ema20', A.ema(close, 20)); indicator(e50, 'ema50', A.ema(close, 50)); indicator(e200, 'ema200', A.ema(close, 200));
      const b = A.bollinger(close); indicator(bUpper, 'bb', b.upper); indicator(bMid, 'bb', b.mid); indicator(bLower, 'bb', b.lower);
      const hasVolume = bars.some(bar => bar.vol !== null && bar.vol > 0);
      volume.setData(state.indicators.vol && hasVolume ? bars.map(bar => bar.vol === null ? { time: bar.time } : { time: bar.time, value: bar.vol, color: (bar.close >= bar.open ? c.up : c.down) + '55' }) : []);
      $('[data-ind="vol"]').title = hasVolume ? 'Show volume data' : 'This data source does not provide volume.';
      indicator(rsiLine, 'rsi', A.rsi(close));
      const m = A.macd(close); indicator(macdLine, 'macd', m.line); indicator(macdSignal, 'macd', m.signal);
      macdHistogram.setData(state.indicators.macd ? bars.map((bar, i) => m.histogram[i] === null ? { time: bar.time } : { time: bar.time, value: m.histogram[i], color: (m.histogram[i] >= 0 ? c.up : c.down) + '99' }) : []);
      const equityByTime = new Map(result.equity.map(point => [point.time, point]));
      const benchmarkByTime = new Map(result.benchmark.map(point => [point.time, point]));
      equityLine.setData(bars.map(bar => equityByTime.get(bar.time) || { time: bar.time }));
      benchmarkLine.setData(bars.map(bar => benchmarkByTime.get(bar.time) || { time: bar.time }));
      $('#rsi-panel').hidden = !state.indicators.rsi; $('#macd-panel').hidden = !state.indicators.macd;
      if (previousRange) main.timeScale().setVisibleRange(previousRange);
    } finally { drawing = false; }
    $('#stats').innerHTML = row('Strategy return', pct.format(result.return), result.return >= 0 ? 'gain' : 'loss') +
      row('Buy & hold', pct.format(result.benchmarkReturn)) + row('Closed trades', result.trades.length) +
      row('Win rate', result.trades.length ? pct.format(result.wins / result.trades.length) : '—') +
      row('Max drawdown', pct.format(-result.maxDrawdown)) + row('Open position', result.openPosition ? '1 ' + (result.openPosition.side || 'Long').toLowerCase() : 'None') +
      row('Fees paid', result.fees.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + unit());
    const closed = bars.filter(bar => bar.closed), last = closed.at(-1);
    $('#backtest-period').textContent = closed.length ? `${result.barsUsed} closed candles · ${stamp(closed[0].time)} – ${stamp(last.time)} UTC` : 'No closed candles available for the test.';
    $('#equity-note').textContent = `Initial capital: 1,000 ${unit()} · Closed candles${state.mode === 'demo' ? ' · SAMPLE DATA' : ''}${state.stale ? ' · STALE DATA' : ''}`;
    $('#trade-count').textContent = `${result.trades.length} closed trade${result.trades.length === 1 ? '' : 's'}`;
    $('#trades').innerHTML = result.trades.length ? [...result.trades].reverse().map(trade => `<tr><td>${trade.side || 'Long'}</td><td>${trade.trendBeforeBreakout?.name || '—'}</td><td>${stamp(trade.entryTime)}</td><td>${stamp(trade.exitTime)}</td><td>${fmtPrice(trade.entryPrice)}</td><td>${fmtPrice(trade.stopPrice)}</td><td>${fmtPrice(trade.targetPrice)}</td><td>${fmtPrice(trade.exitPrice)}</td><td class="${trade.return >= 0 ? 'gain' : 'loss'}">${pct.format(trade.return)}</td><td>${trade.reason || 'Signal exit'}</td></tr>`).join('') : '<tr><td colspan="10">No closed trades yet.</td></tr>';
    $('#export').disabled = result.trades.length === 0;
    if (last) {
      const values = closed.map(bar => bar.close), short = A.ema(values, 20).at(-1), medium = A.ema(values, 50).at(-1), long = A.ema(values, 200).at(-1), oscillator = A.rsi(values).at(-1);
      const order = long === null ? 'Insufficient data' : short > medium && medium > long ? '20 > 50 > 200' : short < medium && medium < long ? '20 < 50 < 200' : 'Mixed';
      $('#trend').innerHTML = row('EMA order', order) + row('RSI (14)', oscillator == null ? '—' : oscillator.toFixed(1));
    }
    if (isEMA) {
      const p = result.openPosition, pending = result.analysis.pending;
      $('#plan').innerHTML = p ? row('Direction', p.side) + row('Entry close', fmtPrice(p.price)) + row(state.stopReference === 'breakout' ? 'SL · first breakout' : 'SL · breakout + retest', fmtPrice(p.stopPrice)) + row('Target · 3R', fmtPrice(p.targetPrice)) + row('Planned loss incl. costs', p.plannedRisk.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + unit()) : row('Position', 'None') + row('Setup', pending ? pending.side : 'Waiting for counter-trend break');
      const prior = p?.trendBeforeBreakout || pending?.trendBeforeBreakout;
      $('#plan').innerHTML += prior ? row('Trend before break', prior.name) : row('Current EMA order', result.analysis.currentTrend?.name || 'Warming up · 200 candles');
      if (!p && pending) $('#plan').innerHTML += row('State', pending.stage);
      if (result.ambiguous) $('#plan').innerHTML += row('Stop-first candles', result.ambiguous);
      if (result.skipped) $('#plan').innerHTML += row('Invalid entries skipped', result.skipped);
    }
    showOHLC(bars.at(-1));
  }
  let generation = 0, request = null, refreshTimer = null;
  function notice(message, isError = false) {
    $('#notice').hidden = !message; $('#notice').textContent = message;
    $('#notice').className = 'notice' + (isError ? ' error' : '');
  }
  const demoNotice = 'SAMPLE DATA MODE · Charts and backtest results are generated from synthetic data, not real market prices.';
  function seeded(seed) {
    return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
  }
  function simulate(symbol, interval) {
    const item = catalog[symbol], step = seconds[interval], now = Math.floor(Date.now() / 1000), end = Math.floor(now / step) * step;
    const seed = [...symbol].reduce((value, char) => value * 31 + char.charCodeAt(0) | 0, 7) + step;
    const random = seeded(seed), volatility = Math.sqrt(step / 86400) * (item.market === 'crypto' ? 0.03 : 0.006);
    let price = item.example; const bars = [];
    for (let i = 499; i >= 0; i--) {
      const open = price, time = end - i * step;
      price = open * Math.exp((random() - 0.5) * volatility * 4);
      bars.push({ time, open, close: price, high: Math.max(open, price) * (1 + random() * volatility), low: Math.min(open, price) * (1 - random() * volatility), vol: item.market === 'crypto' ? 1000 + random() * 2000 : null, closeTime: time + step, closed: time + step <= now });
    }
    return { symbol, interval, bars, provider: 'Sample data', fetched_at: now, refresh_seconds: 0 };
  }
  function validatePayload(payload, symbol, interval) {
    if (payload.symbol !== symbol || payload.interval !== interval || !Array.isArray(payload.bars) || !payload.bars.length || !Number.isFinite(payload.fetched_at) || !['Binance', 'Twelve Data', 'Sample data'].includes(payload.provider)) throw new Error('The server returned an unexpected data format.');
    let previous = -Infinity;
    for (const bar of payload.bars) {
      if (![bar.time, bar.open, bar.high, bar.low, bar.close].every(Number.isFinite) || bar.time <= previous || bar.low <= 0 || bar.high < Math.max(bar.open, bar.close) || bar.low > Math.min(bar.open, bar.close) || typeof bar.closed !== 'boolean') throw new Error('Candle data could not be validated.');
      previous = bar.time;
    }
  }
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    if (state.mode !== 'market') return;
    refreshTimer = setTimeout(() => { if (!document.hidden) load({ quiet: true }); else scheduleRefresh(); }, catalog[state.symbol].market === 'crypto' ? 30000 : 120000);
  }
  async function load({ quiet = false } = {}) {
    const token = ++generation, symbol = state.symbol, interval = state.interval, mode = state.mode;
    const key = `${symbol}:${interval}:${mode}`, keep = quiet && state.loadedKey === key && state.bars.length > 0;
    request?.abort(); clearTimeout(refreshTimer);
    const controller = new AbortController(); request = controller;
    const timeout = setTimeout(() => controller.abort(), 17000);
    let retryAutomatically = true;
    $('#refresh').disabled = true; $('#source').textContent = 'Loading'; $('#source').className = 'badge';
    $('#pair-name').textContent = catalog[symbol].name; $('#quote-unit').textContent = unit();
    if (!keep) {
      state.bars = []; state.meta = null; state.result = null; state.loadedKey = ''; state.stale = false; clearCharts();
      $('#empty').hidden = false; $('#empty-text').textContent = 'Loading chart…'; $('#error-actions').hidden = true;
      $('#last-price').textContent = '—'; $('#ohlc').textContent = 'Loading candle details…';
      $('#stats').innerHTML = row('Waiting for data', '—'); $('#trend').innerHTML = row('EMA order', '—') + row('RSI (14)', '—');
      $('#trades').innerHTML = '<tr><td colspan="10">Waiting for data.</td></tr>'; $('#trade-count').textContent = '0 closed trades'; $('#export').disabled = true;
      $('#plan').innerHTML = row('State', 'Waiting for data');
      $('#backtest-period').textContent = ''; $('#equity-note').textContent = `Initial capital: 1,000 ${unit()} · Waiting for data`;
      updateWatchSelection();
    }
    notice(mode === 'demo' ? demoNotice : '');
    $('#status').textContent = keep ? 'Refreshing data…' : 'Waiting for market data…';
    try {
      let payload;
      if (mode === 'demo') payload = simulate(symbol, interval);
      else {
        const response = await fetch(`/api/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}`, { signal: controller.signal, cache: 'no-store' });
        payload = await response.json();
        if (!response.ok) {
          if (payload.error?.code === 'provider_not_configured') retryAutomatically = false;
          throw new Error(payload.error?.message || 'Market data could not be loaded.');
        }
      }
      if (token !== generation) return;
      validatePayload(payload, symbol, interval);
      state.bars = payload.bars; state.meta = payload; state.loadedKey = key; state.stale = false;
      charts.forEach(chart => chart.applyOptions({ timeScale: { timeVisible: interval !== '1d' } }));
      render();
      if (!keep) main.timeScale().fitContent();
      $('#empty').hidden = true; $('#last-price').textContent = fmtPrice(payload.bars.at(-1).close);
      $('#source').textContent = mode === 'demo' ? 'SAMPLE DATA' : payload.provider;
      $('#source').className = 'badge' + (mode === 'demo' ? ' demo' : '');
      $('#status').textContent = `${payload.bars.length} candles · ${payload.provider} · Fetched ${stamp(payload.fetched_at)} UTC · Latest candle ${stamp(payload.bars.at(-1).time)} UTC (${payload.bars.at(-1).closed ? 'closed' : 'open'})${mode === 'market' ? ' · Refresh every ' + (catalog[symbol].market === 'crypto' ? '30' : '120') + ' sec' : ''}`;
      if (catalog[symbol].market === 'forex') updateWatchSelection();
      if (mode === 'demo') refreshWatch();
    } catch (error) {
      if (token !== generation) return;
      const message = error.name === 'AbortError' ? 'The data request timed out. Please try again.' : error.message;
      $('#source').textContent = keep ? 'STALE DATA' : 'Not connected'; $('#source').className = 'badge error';
      notice(message, true);
      if (keep) {
        state.stale = true;
        $('#status').textContent = `Showing the last available data · ${stamp(state.meta.fetched_at)} UTC · Refresh failed.`;
        $('#equity-note').textContent = `Initial capital: 1,000 ${unit()} · Closed candles · STALE DATA`;
        updateWatchSelection();
      } else {
        $('#empty').hidden = false; $('#empty-text').textContent = message; $('#error-actions').hidden = false;
        $('#ohlc').textContent = 'No candle data.'; $('#status').textContent = 'Market data could not be loaded. You can choose sample data mode to explore the app.';
      }
    } finally {
      clearTimeout(timeout);
      if (token === generation) { $('#refresh').disabled = false; if (retryAutomatically) scheduleRefresh(); }
    }
  }
  function makeWatchlist() {
    const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XAUUSD', 'EURUSD', 'GBPUSD'];
    $('#watch').innerHTML = symbols.map(symbol => {
      const item = catalog[symbol];
      return `<button type="button" class="tick" data-symbol="${symbol}" aria-pressed="${symbol === state.symbol}"><b>${item.label}</b><small class="watch-change">—</small><span class="watch-price">—</span><small class="watch-source">${item.market === 'crypto' ? 'Binance' : 'Open chart'}</small></button>`;
    }).join('');
    document.querySelectorAll('.tick').forEach(button => button.addEventListener('click', () => {
      state.symbol = button.dataset.symbol; $('#sym').value = state.symbol; persist(); updateWatchSelection(); load();
    }));
  }
  function updateWatchSelection() {
    document.querySelectorAll('.tick').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.symbol === state.symbol));
      if (state.mode !== 'market' || catalog[button.dataset.symbol].market !== 'forex') return;
      button.querySelector('.watch-price').textContent = '—';
      button.querySelector('.watch-change').textContent = '—';
      button.querySelector('.watch-source').textContent = 'Open chart · Twelve Data';
      if (button.dataset.symbol === state.symbol && state.meta?.symbol === state.symbol && state.bars.length) {
        button.querySelector('.watch-price').textContent = fmtPrice(state.bars.at(-1).close);
        button.querySelector('.watch-source').textContent = state.stale ? 'Stale data · from the chart' : 'From selected chart · Twelve Data';
      }
    });
  }
  let watchGeneration = 0, watchRequest = null, watchTimer = null;
  async function refreshWatch() {
    const token = ++watchGeneration, mode = state.mode;
    watchRequest?.abort(); clearTimeout(watchTimer);
    const controller = new AbortController(); watchRequest = controller;
    const timeout = setTimeout(() => controller.abort(), 17000);
    try {
      let payload;
      if (mode === 'demo') {
        payload = { fetched_at: Math.floor(Date.now() / 1000), quotes: instruments.map(item => {
          const bars = simulate(item.symbol, state.interval).bars;
          return { symbol: item.symbol, price: bars.at(-1).close, change: bars.at(-1).close / bars.at(-2).close - 1 };
        }) };
      } else {
        const response = await fetch('/api/quotes', { signal: controller.signal, cache: 'no-store' });
        payload = await response.json();
        if (!response.ok || !Array.isArray(payload.quotes)) throw new Error('Watchlist data could not be loaded.');
      }
      if (token !== watchGeneration || mode !== state.mode) return;
      document.querySelectorAll('.tick').forEach(button => {
        const item = catalog[button.dataset.symbol], quote = payload.quotes.find(q => q.symbol === item.symbol);
        const change = button.querySelector('.watch-change');
        if (quote && Number.isFinite(quote.price) && Number.isFinite(quote.change)) {
          button.querySelector('.watch-price').textContent = fmtPrice(quote.price, item);
          change.textContent = pct.format(quote.change); change.className = 'watch-change ' + (quote.change >= 0 ? 'gain' : 'loss');
          button.querySelector('.watch-source').textContent = mode === 'demo' ? `Sample data · ${state.interval}` : 'Binance · 24 hours';
        } else {
          button.querySelector('.watch-price').textContent = '—'; change.textContent = '—';
          button.querySelector('.watch-source').textContent = 'Open chart · Twelve Data';
        }
      });
      $('#watch-status').textContent = mode === 'demo' ? 'SAMPLE DATA · All watchlist prices are generated from synthetic data.' : `Crypto: Binance, 24-hour change · Fetched ${stamp(payload.fetched_at)} UTC · Open a chart to view gold or forex prices.`;
      updateWatchSelection();
    } catch (_) {
      if (token !== watchGeneration || mode !== state.mode) return;
      document.querySelectorAll('.tick').forEach(button => { button.querySelector('.watch-price').textContent = '—'; button.querySelector('.watch-change').textContent = '—'; button.querySelector('.watch-source').textContent = 'Data unavailable'; });
      $('#watch-status').textContent = 'Watchlist update failed. The connection will retry; no synthetic prices are shown.';
    } finally {
      clearTimeout(timeout);
      if (token === watchGeneration && state.mode === 'market') watchTimer = setTimeout(() => { if (!document.hidden) refreshWatch(); }, 60000);
    }
  }
  for (const [market, label] of [['crypto', 'Crypto · Binance'], ['forex', 'Gold / forex · Twelve Data']]) {
    const group = document.createElement('optgroup'); group.label = label;
    for (const item of instruments.filter(item => item.market === market)) { const option = document.createElement('option'); option.value = item.symbol; option.textContent = item.label; group.append(option); }
    $('#sym').append(group);
  }
  $('#sym').value = state.symbol; $('#iv').value = state.interval;
  $('#sym').addEventListener('change', () => { state.symbol = $('#sym').value; persist(); updateWatchSelection(); load(); });
  $('#iv').addEventListener('change', () => { state.interval = state.strategy === 'ema50' ? '15m' : $('#iv').value; $('#iv').value = state.interval; persist(); load(); });
  $('#stop-reference').addEventListener('change', () => { state.stopReference = $('#stop-reference').value; renderParams(); persist(); render(); });
  $('#mode').addEventListener('change', () => { state.mode = $('#mode').value; makeWatchlist(); load(); refreshWatch(); });
  $('#theme').addEventListener('click', () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = state.theme; theme(); render(); persist(); });
  for (const id of ['refresh', 'retry']) $('#' + id).addEventListener('click', () => load({ quiet: state.bars.length > 0 }));
  $('#try-demo').addEventListener('click', () => { $('#mode').value = 'demo'; $('#mode').dispatchEvent(new Event('change')); });
  $('#fit').addEventListener('click', () => { if (state.bars.length) main.timeScale().fitContent(); });
  document.querySelectorAll('#strat button').forEach(button => button.addEventListener('click', () => {
    state.strategy = button.dataset.s;
    const reload = state.strategy === 'ema50' && state.interval !== '15m';
    if (state.strategy === 'ema50') { state.interval = '15m'; $('#iv').value = '15m'; }
    renderParams(); persist(); if (reload) load(); else render();
  }));
  for (const id of ['fee', 'slippage']) $('#' + id).addEventListener('change', event => {
    if (!event.target.value || !event.target.checkValidity()) { event.target.reportValidity(); return; }
    costs[id] = Number(event.target.value);
    render(); persist();
  });
  $('#export').addEventListener('click', () => {
    if (!state.result?.trades.length) return;
    const rows = [['Mode', 'Strategy', 'Symbol', 'Timeframe', 'Side', 'Entry_time_UTC', 'Exit_candle_UTC', 'Entry_price', 'Stop_price', 'Target_price', 'Exit_price', 'Net_profit_' + unit(), 'Net_R', 'Return_ratio', 'Fees_' + unit(), 'Exit_reason', 'Prior_trend', 'Trend_reference_close_UTC', 'EMA20_before_break', 'EMA50_before_break', 'EMA200_before_break'], ...state.result.trades.map(trade => [state.mode, state.strategy, state.symbol, state.interval, trade.side || 'Long', new Date(trade.entryTime * 1000).toISOString(), new Date(trade.exitTime * 1000).toISOString(), trade.entryPrice, trade.stopPrice ?? '', trade.targetPrice ?? '', trade.exitPrice, trade.profit, trade.rMultiple ?? '', trade.return, trade.fees, trade.reason || 'Signal exit', trade.trendBeforeBreakout?.name || '', trade.trendBeforeBreakout ? new Date(trade.trendBeforeBreakout.closeTime * 1000).toISOString() : '', trade.trendBeforeBreakout?.ema20 ?? '', trade.trendBeforeBreakout?.ema50 ?? '', trade.trendBeforeBreakout?.ema200 ?? ''])];
    const blob = new Blob(['\ufeff' + rows.map(row => row.join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob), anchor = document.createElement('a');
    anchor.href = url; anchor.download = `Candrix_${state.symbol}_${state.interval}_${state.mode}_trades.csv`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && state.mode === 'market') { load({ quiet: true }); refreshWatch(); } });
  makeWatchlist(); renderParams(); renderIndicators(); theme(); load(); refreshWatch();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* Online app still works. */ });
})();
