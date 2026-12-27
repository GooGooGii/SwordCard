from pathlib import Path
from PIL import Image
here=Path(__file__).resolve().parent;out=here.parents[2]/'public/assets/trial-v1/pool-v7'
groups=[['calm','wrath','exit','double','watch','guard'],['thrust','step','flurry','bell','listen','ring'],['storm','incense','protect','mantra','dodge','bridge'],['sweep','crossing','morning','circle','doors','relic']]
for n,keys in enumerate(groups):
    image=Image.open(here/f'cards{n+1}.png').convert('RGB');w,h=image.size
    for i,key in enumerate(keys):
        cell=image.crop((i%3*w//3+3,i//3*h//2+3,(i%3+1)*w//3-3,(i//3+1)*h//2-3));cw,ch=cell.size
        if key=='relic':continue # isolated relic source generated separately
        crop_h=round(cw*2/3);y=(ch-crop_h)//2;cell.crop((0,y,cw,y+crop_h)).resize((480,320),Image.Resampling.LANCZOS).save(out/f'a_{key}.webp',quality=89,method=6)
image=Image.open(here/'basics.png').convert('RGB');w,h=image.size
for i,key in enumerate(('basic_strike','basic_guard')):
    cell=image.crop((i*w//2+4,4,(i+1)*w//2-4,h-4));cw,ch=cell.size;crop_h=round(cw*2/3);y=round(ch*.09)
    cell.crop((0,y,cw,y+crop_h)).resize((480,320),Image.Resampling.LANCZOS).save(out/f'a_{key}.webp',quality=89,method=6)
