# 深緑のカード裏(本人の制作計画01・items.png の見本に合わせた自作の絵)。504×704、角丸、金の二重枠と扇形のアール・デコ模様
import math,random
from PIL import Image,ImageDraw,ImageFilter
S=4;W,H=504*S,704*S
im=Image.new('RGBA',(W,H),(0,0,0,0));d=ImageDraw.Draw(im)
R=34*S
d.rounded_rectangle((0,0,W-1,H-1),R,fill=(14,46,34,255))
# 布の細かいむら
random.seed(9);noise=Image.new('L',(W//4,H//4))
noise.putdata([random.randint(0,255) for _ in range(noise.size[0]*noise.size[1])])
noise=noise.resize((W,H)).filter(ImageFilter.GaussianBlur(1.2*S))
dark=Image.new('RGBA',(W,H),(5,24,17,255));mask=Image.new('L',(W,H),0)
ImageDraw.Draw(mask).rounded_rectangle((0,0,W-1,H-1),R,fill=1)
im=Image.composite(dark,im,Image.eval(noise,lambda v:int(v*.28)).point(lambda v:v) if True else noise)
im.putalpha(Image.eval(mask,lambda v:255 if v else 0));d=ImageDraw.Draw(im)
gold=(214,174,104,255);pale=(240,214,160,255)
def rr(m,w,c):d.rounded_rectangle((m,m,W-1-m,H-1-m),max(4,R-m*.6),outline=c,width=w)
rr(18*S,3*S,gold);rr(30*S,int(1.2*S),pale)
# 中央の扇(下から上へ広がる光線と弧)
cx,cy=W/2,H*0.6
for k in range(15):
 a=math.radians(200+k*(140/14));x=cx+math.cos(a)*H*.27;y=cy+math.sin(a)*H*.27
 d.line((cx,cy,x,y),fill=gold,width=int(2.2*S))
for r,w in [(.08,3),(.14,2),(.2,2),(.27,3)]:
 rad=H*r;d.arc((cx-rad,cy-rad,cx+rad,cy+rad),200,340,fill=gold,width=int(w*S))
# 扇の下の台と、上下の小さな菱形
d.polygon([(cx-W*.16,cy),(cx+W*.16,cy),(cx+W*.1,cy+H*.045),(cx-W*.1,cy+H*.045)],outline=gold,width=int(2*S))
for y in (H*.12,H*.86):
 s=14*S;d.polygon([(cx,y-s),(cx+s*.7,y),(cx,y+s),(cx-s*.7,y)],fill=gold)
# 四隅の扇
for (x,y,a0) in [(30*S,30*S,0),(W-30*S,30*S,90),(W-30*S,H-30*S,180),(30*S,H-30*S,270)]:
 for rad in (40*S,58*S):d.arc((x-rad,y-rad,x+rad,y+rad),a0,a0+90,fill=gold,width=int(1.6*S))
im=im.resize((504,704),Image.LANCZOS)
im.save('work/art/cards/back-green.webp',quality=90,method=6)
im.resize((252,352)).save('/tmp/st/back_green.png')
