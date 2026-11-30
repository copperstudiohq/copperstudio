import {PREPARED_CLIFFWING_SITES,LEGACY_CLIFFWING_ANCHORS} from './cliffwing-data.js';

export const CLIFFWING_LENGTH_METERS=7;
export const CLIFFWING_MAX_POPULATION=30;
export const CLIFFWING_INCUBATION_SECONDS=90;
export const CLIFFWING_GROWTH_SECONDS=150;
export const CLIFFWING_RETIRE_SECONDS=900;
export const CLIFFWING_PERCH_METERS=.87;
const clamp=n=>Math.max(0,Math.min(1,n));
export const cliffwingScale=actor=>.25+.75*clamp(Number.isFinite(actor?.growth)?actor.growth:1);
const siteAt=id=>PREPARED_CLIFFWING_SITES.find(site=>site.id===id);
const poolId=id=>typeof id==='string'&&/^cliffwing-(?:[0-9]|[12][0-9])$/.test(id);
const familyKey=nest=>`${nest.id}:${nest.generation}`;

function makeNest(site,pairIds,generation){
 const id=`cliffwing-nest-${site.index}`;
 return{id,siteId:site.id,x:site.x,y:site.y,z:site.z,heading:Math.atan2(site.inwardY,site.inwardX),
  normalX:site.normalX,normalY:site.normalY,normalZ:site.normalZ,pairIds,generation,
  eggs:[0,1].map(index=>({id:`${id}-egg-${index}`,age:0,hatched:false,youngId:null}))};
}
function makeActor(id,site,member,nest,grown=false){
 const growth=grown?1:0,scale=.25+.75*growth;
 return{id,siteId:site.id,member,sex:member?'male':'female',generation:grown?0:nest.generation,
  birthFamilyId:grown?`prepared-${site.index}-${member}`:familyKey(nest),pairId:grown?nest.id:null,nestId:nest.id,
  age:grown?CLIFFWING_GROWTH_SECONDS:0,adultAge:0,growth,flightTime:site.index*7+member*2,
  x:site.x+(member?12:-12),y:site.y,z:site.z+CLIFFWING_PERCH_METERS*scale*25,
  heading:Math.atan2(site.inwardY,site.inwardX),pitch:0,bank:0,flapPhase:member*Math.PI,
  mode:'perched',perchBlend:1,speed:0,travelling:false,clearanceFloor:site.z,clearanceIn:0,lengthMeters:CLIFFWING_LENGTH_METERS};
}

function formPairs(world){
 if(world.cliffwingNests.length>=PREPARED_CLIFFWING_SITES.length)return;
 const males=world.cliffwings.filter(a=>!a.pairId&&a.growth===1&&a.sex==='male');
 const females=world.cliffwings.filter(a=>!a.pairId&&a.growth===1&&a.sex==='female');
 const matches=new Int16Array(females.length).fill(-1),seen=new Uint8Array(females.length);
 // Small maximum matching avoids stranding the final brother/sister after
 // otherwise-valid greedy pair choices. At most fifteen of each sex exist.
 const match=male=>{
  for(let female=0;female<females.length;female++){
   if(seen[female]||females[female].birthFamilyId===males[male].birthFamilyId)continue;
   seen[female]=1;
   if(matches[female]<0||match(matches[female])){matches[female]=male;return true;}
  }
  return false;
 };
 for(let male=0;male<males.length;male++){seen.fill(0);match(male);}
 let nextFemale=0;
 for(const site of PREPARED_CLIFFWING_SITES){
  if(world.cliffwingNests.some(nest=>nest.siteId===site.id))continue;
  while(nextFemale<females.length&&matches[nextFemale]<0)nextFemale++;
  if(nextFemale===females.length)break;
  const female=females[nextFemale],male=males[matches[nextFemale++]];
  const nest=makeNest(site,[female.id,male.id],++world.cliffwingGeneration);world.cliffwingNests.push(nest);
  for(const [member,actor]of [female,male].entries()){
   actor.member=member;actor.pairId=actor.nestId=nest.id;actor.siteId=site.id;actor.travelling=true;
  }
 }
}

/** Called by the AI initializer before it applies the authored flight poses. */
export function initializeCliffwingPopulation(world){
 world.cliffwings=[];world.cliffwingNests=[];world.cliffwingGeneration=1;
 for(let index=0;index<5;index++){
  const site=PREPARED_CLIFFWING_SITES[index],ids=[`cliffwing-${index*2}`,`cliffwing-${index*2+1}`],nest=makeNest(site,ids,1);
  world.cliffwingNests.push(nest);
  world.cliffwings.push(makeActor(ids[0],site,0,nest,true),makeActor(ids[1],site,1,nest,true));
 }
 return world.cliffwings;
}

/** Bounded ambient families. One clutch per occupancy lets the young claim
 * new sites before the initial pairs consume the population budget. Older
 * pairs die of old age, making those same authored ledges reusable. */
export function updateCliffwingLifecycle(world,delta){
 if(!Number.isFinite(delta)||delta<=0)return;
 let changed=false;
 for(const actor of world.cliffwings){
  const wasYoung=actor.growth<1;actor.age+=delta;actor.growth=clamp(actor.age/CLIFFWING_GROWTH_SECONDS);
  if(actor.growth===1){actor.adultAge+=delta;if(wasYoung){actor.nestId=null;changed=true;}}
 }
 for(let index=world.cliffwingNests.length-1;index>=0;index--){
  const nest=world.cliffwingNests[index];
  if(!nest.pairIds.some(id=>world.cliffwings.find(actor=>actor.id===id)?.adultAge>=CLIFFWING_RETIRE_SECONDS))continue;
  for(let actorIndex=world.cliffwings.length-1;actorIndex>=0;actorIndex--)
   if(nest.pairIds.includes(world.cliffwings[actorIndex].id))world.cliffwings.splice(actorIndex,1);
  world.cliffwingNests.splice(index,1);changed=true;
 }
 // Mature singles waiting for a site have the same finite adult lifespan.
 for(let index=world.cliffwings.length-1;index>=0;index--)
  if(!world.cliffwings[index].pairId&&world.cliffwings[index].adultAge>=CLIFFWING_RETIRE_SECONDS){world.cliffwings.splice(index,1);changed=true;}
 for(const nest of world.cliffwingNests){
  if(nest.pairIds.some(id=>world.cliffwings.find(actor=>actor.id===id)?.travelling))continue;
  for(let eggIndex=0;eggIndex<2;eggIndex++){
   const egg=nest.eggs[eggIndex];if(egg.hatched)continue;
   egg.age=Math.min(CLIFFWING_INCUBATION_SECONDS,egg.age+delta);
   if(egg.age<CLIFFWING_INCUBATION_SECONDS||world.cliffwings.length>=CLIFFWING_MAX_POPULATION)continue;
   let slot=0;while(world.cliffwings.some(actor=>actor.id===`cliffwing-${slot}`))slot++;
   const actor=makeActor(`cliffwing-${slot}`,siteAt(nest.siteId),eggIndex,nest);
   world.cliffwings.push(actor);egg.hatched=true;egg.youngId=actor.id;
  }
 }
 if(changed)formPairs(world);
}

const invalid=message=>{throw new TypeError(`Invalid Cliffwing snapshot: ${message}.`);};
function number(record,key,minimum=-Infinity,maximum=Infinity){
 const value=record?.[key];if(!Number.isFinite(value)||value<minimum||value>maximum)invalid(key);return value;
}
function integer(record,key,minimum,maximum){const value=number(record,key,minimum,maximum);if(!Number.isInteger(value))invalid(key);return value;}

/** Validate and return a detached canonical copy before a save mutates a world.
 * Missing state is the legacy-save path; the prepared initial population stays.
 */
export function validateCliffwings(snapshot){
 if(snapshot===undefined)return undefined;
 if(!snapshot||snapshot.version!==1||!Array.isArray(snapshot.actors)||snapshot.actors.length>30
  ||!Array.isArray(snapshot.nests)||snapshot.nests.length>10)invalid('version or population capacity');
 const generation=integer(snapshot,'generation',1,1e9),actors=[],nests=[],ids=new Set(),siteIds=new Set(),movedSites=new Set();
 for(const raw of snapshot.actors){
  if(!raw||!poolId(raw.id)||ids.has(raw.id)||!siteAt(raw.siteId))invalid('actor identity');ids.add(raw.id);
  if(!['male','female'].includes(raw.sex)||!['flap','glide','perched'].includes(raw.mode)||typeof raw.travelling!=='boolean')invalid('actor pose');
  if(typeof raw.birthFamilyId!=='string'||!/^(?:prepared-[0-9]-[01]|cliffwing-nest-[0-9]:[0-9]+)$/.test(raw.birthFamilyId))invalid('birth family');
  const actor={id:raw.id,siteId:raw.siteId,sex:raw.sex,mode:raw.mode,travelling:raw.travelling,birthFamilyId:raw.birthFamilyId,
   pairId:raw.pairId,nestId:raw.nestId,member:integer(raw,'member',0,1),generation:integer(raw,'generation',0,generation),
   age:number(raw,'age',0,1e12),adultAge:number(raw,'adultAge',0,1e12),growth:number(raw,'growth',0,1),
   flightTime:number(raw,'flightTime',0,1e12),heading:number(raw,'heading'),pitch:number(raw,'pitch',-Math.PI,Math.PI),
   bank:number(raw,'bank',-Math.PI,Math.PI),flapPhase:number(raw,'flapPhase'),speed:number(raw,'speed',0,2500),
   clearanceFloor:number(raw,'clearanceFloor',-10000,10000),clearanceIn:number(raw,'clearanceIn',0,.5),
   perchBlend:number(raw,'perchBlend',0,1),x:number(raw,'x',-10000,20000),y:number(raw,'y',-25000,10000),z:number(raw,'z',-100,5000),lengthMeters:7};
  if(raw.lengthMeters!==7||Math.abs(actor.growth-clamp(actor.age/150))>1e-6||actor.adultAge>actor.age)invalid('actor growth');
  if(actor.pairId!==null&&typeof actor.pairId!=='string'||actor.nestId!==null&&typeof actor.nestId!=='string')invalid('actor nest reference');
  actors.push(actor);
 }
 for(const raw of snapshot.nests){
  const site=siteAt(raw?.siteId);if(!site||siteIds.has(site.id)||raw.id!==`cliffwing-nest-${site.index}`)invalid('nest identity');siteIds.add(site.id);
  const keys=['x','y','z','normalX','normalY','normalZ'],anchor={};
  for(const key of keys)anchor[key]=number(raw,key);
  if(!keys.every(key=>Math.abs(anchor[key]-site[key])<=1e-6)){
   const previous=LEGACY_CLIFFWING_ANCHORS[site.id];
   if(!previous||!keys.every(key=>Math.abs(anchor[key]-(previous[key]??site[key]))<=1e-6))invalid('fixed nest anchor');
   movedSites.add(site.id);
  }
  if(Math.abs(number(raw,'heading')-Math.atan2(site.inwardY,site.inwardX))>1e-6)invalid('nest heading');
  if(!Array.isArray(raw.pairIds)||raw.pairIds.length!==2||raw.pairIds[0]===raw.pairIds[1]||!Array.isArray(raw.eggs)||raw.eggs.length!==2)invalid('pair or clutch');
  const nest=makeNest(site,[...raw.pairIds],integer(raw,'generation',1,generation));
  nest.eggs=raw.eggs.map((egg,index)=>{
   if(egg?.id!==`${nest.id}-egg-${index}`||typeof egg.hatched!=='boolean'||egg.youngId!==null&&!poolId(egg.youngId))invalid('egg identity');
   const age=number(egg,'age',0,90);if(egg.hatched&&(age<90||!egg.youngId))invalid('hatched egg');
   return{id:egg.id,age,hatched:egg.hatched,youngId:egg.youngId};
  });
  const pair=nest.pairIds.map(id=>actors.find(actor=>actor.id===id));
  if(pair.some(actor=>!actor||actor.pairId!==nest.id||actor.nestId!==nest.id||actor.siteId!==site.id||actor.growth!==1)
   ||pair[0].sex===pair[1].sex||pair[0].birthFamilyId===pair[1].birthFamilyId)invalid('paired actor references');
  nests.push(nest);
 }
 for(const actor of actors){
  if(actor.pairId!==null&&!nests.some(nest=>nest.id===actor.pairId&&nest.pairIds.includes(actor.id)))invalid('missing pair');
  if(actor.growth<1&&!nests.some(nest=>familyKey(nest)===actor.birthFamilyId&&nest.id===actor.nestId))invalid('young birth nest');
  if(!movedSites.has(actor.siteId))continue;
  const site=siteAt(actor.siteId),previous=LEGACY_CLIFFWING_ANCHORS[site.id],rise=site.z-previous.z;
  actor.z=Math.min(5000,actor.z+rise);actor.clearanceFloor=Math.min(10000,actor.clearanceFloor+rise);
  if(actor.mode==='perched'&&Math.hypot(actor.x-site.x,actor.y-site.y)<100){
   const offset=CLIFFWING_PERCH_METERS*cliffwingScale(actor)*25;
   const px=actor.x-site.x-previous.normalX*offset,py=actor.y-site.y-previous.normalY*offset;
   actor.x=site.x+px+site.normalX*offset;actor.y=site.y+py+site.normalY*offset;
   actor.z=site.z-(site.normalX*px+site.normalY*py)/site.normalZ+site.normalZ*offset;
   actor.pitch=Math.atan2(-site.normalX*Math.cos(actor.heading)-site.normalY*Math.sin(actor.heading),site.normalZ);
   actor.bank=-Math.atan2(site.normalX*Math.sin(actor.heading)-site.normalY*Math.cos(actor.heading),site.normalZ);
  }
 }
 return{version:1,generation,actors,nests};
}

export function snapshotCliffwings(world){
 const actors=world.cliffwings.map(actor=>({...actor,mode:actor.mode==='swoop'||actor.mode==='carry'?'flap':actor.mode}));
 return validateCliffwings({version:1,generation:world.cliffwingGeneration,actors,nests:world.cliffwingNests});
}
export function restoreCliffwings(world,snapshot){
 const state=validateCliffwings(snapshot);if(!state)return false;
 world.cliffwings=state.actors;world.cliffwingNests=state.nests;world.cliffwingGeneration=state.generation;return true;
}
