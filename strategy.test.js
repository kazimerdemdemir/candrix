const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('../strategy.js');
const A = require('../analytics.js');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
const time = i => 1700000100 + i * 900;
const bar = (i, open, high, low, close, closed = true) => ({ time: time(i), closeTime: time(i) + 900, open, high, low, close, vol: 1, closed });
const history = (direction = 'down', count = 200) => Array.from({ length: count }, (_, i) => {
  const close = direction === 'down' ? 120 - i * 0.1 : direction === 'up' ? 80 + i * 0.1 : 100;
  return bar(i, close, close + 0.05, close - 0.05, close);
});
const long = () => [...history('down'), bar(200, 100.1, 104.5, 100, 104), bar(201, 104, 104.1, 102, 103)];
const short = () => [...history('up'), bar(200, 99.9, 100, 95.5, 96), bar(201, 96, 98, 95.9, 97)];
const free = { fee: 0, slippage: 0, stopReference: 'breakout' };

test('Long requires the prior EMA20 < EMA50 < EMA200 downtrend, body break and later retest', () => {
  const bars = long(), analysis = S.analyse(bars), setup = analysis.setups[201];
  assert.equal(analysis.setups.filter(Boolean).length, 1);
  assert.equal(setup.side, 'Long'); assert.equal(setup.stopPrice, 100);
  assert.equal(setup.breakoutTime, time(200)); assert.equal(setup.retestTime, time(201));
  const prior = setup.trendBeforeBreakout;
  assert.equal(prior.name, 'Downtrend'); assert.equal(prior.candleTime, time(199));
  assert.ok(prior.ema20 < prior.ema50 && prior.ema50 < prior.ema200);
  const p = S.backtest(bars, free).openPosition;
  near(p.price, 103); near(p.targetPrice, 112); assert.equal(p.time, time(202));
});
test('Short requires the prior EMA20 > EMA50 > EMA200 uptrend and mirrors the 3R rule', () => {
  const result = S.backtest([...short(), bar(202, 96, 98, 87, 88)], free), trade = result.trades[0];
  assert.equal(trade.side, 'Short'); assert.equal(trade.trendBeforeBreakout.name, 'Uptrend');
  near(trade.entryPrice, 97); near(trade.stopPrice, 100); near(trade.targetPrice, 88);
  near(trade.profit, 30); near(trade.rMultiple, 3);
});
test('Rejects an upward EMA50 breakout/retest in an existing uptrend', () => {
  const bars = [...history('up'), bar(200, 97, 100.5, 96, 100), bar(201, 100, 100.1, 97, 99)];
  assert.equal(S.analyse(bars).setups.filter(Boolean).length, 0);
  assert.equal(S.backtest(bars, free).openPosition, null);
});
test('Rejects a downward EMA50 breakout/retest in an existing downtrend', () => {
  const bars = [...history('down'), bar(200, 104, 104.5, 100, 101), bar(201, 101, 103, 100.5, 102)];
  assert.equal(S.analyse(bars).setups.filter(Boolean).length, 0);
});
test('Mixed EMA order cannot start a counter-trend setup', () => {
  const bars = [...history('flat'), bar(200, 99, 103, 98, 102), bar(201, 102, 102.5, 99.8, 101)];
  assert.equal(S.analyse(bars).setups.filter(Boolean).length, 0);
});
test('Waits for a completed EMA200 reference before the breakout', () => {
  const bars = [...history('down', 199), bar(199, 100.2, 104.5, 100, 104), bar(200, 104, 104.1, 102, 103)];
  assert.equal(S.analyse(bars).setups.filter(Boolean).length, 0);
});
test('Trend is frozen before the breakout even when the breakout itself reverses the EMA order', () => {
  const bars = [...history('down'), bar(200, 100.1, 501, 100, 500), bar(201, 500, 501, 110, 200)];
  const analysis = S.analyse(bars), setup = analysis.setups[201];
  assert.equal(setup.side, 'Long'); assert.equal(setup.trendBeforeBreakout.name, 'Downtrend');
  assert.equal(analysis.currentTrend.name, 'Uptrend');
  assert.ok(S.backtest(bars, free).openPosition);
});
test('A wick crossing without a body crossing is not an eligible reversal', () => {
  const bars = [...history('down'), bar(200, 103, 104.5, 101, 104), bar(201, 104, 104.1, 102, 103)];
  assert.equal(S.analyse(bars).setups.filter(Boolean).length, 0);
});
test('An unfinished retest candle cannot open a position', () => {
  const bars = long(); bars[201].closed = false;
  const result = S.backtest(bars, free);
  assert.equal(result.openPosition, null); assert.equal(result.trades.length, 0); assert.equal(result.barsUsed, 201);
});
test('Entry is at retest close; prior wicks of the entry candle cannot trigger its new SL or TP', () => {
  const bars = long(); bars[201].low = 97; bars[201].high = 116;
  const result = S.backtest(bars, free);
  assert.equal(result.trades.length, 0); assert.ok(result.openPosition);
  near(result.openPosition.price, 103); near(result.openPosition.stopPrice, 100);
});
test('A later target touch closes the long at 3R', () => {
  const result = S.backtest([...long(), bar(202, 104, 113, 102, 112)], free), trade = result.trades[0];
  assert.equal(trade.reason, 'TP 3R'); near(trade.exitPrice, 112);
  near(trade.profit, 30); near(trade.rMultiple, 3); near(result.return, 0.03);
  assert.equal(trade.entryTime, time(202)); assert.equal(trade.exitTime, time(202));
});
test('Both-level candles use conservative stop-first ordering', () => {
  const result = S.backtest([...long(), bar(202, 104, 113, 99, 107)], free);
  assert.equal(result.ambiguous, 1); near(result.trades[0].exitPrice, 100);
  near(result.trades[0].profit, -10); near(result.trades[0].rMultiple, -1);
});
test('Stop gaps use the worse opening price and may exceed the risk budget', () => {
  const result = S.backtest([...long(), bar(202, 97, 99, 96, 98)], free);
  assert.equal(result.trades[0].reason, 'SL gap'); near(result.trades[0].exitPrice, 97);
  near(result.trades[0].profit, -20);
});
test('Fees and adverse slippage apply in both directions and in planned risk', () => {
  const result = S.backtest(long(), { fee: 0.001, slippage: 0.001 }), p = result.openPosition;
  near(p.price, 103 * 1.001); near(p.plannedRisk, 10); near(result.fees, p.units * p.price * 0.001);
  const completed = S.backtest([...long(), bar(202, 97, 99, 96, 98)], { fee: 0.001, slippage: 0.001 });
  near(completed.trades[0].exitPrice, 97 * 0.999); assert.ok(completed.trades[0].profit < -10);
  const s = S.backtest(short(), { fee: 0.001, slippage: 0.001 }).openPosition;
  near(s.price, 97 * 0.999); near(s.plannedRisk, 10);
});
test('Gross exposure remains capped at one times equity', () => {
  const p = S.backtest(long(), { ...free, risk: 0.5 }).openPosition;
  near(p.units * p.price, 1000); assert.ok(p.plannedRisk < 500);
});
test('Retest may arrive later; an intervening reverse close cancels the setup', () => {
  const bars = [...history('down'), bar(200, 100.1, 104.5, 100, 104), bar(201, 104, 105.5, 103, 105), bar(202, 105, 105.5, 102.5, 103.5)];
  const analysis = S.analyse(bars);
  assert.equal(analysis.setups[202].side, 'Long'); assert.equal(analysis.setups[202].confirmationTime, time(202));
  bars[202] = bar(202, 105, 105.5, 99, 101); bars.push(bar(203, 101, 104.5, 100, 104));
  assert.ok(!S.analyse(bars).setups.some(setup => setup?.side === 'Long'));
});
test('Elapsed time alone imposes no second-candle deadline', () => {
  const bars = long(); bars[201].time += 1800; bars[201].closeTime += 1800;
  assert.equal(S.analyse(bars).setups.filter(Boolean).length, 1);
});
test('Future candles cannot change prior trend snapshots, setups or close entries', () => {
  const prefix = long(), future = [...prefix, bar(202, 104, 113, 102, 112), bar(203, 112, 150, 70, 100)];
  assert.deepEqual(S.analyse(future).setups.slice(0, prefix.length), S.analyse(prefix).setups);
  near(S.backtest(future, free).trades[0].entryPrice, S.backtest(prefix, free).openPosition.price);
});
test('Breakout-only stop keeps the original anchor and rejects invalid settings', () => {
  const bars = long(); bars[201].low = 97;
  assert.equal(S.backtest(bars, free).openPosition.stopPrice, 100);
  assert.throws(() => S.backtest(bars, { risk: 0 }), RangeError);
  assert.throws(() => S.backtest(bars, { fee: NaN }), RangeError);
  assert.throws(() => S.analyse(bars, { stopReference: 'invalid' }), RangeError);
  assert.throws(() => S.analyse(bars, { period: 20 }), RangeError);
});
test('Breakout-plus-retest stop includes the later extreme as selected', () => {
  const bars = long(); bars[201].low = 97;
  const combined = S.backtest(bars, { fee: 0, slippage: 0 }).openPosition, original = S.backtest(bars, free).openPosition;
  near(combined.stopPrice, 97); near(combined.targetPrice, 121);
  near(original.stopPrice, 100); near(original.targetPrice, 112);
});
test('A neutral second-candle close on EMA50 can precede a later confirming retest', () => {
  const bars = [...history('down'), bar(200, 100.1, 104.5, 100, 104)];
  const neutral = A.ema(bars.map(b => b.close), 50).at(-1);
  bars.push(bar(201, 104, 104.1, neutral - 0.02, neutral), bar(202, neutral, 104, neutral - 0.1, 103));
  const analysis = S.analyse(bars);
  assert.equal(analysis.setups[201], null); assert.equal(analysis.setups[202].side, 'Long');
  near(S.backtest(bars, free).openPosition.price, 103);
});
test('EMA20 contact does not invalidate a retest that also touches EMA50 and closes correctly', () => {
  const bars = long(); bars[201].low = 97;
  const e20 = A.ema(bars.map(b => b.close), 20).at(-1);
  assert.ok(bars[201].low <= e20 && bars[201].high >= e20);
  assert.equal(S.analyse(bars).setups[201].side, 'Long');
});
test('EMA20 contact alone cannot replace the mandatory EMA50 retest', () => {
  const bars = [...history('down'), bar(200, 100.1, 501, 100, 500), bar(201, 150, 200, 140, 160)];
  const e20 = A.ema(bars.map(b => b.close), 20).at(-1), analysis = S.analyse(bars);
  assert.ok(bars[201].low <= e20 && bars[201].high >= e20);
  assert.ok(analysis.average[201] < bars[201].low);
  assert.equal(analysis.setups[201], null);
});
