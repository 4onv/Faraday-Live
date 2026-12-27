"""Capture the connected judging video. Uses temporary profiles and real UI actions.
A separate browser page lays out captions and real viewport and dialog captures.
No test response, URL, cookie or private profile is inserted into the frames.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import base64
import os
import subprocess
from lab_test import LocalLab, sync_playwright, expect

STAGE = """
<!DOCTYPE html><html lang="en"><meta charset="utf-8">
<style>
*{box-sizing:border-box}
body{margin:0;background:#142d27;color:#f5faef;font:500 28px/1.33 system-ui}
main{display:flex;align-items:center;justify-content:space-evenly;height:850px;
background:linear-gradient(#2554444d 1px,transparent 1px),linear-gradient(90deg,#2554444d 1px,transparent 1px),#122520;background-size:28px 28px}
figure{margin:0}
img{display:block;max-height:850px}
main.duo figure:first-child img{height:748px;border-radius:15px}
main.duo figure:last-child img{height:766px;border-radius:16px}
figcaption{font:700 18px monospace;color:#baf878;text-transform:uppercase;margin:0 0 11px;letter-spacing:1px}
aside{height:174px;padding:22px 52px;border-top:1px solid #749585}
strong{font:700 22px monospace;color:#b7fb59;display:block;margin-bottom:13px}
i{display:block;background:#baff52;height:5px;position:absolute;top:847px;left:0}
span{float:right;font:600 21px monospace;color:#c2d6d0}
</style><main></main><aside><i></i><span></span><strong></strong><div></div></aside></html>"""

def make(tmp):
    lab=LocalLab(tmp)
    origin=lab.start()
    frames=[]
    scene=0
    errors=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROME'))
        desktop=browser.new_page(viewport={'width':1440,'height':850},reduced_motion='reduce')
        phone=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,
                               has_touch=True,reduced_motion='reduce')
        stage=browser.new_page(viewport={'width':1440,'height':1024})
        stage.set_content(STAGE)
        for p in [phone,desktop]:
            p.set_default_timeout(8000)
            p.on('pageerror',lambda exc:errors.append(str(exc)))

        def visit():
            desktop.goto(origin)
            desktop.wait_for_selector('#bookButton[data-count]')
            # Keep the whole primary action visible while the caption occupies
            # the bottom of the movie. No circuit state or readings are altered.
            desktop.add_style_tag(content="""
              #rack, footer{display:none}
              .intro,.chooser{margin:7px 0}
              .intro h1{font-size:38px}
              header img{width:132px}
              .bar,.trace,.legend,#hint{padding:6px 12px}
              article{max-height:410px!important;padding:14px 18px}
              article>*{margin-bottom:8px}
              #board{max-height:340px}
              body:has(#scope:not([hidden])) #board{max-height:194px}
              body:has(#scope:not([hidden])) .legend,
              body:has(#scope:not([hidden])) .entry{display:none}
              body:has(#scope:not([hidden])) #mat,
              body:has(#reason:not([hidden])) #mat{flex:none}
              body:has(#reason:not([hidden])) #board{max-height:270px}
              #scope,#reason{padding:7px 14px}
              #wheel{width:64px}
              #scope .chart{max-height:108px}
              .sweepLayout{margin-top:2px}
              .controls{margin:1px}
              #reason p{margin:4px 0}
              #ledger{max-height:97vh}
            """)
        def snap(p,crop=False):
            p.wait_for_timeout(350)
            p.mouse.move(0,0)
            p.evaluate('window.getSelection()?.removeAllRanges();scrollTo(0,0)')
            assert not p.is_visible('#challengeURL')
            return 'data:image/png;base64,'+base64.b64encode(p.locator('#ledger').screenshot() if crop else p.screenshot()).decode()
        def caption(label,text):
            nonlocal scene
            scene+=1
            stage.evaluate("""([label,text,n])=>{
              document.querySelector('strong').textContent=label
              document.querySelector('aside div').textContent=text
              document.querySelector('span').textContent=String(n).padStart(2,'0')+' / 20'
              document.querySelector('i').style.width=n/20*100+'%'
            }""",[label,text,scene])
            assert stage.evaluate("document.querySelector('aside div').getBoundingClientRect().bottom<1021"),label
        def frame(seconds=8,duo=False):
            urls=[snap(desktop,duo)]
            if duo:urls.append(snap(phone))
            stage.evaluate("""async urls=>{
              const stage=document.querySelector('main')
              stage.className=urls.length===2?'duo':''
              stage.replaceChildren()
              for(const [i,url] of urls.entries()){
                const f=document.createElement('figure')
                if(urls.length===2){
                  const label=document.createElement('figcaption')
                  label.textContent=document.querySelector('span').textContent.startsWith('09')?
                    (i===0?'Profile A   /   Student':'Profile B   /   Reviewer'):
                    (i===0?'Profile A   /   Author':'Profile B   /   Student')
                  f.append(label)
                }
                const img=new Image()
                img.src=url
                f.append(img)
                stage.append(f)
                await img.decode()
              }
            }""",urls)
            name=f'capture-{len(frames):03}.png'
            stage.screenshot(path=Path(tmp)/name)
            frames.append((name,seconds))
        click=desktop.click
        def pin(address): click('[data-hole="'+address+'"]')
        def lesson(i): desktop.select_option('#lesson',index=i)
        def apply(): click('[data-plan="0"]')
        def dial(address):
            phone.select_option('#letter',address[0])
            phone.select_option('#column',address[1:])
            phone.tap('#contact')
        try:
            visit()
            caption('College/University division   /   Cosmo Hacks 2026',
                    'Faraday-Live • A first-year student sees a dark LED. Can we find the missed connection and prove the fix?')
            frame()
            caption('Follow the blue lead',
                    'Pick D8. Green marks connected metal strips. The blue jumper ends one column short of the LED anode at E9.')
            pin('D8');frame()
            caption('Test a prediction',
                    'Would a higher voltage help? Green stays flat at all 50 DC points. The dashed curve shows the reference circuit.')
            click('#sweep');frame(3)
            desktop.press('#sweepInput','End');expect(desktop.locator('#sampleV')).to_contain_text('5.0')
            frame(5)
            caption('More than one answer',
                    'E9 is occupied. A9 reaches its strip through a different hole. The LED lights and the simulated current rises to 4.286 mA.')
            click('#sweep');pin('E9')
            expect(desktop.locator('#hint')).to_contain_text('Occupied');frame(3)
            pin('A9');expect(desktop.locator('#meter')).to_contain_text('4.286');frame(5)
            caption('Run the server check',
                    'Undo the move. Node workers evaluate 276 one-end edits. A separate graph walk checks each proposed route.')
            click('#undo');frame(2);click('#verify');desktop.wait_for_selector('#usePlan')
            expect(desktop.locator('.slip')).to_contain_text('276 candidates')
            frame(6)
            caption('Compare the topology',
                    'Trace D8 → D9. The engine joins strips through jumpers and compares terminal groups. A9 and D9 both pass.')
            click('#usePlan');frame(4);apply();frame(4)
            caption('From a repair to an experiment',
                    'The server checks the lesson reference and assigns a measurement. Put red on the anode and use the supply return as COM.')
            click('#verify');desktop.wait_for_selector('#tryTest');frame(4)
            click('#tryTest');desktop.wait_for_selector('#locator');frame(2);pin('E9')
            expect(desktop.locator('#meter')).to_contain_text('1.886');frame(2)
            caption('Check the reading',
                    'The server resolves both probes, checks current balance and records 1.886 V in SQLite. The browser never submits a grade.')
            click('#verify');desktop.wait_for_selector('#showCourse');frame(3)
            click('#showStudy');desktop.wait_for_selector('#exportExperiment');frame(5)
            caption('Reproduce the experiment',
                    'A teacher opens the exported file in a second profile. The server rebuilds the circuit and compares the reading with a separate formula.')
            with desktop.expect_download() as export:
                click('#exportExperiment')
            phone.goto(origin)
            phone.tap('#bookButton');phone.wait_for_selector('#spaceName');phone.tap('#courseTab')
            phone.set_input_files('#reviewFile',dict(name='lesson.json',mimeType='application/json',
                                  buffer=Path(export.value.path()).read_bytes()))
            phone.tap('#reviewForm button')
            expect(phone.locator('.stamp')).to_contain_text('File reproduced')
            expect(phone.locator('#courseTab')).to_contain_text('0/5')
            frame(6,True)
            phone.tap('#shut')
            click('#shut');expect(desktop.locator('#proof')).to_contain_text('Server verified');frame(2)
            caption('Try a different reference point',
                    'Pin A1 at 3.300 V as COM. E9 now reads −1.414 V. The circuit is unchanged. The reference point changed.')
            pin('A1');click('#hold');expect(desktop.locator('#proof')).to_have_text('Simulated');frame(3)
            pin('E9');expect(desktop.locator('#meter')).to_contain_text('-1.414');frame(5)
            caption('An impossible measurement',
                    'The wire shorts an ideal voltage source. The solver withholds current. After repair, two 1 kΩ branches draw 6 mA together.')
            lesson(2);expect(desktop.locator('#meter')).to_contain_text('FAULT');frame(4)
            apply();expect(desktop.locator('#meter')).to_contain_text('6.000');frame(4)
            caption('Two faults in a bridge',
                    'Grouping interchangeable empty strips reduces this search to 8,168 candidates. No one-lead move works. The two-step route does.')
            lesson(4);click('[data-preview="0"]')
            expect(desktop.locator('#panel')).to_contain_text('8,168');frame(5);apply();frame(3)
            caption('Zero volts across distinct nets',
                    'Probe the two ends of R5. They have equal potential. The server checks that we actually selected two different nets.')
            click('#measure');pin('F7');click('#hold');pin('D5');frame(4)
            click('#verify');desktop.wait_for_selector('#showCourse');frame(4);click('#shut')
            caption('Write an original challenge',
                    'Copy the corrected bridge into Design. Lock its working connections. Move the B5 end of R1 to B6 to create a new fault.')
            click('#free');click('#capture');pin('B5');frame(3);pin('B6');frame(5)
            caption('Save and reopen after restart',
                    'Save privately. After a real service restart, the same browser profile reopens the circuit from the SQLite database.')
            click('#bookButton');desktop.fill('#spaceName','Bridge / missing midpoint')
            click('#saveSpace button');desktop.wait_for_selector('[data-access]');frame(3)
            lab.stop();assert lab.start()==origin
            visit();click('#bookButton');click('[data-load="0"]');click('#proceed')
            expect(desktop.locator('#hint')).to_contain_text('Opened');frame(5)
            caption('Give a second profile access',
                    'The owner deliberately enables a local link. Only a validated, unsolved challenge can be shared. The second profile sees the exercise.')
            click('#bookButton');click('[data-access="0"]');frame(3);click('#proceed')
            desktop.wait_for_selector('#challengeURL')
            phone.goto(desktop.input_value('#challengeURL'))
            phone.wait_for_selector('#proceed')
            click('#backShelf');frame(5,True)
            caption('Use large contact selectors',
                    'On a phone layout, pick B6 and move it back to B5 using the row and column controls. The meter stays in view.')
            phone.tap('#proceed');dial('B6');frame(4,True);dial('B5')
            expect(phone.locator('#meter')).to_contain_text('5.000');frame(4,True)
            caption('Count one solution per profile',
                    'The student runs Check circuit. The author refreshes the lab book. One verified solution is recorded without naming the student.')
            phone.tap('#verify');expect(phone.locator('.slip')).to_contain_text('counted')
            click('#refreshBook');expect(desktop.locator('.fileRow')).to_contain_text('1 solve')
            frame(8,True)
            caption('Make the exercise private again',
                    'The owner revokes access. Reopening the link now fails. Any previously downloaded copy still works.')
            link=desktop.get_by_text('Link & privacy',exact=True)
            link.click();url=desktop.input_value('#challengeURL');click('#revoke')
            expect(desktop.locator('#bookMessage')).to_contain_text('revoked')
            phone.goto(url);phone.tap('#shut');expect(phone.locator('#bookError')).to_contain_text('private')
            frame(8,True)
            caption('Faraday-Live   /   HTML · SVG · JavaScript · Node · SQLite',
                    'ChatGPT and Codex generated the interface, solver, backend, tests and demo scripts. This is a virtual DC model for learning.')
            click('#shut');click('#guided');lesson(0);pin('D8');pin('A9');click('#measure');pin('E9');frame()
            assert scene==20 and sum(d for _,d in frames)==160
            assert not errors,errors
        finally:
            browser.close()
            lab.stop()
    manifest=Path(tmp)/'list.txt'
    manifest.write_text(''.join(f"file '{name}'\nduration {d}\n" for name,d in frames)+f"file '{frames[-1][0]}'\n")
    subprocess.run(['ffmpeg','-loglevel','error','-y','-f','concat','-safe','0','-i',str(manifest),
                    '-vf','fps=12,format=yuv420p','-t','160','-c:v','libx264','-threads','3',
                    '-preset','veryfast','-movflags','+faststart','Faraday-Live-demo.mp4'],check=True)

if __name__=='__main__':
    with TemporaryDirectory() as tmp:
        make(tmp)
