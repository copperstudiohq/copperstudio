import {getSulfuricGround} from './sulfuric-biome.js';
import {isSlugInRefuge} from './flower-slug-colonies.js';

export const WORM_SLUG_DETECTION_RADIUS=2500;
export const WORM_SLUG_RESPAWN_SECONDS=90;
export const WORM_SLUG_FEEDING_COOLDOWN_SECONDS=45;
const finite=animal=>animal&&[animal.x,animal.y,animal.z].every(Number.isFinite);
const alive=animal=>finite(animal)&&!animal.lifecycleInactive&&!animal.squidHeldBy
  &&!(animal.squidRespawnIn>0)&&!(animal.wormRespawnIn>0);

/** Fixed founder and nursery arrays are borrowed, never joined or grown by a hunt. */
function* slugs(world){
  yield* world.flowerSlugs??[];
  for(const animal of world.wildlifeYoung??[])if(animal.species==='flower-slug')yield animal;
}
const slugById=(world,id)=>{for(const slug of slugs(world))if(slug.id===id)return slug;return null;};

export function releaseWormSlug(world,worm){
  const prey=slugById(world,worm.preySlugId);
  if(prey?.wormHuntedBy===worm.id)delete prey.wormHuntedBy;
  worm.preySlugId=null;worm.preyHuntUntil=0;
}

/** A claim is valid only while both actors remain available. No lifecycle state,
 * nursery identity, growth or population slot is replaced by predation. */
export function getWormSlugPrey(world,worm){
  const prey=slugById(world,worm.preySlugId);
  return prey&&alive(prey)&&!isSlugInRefuge(prey)&&prey.wormHuntedBy===worm.id?prey:null;
}

/** Stable nearest-first selection makes paired colonies behave consistently.
 * A second worm cannot claim a slug already pursued by a living adult. */
export function claimWormSlug(world,worm,head){
  if(worm.lifecycleRenderOnly||(worm.lifecycleScale??1)<.99)return null;
  let best=null,nearest=WORM_SLUG_DETECTION_RADIUS;
  for(const prey of slugs(world)){
    if(!alive(prey)||isSlugInRefuge(prey))continue;
    const owner=prey.wormHuntedBy&&(world.sandWorms??[]).find(other=>other.id===prey.wormHuntedBy);
    if(owner&&owner!==worm&&!owner.lifecycleInactive&&!owner.squidHeldBy&&!(owner.squidRespawnIn>0)&&owner.preySlugId===prey.id)continue;
    const ground=getSulfuricGround(prey.x,prey.y);
    if(ground===null||ground<10||Math.abs(prey.z-ground)>20)continue;
    const distance=Math.hypot(head.x-prey.x,head.y-prey.y);
    if(distance<nearest||distance===nearest&&prey.id<(best?.id??'\uffff')){best=prey;nearest=distance;}
  }
  if(best){worm.preySlugId=best.id;best.wormHuntedBy=worm.id;}
  return best;
}

/** The mouth is a disk in the same head-to-neck frame used by the renderer.
 * Its centre sits 52 world units forward of the head, behind the four shields.
 * A narrow depth test prevents a nearby side/body pass from eating the slug. */
export function wormMouthTouchesSlug(worm,prey){
  if(isSlugInRefuge(prey))return false;
  const head=worm?.segments?.[0],neck=worm?.segments?.[1];
  if(!finite(head)||!finite(neck)||!finite(prey)||!Number.isFinite(worm.headRadius)||worm.headRadius<=0||worm.mouthOpen<=.2)return false;
  const dx=head.x-neck.x,dy=head.y-neck.y,dz=head.z-neck.z,length=Math.hypot(dx,dy,dz);
  if(length<1e-6)return false;
  const nx=dx/length,ny=dy/length,nz=dz/length,scale=prey.lifecycleScale??1;
  const x=prey.x-(head.x+nx*52),y=prey.y-(head.y+ny*52),z=prey.z+8*scale-(head.z+nz*52);
  const depth=x*nx+y*ny+z*nz,radius=worm.headRadius*.82+10*scale;
  return Math.abs(depth)<=18+10*scale&&x*x+y*y+z*z-depth*depth<=radius*radius;
}

export function eatWormSlug(world,worm){
  const prey=getWormSlugPrey(world,worm);
  if(!prey||worm.behavior!=='striking'||!wormMouthTouchesSlug(worm,prey))return false;
  prey.wormRespawnIn=WORM_SLUG_RESPAWN_SECONDS;
  delete prey.lifecycleMateId;delete prey.lifecycleTarget;prey.lifecycleCourting=false;
  releaseWormSlug(world,worm);return true;
}
