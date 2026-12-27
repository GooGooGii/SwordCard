from PIL import Image
import numpy as np,json
from pathlib import Path
src=Path('tools/trial-action-art/mechanist');dest=Path('public/assets/trial-v1'); W,H=300,256; scale=.465; baseline=247; root=150

def load_cells(name):
 im=Image.open(src/name).convert('RGBA');w,h=im.size;out=[]
 for i in range(6):
  c=im.crop((round((i%3)*w/3),round((i//3)*h/2),round((i%3+1)*w/3),round((i//3+1)*h/2)))
  a=np.array(c.getchannel('A')); ys,xs=np.where(a>=90);x0=max(0,int(xs.min())-3);x1=min(c.width,int(xs.max())+4);y0=max(0,int(ys.min())-3);y1=min(c.height,int(ys.max())+4)
  yf=int(ys.max());bx=xs[ys>=yf-22];anchor=float(np.median(bx)) if len(bx) else (x0+x1)/2
  c=c.crop((x0,y0,x1,y1));c=c.resize((round(c.width*scale),round(c.height*scale)),Image.Resampling.LANCZOS);frame=Image.new('RGBA',(W,H));x=round(root-(anchor-x0)*scale);y=round(baseline-(yf-y0)*scale);frame.alpha_composite(c,(x,y));out.append(frame)
  print(name,i,'root',round(anchor),yf,'position',x,y,'size',c.size)
 return out
pose=load_cells('poses.png'); idle=load_cells('idle.png');neutral=idle[0]; rows=[[idle[i] for i in [0,1,2,3,4,5,4,0]], [pose[i] for i in [0,1,1,2,2,2,1,0]], [pose[i] for i in [0,1,2,2,2,1,1,0]], [pose[i] for i in [0,3,3,3,3,3,0,0]], [pose[i] for i in [0,4,4,4,0,0,0,0]], [pose[i] for i in [0,4,3,5,5,5,5,5]]]
canvas=Image.new('RGBA',(W*8,H*6));forbidden=[]
for i,row in enumerate(rows):
 for j,frame in enumerate(row):canvas.alpha_composite(frame,(j*W,i*H))
neutral.save(dest/'mechanist-hero.webp','WEBP',quality=91,method=6);canvas.save(dest/'motion/mechanist-hero.webp','WEBP',quality=86,method=6)
p=Path('src/ui/trial/trialMotionAtlas.json');data=json.loads(p.read_text(encoding='utf8'));data['mechanist-hero']={'width':W,'height':H,'frames':8,'rows':6,'source':'mechanist-hero.webp'};p.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
print('motion',canvas.size,(dest/'motion/mechanist-hero.webp').stat().st_size)
