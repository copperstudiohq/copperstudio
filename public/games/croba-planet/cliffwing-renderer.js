import * as THREE from './vendor/three.module.js';
import {PlantMesh} from './plant-mesh.js';
import {createCreatureSurfaceMaps,applyCreatureSurface} from './creature-materials.js';
import {capRenderDistance} from './render-distance.js';
import {fogVisibilityDepth} from './render-visibility.js';
import {uploadAttributePrefix} from './dynamic-attribute-upload.js';
import {cliffwingScale} from './cliffwing-lifecycle.js';

export const CLIFFWING_RENDER_CAPACITY=30;
export const CLIFFWING_NEST_RENDER_CAPACITY=10;
export const CLIFFWING_MODEL_LENGTH=7;
export const CLIFFWING_MODEL_RADIUS=6.25;
export const CLIFFWING_TALON_GRIP=Object.freeze([0,-.81,-1.60]);
export const CLIFFWING_TALON_CENTERS=Object.freeze([-1,1].map(side=>Object.freeze([side*.43,-.80,-1.60])));
export const CLIFFWING_EYES=Object.freeze([-1,1].flatMap(side=>[
 Object.freeze([side*.255,.69,2.31]),Object.freeze([side*.264,.49,2.28]),
]));
const V=(x,y,z)=>new THREE.Vector3(x,y,z),ELBOW=Object.freeze([1.15,.02,-.25]);
const ROOTS=Object.freeze([Object.freeze([.50,.32,.62]),Object.freeze([.44,.16,-.88])]);
const COLORS=Object.freeze({hide:0x526f82,belly:0xb9cbd0,bone:0x7893a1,membrane:0x283e54,claw:0x26313e});
const finite=actor=>actor&&Number.isFinite(actor.x)&&Number.isFinite(actor.y)&&Number.isFinite(actor.z);
const egg=(mesh,position,radii,color,segments=16)=>mesh.ellipsoid(V(...position),V(...radii),color,{segments,rings:10});

function membrane(mesh,outline){
 const center=outline.reduce((p,q)=>p.add(q),V(0,0,0)).multiplyScalar(1/outline.length),tint=new THREE.Color(COLORS.membrane);
 for(let edge=0;edge<outline.length;edge++)mesh.grid(4,4,(u,t)=>{
  const point=center.clone().lerp(outline[edge].clone().lerp(outline[(edge+1)%outline.length],t),u);
  point.y-=Math.sin(Math.PI*u)*.035;return point;
 },(u,t)=>tint.clone().multiplyScalar(.86+.17*u+.045*Math.sin(t*11+edge)).getHex());
}

function wingGeometry(outer){
 const mesh=new PlantMesh();
 if(!outer){
  membrane(mesh,[V(0,0,0),V(...ELBOW),V(1.15,-.005,-1.15),V(.06,-.035,-1.05)]);
  mesh.tube([V(0,0,0),V(.58,.02,-.12),V(...ELBOW)],[.11,.085,.075],COLORS.hide,10);
  egg(mesh,ELBOW,[.11,.09,.11],COLORS.bone,12);
  mesh.tube([V(.04,-.035,-1.05),V(.64,-.03,-1.12),V(1.15,-.005,-1.15)],[.025,.022,.018],COLORS.bone,6);
 }else{
  const wrist=V(1.06,.015,.08),tips=[V(3.10,-.025,-.62),V(2.69,-.035,-1.13),V(1.98,-.04,-1.45),V(1.07,-.035,-1.57)];
  membrane(mesh,[V(0,0,0),wrist,...tips,V(0,-.025,-.90)]);
  mesh.tube([V(0,0,0),V(.58,.02,.035),wrist],[.078,.058,.047],COLORS.hide,10);
  egg(mesh,wrist.toArray(),[.092,.065,.09],COLORS.bone,12);
  for(let i=0;i<tips.length;i++){
   const mid=wrist.clone().lerp(tips[i],.52);mid.y+=.016;
   mesh.tube([wrist,mid,tips[i]],[.039-i*.004,.021-i*.003,.004],COLORS.bone,7);
  }
 }
 const geometry=mesh.geometry({normalizeHeight:false});geometry.userData.wristClaws=0;return geometry;
}

function mirrored(source){
 const geometry=source.clone().scale(-1,1,1),index=geometry.index;
 for(let i=0;i<index.count;i+=3){const b=index.getX(i+1);index.setX(i+1,index.getX(i+2));index.setX(i+2,b);}
 geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}

function nestGeometry(){
 const mesh=new PlantMesh();
 for(let i=0;i<40;i++){
  const angle=i*2.39996323,radius=.79+.28*Math.sin(i*7.31)**2,direction=angle+Math.PI/2+Math.sin(i*3.7)*.32;
  const center=V(Math.cos(angle)*radius,.045+Math.floor(i/20)*.08,Math.sin(angle)*radius),axis=V(Math.cos(direction),.04*Math.sin(i),Math.sin(direction));
  const length=.33+.16*Math.sin(i*4.19)**2;
  const a=center.clone().addScaledVector(axis,-length),b=center.clone().add(V(0,.02,0)),c=center.clone().addScaledVector(axis,length);
  mesh.tube([a,a.clone().lerp(b,.3),b,c],[0,.027,.023,0],i%3?0x655a52:0x9a8a78,5);
 }
 return mesh.geometry({normalizeHeight:false});
}

function eggGeometry(){
 const mesh=new PlantMesh(),pale=new THREE.Color(0xd2dfdc),spot=new THREE.Color(0x718d9d);
 egg(mesh,[0,0,0],[.18,.26,.18],(u,t)=>pale.clone().lerp(spot,Math.max(0,Math.sin(t*91+u*37)*Math.sin(u*73-t*21)-.35)*.6).getHex(),18);
 return mesh.geometry({normalizeHeight:false});
}

/** Six reusable anatomical geometries. Local +Z is forward; snout and tail
 * endpoints are exactly +3.5/-3.5 metres. Mobile uses the same complete model. */
export function createCliffwingAnatomy(){
 const body=new PlantMesh(),eyes=new PlantMesh(),back=new THREE.Color(COLORS.hide),belly=new THREE.Color(COLORS.belly);
 egg(body,[0,0,-.10],[.61,.56,1.46],(u,t)=>back.clone().lerp(belly,Math.max(0,-Math.cos(u*Math.PI))*.80)
  .multiplyScalar(.94+.06*Math.sin(u*37+t*29)*Math.sin(t*23-u*11)).getHex(),24);
 body.tube([V(0,.22,.94),V(0,.50,1.45),V(0,.58,1.96)],[.35,.28,.235],COLORS.hide,16);
 egg(body,[0,.58,2.25],[.275,.275,.47],COLORS.hide,24);
 // Two closed tapered beak halves leave a dark, narrow actual mouth seam.
 body.grid(14,16,(u,t)=>{
  const a=t*Math.PI*2,r=(1-u)**.65;
  return V(Math.cos(a)*.225*r,.60+Math.sin(a)*.13*r-.065*u*u,2.44+1.06*u);
 },0x687c87,0,true);
 body.grid(12,14,(u,t)=>{
  const a=t*Math.PI*2,r=(1-u)**.65;
  return V(Math.cos(a)*.185*r,.44+Math.sin(a)*.065*r+.025*u,2.46+.96*u);
 },0x465a69,0,true);
 body.tube([V(0,.46,2.50),V(0,.47,2.97),V(0,.48,3.37)],[.018,.013,0],0x182938,6);
 // A thin swept bony crest, with real thickness rather than a flat billboard.
 for(const side of[-1,1])body.grid(6,2,(u,t)=>{
  const bottom=V(side*.09*(1-u),.77,1.53+u*.91),top=V(side*.018,1.36-.40*u,1.72+u*.55);
  return bottom.lerp(top,Math.sin(t*Math.PI/2));
 },0x72909e,0,side<0);
 body.tube([V(0,-.06,-1.23),V(0,-.12,-1.96),V(.025,-.13,-2.72),V(0,-.14,-3.5)],[.17,.10,.05,0],COLORS.hide,12);
 egg(body,[0,-.14,-3.13],[.17,.08,.27],COLORS.hide,12);
 for(const side of[-1,1]){
  const hip=V(side*.31,-.26,-1.0),knee=V(side*.40,-.63,-1.19),ankle=V(side*.43,-.77,-1.48);
  body.tube([hip,knee,ankle],[.17,.12,.085],COLORS.hide,10);egg(body,knee.toArray(),[.13,.13,.14],COLORS.hide,12);
  for(let toe=0;toe<3;toe++){
   const x=side*(.32+toe*.10);
   body.tube([ankle,V(x,-.80,-1.61),V(x,-.79,-1.77),V(x,-.87,-1.72)],[.055,.043,.027,0],COLORS.claw,7);
  }
  egg(body,[side*.125,.69,2.81],[.027,.014,.055],0x243746,10);
 }
 for(const[x,y,z]of CLIFFWING_EYES){
  const side=Math.sign(x);
  egg(eyes,[x,y,z],[.033,.075,.073],0x152534,16);
  egg(eyes,[x+side*.024,y,z+.002],[.022,.055,.054],(u,t)=>Math.sin(t*71+u*17)>.1?0xe4c468:0xa4863f,18);
  egg(eyes,[x+side*.043,y,z+.004],[.008,.035,.012],0x071522,12);
  egg(eyes,[x+side*.049,y+.020,z+.018],[.004,.009,.009],0xf2f6de,8);
 }
 const innerRight=wingGeometry(false),outerRight=wingGeometry(true);
 const geometry={body:body.geometry({normalizeHeight:false}),eyes:eyes.geometry({normalizeHeight:false}),
  innerRight,innerLeft:mirrored(innerRight),outerRight,outerLeft:mirrored(outerRight)};
 geometry.body.userData.lengthMeters=CLIFFWING_MODEL_LENGTH;geometry.body.userData.talonCenters=CLIFFWING_TALON_CENTERS;
 geometry.body.userData.talonGrip=CLIFFWING_TALON_GRIP;geometry.eyes.userData.eyeCenters=CLIFFWING_EYES;
 return geometry;
}

/** Peaceful four-wing flyers, sharing six fixed-capacity anatomical draws. */
export class CliffwingRenderer{
 constructor(world,quality={}){
  this.quality=quality;this.capacity=CLIFFWING_RENDER_CAPACITY;this.disposed=false;
  const actors=world.cliffwings??[],ids=new Set();
  if(actors.length>this.capacity)throw new RangeError('Cliffwing population exceeds its prepared render capacity.');
  for(const actor of actors){
   if(!finite(actor)||typeof actor.id!=='string'||ids.has(actor.id)||!Number.isFinite(actor.heading)||!Number.isFinite(actor.flapPhase)
    ||!Number.isFinite(actor.pitch??0)||!Number.isFinite(actor.bank??0))
    throw new TypeError('Cliffwings need unique names, finite poses and a finite wing phase.');
   ids.add(actor.id);
  }
  this.group=new THREE.Group();this.group.name='crobon-cliffwings';this.geometry=createCliffwingAnatomy();
  this.maps=createCreatureSurfaceMaps('skin',128);
  this.materials={skin:applyCreatureSurface(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.78,side:THREE.DoubleSide,forceSinglePass:true}),this.maps,.16),
   eyes:new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.18,clearcoat:.7,clearcoatRoughness:.16})};
  this.meshes={};this.entries=[];
  for(const[name,geometry]of Object.entries(this.geometry)){
   const multiple=name==='body'||name==='eyes'?1:2,mesh=new THREE.InstancedMesh(geometry,this.materials[name==='eyes'?'eyes':'skin'],this.capacity*multiple);
   mesh.name=`cliffwing-${name}`;mesh.count=0;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.group.add(mesh);this.meshes[name]=mesh;this.entries.push({name,mesh,multiple});
  }
  this.wingSides=[{side:-1,inner:this.meshes.innerLeft,outer:this.meshes.outerLeft},{side:1,inner:this.meshes.innerRight,outer:this.meshes.outerRight}];
  this.geometry.nest=nestGeometry();this.geometry.egg=eggGeometry();
  this.nests=new THREE.InstancedMesh(this.geometry.nest,this.materials.skin,CLIFFWING_NEST_RENDER_CAPACITY);
  this.eggs=new THREE.InstancedMesh(this.geometry.egg,this.materials.skin,CLIFFWING_NEST_RENDER_CAPACITY*2);
  for(const[mesh,name]of[[this.nests,'cliffwing-twig-nests'],[this.eggs,'cliffwing-eggs']]){
   mesh.name=name;mesh.count=0;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.group.add(mesh);
  }
  this.base=new THREE.Object3D();this.inner=new THREE.Object3D();this.outer=new THREE.Object3D();this.wingMatrix=new THREE.Matrix4();this.matrix=new THREE.Matrix4();
  this.projection=new THREE.Matrix4();this.frustum=new THREE.Frustum();this.sphere=new THREE.Sphere();this.position=new THREE.Vector3();this.direction=new THREE.Vector3();this.offset=new THREE.Vector3();
  this.nestNormal=new THREE.Vector3();this.nestForward=new THREE.Vector3();this.nestRight=new THREE.Vector3();this.nestBasis=new THREE.Matrix4();
 }

 /** Accept both the usual camera-position/quality pair and a lone quality
  * argument. Animation reads the AI's phase; render time cannot advance it. */
 update(world,_time=0,reducedMotion=false,cameraOrQuality,quality){
  if(this.disposed)return;
  const explicitPosition=finite(cameraOrQuality),q=(explicitPosition?quality:cameraOrQuality)??quality??this.quality;
  const view=q.viewCamera;
  if(view?.isCamera){view.updateWorldMatrix(true,false);this.projection.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);this.frustum.setFromProjectionMatrix(this.projection);view.getWorldPosition(this.position);view.getWorldDirection(this.direction);}
  const camera=explicitPosition?cameraOrQuality:view?.isCamera?this.position:null,range=capRenderDistance(q,110),fogDepth=fogVisibilityDepth(q.fogDensity);
  const actors=world.cliffwings??[];if(actors.length>this.capacity)throw new RangeError('Cliffwing population exceeds its prepared render capacity.');
  let count=0;
  for(const actor of actors){
   if(!finite(actor)||actor.lifecycleInactive||actor.squidRespawnIn>0)continue;
   const size=cliffwingScale(actor);
   if(!(size>0)||!Number.isFinite(actor.heading)||!Number.isFinite(actor.flapPhase)||!Number.isFinite(actor.pitch??0)||!Number.isFinite(actor.bank??0))continue;
   this.sphere.center.set(actor.x/25,actor.z/25,actor.y/25);this.sphere.radius=CLIFFWING_MODEL_RADIUS*size;
   if(camera&&this.sphere.center.distanceTo(camera)>range+this.sphere.radius)continue;
   if(view?.isCamera&&(!this.frustum.intersectsSphere(this.sphere)||this.direction.dot(this.offset.copy(this.sphere.center).sub(this.position))-this.sphere.radius>fogDepth))continue;
   this.base.position.copy(this.sphere.center);this.base.rotation.set(-(actor.pitch??0),Math.PI/2-actor.heading,actor.bank??0,'YXZ');this.base.scale.setScalar(size);this.base.updateMatrix();
   this.meshes.body.setMatrixAt(count,this.base.matrix);this.meshes.eyes.setMatrixAt(count,this.base.matrix);
   for(const wing of this.wingSides)for(let pair=0;pair<2;pair++){
    const side=wing.side,glide=actor.mode==='glide',perched=actor.mode==='perched',phase=reducedMotion?0:actor.flapPhase+pair*.85;
    const flap=perched?.82+(reducedMotion?0:Math.sin(phase*.4)*.025):reducedMotion?.06:glide?.06+Math.sin(phase*.33)*.025:.06+Math.sin(phase)*(pair?.40:.48);
    const flex=perched?-.60:reducedMotion?.025:glide?.025:-.06-Math.max(0,-Math.sin(phase))*.24;
    const root=ROOTS[pair],scale=pair?.72:1;
    this.inner.position.set(side*root[0],root[1],root[2]);this.inner.rotation.set(0,0,side*flap);this.inner.scale.setScalar(scale);this.inner.updateMatrix();
    this.wingMatrix.multiplyMatrices(this.base.matrix,this.inner.matrix);
    const slot=count*2+pair;wing.inner.setMatrixAt(slot,this.wingMatrix);
    this.outer.position.set(side*ELBOW[0],ELBOW[1],ELBOW[2]);this.outer.rotation.set(0,perched?side*1.1:0,side*flex,'YXZ');this.outer.scale.setScalar(1);this.outer.updateMatrix();
    this.matrix.multiplyMatrices(this.wingMatrix,this.outer.matrix);wing.outer.setMatrixAt(slot,this.matrix);
   }
   count++;
  }
  for(const{mesh,multiple}of this.entries){mesh.count=count*multiple;uploadAttributePrefix(mesh.instanceMatrix,mesh.count);if(mesh.count)mesh.computeBoundingSphere();}
  const sites=world.cliffwingNests??[];
  if(sites.length>CLIFFWING_NEST_RENDER_CAPACITY)throw new RangeError('Cliffwing nests exceed their prepared render capacity.');
  let nests=0,eggs=0;
  for(const site of sites){
   if(!finite(site)||!Number.isFinite(site.heading??0))continue;
   this.sphere.center.set(site.x/25,site.z/25,site.y/25);this.sphere.radius=1.6;
   if(camera&&this.sphere.center.distanceTo(camera)>range+1.6)continue;
   if(view?.isCamera&&(!this.frustum.intersectsSphere(this.sphere)||this.direction.dot(this.offset.copy(this.sphere.center).sub(this.position))-1.6>fogDepth))continue;
   this.nestNormal.set(site.normalX??0,site.normalZ??1,site.normalY??0);
   if(!Number.isFinite(this.nestNormal.lengthSq())||this.nestNormal.lengthSq()<1e-8)this.nestNormal.set(0,1,0);
   this.nestNormal.normalize();
   this.nestForward.set(Math.cos(site.heading??0),0,Math.sin(site.heading??0));
   this.nestForward.addScaledVector(this.nestNormal,-this.nestForward.dot(this.nestNormal));
   if(this.nestForward.lengthSq()<1e-8){
    this.nestForward.set(0,0,1);this.nestForward.addScaledVector(this.nestNormal,-this.nestForward.dot(this.nestNormal));
    if(this.nestForward.lengthSq()<1e-8)this.nestForward.set(1,0,0);
   }
   this.nestForward.normalize();this.nestRight.crossVectors(this.nestNormal,this.nestForward).normalize();
   this.nestBasis.makeBasis(this.nestRight,this.nestNormal,this.nestForward);
   this.base.position.copy(this.sphere.center);this.base.quaternion.setFromRotationMatrix(this.nestBasis);this.base.scale.setScalar(1);this.base.updateMatrix();this.nests.setMatrixAt(nests++,this.base.matrix);
   for(let i=0;i<Math.min(2,site.eggs?.length??0);i++)if(site.eggs[i]&&!site.eggs[i].hatched){
    this.outer.position.set(i? .27:-.27,.34,i?.07:.02);this.outer.rotation.set(.12,i*.7,-.10+i*.2);this.outer.scale.setScalar(1);this.outer.updateMatrix();
    this.matrix.multiplyMatrices(this.base.matrix,this.outer.matrix);this.eggs.setMatrixAt(eggs++,this.matrix);
   }
  }
  for(const[mesh,number]of[[this.nests,nests],[this.eggs,eggs]]){mesh.count=number;uploadAttributePrefix(mesh.instanceMatrix,number);if(number)mesh.computeBoundingSphere();}
  this.group.visible=count>0||nests>0;
 }

 dispose(){
  if(this.disposed)return;this.disposed=true;
  for(const{mesh}of this.entries)mesh.dispose();this.nests.dispose();this.eggs.dispose();for(const geometry of Object.values(this.geometry))geometry.dispose();
  Object.values(this.materials).forEach(material=>material.dispose());this.maps.dispose();this.group.removeFromParent();this.group.clear();
 }
}
