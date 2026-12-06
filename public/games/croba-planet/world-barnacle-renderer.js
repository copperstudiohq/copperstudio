import * as THREE from './vendor/three.module.js';
import {createBarnacleGeometry,createBarnacleMaterial} from './cave-barnacle-renderer.js';
import {createWorldBarnacleSites} from './world-barnacle-sites.js';
import {getSaltCave} from './salt-cave.js';
import {updateInstancedWindBounds} from './render-visibility.js';

const UP=new THREE.Vector3(0,1,0),LIMIT=160,RANGE=38,SPIRE_RANGE=24;
const COLORS=Object.freeze({'arctic':0xd8e5ed,'blue-ocean':0xb8b4d7,'shell-field':0xf4dcc0,
 'blue-kelp-forest':0x9cc8dc,'orange-grass-field':0xe3be79,'cliff-biome':0xc5d6dc,'jellyfish-spires':0xc3bba4});

/** One shared nearby batch for submerged colonies. The existing private
 * Salt Cave batch keeps its own water treatment and wall colonies. */
export class WorldBarnacleRenderer{
 constructor(world,materials){
  this.group=new THREE.Group();this.group.name='barnacles-across-croba';this.time={value:0};this.disposed=false;
  this.geometry=createBarnacleGeometry();this.material=createBarnacleMaterial(materials,this.time);this.sites=createWorldBarnacleSites(world);this.visibleSites=[];
  this.mesh=new THREE.InstancedMesh(this.geometry,this.material,LIMIT);this.mesh.name='nearby-world-barnacle-colonies';this.mesh.count=0;this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.group.add(this.mesh);
  const pose=new THREE.Object3D(),normal=new THREE.Vector3(),spin=new THREE.Quaternion();
  this.placements=this.sites.map((site,index)=>{
   const height=site.source==='jelly-spire'?.55:1;
   normal.set(site.normal.x,site.normal.y,site.normal.z);pose.position.set(site.x/25,site.z/25,site.y/25).addScaledVector(normal,-.025*height);pose.quaternion.setFromUnitVectors(UP,normal);spin.setFromAxisAngle(UP,site.angle);pose.quaternion.multiply(spin);pose.scale.set(site.scale,site.scale*height,site.scale);pose.updateMatrix();
   return{site,index,matrix:pose.matrix.clone(),position:pose.position.clone(),color:new THREE.Color(COLORS[site.biome]??0xffffff)};
  });this.lastCamera=new THREE.Vector3(Infinity,Infinity,Infinity);this.visibleKey=null;
  const colonies=new Map();this.floorPlacements=[];
  for(const placement of this.placements){
   if(placement.site.source!=='jelly-spire'){this.floorPlacements.push(placement);continue;}
   let colony=colonies.get(placement.site.spireId);
   if(!colony){colony={id:placement.site.spireId,placements:[],box:new THREE.Box3()};colonies.set(colony.id,colony);}
   colony.placements.push(placement);colony.box.expandByPoint(placement.position);
  }
  this.spireColonies=[...colonies.values()];
 }
 update(camera,time,reducedMotion=false){
  if(this.disposed)return;this.time.value=reducedMotion?0:time;
  if(getSaltCave(camera.x*25,camera.z*25,camera.y*25)){
   this.group.visible=false;this.mesh.count=0;this.visibleSites=[];this.visibleKey=null;this.lastCamera.set(Infinity,Infinity,Infinity);return;
  }
  if(this.lastCamera.distanceToSquared(camera)<.25)return;this.lastCamera.copy(camera);
  const candidates=[];
  for(const p of this.floorPlacements){
   const d=p.position.distanceToSquared(camera);if(d<RANGE*RANGE)candidates.push({placements:[p],d,index:p.index});
  }
  // Dense rock fields retain complete nearby coverage. Selecting individual
  // shells would spend the same pool on fragments of many different spikes.
  for(const colony of this.spireColonies){
   if(colony.box.distanceToPoint(camera)>SPIRE_RANGE)continue;
   const d=Math.min(...colony.placements.map(p=>p.position.distanceToSquared(camera)));
   if(d<SPIRE_RANGE*SPIRE_RANGE)candidates.push({placements:colony.placements,d,index:colony.placements[0].index});
  }
  candidates.sort((a,b)=>a.d-b.d||a.index-b.index);
  const near=[];
  for(const candidate of candidates){
   if(near.length+candidate.placements.length>LIMIT)continue;
   for(const p of candidate.placements)near.push({p,index:p.index});
  }
  near.sort((a,b)=>a.index-b.index);const key=near.map(p=>p.index).join(',');
  this.group.visible=near.length>0;this.visibleSites=near.map(p=>p.p.site);
  if(this.visibleKey===key)return;this.visibleKey=key;this.mesh.count=near.length;
  near.forEach(({p},i)=>{this.mesh.setMatrixAt(i,p.matrix);this.mesh.setColorAt(i,p.color);});
  if(near.length){this.mesh.instanceMatrix.needsUpdate=true;this.mesh.instanceColor.needsUpdate=true;updateInstancedWindBounds(this.mesh,.028,.02);}
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.mesh.dispose();this.geometry.dispose();this.material.dispose();this.group.removeFromParent();this.group.clear();}
}
