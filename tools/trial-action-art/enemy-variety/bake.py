"""Pack eight independently painted game poses per enemy into the existing motion atlas.
Only crop, chroma matte, align, and encode authored artwork; do not distort bodies.
"""
from pathlib import Path
from PIL import Image,ImageOps
import sys,json
import numpy as np
from scipy.ndimage import label,find_objects
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent))
from chroma_matte import isolate
ROOT=HERE.parents[2]
DEST=ROOT/'public/assets/trial-v1'
W,H=340,256
NAMES=('toad','bell','mantis','judge','mirror','hourglass')
def pack(name):
    sheet=Image.open(HERE/(name+'.png')).convert('RGB')
    rgb=np.asarray(sheet,dtype=np.int16)
    mask=rgb[:,:,1]-np.maximum(rgb[:,:,0],rgb[:,:,2])<135
    labels,n=label(mask,structure=np.ones((3,3)))
    area=np.bincount(labels.ravel());area[0]=0
    comps=[]
    for i in np.argsort(area)[-8:]:
        ys,xs=np.where(labels==i)
        comps.append((int(xs.min()),int(ys.min()),int(xs.max())+1,int(ys.max())+1))
    comps.sort(key=lambda b:(b[1]+b[3])/2)
    comps=sorted(comps[:4],key=lambda b:b[0])+sorted(comps[4:],key=lambda b:b[0])
    print(name,'pose bounds',comps)
    cells=[]
    for i,(x0,y0,x1,y1) in enumerate(comps):
        x0=max(0,x0-4); y0=max(0,y0-4);x1=min(sheet.width,x1+4);y1=min(sheet.height,y1+4)
        raw=HERE/f'{name}-cell-{i}.png'
        ImageOps.expand(sheet.crop((x0,y0,x1,y1)),border=8,fill=(0,255,0)).save(raw)
        cut,_=isolate(raw)
        cells.append(cut)
    scale=min((W-24)/max(c.width for c in cells),(H-22)/max(c.height for c in cells))
    frames=[]
    for i,cut in enumerate(cells):
        a=np.array(cut.getchannel('A')); ys,xs=np.where(a>=90)
        bottom=int(ys.max())
        footx=float(np.median(xs[ys>=bottom-20])) if name not in ('mantis','hourglass') else cut.width/2
        cut=cut.resize((round(cut.width*scale),round(cut.height*scale)),Image.Resampling.LANCZOS)
        x=max(4,min(W-cut.width-4,round(W*.52-footx*scale)))
        y=round(H-7-bottom*scale)
        if name=='mantis' and i in (0,1,2,5): y-=5
        if name=='toad' and i==4: y-=6
        y=max(4,min(H-cut.height-4,y))
        frame=Image.new('RGBA',(W,H))
        frame.alpha_composite(cut,(x,y))
        b=frame.getbbox()
        assert b and 0<b[0]<b[2]<W and 0<b[1]<b[3]<H,(name,i,b)
        frames.append(frame)
    rows=[[0,1,1,2,2,1,0,0],
          [0,3,3,4,4,5,5,0],
          [0,1,3,4,5,2,0,0],
          [0,3,6,6,6,6,3,0],
          [0,7,7,7,2,0,0,0],
          [0,7,7,3,6,6,6,6]]
    packed=Image.new('RGBA',(W*8,H*6))
    for row,inds in enumerate(rows):
        for col,i in enumerate(inds):
            f=frames[i]
            if row==5 and col>=3:
                f=f.copy(); f.putalpha(f.getchannel('A').point(lambda a:round(a*(7-col)/4)))
            packed.alpha_composite(f,(col*W,row*H))
    key='x-'+name; frames[0].save(DEST/(key+'.webp'),'WEBP',quality=92,method=6)
    packed.save(DEST/'motion'/(key+'.webp'),'WEBP',quality=86,method=6)
    return key,{'width':W,'height':H,'frames':8,'rows':6,'source':key+'.webp'}
meta_path=ROOT/'src/ui/trial/trialMotionAtlas.json'
meta=json.loads(meta_path.read_text(encoding='utf-8'))
for name in sys.argv[1:] or NAMES:
    k,v=pack(name);meta[k]=v
meta_path.write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
