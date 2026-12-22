# Case study — from a discretionary idea to a testable workflow

## Problem

A chart pattern described as “break EMA 50, retest and confirm” leaves important questions unanswered: which candle is complete, what counts as a touch, when the entry occurs, which candle anchors the stop and how costs affect the result. A visually convincing backtest can hide these assumptions.

Candrix makes the inputs and state transitions explicit and keeps a working interface around them.

## Product decisions

- The main strategy uses 15-minute candles and a pre-breakout EMA 20/50/200 trend filter. It accepts a reversal against that trend, not every EMA 50 cross. The filter uses the previous completed close and is frozen so the breakout cannot rewrite its own context.
- The user refined confirmation to an actual EMA 50 retest plus a completed close on the breakout side. The second candle has no special role.
- EMA 20 and EMA 200 define the prior trend; an EMA 20 touch during the later retest is irrelevant to confirmation.
- Both supported stop references are visible in the interface because their different definitions produce different 3R targets.
- Market data and synthetic demonstrations are explicitly separated; an outage does not silently replace real prices.

## Engineering decisions

The app keeps the runtime small: a Python standard-library server and vanilla JavaScript. The chart library is bundled locally to remove reliance on a failing CDN URL. Pure calculation modules can be tested independently of the browser.

The EMA simulator is separate from the older baseline simulator because close-referenced entry and long/short accounting differ materially from next-open, long-only fills.

A key regression test verifies that the entry candle's earlier wick cannot retrospectively hit a stop or target for a position that only opened at its close. Other tests reject trend-following and mixed-order setups, require EMA 200 history, freeze the pre-breakout reference even when the breakout changes the stack, and cover future-data independence, stop gaps, both-level candles, first-anchor preservation, short symmetry and costs.

## Evidence

The local validation record includes 45 automated tests and 16 browser scenarios. API tests mock provider replies. Browser scenarios include data outages, rapid symbol changes, offline app-shell use and five viewport widths. These checks show functional behaviour, not evidence that the strategy is profitable.

## Role and AI assistance

Kazım Erdem Demir initiated the product direction, defined and refined the trading rules, and worked through the local setup. AI assistance was used extensively for implementation, debugging, test development and documentation.

This is appropriate to present as an **AI-assisted personal FinTech project**. A portfolio discussion should distinguish product/domain decisions from independently authored engineering work and explain the assumptions the presenter understands.

## Next validation work

A stronger research study would use longer, versioned datasets, separate development and evaluation periods, richer transaction-cost assumptions and broker-specific execution constraints. A live public product would also need a production server, multi-user persistence, rate control and appropriate data rights.
