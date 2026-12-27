"""Create a 144-second silent, captioned walkthrough from 18 real app states."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
import os, subprocess

with TemporaryDirectory() as folder, sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROME'))
    p=browser.new_page(viewport={'width':1440,'height':1024},reduced_motion='reduce')
    p.goto(Path('index.html').resolve().as_uri())
    p.add_style_tag(content="""
      .wrap{width:95%} header img{width:135px}
      .chooser,.intro{margin:9px 0} .intro h1{font-size:38px}
      article{max-height:410px!important} #board{max-height:365px}
      .bar,#rack,#hint,.trace,.legend{padding:7px 16px}
      footer{visibility:hidden}
      #caption{pointer-events:none}
      body:has(#scope:not([hidden])) #board{max-height:218px}
      body:has(#scope:not([hidden])) #rack,body:has(#scope:not([hidden])) .entry,body:has(#reason:not([hidden])) #rack{display:none}
      body:has(#scope:not([hidden])) #mat{flex:none}
      body:has(#scope:not([hidden])) .legend{display:none}
      body:has(#reason:not([hidden])) #mat{flex:none}
      #rack{display:none}
      body:has(#reason:not([hidden])) #board{max-height:298px}
      #scope,#reason{padding:7px 14px}
      #wheel{width:62px}
      #scope .chart{max-height:118px}
      .sweepLayout{margin-top:2px}
      .controls{margin:1px}
      #reason p{margin:4px 0}
      #caption{position:fixed;bottom:0;left:0;right:0;height:156px;background:#132724;color:white;padding:21px 55px;
        font:500 28px/1.36 system-ui;box-shadow:0 -2px 0 #dfe6dd}
      #caption strong{display:block;color:#befb68;font:700 21px monospace;margin-bottom:11px}
      #caption i{position:absolute;top:0;left:0;height:5px;background:#b7fc4c}
    """)
    p.evaluate("document.body.insertAdjacentHTML('beforeend','<div id=caption></div>')")
    scenes=[]
    def shot(title,copy):
        p.evaluate("""([title,copy,num])=>{
            window.scrollTo(0,0)
            const c=document.getElementById('caption')
            c.innerHTML='<i></i><strong></strong>'
            c.querySelector('strong').textContent=title
            c.firstChild.style.width=(num/18*100)+'%'
            c.append(copy)
        }""",[title,copy,len(scenes)+1])
        if len(scenes)==2:
            assert p.locator('#plot').bounding_box()['y']+p.locator('#plot').bounding_box()['height']<868
        if len(scenes)==7:
            assert p.locator('#why').bounding_box()['y']+p.locator('#why').bounding_box()['height']<868
        path=Path(folder)/f'{len(scenes):02}.png'
        p.mouse.move(0,0)
        p.screenshot(path=path)
        scenes.append(path)
    def pin(v):p.click('[data-hole="'+v+'"]')
    def lab(i):p.select_option('#lesson',index=i)
    def repair():p.click('[data-plan="0"]')
    shot('College/University division  /  Cosmo Hacks 2026','Faraday-Live   •   One hole keeps this LED dark. Which one would you move?')
    pin('D8')
    shot('01  /  Follow the blue jumper','Green marks a single electrical net. It reaches column 8, one strip short of the anode at E9.')
    p.click('#sweep')
    p.press('#sweepInput','End')
    shot('What if we raise the supply?','The green line stays flat at every voltage. Amber predicts the working LED response. This is a DC sweep, not a time trace.')
    p.click('#sweep')
    pin('E9')
    shot('02  /  Occupied contact','E9 already holds the LED. A student can share its strip through another free hole.')
    pin('A9')
    shot('03  /  Try a different answer','A9 works too. The LED reaches 4.286 mA. Each column has separate upper and lower strips.')
    p.click('#undo')
    p.click('[data-preview="0"]')
    shot('04  /  Compare alternatives','The solver checks 276 one-end edits. It ranks jumper moves first and uses distance to break ties.')
    repair()
    p.click('#measure')
    shot('05  /  Inspect the graph','A union-find algorithm joins wired strips. Each dot places one terminal on a net. Wire crossings do not connect.')
    pin('A1');p.click('#hold');pin('E9')
    shot('06  /  Measure across two points','COM is at 3.300 V. The red probe reads 1.886 V at E9. Their signed difference is −1.414 V across the resistor.')
    lab(1)
    shot('07  /  Predict the midpoint','With the return open, the divider draws no current. What happens once both 1 kΩ resistors are in series?')
    repair()
    p.click('#probe');pin('C6')
    shot('08  /  Verify the prediction','The probe reads 2.500 V. The solver enforces current balance at each unknown node and checks total power.')
    lab(2)
    shot('09  /  Reject an impossible state','A wire shorts the ideal supply. The meter withholds a result instead of inventing a finite current.')
    repair()
    shot('10  /  Two parallel paths','The corrected network draws 6 mA. Both 1 kΩ branches share 3 V and carry 3 mA each.')
    lab(4)
    p.click('[data-preview="0"]')
    shot('11  /  Two faults at once','Grouping equivalent empty strips cuts this search to 8,168 candidates. The result needs two edits.')
    repair()
    p.click('#measure')
    shot('12  /  A balanced bridge','Two midpoint nets have the same voltage. Current through R5 is zero even though those nets are distinct.')
    p.click('#free')
    shot('13  /  Design your own exercise','Place up to 16 parts, change the supply or resize the board. Lock a reference and move leads to create a puzzle.')
    p.click('#capture')
    pin('B5');pin('B6')
    shot('14  /  A new fault','Moving R1 to B6 changes the terminal pairs. The same engine diagnoses this edit. Export JSON to share it.')
    p.click('#runs');p.click('#tryPuzzle')
    shot('15  /  Play the custom fault','Replay validates the reference and a repair path. Students can solve this fault, export their moves and step through them later.')
    p.click('#hint1');p.click('#hint2');repair()
    shot('Faraday-Live   /   HTML · SVG · JavaScript','AI assisted design, code, testing and this demo. The offline model is for virtual DC exercises only.')
    assert len(scenes)==18
    browser.close()
    subprocess.run(['ffmpeg','-loglevel','error','-y','-framerate','1/8','-i',folder+'/%02d.png',
                    '-vf','fps=12,format=yuv420p','-c:v','libx264','-threads','3','-preset','veryfast',
                    '-movflags','+faststart','Faraday-Live-demo.mp4'],check=True)
