# 卓用の札面: 本人の札(design/cards/*.png)の隅の数字を、金から札のマークの色(黒 / 赤)に塗り替え、少し太くする。
# 金の数字はクリーム地の上で小さく映ると読みにくいため(本人「トランプの画質悪すぎてみづらい」12/24)。絵と中央の模様は元のまま
import os,sys
import numpy as np
from PIL import Image,ImageFilter
src=sys.argv[1];out=sys.argv[2];os.makedirs(out,exist_ok=True)
INK={'s':(21,23,26),'c':(21,23,26),'h':(160,24,40),'d':(160,24,40)}
for f in sorted(os.listdir(src)):
    if not f.endswith('.png') or f.startswith('back'):continue
    im=Image.open(os.path.join(src,f)).convert('RGBA');a=np.asarray(im).astype(np.float32)
    r,g,b=a[...,0],a[...,1],a[...,2]
    gold=(r>g)&(g>b)&(r-b>45)&(g>r*.5)          # 金(赤いマークは g が低いので外れる)
    t=np.clip((246-b)/(246-80),0,1)*gold        # にじみの部分も含めた金の濃さ
    H,W=t.shape;box=np.zeros_like(t);box[:175,:150]=1;box[H-175:,W-150:]=1   # 左上と右下の数字だけ
    t=t*box
    m=Image.fromarray((t*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))   # 少し太らせる
    t=np.maximum(t,np.asarray(m).astype(np.float32)/255*.85)
    ink=np.array(INK[f[1]],np.float32)
    for k in range(3):a[...,k]=a[...,k]*(1-t)+ink[k]*t
    Image.fromarray(a.clip(0,255).astype(np.uint8)).save(os.path.join(out,f[:-4]+'.webp'),quality=93,method=6)
print('ok')
# 第2段: 隅の数字とマークを 1.35 倍に大きくする(卓の上で札が小さく映るため)。インクの部分だけを重ねるので中央の絵やマークは消さない
S=1.35;BG=np.array([255,253,248],np.float32)
def enlarge(a,court,S):
    W0=118 if court else 140;reg=a[12:232,12:W0].copy()
    ink=np.clip(np.abs(reg[...,:3]-BG).max(axis=2)/120,0,1)*(reg[...,3]/255)
    ys,xs=np.where(ink>.08)
    if not len(xs):return a
    y0,y1,x0,x1=ys.min(),ys.max()+1,xs.min(),xs.max()+1
    a[12+y0:12+y1,12+x0:12+x1,:3]=BG                       # 元の数字を消す
    crop=Image.fromarray(reg[y0:y1,x0:x1].clip(0,255).astype(np.uint8));al=Image.fromarray((ink[y0:y1,x0:x1]*255).astype(np.uint8))
    w,h=int(crop.width*S),int(crop.height*S);crop=np.asarray(crop.resize((w,h),Image.LANCZOS)).astype(np.float32);al=np.asarray(al.resize((w,h),Image.LANCZOS)).astype(np.float32)[...,None]/255
    X,Y=12+int(x0*S*.92),12+int(y0*S*.92)
    if court:w=min(w,124-X)
    seg=a[Y:Y+h,X:X+w];c=crop[:seg.shape[0],:seg.shape[1]];m=al[:seg.shape[0],:seg.shape[1]]
    seg[...,:3]=seg[...,:3]*(1-m)+c[...,:3]*m
    return a
for f in sorted(os.listdir(out)):
    if not f.endswith('.webp') or f.startswith('back'):continue
    p=os.path.join(out,f);a=np.asarray(Image.open(p).convert('RGBA')).astype(np.float32).copy();court=f[0] in 'JQK'
    s={'T':1.15,'A':1.25,'J':1.15,'Q':1.15,'K':1.15}.get(f[0],S)
    a=enlarge(a,court,s);a=np.rot90(a,2).copy();a=enlarge(a,court,s);a=np.rot90(a,2)
    Image.fromarray(a.clip(0,255).astype(np.uint8)).save(p,quality=93,method=6)
print('enlarged')
