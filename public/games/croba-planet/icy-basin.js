import * as THREE from './vendor/three.module.js';
import {highestIceAt,getIceSurfaceHeight} from './ice-surface.js';
import {EYE_HEIGHT} from './terrain.js';
import {PREPARED_HOGWONGS} from './hogwong-data.js';

/** Authored pressure ridges leave staggered routes, not a sealed maze. Units
 * match the prepared map. Each ridge is rooted to the actual snow surface. */
export const ICY_BASIN_RIDGES=Object.freeze([
 {points:[[-5100,-6400],[-4550,-6600],[-3900,-6460]],width:52,height:155},
 {points:[[-3300,-6500],[-2600,-6740],[-1800,-6600]],width:60,height:185},
 {points:[[-4300,-7150],[-3900,-7480],[-3150,-7340],[-2700,-7490]],width:54,height:165},
 {points:[[-2100,-7200],[-1300,-7450],[-500,-7200]],width:65,height:190},
 {points:[[-5200,-7950],[-4500,-8140],[-3900,-7950]],width:62,height:180},
 {points:[[-3300,-8050],[-2650,-8300],[-1900,-8120]],width:58,height:170},
 {points:[[-1200,-8050],[-500,-8300],[100,-8130]],width:58,height:165},
 {points:[[-4600,-8800],[-3900,-9050],[-3200,-8820]],width:64,height:190},
 {points:[[-2500,-8900],[-1800,-9150],[-1050,-8900]],width:60,height:180},
 {points:[[-3550,-9750],[-2850,-9950],[-2150,-9710]],width:65,height:200},
 {points:[[-1450,-9820],[-900,-9650],[-400,-9810]],width:55,height:155},
].map(r=>Object.freeze({...r,points:Object.freeze(r.points.map(Object.freeze))})));
const cache=new WeakMap();
export const isIcyBasin=ice=>ice?.biome==='iceberg-tundra';
/** Shared sampled ridges keep visible geometry and solid collision aligned. */
export function getBasinWallSegments(platforms){
 if(cache.has(platforms))return cache.get(platforms);
 const segments=[];
 for(const [ridgeIndex,ridge]of ICY_BASIN_RIDGES.entries())for(let i=1;i<ridge.points.length;i++){
  const a=ridge.points[i-1],b=ridge.points[i],steps=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/95);
  const sample=t=>{
   const x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t,ice=highestIceAt(platforms,x,y);
   return isIcyBasin(ice)?{x,y,z:getIceSurfaceHeight(ice,x,y)}:null;
  };
  for(let step=0;step<steps;step++){
   const from=sample(step/steps),to=sample((step+1)/steps);if(!from||!to)continue;
   const height=ridge.height*(.65+.35*Math.sin(ridgeIndex*1.7+(i-1+step/steps)*4.1)**2);
   const segment={from,to,width:ridge.width,height,ridgeIndex};
   // Keep authored grazer homes and their small roaming clearings open.
   if(PREPARED_HOGWONGS.some(h=>{const p=projection(segment,h.homeX,h.homeY);return Math.hypot(h.homeX-p.x,h.homeY-p.y)<ridge.width+220;}))continue;
   segments.push(segment);
  }
 }
 cache.set(platforms,segments);return segments;
}
function projection(segment,x,y){
 const {from:a,to:b}=segment,dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)));
 return {x:a.x+dx*t,y:a.y+dy*t,z:a.z+(b.z-a.z)*t,dx,dy};
}
export function nearBasinWall(platforms,x,y,padding=0){
 return getBasinWallSegments(platforms).some(s=>{const p=projection(s,x,y);return Math.hypot(x-p.x,y-p.y)<s.width+padding;});
}
/** Slide walkers around the same pressure ridges rendered in the basin. */
export function resolveBasinWalls(world){
 const p=world.player;if(p.y> -6100||p.x>500||p.x< -5600)return;
 for(let pass=0;pass<3;pass++)for(const segment of getBasinWallSegments(world.platforms)){
  const q=projection(segment,p.x,p.y),top=q.z+segment.height;
  if(p.z>=top||p.z+EYE_HEIGHT<=q.z-10)continue;
  let dx=p.x-q.x,dy=p.y-q.y,distance=Math.hypot(dx,dy);const reach=segment.width+6;
  if(distance>=reach)continue;
  if(distance<1e-8){const length=Math.hypot(q.dx,q.dy);dx=-q.dy/length;dy=q.dx/length;distance=1;}
  p.x=q.x+dx/distance*(reach+.01);p.y=q.y+dy/distance*(reach+.01);
 }
}

const RIDGE_PROFILE=[
 [-1,-.08],[-.92,.17],[-.70,.47],[-.39,.81],[-.15,.96],
 [0,1],[.18,.93],[.44,.75],[.69,.49],[.89,.21],[1,-.08],
];
const adjoining=(a,b)=>a&&b&&a.ridgeIndex===b.ridgeIndex&&Math.hypot(a.to.x-b.from.x,a.to.y-b.from.y)<.001;

/** Continuous rounded cross sections with exposed ice under drifted caps. */
export function createBasinWallGeometry(platforms){
 const positions=[],colors=[],indices=[],segments=getBasinWallSegments(platforms),count=RIDGE_PROFILE.length;
 const ice=new THREE.Color(0x9ccbdc),snow=new THREE.Color(0xf4f8fc),tint=new THREE.Color();
 const vertex=(x,y,z,cover)=>{
  const index=positions.length/3;positions.push(x/25,z/25,y/25);
  tint.copy(ice).lerp(snow,cover);colors.push(tint.r,tint.g,tint.b);return index;
 };
 let last=-1;
 for(const [index,s] of segments.entries()){
  const previous=segments[index-1],next=segments[index+1],start=!adjoining(previous,s),end=!adjoining(s,next);
  const dx=s.to.x-s.from.x,dy=s.to.y-s.from.y;
  const fromHeight=start?s.height*.73:(previous.height+s.height)/2;
  const toHeight=end?s.height*.73:(s.height+next.height)/2;
  const span=Math.hypot(dx,dy),steps=Math.max(2,Math.ceil(span/34/2)*2);
  const tip=Math.min(s.width*.89,span*.64)/span;
  const stations=Array.from({length:steps+(start?1:0)},(_,i)=>(i+(start?0:1))/steps);
  if(start)stations.unshift(-tip,-tip*.63,-tip*.30);
  if(end)stations.push(1+tip*.30,1+tip*.63,1+tip);
  for(const [station,t]of stations.entries()){
   const x=s.from.x+dx*t,y=s.from.y+dy*t,along=THREE.MathUtils.clamp(t,0,1);
   const overrun=Math.abs(t-along),iceSurface=overrun>0?highestIceAt(platforms,x,y):null;
   const z=iceSurface?getIceSurfaceHeight(iceSurface,x,y):THREE.MathUtils.lerp(s.from.z,s.to.z,along);
   const taper=1-THREE.MathUtils.smoothstep(overrun/tip,0,1);
   const tx=along===1&&!end?next.to.x-s.from.x:dx,ty=along===1&&!end?next.to.y-s.from.y:dy;
   const length=Math.hypot(tx,ty),nx=-ty/length,ny=tx/length;
   const crest=THREE.MathUtils.lerp(along<.5?fromHeight:toHeight,s.height,1-2*Math.abs(along-.5));
   const first=positions.length/3,phase=x*.037+y*.024;
   for(const [side,fraction] of RIDGE_PROFILE){
    const wear=Math.sin(phase+side*2.7)*Math.sin(phase*.59-side*1.9);
    const cross=side*s.width*(.94+.06*wear)*(.22+.78*taper),rise=fraction+Math.abs(side)*(1-Math.abs(side))*.34*wear;
    vertex(x+nx*cross,y+ny*cross,z+crest*(rise*taper-.07*(1-taper)),THREE.MathUtils.smoothstep(rise+.15*wear,.60,.98));
   }
   if(last>=0&&!(start&&station===0))for(let i=0;i<count-1;i++){
    const a=last+i,b=first+i;
    indices.push(a,a+1,b,a+1,b+1,b);
   }
   last=first;
  }
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();return geometry;
}
