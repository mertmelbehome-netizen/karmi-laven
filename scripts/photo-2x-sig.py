# scripts/photo-2x-sig.py - writes data/photo-2x-sig.json: for every @2x file in data/photo-2x.json, is it the SAME PICTURE as its small file?
#   py -3 -I -X utf8 scripts/photo-2x-sig.py          (needs Pillow; tests/photo-2x-same.test.mjs only READS the json and checks the sha1s)
# d = mean absolute grey difference (0-255) between 32x40 thumbnails of the small file and the large file, both centre-cropped to 4:5
#     (same picture at two sizes: ~1-3; a different picture: 20+).
# c = the same measure of the small file against the NEXT file's large one (a control: proves the check can tell pictures apart).
# Run again after a large file is added or replaced; the test fails on a stale sha1.
import json, hashlib, os
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
big = json.load(open(os.path.join(ROOT, 'data', 'photo-2x.json'), encoding='utf8')); big.pop('_doc', None)
keys = sorted(big)
def path(p): return os.path.join(ROOT, p.lstrip('/').replace('/', os.sep))
def thumb(p):
    im = Image.open(path(p)).convert('L'); w, h = im.size
    if w * 5 > h * 4:   # wider than 4:5: centre crop to 4:5
        nw = round(h * 4 / 5); l = (w - nw) // 2; im = im.crop((l, 0, l + nw, h))
    elif w * 5 < h * 4:
        nh = round(w * 5 / 4); t = (h - nh) // 2; im = im.crop((0, t, w, t + nh))
    t = im.resize((32, 40), Image.BOX)
    return list(t.get_flattened_data() if hasattr(t, 'get_flattened_data') else t.getdata())
def dist(a, b): return round(sum(abs(x - y) for x, y in zip(a, b)) / len(a), 2)
sha = lambda p: hashlib.sha1(open(path(p), 'rb').read()).hexdigest()
small = {k: thumb(k) for k in keys}; large = {k: thumb(big[k]['src']) for k in keys}
out = {}
for i, k in enumerate(keys):
    n = keys[(i + 1) % len(keys)]
    out[k] = {'s': sha(k), 'b': sha(big[k]['src']), 'd': dist(small[k], large[k]), 'c': dist(small[k], large[n])}
json.dump(out, open(os.path.join(ROOT, 'data', 'photo-2x-sig.json'), 'w', encoding='utf8'), indent=0, sort_keys=True)
print('files', len(out), 'max same-picture d', max(v['d'] for v in out.values()), 'min control c', min(v['c'] for v in out.values()))
