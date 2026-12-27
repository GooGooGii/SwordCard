"""Assemble AGY-produced separate chroma sprite poses into a 4x2 action atlas.
Chroma matte is technical asset preparation; preserve existing generated artwork.
"""
from pathlib import Path
from PIL import Image
import numpy as np
from scipy.ndimage import label, binary_dilation, find_objects
import json,importlib.util
ROOT=Path(__file__).resolve().parent;OUT=ROOT/'action'
W,H,BASE,GROUND=640,256,227,249
ART=ROOT.parents[1]/'public/assets/trial-v1'
def matte(path):
    rgb=np.asarray(Image.open(path).convert('RGB'),dtype=np.float32)
    h,w=rgb.shape[:2]
    # Uniform chroma key was an explicit constraint in AGY's generation brief.
    border=np.concatenate((rgb[0],rgb[-1],rgb[:,0],rgb[:,-1]),axis=0)
    key=np.median(border,axis=0)
    assert key[1]-max(key[0],key[2])>200,(path,key)
    green=rgb[:,:,1]-np.maximum(rgb[:,:,0],rgb[:,:,2])
    alpha=np.clip(1-(green-10)/225,0,1)
    # Restrict to the true contiguous subject plus a narrow antialias fringe;
    # disconnected JPEG flecks must not become green pixels in a battle.
    labs,n=label(alpha>.28,structure=np.ones((3,3)))
    bins=np.bincount(labs.ravel());bins[0]=0
    component=labs==int(np.argmax(bins));keep=binary_dilation(component,iterations=2)
    alpha*=keep
    # Recover foreground from the observed flat chroma mixture. Despill
    # antialiased edge pixels while retaining red/brown armor colors.
    safe=np.maximum(alpha,1/255)[:,:,None]
    fg=np.clip((rgb-(1-alpha[:,:,None])*key)/safe,0,255)
    fg[:,:,1]=np.minimum(fg[:,:,1],np.maximum(fg[:,:,0],fg[:,:,2])+12)
    data=np.concatenate((fg,np.round(alpha[:,:,None]*255)),axis=2).astype(np.uint8)
    im=Image.fromarray(data);box=im.getbbox()
    assert box and min(box[0],box[1],w-box[2],h-box[3])>6,(path,box)
    return im.crop(box),box
source=Image.open(ART/'crimson-marshal-v1.webp').convert('RGBA')
orig_width=source.width;source.thumbnail((300,238),Image.Resampling.LANCZOS)
base=Image.new('RGBA',(W,H));ox=(W-BASE)//2+16;oy=GROUND-source.height;base.alpha_composite(source,(ox,oy))
rear=ox+327*source.width/orig_width
# Reuse original profile and sheathed grip for preparation; don't redraw a
# third inconsistent pose when the original local mesh can hold it faithfully.
spec=importlib.util.spec_from_file_location('trial_rig',ROOT.parent/'bake_trial_motion.py')
rig=importlib.util.module_from_spec(spec);spec.loader.exec_module(rig)
local=Image.new('RGBA',(BASE,H));local.alpha_composite(source,(16,oy))
wind=rig.bake('marshal',rig.RIGS['marshal'],local,BASE,H,16,oy,source.width,source.height,'anticipate',0)
prep=Image.new('RGBA',(W,H));prep.alpha_composite(wind,((W-BASE)//2,0))
frames=[base,prep]
for filename,scale,anchor in [('marshal-strike-a-agy.jpg',.40,680),('marshal-strike-b-agy.jpg',.36,835)]:
    im,box=matte(ROOT/filename);im=im.resize((round(im.width*scale),round(im.height*scale)),Image.Resampling.LANCZOS)
    x=round(rear-(anchor-box[0])*scale);y=GROUND-im.height
    assert x>=0 and x+im.width<=W and y>=0,(filename,box,x,y,im.size)
    frame=Image.new('RGBA',(W,H));frame.alpha_composite(im,(x,y));frames.append(frame)
atlas=Image.new('RGBA',(W*4,H*2))
for i,j in enumerate([0,1,1,2,2,3,3,0]):atlas.alpha_composite(frames[j],((i%4)*W,(i//4)*H))
OUT.mkdir(exist_ok=True);atlas.save(OUT/'marshal-attack.webp',quality=92,method=6)
contact=Image.new('RGB',(W*4,H),(34,43,36))
for i,f in enumerate(frames):contact.paste(f,(W*i,0),f)
contact.save(OUT/'marshal-contact.png')
print("marshal", atlas.size,(OUT/'marshal-attack.webp').stat().st_size)
meta=json.loads((OUT/'attackAtlas.json').read_text(encoding='utf-8'))
meta['marshal']={'width':W,'height':H,'baseWidth':BASE,'frames':8,'columns':4,'rows':2,'source':'marshal-attack.webp'}
(OUT/'attackAtlas.json').write_text(json.dumps(meta,indent=2)+'\n',encoding='utf-8')
