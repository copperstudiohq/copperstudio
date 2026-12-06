import * as THREE from './vendor/three.module.js';
import {SEABED_LEVEL,WATER_LEVEL} from './terrain.js';
import {smoothIslandIceNormals} from './island-ice-sculpture.js';

const SCALE=25,LEVEL=WATER_LEVEL/SCALE;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
function hash(value){let h=value|0;h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);return((h^(h>>>16))>>>0)/4294967296;}
function noise(x,y){
 const ix=Math.floor(x),iy=Math.floor(y),fx=smooth(x-ix),fy=smooth(y-iy);
 const at=(a,b)=>hash(Math.imul(a,73856093)^Math.imul(b,19349663));
 return mix(mix(at(ix,iy),at(ix+1,iy),fx),mix(at(ix,iy+1),at(ix+1,iy+1),fx),fy);
}

/** Closed blue calving cliffs, wholly inside the original border strips.
 * The sea-facing contact stays exact through sea level + two metres. Above
 * that, broad projecting columns alternate with genuinely recessed slots.
 * All rings at a shared prepared endpoint use the same crest and coordinates.
 * @param {import('./biomes.js').Border[]} borders
 */
export function createIceBorderGeometry(borders){
 if(!Array.isArray(borders))throw new TypeError('Ice borders require an authored border array.');
 const walls=borders.filter(wall=>wall.kind==='iceberg'),nodes=new Map();
 const endpoint=(wall,t)=>wall.start?
  (t===0?wall.start:t===1?wall.end:{x:mix(wall.start.x,wall.end.x,t),y:mix(wall.start.y,wall.end.y,t)}):
  wall.rx>=wall.ry?{x:wall.x+(t*2-1)*wall.rx,y:wall.y}:{x:wall.x,y:wall.y+(t*2-1)*wall.ry};
 for(const wall of walls){
  if(![wall.x,wall.y,wall.rx,wall.ry,wall.height,wall.baseZ??SEABED_LEVEL].every(Number.isFinite)
   ||wall.rx<=0||wall.ry<=0||wall.height<=(wall.baseZ??SEABED_LEVEL))
   throw new TypeError(`Ice border ${wall.id??'(unnamed)'} needs finite dimensions, positive radii and a crest above its base.`);
  if(wall.start&&![wall.start.x,wall.start.y,wall.end?.x,wall.end?.y,wall.outerStart?.x,wall.outerStart?.y,wall.outerEnd?.x,wall.outerEnd?.y,wall.outward?.x,wall.outward?.y].every(Number.isFinite))
   throw new TypeError(`Ice border ${wall.id??'(unnamed)'} needs complete finite strip endpoints.`);
  if(!wall.start)continue;
  for(const t of [0,1]){
   const p=endpoint(wall,t),key=`${p.x}:${p.y}`,old=nodes.get(key);
   const low=Math.max(0,(wall.baseZ??SEABED_LEVEL)/SCALE),high=wall.height/SCALE;
   if(old){old.low=Math.max(old.low,low);old.high=Math.min(old.high,high);}
   else nodes.set(key,{low,high,x:p.x/SCALE,y:p.y/SCALE});
  }
 }
 for(const node of nodes.values())node.crest=node.low+(node.high-node.low)*(.90+.08*noise(node.x*.07,node.y*.07));
 const positions=[],drape=[],ranges=[];
 const dense=new THREE.Color(0x62abc6),edge=new THREE.Color(0x86c2d5),snow=new THREE.Color(0xf0f6f7),tint=new THREE.Color();
 for(const wall of walls){
  const low=(wall.baseZ??SEABED_LEVEL)/SCALE,high=wall.height/SCALE,seed=wall.seed??0,start=positions.length/3;
  const from=endpoint(wall,0),to=endpoint(wall,1),length=Math.hypot(to.x-from.x,to.y-from.y)/SCALE;
  const tx=(to.x-from.x)/(length*SCALE),ty=(to.y-from.y)/(length*SCALE);
  const outward=wall.outward??{x:wall.rx>=wall.ry?0:1,y:wall.rx>=wall.ry?1:0};
  const flip=tx*outward.y-ty*outward.x<0;
  // Reserve deep fractures for longer faces; shorter slabs stay unbroken.
  const slotCount=length>=12?1:0,slots=[];
  for(let i=0;i<slotCount;i++)slots.push({center:slotCount===1?.50+(hash(seed+11)-.5)*.14:
   (i?.73:.27)+(hash(seed+i*71+11)-.5)*.12,width:(.45+.40*hash(seed+i*97+31))/Math.max(length,1)});
  const columns=[0];
  if(!slotCount)columns.push(.17,.39,.61,.83);
  else for(let i=0;i<slots.length;i++){
   const slot=slots[i],previous=i?slots[i-1].center:0;
   columns.push((previous+slot.center)/2,slot.center-slot.width,slot.center-slot.width*.30,slot.center+slot.width*.30,slot.center+slot.width);
  }
  if(slotCount)columns.push((slots.at(-1).center+1)/2);
  columns.push(1);
  if(!wall.start&&!columns.some(t=>Math.abs(t-.5)<1e-8)){columns.push(.5);columns.sort((a,b)=>a-b);}
  // Give exposed slabs more crest samples while keeping the packed strata
  // and narrow crack lips on their original shared boundaries.
  for(let i=columns.length-2;i>=0;i--){
   const span=columns[i+1]-columns[i];
   if(span*length>2.65)columns.splice(i+1,0,columns[i]+span*.51);
  }
  const slotAt=t=>{
   let value=0;
   for(const slot of slots){const distance=Math.abs(t-slot.center)/slot.width;
    value=Math.max(value,1-smooth((distance-.30)/.70));}
   return value;
  };
  const coordinate=(t,across,y)=>{
   if(wall.start){
    const x=from.x+(to.x-from.x)*t,z=from.y+(to.y-from.y)*t;
    const ox=mix(wall.outerStart.x,wall.outerEnd.x,t),oz=mix(wall.outerStart.y,wall.outerEnd.y,t);
    return[(x+(ox-x)*(across+1)/2)/SCALE,y,(z+(oz-z)*(across+1)/2)/SCALE];
   }
   return wall.rx>=wall.ry?[(wall.x+(t*2-1)*wall.rx)/SCALE,y,(wall.y+across*wall.ry)/SCALE]
    :[(wall.x+across*wall.rx)/SCALE,y,(wall.y+(t*2-1)*wall.ry)/SCALE];
  };
  const endpointCrest=t=>{
   if(!wall.start)return high*.92;
   const p=endpoint(wall,t);return nodes.get(`${p.x}:${p.y}`).crest;
  };
  const firstCrest=endpointCrest(0),lastCrest=endpointCrest(1);
  let maximumColumn=1;
  if(!wall.start)for(let i=1;i<columns.length-1;i++)
   if(slotAt(columns[i])<.1&&Math.abs(columns[i]-.5)<Math.abs(columns[maximumColumn]-.5))maximumColumn=i;
  const fronts=[],backs=[];
  for(let layer=0;layer<8;layer++){fronts.push([]);backs.push([]);}
  for(let i=0;i<columns.length;i++){
   const t=columns[i],p=coordinate(t,0,0),interior=Math.sin(Math.PI*t)**2,slot=slotAt(t);
   const broad=noise(p[0]*.17,p[2]*.17),variation=noise(p[0]*.33+17.1,p[2]*.33-7.4);
   let crest=mix(firstCrest,lastCrest,t)+interior*(broad-.5)*high*.22-interior*slot*high*.075;
   crest+=interior*(noise(p[0]*.39+7.7,p[2]*.39)-.5)*Math.min(high*.10,1.3);
   crest=clamp(crest,low+(high-low)*.55,high);
   if(!wall.start&&i===maximumColumn)crest=high;
   const span=crest-low,water=clamp(LEVEL-.035,low+span*.08,low+span*.48);
   const protectedTop=clamp(Math.max(LEVEL+2,2),water+span*.045,low+span*.62);
   const upper=crest-protectedTop;
   // Stagger calving shelves in world space, including shared endpoints;
   // a single constant ring would read as a railing across the whole coast.
   const shoulder=.22+.35*noise(p[0]*.067+23.1,p[2]*.067-11.7);
   const heights=[low,water,protectedTop,protectedTop+upper*shoulder,protectedTop+upper*(shoulder+.03),protectedTop+upper*.72,protectedTop+upper*.90,crest];
   // Broad slanted slabs project from the recessed face between narrow slots.
   // Reusing these rings adds depth without extra triangles or new props.
   const broadCut=(.03+variation*.15)*interior;
   const frontCuts=[0,0,0,slot*.32+broadCut,slot*.35+broadCut+.10*interior,
    slot*.42+broadCut*.30+.01*interior,slot*.44+broadCut*.5+.025*interior,slot*.32+broadCut*.7+.09*interior];
   const backCuts=[0,.025*interior,.025*interior,.04*interior,.08*interior,.045*interior,.07*interior,.09*interior];
   for(let layer=0;layer<8;layer++){
    // Calving cracks wander between strata instead of cutting ruler-straight
    // lines. Both sides share the bend; protected contact rings stay exact.
    const bend=layer<3?0:Math.sin(layer*1.47+hash(seed+43)*Math.PI*2)*.18/Math.max(length,1)*interior*slot;
    fronts[layer].push(coordinate(t+bend,-1+2*frontCuts[layer],heights[layer]));
    backs[layer].push(coordinate(t+bend,1-2*backCuts[layer],heights[layer]));
   }
  }
  const triangle=(p,q,r,ta,tb,tc,cap=false,reverse=flip)=>{
   // One parametric orientation per strip, including concave slot cheeks.
   // A local outward-axis test can flip individual mitered faces and break
   // shared-edge winding even though the solid's topology is still closed.
   if(reverse){[q,r]=[r,q];[tb,tc]=[tc,tb];}
   for(const [point,t]of [[p,ta],[q,tb],[r,tc]]){
    positions.push(...point);
    drape.push(slotAt(t),cap?1:smooth((point[1]-protectedSnowHeight(t))/2.4));
   }
  };
  const protectedSnowHeight=t=>mix(firstCrest,lastCrest,t)-2.4;
  for(let layer=0;layer<7;layer++)for(let i=0;i<columns.length-1;i++){
   const t=columns[i],u=columns[i+1];
   triangle(fronts[layer][i],fronts[layer+1][i],fronts[layer][i+1],t,t,u);
   triangle(fronts[layer][i+1],fronts[layer+1][i],fronts[layer+1][i+1],u,t,u);
   triangle(backs[layer][i],backs[layer][i+1],backs[layer+1][i],t,u,t);
   triangle(backs[layer][i+1],backs[layer+1][i+1],backs[layer+1][i],u,u,t);
  }
  for(let i=0;i<columns.length-1;i++){
   const t=columns[i],u=columns[i+1];
   triangle(fronts[7][i],backs[7][i],fronts[7][i+1],t,t,u,true);
   triangle(fronts[7][i+1],backs[7][i],backs[7][i+1],u,t,u,true);
   triangle(fronts[0][i],fronts[0][i+1],backs[0][i],t,u,t);
   triangle(fronts[0][i+1],backs[0][i+1],backs[0][i],u,u,t);
  }
  for(const end of [0,columns.length-1]){
   const t=columns[end],reverse=end?!flip:flip;
   for(let layer=0;layer<7;layer++){
    triangle(fronts[layer][end],backs[layer][end],fronts[layer+1][end],t,t,t,false,reverse);
    triangle(fronts[layer+1][end],backs[layer][end],backs[layer+1][end],t,t,t,false,reverse);
   }
  }
  ranges.push({id:wall.id,start,count:positions.length/3-start});
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 smoothIslandIceNormals(geometry);
 const colors=[],normals=geometry.attributes.normal;
 for(let vertex=0;vertex<normals.count;vertex++){
  const x=positions[vertex*3],y=positions[vertex*3+1],z=positions[vertex*3+2],groove=drape[vertex*2];
  const macro=noise(x*.11+y*.013,z*.11);
  const up=normals.getY(vertex),cover=drape[vertex*2+1];
  const frost=Math.max(smooth((up-.12)/.77),cover*smooth((up-.06)/.15)*.98);
  tint.copy(dense).lerp(edge,.10+macro*.18).lerp(snow,frost*(1-groove*.32));
  tint.multiplyScalar((.95+.035*noise(x*.43,z*.43+y*.13))*(1-groove*.28*(1-frost*.65)));
  colors.push(tint.r,tint.g,tint.b);
 }
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geometry.computeBoundingSphere();geometry.userData.ranges=ranges;return geometry;
}
