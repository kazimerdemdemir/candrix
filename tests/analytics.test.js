const { test } = require('node:test');
const assert = require('node:assert/strict');
const A = require('../analytics.js');
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
const bar = (i, open, close = open, closed = true) => ({ time: 1700000000 + i * 3600, open, close, high: Math.max(open, close), low: Math.min(open, close), vol: 1, closed });

test('SMA and EMA have an explicit warm-up and a simple-average seed', () => {
  assert.deepEqual(A.sma([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  assert.deepEqual(A.ema([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  assert.deepEqual(A.ema([1, 2], 3), [null, null]);
  assert.throws(() => A.ema([1], 0), RangeError);
});
test('Wilder RSI is neutral for a flat market and reaches limits on one-way moves', () => {
  assert.deepEqual(A.rsi([10, 10, 10, 10], 2), [null, null, 50, 50]);
  assert.deepEqual(A.rsi([1, 2, 3, 4], 2), [null, null, 100, 100]);
  assert.deepEqual(A.rsi([4, 3, 2, 1], 2), [null, null, 0, 0]);
});
test('Bollinger uses population deviation and MACD respects warm-up', () => {
  const b = A.bollinger([1, 2, 3], 3, 2);
  near(b.upper[2], 2 + 2 * Math.sqrt(2 / 3));
  near(b.lower[2], 2 - 2 * Math.sqrt(2 / 3));
  const m = A.macd(Array.from({ length: 60 }, (_, i) => i + 1));
  assert.equal(m.line[24], null); assert.equal(m.signal[32], null);
  near(m.line[25], 7); near(m.signal[33], 7); near(m.histogram[33], 0);
});
test('Indicators and crossover signals do not use future candles', () => {
  const values = Array.from({ length: 80 }, (_, i) => 100 + Math.sin(i / 4) * 10);
  for (const indicator of [v => A.ema(v, 20), v => A.rsi(v, 14), v => A.macd(v).signal]) {
    assert.deepEqual(indicator(values).slice(0, 50), indicator(values.slice(0, 50)));
  }
  const bars = values.map((v, i) => bar(i, v));
  assert.deepEqual(A.signals(bars, 'sma', { fast: 3, slow: 8 }).orders.slice(0, 50), A.signals(bars.slice(0, 50), 'sma', { fast: 3, slow: 8 }).orders);
  assert.throws(() => A.signals(bars, 'sma', { fast: 8, slow: 3 }), RangeError);
});
test('Close signals fill only at the following open; fees and slippage apply in both directions', () => {
  const bars = [bar(0, 100), bar(1, 120, 130), bar(2, 200, 210), bar(3, 180, 170)];
  const result = A.backtest(bars, [1, 0, -1, 1], { fee: 0.001, slippage: 0.01 });
  const entry = 120 * 1.01, exit = 180 * 0.99, qty = 1000 / (entry * 1.001);
  assert.equal(result.trades.length, 1);
  assert.equal(result.trades[0].entryTime, bars[1].time);
  assert.equal(result.trades[0].exitTime, bars[3].time);
  near(result.trades[0].entryPrice, entry); near(result.trades[0].exitPrice, exit);
  near(result.equity.at(-1).value, qty * exit * 0.999);
  near(result.fees, qty * (entry + exit) * 0.001);
  near(result.benchmark[0].value, 1000 / (1.01 * 1.001));
  assert.equal(result.openPosition, null); // Last signal has no next bar.
});
test('Unfinished last candle cannot create a fill, profit or a win', () => {
  const bars = [bar(0, 100), bar(1, 110, 120), bar(2, 130, 1000000, false)];
  const result = A.backtest(bars, [1, -1, -1], { fee: 0, slippage: 0 });
  assert.equal(result.barsUsed, 2); assert.equal(result.equity.length, 2);
  assert.equal(result.trades.length, 0); assert.equal(result.wins, 0);
  assert.ok(result.openPosition); near(result.equity.at(-1).value, 1000 * 120 / 110);
});
test('Drawdown uses marked close equity and benchmark applies the same entry costs', () => {
  const bars = [bar(0, 100), bar(1, 100, 120), bar(2, 120, 60)];
  const result = A.backtest(bars, [1, 0, 0], { fee: 0, slippage: 0 });
  near(result.maxDrawdown, 0.5); near(result.return, -0.4); near(result.benchmarkReturn, -0.4);
});
test('Empty data and invalid costs are handled explicitly', () => {
  assert.equal(A.backtest([], []).barsUsed, 0);
  assert.throws(() => A.backtest([], [], { fee: -0.1 }), RangeError);
  assert.throws(() => A.backtest([], [], { slippage: NaN }), RangeError);
});
