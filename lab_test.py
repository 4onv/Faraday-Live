"""Real browser sessions against the Node CLI. A new private database per run."""
from pathlib import Path
import json
import os
import subprocess
import tempfile
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect


class LocalLab:
    def __init__(self, folder):
        self.folder = folder
        self.port = '0'
        self.process = None

    def start(self):
        self.process = subprocess.Popen(
            ['node', 'service.js'], stdout=subprocess.PIPE, text=True,
            env={**os.environ, 'FARADAY_PORT': self.port, 'FARADAY_DATA': self.folder})
        self.url = self.process.stdout.readline().strip()
        assert self.url.startswith('http://127.0.0.1:')
        self.port = str(urlsplit(self.url).port)
        return self.url

    def stop(self):
        if self.process and self.process.poll() is None:
            self.process.terminate()
            self.process.wait(timeout=10)


def browser_run(pw, folder):
    lab = LocalLab(folder)
    base = lab.start()
    browser = pw.chromium.launch(executable_path=os.getenv('CHROME'))
    errors = []
    blocked = []
    audits = []

    def page(width, height):
        p = browser.new_context(viewport=dict(width=width, height=height),
                             is_mobile=width < 500, has_touch=width < 500,
                             reduced_motion='reduce').new_page()
        p.set_default_timeout(6500)
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.on('request', lambda r: blocked.append(r.url) if r.url.startswith('http')
             and not r.url.startswith(base + '/') else None)
        return p

    def audit(p, label):
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        if os.getenv('AXE'):
            if not p.evaluate('Boolean(window.axe)'):
                # CSP permits only same-origin scripts. Evaluate the trusted local
                # test library via the test runner without weakening page policy.
                p.evaluate(Path(os.environ['AXE']).read_text() + '\n;void 0')
            issues = p.evaluate("""async()=> (await axe.run(document,{
              runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']
            })).violations.map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary])""")
            audits.append((label, issues))

    def loaded(p):
        p.wait_for_selector('#bookButton[data-count]')
        assert 'faraday_' not in p.evaluate('document.cookie')

    def dial(p, address):
        p.select_option('#letter', address[0])
        p.select_option('#column', address[1:])
        expect(p.locator('#contact')).to_contain_text(address)
        p.tap('#contact')

    try:
        a = page(1440, 960)
        a.goto(base)
        loaded(a)
        audit(a, 'desktop')
        a.press('#bookButton', 'Enter')
        a.wait_for_selector('#spaceName')
        audit(a, 'book')
        # Titles are untrusted text, including when opened via a shared link.
        title = 'Missing wire <b>test</b> & Ω'
        a.fill('#spaceName', title)
        a.press('#spaceName', 'Enter')
        expect(a.locator('.fileRow strong')).to_have_text(title)
        assert not a.locator('.fileRow strong b').count()
        a.click('[data-access="0"]')
        a.click('#proceed')
        a.wait_for_selector('#challengeURL')
        url = a.input_value('#challengeURL')
        assert url.startswith(base + '/#challenge=')
        a.click('#shut')
        a.click('#verify')
        a.wait_for_selector('#usePlan')
        audit(a, 'fault report')
        with a.expect_download() as saved:
            a.click('#saveReport')
        report = json.loads(Path(saved.value.path()).read_text())
        assert report['result']['repair']['minimum']
        assert report['result']['repair']['tested'] == 276
        assert 'shared' not in report and 'progress' not in report
        a.click('#usePlan')
        assert a.locator('#route').count()
        a.click('[data-plan="0"]')
        a.click('#logReading')
        expect(a.locator('.nextTest')).to_contain_text('Red E9')
        a.click('#tryTest')
        expect(a.locator('#mission')).to_contain_text('Probe E9')
        # Another pin on the same net must satisfy the assignment.
        a.click('[data-hole="C7"]')
        a.click('#verify')
        a.click('#showCourse')
        expect(a.locator('li.measured')).to_contain_text('1.886 V')
        audit(a, 'record')
        a.click('#shut')
        a.click('#free')
        a.click('#blank')
        a.click('#add')
        a.select_option('[name=type]', 'R')
        a.select_option('[name=p0]', 'A3')
        a.select_option('[name=p1]', 'I12')
        a.fill('[name=v]', '2200')
        a.click('form button.primary')
        a.click('#bookButton')
        a.fill('#spaceName', '2k2 test')
        a.click('#saveSpace button')
        expect(a.locator('[data-load]')).to_have_count(2)
        a.click('#shut')
        a.click('[data-hole="A3"]')
        a.click('[data-hole="B1"]')
        a.click('#bookButton')
        a.click('#revise')
        a.click('#proceed')
        expect(a.locator('#bookMessage')).to_contain_text('revision 2')
        a.click('#shut')
        with a.expect_download() as saved:
            a.click('#save')
        board_path = Path(folder) / 'board.json'
        saved.value.save_as(board_path)
        assert json.loads(board_path.read_text())['parts'][1]['p'][0] == 'B1'
        # Test both actual process restart and temporary connection loss.
        lab.stop()
        a.click('#bookButton')
        expect(a.locator('#bookError')).to_contain_text('Cannot confirm')
        expect(a.locator('#meter')).to_contain_text('1.500')
        assert lab.start() == base
        a.click('#refreshBook')
        expect(a.locator('[data-load]')).to_have_count(2)
        a.click('#shut')
        a.reload()
        loaded(a)
        expect(a.locator('#courseTab')).to_contain_text('1/5')
        a.click('#bookButton')
        a.click('[data-load="0"]')
        a.click('#proceed')
        expect(a.locator('#meter')).to_contain_text('1.500')
        # A second profile can open the link but cannot see either private save.
        b = page(390, 844)
        b.goto(url)
        expect(b.locator('#page h3')).to_have_text(title)
        assert b.locator('#page h3 b').count() == 0
        b.tap('#proceed')
        expect(b.locator('#title')).to_have_text(title)
        b.tap('#reset')
        expect(b.locator('#title')).to_have_text(title)
        b.tap('#bookButton')
        b.wait_for_selector('#spaceName')
        assert b.locator('.fileRow').count() == 0
        expect(b.locator('#courseTab')).to_contain_text('0/5')
        b.tap('#shut')
        dial(b, 'D8')
        dial(b, 'E9')
        expect(b.locator('#hint')).to_contain_text('Occupied')
        dial(b, 'A9')
        expect(b.locator('#meter')).to_contain_text('4.286')
        b.tap('#verify')
        expect(b.locator('.slip')).to_contain_text('counted')
        b.tap('#shut')
        b.tap('#measure')
        dial(b, 'A1')
        b.tap('#hold')
        dial(b, 'E9')
        expect(b.locator('#meter')).to_contain_text('-1.414')
        b.tap('#fold')
        assert not b.is_visible('#panel')
        b.tap('#fold')
        assert b.is_visible('#panel')
        b.tap('#zoom')
        b.wait_for_selector('#center')
        b.eval_on_selector('#scroll', 'el=>el.scrollLeft=0')
        b.tap('#center')
        assert b.eval_on_selector('#scroll', 'el=>el.scrollLeft>0')
        b.tap('#zoom')
        b.tap('#tools')
        b.tap('#open')
        b.set_input_files('#file', board_path)
        expect(b.locator('textarea')).to_have_value(board_path.read_text())
        b.tap('form button.primary')
        b.tap('#verify')
        expect(b.locator('.slip')).to_contain_text('1.500 mA')
        b.tap('#shut')
        b.tap('#guided')
        audit(b, 'touch')
        a.click('#bookButton')
        expect(a.locator('.fileRow').last).to_contain_text('1 solve')
        a.click('[data-access="1"]')
        a.click('#revoke')
        expect(a.locator('#bookMessage')).to_contain_text('revoked')
        b.tap('#bookButton')
        b.wait_for_selector('#spaceName')
        b.goto(url)
        b.tap('#shut')
        expect(b.locator('#bookError')).to_contain_text('private')
        b.tap('#shut')
        # A constrained handset still shows the complete board and meter.
        c = page(320, 640)
        c.goto(base)
        loaded(c)
        for selector in ['#board', '#meter', '#contact']:
            rect = c.locator(selector).bounding_box()
            assert rect['y'] >= 0 and rect['y'] + rect['height'] <= 640, (selector, rect)
        for status in ['#supply', '#labState']:
            assert c.locator(status).bounding_box()['height'] <= 18, status
        c.tap('#verify')
        c.wait_for_selector('#usePlan')
        audit(c, 'narrow check')
        c.tap('#shut')
        c.tap('#probe')
        dial(c, 'D8')
        expect(c.locator('#meter')).to_contain_text('3.300')
        assert c.evaluate("getComputedStyle(document.querySelector('.scale div')).transitionDuration") == '0s'
        for width, height in [(568,320),(844,390)]:
            c.set_viewport_size(dict(width=width,height=height))
            expect(c.locator('#mat #meter')).to_be_visible()
            c.eval_on_selector('.instrument','el=>el.scrollIntoView()')
            for selector in ['#board', '#meter', '#contact']:
                box=c.locator(selector).bounding_box()
                assert box['y'] >= 0 and box['y']+box['height'] <= height, (width,selector,box)
            assert c.evaluate('document.documentElement.scrollWidth<=innerWidth')
            expect(c.locator('#meter')).to_contain_text('3.300')
        c.set_viewport_size(dict(width=1366,height=900))
        expect(c.locator('aside #meter')).to_be_visible()
        expect(c.locator('#meter')).to_contain_text('3.300')
        # The same browser profile in another tab must not transfer a stale
        # circuit into a newly-created session after an erase.
        old = b.context.new_page()
        old.goto(base)
        loaded(old)
        b.tap('#bookButton')
        b.tap('.privacy summary')
        b.tap('#erase')
        b.tap('#proceed')
        expect(b.locator('#bookMessage')).to_contain_text('Profile erased')
        old.click('#bookButton')
        expect(old.locator('#bookError')).to_contain_text('Profile changed')
        old.close()
        assert not errors, errors
        assert not blocked, blocked
        print('CLI persistence, private profiles, check reports, share/revoke, touch and import passed')
        print('axe', audits)
        assert all(not issues for _, issues in audits)
    finally:
        browser.close()
        lab.stop()


if __name__ == '__main__':
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
        browser_run(pw, folder)
