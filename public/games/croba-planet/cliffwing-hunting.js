import {cliffwingScale} from './cliffwing-lifecycle.js';
import {rememberPreyHome,releaseHeldPrey,unavailablePrey} from './squid-feeding.js';
import {removePenguinOffspring} from './penguin-lifecycle.js';

export const CLIFFWING_HUNT_RANGE=20000; // Eight hundred metres between coast and ice colonies.
export const CLIFFWING_MEAL_SECONDS=8;
export const CLIFFWING_HUNT_REST_SECONDS=125;
export const CLIFFWING_PREY_RESPAWN_SECONDS=75;
const states=new WeakMap(),waterStates=new Set(['diving','swimming','surfacing','landing']);
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const owner=actor=>`cliffwing:${actor.id}`;
const point=p=>({x:p.x,y:p.y,z:p.z});
const adult=actor=>finite(actor)&&actor.growth===1&&!unavailablePrey(actor)&&!actor.travelling;

/** Render-local metres (+Z forward, +Y up) to simulation coordinates. */
function localPoint(actor,x,y,z){
 const bank=actor.bank??0,pitch=actor.pitch??0,heading=actor.heading??0,scale=25*cliffwingScale(actor);
 const bx=x*Math.cos(bank)-y*Math.sin(bank),by=x*Math.sin(bank)+y*Math.cos(bank);
 const py=by*Math.cos(pitch)+z*Math.sin(pitch),pz=-by*Math.sin(pitch)+z*Math.cos(pitch);
 return{x:actor.x+(bx*Math.sin(heading)+pz*Math.cos(heading))*scale,
  y:actor.y+(-bx*Math.cos(heading)+pz*Math.sin(heading))*scale,z:actor.z+py*scale};
}

/** Matches CLIFFWING_TALON_GRIP in the model; no renderer dependency in AI. */
export const cliffwingGripPosition=actor=>localPoint(actor,0,-.81,-1.60);

function clearTarget(actor){
 delete actor.huntTarget;delete actor.huntPreyId;delete actor.huntPhase;
 if(actor.mode==='swoop'||actor.mode==='carry')actor.mode='flap';
}
function finish(world,state,hunt,consumed=false){
 if(consumed&&hunt.prey.squidHeldBy===hunt.owner){
  delete hunt.prey.squidHeldBy;
  if(!hunt.prey.offspringId||!removePenguinOffspring(world,hunt.prey.id))hunt.prey.squidRespawnIn=CLIFFWING_PREY_RESPAWN_SECONDS;
 }else releaseHeldPrey(world,hunt.prey,hunt.owner);
 state.claims.delete(hunt.prey);state.hunts.delete(hunt.leader);
 for(const actor of hunt.pair){clearTarget(actor);state.cooldowns.set(actor,consumed?CLIFFWING_HUNT_REST_SECONDS:12);}
}
function stateFor(world){
 let state=states.get(world);
 if(!state||state.population!==world.cliffwings){
  if(state)for(const hunt of state.hunts.values())finish(world,state,hunt);
  state={population:world.cliffwings,hunts:new Map(),claims:new Map(),cooldowns:new Map(),scans:new Map()};states.set(world,state);
 }
 return state;
}
function preyGroups(world){
 return[...(world.penguins??[]).map(animal=>({animal,kind:'bird'})),
  ...(world.hogwongs??[]).map(animal=>({animal,kind:'hogwong'})),
  ...(world.wildlifeYoung??[]).filter(a=>a.species==='hogwong').map(animal=>({animal,kind:'hogwong'}))];
}
function choosePrey(world,state,leader){
 let result=null,best=CLIFFWING_HUNT_RANGE;
 for(const entry of preyGroups(world)){
  const prey=entry.animal;
  if(!finite(prey)||unavailablePrey(prey)||state.claims.has(prey)||prey.lifecycleCourting||waterStates.has(prey.state)
   ||Number.isFinite(prey.growth)&&prey.growth<1||prey.lifecycleScale<1)continue;
  const gap=distance(leader,prey);if(gap>=best)continue;
  result=entry;best=gap;
 }
 return result;
}
function preyOffset(hunt){
 const prey=hunt.prey,scale=Number.isFinite(prey.lifecycleScale)?prey.lifecycleScale:1;
 return(hunt.kind==='hogwong'?1.05:.9)*25*scale;
}
function targetPair(hunt,target,mode){
 for(const [index,actor]of hunt.pair.entries()){
  const side=index?100:0;
  actor.huntTarget={x:target.x-Math.sin(hunt.leader.heading)*side,y:target.y+Math.cos(hunt.leader.heading)*side,z:target.z+(index?80:0)};
  actor.mode=mode;actor.huntPreyId=hunt.prey.id;actor.huntPhase=hunt.held?'carrying':'pursuing';
 }
}

/** Bounded pairs share one prey claim. Perception runs once per second;
 * flight owns movement and the post-flight hook attaches the visible catch.
 * Young remain at nests, the explorer is never eligible, and old-age deaths
 * or competing predators safely interrupt a hunt. */
export function updateCliffwingHunting(world,dt){
 if(!Number.isFinite(dt)||dt<=0)return;
 const delta=Math.min(.05,dt),state=stateFor(world),population=world.cliffwings??[];
 for(const [actor,left]of state.cooldowns){
  if(!population.includes(actor))state.cooldowns.delete(actor);else state.cooldowns.set(actor,Math.max(0,left-delta));
 }
 for(const actor of state.scans.keys())if(!population.includes(actor))state.scans.delete(actor);
 for(const hunt of state.hunts.values()){
  hunt.age+=delta;
  if(hunt.pair.some(actor=>!population.includes(actor)||!adult(actor))||!finite(hunt.prey)||hunt.prey.lifecycleInactive
   ||hunt.prey.squidRespawnIn>0||hunt.prey.squidHeldBy&&hunt.prey.squidHeldBy!==hunt.owner
   ||hunt.held&&hunt.prey.squidHeldBy!==hunt.owner||hunt.age>70){finish(world,state,hunt);continue;}
  if(hunt.held){
   hunt.meal+=delta;
   targetPair(hunt,hunt.escape,'carry');
   if(hunt.meal>=CLIFFWING_MEAL_SECONDS)finish(world,state,hunt,true);
   continue;
  }
  const heading=hunt.leader.heading,offset=40*cliffwingScale(hunt.leader);
  targetPair(hunt,{x:hunt.prey.x+Math.cos(heading)*offset,y:hunt.prey.y+Math.sin(heading)*offset,
   z:hunt.prey.z+preyOffset(hunt)+.81*25*cliffwingScale(hunt.leader)},'swoop');
  const grip=cliffwingGripPosition(hunt.leader),back={...point(hunt.prey),z:hunt.prey.z+preyOffset(hunt)};
  if(distance(grip,back)>30)continue;
  rememberPreyHome(world,hunt.prey);hunt.prey.squidHeldBy=hunt.owner;hunt.held=true;hunt.meal=0;
  hunt.escape={x:hunt.leader.x+Math.cos(heading)*600,y:hunt.leader.y+Math.sin(heading)*600,z:hunt.leader.z+250};
  targetPair(hunt,hunt.escape,'carry');
 }
 for(const nest of world.cliffwingNests??[]){
  const pair=nest.pairIds.map(id=>population.find(actor=>actor.id===id));
  if(pair.length!==2||pair.some(actor=>!adult(actor)))continue;
  const leader=pair[0];if(state.hunts.has(leader)||pair.some(actor=>actor.huntTarget))continue;
  if(!state.cooldowns.has(leader))state.cooldowns.set(leader,24+Number(nest.siteId?.split('-').at(-1)??0)*13);
  if(state.cooldowns.get(leader)>0)continue;
  const scan=(state.scans.get(leader)??0)-delta;state.scans.set(leader,scan);if(scan>0)continue;state.scans.set(leader,1);
  const entry=choosePrey(world,state,leader);if(!entry)continue;
  const hunt={leader,pair,prey:entry.animal,kind:entry.kind,owner:owner(leader),age:0,held:false,meal:0};
  state.claims.set(hunt.prey,leader);state.hunts.set(leader,hunt);
 }
}

/** Apply after flight so carried feet and bodies follow this frame's talons. */
export function syncCliffwingCarriedPrey(world){
 const state=states.get(world);if(!state)return;
 for(const hunt of state.hunts.values())if(hunt.held&&hunt.prey.squidHeldBy===hunt.owner){
  const grip=cliffwingGripPosition(hunt.leader),mouth=localPoint(hunt.leader,0,-.12,2.8);
  const progress=Math.max(0,Math.min(1,(hunt.meal-5)/3));
  Object.assign(hunt.prey,{x:grip.x+(mouth.x-grip.x)*progress,y:grip.y+(mouth.y-grip.y)*progress,
   z:grip.z+(mouth.z-grip.z)*progress-preyOffset(hunt),heading:hunt.leader.heading,
   pitch:0,roll:0,speed:0,nestCrouch:0,peckProgress:0});
  delete hunt.prey.feetSurfaceZ;
 }
}
