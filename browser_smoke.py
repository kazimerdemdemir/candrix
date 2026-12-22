"""Optional UI checks: install Playwright + Chromium, then run this file directly.
Uses synthetic upstream fixtures and an ephemeral local server, never a real API key.
"""
import importlib.util
import json
import math
import os
from pathlib import Path
import threading
import time
import urllib.parse
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('candrix_browser_server',ROOT/'server.py')
m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
os.environ.pop('TWELVE_DATA_API_KEY',None)
fault={'candles':False,'quotes':False}
original=m.fetch_json

def fixture(url):
    if fault['candles'] and '/klines?' in url:
        raise m.MarketError(502,'provider_unavailable','Test: the data provider is temporarily unavailable.')
    if '/ticker/24hr?' in url:
        return [{'symbol':s,'lastPrice':str(50000 if s=='BTCUSDT' else 2000),'priceChangePercent':'2.5'} for s in m.CRYPTO_SYMBOLS]
    query=urllib.parse.parse_qs(urllib.parse.urlsplit(url).query)
    symbol=query['symbol'][0]; interval=query['interval'][0]; step=m.INTERVALS[interval]
    if symbol=='ETHUSDT': time.sleep(.8)
    now=int(time.time()); last=now//step*step
    base=50000 if symbol=='BTCUSDT' else 2000
    rows=[]
    for i in range(500):
        t=last-(499-i)*step
        opened=base*(1+.07*math.sin(i/6)); closed=base*(1+.07*math.sin((i+1)/6))
        high=max(opened,closed)*1.002; low=min(opened,closed)*.998
        if symbol=='SOLUSDT' and interval=='15m':
            if i<200: opened=closed=120-i*.1; high=closed+.05; low=closed-.05
            elif i==200: opened,high,low,closed=100.1,104.5,100,104
            elif i==201: opened,high,low,closed=104,104.1,102,103
            elif i==202: opened,high,low,closed=104,113,102,112
            else: opened=closed=112; high=112.1; low=111.9
        rows.append([t*1000,str(opened),str(high),str(low),str(closed),'100',(t+step)*1000-1])
    return rows
m.fetch_json=fixture
class QuietHandler(m.Handler):
    def log_message(self,*args): pass
http=m.ThreadingHTTPServer(('127.0.0.1',0),QuietHandler)
thread=threading.Thread(target=http.serve_forever,daemon=True);thread.start()
url=f'http://127.0.0.1:{http.server_address[1]}'
launch_path=os.environ.get('CHROMIUM_EXECUTABLE')
passed=[]
def check(name):
    passed.append(name);print('PASS',name,flush=True)

try:
    with sync_playwright() as p:
        browser=p.chromium.launch(**({'executable_path': launch_path} if launch_path else {}), headless=True)
        context=browser.new_context(viewport={'width':1440,'height':1000},accept_downloads=True)
        page=context.new_page(); errors=[]
        page.on('pageerror',lambda error: errors.append(str(error)))
        page.goto(url,wait_until='networkidle')
        expect(page.locator('#source')).to_have_text('Binance')
        assert page.locator('#main canvas').count()>0
        assert page.locator('#last-price').inner_text()!='—'
        check('Chart renders with local assets and validated API data')
        expect(page.locator('#iv')).to_have_value('15m')
        expect(page.locator('#iv')).to_be_disabled()
        expect(page.locator('[data-s="ema50"]')).to_have_attribute('aria-pressed','true')
        expect(page.locator('#trade-plan')).to_be_visible()
        expect(page.locator('#trend-rule')).to_contain_text('Prior downtrend')
        expect(page.locator('#trend-rule')).to_contain_text('Prior uptrend')
        check('Counter-trend EMA 50 defaults to 15m and exposes the prior-trend requirement')
        page.locator('[data-s="sma"]').click()
        page.select_option('#iv','1m')
        expect(page.locator('#source')).to_have_text('Binance')
        expect(page.locator('#status')).to_contain_text('500 candles')
        for key in ['ema20','ema50','ema200','bb','vol','rsi','macd']:
            selector=f'[data-ind="{key}"]'
            before=page.locator(selector).get_attribute('aria-pressed')
            page.locator(selector).click()
            assert page.locator(selector).get_attribute('aria-pressed')!=before
            page.locator(selector).click()
        check('All seven indicator toggles and minute timeframe')
        page.locator('#theme').click()
        assert page.locator('html').get_attribute('data-theme')=='light'
        page.reload(wait_until='networkidle')
        expect(page.locator('#source')).to_have_text('Binance')
        assert page.locator('html').get_attribute('data-theme')=='light'
        assert page.locator('#iv').input_value()=='1m'
        check('Theme and timeframe persist after reload')
        page.locator('[data-s="rsi"]').click()
        page.locator('#p-period').evaluate("el=>{el.value='18';el.dispatchEvent(new Event('input',{bubbles:true}));}")
        expect(page.locator('#o-period')).to_have_text('18')
        page.locator('#fee').fill('-1')
        page.locator('#theme').click()
        assert not errors,errors
        page.locator('#fee').fill('0.1')
        page.locator('#fee').dispatch_event('change')
        check('Strategy parameters update; invalid fees cannot crash rendering')
        page.locator('[data-s="sma"]').click()
        page.locator('.trade-panel summary').click()
        expect(page.locator('#export')).to_be_enabled()
        with page.expect_download() as downloaded:
            page.locator('#export').click()
        csv=Path(downloaded.value.path()).read_text(encoding='utf-8-sig')
        assert csv.startswith('Mode;Strategy;Symbol;Timeframe;Side;Entry_time_UTC;')
        assert 'market;sma;BTCUSDT;1m;' in csv
        assert 'Prior_trend;Trend_reference_close_UTC;EMA20_before_break;EMA50_before_break;EMA200_before_break' in csv
        check('Closed trade history exports CSV with mode and currency')
        page.locator('[data-s="ema50"]').click()
        page.select_option('#sym','SOLUSDT')
        expect(page.locator('#source')).to_have_text('Binance')
        expect(page.locator('#trades tr').first.locator('td').nth(0)).to_have_text('Long')
        expect(page.locator('#trades tr').first.locator('td').nth(1)).to_have_text('Downtrend')
        with page.expect_download() as downloaded:
            page.locator('#export').click()
        counter_csv=Path(downloaded.value.path()).read_text(encoding='utf-8-sig')
        assert 'market;ema50;SOLUSDT;15m;Long;' in counter_csv
        assert 'Downtrend' in counter_csv and 'EMA200_before_break' in counter_csv
        check('A counter-trend trade shows and exports its pre-breakout Downtrend snapshot')
        page.locator('[data-s="sma"]').click()
        page.select_option('#iv','1m')
        page.select_option('#sym','XAUUSD')
        expect(page.locator('#source')).to_have_text('Not connected')
        expect(page.locator('#last-price')).to_have_text('—')
        expect(page.locator('[data-symbol="XAUUSD"] .watch-price')).to_have_text('—')
        assert page.locator('#mode').input_value()=='market'
        expect(page.locator('#notice')).to_contain_text('Twelve Data')
        check('Missing forex key never produces a fake or previous-symbol price')
        page.locator('#try-demo').click()
        expect(page.locator('#source')).to_have_text('SAMPLE DATA')
        expect(page.locator('#notice')).to_contain_text('synthetic')
        assert page.locator('#last-price').inner_text()!='—'
        assert all('Sample data' in text for text in page.locator('.watch-source').all_inner_texts())
        expect(page.locator('[data-symbol="XAUUSD"] .watch-price')).to_have_text(page.locator('#last-price').inner_text())
        check('Demo requires explicit choice and labels chart plus watchlist')
        page.select_option('#mode','market')
        expect(page.locator('#source')).to_have_text('Not connected')
        page.select_option('#sym','ETHUSDT')
        page.select_option('#sym','BTCUSDT')
        page.select_option('#iv','5m')
        expect(page.locator('#source')).to_have_text('Binance')
        page.wait_for_timeout(1200)
        expect(page.locator('#pair-name')).to_have_text('Bitcoin')
        assert float(page.locator('#last-price').inner_text().replace(',',''))>40000
        check('Rapid symbol and interval changes cannot overwrite the selected chart')
        before=page.locator('#last-price').inner_text()
        m.CACHE.clear();fault['candles']=True
        page.locator('#refresh').click()
        expect(page.locator('#source')).to_have_text('STALE DATA')
        expect(page.locator('#last-price')).to_have_text(before)
        expect(page.locator('#equity-note')).to_contain_text('STALE DATA')
        fault['candles']=False;m.CACHE.clear();page.locator('#refresh').click()
        expect(page.locator('#source')).to_have_text('Binance')
        check('Refresh failure retains and labels stale data, then recovers')
        page.route('**/api/quotes',lambda route:route.fulfill(status=503,content_type='application/json',body='{"error":{"message":"Unavailable"}}'))
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(page.locator('#watch-status')).to_contain_text('update failed')
        assert all(text=='—' for text in page.locator('.watch-price').all_inner_texts())
        page.unroute('**/api/quotes')
        check('Failed watchlist clears prices instead of inventing data')
        for width in [320,375,390,768,1440]:
            page.set_viewport_size({'width':width,'height':900})
            page.wait_for_timeout(100)
            dimensions=page.evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})')
            assert dimensions['scroll']<=dimensions['width'],(width,dimensions)
        page.set_viewport_size({'width':390,'height':844})
        check('No page overflow at 320, 375, 390, 768 and 1440 pixels')
        page.locator('[data-s="ema50"]').click()
        expect(page.locator('#source')).to_have_text('Binance')
        expect(page.locator('#iv')).to_have_value('15m')
        expect(page.locator('#iv')).to_be_disabled()
        expect(page.locator('#p-risk')).to_have_value('1')
        expect(page.locator('#stop-reference')).to_have_value('setup')
        page.select_option('#stop-reference','breakout')
        expect(page.locator('#ema-rule-note')).to_contain_text('first breakout extreme')
        page.select_option('#stop-reference','setup')
        check('EMA strategy reloads 15m data and supports the selected stop reference')
        page.evaluate('navigator.serviceWorker.ready.then(()=>true)')
        context.set_offline(True)
        page.reload(wait_until='domcontentloaded')
        expect(page.locator('#source')).to_have_text('Not connected')
        assert page.locator('#mode').input_value()=='market'
        page.select_option('#mode','demo')
        expect(page.locator('#source')).to_have_text('SAMPLE DATA')
        assert page.locator('#main canvas').count()>0
        context.set_offline(False)
        check('PWA shell works offline while market APIs stay network-only')
        assert not errors, errors
        check('Zero uncaught JavaScript errors across all scenarios')
        browser.close()
finally:
    http.shutdown();http.server_close();thread.join()
print('TOTAL',len(passed),'browser scenarios',flush=True)
