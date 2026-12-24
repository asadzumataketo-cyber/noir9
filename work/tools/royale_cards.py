# 本人の NOIR9-Royale-2C-HD(52枚+裏、3024×4224 PNG)を卓用に縮める。絵柄は変えない。
#   使い方: python3 -I tools/royale_cards.py <素材のフォルダ> <art のフォルダ>
#   1枚ずつ: art/cards/As.webp など 504×704(今の札と同じ大きさ。手札がスマホで約200ピクセル幅なので2倍以上の細かさ)
#   まとめ画像: art/cards.webp 13列×5行(行は♠♥♦♣と裏、列は A23456789TJQK)、1枚 168×235(読み込み前と画質「低」で使う)
#   縮め方: Lanczos(透明な角は Pillow が乗算済みアルファで縮めるので縁が黒ずまない)。卓では mipmap と異方性 8 で読む(cards.js)
import os, sys
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
RANKS, SUITS = 'A23456789TJQK', 'shdc'
os.makedirs(f'{out}/cards', exist_ok=True)
for f in os.listdir(f'{out}/cards'): os.remove(os.path.join(out, 'cards', f))
atlas = Image.new('RGBA', (13 * 168, 5 * 235), (0, 0, 0, 0))
def load(name): return Image.open(f'{src}/{name}.png').convert('RGBA')
for row, s in enumerate(SUITS):
    for col, r in enumerate(RANKS):
        im = load(r + s)
        im.resize((504, 704), Image.LANCZOS).save(f'{out}/cards/{r}{s}.webp', quality=92, method=6)
        atlas.alpha_composite(im.resize((168, 235), Image.LANCZOS), (col * 168, row * 235))
back = load('back')
back.resize((504, 704), Image.LANCZOS).save(f'{out}/cards/back.webp', quality=92, method=6)
atlas.alpha_composite(back.resize((168, 235), Image.LANCZOS), (0, 4 * 235))
atlas.save(f'{out}/cards.webp', quality=90, method=6)
