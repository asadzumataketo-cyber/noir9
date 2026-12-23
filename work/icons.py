# 仮のアプリアイコン(黒地に金のスペードと NOIR)。本番のアイコンができたら work/icons/ の PNG を差し替える。
# 使い方: python3 -I work/icons.py work/icons
import sys, os
from PIL import Image, ImageDraw, ImageFont
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
S = 1024
im = Image.new('RGB', (S, S), (11, 9, 12))
d = ImageDraw.Draw(im)
for r in range(520, 0, -8):  # 中央をわずかに明るく
    c = int(11 + 16 * (1 - r / 520)); d.ellipse([S/2-r, S*0.45-r, S/2+r, S*0.45+r], fill=(c, c-3, c+1))
gold = (214, 178, 106)
cx, cy, w = S/2, 430, 250
d.polygon([(cx, cy-w*1.15), (cx-w*1.02, cy+w*0.15), (cx+w*1.02, cy+w*0.15)], fill=gold)
d.ellipse([cx-w*1.05, cy-w*0.2, cx-w*0.02, cy+w*0.78], fill=gold)
d.ellipse([cx+w*0.02, cy-w*0.2, cx+w*1.05, cy+w*0.78], fill=gold)
d.rectangle([cx-w*0.5, cy-w*0.1, cx+w*0.5, cy+w*0.55], fill=gold)
d.polygon([(cx, cy+w*0.25), (cx-w*0.42, cy+w*1.05), (cx+w*0.42, cy+w*1.05)], fill=gold)
f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf', 150)
t = 'NOIR'; bw = d.textlength(t, font=f)
d.text((cx-bw/2, 760), t, font=f, fill=gold)
im.save(os.path.join(out, 'icon-1024.png'))
for n in (512, 192, 180):
    im.resize((n, n), Image.LANCZOS).save(os.path.join(out, f'icon-{n}.png'))
print('ok')
