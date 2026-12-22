# Candrix

**Market analysis and an EMA 50 counter-trend breakout / retest strategy lab.**

Candrix turns a discretionary trading idea into explicit rules that can be inspected, simulated and tested. It combines financial charts, market-data handling and a long/short strategy model in an English-language, responsive workspace.

This is a personal FinTech portfolio project developed with AI assistance. It demonstrates product scoping, translating domain requirements into testable logic, data-source handling and validation. It is a local research prototype, not a broker execution service.

## Demo

https://github.com/user-attachments/assets/7890ced9-ec5d-49a5-be5b-daab7ce8bc94

## For reviewers

- [Visual project overview (PDF)](docs/Candrix_Project_Overview.pdf): the product, my contribution and the validation approach.
- [Process map and acceptance criteria](docs/PROCESS_MANAGEMENT.md): how an evolving idea became an explicit workflow.
- [Case study](docs/CASE_STUDY.md) and [validation record](docs/VALIDATION.md): decisions, evidence and remaining work.

## Preview

![Candrix desktop workspace with a clearly labelled sample-data chart](docs/screenshots/candrix-desktop.png)

*Screenshots use the app's labelled synthetic sample-data mode. Prices and returns in them are illustrative, not live market results.*

[Mobile screenshot](docs/screenshots/candrix-mobile.png) · [Strategy specification](docs/STRATEGY.md) · [Case study](docs/CASE_STUDY.md) · [Demo script](docs/DEMO_SCRIPT.md)

## Try it locally

Python 3.10+ is the only application requirement. Extract or clone the repository, open Terminal in its root directory and run:

```bash
python3 server.py
```

Open <http://127.0.0.1:8000>. Choose **Sample data** for a self-contained demonstration, or **Market data** for provider requests. Keep Terminal open; stop with **Control+C**.

If port 8000 is occupied:

```bash
PORT=8001 python3 server.py
```

No framework, Node package or Python package installation is required to run the app. [More setup and macOS certificate help](docs/QUICKSTART.md).

If files were uploaded manually, first check that the repository includes its required folders and assets:

```bash
python3 scripts/check_repository.py
```

## The main strategy

The main strategy uses **15-minute candles and a pre-existing EMA 20/50/200 trend**. Only an EMA 50 break against that trend can start a setup. The trend is measured at the completed candle immediately before the breakout and frozen for that setup. The second candle has no special role; a later EMA 50 retest and confirming close complete the entry.

| Stage | Long | Short |
| --- | --- | --- |
| Prior trend, before breakout | EMA 20 < EMA 50 < EMA 200: downtrend | EMA 20 > EMA 50 > EMA 200: uptrend |
| Body breakout against that trend | Opens below EMA 50 and closes above it | Opens above EMA 50 and closes below it |
| Wait | A later candle must touch EMA 50 | A later candle must touch EMA 50 |
| Confirmation | Retest candle closes above EMA 50 | Retest candle closes below EMA 50 |
| Entry reference | Confirmed retest candle close, adjusted for slippage | Confirmed retest candle close, adjusted for slippage |
| Default stop | Lower of the breakout and retest candle lows | Higher of the breakout and retest candle highs |
| Target | Entry + 3 × entry-to-stop distance | Entry − 3 × entry-to-stop distance |
| Pending setup cancelled | A candle closes below EMA 50 before confirmation | A candle closes above EMA 50 before confirmation |

EMA 20 and EMA 200 are mandatory for classifying the **pre-breakout trend**. An EMA 20 touch during the **later retest** does not change confirmation. Mixed EMA order, insufficient EMA 200 history and breaks in the original trend direction are rejected. The pre-breakout classification is not rechecked after the break: the reversal itself may change the EMA order. At least 200 completed candles are needed before the breakout. No separate candle-colour or EMA-slope condition is added.

The **Stop reference** selector also offers **First breakout extreme**, using only the original breakout candle's low/high. This makes the selected stop rule visible rather than hiding it in the implementation. All targets remain 3R before costs.

[Full specification and modelling assumptions](docs/STRATEGY.md).

## What the app includes

- EMA 20/50/200, Bollinger Bands, volume where available, RSI and MACD.
- Counter-trend EMA 50 long/short simulator plus SMA and RSI baseline strategies.
- Closed-trade history with side, entry, stop, target, exit reason and CSV export.
- A simulated trade-plan panel and entry/SL/3R chart lines for an open simulated position.
- Explicit market/sample modes, request cancellation during rapid symbol changes and stale-data labelling after refresh errors.
- Dark/light themes, responsive layouts and browser-local preferences.
- A PWA app shell. Its service worker caches interface files, not market API responses.

## Data sources

| Market | Source | Current behaviour |
| --- | --- | --- |
| BTC, ETH, SOL, BNB, XRP, ADA / USDT | Binance public market-data API | 500 candles; chart polling every 30 seconds; watchlist every 60 seconds |
| Gold, silver, EUR/USD, GBP/USD, USD/JPY | Optional Twelve Data adapter | Requires a server-side key and relevant provider access; selected chart polling every 120 seconds |
| Sample mode | Local deterministic synthetic generator | Clearly labelled; does not silently replace unavailable market data |

The main EMA strategy is fixed to 15 minutes. The baseline strategies also support 1m, 5m, 30m, 1h, 4h and daily charts. This is candle polling, not a streaming tick feed.

Configure gold/forex through the blank `.env.example` template; keep the real `.env` local. Provider coverage, limits and display rights must be checked before using data in a public service. An OANDA adapter is not connected in this version.

## Architecture

| Component | Responsibility |
| --- | --- |
| `server.py` | Fixed provider endpoints, payload validation, short-lived cache and allowed static files |
| `app.js`, `index.html`, `styles.css` | UI, chart state, preferences, data mode and trade-plan rendering |
| `analytics.js` | Shared indicators and baseline simulations |
| `strategy.js` | Pre-breakout EMA trend classification, counter-trend setups and position simulation |
| `tests/` | Indicator, strategy, API and optional browser scenarios |
| `vendor/` | Locally bundled chart library and preserved third-party notices |

Separating indicator calculations, setup detection and execution accounting makes a rule change testable without running the UI.

## Validation

**Local checks: 45 automated tests passed** — 31 JavaScript indicator/strategy tests and 14 Python server/API tests. **16 browser scenarios** cover the UI and error/offline paths. The detailed validation record is in [docs/VALIDATION.md](docs/VALIDATION.md).

```bash
node --test tests/*.test.js
python3 -m unittest discover -s tests -p 'test_*.py' -v
```

Node 18+ is required only for JavaScript tests. The optional browser script needs Playwright and Chromium. Tests use controlled provider fixtures and do not require a real data token.

A GitHub Actions workflow runs Python and Node tests and checks the repository layout. Once uploaded, inspect **Actions → Tests**; local results do not assert that a GitHub-hosted run has already passed. Deno is not an application or test dependency.

## Research assumptions

The default simulation starts with 1,000 units of the pair's quote currency. Risk budget is an adjustable input, initially 1%, and gross exposure is capped at 1× equity. This directional P&L model does not model broker lot sizes, margin, borrowing or financing.

The main strategy assumes a fill referenced to the confirmation close, with adverse slippage and fees. A live fill at that exact close is not guaranteed. Stops/targets are checked only in subsequent candles. If both are touched in a later candle, the simulator conservatively assumes the stop first; stop gaps use the worse opening price. Actual loss can exceed the planned risk. Drawdown uses candle-close equity.

The baseline strategies retain their next-open execution model. Buy-and-hold is a fully allocated reference, whereas the main strategy is risk-sized. Historical results are not a promise of profit.

## Development roadmap

- Broader data-quality checks and longer historical datasets.
- Drawing tools and saved chart annotations.
- Persistent server-side price alerts.
- An OANDA integration if eligible v20 API access is established.
- Production hosting and multi-user persistence.

## Authorship and third-party software

Portfolio owner and trading-rule definition: **Kazım Erdem Demir**. Implementation, documentation and tests were developed with AI assistance and should be discussed as such in an interview.

Candrix uses TradingView Lightweight Charts 4.1.3. Its Apache 2.0 licence, NOTICE and bundled dependency notices are preserved in `vendor/`. Candrix is independent of TradingView. No separate open-source licence has been selected for the original application code in this portfolio package.
