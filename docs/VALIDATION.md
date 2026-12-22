# Local validation record

Date: 22 December 2026. Project version: 0.3.1.

| Check | Result |
| --- | --- |
| JavaScript indicator and baseline tests | 8 passed |
| Counter-trend EMA 50 strategy/accounting tests | 23 passed |
| Python server/API contract tests | 14 passed |
| Automated unit/API total | **45 passed** |
| Browser scenarios | **16 passed** |
| Workflow YAML, relative documentation links and clean package | Checked locally |
| Repository completeness and local Markdown links | Checked with `scripts/check_repository.py` |

## Strategy coverage

- Strict pre-breakout EMA 20/50/200 ordering permits only the opposite breakout direction.
- Trend-following breaks, mixed EMA order and insufficient EMA 200 history are rejected.
- Trend is frozen before the breakout, even if the breakout itself changes the order.

- Body crossing versus wick-only contact.
- Long/short symmetry and 3R distance calculations.
- Actual EMA 50 retest with a completed close on the breakout side.
- Retests after later candles; a second-candle confirmation is not required.
- Cancellation on an intervening opposite close.
- Excluding unfinished candles.
- Entry-candle highs/lows cannot retrospectively trigger a newly opened position.
- First-breakout and breakout-plus-retest stop references.
- Adverse slippage, two-sided fees, risk sizing and the 1× exposure cap.
- Stop gaps and conservative stop-first handling of both-level candles.
- Earlier setups remain unchanged when future candles are appended.

## Browser coverage

Chart rendering, the 15-minute strategy lock, indicators, preferences, baseline parameters, CSV exports, missing forex configuration, explicit sample data, rapid symbol changes, failed-refresh recovery, watchlist outages, stop selection, pre-breakout trend display/CSV evidence and offline app-shell behaviour.

Viewport widths: 320, 375, 390, 768 and 1440 pixels. Headless Chromium was used; this does not assert real iOS/Safari or Android device validation.

Screenshots are actual captures of the application in labelled synthetic-data mode. They contain no broker account, API token or personal financial information.

## Limits

The API and browser checks use controlled provider fixtures. No new claim is made about live-provider availability, production load, real trading performance or public deployment. The original Binance connection was checked separately during earlier development. OANDA is not connected.

A Python/Node GitHub Actions workflow is included. During the public-repository review on 22 December 2026, the uploaded repository had an unrelated Deno template with failed runs and was missing the `docs`, `tests` and `vendor` folders. The prepared update restores the required layout and supplies the intended workflow. Its first hosted run still needs to be inspected after applying that update. Local passing tests do not establish a passing hosted run.

The local runtime used Python 3.12, Node 24 and Chromium 158. The workflow additionally requests Python 3.14; that matrix result remains to be verified on GitHub. Application code and trading rules are unchanged by this portfolio documentation/layout update.

## Reproduction

```bash
python3 scripts/check_repository.py
node --test tests/*.test.js
python3 -m unittest discover -s tests -p 'test_*.py' -v
```

Optional browser scenarios:

```bash
python3 tests/browser_smoke.py
```

The browser command requires Playwright and its Chromium installation, or a valid `CHROMIUM_EXECUTABLE` path. These test tools are not runtime application dependencies.
