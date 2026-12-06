import {MathUtils} from './vendor/three.module.js';
import {getIceDepth,getIceScale,getPlatformVertices,WATER_LEVEL} from './terrain.js';
import {BASIN_CAVES} from './basin-caves.js';

/** Level rings trace both the sculpted coast and its exact cave interface.
 * The legacy panels at each throat retain their original triangle diagonals. */
export function createGlacierShellSections(floe,vertices=getPlatformVertices(floe)){
 const depth=getIceDepth(floe),seed=floe.seed??0,levels=[0,.035,.11,.25,.43,.5,.70,.88,1];
 const waterFraction=((floe.z??0)-WATER_LEVEL)/depth;
 const mouths=BASIN_CAVES.filter(cave=>cave.platformId===floe.id);
 const scales=levels.map(fraction=>getIceScale(floe,-depth*fraction));
 const columns=vertices.flatMap((a,index)=>{
  const b=vertices[(index+1)%vertices.length],dx=b.x-a.x,dy=b.y-a.y;
  const distanceToMouth=scales.reduce((distance,scale)=>{
   const x=floe.x+(a.x-floe.x)*scale,y=floe.y+(a.y-floe.y)*scale;
   const ex=dx*scale,ey=dy*scale,length=ex*ex+ey*ey||1;
   for(const cave of mouths){
    const along=MathUtils.clamp(((cave.x-x)*ex+(cave.y-y)*ey)/length,0,1);
    distance=Math.min(distance,Math.hypot(cave.x-x-ex*along,cave.y-y-ey*along));
   }
   return distance;
  },Infinity);
  const exposed=MathUtils.smoothstep(distanceToMouth,520,850);
  const count=exposed>0?MathUtils.clamp(Math.ceil(Math.hypot(dx,dy)/70),6,14):3;
  return Array.from({length:count},(_,i)=>({a,dx,dy,along:i/count,index,exposed}));
 });
 return levels.map((fraction,layer)=>columns.map(({a,dx,dy,along,index,exposed})=>{
  const x=a.x+dx*along-floe.x,y=a.y+dy*along-floe.y,scale=scales[layer];
  const phase=index*1.73+seed*.013;
  const wave=waterFraction>0&&waterFraction<1?Math.exp(-(((fraction-waterFraction)/.09)**2))*.008:0;
  const active=fraction>0&&fraction<1;
  const calving=(.006+.009*Math.sin(phase+fraction*8.3)**2)*Math.sin(fraction*Math.PI);
  const oldInset=active?Math.sin(along*Math.PI)*(calving+wave):0;
  const meltPhase=(a.x+dx*along)*.031+(a.y+dy*along)*.023+seed*.019;
  const pocket=(.5+.5*Math.sin(meltPhase+Math.sin(meltPhase*.49)*.8+fraction*6.6))**1.5;
  const wear=active?exposed*Math.sin(along*Math.PI)**.65*Math.sin(fraction*Math.PI)**.7*(12+53*pocket):0;
  const radius=Math.hypot(x,y)||1,rounded=scale*(1-oldInset)-wear/radius;
  return[x*rounded/25,-depth*fraction/25,y*rounded/25];
 }));
}
