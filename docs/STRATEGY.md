# Counter-trend EMA 50 breakout / retest specification

## Scope

- Candle timeframe: **15 minutes**.
- Indicator: **EMA 50**, seeded with the first 50 closes, then updated with the standard EMA recursion.
- Trend is mandatory: strict **EMA 20 < EMA 50 < EMA 200** permits only an upward reversal setup; strict **EMA 20 > EMA 50 > EMA 200** permits only a downward reversal setup. Mixed ordering permits neither.
- Classify the trend at the completed candle **immediately before** the breakout, using only data available at that close. The EMA 200 must be available; at least 200 completed candles precede an eligible breakout.
- Freeze that trend snapshot for the setup. Changes to EMA order caused by the breakout or during the retest do not invalidate an otherwise valid reversal. There is no extra EMA-slope condition.
- Decisions use completed candles only. There is no requirement that the second candle separately confirm the breakout.

## Setup state

1. With an eligible pre-breakout trend, identify an opposite-direction body cross. For long, a candle opens below its close-calculated EMA 50 and closes above it; short is the reverse. Wick-only crosses do not start a setup.
2. Save that candle as the original breakout anchor.
3. Wait for a later candle to touch EMA 50: its low/high range contains its close-calculated EMA 50 value.
4. Confirm only if that retest candle closes on the breakout side: above for long, below for short. Touches of EMA 20 during the interval do not affect the rule. Candle colour alone is not a confirmation condition.
5. Enter using the confirmed retest close as the simulation reference, with adverse entry slippage and an entry fee.

While waiting, a close on the opposite side cancels the setup. A close exactly on the line does not confirm it. There is no second-candle deadline or fixed waiting-bar expiry. A cancelling candle can start a new setup only if its body and its own completed pre-breakout EMA trend satisfy the counter-trend rule.

EMA 20/200 contact during the retest does not replace the required EMA 50 touch. EMA 20/200 define the prior trend, not an additional retest barrier.

The stored trend snapshot includes its reference candle close time and all three EMA values. The trade history and CSV carry that prior-trend evidence.

All EMA/touch comparisons use completed OHLC and the EMA value at that candle's close. The simulator does not reconstruct the EMA's intrabar path from ticks.

## Stops and targets

The default **Breakout + retest extreme** stop uses the more distant of the two relevant extremes. The alternative **First breakout extreme** uses the original breakout candle alone. Intermediate waiting candles do not replace the anchor.

With adjusted entry price E and stop S:

- Long: price risk R = E − S; target = E + 3R.
- Short: price risk R = S − E; target = E − 3R.

Invalid/non-positive risk distances and non-positive target prices are skipped.

Illustration with zero fees and zero slippage:

| Side | Entry | Breakout extreme | Retest extreme | Default stop | 3R target |
| --- | ---: | ---: | ---: | ---: | ---: |
| Long | 100 | 98 | 97 | 97 | 109 |
| Short | 100 | 102 | 103 | 103 | 91 |

Selecting **First breakout extreme** changes the example targets to 106 and 94 respectively. These are arithmetic illustrations, not price recommendations.

## Position sizing and accounting

The initial account is 1,000 quote-currency units. The initial adjustable risk budget is 1% of available equity. Sizing includes estimated entry fees, stop-exit fees and adverse stop slippage in the planned loss. Gross notional is capped at 1× equity, so the actual planned loss may be below the risk budget.

Only one position can be open at a time. This is a generic directional marked-to-market P&L simulation. It does not execute broker orders or model spot borrowing, CFD margin, broker lot increments or financing.

The 3R target is a **price-distance** target. Net R after fees and slippage may be below 3 even when that target is reached. The CSV's Net_R uses realised net profit divided by the initial price-distance risk in account units.

## Timing and intrabar uncertainty

- Entry happens after evaluating the retest candle's completed close. This is an explicit close-fill approximation; executable live prices may differ.
- Earlier highs/lows of the entry candle cannot trigger the newly opened position's stop or target.
- Stop/target checks begin with the next candle. A stop gap uses that candle's worse opening price, then applies adverse slippage.
- If a later candle touches both levels and its open does not decide the result, stop-first ordering is used. OHLC alone cannot establish the true path.
- A target gap is filled at the target rather than assuming extra favourable execution.
- Open positions are marked to the last completed close, not forcibly liquidated.
- Entry timestamps identify the assumed candle-close time. Exit timestamps identify the candle containing the simulated exit; its exact intrabar second is unknown.

The risk budget is not a maximum-loss guarantee. Gap losses can exceed it. Drawdown is measured at candle closes and can understate intrabar drawdown.

## Baselines

SMA crossover and RSI threshold baselines remain long-only and use following-open fills. They are separate comparison models; the EMA strategy does not inherit their entry or exit rules.
