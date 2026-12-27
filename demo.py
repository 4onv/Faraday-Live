"""Create a 136-second silent, captioned walkthrough from 17 real app states."""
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
      article{max-height:410px} #board{max-height:365px}
      .bar,#rack,#hint,.trace,.legend{padding:7px 16px}
      footer{visibility:hidden}
      #caption{position:fixed;bottom:0;left:0;right:0;height:174px;background:#132724;color:white;padding:28px 55px;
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
            c.firstChild.style.width=(num/17*100)+'%'
            c.append(copy)
        }""",[title,copy,len(scenes)+1])
        path=Path(folder)/f'{len(scenes):02}.png'
        p.screenshot(path=path)
        scenes.append(path)
    def pin(v):p.click('[data-hole="'+v+'"]')
    def lab(i):p.select_option('#lesson',index=i)
    def repair():p.click('[data-plan="0"]')
    shot('College/University division  /  Cosmo Hacks 2026','Faraday-Live   •   One hole keeps this LED dark. Which one would you move?')
    pin('D8')
    shot('01  /  Follow the blue jumper','Green marks a single electrical net. It reaches column 8, one strip short of the anode at E9.')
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
    pin('E9')
    shot('06  /  Probe the anode','The LED model uses a 1.8 V knee, a 20 Ω slope and leakage. Here its forward drop is about 1.886 V.')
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
    p.click('#challenge');p.click('#newround')
    p.fill('[name=seed]','421');p.click('form button.primary')
    shot('15  /  Challenge 421','Seeded challenges hide repairs. A separate graph walk checks repairs, and a bisection oracle checks 252 DC examples.')
    p.click('#hint1');p.click('#hint2');repair()
    shot('Faraday-Live   /   HTML · SVG · JavaScript','AI assisted design, code, testing and this demo. The offline model is for virtual DC exercises only.')
    assert len(scenes)==17
    browser.close()
    subprocess.run(['ffmpeg','-loglevel','error','-y','-framerate','1/8','-i',folder+'/%02d.png',
                    '-vf','fps=12,format=yuv420p','-c:v','libx264','-threads','3','-preset','veryfast',
                    '-movflags','+faststart','Faraday-Live-demo.mp4'],check=True)
