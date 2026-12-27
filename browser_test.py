from playwright.sync_api import sync_playwright
from pathlib import Path
import os
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROME'))
 for width in (1280,390,320):
  p=b.new_page(viewport=dict(width=width,height=900),has_touch=width<500)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.goto(Path('classic.html').resolve().as_uri())
  p.set_default_timeout(3000)
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth && document.images[0].naturalWidth>0')
  def hit(sel):
   (p.tap if width<500 else p.click)(sel)
  def pin(v): hit('[data-pin="'+v+'"]')
  def status():return p.inner_text('#report h2')
  assert status()=='Open LED path'
  pin('D8')
  pin('E9')
  assert 'Occupied' in p.inner_text('#hint')
  pin('A9')
  assert status()=='LED connected'
  hit('#undo')
  assert status()=='Open LED path'
  p.select_option('[data-index="3"]','D9')
  assert status()=='LED connected'
  hit('#reset')
  for i in range(4):
   p.select_option('#lab',index=i)
   hit('#fix')
   assert status()=='LED connected'
  hit('#help')
  hit('dialog button')
  assert not errors,errors
  print(width,'passed')
  p.close()
 b.close()
