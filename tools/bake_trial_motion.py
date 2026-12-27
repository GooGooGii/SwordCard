"""Bake independent body-region motion from our original painterly trial art.
Each rig binds torso, prop/arm, and trailing detail separately. Foot/roots are
pinned. It is not a whole-sprite zoom, and no reference artwork is redistributed.
"""
from pathlib import Path
from PIL import Image, ImageDraw
import math, json, sys
ROOT=Path(__file__).resolve().parents[1]
ASSETS=ROOT/'public/assets/trial-v1'; OUT=ASSETS/'motion'; OUT.mkdir(exist_ok=True)
# (file, facing, torso, arm/weapon tip, trailing cloth/hair, crown, weight)
RIGS={
 'hero':('hero.webp',1,(.51,.49),(.27,.65),(.24,.24),(.55,.14),1.0),
 'talisman-hero':('talisman-hero.webp',1,(.49,.48),(.77,.43),(.23,.22),(.60,.14),1.0),
 'sprout':('sprout.webp',-1,(.47,.58),(.36,.25),(.77,.4),(.64,.15),1.2),
 'mask':('mask.webp',-1,(.54,.49),(.24,.58),(.82,.51),(.54,.15),.92),
 'idol':('idol.webp',-1,(.51,.45),(.23,.60),(.77,.24),(.51,.16),.62),
 'venom':('venom-apothecary-v2.webp',-1,(.53,.54),(.23,.49),(.77,.47),(.49,.20),.85),
 'crimson':('crimson-duelist-v3.webp',-1,(.55,.45),(.38,.55),(.80,.25),(.56,.17),1.08),
 'kiln':('kiln-warden-v3.webp',-1,(.60,.46),(.43,.60),(.71,.22),(.62,.17),.72),
 'stone-king':('stone-king-v2.webp',-1,(.58,.45),(.24,.34),(.73,.31),(.57,.13),.60),
 'marshal':('crimson-marshal-v1.webp',-1,(.52,.49),(.43,.49),(.79,.55),(.49,.14),.90),
 'a2-ghoul':('a2-ghoul.webp',-1,(.56,.53),(.16,.39),(.86,.56),(.43,.17),1.10),
 'a2-owl':('a2-owl.webp',-1,(.48,.57),(.78,.25),(.72,.73),(.30,.35),1.20),
 'a2-shaman':('a2-shaman.webp',-1,(.57,.48),(.28,.43),(.79,.55),(.52,.17),.95),
 'a2-wisp':('a2-wisp.webp',-1,(.49,.59),(.72,.45),(.61,.15),(.43,.60),1.45),
 'a2-iron-corpse':('a2-iron-corpse.webp',-1,(.57,.45),(.24,.41),(.76,.35),(.35,.20),.75),
 'a2-red-oni':('a2-red-oni.webp',-1,(.57,.45),(.34,.60),(.82,.20),(.44,.17),1.04),
 'a2-ghost-general':('a2-ghost-general.webp',-1,(.58,.49),(.38,.62),(.80,.44),(.56,.16),.66),
 'a3-sentinel':('a3-sentinel.webp',-1,(.52,.50),(.19,.73),(.69,.20),(.29,.24),.72),
 'a3-scroll':('a3-scroll.webp',-1,(.45,.46),(.29,.38),(.79,.76),(.18,.22),1.16),
 'a3-moth':('a3-moth.webp',-1,(.40,.53),(.69,.29),(.73,.83),(.20,.41),1.18),
 'a3-ember':('a3-ember.webp',-1,(.38,.51),(.18,.49),(.81,.32),(.40,.23),1.40),
 'a3-ritualist':('a3-ritualist.webp',-1,(.56,.48),(.23,.38),(.82,.60),(.44,.14),.90),
 'a3-censer':('a3-censer.webp',-1,(.54,.46),(.15,.63),(.68,.56),(.49,.14),.66),
 'a3-monolith':('a3-monolith.webp',-1,(.53,.48),(.17,.45),(.79,.22),(.55,.16),.62),
 'a3-sun':('a3-sun.webp',-1,(.39,.47),(.26,.41),(.77,.46),(.33,.15),.76),
 'a3-moon':('a3-moon.webp',-1,(.51,.55),(.18,.67),(.86,.49),(.21,.29),.71),
}
# Rigid blade field: taper outside the weapon, never bend the actual edge.
BLADES={'hero':((.046,.833),(.330,.536)), 'mask':((.06,.655),(.365,.515)),
        'crimson':((.075,.76),(.38,.55)), 'kiln':((.035,.76),(.43,.60)),
        'marshal':((.85,.58),(.25,.46)), 'a2-shaman':((.13,.12),(.28,.43)), 'a2-iron-corpse':((.13,.85),(.21,.43)), 'a2-red-oni':((.04,.88),(.31,.64)), 'a2-ghost-general':((.06,.97),(.34,.59))}
ROWS=['idle','attack','cast','guard','hit','fall']; N=8
SHAPE=(0,.34,-.28,1,.82,.35,.10,0)
POSE=(0,.38,.77,1,.84,.42,.12,0)
HIT=(0,1,.67,-.24,.15,.05,0,0)

def g(x,y,a,sx,sy): return math.exp(-((x-a[0])/sx)**2/2-((y-a[1])/sy)**2/2)
def cl(x,a,b): return min(b,max(a,x))

def bake(name,r,base,W,H,ax,ay,aw,ah,state,frame):
 _,direction,torso,arm,tail,head,weight=r; phase=2*math.pi*frame/N
 if state=='idle':
  tx=0;ty=-.009*math.sin(phase)*weight;mx=.008*math.sin(phase+.8)*direction;my=-.018*math.sin(phase+.8)*weight;fx=.022*math.sin(phase-1.2)*weight;fy=.008*math.sin(phase-1.2);hx=.004*math.sin(phase+.4);hy=-.009*math.sin(phase+.4)*weight;theta=.025*math.sin(phase+.8)
 elif state=='anticipate':
  # Hand-continuous windup for the mask enemy. Original blade and grip are
  # preserved; lean back, pull arm back, raise blade, then the drawn slash.
  t=1;tx=-.043*direction;ty=.026;mx=-.084*direction;my=-.048;fx=.026*direction;fy=.013;hx=-.024*direction;hy=.01;theta=-.19*direction
 elif state=='attack':
  t=SHAPE[frame];tx=.054*t*direction*weight;ty=.008*t;mx=.077*t*direction*weight;my=-.059*t*weight;fx=-.035*POSE[(frame+7)%8]*direction;fy=-.015*t;hx=.024*t*direction;hy=-.011*t;theta=.20*t*direction
 elif state=='cast':
  t=POSE[frame];tx=-.012*t*direction;ty=-.024*t*weight;mx=.018*t*direction;my=-.071*t*weight;fx=.026*math.sin(phase)*weight;fy=-.011*t;hx=.006*t*direction;hy=-.023*t;theta=.17*t*direction
 elif state=='guard':
  t=POSE[frame];tx=-.018*t*direction;ty=.026*t*weight;mx=-.041*t*direction;my=-.031*t;fx=.014*t*direction;fy=.026*t;hx=-.012*t*direction;hy=.016*t;theta=-.08*t*direction
 elif state=='hit':
  t=HIT[frame];tx=-.050*t*direction*weight;ty=.014*t;mx=-.025*t*direction;my=.022*t;fx=.028*t*direction;fy=-.018*t;hx=-.034*t*direction;hy=.015*t;theta=-.08*t*direction
 else:
  t=frame/(N-1);tx=-.028*t*direction;ty=.055*t;mx=-.018*t*direction;my=.06*t;fx=.022*t*direction;fy=.03*t;hx=-.015*t*direction;hy=.045*t;theta=-.12*t*direction
 # The two airborne enemies have dedicated body-region motion rather than planted feet.
 if name in ('a2-owl','a3-moth') and state=='idle':
  ty=-.018*math.sin(phase);my=-.070*math.sin(phase+.25);mx=.026*math.sin(phase+.5);theta=.16*math.sin(phase)
 if name in ('a2-wisp','a3-scroll','a3-ember') and state=='idle':
  ty=-.025*math.sin(phase);my=-.029*math.cos(phase);fx=.04*math.sin(phase-.6);theta=.08*math.sin(phase)
 def deform(px,py):
  x=(px-ax)/aw;y=(py-ay)/ah
  # Ground vertices exactly pinned; plant roots lock a little earlier.
  pin=1 if name in ('a2-owl','a2-wisp','a3-scroll','a3-moth','a3-ember') else cl(((.94 if name!='sprout' else .86)-y)/.22,0,1)
  body=g(x,y,torso,.25,.27);w=g(x,y,arm,.24,.19);accent=g(x,y,tail,.19,.22);cran=g(x,y,head,.19,.16)
  # Prop rotation is relative to its own anchor, independent of breathing/cloth.
  relx=(x-arm[0])*aw/ah;rely=y-arm[1]
  rx=(math.cos(theta)-1)*relx-math.sin(theta)*rely;ry=math.sin(theta)*relx+(math.cos(theta)-1)*rely
  dx=pin*(tx*body+(mx+rx)*w+fx*accent+hx*cran)*ah
  dy=pin*(ty*body+(my+ry)*w+fy*accent+hy*cran)*ah
  return (px-dx,py-dy)
 def coord(px,py):
  src=deform(px,py)
  if name not in BLADES:return src
  tip,grip=BLADES[name]
  gx,gy=ax+grip[0]*aw,ay+grip[1]*ah
  bx,by=ax+tip[0]*aw-gx,ay+tip[1]*ah-gy
  u=cl(((px-gx)*bx+(py-gy)*by)/(bx*bx+by*by),0,1)
  distance=math.hypot(px-gx-u*bx,py-gy-u*by)/ah
  w=cl((.105-distance)/.068,0,1);w=w*w*(3-2*w)
  if not w:return src
  ox,oy=deform(gx,gy);dx,dy=gx-ox,gy-oy
  rx,ry=px-gx-dx,py-gy-dy
  rigid=(gx+math.cos(theta)*rx+math.sin(theta)*ry,gy-math.sin(theta)*rx+math.cos(theta)*ry)
  return (src[0]*(1-w)+rigid[0]*w,src[1]*(1-w)+rigid[1]*w)
 mesh=[]
 for y in range(0,H,16):
  for x in range(0,W,16):
   x2=min(W,x+16);y2=min(H,y+16);mesh.append(((x,y,x2,y2),(*coord(x,y),*coord(x,y2),*coord(x2,y2),*coord(x2,y))))
 out=base.transform((W,H),Image.Transform.MESH,mesh,resample=Image.Resampling.BICUBIC)
 if state=='fall':
  t=frame/(N-1)
  if name in ('hero','talisman-hero'):
   # Actual prone posture, floor contact held; no scene motion.
   cut=out.crop(out.getbbox());rot=cut.rotate(-68*t*t,Image.Resampling.BICUBIC,expand=True)
   if rot.width>W-4 or rot.height>H-4:rot.thumbnail((W-4,H-4),Image.Resampling.LANCZOS)
   out=Image.new('RGBA',(W,H));out.alpha_composite(rot,((W-rot.width)//2,H-6-rot.height))
  else:
   # Monsters sag before dissolving; the hit marker stays independent.
   if frame>2:out.putalpha(out.getchannel('A').point(lambda a:round(a*(1-(frame-2)/6))))
 return out

def main():
 # Optional actor names regenerate just the approved source poses. Existing art and atlas metadata remain untouched.
 selected=set(sys.argv[1:]);unknown=selected-set(RIGS)
 if unknown:raise SystemExit(f'unknown actor(s): {sorted(unknown)}')
 meta_path=ROOT/'src/ui/trial/trialMotionAtlas.json'
 meta=json.loads(meta_path.read_text(encoding='utf-8')) if selected and meta_path.exists() else {};total=0
 for name,r in RIGS.items():
  if selected and name not in selected:continue
  im=Image.open(ASSETS/r[0]).convert('RGBA');im.thumbnail((300,238),Image.Resampling.LANCZOS);aw,ah=im.size
  W=aw+32;H=256;ax=16;ay=H-7-ah;base=Image.new('RGBA',(W,H));base.alpha_composite(im,(ax,ay))
  atlas=Image.new('RGBA',(W*N,H*len(ROWS)))
  for row,state in enumerate(ROWS):
   for f in range(N):atlas.alpha_composite(bake(name,r,base,W,H,ax,ay,aw,ah,state,f),(f*W,row*H))
  file=OUT/f'{name}.webp';atlas.save(file,'WEBP',quality=89,method=4);total+=file.stat().st_size
  meta[name]={'width':W,'height':H,'frames':N,'rows':len(ROWS),'source':r[0]}
  print(name,atlas.size,file.stat().st_size)
 meta_path.write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
 print('total bytes',total)
if __name__=='__main__':main()
