import {WATER_LEVEL} from './terrain.js';
import {highestIceAt,getIceSurfaceHeight} from './ice-surface.js';
import {getForestHeight} from './forest-terrain.js';
import {getOrangeCliffSurface} from './orange-cliff-surface.js';
import {isInsidePerimeter,closestPerimeterPoint} from './world-perimeter.js';
import {PREPARED_CLIFFWING_SITES} from './cliffwing-data.js';
import {initializeCliffwingPopulation,updateCliffwingLifecycle,cliffwingScale,CLIFFWING_PERCH_METERS} from './cliffwing-lifecycle.js';
import {updateCliffwingHunting,syncCliffwingCarriedPrey} from './cliffwing-hunting.js';
export {cliffwingScale,CLIFFWING_LENGTH_METERS,CLIFFWING_MAX_POPULATION} from './cliffwing-lifecycle.js';
export {PREPARED_CLIFFWING_SITES} from './cliffwing-data.js';

const TAU=Math.PI*2,CLEARANCE=300,RADIUS=160;
const clamp=(n,low,high)=>Math.max(low,Math.min(high,n));
const smooth=n=>{const t=clamp(n,0,1);return t*t*(3-2*t);};

function ground(world,x,y){
 const ice=highestIceAt(world.platforms??[],x,y),cliff=getOrangeCliffSurface(x,y,world.borders??[]);
 return Math.max(WATER_LEVEL,ice?getIceSurfaceHeight(ice,x,y):-Infinity,
  getForestHeight(world,x,y)??-Infinity,cliff?.z??-Infinity);
}
function sampleClearance(world,x,y,heading){
 let maximum=ground(world,x,y);
 for(let side=-1;side<=1;side+=2){
  maximum=Math.max(maximum,ground(world,x+side*RADIUS,y),ground(world,x,y+side*RADIUS));
 }
 // A forty-metre lookahead lets the air corridor rise before a cliff face.
 maximum=Math.max(maximum,ground(world,x+Math.cos(heading)*1000,y+Math.sin(heading)*1000));
 return maximum;
}

function pose(world,actor,delta,initial=false){
 const site=PREPARED_CLIFFWING_SITES.find(entry=>entry.id===actor.siteId),scale=cliffwingScale(actor);
 const clock=actor.flightTime,angle=clock*TAU/36+site.index*.7+actor.member*.34;
 const tx=-site.inwardY,ty=site.inwardX,cos=Math.cos(angle),sin=Math.sin(angle);
 let x=site.x+site.inwardX*(1100+sin*550)+tx*cos*850;
 let y=site.y+site.inwardY*(1100+sin*550)+ty*cos*850;
 let z=site.z+500+25*Math.sin(angle*2),blend=0;
 const nest=world.cliffwingNests.find(entry=>entry.id===actor.nestId);
 const visit=(clock+actor.member*30)%60;
 if(actor.growth<1)blend=1;
 else if(actor.pairId&&!actor.travelling&&Math.hypot(actor.x-site.x,actor.y-site.y)<2600&&visit<12)blend=smooth(visit/5)*(1-smooth((visit-7)/5));
 if(blend>0&&nest){
  const heading=nest.heading,side=(actor.member?1:-1)*16;
  const px=Math.sin(heading)*side,py=-Math.cos(heading)*side,offset=CLIFFWING_PERCH_METERS*scale*25;
  const nx=site.x+px+site.normalX*offset,ny=site.y+py+site.normalY*offset;
  const nz=site.z-(site.normalX*px+site.normalY*py)/site.normalZ+site.normalZ*offset;
  x+=(nx-x)*blend;y+=(ny-y)*blend;z+=(nz-z)*blend;
 }
 const hunting=actor.huntTarget&&[actor.huntTarget.x,actor.huntTarget.y,actor.huntTarget.z].every(Number.isFinite);
 if(hunting){x=actor.huntTarget.x;y=actor.huntTarget.y;z=actor.huntTarget.z;blend=0;}
 const dx=x-actor.x,dy=y-actor.y,distance=Math.hypot(dx,dy),maximum=actor.travelling?400:700;
 // Build airspeed gradually and brake into a nest instead of changing from
 // a stationary visit to full-speed pursuit in a single simulation frame.
 const desired=Math.min(maximum,distance*3),incoming=clamp(actor.speed??180,0,maximum);
 const airspeed=incoming+clamp(desired-incoming,-420*delta,260*delta),limit=airspeed*delta;
 let nextX=initial?x:actor.x+dx*(distance>limit?limit/(distance||1):1);
 let nextY=initial?y:actor.y+dy*(distance>limit?limit/(distance||1):1);
 if(!initial&&blend===1&&distance<1){nextX=x;nextY=y;}
 if(!isInsidePerimeter('main',nextX,nextY,RADIUS)){
  const inside=closestPerimeterPoint('main',nextX,nextY,RADIUS);nextX=inside.x;nextY=inside.y;
 }
 const movedX=nextX-actor.x,movedY=nextY-actor.y,horizontal=Math.hypot(movedX,movedY);
 const heading=horizontal>.001?Math.atan2(movedY,movedX):actor.heading;
 actor.clearanceIn=Math.max(0,actor.clearanceIn-delta);
 if(initial||blend<.98&&actor.clearanceIn<=0){actor.clearanceFloor=sampleClearance(world,nextX,nextY,heading);actor.clearanceIn=.5;}
 // Nest landings use their exact authored plane. Hunting can reach ground
 // prey with its rear talons; ordinary cruising keeps twelve metres clear.
 if(blend<.98)z=Math.max(z,(hunting?ground(world,nextX,nextY):actor.clearanceFloor)+(hunting?CLIFFWING_PERCH_METERS*25:CLEARANCE*(1-blend)));
 const nextZ=initial||blend===1&&Math.abs(z-actor.z)<1?z:actor.z+clamp(z-actor.z,-180*delta,180*delta);
 const movedZ=nextZ-actor.z,travelled=Math.hypot(movedX,movedY,movedZ);
 const turn=Math.atan2(Math.sin(heading-actor.heading),Math.cos(heading-actor.heading));
 actor.x=nextX;actor.y=nextY;actor.z=nextZ;actor.speed=initial?180:travelled/Math.max(delta,1e-6);
 const turnStep=clamp(turn*(1-Math.exp(-delta*5)),-1.8*delta,1.8*delta);
 actor.heading=initial?Math.atan2(site.inwardY*cos*550-ty*sin*850,site.inwardX*cos*550-tx*sin*850):actor.heading+turnStep;
 const climb=initial?0:Math.atan2(movedZ,Math.max(1,horizontal));
 const flare=!hunting?blend*(1-blend)*.32:0;
 actor.pitch+=(clamp(climb+flare,-.50,.50)-actor.pitch)*(1-Math.exp(-delta*4));
 actor.bank+=(clamp(-turnStep/Math.max(delta,1e-6)*.20,-.44,.44)-actor.bank)*(1-Math.exp(-delta*3));
 actor.perchBlend=blend;actor.flapPhase=(clock*5.5+actor.member*1.2)%TAU;
 const settled=blend===1&&Math.hypot(actor.x-x,actor.y-y,actor.z-z)<1e-6;
 if(!hunting)actor.mode=settled?'perched':clock%12<3.2?'flap':'glide';
 if(blend>.75&&nest&&!hunting){
  const contact=smooth((blend-.75)/.25)*(1-smooth(Math.hypot(nextX-x,nextY-y,nextZ-z)/120));
  const pitch=Math.atan2(-site.normalX*Math.cos(actor.heading)-site.normalY*Math.sin(actor.heading),site.normalZ);
  const bank=-Math.atan2(site.normalX*Math.sin(actor.heading)-site.normalY*Math.cos(actor.heading),site.normalZ);
  actor.pitch+=(pitch-actor.pitch)*contact;actor.bank+=(bank-actor.bank)*contact;
 }
 if(actor.mode==='perched'&&nest){
  // Keep the arrival heading: forcing the nest's nominal direction here
  // would turn an adult through half a circle at the instant its claws land.
  actor.pitch=Math.atan2(-site.normalX*Math.cos(actor.heading)-site.normalY*Math.sin(actor.heading),site.normalZ);
  actor.bank=-Math.atan2(site.normalX*Math.sin(actor.heading)-site.normalY*Math.cos(actor.heading),site.normalZ);
  // Fully landed young/parents remain attached to the real nest floor.
  actor.speed=0;
 }
 if(actor.travelling&&!hunting&&distance<200)actor.travelling=false;
}

/** Fixed initial ten adults, five unrelated pairs and ten incubating eggs. */
export function initializeCliffwings(world){
 initializeCliffwingPopulation(world);for(const actor of world.cliffwings)pose(world,actor,0,true);return world.cliffwings;
}

/** Simulation only: renderer visibility and reduced motion never suspend it. */
export function updateCliffwings(world,dt){
 if(!Number.isFinite(dt)||dt<=0)return;
 if(!Array.isArray(world.cliffwings)||!Array.isArray(world.cliffwingNests))initializeCliffwings(world);
 const delta=Math.min(.05,dt);updateCliffwingLifecycle(world,delta);updateCliffwingHunting(world,delta);
 for(const actor of world.cliffwings){actor.flightTime+=delta;pose(world,actor,delta);}
 syncCliffwingCarriedPrey(world);
}
