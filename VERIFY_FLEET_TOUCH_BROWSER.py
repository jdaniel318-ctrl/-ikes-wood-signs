"""Exercise the actual pages over local HTTP. Set CHROMIUM_BIN to the browser executable."""
import functools
import http.server
import os
from pathlib import Path
import shutil
import threading
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent
PAGES = [
    ('Engine', 'index.html?engine=1', 'button:visible:has-text("1")'),
    ("Ike's Wood Signs", 'owners.html?project=ikes-wood-signs', '#submit'),
    ('Legacy Plumbing', 'owners.html?project=bf-p-f92f87e8ec44', '#submit'),
    ('Signal Restoration', 'owners.html?project=bor-north-richmond', '#submit'),
    ('Mugs After Dark', 'owners.html?project=mugshot-after-dark', '#submit'),
    ("Becca's Bloom Shop", 'owners.html?project=beccas-bloom-shop', '#submit'),
    ('Grizzly Bear', 'owners.html?project=grizzly-bear', '#submit'),
    ('Legacy owner workspace entrance', 'owner.html?project=bf-p-f92f87e8ec44', '#choosePassword'),
    ('Carvewright capture', 'carvewright_capture.html', '#sample'),
    ('Fleet payments', 'fleet-payments.html', 'a:has-text("Owner launch billing")'),
    ('Streetwise', 'streetwise.html', 'summary:has-text("Crew view")'),
    ('Brightwake', 'brightwake.html', 'button:has-text("Create your explorer")'),
    ('Fleet Arcade', 'fleet-arcade-guest.html?game=brassline', '[data-practice=train]'),
]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def touch(channel, kind, x=None, y=None):
    points = [] if x is None else [{'x': x, 'y': y, 'id': 1}]
    channel.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': points})

def has_contact(button):
    return button.evaluate("""el => el.getAnimations().some(a =>
        a.effect?.getKeyframes().some(key => key.outlineOffset === '-4px'))""")

def center(button):
    box = button.bounding_box()
    return box['x'] + box['width']/2, box['y'] + box['height']/2

def verify_control(page, context, label, selector):
    if label == 'Fleet Arcade':
        page.frame_locator('iframe').locator(selector).wait_for()
        frame = page.frames[1]
    else:
        frame = page
    button = frame.locator(selector).first
    button.wait_for(state='visible')
    button.scroll_into_view_if_needed()
    button.evaluate("""el => {
      window.testClicks = 0;
      el.addEventListener('click', () => window.testClicks++, {capture:true});
    }""")
    channel = context.new_cdp_session(page)
    x, y = center(button)
    touch(channel, 'touchStart', x, y)
    assert has_contact(button) and frame.evaluate('testClicks') == 0, label
    box = button.bounding_box()
    outside = max(4, box['y']-45) if box['y'] > 60 else min(page.viewport_size['height']-5, box['y']+box['height']+50)
    touch(channel, 'touchMove', x, outside)
    touch(channel, 'touchEnd')
    page.wait_for_timeout(80)
    assert not has_contact(button) and frame.evaluate('testClicks') == 0, label
    if label in ('Carvewright capture', 'Brightwake', 'Fleet Arcade'):
        button.scroll_into_view_if_needed()
        touch(channel, 'touchStart', *center(button))
        assert has_contact(button)
        touch(channel, 'touchEnd')
        assert frame.evaluate('testClicks') == 1
    if label == 'Fleet Arcade':
        frame.get_by_role('button', name='Start practice').tap()
        bill = frame.locator('.pay-note').first
        bill.wait_for()
        touch(channel, 'touchStart', *center(bill))
        score = frame.locator('#bonusScore')
        assert score.inner_text() == '2 practice points'
        touch(channel, 'touchEnd')
        assert score.inner_text() == '2 practice points'
    channel.detach()

def run():
    handler = functools.partial(Quiet, directory=ROOT)
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}/'
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN') or shutil.which('chromium'),
                                        args=['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server'])
            for device, width, height in [('iPad',1194,834), ('iPhone',390,844)]:
                context = browser.new_context(viewport={'width':width,'height':height}, has_touch=True, is_mobile=True)
                def local_only(route):
                    url = route.request.url
                    if url.startswith(origin) or urlsplit(url).scheme in ('about','blob','data'):
                        route.continue_()
                    else:
                        route.abort()
                context.route('**/*', local_only)
                for label, url, selector in PAGES:
                    page = context.new_page()
                    page.set_default_timeout(15000)
                    page.goto(origin+url, wait_until='domcontentloaded')
                    page.wait_for_function('!!window.BlackFlagTouch')
                    verify_control(page, context, label, selector)
                    if url.startswith('owners.html?'):
                        assert page.locator('#brandName').inner_text() == label
                    page.close()
                    print(f'PASS {device} {label}', flush=True)
                context.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()

if __name__ == '__main__':
    run()
