"""Capture a silent walkthrough from the running UI. Requires Playwright and ffmpeg."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from tempfile import TemporaryDirectory
import os, subprocess
with TemporaryDirectory() as folder, sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.getenv('CHROME'))
    p=b.new_page(viewport=dict(width=1440,height=1000))
    p.goto(Path('classic.html').resolve().as_uri())
    p.add_style_tag(content="""
      .heading{margin:12px 0} #board{max-width:575px}
      .editor,footer{display:none}
      #caption{position:fixed;bottom:0;left:0;right:0;height:146px;padding:28px 50px;
      background:#152021;color:white;font:500 27px/1.45 system-ui;text-align:center}
      #caption strong{display:block;color:#b1f547;font:700 23px monospace;margin-bottom:10px}
    """)
    p.evaluate("document.body.insertAdjacentHTML('beforeend','<div id=caption></div>')")
    frames=[]
    def shot(title,copy):
        p.evaluate("""([title,copy])=>{
        const c=document.getElementById('caption')
        c.innerHTML='<strong></strong>'
        c.firstChild.textContent=title
        c.append(copy)
        }""",[title,copy])
        path=Path(folder)/f'{len(frames):02}.png'
        p.screenshot(path=path)
        frames.append(path)
    def pin(v): p.click('[data-pin="'+v+'"]')
    shot('College/University division  •  Cosmo Hacks 2026','Faraday-Live   /   Can you find the one misplaced wire keeping this LED dark?')
    shot('01   /   The first lab','A student can copy the shape of a circuit and still miss the connection by one hole.')
    pin('D8')
    shot('02   /   Trace the blue wire','Selecting D8 reveals the connected strips in green. The LED lead at E9 sits just outside.')
    shot('03   /   Read the graph','The broken line marks the missing link from the resistor at C7 to the LED at E9.')
    pin('E9')
    shot('04   /   Check a mistake','E9 is already occupied. The editor keeps the wire selected so we can try again.')
    pin('D9')
    shot('05   /   Move one hole','D9 shares a strip with E9. All three links pass and the virtual LED lights up.')
    p.click('#undo')
    shot('06   /   Try another answer','Undo restores the fault. Is D9 the only hole that works?')
    pin('D8')
    pin('A9')
    shot('07   /   Test A9','A9 works too. JavaScript groups holes A–E and F–J separately in each column.')
    pin('A9')
    shot('08   /   Under the hood','A union-find algorithm merges strips joined by wires, then compares six fixed terminals.')
    p.select_option('#lab',index=2)
    shot('09   /   Bypassed resistor','The red wire joins both resistor leads. A missing feed and a short appear together.')
    p.click('#fix')
    shot('10   /   Find a repair','The solver tries wire assignments in both directions and minimizes endpoint moves.')
    p.select_option('#lab',index=3)
    shot('11   /   Supply short','In this virtual fault the red wire connects opposite supply terminals across the gap.')
    p.click('#fix')
    shot('12   /   Verify the change','The suggested move removes the short. The graph is recalculated after every edit.')
    p.select_option('#lab',index=1)
    shot('13   /   Practice independently','Now the return is open. Which lower strip reaches the second LED lead?')
    pin('H10')
    shot('14   /   Follow the highlight','The violet wire reaches column 10. The target lead at F9 belongs to column 9.')
    pin('H9')
    shot('15   /   H9 restores the return','The glow checks wiring topology only. The app does not measure or certify real circuits.')
    shot('Faraday-Live   /   Built with HTML, SVG, CSS and JavaScript','AI assisted design, implementation, testing and this walkthrough. Checks run locally.')
    b.close()
    subprocess.run(['ffmpeg','-loglevel','error','-y','-framerate','1/8','-i',folder+'/%02d.png',
        '-vf','fps=12,format=yuv420p','-c:v','libx264','-threads','3','-preset','veryfast','-movflags','+faststart','Faraday-Live-demo.mp4'],check=True)
