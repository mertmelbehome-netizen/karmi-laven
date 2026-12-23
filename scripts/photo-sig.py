# scripts/photo-sig.py - writes data/photo-sig.json: per main card photo, its sha1, pixel size and a small look-alike signature.
#   py -3 -I -X utf8 scripts/photo-sig.py          (needs Pillow; the node test only READS the json and checks the sha1)
# sig = 12x15 grey thumbnail (0-255, row-major string of 2-hex-digit cells). The test compares NEIGHBOURING cards: border ring
# = the background (satin folds), centre = the pose. Run again after a photo is added or replaced.
import json, hashlib, os, sys
from PIL import Image
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
cards = json.load(open(os.path.join(ROOT, 'data', 'cards.json'), encoding='utf8'))['cards']
out = {}
for c in cards:
    if not c.get('photo'): continue
    p = os.path.join(ROOT, c['photo'].lstrip('/').replace('/', os.sep))
    raw = open(p, 'rb').read()
    im = Image.open(p).convert('L')
    th = im.resize((12, 15), Image.BOX)
    out[c['barcode']] = {'sha1': hashlib.sha1(raw).hexdigest(), 'w': im.size[0], 'h': im.size[1],
                         'sig': ''.join('%02x' % v for v in th.getdata())}
json.dump(out, open(os.path.join(ROOT, 'data', 'photo-sig.json'), 'w', encoding='utf8'), indent=0, sort_keys=True)
print('photos', len(out))
