"""Recreate instrument screenshots in the current directory."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
with sync_playwright() as w:
    b=w.chromium.launch(executable_path=os.getenv('CHROME'))
    for width in (1440,390,320,820):
        p=b.new_page(viewport={'width':width,'height':960},reduced_motion='reduce',has_touch=width<500)
        p.goto(Path('index.html').resolve().as_uri())
        p.click('[data-hole="D8"]')
        p.click('#sweep')
        p.press('#sweepInput','End')
        p.mouse.move(0,0)
        p.screenshot(path='sweep-'+str(width)+'.png',full_page=True)
        p.click('#sweep')
        p.click('[data-hole="A9"]')
        p.click('#measure')
        p.click('[data-hole="A1"]')
        p.click('#hold')
        p.click('[data-hole="E9"]')
        p.mouse.move(0,0)
        p.screenshot(path='probe-'+str(width)+'.png',full_page=True)
        if width==1440:
            p.select_option('#lesson',index=4)
            p.click('[data-preview="0"]')
            p.screenshot(path='bridge-1440.png',full_page=True)
        p.close()
    b.close()
