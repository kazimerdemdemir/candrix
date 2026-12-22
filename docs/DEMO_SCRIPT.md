# Interview demo and CV wording

## 45-second introduction

> Candrix is my AI-assisted personal FinTech project. I wanted to turn a discretionary trading idea into an explicit, testable workflow. The app combines market-data handling, chart visualisation and a strategy simulator. The main rule first classifies the completed pre-breakout EMA 20/50/200 trend, then requires an EMA 50 body break in the opposite direction, a retest and a confirming 15-minute close, with a 3R price target. I refined the requirements and trading rules, used AI assistance for implementation and validation, and documented the execution assumptions instead of treating a backtest as a promise of profit.

## Two-minute walkthrough

1. Open the app and choose **Sample data**. Explain that this is labelled synthetic data, so the presentation does not depend on a provider connection.
2. Show **Counter-trend EMA 50 · 15m**. Explain the prior EMA order, opposite-direction body cross, later EMA 50 touch and confirming close. The second candle is not a special requirement.
3. Show **Stop reference**. Explain why changing from the first candle's extreme to the breakout-plus-retest extreme changes the risk distance and target.
4. Open **Trade history**. Show a long/short example, its pre-breakout trend, stop, target and exit reason. If no trade is currently open, explain that the trade-plan panel correctly shows no simulated position.
5. Change fees or slippage and explain why gross 3R and net return differ.
6. Open GitHub's test files. Show the test ensuring entry-candle wicks cannot trigger a position that opened only at the close. If an Actions run is green, show that actual run.

## Useful technical questions

| Question | What to explain |
| --- | --- |
| Why use the previous close for trend? | The breakout itself can change EMA order; the setup must use the context that existed before it. |
| Why a separate strategy module? | It separates setup detection and execution accounting from charts and baseline models. |
| How do you handle uncertainty within a candle? | Entry-candle history is excluded; later both-level candles use stop-first ordering. |
| What happens when the source fails? | Error or stale-data labelling; no silent synthetic replacement. |
| What does risk budget mean? | Planned stop loss including estimated costs, subject to a 1× exposure cap; gaps can exceed it. |
| What did AI do? | Implementation, debugging, tests and documentation; be open about the extent of assistance. |
| Is it a deployed trading system? | It is a local research prototype with no broker order execution. |

## CV project entry

**Candrix — Personal FinTech Project (AI-assisted)**

- Defined a trend-filtered EMA 50 reversal/retest trading workflow and developed an AI-assisted Python/JavaScript prototype with long/short simulation, technical indicators and explicit execution assumptions.
- Added a documented validation workflow with 45 automated tests, browser checks, CSV trade exports and a GitHub Actions configuration.

Use the GitHub repository URL as the project link. Only claim a public live demo after an actual hosting deployment exists. Do not claim independent manual authorship, production trading results or real-user adoption that has not occurred.
