# Run Candrix locally

Python 3.10+ is the only application requirement. No build, Node package or Python package installation is needed for normal use.

1. Download the repository using **Code → Download ZIP**, then extract it. Or clone it using the URL shown in GitHub's Code menu.
2. Open Terminal in the extracted project directory, where `server.py` is located.
3. Run:

```bash
python3 server.py
```

4. Open <http://127.0.0.1:8000> in your browser. Keep Terminal open. Stop with **Control+C**.

If port 8000 is occupied:

```bash
PORT=8001 python3 server.py
```

Open <http://127.0.0.1:8001> instead.

## Data modes

- **Market data** requests actual provider data. Crypto uses Binance's public API. Gold and forex need a configured Twelve Data key and the relevant plan/access.
- **Sample data** generates synthetic candles locally. The chart, results and watchlist explicitly label this mode. It is suitable for a repeatable demonstration, not market decisions.

## Optional gold and forex key

Copy `.env.example` to `.env` only if you have not already created a private `.env`:

```bash
cp .env.example .env
```

Edit `.env` on your own computer, set `TWELVE_DATA_API_KEY`, save and restart the server. Keep that file private. The public repository should contain only the blank `.env.example` template.

## macOS certificate setup

If a python.org macOS installation reports `CERTIFICATE_VERIFY_FAILED`, complete the `Install Certificates.command` step in the matching `/Applications/Python 3.x/` folder. For Python 3.14:

```bash
open "/Applications/Python 3.14/Install Certificates.command"
```

Wait for `update complete`, then restart the app. HTTPS verification should remain enabled.

Official instructions: <https://docs.python.org/3.14/using/mac.html>.

## Automated checks

Python server/API tests:

```bash
python3 -m unittest discover -s tests -p 'test_*.py' -v
```

JavaScript indicator/backtest tests (Node 18+ required only for this check):

```bash
node --test tests/*.test.js
```

The optional `tests/browser_smoke.py` requires Playwright and Chromium. It uses synthetic provider fixtures; no market API secret is needed.

## Hosting

The included server is for local development. Uploading the repository to GitHub makes source code and documentation available; it does not run the Python server. GitHub Pages serves static files and cannot execute this Python backend. A public live app needs a suitable production server, HTTPS and appropriate market-data display rights.

Reference: <https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site>.
