from pathlib import Path
from PIL import Image
d=Path("tools/trial-action-art/basic-v2");out=Path("public/assets/trial-v1/basic-v2");out.mkdir(exist_ok=True)
for sheet,classes in {"blade-talisman":("blade","talisman"),"mechanist-martial":("mechanist","martial")}.items():
 im=Image.open(d/(sheet+".png")).convert("RGB")
 assert im.size==(1536,1024)
 for y,k in enumerate(classes):
  for x,move in enumerate(("strike","guard")):
   p=im.crop((x*768,y*512,(x+1)*768,(y+1)*512)).resize((480,320),Image.Resampling.LANCZOS)
   p.save(out/(k+"-"+move+".webp"),quality=93,method=6)
   print(k,move,(out/(k+"-"+move+".webp")).stat().st_size)
