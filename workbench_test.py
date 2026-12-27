"""Black-box checks of the browser entry points. Optional AXE points to axe.min.js."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, json, tempfile

with sync_playwright() as pw, tempfile.TemporaryDirectory() as temp:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME'))
    for width,entry in [(1366,'index.html'),(390,'index.html'),(320,'index.html'),(1280,'Faraday-Live.html')]:
        touch=width<500
        p=browser.new_page(viewport=dict(width=width,height=800),has_touch=touch,is_mobile=touch,
                           reduced_motion='reduce' if touch else 'no-preference')
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.set_default_timeout(3500)
        p.goto(Path(entry).resolve().as_uri())
        action=p.tap if touch else p.click
        def hit(selector):
            if selector in ('#open','#runs','#guide','#save') and not p.is_visible(selector):
                action('#tools')
            action(selector)
        def pin(s):hit('[data-hole="'+s+'"]')
        def audit():
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth && document.images[0].naturalWidth>0')
            if width==1366 and os.getenv('AXE'):
                p.add_script_tag(path=os.getenv('AXE'))
                result=p.evaluate("""async()=> (await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>[v.id,v.nodes[0].target])""")
                print('axe',result)
                assert not result
        audit()
        if touch:
            assert p.evaluate("getComputedStyle(document.querySelector('.scale div')).transitionDuration")=='0s'
        hit('[data-preview="0"]')
        assert 'Preview only' in p.inner_text('#hint')
        pin('D8');pin('E9')
        assert 'Occupied' in p.inner_text('#hint')
        pin('A9')
        assert 'match' in p.inner_text('#panel') and '4.286' in p.inner_text('#meter')
        hit('#undo');hit('#redo');hit('#reset')
        p.focus('[data-hole="D8"]')
        for key in ['Enter','ArrowRight','Enter']:p.keyboard.press(key)
        assert 'match' in p.inner_text('#panel')
        hit('[data-answer="2"]')
        assert 'Try again' in p.inner_text('#feedback')
        hit('[data-answer="0"]')
        assert 'Correct' in p.inner_text('#feedback')
        hit('#measure')
        pin('E9')
        assert '1.886' in p.inner_text('#meter')
        hit('[data-net="0"]')
        assert '3.300' in p.inner_text('#meter')
        audit()
        for i in range(5):
            p.select_option('#lesson',index=i)
            if i==2: assert 'FAULT' in p.inner_text('#meter')
            hit('[data-plan="0"]')
            assert 'Connections match' in p.inner_text('#panel')
            if i==1:
                hit('#probe');pin('C6')
                assert '2.500' in p.inner_text('#meter')
        hit('#challenge')
        hit('#newround');p.fill('[name=seed]','421');hit('form button.primary')
        assert not p.locator('[data-plan]').count()
        hit('#hint1');hit('#hint2');hit('[data-plan="0"]')
        assert '2 hints' in p.inner_text('#panel')
        hit('#free');hit('#blank')
        hit('#resize');p.fill('[name=n]','30');hit('form button.primary')
        assert p.locator('[data-hole]').count()==300
        hit('#add');p.select_option('[name=type]','R')
        p.select_option('[name=p0]','B1');p.select_option('[name=p1]','B1')
        hit('form button.primary')
        assert 'unoccupied' in p.inner_text('#error')
        p.select_option('[name=p1]','H12');p.fill('[name=v]','1000')
        hit('form button.primary')
        assert '3.300' in p.inner_text('#meter')
        hit('#capture')
        hit('#zoom');pin('B1');pin('B2')
        assert 'Open connection' in p.inner_text('#panel')
        with p.expect_download() as event:hit('#save')
        out=Path(temp)/'test.json'
        event.value.save_as(out)
        assert json.loads(out.read_text())['size']==30
        hit('#open')
        p.fill('textarea','{"version":2,"size":30,"parts":[{"id":"<img>"}]}')
        hit('form button.primary')
        assert 'V1' in p.inner_text('#error')
        p.fill('textarea','{')
        hit('form button.primary')
        assert 'Invalid JSON' in p.inner_text('#error')
        p.set_input_files('#file',out)
        p.wait_for_function('document.querySelector("textarea").value.length>100')
        hit('form button.primary');hit('[data-plan="0"]')
        assert 'Connections match' in p.inner_text('#panel')
        hit('#build');hit('#unlock');hit('#panel [data-edit="1"]');hit('#remove')
        assert '0.000' in p.inner_text('#meter')
        hit('#guide');p.keyboard.press('Escape')
        assert not p.locator('dialog').is_visible()
        assert not errors,errors
        print(width,entry,'passed')
        p.close()
    browser.close()
