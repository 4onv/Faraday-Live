"""End-to-end verification of the instrument deck and local replay packet."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, json, tempfile
with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
    b=pw.chromium.launch(executable_path=os.getenv('CHROME'))
    for w,entry in [(1440,'index.html'),(390,'Faraday-Live.html'),(320,'index.html')]:
        p=b.new_page(viewport=dict(width=w,height=900),is_mobile=w<500,has_touch=w<500,reduced_motion='reduce')
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.set_default_timeout(5000)
        p.goto(Path(entry).resolve().as_uri())
        action=p.tap if w<500 else p.click
        def hit(selector):
            if selector in ('#open','#runs','#guide','#save') and not p.is_visible(selector):
                action('#tools')
            action(selector)
        def coord(address):
            if not p.is_visible('#coord'):hit('#typing')
            p.fill('#coord',address)
            p.press('#coord','Enter')
        def save(selector):
            with p.expect_download() as event:hit(selector)
            name=Path(tmp)/event.value.suggested_filename
            event.value.save_as(name)
            return name
        def load(data):
            hit('#open');p.fill('textarea',json.dumps(data));hit('form button.primary')
        def check():
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
            assert not errors,errors
        hit('#sweep')
        assert '0.000 mA' in p.inner_text('#sampleI')
        assert '4.286 mA' in p.inner_text('#sampleRef')
        p.press('#sweepInput','End')
        assert '5.0 V' in p.inner_text('#sampleV')
        assert '3.3 V' in p.inner_text('#supply')
        assert p.evaluate("getComputedStyle(document.querySelector('#wheel')).transitionDuration")=='0s'
        hit('#less');assert '4.9 V' in p.inner_text('#sampleV')
        check()
        if w==1440 and os.getenv('AXE'):
            p.add_script_tag(path=os.getenv('AXE'))
            issues=p.evaluate("""async()=> (await axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>[v.id,v.nodes[0].target])""")
            assert not issues,issues
        hit('#sweep');coord('Z99')
        assert 'Enter a hole' in p.inner_text('#hint')
        coord('d8');coord('d9')
        assert 'Matched' in p.inner_text('#brief')
        assert p.get_attribute('[data-hole][tabindex="0"]','data-hole')=='D9'
        hit('#measure');hit('#undo')
        assert p.get_attribute('#probe','aria-pressed')=='true'
        coord('D8')
        assert 'Probe D8' in p.inner_text('#hint')
        assert p.eval_on_selector('#incidence','el=>el.scrollWidth<=el.clientWidth')
        hit('#redo');hit('#reset')
        assert p.get_attribute('#probe','aria-pressed')=='true'
        hit('#debug');p.press('[data-plan="0"]','Enter')
        assert p.evaluate('document.activeElement.textContent')=='Connections match'
        hit('#probe');coord('A1');hit('#hold');coord('E9')
        assert '-1.414' in p.inner_text('#meter')
        assert 'balance' in p.inner_text('#why')
        hit('#ground');assert '1.886' in p.inner_text('#meter')
        coord('A3');assert p.is_disabled('#hold')
        check()
        hit('#runs')
        assert p.get_by_role('dialog',name='Challenge & replay').is_visible()
        hit('#tryPuzzle')
        assert 'fault' in p.inner_text('#error')
        hit('#close');hit('#free');hit('#blank');hit('#add')
        p.select_option('[name=type]','S')
        p.select_option('[name=p0]','B1');p.select_option('[name=p1]','B4')
        hit('form button.primary')
        hit('#add');p.select_option('[name=type]','R')
        p.select_option('[name=p0]','C4');p.select_option('[name=p1]','G12')
        hit('form button.primary')
        assert '0.000' in p.inner_text('#meter')
        hit('#panel [data-edit="1"]')
        p.select_option('[name=contact]','1');hit('form button.primary')
        assert '10.000' in p.inner_text('#meter')
        hit('#capture');coord('B4');coord('B5')
        hit('#runs');hit('#tryPuzzle')
        assert 'Bench challenge' in p.inner_text('#title')
        p.press('#hint1','Enter')
        assert p.evaluate('document.activeElement.id')=='hint2'
        p.keyboard.press('Enter')
        assert p.evaluate('document.activeElement.dataset.preview')=='0'
        p.keyboard.press('Tab')
        assert p.evaluate('document.activeElement.dataset.plan')=='0'
        coord('B5');coord('B4')
        hit('#runs');path=save('#record')
        data=json.loads(path.read_text())
        load(data)
        assert 'Open connection' not in p.inner_text('#panel')
        assert not p.is_disabled('#redo')
        hit('#redo')
        assert 'Connections match' in p.inner_text('#panel')
        hit('#undo');coord('B5');coord('D4')
        assert p.is_disabled('#redo')
        data['frames']=[['A1']]
        load(data)
        assert 'frame' in p.inner_text('#error')
        hit('#close')
        bad=data['start'];bad['parts'].append(dict(id='V2',p=['E1','H12'],v=2))
        load(bad)
        assert 'additional supplies' in p.inner_text('#error')
        hit('#close')
        assert 'Connections match' in p.inner_text('#panel')
        hit('#guided')
        assert 'First light' in p.inner_text('#title')
        check()
        p.select_option('#lesson',index=3)
        assert '33.0 nA' in p.inner_text('#meter')
        hit('#sweep')
        assert '33.0 nA' in p.inner_text('#sampleI')
        hit('#measure')
        assert '-33.0 nA' in p.inner_text('#panel')
        check()
        load(dict(version=2,size=6,parts=[dict(id='V1',p=['A1','J6'],v=5),
                                           dict(id='R1',p=['B1','I6'],v=1000000)]))
        assert '5.0 µA' in p.inner_text('#meter')
        check()
        # A 12-net design must remain navigable when the graph needs to pan.
        load(dict(version=2,size=12,parts=[dict(id='V1',p=['A1','J12'],v=5)]+[
            dict(id='R'+str(i),p=['B'+str(i),'C'+str(i+1)],v=1000)
            for i in range(1,11)]))
        hit('#measure')
        assert p.is_visible('#graphScroll')
        coord('C11')
        assert p.eval_on_selector('#incidence','el=>el.scrollLeft>0')
        coord('A1')
        assert p.eval_on_selector('#incidence','el=>el.scrollLeft===0')
        check()
        print(w,entry,'instrument and replay passed')
        p.close()
    b.close()
