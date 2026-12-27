from pathlib import Path
import sys
from PIL import Image,ImageOps
here=Path(__file__).resolve().parent;sys.path.insert(0,str(here.parent))
from chroma_matte import isolate
out=here.parents[2]/'public/assets/trial-v1/relics'
for sheet,cols,rows,keys in [('relics1',4,2,['satchel','flint','weavebelt','cloudmedal','whetstone','merchantseal','windlamp','bamboobook']),('relics2',2,2,['swordknot','talismanpouch','gearlock','prayerbeads'])]:
    image=Image.open(here/f'{sheet}.png').convert('RGB');w,h=image.size
    for i,key in enumerate(keys):
        cell=image.crop((i%cols*w//cols,i//cols*h//rows,(i%cols+1)*w//cols,(i//cols+1)*h//rows));raw=here/f'{key}.png';ImageOps.expand(cell,border=8,fill=(0,255,0)).save(raw);cut,box=isolate(raw);cut.thumbnail((164,164),Image.Resampling.LANCZOS);frame=Image.new('RGBA',(180,180));frame.alpha_composite(cut,((180-cut.width)//2,(180-cut.height)//2));frame.save(out/f'{key}.webp',quality=91,method=6)
out=here.parents[2]/'public/assets/trial-v1/potions';out.mkdir(exist_ok=True)
image=Image.open(here/'potions.png').convert('RGB');w,h=image.size
for i,key in enumerate(('fire','smoke','venom','might','focus','rupture','twin')):
    cell=image.crop((i%4*w//4,i//4*h//2,(i%4+1)*w//4,(i//4+1)*h//2));raw=here/f'potion-{key}.png';ImageOps.expand(cell,border=8,fill=(0,255,0)).save(raw);cut,box=isolate(raw);cut.thumbnail((164,164),Image.Resampling.LANCZOS);frame=Image.new('RGBA',(180,180));frame.alpha_composite(cut,((180-cut.width)//2,(180-cut.height)//2));frame.save(out/f'tr_potion_{key}.webp',quality=91,method=6)
