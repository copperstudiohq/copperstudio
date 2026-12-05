import {getSulfuricGround} from './sulfuric-biome.js';
import {SULFURIC_POOLS,SULFURIC_VENTS} from './sulfuric-biome-data.js';
import {SULFUR_CACTUS_SITES} from './sulfur-cactus-data.js';
import {getLifecycleScale} from './lifecycle-scale.js';
import {SLUG_REFUGE,SLUG_FOUNDER_HOMES,getSlugColonyHome,getSlugMigrationTarget,planSlugMigration,updateSlugColonies} from './flower-slug-colonies.js';

/** Fixed paired colonies beside the authored Root-Fig gardens. Coordinates use
 * 25 world units per metre; babies reuse the same safe ground locomotion. */
export const FLOWER_SLUG_HOMES=Object.freeze(SLUG_FOUNDER_HOMES.map(home=>Object.freeze([home.x,home.y])));
// Slow crawlers travel under one centimetre per tick. Twenty terrain checks per
// second keep their motion smooth without a sixty-Hz navigation cost.
const STEP=1/20,clocks=new WeakMap();
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

/** @typedef {{id:string,x:number,y:number,z:number,homeX:number,homeY:number,heading:number,phase:number,speed:number,moveBlend:number,pitch:number,bank:number,patrol:number,state:string}} FlowerSlug */
export const getFlowerSlugScale=animal=>getLifecycleScale(animal);

/** A whole adult foot must remain on dry soil, clear of scalding pools, solid
 * fumaroles and cactus trunks. The same predicate checks newborn nurseries. */
export function getFlowerSlugGround(_world,animal,x,y){
  const ground=getSulfuricGround(x,y),radius=7;
  if(ground===null||ground<10)return null;
  for(const [dx,dy]of [[radius,0],[-radius,0],[0,radius],[0,-radius]]){
    const edge=getSulfuricGround(x+dx,y+dy);
    if(edge===null||Math.abs(edge-ground)>6)return null;
  }
  if(Number.isFinite(animal?.z)&&Math.abs(ground-animal.z)>12)return null;
  for(const [px,py,r]of SULFURIC_POOLS)if(Math.hypot(x-px,y-py)<r+18)return null;
  for(const [px,py,size]of SULFURIC_VENTS)if(Math.hypot(x-px,y-py)<size*30+18)return null;
  for(const [px,py,size]of SULFUR_CACTUS_SITES)if(Math.hypot(x-px,y-py)<size*19+radius)return null;
  return ground;
}

export function initializeFlowerSlugs(world){
  world.flowerSlugs=FLOWER_SLUG_HOMES.map(([x,y],i)=>{
    const z=getFlowerSlugGround(world,null,x,y);
    if(z===null)throw new Error(`Flower Slug colony ${i+1} has no safe prepared ground.`);
    const home=SLUG_FOUNDER_HOMES[i];
    if(!home)throw new Error(`Flower Slug colony ${i+1} has no authored garden.`);
    return{id:`flower-slug-${i+1}`,x,y,z,homeX:x,homeY:y,slugColonyId:home.patchId,slugHomeSlot:home.slot,heading:i%2?Math.PI:0,
      phase:i*.71,speed:0,moveBlend:0,pitch:0,bank:0,patrol:0,state:'grazing'};
  });
  return world.flowerSlugs;
}

function crawl(world,animal,dt){
  if(animal.lifecycleInactive||animal.squidHeldBy||animal.squidRespawnIn>0||animal.wormRespawnIn>0)return;
  const scale=getFlowerSlugScale(animal),angle=animal.patrol*1.77+(animal.homeX%17)*.2;
  const migration=animal.slugMigration;
  let target=migration?getSlugMigrationTarget(animal):animal.lifecycleCourting&&animal.lifecycleTarget?animal.lifecycleTarget:
    {x:animal.homeX+Math.cos(angle)*65,y:animal.homeY+Math.sin(angle)*65};
  if(!target)return;
  if(!migration&&animal.slugColonyId===SLUG_REFUGE.id){
    const dx=target.x-SLUG_REFUGE.x,dy=target.y-SLUG_REFUGE.y,distance=Math.hypot(dx,dy),reach=SLUG_REFUGE.radius-18;
    if(distance>reach)target={x:SLUG_REFUGE.x+dx/distance*reach,y:SLUG_REFUGE.y+dy/distance*reach};
  }
  const gap=Math.hypot(target.x-animal.x,target.y-animal.y);
  animal.phase+=dt*(1.9+(animal.speed??0)*.18);
  animal.speed=0;
  if(gap<(migration?1.5:8))animal.patrol++;
  else{
    const desired=Math.atan2(target.y-animal.y,target.x-animal.x);
    const turn=Math.atan2(Math.sin(desired-animal.heading),Math.cos(desired-animal.heading));
    animal.heading+=clamp(turn,-dt*(migration?1.6:.8),dt*(migration?1.6:.8));
    const speed=(migration?10:4.5)*(.55+.45*scale)*(animal.lifecycleSpeedScale??1),step=migration&&Math.abs(turn)>.4?0:Math.min(gap-(migration?1:7),speed*dt);
    for(const turn of[0,.4,-.4,.85,-.85,1.4,-1.4]){
      const heading=animal.heading+turn,x=animal.x+Math.cos(heading)*step,y=animal.y+Math.sin(heading)*step;
      if(!migration&&animal.slugColonyId===SLUG_REFUGE.id&&Math.hypot(x-SLUG_REFUGE.x,y-SLUG_REFUGE.y)>SLUG_REFUGE.radius-7)continue;
      const z=getFlowerSlugGround(world,animal,x,y);if(z===null)continue;
      const blocks=other=>other!==animal&&!other.lifecycleInactive&&!(other.wormRespawnIn>0)&&!other.squidHeldBy&&!(other.squidRespawnIn>0)&&Math.hypot(x-other.x,y-other.y)<7*(scale+getFlowerSlugScale(other))
        &&Math.hypot(x-other.x,y-other.y)<=Math.hypot(animal.x-other.x,animal.y-other.y);
      if((world.flowerSlugs??[]).some(blocks)||(world.wildlifeYoung??[]).some(a=>a.species==='flower-slug'&&blocks(a)))continue;
      Object.assign(animal,{x,y,z,heading,speed:step>0?speed:0});break;
    }
    if(!animal.speed)animal.patrol++;
  }
  animal.state=migration?'migrating':animal.lifecycleCourting?'courting':animal.speed>0?'crawling':'grazing';
  animal.moveBlend+=(Number(animal.speed>0)-animal.moveBlend)*Math.min(1,dt*5);
  const r=6,fx=Math.cos(animal.heading)*r,fy=Math.sin(animal.heading)*r;
  const front=getSulfuricGround(animal.x+fx,animal.y+fy)??animal.z,rear=getSulfuricGround(animal.x-fx,animal.y-fy)??animal.z;
  animal.pitch=clamp(Math.atan2(front-rear,r*2),-.4,.4);
  animal.bank=0;
}

export function updateFlowerSlugYoung(world,animal,dt){if(!animal.slugMigration)crawl(world,animal,Math.min(dt,.1));}

/** Fixed-step grazing routes stay identical across display frame rates. */
export function updateFlowerSlugs(world,dt){
  if(!Array.isArray(world?.flowerSlugs)||!Number.isFinite(dt)||dt<=0)return;
  const recover=animal=>{
    if(!(animal.wormRespawnIn>0))return;
    animal.wormRespawnIn=Math.max(0,animal.wormRespawnIn-Math.min(dt,.1));
    if(animal.wormRespawnIn>1e-8)return;
    const z=getFlowerSlugGround(world,null,animal.homeX,animal.homeY);
    // Keep an invalid nursery hidden rather than reappearing inside a hazard.
    if(z===null){animal.wormRespawnIn=1;return;}
    Object.assign(animal,{x:animal.homeX,y:animal.homeY,z,speed:0,moveBlend:0,wormRespawnIn:0});
    delete animal.wormHuntedBy;
    if(animal.slugMigration){
      const home=getSlugColonyHome(animal.slugMigration),waypoints=home&&planSlugMigration(world,animal,home,getFlowerSlugGround);
      if(waypoints)Object.assign(animal.slugMigration,{waypoints,index:0});else delete animal.slugMigration;
    }
  };
  world.flowerSlugs.forEach(recover);
  for(const young of world.wildlifeYoung??[])if(young.species==='flower-slug')recover(young);
  let clock=clocks.get(world);
  if(!clock||clock.population!==world.flowerSlugs){clock={population:world.flowerSlugs,accumulator:0};clocks.set(world,clock);}
  clock.accumulator+=Math.min(dt,.1);
  while(clock.accumulator+1e-10>=STEP){
    clock.accumulator=Math.max(0,clock.accumulator-STEP);
    updateSlugColonies(world,STEP,getFlowerSlugGround);
    for(const animal of world.flowerSlugs)crawl(world,animal,STEP);
    for(const young of world.wildlifeYoung??[])if(young.species==='flower-slug'&&young.slugMigration)crawl(world,young,STEP);
  }
}
