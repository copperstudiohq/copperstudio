import {BLUE_OCEAN_START_X,WORLD_BOUNDS,WATER_LEVEL} from './terrain.js';
import {getSeabedHeight} from './seabed.js';
import {getSquidOrientation} from './squid-frame.js';

export const SQUID_SEABED_PATROL_SPEED=55;
export const SQUID_SEABED_HUNT_SPEED=75;
export const SQUID_SEABED_STEP_SECONDS=2.8;
export const SQUID_SEABED_STANCE_SECONDS=2;
export const SQUID_PATROL_SWIM_CYCLE=80;
export const SQUID_PATROL_SWIM_SECONDS=40;
export const SQUID_PATROL_WALK_SECONDS=SQUID_PATROL_SWIM_CYCLE-SQUID_PATROL_SWIM_SECONDS;
const SWIM_RISE_SECONDS=4,SWIM_DESCENT_SECONDS=16,SWIM_LANDING_SECONDS=8;
const ROUTE=[[.82,.12],[.2,.82],[-.72,.42],[-.76,-.38],[-.1,-.82],[.72,-.5]];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};

/** Equal calm walking/swimming patrol windows need no player sighting. A long
 * descent finishes inside the swimming window, avoiding an extra return lag
 * that would turn a nominal 50/50 schedule into mostly swimming. */
export function squidSeabedSwimPhase(squid,time){
 const phase=(time+(squid.seed??0)%13)%SQUID_PATROL_SWIM_CYCLE;
 const elapsed=phase-SQUID_PATROL_WALK_SECONDS,active=elapsed>=0&&elapsed<SQUID_PATROL_SWIM_SECONDS;
 const descentStart=SQUID_PATROL_SWIM_SECONDS-SWIM_DESCENT_SECONDS-SWIM_LANDING_SECONDS;
 return{active,elapsed,weight:active?smooth(elapsed/SWIM_RISE_SECONDS)*(1-smooth((elapsed-descentStart)/SWIM_DESCENT_SECONDS)):0};
}

export function squidSeabedTravelGoal(squid,brain,time){
 const goal=brain.goal?{...brain.goal}:squidSeabedPatrolGoal(squid,brain),swim=squidSeabedSwimPhase(squid,time);
 goal.z=getSquidSeabedHeight(squid,goal.x,goal.y)+swim.weight*320;
 return goal;
}

/** Probe under the whole head, not just its centre, while leaving bent arms
 * enough reach for a broad, grounded stance on the real terrain. */
export function getSquidSeabedHeight(squid,x=squid.x,y=squid.y){
 const radius=squid.headRadius??100,reach=squid.armLength??605;
 let floor=-Infinity;
 for(const [dx,dy]of[[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius]])
  floor=Math.max(floor,getSeabedHeight(x+dx,y+dy));
 return Math.min(WATER_LEVEL-radius*1.7-5,floor+Math.max(radius*2.15,reach*.62+radius*.70));
}

/** Six fixed, asymmetric territory legs replace the old five-metre hover.
 * Waypoint progress lives in the existing transient brain, not in map data. */
export function squidSeabedPatrolGoal(squid,brain){
 brain.bottomWaypoint??=(squid.seed??0)%ROUTE.length;
 const margin=(squid.headRadius??100)*1.7+25;
 const at=index=>{
  const [dx,dy]=ROUTE[index],x=clamp(squid.homeX+dx*850,BLUE_OCEAN_START_X+margin,WORLD_BOUNDS.maxX-margin);
  const y=clamp(squid.homeY+dy*850,WORLD_BOUNDS.minY+margin,WORLD_BOUNDS.maxY-margin);
  return{x,y,z:getSquidSeabedHeight(squid,x,y)};
 };
 let goal=at(brain.bottomWaypoint);
 if(Math.hypot(squid.x-goal.x,squid.y-goal.y)<70){
  brain.bottomWaypoint=(brain.bottomWaypoint+1)%ROUTE.length;goal=at(brain.bottomWaypoint);
 }
 return goal;
}

/** Two seconds planted, then a short raised recovery. Four paired phase
 * offsets keep support on the ground while other arms reach ahead. */
export function squidSeabedFootPhase(index,time){
 const phase=((time+index%4*SQUID_SEABED_STEP_SECONDS/4)%SQUID_SEABED_STEP_SECONDS+SQUID_SEABED_STEP_SECONDS)%SQUID_SEABED_STEP_SECONDS;
 return{planted:phase<SQUID_SEABED_STANCE_SECONDS,
  remaining:Math.max(0,SQUID_SEABED_STANCE_SECONDS-phase),
  swing:clamp((phase-SQUID_SEABED_STANCE_SECONDS)/(SQUID_SEABED_STEP_SECONDS-SQUID_SEABED_STANCE_SECONDS),0,1)};
}

export function squidSeabedFootTarget(squid,root,index,time){
 const q=getSquidOrientation(squid),heading=Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.x*q.x+q.y*q.y));
 const dx=root.x-squid.x,dy=root.y-squid.y,length=Math.hypot(dx,dy)||1;
 const spread=(squid.headRadius??100)+(squid.armLength??605)*.32;
 const phase=squidSeabedFootPhase(index,time),lead=85+(phase.planted?0:phase.swing*50);
 const x=squid.x+dx/length*spread+Math.sin(heading)*lead;
 const y=squid.y+dy/length*spread+Math.cos(heading)*lead;
 const clearance=(squid.armRadius??18)*.84**8+(squid.clawLength??24)*1.55+.05;
 return{x,y,z:getSeabedHeight(x,y)+clearance+(phase.planted?0:Math.sin(Math.PI*phase.swing)*65),phase};
}

/** Far-away adults still patrol, but update their head and simple limb pose
 * four times per second instead of running the full contact solver unseen. */
export function advanceFarSquidPatrol(squid,brain,dt,time=0){
 brain.farPatrolClock=(brain.farPatrolClock??0)+dt;
 if(brain.farPatrolClock<.25)return false;
 const elapsed=brain.farPatrolClock;brain.farPatrolClock=0;
 const goal=squidSeabedTravelGoal(squid,brain,time),dx=goal.x-squid.x,dy=goal.y-squid.y,dz=goal.z-squid.z;
 const length=Math.hypot(dx,dy,dz),step=Math.min(1,SQUID_SEABED_PATROL_SPEED*elapsed/(length||1));
 squid.px=squid.x;squid.py=squid.y;squid.pz=squid.z;
 squid.x+=dx*step;squid.y+=dy*step;squid.z+=dz*step;
 squid.behavior='patrol';squid.seabedRoaming=squidSeabedSwimPhase(squid,time).active;
 squid.seabedWalking=!squid.seabedRoaming&&Math.abs(squid.z-getSquidSeabedHeight(squid))<60;
 squid.propulsionPulse=0;
 return true;
}
