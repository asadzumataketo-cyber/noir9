# noir9/design の画像を、スマホで読み込む軽い形(webp)にして work/art に入れ直す。
# 使い方: python3 tools/art.py /mnt/project-files/noir9/design work/art
import sys,os
from PIL import Image
src,out=sys.argv[1],sys.argv[2];os.makedirs(out,exist_ok=True)
KEEP=('home-club.webp',)   # design 以外から作った画像(ホームの背景)は消さない
for f in os.listdir(out):
    if f.endswith('.webp') and f not in KEEP:os.remove(os.path.join(out,f))
if os.path.isdir(f'{out}/cards'):
    for f in os.listdir(f'{out}/cards'):os.remove(os.path.join(out,'cards',f))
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
# 高画質: 1枚ずつの札(504×704)と裏面を art/cards/ に。チップ上面は1024、側面は1024×32
os.makedirs(f'{out}/cards',exist_ok=True)
for f in os.listdir(f'{src}/cards'):
    if f.endswith('.png'):Image.open(f'{src}/cards/{f}').convert('RGBA').save(f'{out}/cards/{f[:-4]}.webp',quality=92,method=6)
# 卓用: 隅の数字を札のマークの色にして読みやすくする(back は元のまま)、深緑の裏面を作り直す
import subprocess
subprocess.run([sys.executable,os.path.join(os.path.dirname(__file__),'table_faces.py'),f'{src}/cards',f'{out}/cards'],check=True)
subprocess.run([sys.executable,os.path.join(os.path.dirname(__file__),'back_green.py')],check=True,cwd=os.path.join(os.path.dirname(__file__),'..','..'))
for v in [10,50,100,500,1000,5000,25000]:
    Image.open(f'{src}/chips/chip-{v}-top.png').convert('RGB').save(f'{out}/chip-{v}-top-hd.webp',quality=90,method=6)
    Image.open(f'{src}/chips/chip-{v}-rim.png').convert('RGB').resize((1024,32),Image.LANCZOS).save(f'{out}/chip-{v}-rim-hd.webp',quality=92)
print(sorted(os.listdir(out)))
