"""Pack original painted sprite cells into transparent, foot-aligned atlases."""
from pathlib import Path
import sys,json
from PIL import Image,ImageOps
import numpy as np
here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent))
from chroma_matte import isolate
root=here.parents[2]
dest=root/'public/assets/trial-v1'
W,H=380,280; scale=.50; baseline=267; anchor=160
def split(name,columns,rows):
    sheet=Image.open(here/(name+'.png')).convert('RGB'); w,h=sheet.size; frames=[]
    for i in range(columns*rows):
        cell=sheet.crop((i%columns*w//columns,i//columns*h//rows,(i%columns+1)*w//columns,(i//columns+1)*h//rows))
        raw=here/(f'{name}-{i}.png');ImageOps.expand(cell,border=8,fill=(0,255,0)).save(raw);cut,box=isolate(raw)
        a=np.array(cut.getchannel('A')); ys,xs=np.where(a>=90); foot=int(ys.max());footx=float(np.median(xs[ys>=foot-20]));
        cut=cut.resize((round(cut.width*scale),round(cut.height*scale)),Image.Resampling.LANCZOS)
        x=max(3,min(W-cut.width-3,round(anchor-footx*scale)));y=round(baseline-foot*scale)
        frame=Image.new('RGBA',(W,H));frame.alpha_composite(cut,(x,y));frames.append(frame)
        assert frame.getbbox()[0]>0 and frame.getbbox()[2]<W and frame.getbbox()[3]<H,(name,i,frame.getbbox())
    return frames
poses=split('actor',2,2); motion=split('motion',3,2); stance_idle=split('stanceIdle',3,2)
atlas_path=root/'src/ui/trial/trialMotionAtlas.json'; atlas=json.loads(atlas_path.read_text(encoding='utf-8'))
for i,key in enumerate(('martial-hero','martial-calm','martial-wrath','martial-insight')):
    base=motion[0] if i==0 else stance_idle[2*(i-1)]
    pair=stance_idle[2*(i-1):2*i] if i else []
    idle=[motion[j] for j in [0,1,2,1,0,2,1,0]] if i==0 else [pair[j] for j in [0,0,1,1,1,1,0,0]]
    rows=[idle,[base,motion[3],poses[2],poses[2],poses[2],motion[3],base,base],[base,poses[1],poses[3],poses[3],poses[3],poses[1],base,base],[base,motion[3],motion[3],motion[3],motion[3],motion[3],base,base],[base,motion[4],motion[4],motion[4],base,base,base,base],[base,motion[4],motion[3],motion[5],motion[5],motion[5],motion[5],motion[5]]]
    packed=Image.new('RGBA',(W*8,H*6))
    for row,frames in enumerate(rows):
        for col,frame in enumerate(frames):packed.alpha_composite(frame,(col*W,row*H))
    base.save(dest/(key+'.webp'),quality=91,method=6)
    packed.save(dest/'motion'/(key+'.webp'),quality=85,method=6)
    atlas[key]={'width':W,'height':H,'frames':8,'rows':6,'source':key+'.webp'}
atlas_path.write_text(json.dumps(atlas,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
