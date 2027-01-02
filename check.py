"""Uses the three pages as a visitor would, in a real browser.

    python3 check.py                 # Chromium
    ENGINE=webkit python3 check.py
    python3 check.py trace link      # only these parts

Needs `pip install playwright` and `python3 -m playwright install chromium webkit`.
"""
import json, os, pathlib, struct, sys, tempfile, zlib
from playwright.sync_api import sync_playwright

here = pathlib.Path(__file__).resolve().parent
site = here.as_uri() + '/'
engine = os.environ.get('ENGINE', 'chromium')


class Visit:
    """One browser tab, with every script error collected."""

    def __init__(self, browser, size=(1440, 900), query='lang=en', hash='', touch=False, path='index.html', script='', **more):
        options = dict(viewport={'width': size[0], 'height': size[1]}, has_touch=touch, accept_downloads=True, **more)
        if touch and engine == 'chromium':
            options['is_mobile'] = True
        self.context = browser.new_context(**options)
        self.page = self.context.new_page()
        self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('console', lambda m: m.type == 'error' and self.errors.append(m.text))
        self.page.add_init_script(script)
        self.page.goto(site + path + '?' + query + hash)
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
        # The strip and the answer name one length for the chosen width.
        p.select_option('#dst', label='Treatment 1')
        for width in ('0.6', '0.7', '0.8'):
            p.fill('#width', width)
            p.keyboard.press('Tab')
            assert v.text('#answer .big span') in p.locator('#steps .open').evaluate_all('all => all.map(n => n.title)'), width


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
        # Nobody has measured the door yet: that is a question, not a wall.
        assert 'Measure first' in v.text('#answer') and 'No way' not in v.text('.trip')
        assert v.text('#who [aria-pressed=true]').split('\n')[1:3] == ['1+ / 2', 'unsure'], v.text('#who [aria-pressed=true]')
        assert p.locator('#map .room.open').count() == 1 and p.locator('#map .room.shut').count() == 0
        for button in ('#fixes button', '#answer .primary'):
            p.locator('#tools button').first.click()
            p.click(button)
            assert p.evaluate("document.activeElement === document.querySelector('#item .unit input')")
            assert p.locator('#item .unit input').first.input_value() == '', 'a width that nobody measured'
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
        assert p.input_value('#plan') == 'own', 'a reload loses sight of the plan'
        assert p.locator('#src option').all_inner_texts() == ['Office', 'Kitchen']
        # Somebody who comes back to the plain address hears where the plan is.
        p.goto(site + 'index.html?lang=en')
        p.wait_for_selector('html.ready')
        assert p.input_value('#plan') == 'clinic' and 'you drew before' in v.text('#note')
        p.click('#note button')
        assert p.input_value('#plan') == 'own' and not p.is_visible('#note')
        assert p.locator('#src option').all_inner_texts() == ['Office', 'Kitchen']
        # Starting over does not lose what was drawn before.
        p.click('#mine')
        p.click('#byHand')
        assert p.locator('#src option').count() == 0 and 'Undo brings back' in v.text('#note')
        p.click('#undo')
        assert p.locator('#src option').all_inner_texts() == ['Office', 'Kitchen']


def keys(browser):
    """A plan without a pointer: Enter places, numbers and arrow keys do the rest."""
    with Visit(browser, (1280, 720)) as v:
        p = v.page
        p.focus('#mine')
        p.keyboard.press('Enter')
        p.focus('#byHand')
        p.keyboard.press('Enter')
        assert 'press Enter on the drawing' in v.text('#item')
        for name in ('Hall', 'Office', 'Store'):
            p.focus('#map')
            p.keyboard.press('Enter')
            p.keyboard.type(name)
            p.keyboard.press('Enter')
            p.keyboard.press('Escape')
            p.focus('[data-tool=room]')
            p.keyboard.press('Enter')
        assert p.locator('#src option').all_inner_texts() == ['Hall', 'Office', 'Store']
        p.focus('[data-tool=door]')
        p.keyboard.press('Enter')
        for doors in (1, 2, 2):
            p.focus('#map')
            p.keyboard.press('Space')
            assert p.locator('#map circle.door').count() == doors, doors
        assert 'No wall is left' in v.text('#note')
        p.keyboard.press('Escape')
        assert not p.is_visible('#note')
        p.focus('[data-tool=block]')
        p.keyboard.press('Enter')
        p.focus('#map')
        p.keyboard.press('Enter')
        assert p.locator('#map .block').count() == 1
        before = p.locator('#map .block').bounding_box()['x']
        p.keyboard.press('ArrowRight')
        assert p.locator('#map .block').bounding_box()['x'] > before


def picture(width, height):
    rows = (b'\0' + bytes([235, 235, 235]) * width) * height
    chunk = lambda name, data: struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)) \
        + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


def trace(browser):
    """A picture gets its scale from one known length."""
    # On a phone the step to do now is on the screen together with the drawing.
    for size in ((320, 640), (390, 844), (1440, 900)):
        for lang, skip in (('ko', '건너뛰기'), ('en', 'Skip'), ('ja', 'とばす')):
            with Visit(browser, size, 'lang=' + lang) as v:
                p = v.page
                p.click('#mine')
                choices = p.locator('dialog button:not(.quiet)').evaluate_all('all => all.map(b => b.getBoundingClientRect().height)')
                assert max(choices) < 100, 'a stretched window: ' + str(choices)
                with p.expect_file_chooser() as chooser:
                    p.click('#byPicture')
                chooser.value.set_files({'name': 'plan.png', 'mimeType': 'image/png', 'buffer': picture(800, 500)})
                p.wait_for_selector('#map .picture')
                words = v.text('#item').split('\n')
                assert len([w for w in words if w]) == 2 and words[0].startswith('1/3') and skip in words, words
                p.wait_for_timeout(50)
                top, bottom = p.evaluate("[document.getElementById('map').getBoundingClientRect().top, document.querySelector('#item button').getBoundingClientRect().bottom]")
                assert top >= 0 and bottom <= size[1], '%s %s: %s to %s' % (size, lang, top, bottom)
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
        for wrong in ('', '-5'):
            p.locator('#item input').fill(wrong)
            p.locator('#item .primary').click()
            assert 'more than 0' in v.text('#item') and p.get_attribute('#item input', 'aria-invalid') == 'true'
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
        # Without an address for Wayfinding nothing points there; with one the
        # message names the button to press, in every language.
        assert not p.is_visible('#note')
        p.eval_on_selector('#save', "b => b.dataset.wayfinding = 'https://example.org/wayfinding/'")
        for lang, button in (('ko', '내 도면 열기'), ('ja', '自分の図面を開く'), ('en', 'Open my plan')):
            p.select_option('#language', lang)
            with p.expect_download():
                p.click('#save')
            assert button in v.text('#note'), v.text('#note')
            assert p.get_attribute('#note a', 'href') == 'https://example.org/wayfinding/'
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
        drawing = p.locator('#map').bounding_box()
        p.click('#share')
        p.wait_for_selector('#note a')
        assert p.locator('#map').bounding_box() == drawing, 'the link pushes the drawing'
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


def apartment(browser):
    """The answer, a wider door, widths to a tenth of a millimetre, one way."""
    with Visit(browser, path='ifc.html') as v:
        p = v.page
        p.wait_for_selector('#answer button')
        assert 'only 6 of 7 doors' in v.text('#answer') and '0.22 m too narrow' in v.text('#answer')
        assert 'confirmed unchanged' in v.text('#record')
        assert 'design model' in v.text('.lead') and 'CC BY 4.0' in v.text('.source') and 'Changes' in v.text('.source')
        p.click('#answer button')
        assert 'Yes, all 7 doors' in v.text('#answer')
        p.click('#answer button')
        assert 'only 6 of 7' in v.text('#answer')
        # The unit changes the number, not the width.
        for unit, value in (('mm', '900'), ('cm', '90'), ('m', '0.90')):
            p.select_option('#unit', unit)
            assert p.input_value('#width') == value and 'only 6 of 7' in v.text('#answer')
        p.select_option('#unit', 'mm')
        for value, count in (('680', 'Yes, all 7'), ('680.1', 'only 6 of 7'), ('930', 'only 6 of 7'), ('930.1', 'No, all 7')):
            p.fill('#width', value)
            assert count in v.text('#answer'), (value, v.text('#answer'))
        p.select_option('#error', '5')
        for value, count in (('670', 'Yes, all 7'), ('670.1', 'Measure first: 1 door'), ('940', '1 too narrow, 6 unclear'), ('940.1', 'No, all 7')):
            p.fill('#width', value)
            assert count in v.text('#answer'), (value, v.text('#answer'))
        p.fill('#width', '930')
        p.select_option('#start', '3.06')
        assert 'Measure first: Door 7' in v.text('#measure') and '6 rooms' in v.text('#measure')
        p.fill('#width', '')
        assert p.get_attribute('#width', 'aria-invalid') == 'true'
        p.keyboard.press('Tab')
        assert p.input_value('#width') == '930'
        # One way: by picture, by list, step by step.
        p.select_option('#error', '0')
        p.click('#who button >> nth=0')
        p.select_option('#start', '3.00')
        p.locator('#map [data-room="3.01"]').click()
        assert p.input_value('#end') == '3.01' and 'Stops at door 2' in v.text('#way')
        p.click('#next')
        assert p.locator('#map .walker.stuck').count() == 1
        p.select_option('#end', '3.06')
        for _ in range(3):
            p.click('#next')
        assert p.locator('#map .walker').count() == 1 and p.locator('#map .walker.stuck').count() == 0
        p.click('#play')
        assert p.locator('#map .way.ahead').count() == 1
        p.click('#doors button >> nth=4')
        assert p.locator('#map .halo').count() == 1 and p.get_attribute('#doors button >> nth=4', 'aria-pressed') == 'true'
        p.click('#readings summary')
        lines = p.locator('#scans button').all_inner_texts()
        assert len(lines) == 4 and 'Living room' in lines[1] and '0.22 m too narrow' in lines[2] and '4 seconds' in lines[3], lines
        p.locator('#scans button').nth(2).click()
        assert p.input_value('#start') == '3.00' and p.input_value('#end') == '3.01'


# The headline of the answer on one line, and its text right below it, level
# with the button if there is one.
STACKED = '''() => {
  const [a, b] = [...document.querySelectorAll('#answer p')].map(n => n.getBoundingClientRect())
  return a.height < 34 && b.left === a.left && b.top >= a.bottom - 1 && b.top <= a.bottom + 12
}'''


def serve():
    """The folder on a local address, for what a file:// page cannot show."""
    from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
    import functools, threading

    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(here)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def opening(browser):
    """A page comes in one piece, however slow the line is."""
    server = serve()
    try:
        for path, last in (('index.html', 'roles.js'), ('ifc.html', 'ifc-ui.js'), ('campus.html', 'campus-ui.js')):
            context = browser.new_context(viewport={'width': 390, 'height': 844})
            p, held = context.new_page(), []
            p.route('**/' + last, lambda route: held.append(route))
            p.goto('http://127.0.0.1:%d/%s?lang=en' % (server.server_port, path), wait_until='commit')
            p.wait_for_function('getComputedStyle(document.body).opacity === "1"')
            assert p.is_visible('h1') and p.is_visible('.lead') and p.is_visible('#language')
            early = p.locator('main :is(button, select, input, svg)').evaluate_all('all => all.filter(n => n.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})).map(n => n.id || n.tagName)')
            assert not early, path + ': there before the scripts: ' + str(early)
            held.pop().continue_()
            p.wait_for_selector('#answer .big')
            assert p.is_visible('#answer') and p.locator('main button:visible').count() > 5
            left = p.locator('main *').evaluate_all('all => all.filter(n => n.checkVisibility() && !n.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})).map(n => n.id || n.tagName)')
            assert not left, path + ': still hidden at the end: ' + str(left)
            context.close()
    finally:
        server.shutdown()
    # The page has its layout before the record is there.
    hold = '''{
      const digest = crypto.subtle.digest.bind(crypto.subtle)
      crypto.subtle.digest = (...a) => new Promise(done => { window.release = () => done(digest(...a)) })
    }'''
    places = '() => ["map", "who", "width", "start", "doors"].map(id => Math.round(document.getElementById(id).getBoundingClientRect().top + scrollY))'
    for size in ((320, 640), (390, 844), (820, 1180), (1440, 900)):
        for lang in ('ko', 'en', 'ja'):
            with Visit(browser, size, 'lang=' + lang, path='ifc.html', script=hold) as v:
                before = v.page.evaluate(places)
                assert v.page.locator('#doors button').count() == 0 and v.page.locator('#who button:disabled').count() == 4
                v.page.evaluate('release()')
                v.page.wait_for_selector('#answer .primary')
                assert v.page.evaluate(places) == before, '%s %s: the page jumps when the record arrives: %s %s' % (size[0], lang, before, v.page.evaluate(places))


def record(browser):
    """Only the unchanged record is used, and a failed download explains itself."""
    server = serve()
    context = browser.new_context(viewport={'width': 1440, 'height': 900})
    try:
        p = context.new_page()
        address = 'http://127.0.0.1:%d/ifc.html?lang=en' % server.server_port
        replies = [dict(status=503, body='offline'), dict(status=200, body='partial'), None]

        def answer(route):
            reply = replies.pop(0)
            headers = {'access-control-allow-origin': '*'}
            route.fulfill(headers=headers, **reply) if reply else route.abort()
        p.route('https://**/*', answer)
        p.goto(address)
        p.wait_for_selector('#answer button')
        for expected in ('HTTP 503', 'not the expected revision', 'download failed'):
            p.click('#refresh')
            p.wait_for_function('t => !document.getElementById("refresh").disabled && document.getElementById("diagnostic").textContent.includes(t)', arg=expected)
            assert 'stays in use' in p.inner_text('#diagnostic') and 'only 6 of 7' in p.inner_text('#answer')
        # A record that was tampered with is not shown.
        text = (here / 'ifc-snapshot.js').read_text().replace('930', '931', 1)
        p.route('**/ifc-snapshot.js', lambda route: route.fulfill(body=text, content_type='text/javascript'))
        p.goto(address)
        p.wait_for_selector('#diagnostic:not([hidden])')
        assert 'has been changed' in p.inner_text('#diagnostic')
        assert 'no record' in p.inner_text('#answer') and 'has been changed' in p.inner_text('#answer')
        assert p.is_hidden('#doors') and p.is_disabled('#play') and p.is_enabled('#refresh')
        assert p.evaluate(STACKED), 'the reason belongs under the headline'
    finally:
        context.close()
        server.shutdown()


def towers(browser):
    """Closures, the floors they cut off, the detour and the search."""
    with Visit(browser, path='campus.html') as v:
        p = v.page
        row = lambda name: p.locator('#closures button', has_text=name)
        assert 'Bridges: 1,440 of 1,799 rooms' in v.text('#answer') and '1,746' in v.text('#answer')
        # It opens on the answer: towers B and C are cut off, the trip ends at the bridge.
        assert p.locator('#towers .storey.lost').count() == 2 and p.locator('#towers .way').count() == 0
        assert 'Blocked in tower A, floor 1' in v.text('#status') and 'The way if reopened: 170 m (Bridges)' in v.text('#status')
        assert p.input_value('#level') == 'A01' and '✕ Bridge to B' in p.text_content('#floor')
        assert p.locator('#floor .usual-way').count() == 1
        row('Both lifts').click()
        assert 'Blocked in tower C, floor 1' in v.text('#status') and '170 m (West lift)' in v.text('#status') and '330 m (East lift)' in v.text('#status')
        # 97 floors above the ground floors, in three blocks.
        assert p.locator('#towers .storey.lost').count() == 3 and p.input_value('#level') == 'C01'
        row('West lift').click()
        assert '170 m → 330 m' in v.text('#status') and '1,746 rooms can be reached again' in v.text('#status')
        assert p.locator('#towers .way').count() == 1 and p.locator('#towers .usual-way').count() == 1
        assert p.locator('#floor .cell.longer').count() == 15 and p.locator('#floor .way').count() == 1
        row('All open').click()
        assert '170 m' in v.text('#status') and '1,552 rooms are closer again' in v.text('#status')
        p.uncheck('#flat')
        assert '1,440' in v.text('#answer .big') and 'stairs still work' in v.text('#answer')
        row('Both lifts').click()
        assert 'Stairs from floor 1 to 48' in v.text('#route')
        p.check('#flat')
        row('All open').click()
        # Search with the keyboard.
        p.click('#to')
        p.keyboard.type('C49')
        assert 'No such room' in v.text('#count')
        p.fill('#query', 'B32-M6')
        p.keyboard.press('Enter')
        assert p.input_value('#level') == 'B32' and 'Meeting room 6' in v.text('#to')
        assert p.evaluate('document.activeElement.id') == 'to'
        p.click('#from')
        p.fill('#query', 'b32 m6')
        p.locator('#matches button').first.click()
        assert 'same room' in v.text('#status') and '1,224 of 1,799' in v.text('#answer') and '1,782' in v.text('#answer')
        p.click('#from')
        p.keyboard.press('Escape')
        assert not p.is_visible('#picker')
        # Another floor: with the buttons, in the towers, and a room as destination.
        p.click('#down')
        assert p.input_value('#level') == 'B31'
        row('West lift').click()
        assert p.input_value('#level') == 'B31', 'a floor chosen by hand must stay'
        box = p.locator('#towers').bounding_box()
        p.mouse.click(box['x'] + 60, box['y'] + box['height'] - 24)
        assert p.input_value('#level') == 'A01'
        p.locator('#floor [data-zone="A01-M3"]').click()
        assert 'Meeting room 3' in v.text('#to')
    with Visit(browser, path='campus.html', query='lang=en&role=staff') as v:
        assert v.text('#title') == 'Find a meeting room' and not v.page.is_visible('#closures') and not v.page.is_visible('#answer')
        assert '170 m' in v.text('#status')
    with Visit(browser, path='campus.html', query='lang=ko&role=field') as v:
        assert v.text('#title') == '돌아가는 길 확인' and v.page.is_visible('#closures')
        v.page.select_option('#language', 'ja')
        assert v.page.title() == v.text('#title') + ' · Floorplan Engine', 'the tab forgets the job: ' + v.page.title()


def together(browser):
    """The control and what it changes are on the screen at once, also on a phone."""
    on_top = 'n => {const r = n.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return n.contains(e)}'
    def seen(node, height, name):
        box = node.bounding_box()
        assert box['y'] > -2 and box['y'] + box['height'] <= height + 2, (name, box)
    for path, control, result in (('index.html', '#item input:visible, #who button, #slide, #turn, #flat', ['#answer', '#map']),
                                  ('campus.html', '#closures button', ['#status', '#towers', '#floor']),
                                  ('ifc.html', '#who button', ['#answer', '#map'])):
        for size in ((390, 844), (820, 1180), (1440, 900), (844, 390), (800, 360)):
            with Visit(browser, size, path=path, touch=size[0] < 1000) as v:
                p = v.page
                p.wait_for_selector(result[0])
                for node in p.locator(control).all():
                    # Scroll no further than a visitor has to: held sideways, to the drawing first.
                    if size[1] < 500:
                        p.locator('.board').evaluate('n => scrollBy(0, n.parentNode.getBoundingClientRect().top - (parseFloat(n.style.getPropertyValue("--off")) || 0))')
                    node.evaluate('n => n.scrollIntoView({block: "nearest"})')
                    node.click()
                    name = (path, size, node.get_attribute('id') or node.inner_text())
                    seen(node, size[1], name)
                    assert node.evaluate(on_top), name + ('is covered',)
                    for selector in result:
                        seen(p.locator(selector), size[1], name + (selector,))
        # A phone opens on the answer and its drawing.
        for lang in ('ko', 'en', 'ja'):
            with Visit(browser, (390, 844), 'lang=' + lang, path=path, touch=True) as v:
                v.page.wait_for_selector('#answer .big')
                for selector in ('#answer', '#towers' if path == 'campus.html' else '#map'):
                    seen(v.page.locator(selector), 844, (path, lang, 'on opening', selector))


LEAVES = '''() => {
  const found = []
  for (const card of document.querySelectorAll('.card, .choices, #who')) {
    const c = card.getBoundingClientRect()
    for (const n of card.querySelectorAll('*:not(svg *)')) {
      const r = n.getBoundingClientRect()
      if (c.width && n.checkVisibility() && getComputedStyle(n).position !== 'absolute' && (r.right > c.right || r.left < c.left)) found.push(n.id || n.textContent.trim())
    }
  }
  for (const button of document.querySelectorAll('main button, nav a')) {
    const texts = document.createTreeWalker(button, NodeFilter.SHOW_TEXT), range = document.createRange()
    while (texts.nextNode()) for (const word of texts.currentNode.data.matchAll(/[A-Za-z]{2,}/g)) {
      range.setStart(texts.currentNode, word.index)
      range.setEnd(texts.currentNode, word.index + word[0].length)
      if (range.getClientRects().length > 1) found.push(word[0])
    }
  }
  return found
}'''


def layout(browser):
    """Nothing sticks out, nothing jumps, everything can be pressed."""
    pages = (('index.html', ['item', 'src', 'who', 'limits'], '#who button'),
             ('ifc.html', ['who', 'width', 'start', 'doors'], '#who button'),
             ('campus.html', ['closures', 'from', 'flat'], '#closures button'))
    for path, fixed, choice in pages:
        for size in ((320, 640), (360, 740), (390, 844), (844, 390), (820, 1180), (1440, 900)):
            for lang in ('ko', 'en', 'ja'):
                for scheme in ('light', 'dark'):
                    with Visit(browser, size, 'lang=' + lang, touch=size[0] < 1000, color_scheme=scheme, path=path) as v:
                        p = v.page
                        p.wait_for_selector('#answer .big')
                        name = '%s %s %s %s' % (path, size[0], lang, scheme)
                        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'), name + ': wider than the screen'
                        assert p.get_attribute('html', 'lang') == lang and p.get_attribute('html', 'data-theme') == scheme
                        assert p.get_attribute('title', 'data-ko') and p.title() == p.get_attribute('title', 'data-' + lang), name + ': the tab keeps another language: ' + p.title()
                        # Text that stayed in another language.
                        if lang != 'en':
                            left = p.locator('[data-ko]').evaluate_all('(all, l) => all.filter(n => n.textContent !== n.dataset[l]).map(n => n.textContent)', lang)
                            assert not left, name + ': not translated: ' + str(left)
                        small = p.locator('main :is(button, select, input:not([type=checkbox], [type=range], [type=file]))').evaluate_all(
                            'all => all.filter(n => n.offsetParent && n.getBoundingClientRect().height < 39.5).map(n => n.id || n.textContent)')
                        assert not small, name + ': too small to press: ' + str(small)
                        cut = p.locator('main :is(button, .big, p, h2, #who span, #closures span, #doors span)').evaluate_all(
                            'all => all.filter(n => n.offsetParent && n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== "inline").map(n => n.textContent)')
                        assert not cut, name + ': text is cut: ' + str(cut)
                        out = p.evaluate(LEAVES)
                        assert not out, name + ': leaves its card or breaks a word: ' + str(out)
                        # Room names keep off the door numbers.
                        if path == 'ifc.html':
                            hidden = '''() => {
                              const names = [...document.querySelectorAll('#map .spot rect')].map(n => n.getBoundingClientRect())
                              return [...document.querySelectorAll('#map circle.door')].filter(n => {
                                const d = n.getBoundingClientRect(), x = d.x + d.width / 2, y = d.y + d.height / 2
                                return names.some(r => Math.hypot(x - Math.max(r.left, Math.min(x, r.right)), y - Math.max(r.top, Math.min(y, r.bottom))) < d.width / 2 - 2)
                              }).length
                            }'''
                            for button in p.locator(choice).all():
                                button.click()
                                assert p.evaluate(hidden) == 0, name + ': a room name covers a door number for ' + button.inner_text()
                                assert p.evaluate(STACKED), name + ': the text is not right below the headline for ' + button.inner_text()
                        # The drawing itself is sticky below 1000 pixels, so what follows it is measured.
                        places = lambda: p.evaluate('ids => ids.map(id => Math.round(document.getElementById(id).getBoundingClientRect().top + scrollY))', fixed)
                        before = places()
                        for button in p.locator(choice).all():
                            button.click()
                            assert places() == before, '%s: the page jumps for %s: %s %s' % (name, button.inner_text(), before, places())
                        if path != 'campus.html':
                            p.click(choice + ' >> nth=' + ('2' if path == 'index.html' else '0'))
                            p.click('#answer .primary')
                            assert places() == before, name + ': the page jumps when a door is widened'
                            assert path == 'index.html' or p.evaluate(STACKED), name + ': the text moves when a door is widened'


def preview(browser):
    """Compare one door without changing the trip, even at the 1 mm boundary."""
    for lang in ('ko', 'en', 'ja'):
        for size in ((390, 844), (820, 1180), (1440, 900)):
            touch = size[0] < 1000
            with Visit(browser, size, query='lang='+lang, touch=touch, reduced_motion='reduce') as v:
                p = v.page
                p.set_default_timeout(2500)
                before = v.text('#answer')
                button = p.locator('#compareDoor')
                box = button.bounding_box()
                assert box['y']+box['height'] <= size[1], (lang, size, box)
                assert box['height'] >= 44
                button.focus()
                button.tap() if touch else p.keyboard.press('Enter')
                assert p.locator('#trialMap .halo').count() == 1
                assert '9.6 m' in v.text('#trialStatus')
                assert p.locator('#trial').evaluate('(d)=>d.scrollWidth<=d.clientWidth && d.scrollHeight<=d.clientHeight')
                slider = p.locator('#trialWidth')
                assert slider.get_attribute('aria-label')
                slider.press('ArrowLeft')
                assert '0.899 m' in v.text('#trialStatus') and not p.locator('#trialMap .way').count()
                slider.press('ArrowRight')
                press = p.tap if touch else p.click
                press('#narrow')
                assert '0.89 m' in v.text('#trialStatus') and not p.locator('#trialMap .way').count()
                press('#widen')
                assert p.locator('#trialMap .way').count() == 1
                p.keyboard.press('Escape')
                assert before == v.text('#answer') and not p.locator('#map .way').count()
                assert p.evaluate('document.activeElement.id') == 'compareDoor'
                p.click('#answer .primary')
                assert not button.is_visible()


def journey(browser):
    for lang in ('en', 'ja', 'ko'):
        for size in ((390, 844), (820, 1180), (1440, 900)):
            with Visit(browser, size, query='lang='+lang, path='ifc.html', touch=size[0]<1000, reduced_motion='reduce') as v:
                p = v.page
                press = p.tap if size[0]<1000 else p.click
                press('#open3d')
                assert sorted(p.locator('#routeView text').all_text_contents()) == ['1','3','7']
                assert p.locator('#scene').evaluate('(d)=>d.scrollWidth<=d.clientWidth && d.scrollHeight<=d.clientHeight')
                press('#tight3d')
                assert '1, 3, 7' in v.text('#gateInfo') and '+30 mm' in v.text('#gateInfo')
                assert p.locator('#scene').evaluate('(d)=>d.scrollWidth<=d.clientWidth && d.scrollHeight<=d.clientHeight')
                press('#block3d')
                assert p.is_hidden('#gateDetail')
                press('#tight3d')
                assert '680 mm' in v.text('#gateInfo') and '220 mm' in v.text('#gateInfo')
                assert p.locator('#scene').evaluate('(d)=>d.scrollWidth<=d.clientWidth && d.scrollHeight<=d.clientHeight')
                assert '930 mm' in v.text('#option3d') and '30 mm' in v.text('#option3d')
                press('#option3d')
                assert sorted(p.locator('#routeView text').all_text_contents()) == ['1','3','7']
                assert p.input_value('#end') == '3.06'
                press('#block3d')
                press('#tight3d')
                press('#tight3d')
                assert '0.22 m' in v.text('#reason3d')
                assert p.locator('#routeView polygon').count() == 1
                press('#angle3d')
                press('#run3d')
                assert p.input_value('#progress3d') == '100'
                p.locator('#progress3d').press('ArrowLeft')
                assert p.input_value('#progress3d') == '99'
                press('#reset3d')
                assert '0.03 m' in v.text('#reason3d')
                p.keyboard.press('Escape')
                assert p.input_value('#end') == '3.06'
    with Visit(browser, path='ifc.html') as v:
        p = v.page
        p.click('#open3d')
        p.click('#run3d')
        p.wait_for_timeout(350)
        p.click('#run3d')
        assert 0 < int(p.input_value('#progress3d')) < 100
        progress = p.input_value('#progress3d')
        p.click('#tight3d')
        p.keyboard.press('Enter')
        assert p.is_visible('#routeView') and p.input_value('#progress3d') == progress
        p.keyboard.press('Escape')
        p.select_option('#end','3.01')
        p.select_option('#error','5')
        p.click('#open3d')
        p.click('#tight3d')
        assert '210–230 mm' in v.text('#gateInfo')
        assert '20 mm' in v.text('#option3d')
        p.keyboard.press('Escape')
        p.select_option('#unit', 'mm')
        p.fill('#width', '680')
        p.click('#open3d')
        p.click('#tight3d')
        assert 'Measure first' in v.text('#gateInfo') and p.is_hidden('#option3d')
        p.keyboard.press('Escape')
        p.fill('#width', '900')
        p.click('#open3d')
        p.click('#tight3d')
        p.keyboard.press('Escape')
        p.click('#answer button')
        p.click('#open3d')
        p.click('#tight3d')
        assert 'IFC 680 mm → Trial' in v.text('#gateInfo'), v.text('#gateInfo')


def lens(browser):
    for lang in ('ko','en','ja'):
        for size in ((390,844),(820,1180),(1440,900)):
            touch = size[0] < 1000
            with Visit(browser,size,query='lang='+lang+'&plan=six',touch=touch,color_scheme='dark' if touch else 'light') as v:
                p = v.page
                p.set_default_timeout(3000)
                press = p.tap if touch else p.click
                press('#who [value=cart]')
                before = v.text('#answer')
                press('#inspectRoute')
                assert '11.3 m' in v.text('#lensKey') and '24.3 m' in v.text('#lensKey')
                press('#lensMap [data-stop="0"]')
                assert '50 mm' in v.text('#lensStatus')
                p.locator('#lensList [data-kind=turn]').first.press('Enter')
                assert '200 mm' in v.text('#lensStatus')
                assert p.locator('#lens').evaluate('(d)=>d.scrollWidth<=d.clientWidth && d.scrollHeight<=d.clientHeight')
                press('#overview')
                press('#lensList [data-route=alt][data-kind=turn] >> nth=0')
                assert '+200 mm' in v.text('#lensList [aria-pressed=true]')
                p.keyboard.press('Escape')
                assert before == v.text('#answer')
                p.select_option('#plan','six-block')
                press('#inspectRoute')
                press('#lensList [data-kind=passage]')
                assert '800 mm' in v.text('#lensStatus')
    with Visit(browser) as v:
        p = v.page
        p.click('#compareDoor')
        p.click('#inspectRoute')
        p.click('#lensList [data-kind=door] >> nth=-1')
        assert '800 mm' in v.text('#lensStatus')
        p.keyboard.press('Escape')
        assert p.is_visible('#trial')


parts = [lens, journey, preview, sample, limits, drag, touch, hand, keys, trace, files, link, roles, apartment, record, towers, opening, together, layout]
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
