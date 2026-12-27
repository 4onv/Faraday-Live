"""Two browser profiles. A student repairs a fault, a teacher rechecks the file.
Set CAPTURE to an output directory to retain the real browser screenshots.
"""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import expect, sync_playwright
from lab_test import LocalLab


def exercise(browser, lab, width):
    mobile = width < 500
    errors = []
    student = browser.new_page(viewport=dict(width=width, height=844 if mobile else 1040),
                               is_mobile=mobile, has_touch=mobile,
                               reduced_motion='reduce' if mobile else 'no-preference')
    teacher = browser.new_page(viewport=student.viewport_size, is_mobile=mobile, has_touch=mobile)
    for page in (student, teacher):
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_default_timeout(7500)

    def shot(page, name):
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        if page.is_visible('#ledger'):
            assert page.eval_on_selector('#paper', 'el=>el.scrollWidth<=el.clientWidth')
        if os.getenv('CAPTURE'):
            page.wait_for_timeout(420)
            page.mouse.move(0, 0)
            page.evaluate('scrollTo(0,0)')
            page.screenshot(path=str(Path(os.environ['CAPTURE']) / f'{name}-{width}.png'))

    def audit(page):
        if not os.getenv('AXE'):
            return
        if not page.evaluate('Boolean(window.axe)'):
            page.evaluate(Path(os.environ['AXE']).read_text() + '\n;void 0')
        issues = page.evaluate("""async()=> (await axe.run(document,{
          runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']
        })).violations.map(v=>[v.id,v.nodes[0].target,v.nodes[0].failureSummary])""")
        assert not issues, issues

    def select(selector):
        if mobile:
            student.tap(selector)
        else:
            student.press(selector, 'Enter')

    def contact(pin):
        if mobile:
            student.select_option('#letter', pin[0])
            student.select_option('#column', pin[1:])
            select('#contact')
        else:
            student.fill('#coord', pin)
            select('#coord')

    student.goto(lab.url)
    student.wait_for_selector('#bookButton[data-count]')
    student.select_option('#lesson', index=2)
    expect(student.locator('#meter')).to_contain_text('FAULT')
    select('#verify')
    expect(student.locator('.slip')).to_contain_text('no finite solution')
    expect(student.locator('.slip')).to_contain_text('Source—')
    select('#usePlan')
    select('[data-plan="0"]')
    expect(student.locator('#meter')).to_contain_text('6.000')
    student.select_option('#lesson', index=0)
    contact('D8')
    contact('E9')
    expect(student.locator('#hint')).to_contain_text('Occupied')
    contact('A9')
    expect(student.locator('#meter')).to_contain_text('4.286')
    select('#verify')
    select('#tryTest')
    expect(student.locator('#locator')).to_have_count(1)
    if mobile:
        assert student.eval_on_selector('#locator > g', 'el=>getComputedStyle(el).animationName') == 'none'
    expect(student.locator('#contact')).to_have_text('Read E9')
    shot(student, 'aim')
    audit(student)
    contact('A1')
    select('#verify')
    expect(student.locator('.nextTest')).to_contain_text('different pair')
    select('#tryTest')
    select('#findPoint')
    expect(student.locator('#contact')).to_have_text('Read E9')
    expect(student.locator('#meter')).to_contain_text('3.300')
    if mobile:
        select('#contact')
    else:
        student.keyboard.press('Enter')
    expect(student.locator('#meter')).to_contain_text('1.886')
    select('#verify')
    select('#showStudy')
    expect(student.locator('.experiment')).to_contain_text('D8 → A9')
    audit(student)
    with student.expect_download() as event:
        select('#exportExperiment')
    data = Path(event.value.path()).read_bytes()
    record = json.loads(data)
    assert set(record) == {'kind','lesson','pins','red','black','amps','volts'}
    assert abs(record['volts']-1.885713930122516) < 1e-12
    assert abs(record['amps']-0.0042857153632651) < 1e-14
    assert record['red']=='E9' and record['black']=='V1−' and record['pins'][9]=='A9'
    select('#shut')
    base = lab.url
    lab.stop()
    assert lab.start() == base
    student.reload()
    select('#bookButton')
    student.wait_for_selector('#spaceName')
    select('#courseTab')
    select('[data-study="0"]')
    expect(student.locator('.stamp')).to_contain_text('File reproduced')
    with student.expect_download() as again:
        select('#exportExperiment')
    assert Path(again.value.path()).read_bytes() == data

    teacher.goto(base)
    hit = teacher.tap if mobile else teacher.click
    hit('#bookButton')
    teacher.wait_for_selector('#spaceName')
    hit('#courseTab')
    teacher.wait_for_selector('#reviewFile')
    audit(teacher)
    def load(body):
        teacher.set_input_files('#reviewFile', dict(name='experiment.json',
                               mimeType='application/json',buffer=body))
        hit('#reviewForm button')
    load(b'{' )
    expect(teacher.locator('#bookError')).to_contain_text('valid JSON')
    load(json.dumps({**record, 'volts':9}).encode())
    expect(teacher.locator('#bookError')).to_contain_text('Recorded voltage differs')
    load(data)
    expect(teacher.locator('.stamp')).to_contain_text('File reproduced')
    shot(teacher, 'evidence')
    for selector in ['#exportExperiment', '#teacherReport', '.samplePlate span']:
        box=teacher.locator(selector)
        assert box.evaluate('el=>el.scrollWidth<=el.clientWidth+1 && el.getClientRects().length===1'), selector
    with teacher.expect_download() as text:
        hit('#teacherReport')
    report = Path(text.value.path()).read_text()
    assert '1.886 V' in report and '4.286 mA' in report and 'D8 → A9' in report
    assert len(report.splitlines())>10 and 'profile' not in report
    if width == 1440 and os.getenv('CAPTURE'):
        folder = Path(os.environ['CAPTURE'])
        (folder / 'First-light.json').write_bytes(data)
        (folder / 'First-light.txt').write_text(report)
    hit('#backCourse')
    hit('#refreshBook')
    expect(teacher.locator('#courseTab')).to_contain_text('0/5')
    hit('#shut')
    expect(teacher.locator('#meter')).to_contain_text('0.000')
    assert not errors, errors
    print(width,'touch' if mobile else 'keyboard',len(data),'bytes, short, repair, wrong probes, restart, round trip, teacher isolation passed')
    student.close()
    teacher.close()


if __name__=='__main__':
    with sync_playwright() as pw, TemporaryDirectory() as folder:
        lab = LocalLab(folder)
        browser = pw.chromium.launch(executable_path=os.getenv('CHROME'))
        try:
            lab.start()
            for width in (1440,390,320):
                exercise(browser,lab,width)
        finally:
            browser.close()
            lab.stop()
