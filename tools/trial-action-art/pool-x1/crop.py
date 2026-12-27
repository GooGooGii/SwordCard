from pathlib import Path
from PIL import Image
d=Path("tools/trial-action-art/pool-x1");out=Path("public/assets/trial-v1/pool-x1");out.mkdir(exist_ok=True)
groups={"blade":["b_snap","b_edgeward","b_tomb","b_unearth"],"talisman":["t_stain","t_relay","t_hex","t_vein"],"mechanist":["m_refit","m_gale","m_mend","m_volley"],"martial":["a_cauldron","a_pivot","a_penance","a_vow"],"neutral":["n_forfeit","n_tithe","n_second","n_covenant"]}
for sheet,ids in groups.items():
 if not (d/(sheet+".png")).exists():continue
 im=Image.open(d/(sheet+".png")).convert("RGB")
 assert im.size==(1536,1024)
 for i,name in enumerate(ids):
  x=i%2;y=i//2
  p=im.crop((x*768,y*512,(x+1)*768,(y+1)*512)).resize((480,320),Image.Resampling.LANCZOS);p.save(out/(name+".webp"),quality=93,method=6)
  print(name,(out/(name+".webp")).stat().st_size)
