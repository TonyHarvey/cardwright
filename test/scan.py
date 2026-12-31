"""Scan the barcodes written by run.mjs with an independent reader (pip install zxing-cpp pillow)."""
import json, pathlib, sys, zxingcpp
from PIL import Image
out = pathlib.Path(__file__).parent / 'out'; bad = 0
for k, want in json.loads((out / 'codes.json').read_text()).items():
    r = zxingcpp.read_barcodes(Image.open(out / f'code-{k}.png').convert('RGB'))
    got = r[0].text if r else None
    ok = got is not None and ''.join(c for c in want if c not in '()') in (got.replace('(', '').replace(')', ''), '0' + got, got[1:])
    bad += not ok; print('ok  ' if ok else 'FAIL', k, '' if ok else (want, got))
sys.exit(bool(bad))
