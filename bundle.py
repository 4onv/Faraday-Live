from pathlib import Path
import base64
page=Path('index.html').read_text()
page=page.replace('Faraday-Live.png','data:image/png;base64,'+base64.b64encode(Path('Faraday-Live.png').read_bytes()).decode())
page=page.replace('<link rel="stylesheet" href="style.css">','<style>'+Path('style.css').read_text()+'</style>')
for script in ('circuit.js','app.js'):
    page=page.replace(f'<script src="{script}"></script>','<script>'+Path(script).read_text()+'</script>')
Path('Faraday-Live.html').write_text(page)
