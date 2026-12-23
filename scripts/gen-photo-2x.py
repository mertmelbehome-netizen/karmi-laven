"""Large product-page photos (Komuta 23 Dec 2026). Reads Content Studio's hires/hires_index.json ("ok": live path, live size,
hires size, source) and writes <name>@2x.jpg next to each live file (max 1600 px wide, never enlarged, progressive JPEG, quality
searched down from 90 until the file is <= TARGET bytes), then data/photo-2x.json: live path -> {src, w, h, w1} where w1 is the
width the SMALL file really contributes to a 4:5 box (gradient files are 900x794 landscape, cropped to 4:5 = 635 px).
Run: python -I -X utf8 scripts/gen-photo-2x.py <hires dir>"""
import json, sys, os
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
H = sys.argv[1]; TARGET = 350_000; MAXW = 1600
idx = json.load(open(os.path.join(H, 'hires_index.json'), encoding='utf-8'))
out = {}
for live, small, big, _src in idx['ok']:
    f = os.path.join(H, os.path.basename(live))
    im = Image.open(f).convert('RGB')
    if im.width > MAXW: im = im.resize((MAXW, round(im.height * MAXW / im.width)), Image.LANCZOS)
    dst = live.replace('.jpg', '@2x.jpg')
    p = os.path.join(ROOT, dst.lstrip('/'))
    for q in range(90, 69, -2):
        im.save(p, 'JPEG', quality=q, optimize=True, progressive=True, subsampling=2)
        if os.path.getsize(p) <= TARGET: break
    w1 = round(small[1] * 0.8) if small[0] / small[1] > 1 else small[0]
    out[live] = {'src': dst, 'w': im.width, 'h': im.height, 'w1': w1, 'q': q, 'kb': round(os.path.getsize(p) / 1000)}
doc = {'_doc': 'Large (2x) versions of live photos: live path -> file, size, width the small file gives a 4:5 box. Written by scripts/gen-photo-2x.py; read by api/_catalog.js (product page srcset) and scripts/photo-quality.mjs (rule W).'}
doc.update(dict(sorted(out.items())))
open(os.path.join(ROOT, 'data', 'photo-2x.json'), 'w', encoding='utf-8', newline='\n').write(json.dumps(doc, indent=1) + '\n')
kb = [v['kb'] for v in out.values()]
print(len(out), 'files; kb max', max(kb), 'avg', sum(kb) // len(kb), 'q<80:', sum(1 for v in out.values() if v['q'] < 80), 'over target:', sum(1 for k in kb if k > 350))
