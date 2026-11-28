import * as THREE from './vendor/three.module.js';
import {buildOceanHunterAnatomy,OCEAN_HUNTER_JAW_PIVOT} from './ocean-hunter-anatomy.js';
import {createCreatureSurfaceMaps,applyCreatureSurface} from './creature-materials.js';
import {applyOceanHunterSwimming} from './ocean-hunter-swimming.js';
import {capRenderDistance} from './render-distance.js';
import {createOceanHunterFlex,updateOceanHunterFlex} from './ocean-hunter-flex.js';

/** A complete hinged opening/closing stroke, driven by simulation bite phase. */
export function oceanHunterJawAngle(actor,reducedMotion=false){
 const hunting=actor.mode==='pursuing'||actor.mode==='attack'||actor.mode==='windup'||actor.mode==='charging'||actor.state==='attacking';
 const phase=Number.isFinite(actor.bitePhase)?Math.max(0,Math.min(1,actor.bitePhase)):0;
 if(reducedMotion)return hunting||phase>0?.12:.035;
 if(phase>0&&phase<1)return .035+.64*Math.sin(Math.PI*phase);
 return actor.mode==='charging'?.52:actor.mode==='windup'?.35:actor.mode==='circling'?.10:actor.mode==='recovering'?.06:hunting?.22:.035;
}

export function oceanHunterJetPower(actor){
 return actor.mode==='charging'?1:actor.mode==='windup'?.85:actor.mode==='pursuing'||actor.mode==='attack'?.80:
  actor.mode==='recovering'?.70:actor.mode==='circling'||actor.mode==='investigating'?.55:actor.mode==='retreating'?.45:.28;
}

/** One reusable six-draw animal. Geometry is identical on phones/desktops,
 * including when the hunter first enters an initially empty population. */
export class OceanHunterRenderer{
 constructor(_world){
  this.group=new THREE.Group();this.group.name='ocean-hunters';this.disposed=false;
  this.geometry=buildOceanHunterAnatomy();this.maps=createCreatureSurfaceMaps('fish-skin',128);
  this.phase={value:0};this.motion={value:1};this.flex=createOceanHunterFlex();this.jawAngle={value:0};this.jetPower={value:.28};
  const skin=()=>applyCreatureSurface(new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.62,metalness:0}),this.maps,.19);
  this.materials={body:applyOceanHunterSwimming(skin(),this.phase,this.motion,false,this.flex),
   fins:applyOceanHunterSwimming(skin(),this.phase,this.motion,true,this.flex),face:applyOceanHunterSwimming(skin(),this.phase,this.motion,false,this.flex),
   jaw:applyOceanHunterSwimming(skin(),this.phase,this.motion,false,this.flex,this.jawAngle),
   glow:applyOceanHunterSwimming(new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.48,emissive:0x226778,emissiveIntensity:.30}),this.phase,this.motion,false,this.flex),
   jets:applyOceanHunterSwimming(new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:1,emissive:0x17395d,emissiveIntensity:.20,transparent:true,opacity:.22,depthWrite:false,side:THREE.DoubleSide}),this.phase,this.motion,false,this.flex,null,this.jetPower)};
  this.materials.jets.forceSinglePass=true;
  this.root=new THREE.Group();this.root.name='ocean-hunter-1';this.root.visible=false;this.group.add(this.root);
  this.roots=new Map([['ocean-hunter-1',this.root]]);this.actorId='ocean-hunter-1';
  this.jawPivot=new THREE.Group();this.jawPivot.position.set(OCEAN_HUNTER_JAW_PIVOT.x,OCEAN_HUNTER_JAW_PIVOT.y,OCEAN_HUNTER_JAW_PIVOT.z);
  this.root.add(this.jawPivot);
  for(const [kind,geometry]of Object.entries(this.geometry)){
   const mesh=new THREE.Mesh(geometry,this.materials[kind]);mesh.name=`ocean-hunter-${kind}`;
   (kind==='jaw'?this.jawPivot:this.root).add(mesh);
  }
 }
 update(world,_time,reducedMotion=false,camera,quality={}){
  if(this.disposed)return;
  const actor=world.oceanHunters?.[0],position=camera?.position??camera;
  if(!actor||actor.inactive||actor.dead||actor.squidRespawnIn>0){this.root.visible=false;return;}
  if(!Number.isFinite(actor.x)||!Number.isFinite(actor.y)||!Number.isFinite(actor.z)||!Number.isFinite(actor.heading)){this.root.visible=false;return;}
  this.root.visible=!position||Math.hypot(actor.x/25-position.x,actor.z/25-position.y,actor.y/25-position.z)<capRenderDistance(quality,160)+25;
  if(!this.root.visible)return;
  const id=typeof actor.id==='string'?actor.id:'ocean-hunter-1';
  if(id!==this.actorId){this.roots.delete(this.actorId);this.roots.set(id,this.root);this.actorId=id;this.root.name=id;}
  this.root.position.set(actor.x/25,actor.z/25,actor.y/25);
  this.root.rotation.set(-(Number.isFinite(actor.pitch)?actor.pitch:0),Math.PI/2-actor.heading,Number.isFinite(actor.bank)?actor.bank:0,'YXZ');
  updateOceanHunterFlex(this.flex,actor,world.elapsed,reducedMotion);
  this.phase.value=this.flex.phase;this.motion.value=reducedMotion?0:1;
  this.jawAngle.value=oceanHunterJawAngle(actor,reducedMotion);this.jawPivot.rotation.x=this.jawAngle.value;
  this.jetPower.value=oceanHunterJetPower(actor);
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;
  for(const geometry of Object.values(this.geometry))geometry.dispose();
  for(const material of Object.values(this.materials))material.dispose();
  this.maps.dispose();this.group.removeFromParent();this.jawPivot.clear();this.root.clear();this.group.clear();this.roots.clear();
 }
}
