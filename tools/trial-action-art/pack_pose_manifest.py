"""Technical atlas packing for inspected authored transparent poses (no generated art here).
Usage: python pack_pose_manifest.py manifest.json. Manifest includes name, base, width,
base_width, base_foot_x, poses [{file, crop (optional), foot_x, scale}], timeline and output_dir.
Explicit rear-foot x coordinates are in the original image, before cropping/resizing.
No guessed anchors, no mirroring, no new drawing. Produces a staging atlas/contact sheet only.
"""
from pathlib import Path
from PIL import Image
import json,sys

H=256;GROUND=249

def image(path, crop=None):
    im=Image.open(path).convert('RGBA')
    if crop:
        im=im.crop(tuple(crop))
        origin=crop[0]
    else:origin=0
    # Discard only effectively invisible alpha speckle at the boundary of generated cutouts. Preserve the antialiased silhouette.
    a=im.getchannel('A').point(lambda v: v if v>8 else 0);im.putalpha(a);box=a.getbbox()
    if not box or a.getextrema()[0]!=0 or a.getextrema()[1]<245:
        raise ValueError(f'Expected genuine alpha and a solid subject: {path}')
    return im.crop(box),origin+box[0]

def main(path):
    m=json.loads(Path(path).read_text(encoding='utf-8'))
    w=int(m['width']);bw=int(m['base_width']);assert w>=bw and w<=900
    output=Path(m['output_dir']);output.mkdir(exist_ok=True,parents=True)
    base_source=Image.open(m['base']).convert('RGBA');ow=base_source.width
    base_source.thumbnail((300,238),Image.Resampling.LANCZOS)
    x0=(w-bw)//2+16;y0=GROUND-base_source.height
    base=Image.new('RGBA',(w,H));base.alpha_composite(base_source,(x0,y0))
    rear=x0+float(m['base_foot_x'])*base_source.width/ow
    frames=[base]
    for p in m['poses']:
        src,left=image(p['file'],p.get('crop'))
        scale=float(p['scale']);assert 0.1<=scale<=2
        src=src.resize(tuple(round(i*scale) for i in src.size),Image.Resampling.LANCZOS)
        offset=float(p.get('rear_offset',0));x=round(rear+offset-(float(p['foot_x'])-left)*scale);y=GROUND-src.height
        if x<4 or y<4 or x+src.width>w-4:
            raise ValueError(f'Frame clipped or mis-scaled: {p["file"]}: {x,y,src.size,w,H}')
        frame=Image.new('RGBA',(w,H));frame.alpha_composite(src,(x,y));frames.append(frame)
    timeline=m.get('timeline',[0,1,1,2,2,3,3,0]);assert len(timeline)==8 and all(isinstance(j,int) and 0<=j<len(frames) for j in timeline)
    atlas=Image.new('RGBA',(w*4,H*2));contact=Image.new('RGB',(w*len(frames),H),(34,43,36))
    for i,j in enumerate(timeline):atlas.alpha_composite(frames[j],(i%4*w,i//4*H))
    for i,f in enumerate(frames):contact.paste(f,(i*w,0),f)
    name=m['name'];file=name+'-attack.webp';atlas.save(output/file,quality=92,method=6);contact.save(output/(name+'-contact.png'))
    meta={'width':w,'height':H,'baseWidth':bw,'frames':8,'columns':4,'rows':2,'source':file};(output/(name+'-meta.json')).write_text(json.dumps(meta,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({'name':name,'atlas':atlas.size,'base_foot_x':rear,'bytes':(output/file).stat().st_size,'contact':str(output/(name+'-contact.png'))}))
if __name__=='__main__':main(sys.argv[1])