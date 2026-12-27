from pathlib import Path
from PIL import Image, ImageOps
import json, shutil
ROOT=Path.cwd(); stage=Path(r'C:\Users\USER\AppData\Local\Temp\SwordCard132-AGY'); out=ROOT/'public/assets/trial-v1/pool-v4'; icon=ROOT/'public/assets/trial-v1/powers'; source=ROOT/'tools/trial-action-art/pool-v4';out.mkdir(parents=True,exist_ok=True);icon.mkdir(parents=True,exist_ok=True);source.mkdir(parents=True,exist_ok=True)
# Each source sheet is a reviewed production atlas. Cell mapping is the exact manifest ID, not inferred from filename.
layout=[('blade-sheet-1',3,['b_gather','b_draw','b_sheathe','b_intent','b_frost','b_parry','b_riposte','b_bodyblade','b_ironclad']),('blade-sheet-2',3,['b_mountain','b_dash','b_chain','b_whirl','b_meteor','b_rain','b_rout','b_cleave','b_sacrifice']),('mixed-sheet-3',3,['b_laststand','b_borrow','b_origin','b_bloodwar','t_bone','t_creep','t_rot','t_marrow','t_gu']),('talisman-sheet-4',3,['t_ember','t_burn','t_ashheart','t_split','t_inkguard','t_sea','t_banner','t_flip','t_paperstep']),('mixed-sheet-5',3,['t_scatter','t_wind','t_bind','t_pin','t_lock','tok_swallow','n_qinggong','n_acupoint','n_coindart']),('neutral-sheet-6',3,['n_flee','n_waittree','n_thrift','n_calm','n_breath','n_shift','n_net','n_insight','n_allin']),('neutral-sheet-7',2,['n_purify','tok_mist'])]
manifest=json.loads((ROOT/'docs/POOL_V4_ASSETS.json').read_text(encoding='utf8'));entries=manifest['cards']+manifest['tokens'];byname={Path(e['art']).stem:e for e in entries};mapped=[n for _,_,rows in layout for n in rows];assert len(mapped)==len(set(mapped))==len(byname)==56 and set(mapped)==set(byname), (set(mapped)-set(byname),set(byname)-set(mapped))
for sheet,grid,names in layout:
 p=stage/(sheet+'.png');im=Image.open(p).convert('RGB');w,h=im.size;assert w/h>1.4 and w/h<1.6
 shutil.copyfile(p,source/(sheet+'.png'))
 for i,name in enumerate(names):
  x,y=i%grid,i//grid;rect=(round(x*w/grid)+2,round(y*h/grid)+2,round((x+1)*w/grid)-2,round((y+1)*h/grid)-2);crop=ImageOps.fit(im.crop(rect),(480,320),method=Image.Resampling.LANCZOS);crop.save(out/(name+'.webp'),quality=88,method=6)
  if byname[name]['type']=='power':
   thumbnail=ImageOps.fit(crop,(96,96),method=Image.Resampling.LANCZOS);thumbnail.save(icon/(byname[name]['id']+'.webp'),quality=92)
(source/'mapping.json').write_text(json.dumps([{'sheet':s,'grid':g,'cells':a} for s,g,a in layout],ensure_ascii=False,indent=2),encoding='utf8')
print('validated',len(list(out.glob('*.webp'))),'card arts;',len([p for p in icon.glob('tr_v4_*.webp')]),'power icons;',sum(p.stat().st_size for p in out.glob('*.webp')),'bytes')
