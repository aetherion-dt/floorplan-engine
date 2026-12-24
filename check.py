"""Uses the plan page as a visitor would, in a real browser.

    python3 check.py                 # Chromium
    ENGINE=webkit python3 check.py
    python3 check.py trace link      # only these parts

Needs `pip install playwright` and `python3 -m playwright install chromium webkit`.
"""
import json, os, pathlib, struct, sys, tempfile, zlib
from playwright.sync_api import sync_playwright

here = pathlib.Path(__file__).resolve().parent
home = (here / 'index.html').as_uri()
engine = os.environ.get('ENGINE', 'chromium')


class Visit:
    """One browser tab, with every script error collected."""

    def __init__(self, browser, size=(1440, 900), query='lang=en', hash='', touch=False, **more):
        options = dict(viewport={'width': size[0], 'height': size[1]}, has_touch=touch, accept_downloads=True, **more)
        if touch and engine == 'chromium':
            options['is_mobile'] = True
        self.context = browser.new_context(**options)
        self.page = self.context.new_page()
        self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('console', lambda m: m.type == 'error' and self.errors.append(m.text))
        self.page.goto(home + '?' + query + hash)
        self.page.wait_for_selector('html.ready')
        self.page.wait_for_timeout(120)

    def __enter__(self):
        return self

    def __exit__(self, *failure):
        self.context.close()
        if failure[0] is None:
            assert not self.errors, self.errors

    def text(self, selector):
        return self.page.locator(selector).first.inner_text()

    def door(self, number):
        """Middle of a door badge on the screen."""
        box = self.page.locator('#map circle.door').nth(number - 1).bounding_box()
        return box['x'] + box['width'] / 2, box['y'] + box['height'] / 2

    def at(self, number):
        """The same badge in metres of the plan, wherever the page is scrolled."""
        badge = self.page.locator('#map circle.door').nth(number - 1)
        return float(badge.get_attribute('cx')) / 1000, float(badge.get_attribute('cy')) / 1000

    def spot(self, x, y):
        """A point of the plan, in metres, on the screen."""
        return self.page.evaluate('''([x, y]) => {
          const map = document.getElementById('map'), p = new DOMPoint(x * 1000, y * 1000).matrixTransform(map.getScreenCTM())
          return [p.x, p.y]
        }''', [x, y])

    def drag(self, start, end):
        mouse = self.page.mouse
        mouse.move(*start)
        mouse.down()
        mouse.move((start[0] + end[0]) / 2, (start[1] + end[1]) / 2, steps=4)
        mouse.move(*end, steps=4)
        mouse.up()


def sample(browser):
    """The sample opens on a door that is too narrow, and one press shows the way."""
    with Visit(browser) as v:
        p = v.page
        assert 'No way through' in v.text('#answer') and 'Door 6' in v.text('#answer')
        assert p.locator('#item select').first.input_value() == 'door 5'
        p.click('#answer .primary')
        assert '9.6 m' in v.text('#answer'), v.text('#answer')
        assert p.locator('#map .way').count() == 1
        assert '7 / 8' in v.text('#who [aria-pressed=true]')
        p.click('#undo')
        assert 'No way through' in v.text('#answer')
        p.click('#redo')
        assert '9.6 m' in v.text('#answer')
        # Everything on the list, one by one.
        while p.locator('#fixes button').count():
            p.locator('#fixes button').first.click()
        assert '8 / 8' in v.text('#who [aria-pressed=true]')
        assert 'every room can be reached' in v.text('#fixes')
        # One door on the way closes: another way or none, for each.
        p.click('#closures summary')
        assert p.locator('#closures li').count() == 2


def limits(browser):
    """Width by slider and by number; the strip shows where the way ends."""
    with Visit(browser) as v:
        p = v.page
        p.locator('#slide').focus()
        for _ in range(10):
            p.keyboard.press('ArrowLeft')
        assert p.input_value('#width') == '0.80'
        assert 'No way' not in v.text('#answer'), v.text('#answer')
        assert p.get_attribute('#who [aria-pressed=true]', 'value') == 'own'
        p.fill('#width', '1.02')
        p.keyboard.press('Tab')
        assert 'No way through' in v.text('#answer')
        p.fill('#width', '')
        p.keyboard.press('Tab')
        p.uncheck('#flat')
        assert '9 m' in v.text('#answer')
        p.fill('#width', '-3')
        p.keyboard.press('Tab')
        assert p.get_attribute('#width', 'aria-invalid') == 'true'


def drag(browser):
    """A door follows its wall, becomes a fault away from it, and comes back."""
    with Visit(browser) as v:
        p = v.page
        (x, y), start = v.door(5), v.at(5)
        v.drag((x, y), (x + 40, y + 6))
        assert 'Door 5' in p.locator('#item select').first.evaluate('s => s.selectedOptions[0].text')
        moved = v.door(5)
        assert abs(moved[0] - x - 40) < 5 and abs(moved[1] - y) < 1, (x, y, moved)
        v.drag(moved, (moved[0], moved[1] + 38))
        assert 'off the wall' in v.text('#fixes'), v.text('#fixes')
        p.locator('#fixes button').first.click()
        assert v.at(5)[1] == start[1]
        p.click('#undo'), p.click('#undo'), p.click('#undo')
        assert v.at(5) == start
        # The same with the keyboard: 0.1 m a press.
        p.locator('#item select').first.select_option('door 4')
        before = float(p.locator('#item input').nth(2).input_value())
        p.focus('#map')
        p.keyboard.press('ArrowRight')
        assert abs(float(p.locator('#item input').nth(2).input_value()) - before - .1) < .001
        p.keyboard.press('Meta+z' if sys.platform == 'darwin' else 'Control+z')
        assert abs(float(p.locator('#item input').nth(2).input_value()) - before) < .001
        p.keyboard.press('Delete')
        assert p.locator('#map circle.door').count() == 8
        # A wall handle moves the wall of both rooms.
        p.click('#undo')
        p.mouse.click(*v.spot(3, 2))
        assert 'Reception' in p.locator('#item select').first.evaluate('s => s.selectedOptions[0].text')


def touch(browser):
    """A finger on a door moves the door, not the page."""
    if engine != 'chromium':
        return 'touch events are sent through Chromium only'
    with Visit(browser, (390, 844), touch=True) as v:
        p = v.page
        p.evaluate('scrollTo(0, 120)')
        p.wait_for_timeout(100)
        x, y = v.door(7)
        cdp = v.context.new_cdp_session(p)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        for i in range(1, 9):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x + i * 3, 'y': y + i * 5}]})
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        p.wait_for_timeout(150)
        assert p.evaluate('scrollY') == 120, 'the page scrolled away'
        assert abs(v.door(7)[0] - x) > 15


def hand(browser):
    """Two rooms and a door on an empty sheet, kept for the next visit."""
    with Visit(browser) as v:
        p = v.page
        p.click('#mine')
        p.click('#byHand')
        v.drag(v.spot(1, 1), v.spot(6, 6))
        p.keyboard.type('Office')
        p.keyboard.press('Enter')
        v.drag(v.spot(6.1, 1.1), v.spot(12, 6))
        p.keyboard.type('Kitchen')
        p.keyboard.press('Enter')
        assert p.locator('#src option').all_inner_texts() == ['Office', 'Kitchen']
        assert 'No door leads to' in v.text('#answer')
        p.click('[data-tool=door]')
        p.mouse.click(*v.spot(6, 3))
        assert p.locator('#map circle.door').count() == 1
        p.locator('#item input').first.fill('0.85')
        p.keyboard.press('Enter')
        assert '0.85 m' in v.text('#answer') and 'No way through' in v.text('#answer')
        p.locator('#who button').first.click()
        assert '1 door' in v.text('#answer')
        # Furniture in the way of the only door.
        p.click('[data-tool=block]')
        v.drag(v.spot(6, 1), v.spot(7.5, 6))
        assert 'No way through' in v.text('#answer'), v.text('#answer')
        p.click('#undo')
        p.reload()
        p.wait_for_timeout(200)
        assert 'own' in p.locator('#plan option').evaluate_all('o => o.map(x => x.value)')
        p.select_option('#plan', 'own')
        assert p.locator('#src option').all_inner_texts() == ['Office', 'Kitchen']
        # Starting over does not lose what was drawn before.
        p.click('#mine')
        p.click('#byHand')
        assert p.locator('#src option').count() == 0 and 'Undo brings back' in v.text('#note')
        p.click('#undo')
        assert p.locator('#src option').all_inner_texts() == ['Office', 'Kitchen']


def picture(width, height):
    rows = (b'\0' + bytes([235, 235, 235]) * width) * height
    chunk = lambda name, data: struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)) \
        + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


def trace(browser):
    """A picture gets its scale from one known length."""
    with Visit(browser) as v:
        p = v.page
        p.click('#mine')
        with p.expect_file_chooser() as chooser:
            p.click('#byPicture')
        chooser.value.set_files({'name': 'plan.png', 'mimeType': 'image/png', 'buffer': picture(800, 500)})
        p.wait_for_selector('#map .picture')
        assert '1/3' in v.text('#item')
        box = p.locator('#map .picture').bounding_box()
        # Half the width of the picture is 6 m, so all of it is 12 m.
        p.mouse.click(box['x'] + box['width'] * .25, box['y'] + 60)
        p.mouse.click(box['x'] + box['width'] * .75, box['y'] + 60)
        p.locator('#item input').fill('6')
        p.keyboard.press('Enter')
        assert '2/3' in v.text('#item')
        assert abs(float(p.get_attribute('#map .picture', 'width')) - 12000) < 40
        v.drag(v.spot(1, 1), v.spot(5, 5))
        assert abs(float(p.locator('#item input').nth(3).input_value()) - 4) < .11


def files(browser):
    """Saved, opened again, and the same plan; a wrong file is explained."""
    with Visit(browser) as v:
        p = v.page
        p.click('#answer .primary')
        with p.expect_download() as saved:
            p.click('#save')
        data = pathlib.Path(saved.value.path()).read_bytes()
        plan = json.loads(data)
        assert plan['schema'] == 'floorplan/1' and len(plan['rooms']) == 8 and len(plan['doors']) == 9
        assert plan['doors'][5]['widthMm'] == 900
        p.reload()
        p.wait_for_timeout(200)
        for content, expected in ((data, '9.6 m'), (b'{"a":1}', None)):
            p.click('#mine')
            with p.expect_file_chooser() as chooser:
                p.click('#byFile')
            chooser.value.set_files({'name': 'plan.json', 'mimeType': 'application/json', 'buffer': content})
            p.wait_for_timeout(250)
            if expected:
                p.select_option('#dst', label='Toilet')
                assert expected in v.text('#answer'), v.text('#answer')
            else:
                assert 'not a plan saved on this page' in v.text('#note')
                assert p.locator('#src option').count() == 8


def link(browser):
    """The link carries the plan and opens as directions without controls."""
    with Visit(browser) as v:
        p = v.page
        p.click('#answer .primary')
        p.click('#share')
        p.wait_for_selector('#note a')
        address = p.get_attribute('#note a', 'href')
        assert '?role=guest#plan=' in address and len(address) < 2000, len(address)
    for size in ((390, 844), (1440, 900)):
        with Visit(browser, size, 'role=guest&lang=ja', '#' + address.split('#')[1]) as v:
            p = v.page
            assert '9.6 m' in v.text('.trip'), v.text('.trip')
            assert p.locator('.steps li').count() == 3
            assert p.locator('main :is(button, input, select, summary)').count() == 0
            assert p.locator('#map .way').count() == 1
    # A width of one's own travels with the link.
    with Visit(browser) as v:
        p = v.page
        p.fill('#width', '0.8')
        p.keyboard.press('Tab')
        there = v.text('#answer .big span')
        p.click('#share')
        p.wait_for_selector('#note a')
        address = p.get_attribute('#note a', 'href')
    with Visit(browser, (390, 844), 'role=guest&lang=en', '#' + address.split('#')[1]) as v:
        assert there in v.text('.trip') and 'Custom' in v.text('.trip'), (there, v.text('.trip'))
    with Visit(browser, (390, 844), 'role=guest&lang=en', '#plan=broken&from=0&to=5') as v:
        assert 'cannot be shown' in v.text('.trip')


def roles(browser):
    """Every job opens on its own address."""
    with Visit(browser, query='lang=en&role=owner') as v:
        assert v.page.locator('.bars b').all_inner_texts() == ['3', '2', '2', '1']
        assert v.page.locator('main :is(button, input, select)').count() == 0
        assert 'Door 6' in v.text('.trip')
    with Visit(browser, query='lang=en&role=desk') as v:
        p = v.page
        assert 'Door 6' in v.text('#answer')
        p.click('#answer .primary')
        assert p.locator('.bars b').all_inner_texts() == ['3', '2', '2', '1']
        assert 'role=desk' in p.locator('nav a').nth(2).get_attribute('href')
    with Visit(browser, (390, 844), 'lang=en&role=field') as v:
        p = v.page
        assert not p.is_visible('.trip') and p.is_visible('#undo')
        assert p.locator('#fixes button').count() == 1
        p.locator('#fixes button').click()
        assert 'no fault' in v.text('#fixes')
        p.click('#undo')
        assert p.locator('#fixes button').count() == 1
    with Visit(browser, query='lang=en&role=staff') as v:
        p = v.page
        p.locator('.trip select').nth(1).select_option('6')
        assert 'Arrive at Staff' in v.text('.steps li:last-child'), v.text('.steps')
        p.reload()
        p.wait_for_timeout(200)
        assert 'Arrive at Staff' in v.text('.steps li:last-child')


def layout(browser):
    """Nothing sticks out, nothing jumps, everything can be pressed."""
    for size in ((320, 640), (390, 844), (820, 1180), (1440, 900)):
        for lang, scheme in (('ko', 'light'), ('en', 'dark'), ('ja', 'light')):
            with Visit(browser, size, 'lang=' + lang, touch=size[0] < 1000, color_scheme=scheme) as v:
                p = v.page
                name = '%s %s %s' % (size[0], lang, scheme)
                assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'), name + ': wider than the screen'
                assert p.get_attribute('html', 'lang') == lang and p.get_attribute('html', 'data-theme') == scheme
                small = p.locator('main :is(button, select, input:not([type=checkbox], [type=range], [type=file]))').evaluate_all(
                    'all => all.filter(n => n.offsetParent && n.getBoundingClientRect().height < 39.5).map(n => n.id || n.textContent)')
                assert not small, name + ': too small to press: ' + str(small)
                cut = p.locator('main :is(button, .big, p, h2, #who span)').evaluate_all(
                    'all => all.filter(n => n.offsetParent && n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== "inline").map(n => n.textContent)')
                assert not cut, name + ': text is cut: ' + str(cut)
                # The drawing itself is sticky below 1000 pixels, so what follows it is measured.
                places = lambda: p.evaluate('["item", "src", "who", "limits"].map(id => Math.round(document.getElementById(id).getBoundingClientRect().top + scrollY))')
                before = places()
                for button in p.locator('#who button').all():
                    button.click()
                    assert places() == before, '%s: the page jumps for %s: %s %s' % (name, button.inner_text(), before, places())
                p.click('#who button:nth-of-type(3)')
                p.click('#answer .primary')
                assert places() == before, name + ': the page jumps when a door is widened'


parts = [sample, limits, drag, touch, hand, trace, files, link, roles, layout]
if __name__ == '__main__':
    chosen = [f for f in parts if not sys.argv[1:] or f.__name__ in sys.argv[1:]]
    failed = 0
    with sync_playwright() as pw:
        args = {'args': ['--enable-unsafe-swiftshader']} if engine == 'chromium' else {}
        browser = getattr(pw, engine).launch(**args)
        for part in chosen:
            try:
                note = part(browser)
                print('ok  ', engine, part.__name__, '(' + note + ')' if note else '')
            except Exception as error:
                failed += 1
                line = error.__traceback__
                while line.tb_next and line.tb_next.tb_frame.f_code.co_filename == __file__:
                    line = line.tb_next
                print('FAIL', engine, part.__name__, 'line', line.tb_lineno, type(error).__name__, str(error)[:500])
        browser.close()
    sys.exit(bool(failed))
