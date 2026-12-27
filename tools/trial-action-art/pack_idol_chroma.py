from pathlib import Path
from PIL import Image
import json,importlib.util
from chroma_matte import isolate
ROOT=Path(__file__).resolve().parent;OUT=ROOT/'action'
W,H,BASE,GROUND=512,256,253,249
ART=ROOT.parents[1]/'public/assets/trial-v1'
source=Image.open(ART/'idol.webp').convert('RGBA')
origw=source.width;source.thumbnail((300,238),Image.Resampling.LANCZOS)
ox=(W-BASE)//2+16;oy=GROUND-source.height
rear=ox+375*source.width/origw
base=Image.new('RGBA',(W,H));base.alpha_composite(source,(ox,oy))
spec=importlib.util.spec_from_file_location('trial_rig',ROOT.parent/'bake_trial_motion.py')
rig=importlib.util.module_from_spec(spec);spec.loader.exec_module(rig)
local=Image.new('RGBA',(BASE,H));local.alpha_composite(source,(16,oy))
def original_frame(state,idx):
    img=rig.bake('idol',rig.RIGS['idol'],local,BASE,H,16,oy,source.width,source.height,state,idx)
    f=Image.new('RGBA',(W,H));f.alpha_composite(img,((W-BASE)//2,0));return f
wind=original_frame("anticipate",0);recovery=original_frame("attack",5)
im,box=isolate(ROOT/'idol-punch-agy.jpg')
scale=.286;im=im.resize((round(im.width*scale),round(im.height*scale)),Image.Resampling.LANCZOS)
x=round(rear-(930-box[0])*scale);y=GROUND-im.height
assert 0<=x and x+im.width<=W and y>=0,(box,x,y,im.size)
punch=Image.new('RGBA',(W,H));punch.alpha_composite(im,(x,y))
frames=[base,wind,punch,recovery]
atlas=Image.new('RGBA',(W*4,H*2))
for i,j in enumerate([0,1,1,2,2,2,3,0]):atlas.alpha_composite(frames[j],((i%4)*W,(i//4)*H))
atlas.save(OUT/'idol-attack.webp',quality=92,method=6)
contact=Image.new('RGB',(W*4,H),(34,43,36))
for i,f in enumerate(frames):contact.paste(f,(W*i,0),f)
contact.save(OUT/'idol-contact.png')
meta=json.loads((OUT/'attackAtlas.json').read_text(encoding='utf-8'))
meta['idol']={'width':W,'height':H,'baseWidth':BASE,'frames':8,'columns':4,'rows':2,'source':'idol-attack.webp'}
(OUT/'attackAtlas.json').write_text(json.dumps(meta,indent=2)+'\n',encoding='utf-8')
print("idol punch from AGY",atlas.size,(OUT/'idol-attack.webp').stat().st_size,box)
