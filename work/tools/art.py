# noir9/design の画像を、スマホで読み込む軽い形(webp)にして work/art に入れ直す。
# 使い方: python3 tools/art.py /mnt/project-files/noir9/design work/art
import sys,os
from PIL import Image
src,out=sys.argv[1],sys.argv[2];os.makedirs(out,exist_ok=True)
for f in os.listdir(out):
    if f.endswith('.webp'):os.remove(os.path.join(out,f))
for v in [10,50,100,500,1000,5000,25000]:
    Image.open(f'{src}/chips/chip-{v}-top.png').convert('RGB').resize((256,256),Image.LANCZOS).save(f'{out}/chip-{v}-top.webp',quality=90)
    Image.open(f'{src}/chips/chip-{v}-rim.png').convert('RGB').resize((512,16),Image.LANCZOS).save(f'{out}/chip-{v}-rim.webp',quality=92)
    b=f'{src}/chips/chip-{v}-bump.png'
    if os.path.exists(b):Image.open(b).convert('L').resize((256,256),Image.LANCZOS).save(f'{out}/chip-{v}-bump.webp',quality=90)
for n in ['dealer']:
    for k in ['top','rim']:
        p=f'{src}/buttons/{n}-{k}.png'
        if os.path.exists(p):Image.open(p).convert('RGB').resize((256,256) if k=='top' else (512,16),Image.LANCZOS).save(f'{out}/button-{n}-{k}.webp',quality=90)
# カードは13列×5行のまとめ画像。1枠168×235に縮める(切り出し位置が整数になるように)
Image.open(f'{src}/cards-atlas.png').convert('RGBA').resize((13*168,5*235),Image.LANCZOS).save(f'{out}/cards.webp',quality=90)
print(sorted(os.listdir(out)))
