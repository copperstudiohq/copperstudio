import {EYE_HEIGHT,WATER_LEVEL,getIceDepth} from './terrain.js';
import {getWorldBiome} from './biomes.js';
import {getSeabedHeight} from './seabed.js';
import {getForestHeight} from './forest-terrain.js';
import {isInsidePerimeter} from './world-perimeter.js';
import {getOrangeCliffSurface} from './orange-cliff-surface.js';
import {PREPARED_WORLD_ROCKS} from './world-rock-data.js';
import {closestSquidSegments} from './squid-collision.js';

export const OCEAN_HUNTER_LENGTH_METERS=40;
export const OCEAN_HUNTER_RADIUS=125;
export const OCEAN_HUNTER_BITE_DAMAGE=40;
export const OCEAN_HUNTER_BITE_COOLDOWN=3;
const ID='ocean-hunter-1',STEP=1/30,TAU=Math.PI*2,HALF_AXIS=375,RETREAT_SECONDS=3,MODEL_CLEARANCE=170;
const MODES=['patrolling','investigating','circling','windup','charging','recovering','returning','retreating'];
const runtime=new WeakMap(),rockCells=new Map(),EMPTY=new Set();
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const wrap=n=>Math.atan2(Math.sin(n),Math.cos(n));
const probes=[[-500,0],[-350,-125],[-350,125],[0,-240],[0,0],[0,240],[350,-125],[350,125],[500,0]];
const offsets=[0,.30,-.30,.65,-.65,1,-1,1.5,-1.5,Math.PI];
for(const rock of PREPARED_WORLD_ROCKS){
 for(let x=Math.floor((rock.x-rock.rx-150)/600);x<=Math.floor((rock.x+rock.rx+150)/600);x++)
  for(let y=Math.floor((rock.y-rock.ry-150)/600);y<=Math.floor((rock.y+rock.ry+150)/600);y++){
   const key=`${x}:${y}`;if(!rockCells.has(key))rockCells.set(key,[]);rockCells.get(key).push(rock);
  }
}

const initialState=()=>({version:1,inside:false,rolled:false,allowed:false,clock:0,biteCooldown:0,retreatRemaining:0});
function internals(world){
 let r=runtime.get(world);
 if(!r){r={random:Math.random,accumulator:0,retry:0,lastPlayer:null,velocity:{x:0,y:0,z:0},removed:EMPTY,removedArray:null,removedLength:-1};runtime.set(world,r);}
 return r;
}
/** No roll occurs during construction or restoration; only a real entry rolls. */
export function initializeOceanHunters(world,{random=Math.random}={}){
 if(!world||typeof random!=='function')throw new TypeError('Ocean hunter initialization needs a world and a random function.');
 world.oceanHunters=[];world.oceanHunterState=initialState();runtime.delete(world);internals(world).random=random;
 return world.oceanHunters;
}
export function oceanHunterPlayerInHabitat(world){
 const p=world?.player;
 return Boolean(finite(p)&&p.swimming&&p.z<WATER_LEVEL&&getWorldBiome(world,p.x,p.y,true)==='blue-ocean');
}
const captured=world=>Boolean(world.squidEncounter||world.treeStalkerEncounter||world.centipedeEncounter||world.sandWormEncounter);

function band(world,actor,x,y,heading,pitch=0){
 const c=Math.cos(heading),s=Math.sin(heading),cp=Math.cos(pitch),sp=Math.sin(pitch),removed=runtime.get(world)?.removed??EMPTY;
 let low=-Infinity,high=WATER_LEVEL-MODEL_CLEARANCE;
 const axisA={x:x-c*HALF_AXIS*cp,y:y-s*HALF_AXIS*cp,z:0},axisB={x:x+c*HALF_AXIS*cp,y:y+s*HALF_AXIS*cp,z:0};
 // A long body must not cut a concave coast corner between habitat probes.
 for(const wall of world.borders??[]){
  const a=wall.start,b=wall.end;
  if(!a||!b||Math.max(a.x,b.x)<x-650||Math.min(a.x,b.x)>x+650||Math.max(a.y,b.y)<y-650||Math.min(a.y,b.y)>y+650)continue;
  const pair=closestSquidSegments(axisA,axisB,{x:a.x,y:a.y,z:0},{x:b.x,y:b.y,z:0});
  if(gap(pair.a,pair.b)<OCEAN_HUNTER_RADIUS+5)return null;
 }
 const nearbyIce=[];
 for(const group of[world.platforms??[],world.submergedIce??[]])for(const ice of group)
  if(Math.abs(x-ice.x)<=ice.rx+700&&Math.abs(y-ice.y)<=ice.ry+700)nearbyIce.push(ice);
 for(const [forward,side]of probes){
  const px=x+c*forward*cp-s*side,py=y+s*forward*cp+c*side,dz=forward*sp;
  if(getWorldBiome(world,px,py,true)!=='blue-ocean'||isInsidePerimeter('main',px,py)===actor.outside)return null;
  let floor=Math.max(getSeabedHeight(px,py),getForestHeight(world,px,py)??-Infinity);
  for(const rock of rockCells.get(`${Math.floor(px/600)}:${Math.floor(py/600)}`)??[])
   if(!removed.has(rock.id)&&Math.abs(px-rock.x)<rock.rx+130&&Math.abs(py-rock.y)<rock.ry+130)floor=Math.max(floor,rock.z+rock.height);
  low=Math.max(low,floor+MODEL_CLEARANCE-dz);high=Math.min(high,WATER_LEVEL-MODEL_CLEARANCE-dz);
  for(const ice of nearbyIce){
   if(Math.abs(px-ice.x)>ice.rx+MODEL_CLEARANCE||Math.abs(py-ice.y)>ice.ry+MODEL_CLEARANCE)continue;
   high=Math.min(high,(ice.z??0)-getIceDepth(ice)-MODEL_CLEARANCE-dz);
  }
  const cliff=getOrangeCliffSurface(px,py,world.borders??[]);
  if(cliff)high=Math.min(high,cliff.low-MODEL_CLEARANCE-dz);
 }
 return low<=high?{low,high}:null;
}
/** Conservative whole-model probes include the long body, paddles and forehead. */
export function oceanHunterWaterClear(world,actor,x=actor.x,y=actor.y,z=actor.z,heading=actor.heading,pitch=actor.pitch??0){
 if(![x,y,z,heading,pitch].every(Number.isFinite))return false;
 const limits=band(world,actor,x,y,heading,pitch);return Boolean(limits&&z>=limits.low-1e-6&&z<=limits.high+1e-6);
}
function spawn(world,outside){
 const p=world.player,base=p.heading??0;
 for(const radius of[2400,3200,1800,4200])for(const offset of offsets){
  const angle=base+offset,x=p.x+Math.cos(angle)*radius,y=p.y+Math.sin(angle)*radius,heading=Math.atan2(p.y-y,p.x-x);
  const actor={id:ID,x,y,z:p.z-300,homeX:x,homeY:y,homeZ:p.z-300,heading,pitch:0,bank:0,phase:.7,speed:0,
   mode:outside?'windup':'patrolling',stateTime:0,memory:outside?10:0,lastSeenX:p.x,lastSeenY:p.y,lastSeenZ:p.z+EYE_HEIGHT*.5,
   chargeX:p.x,chargeY:p.y,chargeZ:p.z,orbitSign:1,orbitAngle:0,patrolIndex:0,outside,spawnReason:outside?'border':'entry',lengthMeters:40,size:1,bitePhase:0,biteTime:0,noticedPlayer:false};
  const limits=band(world,actor,x,y,heading);
  if(!limits)continue;actor.z=actor.homeZ=clamp(actor.z,limits.low,limits.high);return actor;
 }
 return null;
}
function change(actor,mode){if(actor.mode!==mode){actor.mode=mode;actor.stateTime=0;}}
function overlapsPlayer(world,actor){
 const p=world.player;if(!finite(p)||captured(world))return false;
 const [a,b]=oceanHunterBodyAxis(actor),pair=closestSquidSegments({x:p.x,y:p.y,z:p.z+5},{x:p.x,y:p.y,z:p.z+EYE_HEIGHT-5},a,b);
 return gap(pair.a,pair.b)<OCEAN_HUNTER_RADIUS+5;
}
function move(world,a,target,speed,dt,committed=false){
 const desired=Math.atan2(target.y-a.y,target.x-a.x),turn=clamp(wrap(desired-a.heading),-(committed?.35:1.05)*dt,(committed?.35:1.05)*dt);
 const heading=a.heading+turn,step=Math.min(speed*dt,Math.hypot(target.x-a.x,target.y-a.y));a.speed=0;
 for(const side of committed?[0]:[0,.4,-.4,.9,-.9]){
  const angle=heading+side*dt*1.4,x=a.x+Math.cos(angle)*step,y=a.y+Math.sin(angle)*step;
  const pitch=clamp(Math.atan2(target.z-a.z,Math.max(120,Math.hypot(target.x-a.x,target.y-a.y))),-.30,.30);
  const nextPitch=a.pitch+clamp(pitch-a.pitch,-dt*.35,dt*.35),limits=band(world,a,x,y,angle,nextPitch);
  if(!limits)continue;
  const goal=clamp(target.z,limits.low,limits.high),z=a.z+clamp(goal-a.z,-dt*100,dt*100);
  if(z<limits.low-1e-6||z>limits.high+1e-6)continue;
  if(overlapsPlayer(world,{...a,x,y,z,heading:angle,pitch:nextPitch})){if(committed)change(a,'recovering');continue;}
  Object.assign(a,{x,y,z,heading:wrap(angle),pitch:nextPitch,bank:clamp(-turn*3,-.16,.16),speed});return;
 }
 const rotate=a.heading+dt*.55;
 if(oceanHunterWaterClear(world,a,a.x,a.y,a.z,rotate,a.pitch)&&!overlapsPlayer(world,{...a,heading:rotate}))a.heading=wrap(rotate);
 if(committed)change(a,'recovering');
}
function step(world,s,a,r,dt,eligible,beyond){
 const p=world.player,prey={x:p.x,y:p.y,z:p.z+EYE_HEIGHT*.5};
 s.clock+=dt;s.biteCooldown=Math.max(0,s.biteCooldown-dt);a.stateTime+=dt;
 a.biteTime=Math.max(0,(a.biteTime??0)-dt);a.bitePhase=a.biteTime?1-a.biteTime/.4:0;
 const distance=gap(a,prey),dx=prey.x-a.x,dy=prey.y-a.y;
 const loud=Math.hypot(r.velocity.x,r.velocity.y,r.velocity.z)>20;
 const facing=(dx*Math.cos(a.heading)+dy*Math.sin(a.heading))/Math.max(1,Math.hypot(dx,dy));
 const sees=eligible&&!captured(world)&&a.outside===beyond&&(beyond||distance<2000&&(loud||facing>-.2||distance<750));
 if(sees){a.lastSeenX=prey.x;a.lastSeenY=prey.y;a.lastSeenZ=prey.z;a.memory=10;}else a.memory=Math.max(0,a.memory-dt);
 a.noticedPlayer=sees;
 let target,speed=125;
 if(s.retreatRemaining>0){
  s.retreatRemaining=Math.max(0,s.retreatRemaining-dt);change(a,'retreating');
  target={x:a.x+Math.cos(a.heading)*500,y:a.y+Math.sin(a.heading)*500,z:a.homeZ};speed=220;
 }else{
  if(!a.memory&&!['patrolling','returning','charging','recovering'].includes(a.mode))change(a,'returning');
  if(a.mode==='patrolling'&&sees)change(a,beyond?'windup':'investigating');
  if(a.mode==='returning'&&sees)change(a,beyond?'windup':'investigating');
  if(a.mode==='investigating'&&(a.stateTime>1.2||distance<1200)){change(a,'circling');a.orbitAngle=Math.atan2(a.y-prey.y,a.x-prey.x);}
  if(a.mode==='circling'&&(a.stateTime>2.5||beyond))change(a,'windup');
  // Approach first: a committed 2.2s strike cannot cover an entire distant spawn.
  if(a.mode==='windup'&&a.stateTime>.7&&distance<=1600){
   a.chargeX=a.lastSeenX+clamp(r.velocity.x*.65,-300,300);a.chargeY=a.lastSeenY+clamp(r.velocity.y*.65,-300,300);a.chargeZ=a.lastSeenZ+clamp(r.velocity.z*.65,-150,150);change(a,'charging');
  }
  if(a.mode==='charging'&&a.stateTime>2.2)change(a,'recovering');
  if(a.mode==='recovering'&&a.stateTime>1.5)change(a,a.memory>0?(beyond?'windup':'circling'):'returning');
  if(a.mode==='patrolling'){
   const angle=a.patrolIndex*Math.PI/2+.45;target={x:a.homeX+Math.cos(angle)*700,y:a.homeY+Math.sin(angle)*700,z:a.homeZ+Math.sin(s.clock*.23)*75};
   if(Math.hypot(target.x-a.x,target.y-a.y)<180)a.patrolIndex=(a.patrolIndex+1)%4;
  }else if(a.mode==='returning'){
   target={x:a.homeX,y:a.homeY,z:a.homeZ};speed=160;if(gap(a,target)<180)change(a,'patrolling');
  }else if(a.mode==='circling'){
   a.orbitAngle+=dt*.38*a.orbitSign;target={x:a.lastSeenX+Math.cos(a.orbitAngle)*900,y:a.lastSeenY+Math.sin(a.orbitAngle)*900,z:a.lastSeenZ-180};speed=190;
  }else if(a.mode==='charging'){
   target={x:a.chargeX,y:a.chargeY,z:a.chargeZ};speed=450;
  }else if(a.mode==='recovering'){
   target={x:a.x+Math.cos(a.heading+a.orbitSign*.8)*700,y:a.y+Math.sin(a.heading+a.orbitSign*.8)*700,z:a.homeZ};speed=280;
  }else{target={x:a.lastSeenX,y:a.lastSeenY,z:a.lastSeenZ};speed=a.mode==='windup'?145:180;}
 }
 move(world,a,target,speed,dt,a.mode==='charging');a.phase=(a.phase+dt*(.85+a.speed/100))%TAU;
 if(eligible&&sees&&a.mode==='charging'&&s.biteCooldown<=0){
  const cp=Math.cos(a.pitch),mouth={x:a.x+Math.cos(a.heading)*490*cp,y:a.y+Math.sin(a.heading)*490*cp,z:a.z+Math.sin(a.pitch)*490};
  if(gap(mouth,prey)<145){p.health=Math.max(0,p.health-OCEAN_HUNTER_BITE_DAMAGE);s.biteCooldown=3;a.biteTime=.4;a.bitePhase=0;change(a,'recovering');return true;}
 }
 return false;
}

/** Entry rolls, perception and pursuit are independent of rendering quality.
 * At most three fixed updates run per call; no work accumulates during pause.
 * This never moves the explorer or changes the world's existing boundary.
 */
export function updateOceanHunters(world,dt){
 if(!world||!Number.isFinite(dt)||dt<=0)return false;
 if(!world.oceanHunterState||!Array.isArray(world.oceanHunters))initializeOceanHunters(world);
 const s=world.oceanHunterState,r=internals(world),p=world.player,eligible=oceanHunterPlayerInHabitat(world),beyond=eligible&&!isInsidePerimeter('main',p.x,p.y);
 const delta=Math.min(dt,.1);
 if(finite(p)){
  if(r.lastPlayer)for(const k of['x','y','z'])r.velocity[k]=clamp((p[k]-r.lastPlayer[k])/delta,-180,180);
  r.lastPlayer={x:p.x,y:p.y,z:p.z};
 }
 if(eligible&&!s.inside){
  const roll=r.random();if(!Number.isFinite(roll)||roll<0||roll>=1)throw new RangeError('Ocean hunter random samples must be between zero inclusive and one exclusive.');
  s.inside=true;s.rolled=true;s.allowed=roll<.3;r.retry=0;
 }else if(!eligible&&s.inside){s.inside=false;s.rolled=false;s.allowed=false;if(world.oceanHunters.length)s.retreatRemaining=3;}
 const want=eligible&&(s.allowed||beyond);
 if(want&&world.oceanHunters[0]?.outside!==beyond){world.oceanHunters.length=0;s.retreatRemaining=0;r.retry=0;}
 if(want){s.retreatRemaining=0;if(world.oceanHunters[0]?.mode==='retreating')change(world.oceanHunters[0],beyond?'windup':'patrolling');}
 else if(world.oceanHunters.length&&s.retreatRemaining<=0)s.retreatRemaining=3;
 r.retry=Math.max(0,r.retry-delta);
 if(want&&!world.oceanHunters.length&&r.retry<=0){const actor=spawn(world,beyond);if(actor)world.oceanHunters.push(actor);else r.retry=3;}
 const removed=world.crafting?.removedRocks??EMPTY;
 if(r.removedArray!==removed||r.removedLength!==removed.length){r.removedArray=removed;r.removedLength=removed.length;r.removed=new Set(removed);}
 r.accumulator=Math.min(.1,r.accumulator+delta);let bitten=false;
 while(r.accumulator+1e-10>=STEP){
  r.accumulator=Math.max(0,r.accumulator-STEP);
  const actor=world.oceanHunters[0];
  if(!actor){s.clock+=STEP;s.biteCooldown=Math.max(0,s.biteCooldown-STEP);continue;}
  if(!oceanHunterWaterClear(world,actor)){world.oceanHunters.length=0;s.retreatRemaining=0;r.retry=3;continue;}
  bitten=step(world,s,actor,r,STEP,eligible,beyond)||bitten;
  if(!want&&s.retreatRemaining<=1e-8){world.oceanHunters.length=0;s.retreatRemaining=0;}
 }
 return bitten;
}

/** Forty-metre body envelope, in simulation coordinates. */
export function oceanHunterBodyAxis(actor){
 const c=Math.cos(actor.pitch??0),z=Math.sin(actor.pitch??0),x=Math.cos(actor.heading)*c,y=Math.sin(actor.heading)*c;
 return[-HALF_AXIS,HALF_AXIS].map(t=>({x:actor.x+x*t,y:actor.y+y*t,z:actor.z+z*t}));
}
function contactDepth(world,p,radius){
 let depth=0;
 for(const a of world.oceanHunters??[]){
  if(!finite(a)||a.squidHeldBy||a.squidRespawnIn>0)continue;
  const [start,end]=oceanHunterBodyAxis(a),pair=closestSquidSegments({x:p.x,y:p.y,z:p.z+radius},{x:p.x,y:p.y,z:p.z+EYE_HEIGHT-radius},start,end);
  depth=Math.max(depth,OCEAN_HUNTER_RADIUS+radius-gap(pair.a,pair.b));
 }
 return Math.max(0,depth);
}
const contact=(world,p,radius)=>contactDepth(world,p,radius)>.001;
/** Swept contact stops before the body without post-clamp knockback. An
 * embedded explorer can move only toward decreasing overlap, never deeper.
 */
export function resolveOceanHunterMovement(world,from,to,radius=5){
 if(!finite(from)||!finite(to)||!Number.isFinite(radius)||radius<0)return{...to};
 const length=gap(from,to),steps=Math.max(1,Math.min(2048,Math.ceil(length/5)));let safe=0;
 let penetration=contactDepth(world,from,radius);
 if(penetration>.001){
  let previous={...from};
  for(let i=1;i<=steps;i++){
   const t=i/steps,p={x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t,z:from.z+(to.z-from.z)*t},next=contactDepth(world,p,radius);
   if(next>penetration+1e-6)return previous;previous=p;penetration=next;
  }
  return{...to};
 }
 for(let i=1;i<=steps;i++){
  const t=i/steps,p={x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t,z:from.z+(to.z-from.z)*t};
  if(contact(world,p,radius)){
   let hit=t;for(let j=0;j<16;j++){const m=(safe+hit)/2,q={x:from.x+(to.x-from.x)*m,y:from.y+(to.y-from.y)*m,z:from.z+(to.z-from.z)*m};if(contact(world,q,radius))hit=m;else safe=m;}
   return{x:from.x+(to.x-from.x)*safe,y:from.y+(to.y-from.y)*safe,z:from.z+(to.z-from.z)*safe};
  }
  safe=t;
 }
 return{...to};
}
/** Contacts are handled by the pre-clamp swept move and hunter steering.
 * Intentionally leave the final confined player pose untouched.
 */
export function resolveOceanHunterBodies(world){return world.player;}

const invalid=message=>{throw new TypeError(`Invalid ocean hunter save: ${message}.`);};
const bounded=(o,k,low,high)=>{const n=o?.[k];if(!Number.isFinite(n)||n<low||n>high)invalid(k);return n||0;};
/** Validate detached, bounded data without initializing or mutating a world. */
export function validateOceanHunters(value){
 if(value===undefined)return undefined;
 if(!value||value.version!==1||!Array.isArray(value.actors)||value.actors.length>1)invalid('version or population');
 const state={version:1};
 for(const k of['inside','rolled','allowed']){if(typeof value[k]!=='boolean')invalid(k);state[k]=value[k];}
 if(state.inside!==state.rolled||state.allowed&&!state.rolled)invalid('entry latch');
 state.clock=bounded(value,'clock',0,1e9);state.biteCooldown=bounded(value,'biteCooldown',0,3);state.retreatRemaining=bounded(value,'retreatRemaining',0,3);
 const actors=value.actors.map(raw=>{
  if(raw?.id!==ID||raw.lengthMeters!==40||!MODES.includes(raw.mode)||!['entry','border'].includes(raw.spawnReason)||typeof raw.outside!=='boolean')invalid('actor identity');
  if(raw.outside!==(raw.spawnReason==='border'))invalid('spawn boundary');
  const a={id:ID,lengthMeters:40,size:1,mode:raw.mode,spawnReason:raw.spawnReason,outside:raw.outside};
  for(const k of['x','y','homeX','homeY','lastSeenX','lastSeenY','chargeX','chargeY'])a[k]=bounded(raw,k,-1e6,1e6);
  for(const k of['z','homeZ','lastSeenZ','chargeZ'])a[k]=bounded(raw,k,-10000,5000);
  for(const[k,low,high]of[['heading',-1e6,1e6],['pitch',-.31,.31],['bank',-.17,.17],['phase',0,TAU],['speed',0,500],['stateTime',0,1e9],['memory',0,10],['orbitAngle',-1e9,1e9],['patrolIndex',0,3]])a[k]=bounded(raw,k,low,high);
  if(!Number.isInteger(a.patrolIndex)||![1,-1].includes(raw.orbitSign))invalid('patrol');a.orbitSign=raw.orbitSign;
  Object.assign(a,{bitePhase:0,biteTime:0,noticedPlayer:false});return a;
 });
 if(!actors.length&&state.retreatRemaining)invalid('retreat without actor');
 if(actors.length&&!state.inside&&!state.retreatRemaining)invalid('inactive visit retains an actor');
 if(actors.some(a=>a.mode==='retreating')&&!state.retreatRemaining)invalid('retreat timer');
 return{...state,actors};
}
export function snapshotOceanHunters(world){
 return validateOceanHunters({... (world.oceanHunterState??initialState()),actors:world.oceanHunters??[]});
}
export function restoreOceanHunters(world,value){
 const valid=validateOceanHunters(value);
 if(!valid){const random=internals(world).random;initializeOceanHunters(world,{random});return false;}
 const {actors,...state}=valid;world.oceanHunterState=state;world.oceanHunters=actors;
 const r=internals(world);r.accumulator=0;r.retry=0;r.lastPlayer=null;return true;
}
