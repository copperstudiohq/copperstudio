import * as THREE from './vendor/three.module.js';
import {SULFUR_CACTUS_SITES} from './sulfur-cactus-data.js';
import {createSulfurCactusGeometry} from './sulfur-cactus-geometry.js';
import {getSulfuricGround} from './sulfuric-biome.js';
import {capRenderDistance} from './render-distance.js';

const finitePoint=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
const FAR=85,MAX_VISIBLE=24;

/** Fixed, passable Sulfuric Land flora. Three shared opaque batches, no lights,
 * particle systems, extra shadow passes or per-frame botanical simulation. */
export class SulfurCactusRenderer{
  constructor(){
    this.group=new THREE.Group();this.group.name='sulfur-root-fig-cacti';this.group.visible=false;
    this.disposed=false;this.batches=[];this.entries=[];this.lastCamera=new THREE.Vector3(Infinity,Infinity,Infinity);
    this.material=new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.89,metalness:0,side:THREE.DoubleSide});
    this.material.name='rough-root-fig-cactus-skin';this.material.forceSinglePass=true;
    const transform=new THREE.Object3D();
    SULFUR_CACTUS_SITES.forEach(([x,y,scale,heading,variant],id)=>{
      const ground=getSulfuricGround(x,y);
      if(!Number.isFinite(ground))throw new Error(`Root-fig cactus ${id} is outside Sulfuric Land.`);
      transform.position.set(x/25,ground/25+.012,y/25);
      transform.rotation.set(0,heading,0);transform.scale.setScalar(scale);transform.updateMatrix();
      this.entries.push({id,variant,position:transform.position.clone(),matrix:transform.matrix.clone()});
    });
    for(let variant=0;variant<3;variant++){
      const entries=this.entries.filter(entry=>entry.variant===variant),geometry=createSulfurCactusGeometry(variant);
      const mesh=new THREE.InstancedMesh(geometry,this.material,entries.length);
      mesh.name=`root-fig-cactus-colonies-${variant}`;mesh.count=0;mesh.visible=false;
      mesh.castShadow=false;mesh.receiveShadow=true;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.batches.push({entries,mesh});this.group.add(mesh);
    }
  }
  /** @param {{x:number,y:number,z:number}} camera Render-space position, metres.
   * @param {{renderDistance?:number,mobile?:boolean}} [quality] */
  update(camera,quality={}){
    if(this.disposed||!finitePoint(camera))return;
    const far=capRenderDistance(quality,FAR);
    if(this.cullRange===far&&this.lastCamera.distanceToSquared(camera)<.16)return;
    this.cullRange=far;this.lastCamera.copy(camera);
    const visible=this.entries.map(entry=>({entry,distance:entry.position.distanceToSquared(camera)}))
      .filter(({distance})=>distance<far*far).sort((a,b)=>a.distance-b.distance).slice(0,MAX_VISIBLE);
    const selection=new Set(visible.map(({entry})=>entry.id));
    for(const {entries,mesh} of this.batches){
      let count=0;
      for(const entry of entries)if(selection.has(entry.id))mesh.setMatrixAt(count++,entry.matrix);
      mesh.count=count;mesh.visible=count>0;
      if(count){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
    }
    this.group.visible=visible.length>0;
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;
    this.batches.forEach(({mesh})=>{mesh.dispose();mesh.geometry.dispose();});
    this.material.dispose();this.group.removeFromParent();this.group.clear();
  }
}
