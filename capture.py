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

# The service-only controls are intentionally absent from a file:// open.
# Capture both form factors against a temporary SQLite profile.
from lab_test import LocalLab
from tempfile import TemporaryDirectory
with TemporaryDirectory() as folder, sync_playwright() as w:
    service=LocalLab(folder)
    base=service.start()
    try:
        b=w.chromium.launch(executable_path=os.getenv('CHROME'))
        for width,height in [(1440,1050),(390,844),(320,640)]:
            p=b.new_page(viewport=dict(width=width,height=height),
                         reduced_motion='reduce',has_touch=width<500,is_mobile=width<500)
            p.goto(base)
            p.wait_for_selector('#bookButton[data-count]')
            hit=p.tap if width<500 else p.click
            def shot(tag):
                p.wait_for_timeout(400)
                p.mouse.move(0,0)
                p.evaluate('window.getSelection()?.removeAllRanges()')
                p.screenshot(path=f'{tag}-{width}.png',full_page=width>500 and tag in ['bench','field'])
            def dial(address):
                p.select_option('#letter',address[0])
                p.select_option('#column',address[1:])
                hit('#contact')
            if width>500:
                hit('[data-preview="0"]')
                shot('bench')
                hit('[data-plan="0"]')
            else:
                shot('bench')
                dial('D8');dial('A9')
            hit('#verify')
            hit('#tryTest')
            if width<500:dial('E9')
            else:hit('[data-hole="E9"]')
            p.evaluate('scrollTo(0,0)')
            shot('field')
            hit('#verify')
            p.wait_for_selector('#showCourse')
            shot('receipt')
            hit('#showCourse')
            shot('record')
            hit('#shut')
            p.evaluate('scrollTo(0,0)')
            assert p.text_content('#proof')=='✓ Server verified'
            shot('certified')
            p.close()
        b.close()
    finally:
        service.stop()
