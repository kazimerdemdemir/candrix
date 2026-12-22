"""Candrix 0.3.1 — local-only development server, Python 3.10+ standard library."""
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from zoneinfo import ZoneInfo
import json
import math
import mimetypes
import os
import time
import urllib.error
import urllib.parse
import urllib.request

FOLDER = Path(__file__).resolve().parent
VERSION = "0.3.1"
BINANCE = "https://data-api.binance.vision/api/v3"
TWELVE = "https://api.twelvedata.com/time_series"
INTERVALS = {"1m": 60, "5m": 300, "15m": 900, "30m": 1800,
             "1h": 3600, "4h": 14400, "1d": 86400}
TWELVE_INTERVALS = {"1m": "1min", "5m": "5min", "15m": "15min",
                    "30m": "30min", "1h": "1h", "4h": "4h", "1d": "1day"}
INSTRUMENTS = [
    {"symbol": "BTCUSDT", "label": "BTC / USDT", "name": "Bitcoin", "market": "crypto", "decimals": 2},
    {"symbol": "ETHUSDT", "label": "ETH / USDT", "name": "Ethereum", "market": "crypto", "decimals": 2},
    {"symbol": "SOLUSDT", "label": "SOL / USDT", "name": "Solana", "market": "crypto", "decimals": 3},
    {"symbol": "BNBUSDT", "label": "BNB / USDT", "name": "BNB", "market": "crypto", "decimals": 2},
    {"symbol": "XRPUSDT", "label": "XRP / USDT", "name": "XRP", "market": "crypto", "decimals": 4},
    {"symbol": "ADAUSDT", "label": "ADA / USDT", "name": "Cardano", "market": "crypto", "decimals": 4},
    {"symbol": "XAUUSD", "label": "XAU / USD", "name": "Gold", "market": "forex", "decimals": 2},
    {"symbol": "XAGUSD", "label": "XAG / USD", "name": "Silver", "market": "forex", "decimals": 3},
    {"symbol": "EURUSD", "label": "EUR / USD", "name": "Euro / US dollar", "market": "forex", "decimals": 5},
    {"symbol": "GBPUSD", "label": "GBP / USD", "name": "British pound / US dollar", "market": "forex", "decimals": 5},
    {"symbol": "USDJPY", "label": "USD / JPY", "name": "US dollar / Japanese yen", "market": "forex", "decimals": 3},
]
BY_SYMBOL = {item["symbol"]: item for item in INSTRUMENTS}
CRYPTO_SYMBOLS = [item["symbol"] for item in INSTRUMENTS if item["market"] == "crypto"]
CACHE = {}
CACHE_LOCK = Lock()
KEY_LOCKS = {}
STATIC_FILES = {"index.html", "app.js", "analytics.js", "strategy.js", "styles.css", "sw.js",
                "manifest.webmanifest", "icon-192.webp", "icon-512.webp",
                "vendor/lightweight-charts.js", "vendor/LICENSE-lightweight-charts.txt",
                "vendor/NOTICE-lightweight-charts.txt"}
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("image/webp", ".webp")


def load_local_settings():
    """Only accept documented settings; environment values take precedence."""
    path = FOLDER / ".env"
    if path.is_file():
        for line in path.read_text(encoding="utf-8").splitlines():
            name, sep, value = line.strip().partition("=")
            if sep and name in {"TWELVE_DATA_API_KEY", "HOST", "PORT"}:
                value = value.strip()
                if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                    value = value[1:-1]
                os.environ.setdefault(name, value)


class MarketError(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message


def fetch_json(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Candrix/" + VERSION})
    try:
        with urllib.request.urlopen(request, timeout=12) as response:
            return json.loads(response.read(2_000_000))
    except urllib.error.HTTPError as error:
        if error.code == 429:
            raise MarketError(503, "rate_limit", "The data provider rate limit was reached. Please retry later.") from None
        if error.code in {401, 403}:
            raise MarketError(502, "provider_access", "The data provider denied access. Check your API key, plan and regional availability.") from None
        raise MarketError(502, "provider_http", "The data provider could not complete the request.") from None
    except (OSError, ValueError):
        # Never return a requested URL, exception text or API key to the browser.
        raise MarketError(502, "provider_unavailable", "The data provider could not be reached. Check your internet connection and try again.") from None


def cached(key, ttl, loader):
    """Serialize equal requests and bound keys to the finite instrument catalog."""
    with CACHE_LOCK:
        lock = KEY_LOCKS.setdefault(key, Lock())
    with lock:
        hit = CACHE.get(key)
        if hit and time.monotonic() - hit[0] < ttl:
            return hit[1]
        result = loader()
        CACHE[key] = (time.monotonic(), result)
        return result


def normalized_bars(rows):
    if not isinstance(rows, list) or not rows:
        raise MarketError(502, "invalid_data", "The data provider did not return valid candle data.")
    try:
        for bar in rows:
            prices = [bar[key] for key in ("open", "high", "low", "close")]
            if not all(math.isfinite(value) and value > 0 for value in prices):
                raise ValueError()
            if bar["low"] > min(bar["open"], bar["close"]) or bar["high"] < max(bar["open"], bar["close"]):
                raise ValueError()
            if not math.isfinite(bar["time"]) or bar["time"] <= 0 or bar["closeTime"] <= bar["time"]:
                raise ValueError()
            if bar["vol"] is not None and (not math.isfinite(bar["vol"]) or bar["vol"] < 0):
                raise ValueError()
        rows = sorted(rows, key=lambda bar: bar["time"])
        if len({bar["time"] for bar in rows}) != len(rows):
            raise ValueError()
    except (KeyError, TypeError, ValueError):
        raise MarketError(502, "invalid_data", "The data provider candle data could not be validated.") from None
    return rows


def binance_bars(symbol, interval):
    query = urllib.parse.urlencode({"symbol": symbol, "interval": interval, "limit": 500})
    raw = fetch_json(f"{BINANCE}/klines?{query}")
    now = time.time()
    try:
        rows = [{"time": int(row[0]) // 1000, "open": float(row[1]),
                 "high": float(row[2]), "low": float(row[3]), "close": float(row[4]),
                 "vol": float(row[5]), "closeTime": (int(row[6]) + 1) // 1000,
                 "closed": (int(row[6]) + 1) / 1000 <= now} for row in raw]
    except (TypeError, ValueError, IndexError, KeyError):
        raise MarketError(502, "invalid_data", "Binance did not return valid candle data.") from None
    return {"symbol": symbol, "interval": interval, "provider": "Binance",
            "fetched_at": int(now), "refresh_seconds": 30, "bars": normalized_bars(rows)}


def twelve_bars(symbol, interval):
    api_key = os.environ.get("TWELVE_DATA_API_KEY", "").strip()
    if not api_key:
        raise MarketError(503, "provider_not_configured", "Gold and forex require a Twelve Data connection. Configure .env as described in README.md or choose sample data mode.")
    provider_symbol = symbol[:3] + "/" + symbol[3:]
    query = urllib.parse.urlencode({"symbol": provider_symbol, "interval": TWELVE_INTERVALS[interval],
                                    "outputsize": 500, "timezone": "UTC", "order": "asc", "apikey": api_key})
    raw = fetch_json(f"{TWELVE}?{query}")
    if not isinstance(raw, dict) or raw.get("status") != "ok":
        code = str(raw.get("code", "")) if isinstance(raw, dict) else ""
        message = "Twelve Data did not return data. Check that your API key is valid and your plan covers this symbol."
        if code == "429":
            raise MarketError(503, "rate_limit", "The Twelve Data rate limit was reached. Check your plan limits and retry later.")
        raise MarketError(502, "provider_access", message)
    now = time.time()
    rows = []
    try:
        # Twelve Data ignores timezone=UTC for daily bars; honor its exchange timezone.
        tz = ZoneInfo(raw.get("meta", {}).get("exchange_timezone", "UTC") if interval == "1d" else "UTC")
        for row in raw["values"]:
            opened = datetime.fromisoformat(row["datetime"])
            if opened.tzinfo is None:
                opened = opened.replace(tzinfo=tz)
            closed = opened + timedelta(seconds=INTERVALS[interval])
            rows.append({"time": int(opened.timestamp()), "open": float(row["open"]),
                         "high": float(row["high"]), "low": float(row["low"]), "close": float(row["close"]),
                         "vol": float(row["volume"]) if row.get("volume") is not None else None,
                         "closeTime": int(closed.timestamp()), "closed": closed.timestamp() <= now})
    except (TypeError, ValueError, KeyError):
        raise MarketError(502, "invalid_data", "Twelve Data candles could not be validated.") from None
    return {"symbol": symbol, "interval": interval, "provider": "Twelve Data",
            "fetched_at": int(now), "refresh_seconds": 120, "bars": normalized_bars(rows)}


def crypto_quotes():
    query = urllib.parse.urlencode({"symbols": json.dumps(CRYPTO_SYMBOLS, separators=(",", ":"))})
    raw = fetch_json(f"{BINANCE}/ticker/24hr?{query}")
    try:
        quotes = [{"symbol": row["symbol"], "price": float(row["lastPrice"]),
                   "change": float(row["priceChangePercent"]) / 100} for row in raw]
        if len(quotes) != len(CRYPTO_SYMBOLS) or {row["symbol"] for row in quotes} != set(CRYPTO_SYMBOLS):
            raise ValueError()
        if not all(math.isfinite(row["price"]) and row["price"] > 0 and math.isfinite(row["change"]) for row in quotes):
            raise ValueError()
    except (TypeError, ValueError, KeyError):
        raise MarketError(502, "invalid_data", "Watchlist data could not be validated.") from None
    return {"provider": "Binance", "fetched_at": int(time.time()), "quotes": quotes}


class Handler(BaseHTTPRequestHandler):
    def send_body(self, status, body, content_type="application/json; charset=utf-8", extra_headers=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for key, value in (extra_headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def send_json(self, status, value):
        self.send_body(status, json.dumps(value, ensure_ascii=False, allow_nan=False).encode("utf-8"))

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        url = urllib.parse.urlsplit(self.path)
        try:
            if url.path == "/api/health":
                return self.send_json(200, {"version": VERSION, "forex_configured": bool(os.environ.get("TWELVE_DATA_API_KEY", "").strip())})
            if url.path == "/api/quotes":
                return self.send_json(200, cached(("quotes",), 20, crypto_quotes))
            if url.path == "/api/klines":
                query = urllib.parse.parse_qs(url.query, keep_blank_values=True)
                if set(query) - {"symbol", "interval"} or any(len(values) != 1 for values in query.values()):
                    raise MarketError(400, "invalid_request", "Invalid request parameters.")
                symbol = query.get("symbol", ["BTCUSDT"])[0].upper()
                interval = query.get("interval", ["4h"])[0]
                if symbol not in BY_SYMBOL or interval not in INTERVALS:
                    raise MarketError(400, "invalid_request", "Invalid symbol or timeframe.")
                is_crypto = BY_SYMBOL[symbol]["market"] == "crypto"
                loader = binance_bars if is_crypto else twelve_bars
                value = cached((symbol, interval), 20 if is_crypto else 120, lambda: loader(symbol, interval))
                return self.send_json(200, value)
            if url.path.startswith("/api/"):
                raise MarketError(404, "not_found", "This API endpoint was not found.")
            name = "index.html" if url.path == "/" else urllib.parse.unquote(url.path).lstrip("/")
            if name not in STATIC_FILES:
                return self.send_body(404, b"Not found", "text/plain; charset=utf-8")
            path = FOLDER / name
            if not path.is_file():
                return self.send_body(404, b"Not found", "text/plain; charset=utf-8")
            content_type = mimetypes.guess_type(name)[0] or "application/octet-stream"
            headers = {"Service-Worker-Allowed": "/"} if name == "sw.js" else None
            return self.send_body(200, path.read_bytes(), content_type, headers)
        except MarketError as error:
            return self.send_json(error.status, {"error": {"code": error.code, "message": error.message}})
        except Exception:
            return self.send_json(500, {"error": {"code": "internal_error", "message": "The request could not be completed."}})


if __name__ == "__main__":
    load_local_settings()
    host = os.environ.get("HOST", "127.0.0.1")
    try:
        port = int(os.environ.get("PORT", "8000"))
        server = ThreadingHTTPServer((host, port), Handler)
    except (ValueError, OSError) as error:
        raise SystemExit("The server could not start. Check PORT and make sure no other app is using it.") from None
    print(f"Candrix {VERSION}: http://127.0.0.1:{port} — press Control+C to stop.", flush=True)
    print("Gold/forex: " + ("API key configured (access depends on the provider)." if os.environ.get("TWELVE_DATA_API_KEY", "").strip() else "not configured yet; see README.md."), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
