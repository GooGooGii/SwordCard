"""Pack inspected action keyposes; no recoloring, deformation, or invented intermediate poses.
Run using Python 3 + Pillow + NumPy + SciPy. Original source art from verified 1.16 APK.
Output action-specific 4x2 sprite atlas, independent of 1.17 base atlas dimensions.
"""
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
from scipy.ndimage import label,binary_dilation,find_objects
import json,sys,importlib.util
ROOT=Path(__file__).resolve().parent
OUT=ROOT/'action';OUT.mkdir(exist_ok=True)
H=256;GROUND=249
RIGS={
 'mask':{'original':'mask.webp','width':640,'baseWidth':247,'poseScale':.37,
         'sheetRearFoot':[474,1320,2054], 'baseRearFoot':280},
 'venom:cast':{'original':'venom-apothecary-v2.webp','width':512,'baseWidth':256,'poseScale':.333,
         'sheetRearFoot':[497,1394,2054], 'baseRearFoot':447,'sheet':'venom-cast-keyposes.png'},
 'hero:fall':{'original':'hero.webp','width':640,'baseWidth':263,'poseScale':.35,
         'sheetRearFoot':[151,825,1625], 'baseRearFoot':145,'anchors':[None,330,330],
         'sheet':'hero-fall-keyposes.png','timeline':[0,1,1,2,2,3,3,3]},
 'sprout':{'original':'sprout.webp','width':480,'baseWidth':305,'poseScale':.49,
          'sheetRearFoot':[584,1410,2087], 'baseRearFoot':380},
 'hero':{'original':'hero.webp','width':640,'baseWidth':263,'poseScale':.39,
         'sheetRearFoot':[97,655,1413], 'baseRearFoot':145},
 'stone-king':{'original':'stone-king-v2.webp','width':512,'baseWidth':258,'poseScale':.338,
         'sheetRearFoot':[550,1396,2034], 'baseRearFoot':482},
}
def split(sheet):
    im=Image.open(sheet).convert('RGBA')
    a=np.asarray(im).copy()
    labels,count=label(a[:,:,3]>=16,structure=np.ones((3,3)))
    bins=np.bincount(labels.ravel()); ids=sorted(np.argsort(bins[1:])[-3:]+1,
       key=lambda i:find_objects(labels)[i-1][1].start)
    assert len(ids)==3 and all(bins[i]>im.width*im.height*.05 for i in ids)
    crops=[]
    for i in ids:
        keep=binary_dilation(labels==i,iterations=2)
        arr=a.copy();arr[:,:,3]=np.where(keep,arr[:,:,3],0)
        img=Image.fromarray(arr)
        box=img.getbbox();crops.append((img.crop(box),box))
    return crops
def pack(name,cfg):
    W=cfg['width']; baseWidth=cfg['baseWidth']
    source=Image.open(ROOT.parents[1]/'public/assets/trial-v1'/cfg['original']).convert('RGBA')
    source.thumbnail((300,238),Image.Resampling.LANCZOS)
    base=Image.new('RGBA',(W,H))
    ox=(W-baseWidth)//2+16;oy=GROUND-source.height
    base.alpha_composite(source,(ox,oy))
    rear=ox+cfg['baseRearFoot']*source.width/Image.open(ROOT.parents[1]/'public/assets/trial-v1'/cfg['original']).width
    frames=[base]
    poses=split(ROOT/cfg.get('sheet',name+'-keyposes.png'))
    for j,((im,box),foot) in enumerate(zip(poses,cfg['sheetRearFoot'])):
        scale=cfg['poseScale']; im=im.resize((round(im.width*scale),round(im.height*scale)),Image.Resampling.LANCZOS)
        anchor=(cfg.get('anchors',[None,None,None])[j] or rear);x=round(anchor-(foot-box[0])*scale);y=GROUND-im.height
        assert 0<=x and x+im.width<=W and y>=0,(name,x,y,im.size,box)
        slot=Image.new('RGBA',(W,H));slot.alpha_composite(im,(x,y));frames.append(slot)
    if name=="mask":
        # AGY spotted ambiguous handedness in the painted backswing; use the
        # original mesh with rigid saber anchor for the windup instead.
        modpath=ROOT.parent/'bake_trial_motion.py'
        spec=importlib.util.spec_from_file_location('trial_rig',modpath)
        rig=importlib.util.module_from_spec(spec);spec.loader.exec_module(rig)
        local=Image.new('RGBA',(baseWidth,H))
        local.alpha_composite(source,(16,oy))
        windup=rig.bake("mask",rig.RIGS["mask"],local,baseWidth,H,16,oy,source.width,source.height,"anticipate",0)
        slot=Image.new('RGBA',(W,H));slot.alpha_composite(windup,((W-baseWidth)//2,0))
        frames[1]=slot
    atlas=Image.new('RGBA',(4*W,2*H))
    timeline=cfg.get('timeline',[0,1,1,2,2,3,3,0]); file=name.replace(':','-')+('' if ':' in name else '-attack')+'.webp'
    for i,j in enumerate(timeline):atlas.alpha_composite(frames[j],((i%4)*W,(i//4)*H))
    atlas.save(OUT/file,'WEBP',quality=92,method=6)
    contact=Image.new('RGB',(W*4,H),(34,43,36))
    for i,f in enumerate(frames):contact.paste(f,(W*i,0),f)
    contact.save(OUT/(name.replace(':','-')+'-contact.png'))
    print(name,atlas.size,'bytes', (OUT/file).stat().st_size,'rear foot',rear,'contact',GROUND)
    return {'width':W,'height':H,'baseWidth':baseWidth,'frames':8,'columns':4,'rows':2,'source':file}
meta=json.loads((OUT/'attackAtlas.json').read_text()) if len(sys.argv)>1 and (OUT/'attackAtlas.json').exists() else {}
for name,cfg in RIGS.items():
    if len(sys.argv)==1 or name in sys.argv[1:]:meta[name]=pack(name,cfg)
(OUT/'attackAtlas.json').write_text(json.dumps(meta,indent=2)+'\n')
