"""用「あ」的筆畫畫出主畫面圖示：python tools/icons.py"""
import json, math, os, re
from PIL import Image, ImageDraw
root = os.path.join(os.path.dirname(__file__), '..')
N = 2048; im = Image.new('RGB', (N, N), '#234b5c'); d = ImageDraw.Draw(im); k = N / 109 * 0.74; off = N * 0.13
for path in json.load(open(os.path.join(root, 'src/data/strokes.json'), encoding='utf8'))['glyphs']['あ']:
    t = re.findall(r'[Mc]|-?\d*\.?\d+', path); x, y = float(t[1]), float(t[2]); v = [float(a) for a in t[3:] if a not in 'Mc']
    for i in range(0, len(v), 6):
        c = v[i:i + 6]
        for s in range(401):
            u = s / 400; f = lambda a, b, e: 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u * u * b + u ** 3 * e
            px, py = (x + f(c[0], c[2], c[4])) * k + off, (y + f(c[1], c[3], c[5])) * k + off; r = 4 * k
            d.ellipse((px - r, py - r, px + r, py + r), fill='#fbfaf5')
        x += c[4]; y += c[5]
for s in (180, 192, 512): im.resize((s, s), Image.LANCZOS).save(os.path.join(root, 'public', f'icon-{s}.png'))
