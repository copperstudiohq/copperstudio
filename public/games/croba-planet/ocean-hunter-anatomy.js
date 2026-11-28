import * as THREE from './vendor/three.module.js';
import {PlantMesh} from './plant-mesh.js';

export const OCEAN_HUNTER_LENGTH_METERS=40;
export const OCEAN_HUNTER_JAW_PIVOT=Object.freeze({x:0,y:-.82,z:10.9});
export const OCEAN_HUNTER_JET_OUTLETS=Object.freeze([-1,1].map(side=>Object.freeze({x:side*2.06,y:-.34,z:-9.8,radius:.34})));
/** Conservative bind-pose bounds, metres, render axes (+Z forward). */
export const OCEAN_HUNTER_MODEL_BOUNDS=Object.freeze({minX:-8,maxX:8,minY:-4.8,maxY:5.2,minZ:-20,maxZ:20});
const TAU=Math.PI*2,v=(x,y,z)=>new THREE.Vector3(x,y,z);
// z, half-width, dorsal height, ventral height, center height. The shallow
// head underside leaves a genuine oral space below the pilot-whale melon.
const PROFILE=[[-20,0,0,0,0],[-19.4,.20,.31,.28,0],[-17,.52,.65,.57,0],
 [-14,.85,.90,.83,0],[-10,1.38,1.40,1.35,0],[-6,2.15,2.10,1.95,0],
 [-1,2.83,2.80,2.45,0],[4,3.12,3.12,2.65,0],[8,3.18,3.35,2.45,0],
 [10.9,3.05,4.12,.74,0],[13.6,2.92,4.88,.66,.03],[15.7,2.73,4.40,.56,.02],
 [17.5,2.48,2.58,.47,0],[18.8,2.05,1.18,.38,-.02],[19.55,1.48,.70,.30,-.05],
 [19.9,1.02,.48,.20,-.10],[20,0,0,0,-.15]];

function section(z){
 let i=1;while(i<PROFILE.length-1&&PROFILE[i][0]<z)i++;
 const a=PROFILE[i-1],b=PROFILE[i],u=THREE.MathUtils.clamp((z-a[0])/(b[0]-a[0]),0,1),t=u*u*(3-2*u);
 return{width:a[1]+(b[1]-a[1])*t,top:a[2]+(b[2]-a[2])*t,bottom:a[3]+(b[3]-a[3])*t,y:a[4]+(b[4]-a[4])*t};
}
function skinPoint(z,angle){const s=section(z),c=Math.cos(angle);return v(Math.sin(angle)*s.width,s.y+c*(c>=0?s.top:s.bottom),z);}
const back=new THREE.Color(0x17394f),flank=new THREE.Color(0x32657e),belly=new THREE.Color(0x557889),scratch=new THREE.Color();
function pigment(z,a){
 const c=Math.cos(a),mottle=Math.sin(z*.77+Math.sin(a*3)*1.6)*Math.sin(z*1.43-a*5);
 return scratch.copy(back).lerp(flank,.30+.58*Math.abs(Math.sin(a)))
  .lerp(belly,Math.max(0,-c)**1.7*.68).multiplyScalar(.95+mottle*.055).getHex();
}
function egg(mesh,p,r,color,segments=10,rings=6){mesh.ellipsoid(v(...p),v(...r),color,{segments,rings});}

/** Closed thin hydrofoil: root and tip rings seal at a common edge. */
function paddle(mesh,side,rootZ,rear,metadata,middle=false){
 const first=mesh.positions.length/3,reach=middle?4.90:rear?4.70:5.15,rootX=middle?2.45:rear?1.78:2.65,rootY=middle?-1.15:rear?-1.16:-1.25;
 const point=(u,w,skin)=>{
  const cross=w*2-1,envelope=Math.sin(Math.PI*u)**.62,chord=(rear?1.48:1.95)*envelope;
  return v(side*(rootX+reach*Math.sin(u*Math.PI/2)),
   rootY-.48*Math.sin(u*Math.PI/2)+cross*.42*envelope+skin*.40*envelope*Math.sin(w*Math.PI),
   rootZ-(rear?3.0:3.8)*u+cross*chord);
 };
 const color=(u,w)=>pigment(rootZ-3*u,side*(1.6+(w-.5)*.35));
 mesh.grid(9,7,(u,w)=>point(u,w,1),color,0,side<0);
 mesh.grid(9,7,(u,w)=>point(u,w,-1),color,0,side>0);
 // Both skins meet at their zero-thickness perimeter; no invisible edge quads.
 const count=mesh.positions.length/3-first;
 metadata.push({first,count,root:[side*rootX,rootY,rootZ],side,rear,pair:middle?'middle':rear?'rear':'front'});
}

/** Open biological pumps: a blue annular lip, recessed dark bore and a real
 * rear opening. The separate water plume starts at the bore, not the torso. */
function rearJets(body,face,jets){
 for(const outlet of OCEAN_HUNTER_JET_OUTLETS){
  const side=Math.sign(outlet.x),point=(u,angle,radius)=>v(side*(1.30+.76*u)+Math.cos(angle)*radius,
   -.25-.09*u+Math.sin(angle)*radius,-5.8-4*u);
  body.grid(4,12,(u,w)=>point(u,w*TAU,.69-.18*u),0x2a526a,0,true);
  body.grid(1,12,(u,w)=>v(outlet.x+Math.cos(w*TAU)*(.34+.17*u),outlet.y+Math.sin(w*TAU)*(.34+.17*u),outlet.z),0x396379);
  face.grid(3,12,(u,w)=>v(outlet.x+Math.cos(w*TAU)*(.34-.04*u),outlet.y+Math.sin(w*TAU)*(.34-.04*u),outlet.z+.75*u),0x112736,0,true);
  face.grid(1,12,(u,w)=>v(outlet.x+Math.cos(w*TAU)*.30*u,outlet.y+Math.sin(w*TAU)*.30*u,outlet.z+.75),0x06141f);
  jets.grid(5,10,(u,w)=>v(outlet.x+Math.cos(w*TAU)*(.22+.34*u),outlet.y+Math.sin(w*TAU)*(.22+.34*u),outlet.z-3*u),0x93bad4,0,true);
 }
}

function fluke(mesh){
 for(const side of[-1,1]){
  const point=(u,w,skin)=>{
   const chord=(1.22+.42*Math.sin(u*Math.PI))*(1-u)**.62;
   return v(skin*.15*Math.sin(u*Math.PI)*Math.sin(w*Math.PI),
    side*(.28+(side<0?4.32:3.42)*Math.sin(u*Math.PI/2)),
    -17.95-1.28*u+(w*2-1)*chord);
  };
  mesh.grid(10,7,(u,w)=>point(u,w,1),0x285269,0,side>0);
  mesh.grid(10,7,(u,w)=>point(u,w,-1),0x315b70,0,side<0);
 }
}

/** Six static buffers in metres, Y up and +Z forward. Jaw vertices are local
 * to OCEAN_HUNTER_JAW_PIVOT; all other buffers share the animal's body frame.
 * No materials, lights or simulation state are created here.
 */
export function buildOceanHunterAnatomy(){
 const body=new PlantMesh(),fins=new PlantMesh(),face=new PlantMesh(),jaw=new PlantMesh(),glow=new PlantMesh(),jets=new PlantMesh(),paddles=[],eyes=[];
 const rings=[];for(let i=0;i<=22;i++)rings.push(-20+14*i/22);
 for(let i=1;i<=24;i++)rings.push(-6+16.9*i/24);
 for(let i=1;i<=20;i++)rings.push(10.9+9.1*(1-(1-i/20)**1.8));
 body.grid(rings.length-1,32,(u,w)=>skinPoint(rings[Math.round(u*(rings.length-1))],w*TAU),
  (u,w)=>pigment(rings[Math.round(u*(rings.length-1))],w*TAU),0,true);
 fluke(body);
 for(const side of[-1,1]){
  paddle(fins,side,5.2,false,paddles);paddle(fins,side,0,true,paddles,true);paddle(fins,side,-5.2,true,paddles);
  egg(body,[side*2.40,-1.20,4.85],[.67,.49,1.42],0x2a5269,8,5);
  egg(body,[side*2.20,-1.08,-.30],[.62,.45,1.20],0x2a5269,8,5);
  egg(body,[side*1.66,-1.05,-5.45],[.54,.39,1.16],0x294d63,8,5);
  // Recessed mouth corners and short neck folds emphasize the long reptilian
  // jaw below the smooth rounded forehead without adding armor or horns.
  for(let fold=0;fold<3;fold++)body.tube([v(side*2.79,-.45,10.7-fold*.29),v(side*3.06,.05,10.4-fold*.29),v(side*2.96,.65,10.1-fold*.29)],
   [.055,.065,.018],0x21465b,6);
  for(const [z,y]of[[15.25,1.18],[13.90,.40]]){
   const s=section(z),x=side*(s.width*.985);
   egg(body,[x,y,z],[.18,.16,.22],0x102b3b);
   const center=[x+side*.13,y,z+.025];egg(glow,center,[.065,.072,.105],0x72c7d6,10,6);
   eyes.push(Object.freeze({center:Object.freeze(center),side}));
  }
  // Sparse attached pinpoints, not emissive ribbons or a luminous body skin.
  for(let i=0;i<12;i++){
   const z=-7+i*1.43,a=side*(1.12+.15*Math.sin(i*2.13)),p=skinPoint(z,a);
   p.x+=Math.sin(a)*.018;p.y+=Math.cos(a)*.018;
   egg(glow,p.toArray(),[.033,.035,.052],0x367b91,6,4);
  }
  egg(body,[side*.39,3.53,16.1],[.17,.055,.28],0x102b3b,8,4);
 }
 rearJets(body,face,jets);
 // The upper palate and both tooth rows stay in the head frame.
 egg(face,[0,-.64,15.65],[2.25,.095,3.82],0x172331,16,7);
 for(const side of[-1,1]){
  face.tube([v(side*2.72,-.62,11.1),v(side*2.64,-.58,14.0),v(side*2.30,-.46,17.1),v(side*1.3,-.30,19.48)],
   [.12,.13,.10,.065],0x345064,8);
  for(let i=0;i<12;i++){
   const t=i/11,z=11.45+7.25*t,width=2.61-.88*t*t,height=.38+.24*Math.sin(t*Math.PI);
   face.tube([v(side*width,-.62,z),v(side*(width-.045),-.62-height,z-.08)], [.10-.035*t,0],0xc8c8b3,7);
  }
 }
 const jawPoint=(u,w,lower)=>{
  const across=w*2-1,width=(2.69-.95*u*u)*Math.sin(Math.PI*(.08+.84*u))**.25;
  return v(across*width,-.06-.10*u-(lower?.52:.02)*Math.sin(Math.PI*(.1+.8*u)),9.1*u);
 };
 jaw.grid(12,16,(u,w)=>jawPoint(u,w,false),0x384859,0,true);
 jaw.grid(12,16,(u,w)=>jawPoint(u,w,true),(u,w)=>pigment(10.9+9.1*u,Math.PI));
 for(const edge of[0,1]){
  jaw.grid(12,1,(u,w)=>jawPoint(u,edge,false).lerp(jawPoint(u,edge,true),w),0x3d6076,0,edge===1);
  jaw.grid(1,16,(u,w)=>jawPoint(edge,w,false).lerp(jawPoint(edge,w,true),u),0x3d6076,0,edge===1);
 }
 for(const side of[-1,1]){
  jaw.tube([v(side*2.0,-.12,.1),v(side*2.6,-.16,3),v(side*2.17,-.20,6.3),v(side*1.15,-.16,8.75)],
   [.12,.13,.10,.065],0x426176,8);
  for(let i=0;i<11;i++){
   const t=i/10,z=.62+7.9*t,width=2.42-.81*t*t;
   jaw.tube([v(side*width,-.08,z),v(side*(width-.055),.34+.13*Math.sin(t*Math.PI),z-.10)], [.085-.025*t,0],0xcbd0bc,7);
  }
 }
 egg(jaw,[0,-.01,4.7],[.80,.055,3.25],0x4e3c53,12,5);
 const geometries={body:body.geometry({normalizeHeight:false}),fins:fins.geometry({normalizeHeight:false}),face:face.geometry({normalizeHeight:false}),jaw:jaw.geometry({normalizeHeight:false}),glow:glow.geometry({normalizeHeight:false}),jets:jets.geometry({normalizeHeight:false})};
 const roots=new Float32Array(geometries.fins.attributes.position.count*3),sides=new Float32Array(geometries.fins.attributes.position.count);
 for(const p of paddles)for(let i=p.first;i<p.first+p.count;i++){roots.set(p.root,i*3);sides[i]=p.side;}
 geometries.fins.setAttribute('hunterFinRoot',new THREE.BufferAttribute(roots,3));geometries.fins.setAttribute('hunterFinSide',new THREE.BufferAttribute(sides,1));
 const jetRoots=new Float32Array(geometries.jets.attributes.position.count*3),jetAlong=new Float32Array(geometries.jets.attributes.position.count),verticesPerJet=66;
 for(let i=0;i<jetAlong.length;i++){
  const outlet=OCEAN_HUNTER_JET_OUTLETS[Math.floor(i/verticesPerJet)];jetRoots.set([outlet.x,outlet.y,outlet.z],i*3);
  jetAlong[i]=Math.floor((i%verticesPerJet)/11)/5;
 }
 geometries.jets.setAttribute('hunterJetRoot',new THREE.BufferAttribute(jetRoots,3));geometries.jets.setAttribute('hunterJetU',new THREE.BufferAttribute(jetAlong,1));
 geometries.body.userData={lengthMeters:40,forward:'+Z',eyeCount:4,eyes,finCount:6,jetCount:2,jetOutlets:OCEAN_HUNTER_JET_OUTLETS,teethCount:46,
  mouthShape:'hinged-long-jaws',tailMotion:'lateral',paddles:paddles.map(p=>({...p})),modelBounds:OCEAN_HUNTER_MODEL_BOUNDS,
  totalTriangles:Object.values(geometries).reduce((n,g)=>n+g.index.count/3,0)};
 geometries.jaw.userData.pivot=OCEAN_HUNTER_JAW_PIVOT;
 for(const geometry of Object.values(geometries))geometry.boundingSphere.radius+=2.5;
 return geometries;
}
