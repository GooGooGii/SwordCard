from PIL import Image
from pathlib import Path
src=Path('tools/trial-action-art/pool-v5/choice-atlas.png')
out=Path('public/assets/trial-v1/pool-v5')
im=Image.open(src).convert('RGB')
assert im.size==(1536,1024),im.size
keys=['b_meditate','b_sever','t_seal','t_exchange','n_bargain','n_plan']
yoff=[52,47,54,56,55,48]
for i,key in enumerate(keys):
 x=(i%3)*512; y=(i//3)*512+yoff[i]
 cell=im.crop((x+4,y,x+508,y+336)).resize((480,320),Image.Resampling.LANCZOS)
 cell.save(out/f'{key}.webp','WEBP',quality=89,method=6)
 print(key,cell.size,(out/f'{key}.webp').stat().st_size)
