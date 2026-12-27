from PIL import Image
from pathlib import Path
keys=[['wood','lantern','wheel','release','rotate','tune'],['doublewood','woodshield','lanternstrike','doublelamp','recycle','gearmind'],['expand','masterwork','massrelease','workshop','array','lanternwave'],['woodcounter','redirect','relic','background','extra1','extra2']]
yoffs=[[66,32,62,70,61,75],[65,72,58,55,55,40],[58,47,65,55,65,58],[66,63,50,70,60,65]]
src=Path('tools/trial-action-art/mechanist');out=Path('public/assets/trial-v1/pool-v6')
for n,ks in enumerate(keys):
 im=Image.open(src/f'cards-{n+1}.png').convert('RGB');w,h=im.size; cw=w/3;ch=h/2
 for i,key in enumerate(ks):
  x=round(i%3*cw);y=round(i//3*ch);right=round((i%3+1)*cw);bottom=round((i//3+1)*ch)
  crop=im.crop((x+4,y+3,right-4,bottom-3)); W,H=crop.size;h2=round(W*2/3); off=min(max(0,round(yoffs[n][i]*H/512)),max(0,H-h2));
  if key in ['extra1','extra2','background']:continue
  if key=='relic':
   crop.thumbnail((180,180));crop.save('public/assets/trial-v1/relics/class_mechanist_core.webp','WEBP',quality=91);continue
  crop=crop.crop((0,off,W,off+h2)).resize((480,320),Image.Resampling.LANCZOS);crop.save(out/f'm_{key}.webp','WEBP',quality=89,method=6)
print('count',len(list(out.glob('*.webp'))),'bytes',sum(p.stat().st_size for p in out.glob('*.webp')))
