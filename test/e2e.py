import json, time
from playwright.sync_api import sync_playwright
cfg = {"apiKey": "test", "apiBase": "http://127.0.0.1:8766", "ankiUrl": "http://127.0.0.1:8765"}
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 412, 'height': 860}, device_scale_factor=2)
    pg = ctx.new_page(); logs = []
    pg.on('console', lambda m: logs.append(m.text)); pg.on('pageerror', lambda e: logs.append('PAGEERR ' + str(e)))
    pg.add_init_script(f"localStorage.setItem('migaki.settings', JSON.stringify({json.dumps(cfg)}))")
    pg.goto('http://127.0.0.1:8000/'); pg.wait_for_selector('#clean', timeout=8000)
    pg.screenshot(path='test/out/1_inbox.png')
    pg.click('#clean'); pg.wait_for_function("document.querySelectorAll('.row-card.done,.row-card.error,.row-card.skipped').length>=6", timeout=30000)
    time.sleep(0.5); pg.screenshot(path='test/out/2_done.png', full_page=True)
    pg.click('.row-head >> nth=0'); time.sleep(0.3); pg.screenshot(path='test/out/3_open.png', full_page=True)
    print('rows:', pg.eval_on_selector_all('.row-card', 'els=>els.map(e=>e.className+" | "+e.innerText.replace(/\\n/g," / "))'))
    print('console:', logs)
    b.close()
st = json.load(open('test/out/state.json'))
print('models:', list(st['models'])); print('decks:', st['decks'])
for n in st['notes']:
    print(n['noteId'], n['modelName'][:12], n['deck'], n['tags'], 'susp' if n.get('suspended') else '', (n['fields'].get('Word') or n['fields'].get('ReadingKana'))['value'][:12])
new = [n for n in st['notes'] if n['modelName'] == 'Migaki N3 Vocab'][0]
print(json.dumps({k: v['value'] for k, v in new['fields'].items()}, ensure_ascii=False, indent=1))
