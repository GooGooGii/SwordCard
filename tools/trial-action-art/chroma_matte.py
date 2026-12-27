"""Production chroma matte for isolated AGY game sprites.
The artist explicitly requested uniform chroma backgrounds; no creative
image deformation or recoloring is performed on the opaque foreground.
"""
from pathlib import Path
from PIL import Image
import numpy as np
from scipy.ndimage import label,binary_dilation,binary_erosion

def isolate(path:Path):
    image=Image.open(path).convert("RGBA")
    a=np.asarray(image)
    rgb=a[:,:,:3].astype(np.float32)
    h,w=rgb.shape[:2]
    if a[:,:,3].min()<16 and a[:,:,3].max()>240:
        box=image.getbbox()
        assert box and min(box[0],box[1],w-box[2],h-box[3])>4,(path,box)
        return image.crop(box),box
    border=np.concatenate((rgb[0],rgb[-1],rgb[:,0],rgb[:,-1]),axis=0)
    key=np.median(border,axis=0)
    if key[1]-max(key[0],key[2])>200:
        dominance=rgb[:,:,1]-np.maximum(rgb[:,:,0],rgb[:,:,2])
        k=key[1]-max(key[0],key[2])
    elif min(key[0],key[2])-key[1]>200:
        dominance=np.minimum(rgb[:,:,0],rgb[:,:,2])-rgb[:,:,1]
        k=min(key[0],key[2])-key[1]
    else:raise ValueError(f"{path.name}: no clean green or magenta chroma ({key})")
    if np.percentile(np.max(abs(border-key),axis=1),95)>15:
        raise ValueError(f"{path.name}: chroma background is textured or nonuniform")
    alpha=np.clip(1-(dominance-10)/(k-20),0,1)
    labs,n=label(alpha>.32,structure=np.ones((3,3)))
    bins=np.bincount(labs.ravel());bins[0]=0
    component=labs==int(np.argmax(bins));keep=binary_dilation(component,iterations=2)
    opaque=binary_erosion(component,iterations=3)
    alpha*=keep
    alpha[opaque]=1
    # Recover foreground RGB for only the antialiased edge using the
    # measured key. Opaque original paint remains byte-identical RGB.
    safe=np.maximum(alpha,1/255)[:,:,None]
    fg=np.clip((rgb-(1-alpha[:,:,None])*key)/safe,0,255)
    fg[opaque]=rgb[opaque]
    im=Image.fromarray(np.concatenate((fg,np.round(alpha[:,:,None]*255)),axis=2).astype(np.uint8))
    box=im.getbbox()
    assert box and min(box[0],box[1],w-box[2],h-box[3])>4,(path,box)
    return im.crop(box),box
if __name__=="__main__":
    import sys
    for item in sys.argv[1:]:
        p=Path(item);im,box=isolate(p);im.save(p.with_name(p.stem+"-alpha.png"));print(p.name,box,im.size)
