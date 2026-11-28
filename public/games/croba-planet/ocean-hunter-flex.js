export const OCEAN_HUNTER_SPINE_NODES=8;
export const OCEAN_HUNTER_FLEX_STEP=1/120;
const COUNT=8,STEP=OCEAN_HUNTER_FLEX_STEP,LINK=40/7,MAX_DIFFERENCE=.75;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),wrap=n=>Math.atan2(Math.sin(n),Math.cos(n));
const value=n=>Number.isFinite(n)?n:0;

/** Private transient physics. Nothing is added to simulation actors or saves. */
export function createOceanHunterFlex(){
 const state={centers:{value:new Float32Array(24)},offsets:new Float64Array(16),velocities:new Float64Array(16),forces:new Float64Array(16),
  clock:NaN,accumulator:0,heading:0,pitch:0,phase:0,inputPhase:0,x:0,y:0,z:0,id:null,actor:null,initialized:false,scratch:{}};
 writeCenters(state);return state;
}
function writeCenters(state){
 const c=state.centers.value,o=state.offsets;let along=-20;
 for(let i=0;i<COUNT;i++){
  if(i){const dx=o[i*2]-o[(i-1)*2],dy=o[i*2+1]-o[(i-1)*2+1];along+=Math.sqrt(Math.max(.01,LINK*LINK-dx*dx-dy*dy));}
  c[i*3]=o[i*2];c[i*3+1]=o[i*2+1];c[i*3+2]=along;
 }
 const center=(c[11]+c[14])*.5;for(let i=0;i<COUNT;i++)c[i*3+2]-=center;
}
function remember(state,actor,elapsed){
 state.clock=elapsed;state.heading=value(actor.heading);state.pitch=value(actor.pitch);state.inputPhase=value(actor.phase);
 state.x=value(actor.x);state.y=value(actor.y);state.z=value(actor.z);state.id=actor.id;state.actor=actor;
}
function reset(state,actor,elapsed){
 state.offsets.fill(0);state.velocities.fill(0);state.forces.fill(0);state.accumulator=0;state.initialized=true;
 remember(state,actor,elapsed);state.phase=state.inputPhase;writeCenters(state);
}
function limit(state,i){
 const o=state.offsets,v=state.velocities,k=i*2,cap=1.2-.4*i/7,length=Math.hypot(o[k],o[k+1]);if(length<=cap)return;
 const nx=o[k]/length,ny=o[k+1]/length,outward=v[k]*nx+v[k+1]*ny;
 o[k]=nx*cap;o[k+1]=ny*cap;if(outward>0){v[k]-=outward*nx;v[k+1]-=outward*ny;}
}
function integrate(state,phase,yawRate,pitchRate){
 const o=state.offsets,v=state.velocities,f=state.forces;
 for(let i=0;i<COUNT;i++){
  const z=-20+LINK*i,t=(20-z)/40,k=45+40*(1-Math.abs(z)/20),damping=2*Math.sqrt(k)*.68;
  const tx=(.16+.45*t*t)*Math.sin(phase-t*4),ty=(.035+.045*t)*Math.sin(phase*.57-t*2);
  const before=Math.max(0,i-1)*2,after=Math.min(7,i+1)*2,at=i*2;
  f[at]=k*(tx-o[at])-damping*v[at]+24*(o[before]+o[after]-2*o[at])-yawRate*z*4;
  f[at+1]=k*(ty-o[at+1])-damping*v[at+1]+24*(o[before+1]+o[after+1]-2*o[at+1])-pitchRate*z*5;
 }
 for(let i=0;i<COUNT;i++){
  const at=i*2;v[at]+=f[at]*STEP;v[at+1]+=f[at+1]*STEP;o[at]+=v[at]*STEP;o[at+1]+=v[at+1]*STEP;limit(state,i);
 }
 for(let pass=0;pass<3;pass++)for(let i=1;i<COUNT;i++){
  const a=(i-1)*2,b=i*2,dx=o[b]-o[a],dy=o[b+1]-o[a+1],length=Math.hypot(dx,dy);
  if(length>MAX_DIFFERENCE){const correction=(length-MAX_DIFFERENCE)/length*.5;
   o[a]+=dx*correction;o[a+1]+=dy*correction;o[b]-=dx*correction;o[b+1]-=dy*correction;}
 }
 for(let i=0;i<COUNT;i++)limit(state,i);
}

/** Fixed-step damped springs with inertial turn/pitch lag and neighbor
 * constraints. Exact link reconstruction prevents hyperstretch. Repeated
 * paused draws/reduced motion freeze; stale gaps reset without catch-up work.
 */
export function updateOceanHunterFlex(state,actor,elapsed,reducedMotion=false){
 elapsed=Number.isFinite(elapsed)&&elapsed>=0?elapsed:0;
 if(!state.initialized||state.actor!==actor||state.id!==actor.id){reset(state,actor,elapsed);return true;}
 const dt=elapsed-state.clock;if(dt===0)return false;
 if(reducedMotion){remember(state,actor,elapsed);state.accumulator=0;return false;}
 if(dt<0||dt>.25||Math.hypot(value(actor.x)-state.x,value(actor.y)-state.y,value(actor.z)-state.z)>2000){reset(state,actor,elapsed);return true;}
 const startPhase=state.phase,phase=startPhase+wrap(value(actor.phase)-state.inputPhase),yawRate=clamp(wrap(value(actor.heading)-state.heading)/dt,-2.5,2.5),pitchRate=clamp((value(actor.pitch)-state.pitch)/dt,-1,1);
 const previous=state.accumulator,total=previous+dt,steps=Math.min(30,Math.floor((total+1e-10)/STEP));
 for(let i=1;i<=steps;i++)integrate(state,startPhase+(phase-startPhase)*clamp((i*STEP-previous)/dt,0,1),yawRate,pitchRate);
 state.accumulator=Math.max(0,total-steps*STEP);remember(state,actor,elapsed);state.phase=phase;if(steps)writeCenters(state);return steps>0;
}

/** Cubic centerline and first/second bind-Z derivatives. */
export function sampleOceanHunterSpine(state,z,out={}){
 const c=state.centers.value,t=clamp((z+20)/40,0,1)*7,i=Math.min(6,Math.floor(t)),u=t-i;
 for(let axis=0;axis<3;axis++){
  const b=c[i*3+axis],d=c[(i+1)*3+axis],a=i?c[(i-1)*3+axis]:2*b-d,e=i<6?c[(i+2)*3+axis]:2*d-b;
  const q=-a+d,r=2*a-5*b+4*d-e,s=-a+3*b-3*d+e;
  out[axis===0?'x':axis===1?'y':'z']=.5*(2*b+u*(q+u*(r+u*s)));
  out[axis===0?'dx':axis===1?'dy':'dz']=.5*(q+u*(2*r+3*u*s))*7/40;
  out[axis===0?'ddx':axis===1?'ddy':'ddz']=.5*(2*r+6*u*s)*49/1600;
 }return out;
}
function frame(state,z){
 const s=sampleOceanHunterSpine(state,z,state.scratch),length=Math.hypot(s.dx,s.dy,s.dz),tx=s.dx/length,ty=s.dy/length,tz=s.dz/length;
 const dot=tx*s.ddx+ty*s.ddy+tz*s.ddz,dtx=(s.ddx-tx*dot)/length,dty=(s.ddy-ty*dot)/length,dtz=(s.ddz-tz*dot)/length;
 const sideLength=Math.hypot(tz,tx),sx=tz/sideLength,sz=-tx/sideLength,projection=sx*dtz-sz*dtx;
 s.sx=sx;s.sz=sz;s.dsx=(dtz-sx*projection)/sideLength;s.dsz=(-dtx-sz*projection)/sideLength;
 s.ux=ty*sz;s.uy=tz*sx-tx*sz;s.uz=-ty*sx;
 s.dux=dty*sz+ty*s.dsz;s.duy=dtz*sx+tz*s.dsx-dtx*sz-tx*s.dsz;s.duz=-dty*sx-ty*s.dsx;return s;
}
/** CPU twin used for bounds/contact audits, with reusable output. */
export function deformOceanHunterPoint(point,state,out={}){
 const s=frame(state,point.z);out.x=s.x+s.sx*point.x+s.ux*point.y;out.y=s.y+s.uy*point.y;out.z=s.z+s.sz*point.x+s.uz*point.y;return out;
}
/** Full inverse-transpose Jacobian, including changing cross-section frames. */
export function deformOceanHunterNormal(point,normal,state,out={}){
 const s=frame(state,point.z),dx=s.dx+s.dsx*point.x+s.dux*point.y,dy=s.dy+s.duy*point.y,dz=s.dz+s.dsz*point.x+s.duz*point.y;
 const x=(s.uy*dz-s.uz*dy)*normal.x+dy*s.sz*normal.y-s.sz*s.uy*normal.z;
 const y=(s.uz*dx-s.ux*dz)*normal.x+(dz*s.sx-dx*s.sz)*normal.y+(s.sz*s.ux-s.sx*s.uz)*normal.z;
 const z=(s.ux*dy-s.uy*dx)*normal.x-dy*s.sx*normal.y+s.sx*s.uy*normal.z;
 const length=Math.hypot(x,y,z)||1;out.x=x/length;out.y=y/length;out.z=z/length;return out;
}
