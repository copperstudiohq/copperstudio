import {getSulfuricGround} from './sulfuric-biome.js';

export const SLUG_REFUGE=Object.freeze({id:'arch-refuge',x:5740,y:-12966,radius:180,capacity:4});
const definitions=[
 ['arch-refuge',5740,-12966,[[5664,-12916],[5695,-12912],[5770,-12890],[5810,-12900]]],
 ['eastern-root-figs',7100,-12766,[[6990,-12716],[7020,-12712]]],
 ['western-pond-roots',1790,-14446,[[1680,-14396],[1710,-14392]]],
 ['middle-root-figs',4260,-15146,[[4150,-15096],[4180,-15092]]],
 ['eastern-ridge-roots',7450,-15866,[[7350,-15816],[7380,-15812]]],
 ['western-ridge-roots',1450,-16316,[[1350,-16266],[1380,-16262]]],
 ['central-ridge-roots',5250,-16246,[[5090,-16196],[5120,-16192]]],
 ['southern-root-figs',5710,-17866,[[5560,-17816],[5590,-17812]]],
 ['western-south-roots',3070,-17566,[[2900,-17516],[2930,-17512]]],
 ['far-west-root-figs',1630,-19946,[[1480,-19896],[1510,-19892]]],
 ['far-east-root-figs',6510,-19046,[[6350,-18996],[6380,-18992]]],
 ['deep-sulfur-roots',6000,-21766,[[5840,-21716],[5870,-21712]]],
];
/** Only these named prepared homes may be restored from a save. Additional
 * root-side slots allow settlers without moving any original inhabitants. */
export const SLUG_COLONY_PATCHES=Object.freeze(definitions.map(([id,x,y,homes])=>Object.freeze({id,x,y,
 homes:Object.freeze([...homes,...[[-45,100],[0,125],[100,110],[-120,105]].map(([dx,dy])=>[x+dx,y+dy])]
  .map(([px,py],slot)=>Object.freeze({x:px,y:py,patchId:id,slot}))),
})));
export const SLUG_FOUNDER_HOMES=Object.freeze([
 ...SLUG_COLONY_PATCHES[0].homes.slice(0,4),...SLUG_COLONY_PATCHES.slice(2).flatMap(patch=>patch.homes.slice(0,2)),
]);
export function getSlugFounderHome(id){
 const match=/^flower-slug-([1-9][0-9]*)$/.exec(id??'');return match?SLUG_FOUNDER_HOMES[Number(match[1])-1]??null:null;
}
const byId=new Map(SLUG_COLONY_PATCHES.map(patch=>[patch.id,patch]));
/** Prepared at design time and sampled against the actual whole-foot ground
 * predicate every five world units. The western bend skirts the hot pond at
 * 5150/-13750. Its destination is within normal adult worm patrol range. */
export const SLUG_MIGRATION_CORRIDORS=Object.freeze({
 'middle-root-figs':Object.freeze([[5650,-12950],[4850,-13750],[4250,-15000]].map(([x,y])=>Object.freeze({x,y}))),
});
const dangerousPatches=new Set(Object.keys(SLUG_MIGRATION_CORRIDORS));
const runtimes=new WeakMap(),alive=a=>a&&!a.lifecycleInactive&&!a.squidHeldBy&&!(a.squidRespawnIn>0)&&!(a.wormRespawnIn>0);
const CROWD_SECONDS=5,SETTLEMENT_COOLDOWN=30,ROUTE_SAMPLE=10,MAX_SEARCH_NODES=100,MAX_ROUTE_PLANS=2;

export function getSlugColonyHome(descriptor){
 if(!descriptor||typeof descriptor.patchId!=='string'||!Number.isInteger(descriptor.slot))return null;
 return byId.get(descriptor.patchId)?.homes[descriptor.slot]??null;
}
export function getSlugColonyDescriptor(animal){
 return getSlugColonyHome({patchId:animal?.slugColonyId,slot:animal?.slugHomeSlot});
}
export function isSlugInRefuge(slug){
 if(!slug||![slug.x,slug.y,slug.z].every(Number.isFinite)||Math.hypot(slug.x-SLUG_REFUGE.x,slug.y-SLUG_REFUGE.y)>SLUG_REFUGE.radius)return false;
 const ground=getSulfuricGround(slug.x,slug.y);
 return ground!==null&&ground>=10&&Math.abs(slug.z-ground)<20;
}
function* population(world){
 yield* world.flowerSlugs??[];
 for(const young of world.wildlifeYoung??[])if(young.species==='flower-slug')yield young;
}
export function getSlugRefugeResidents(world){return [...population(world)].filter(a=>alive(a)&&isSlugInRefuge(a));}

/** Ground every sample, including diagonals, so planned routes never cut across
 * a hot pond, a cactus trunk or a gap between safe endpoints. */
function clearSegment(world,animal,a,b,ground){
 const count=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/ROUTE_SAMPLE));
 let z=Number.isFinite(a.z)?a.z:animal.z;
 for(let i=1;i<=count;i++){
  const t=i/count,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t,next=ground(world,{z},x,y);
  if(next===null)return false;z=next;
 }
 return true;
}

/** Only short connections to the prepared corridor are searched at runtime. */
function planLocalConnection(world,animal,goal,ground){
 if(Math.hypot(goal.x-animal.x,goal.y-animal.y)>350||ground(world,null,goal.x,goal.y)===null)return null;
 const start={x:animal.x,y:animal.y,z:animal.z},end={x:goal.x,y:goal.y};
 if(clearSegment(world,animal,start,end,ground))return [end];
 const cell=50,minX=Math.floor((Math.min(start.x,end.x)-250)/cell)*cell,minY=Math.floor((Math.min(start.y,end.y)-250)/cell)*cell;
 const maxX=Math.ceil((Math.max(start.x,end.x)+250)/cell)*cell,maxY=Math.ceil((Math.max(start.y,end.y)+250)/cell)*cell;
 const key=(x,y)=>`${x},${y}`,nodes=new Map(),open=[];
 const first={...start,g:0,f:Math.hypot(end.x-start.x,end.y-start.y),parent:null};open.push(first);nodes.set(key(first.x,first.y),first);
 const directions=[[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]];
 let visits=0;
 while(open.length&&visits<MAX_SEARCH_NODES){
  let best=0;for(let i=1;i<open.length;i++)if(open[i].f<open[best].f)best=i;
  const current=open.splice(best,1)[0];if(current.closed||nodes.get(key(current.x,current.y))!==current)continue;current.closed=true;visits++;
  if(Math.hypot(current.x-end.x,current.y-end.y)<cell*1.6&&clearSegment(world,animal,current,end,ground)){
   const path=[end];for(let p=current;p&&p!==first;p=p.parent)path.unshift({x:p.x,y:p.y});
   const compact=[];let previous=start;
   for(let i=0;i<path.length;i++){
    const point=path[i],next=path[i+1];
    if(next&&Math.abs((point.x-previous.x)*(next.y-point.y)-(point.y-previous.y)*(next.x-point.x))<1e-6)continue;
    compact.push(point);previous=point;
   }
   return compact.length<=128?compact:null;
  }
  for(const [dx,dy]of directions){
   const x=current===first?Math.round(start.x/cell)*cell+dx*cell:current.x+dx*cell;
   const y=current===first?Math.round(start.y/cell)*cell+dy*cell:current.y+dy*cell;
   if(x<minX||x>maxX||y<minY||y>maxY)continue;
   const id=key(x,y),previous=nodes.get(id),g=current.g+Math.hypot(x-current.x,y-current.y);
   if(previous&&(previous.closed||previous.g<=g))continue;
   const z=ground(world,current,x,y);if(z===null||!clearSegment(world,animal,current,{x,y,z},ground))continue;
   const node={x,y,z,g,f:g+Math.hypot(end.x-x,end.y-y),parent:current};nodes.set(id,node);open.push(node);
  }
 }
 return null;
}

/** Long terrain navigation is authored data, not a game-frame search. A local
 * connector has at most a hundred nodes, with only two plans per ten-second
 * decision. If roots enclose either end, the resident waits safely at home. */
export function planSlugMigration(world,animal,goal,ground){
 const home=getSlugColonyHome(goal),corridor=home&&SLUG_MIGRATION_CORRIDORS[home.patchId];
 if(!corridor)return null;
 const start=planLocalConnection(world,animal,corridor[0],ground);if(!start)return null;
 const dock=corridor.at(-1),z=ground(world,null,dock.x,dock.y);
 const end=planLocalConnection(world,{...dock,z},home,ground);if(!end)return null;
 return [...start,...corridor.slice(1),...end];
}

/** This is the single point at which a completed journey changes a home.
 * Lifecycle hooks mirror this descriptor into their nest/template and saves. */
export function settleSlugColony(animal,descriptor){
 const home=getSlugColonyHome(descriptor);if(!home)return false;
 Object.assign(animal,{slugColonyId:home.patchId,slugHomeSlot:home.slot,homeX:home.x,homeY:home.y,slugColonyRevision:(animal.slugColonyRevision??0)+1});
 delete animal.slugMigration;animal.patrol=0;animal.state='grazing';return true;
}

export function getSlugMigrationTarget(animal){
 const migration=animal.slugMigration;if(!migration)return null;
 while(migration.index<migration.waypoints.length-1&&Math.hypot(animal.x-migration.waypoints[migration.index].x,animal.y-migration.waypoints[migration.index].y)<3)migration.index++;
 return migration.waypoints[migration.index]??null;
}

export function updateSlugColonies(world,dt,ground){
 let rt=runtimes.get(world);
 if(!rt||rt.source!==world.flowerSlugs){rt={source:world.flowerSlugs,crowded:0,cooldown:0,retry:0,migrantId:null,routeCursor:0};runtimes.set(world,rt);}
 const residents=getSlugRefugeResidents(world),active=[...population(world)].find(a=>a.slugMigration&&!a.lifecycleInactive);
 rt.cooldown=Math.max(0,rt.cooldown-dt);rt.retry=Math.max(0,rt.retry-dt);
 if(active){
  rt.migrantId=active.id;rt.crowded=0;
  const home=getSlugColonyHome(active.slugMigration);
  if(home&&Math.hypot(active.x-home.x,active.y-home.y)<3&&alive(active)){
   settleSlugColony(active,home);rt.migrantId=null;rt.cooldown=SETTLEMENT_COOLDOWN;
  }
  return;
 }
 rt.migrantId=null;
 if(residents.length<=SLUG_REFUGE.capacity){rt.crowded=0;return;}
 rt.crowded+=dt;if(rt.crowded+1e-8<CROWD_SECONDS||rt.cooldown>0||rt.retry>0)return;
 rt.retry=10;
 const pregnant=new Set((world.wildlifeLifecycle?.offspring??[]).filter(record=>record.species==='flower-slug'&&record.stage==='gestating').map(record=>record.nestId));
 const candidates=residents.filter(a=>!a.wormHuntedBy&&!a.lifecycleCourting&&!pregnant.has(a.id)&&(a.lifecycleScale??1)>=.65)
  .sort((a,b)=>a.id.localeCompare(b.id));
 const choices=[];
 for(const animal of candidates){
  const patches=SLUG_COLONY_PATCHES.filter(p=>dangerousPatches.has(p.id)).sort((a,b)=>Math.hypot(a.x-animal.x,a.y-animal.y)-Math.hypot(b.x-animal.x,b.y-animal.y));
  for(const patch of patches)for(const home of patch.homes){
   if([...population(world)].some(other=>other!==animal&&alive(other)&&Math.hypot(other.homeX-home.x,other.homeY-home.y)<25))continue;
   choices.push({animal,home});
  }
 }
 for(let attempt=0;attempt<Math.min(MAX_ROUTE_PLANS,choices.length);attempt++){
   const {animal,home}=choices[rt.routeCursor++%choices.length];
   const waypoints=planSlugMigration(world,animal,home,ground);if(!waypoints)continue;
   animal.slugMigration={patchId:home.patchId,slot:home.slot,index:0,waypoints};
   animal.lifecycleCourting=false;delete animal.lifecycleTarget;delete animal.lifecycleMateId;
   animal.state='migrating';rt.migrantId=animal.id;rt.crowded=0;return;
 }
}
