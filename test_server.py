import concurrent.futures
import importlib.util
import json
import os
from pathlib import Path
import threading
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('candrix_server', ROOT / 'server.py')
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)


def kline(open_time=1700000000000):
    return [open_time, '100', '110', '90', '105', '12', open_time + 3599999]


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        cls.thread = threading.Thread(target=cls.http.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f'http://127.0.0.1:{cls.http.server_address[1]}'

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.thread.join()

    def setUp(self):
        server.CACHE.clear()
        server.KEY_LOCKS.clear()

    def get(self, route):
        try:
            with urllib.request.urlopen(self.base + route, timeout=5) as response:
                return response.status, response.read(), response.headers
        except urllib.error.HTTPError as error:
            return error.code, error.read(), error.headers

    def test_api_routes_and_cache(self):
        with patch.object(server, 'fetch_json', return_value=[kline()]) as upstream:
            first = self.get('/api/klines?symbol=BTCUSDT&interval=1h')
            second = self.get('/api/klines?symbol=BTCUSDT&interval=1h')
            self.assertEqual(first[0], 200)
            self.assertEqual(first[1], second[1])
            data = json.loads(first[1])
            self.assertTrue(data['bars'][0]['closed'])
            self.assertEqual(data['bars'][0]['time'], 1700000000)
            self.assertEqual(data['provider'], 'Binance')
            self.assertEqual(upstream.call_count, 1)

    def test_invalid_queries_do_not_call_provider(self):
        with patch.object(server, 'fetch_json') as upstream:
            for query in ['symbol=FAKE&interval=1h', 'symbol=BTCUSDT&interval=2s', 'symbol=BTCUSDT&symbol=ETHUSDT', 'symbol=', 'interval=', 'extra=1']:
                self.assertEqual(self.get('/api/klines?' + query)[0], 400)
            upstream.assert_not_called()

    def test_missing_forex_key_is_explicit(self):
        with patch.dict(os.environ, {'TWELVE_DATA_API_KEY': ''}):
            status, body, _ = self.get('/api/klines?symbol=XAUUSD&interval=4h')
            self.assertEqual(status, 503)
            self.assertEqual(json.loads(body)['error']['code'], 'provider_not_configured')
            self.assertFalse(json.loads(self.get('/api/health')[1])['forex_configured'])

    def test_source_configuration_and_directory_are_not_public(self):
        for path in ['/server.py', '/.env', '/.env.example', '/README.md', '/tests/test_server.py', '/vendor/', '/%2e%2e/server.py']:
            self.assertEqual(self.get(path)[0], 404, path)
        for path in ['/', '/app.js', '/analytics.js', '/strategy.js', '/vendor/lightweight-charts.js', '/manifest.webmanifest', '/icon-192.webp', '/icon-512.webp']:
            self.assertEqual(self.get(path)[0], 200, path)
        self.assertIn('image/webp', self.get('/icon-192.webp')[2]['Content-Type'])
        self.assertEqual(self.get('/api/missing')[0], 404)

    def test_current_candle_is_not_closed(self):
        with patch.object(server, 'fetch_json', return_value=[kline(1700000000000)]), patch.object(server.time, 'time', return_value=1700001000):
            data = server.binance_bars('BTCUSDT', '1h')
            self.assertFalse(data['bars'][0]['closed'])
            self.assertEqual(data['bars'][0]['closeTime'], 1700003600)

    def test_invalid_provider_payloads_are_controlled_errors(self):
        for raw in [{'code': -1}, [], [['bad']], [kline()[:3]], [[1700000000000, 'NaN', '110', '90', '105', '12', 1700003599999]]]:
            with patch.object(server, 'fetch_json', return_value=raw):
                self.assertEqual(self.get('/api/klines?symbol=BTCUSDT&interval=1h')[0], 502)

    def test_twelve_mapping_sorting_and_missing_volume(self):
        raw = {'status': 'ok', 'meta': {'exchange_timezone': 'UTC'}, 'values': [
            {'datetime': '2026-12-21 04:00:00', 'open': '1.1', 'high': '1.2', 'low': '1.0', 'close': '1.15'},
            {'datetime': '2026-12-21 00:00:00', 'open': '1.05', 'high': '1.15', 'low': '1.0', 'close': '1.1'}]}
        with patch.dict(os.environ, {'TWELVE_DATA_API_KEY': 'private_test_key'}), patch.object(server, 'fetch_json', return_value=raw) as upstream:
            data = server.twelve_bars('EURUSD', '4h')
            params = urllib.parse.parse_qs(urllib.parse.urlsplit(upstream.call_args.args[0]).query)
            self.assertEqual(params['symbol'], ['EUR/USD'])
            self.assertEqual(params['interval'], ['4h'])
            self.assertEqual(params['timezone'], ['UTC'])
            self.assertEqual(params['order'], ['asc'])
            self.assertLess(data['bars'][0]['time'], data['bars'][1]['time'])
            self.assertIsNone(data['bars'][0]['vol'])
            self.assertNotIn('private_test_key', json.dumps(data))

    def test_daily_timezone_is_respected_across_dst(self):
        raw = {'status': 'ok', 'meta': {'exchange_timezone': 'America/New_York'}, 'values': [
            {'datetime': '2026-03-08', 'open': '100', 'high': '110', 'low': '90', 'close': '105'}]}
        with patch.dict(os.environ, {'TWELVE_DATA_API_KEY': 'test'}), patch.object(server, 'fetch_json', return_value=raw):
            data = server.twelve_bars('XAUUSD', '1d')
            self.assertEqual(data['bars'][0]['closeTime'] - data['bars'][0]['time'], 23 * 3600)

    def test_upstream_errors_never_expose_secret(self):
        private_url = 'https://api.twelvedata.com/time_series?apikey=private_test_key'
        error = urllib.error.HTTPError(private_url, 401, 'private_test_key', {}, None)
        with patch.dict(os.environ, {'TWELVE_DATA_API_KEY': 'private_test_key'}), patch.object(server.urllib.request, 'urlopen', side_effect=error):
            with self.assertRaises(server.MarketError) as caught:
                server.fetch_json(private_url)
            self.assertNotIn('private_test_key', str(caught.exception))

    def test_rate_limit_has_structured_response(self):
        raw = {'status': 'error', 'code': 429, 'message': 'sensitive internal details'}
        with patch.dict(os.environ, {'TWELVE_DATA_API_KEY': 'test'}), patch.object(server, 'fetch_json', return_value=raw):
            status, body, _ = self.get('/api/klines?symbol=GBPUSD&interval=1m')
            self.assertEqual(status, 503)
            self.assertEqual(json.loads(body)['error']['code'], 'rate_limit')
            self.assertNotIn(b'sensitive', body)

    def test_equal_concurrent_requests_fetch_once(self):
        calls = []
        def loader():
            calls.append(1)
            time.sleep(0.03)
            return {'value': 1}
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(lambda _: server.cached(('test',), 20, loader), range(8)))
        self.assertEqual(len(calls), 1)
        self.assertEqual(results, [{'value': 1}] * 8)

    def test_cache_expires(self):
        with patch.object(server.time, 'monotonic', side_effect=[100, 110, 130, 130]):
            self.assertEqual(server.cached(('expiry',), 20, lambda: 1), 1)
            self.assertEqual(server.cached(('expiry',), 20, lambda: 2), 1)
            self.assertEqual(server.cached(('expiry',), 20, lambda: 3), 3)

    def test_ticker_mapping_and_actual_24h_percentage(self):
        raw = [{'symbol': symbol, 'lastPrice': '100', 'priceChangePercent': '2.5'} for symbol in server.CRYPTO_SYMBOLS]
        with patch.object(server, 'fetch_json', return_value=raw):
            data = json.loads(self.get('/api/quotes')[1])
            self.assertEqual(len(data['quotes']), 6)
            self.assertEqual(data['quotes'][0]['change'], .025)

    def test_duplicate_or_impossible_candles_are_rejected(self):
        with patch.object(server, 'fetch_json', return_value=[kline(), kline()]):
            with self.assertRaises(server.MarketError): server.binance_bars('BTCUSDT', '1h')
        bad = kline(); bad[2] = '80'
        with patch.object(server, 'fetch_json', return_value=[bad]):
            with self.assertRaises(server.MarketError): server.binance_bars('BTCUSDT', '1h')


if __name__ == '__main__':
    unittest.main()
