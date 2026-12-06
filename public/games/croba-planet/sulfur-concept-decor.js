import * as THREE from './vendor/three.module.js';
import {SULFUR_CONCEPT_DECOR_ANCHORS,SULFUR_ARCH_CANYON,SULFUR_ARCH_PIECES,sampleSulfurArchFace,getSulfurArchCollision} from './sulfur-arch-canyon.js';
import {createSaltCrystalSurface} from './salt-crystal-surface.js';
import {capRenderDistance} from './render-distance.js';
import {createSulfurConceptSaltGeometry,createSulfurConceptRootGeometry,
  createSulfurConceptPlantGeometry,createSulfurConceptCrustGeometry} from './sulfur-concept-anatomy.js';

const UP=new THREE.Vector3(0,1,0);
export const SULFUR_CONCEPT_DECOR_LIMITS=Object.freeze({salt:48,root:4,plant:4,sulfur:24});
const RANGES=Object.freeze({salt:44,root:80,plant:80,sulfur:60});
const OFFSETS=Object.freeze({salt:0,root:0,plant:-.025,sulfur:-.005});
const factories={salt:createSulfurConceptSaltGeometry,plant:createSulfurConceptPlantGeometry,sulfur:createSulfurConceptCrustGeometry};
const triangleCount=g=>(g.index?.count??g.attributes.position.count)/3;
const pieces=new Map(SULFUR_ARCH_PIECES.map(piece=>[piece.id,piece]));

function faceClearance(anchor){
  const piece=pieces.get(anchor.bodyId),f=anchor.triangleIndex*3;
  if(!piece||!Number.isInteger(anchor.triangleIndex)||f<0||f>=piece.indices.length)
    throw new RangeError(`Mineral detail ${anchor.id} needs a real supporting geology face.`);
  const p=new THREE.Vector3(...anchor.position),scratch=new THREE.Vector3();let clearance=Infinity;
  for(let edge=0;edge<3;edge++){
    const a=new THREE.Vector3().fromArray(piece.vertices,piece.indices[f+edge]*3);
    const b=new THREE.Vector3().fromArray(piece.vertices,piece.indices[f+(edge+1)%3]*3);
    new THREE.Line3(a,b).closestPointToPoint(p,true,scratch);clearance=Math.min(clearance,p.distanceTo(scratch)/25);
  }
  return clearance;
}

function plantMaps(){
  const size=64,heights=new Float32Array(size*size),normal=new Uint8Array(size*size*4),roughness=new Uint8Array(size*size*4);
  const hash=(x,y)=>{let n=Math.imul(x+23,374761393)^Math.imul(y+71,668265263);n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967295;};
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const noise=hash(x,y),pore=noise>.95?1:0;heights[y*size+x]=noise*.015-pore*.025;
    const value=Math.round(218+noise*24+pore*10);roughness.set([value,value,value,255],(y*size+x)*4);
  }
  const height=(x,y)=>heights[((y+size)%size)*size+(x+size)%size];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const dx=(height(x-1,y)-height(x+1,y))*.8,dy=(height(x,y-1)-height(x,y+1))*.8,length=Math.hypot(dx,dy,1);
    normal.set([Math.round((dx/length*.5+.5)*255),Math.round((dy/length*.5+.5)*255),Math.round((1/length*.5+.5)*255),255],(y*size+x)*4);
  }
  return[normal,roughness].map((data,index)=>{
    const texture=new THREE.DataTexture(data,size,size);texture.name=`sulfur-pad-${index?'roughness':'pores'}`;
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.generateMipmaps=true;
    texture.minFilter=THREE.LinearMipmapLinearFilter;texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;return texture;
  });
}

function validateAnchors(anchors){
  if(!Array.isArray(anchors))throw new TypeError('Sulfur reference detail requires prepared surface anchors.');
  const ids=new Set(),b=SULFUR_ARCH_CANYON;
  for(const a of anchors){
    if(!a?.id||ids.has(a.id)||!Object.hasOwn(SULFUR_CONCEPT_DECOR_LIMITS,a.category)
      ||!Array.isArray(a.position)||a.position.length!==3||!a.position.every(Number.isFinite)
      ||!Array.isArray(a.normal)||a.normal.length!==3||!a.normal.every(Number.isFinite)
      ||Math.abs(Math.hypot(...a.normal)-1)>.001||!Number.isFinite(a.heading)||!Number.isFinite(a.scale)||a.scale<=0)
      throw new TypeError('Sulfur detail anchors need unique IDs, a category, finite poses and unit supporting normals.');
    if(a.position[0]<b.minX||a.position[0]>b.maxX||a.position[1]<b.minY||a.position[1]>b.maxY)
      throw new RangeError(`Sulfur detail ${a.id} is outside the prepared location.`);
    if(a.category==='root'&&(!Array.isArray(a.drapePoints)||!Array.isArray(a.drapeNormals)||a.drapePoints.length<3
      ||a.drapePoints.length!==a.drapeNormals.length||a.drapePoints.some(p=>!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite))
      ||a.drapeNormals.some(n=>!Array.isArray(n)||n.length!==3||!n.every(Number.isFinite)||Math.abs(Math.hypot(...n)-1)>.001)))
      throw new TypeError(`Root detail ${a.id} needs the real ledge's prepared surface trace.`);
    const surface=sampleSulfurArchFace(a.bodyId,a.triangleIndex,a.u,a.v);
    if(Math.hypot(surface.x-a.position[0],surface.y-a.position[1],surface.z-a.position[2])>.001
      ||surface.normal.x*a.normal[0]+surface.normal.y*a.normal[1]+surface.normal.z*a.normal[2]<.99999)
      throw new Error(`Sulfur detail ${a.id} does not match its physical supporting surface.`);
    ids.add(a.id);
  }
}

function anchorPose(anchor,footprintRadius=0){
  const n=new THREE.Vector3(anchor.normal[0],anchor.normal[2],anchor.normal[1]);
  const pose=new THREE.Object3D();pose.position.set(anchor.position[0]/25,anchor.position[2]/25,anchor.position[1]/25)
    .addScaledVector(n,OFFSETS[anchor.category]);
  pose.quaternion.setFromUnitVectors(UP,n).multiply(new THREE.Quaternion().setFromAxisAngle(UP,anchor.heading));
  pose.scale.setScalar(anchor.scale);
  if(anchor.category==='salt'||anchor.category==='sulfur'){
    const scale=Math.min(anchor.scale,(faceClearance(anchor)-.003)/footprintRadius);
    if(!(scale>0))throw new Error(`Mineral detail ${anchor.id} cannot fit its physical supporting face.`);
    pose.scale.x=pose.scale.z=scale;pose.scale.y=Math.min(1,anchor.scale);
  }
  pose.updateMatrix();return pose;
}

function rootSurfaceTrace(anchor,pose){
  const inverse=pose.matrix.clone().invert(),q=pose.quaternion.clone().invert();
  return{drapePoints:anchor.drapePoints.map(p=>new THREE.Vector3(p[0]/25,p[2]/25,p[1]/25).applyMatrix4(inverse).toArray()),
    drapeNormals:anchor.drapeNormals.map(n=>new THREE.Vector3(n[0],n[2],n[1]).applyQuaternion(q).normalize().toArray()),
    projectSurface:(point,radius)=>{
      const world=point.clone().applyMatrix4(pose.matrix),p={x:world.x*25,y:world.z*25,z:world.y*25};
      if(getSulfurArchCollision(p,radius*anchor.scale*25+.025))return point;
      const contact=getSulfurArchCollision(p,50);
      if(!contact)throw new Error(`Root ${anchor.id} cannot reach its physical supporting ledge.`);
      const n=contact.normal,d=radius*anchor.scale*25*.25;
      return new THREE.Vector3((contact.point.x+n.x*d)/25,(contact.point.z+n.z*d)/25,(contact.point.y+n.y*d)/25).applyMatrix4(inverse);
    }};
}

/** Fixed, surface-seated minerals and reference plants. The seven root meshes
 * follow distinct real ledges, merged once into one range-culled draw. Other
 * anatomy uses three instanced draws. Mobile uses the exact same geometry.
 */
export class SulfurConceptDecorRenderer{
  constructor({anchors=SULFUR_CONCEPT_DECOR_ANCHORS,decorateMaterial}={}){
    validateAnchors(anchors);
    this.group=new THREE.Group();this.group.name='sulfur-concept-minerals-and-plants';this.group.visible=false;
    this.disposed=false;this.anchors=anchors;this.batches={};this.ownedTextures=[];this.visibleAnchors=[];
    this.lastCamera=new THREE.Vector3(Infinity,Infinity,Infinity);this.lastRange=null;
    const salt=createSaltCrystalSurface(128),pads=plantMaps();this.ownedTextures.push(...salt.textures,...pads);
    this.materials={salt:salt.material,root:new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.96}),
      plant:new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.92,normalMap:pads[0],
        roughnessMap:pads[1],normalScale:new THREE.Vector2(.24,.24)}),
      sulfur:new THREE.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.96})};
    salt.material.vertexColors=true;salt.material.roughness=.82;salt.material.clearcoat=.16;
    for(const [kind,material]of Object.entries(this.materials)){
      material.name=`sulfur-concept-${kind}`;material.forceSinglePass=true;decorateMaterial?.(material);
    }
    for(const [kind,factory]of Object.entries(factories)){
      const geometry=factory(),p=geometry.attributes.position;let radius=0;
      for(let i=0;i<p.count;i++)radius=Math.max(radius,Math.hypot(p.getX(i),p.getZ(i)));
      const entries=anchors.filter(a=>a.category===kind).map(anchor=>{
        const pose=anchorPose(anchor,radius);return{anchor,matrix:pose.matrix.clone(),sphere:geometry.boundingSphere.clone().applyMatrix4(pose.matrix)};
      });
      const mesh=new THREE.InstancedMesh(geometry,this.materials[kind],Math.max(1,Math.min(entries.length,SULFUR_CONCEPT_DECOR_LIMITS[kind])));
      mesh.name=`sulfur-concept-${kind}-batch`;mesh.count=0;mesh.visible=false;mesh.castShadow=false;mesh.receiveShadow=true;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.group.add(mesh);
      this.batches[kind]={kind,mesh,entries,triangles:triangleCount(geometry)};
    }
    this.buildRoots(anchors.filter(a=>a.category==='root'));
    this.maxTriangles=Object.values(this.batches).reduce((sum,b)=>sum+b.triangles*SULFUR_CONCEPT_DECOR_LIMITS[b.kind],0);
    if(this.maxTriangles>30000)throw new Error('Sulfur reference detail exceeded its nearby triangle budget.');
    this.group.userData={prepared:true,drawBatches:4,maxTriangles:this.maxTriangles};
  }

  buildRoots(anchors){
    const buffers={position:[],normal:[],color:[],uv:[],plantGlow:[]},entries=[];
    let triangles=0;
    for(const anchor of anchors){
      const pose=anchorPose(anchor),source=createSulfurConceptRootGeometry(rootSurfaceTrace(anchor,pose));
      const rootPaths=source.userData.rootPaths.map(path=>({radii:path.radii.map(r=>r*anchor.scale),
        points:path.points.map(p=>new THREE.Vector3(...p).applyMatrix4(pose.matrix).toArray())}));
      const geometry=source.toNonIndexed();source.dispose();geometry.applyMatrix4(pose.matrix);geometry.computeBoundingSphere();
      const start=buffers.position.length/3;
      for(const name of Object.keys(buffers))for(const value of geometry.attributes[name].array)buffers[name].push(value);
      entries.push({anchor,start,count:geometry.attributes.position.count,sphere:geometry.boundingSphere.clone(),rootPaths});
      triangles=Math.max(triangles,triangleCount(geometry));geometry.dispose();
    }
    const geometry=new THREE.BufferGeometry();
    for(const [name,values]of Object.entries(buffers))geometry.setAttribute(name,new THREE.Float32BufferAttribute(values,name==='uv'?2:name==='plantGlow'?1:3));
    const index=new THREE.BufferAttribute(new Uint32Array(buffers.position.length/3),1);index.setUsage(THREE.DynamicDrawUsage);geometry.setIndex(index);geometry.setDrawRange(0,0);
    geometry.boundingBox=new THREE.Box3();geometry.boundingSphere=new THREE.Sphere();
    const mesh=new THREE.Mesh(geometry,this.materials.root);mesh.name='sulfur-concept-root-batch';mesh.castShadow=false;mesh.receiveShadow=true;mesh.visible=false;this.group.add(mesh);
    this.batches.root={kind:'root',mesh,entries,index,triangles};
  }

  /** Camera uses renderer XYZ metres; prepared positions remain map units. */
  update(camera,quality={}){
    if(this.disposed)return;
    const eye=camera?.position??camera,far=capRenderDistance(quality,80);
    if(!eye||![eye.x,eye.y,eye.z].every(Number.isFinite)){this.hide();return;}
    if(this.lastRange===far&&this.lastCamera.distanceToSquared(eye)<.16)return;
    this.lastRange=far;this.lastCamera.copy(eye);this.visibleAnchors.length=0;
    for(const batch of Object.values(this.batches)){
      const range=Math.min(far,RANGES[batch.kind]);
      const selected=batch.entries.map((entry,index)=>({entry,index,distance:entry.sphere.center.distanceToSquared(eye)}))
        .filter(c=>c.distance<(range+c.entry.sphere.radius)**2).sort((a,b)=>a.distance-b.distance||a.index-b.index)
        .slice(0,SULFUR_CONCEPT_DECOR_LIMITS[batch.kind]);
      this.visibleAnchors.push(...selected.map(c=>c.entry.anchor));
      const {mesh}=batch;mesh.visible=selected.length>0;
      if(batch.kind==='root'){
        let count=0;mesh.geometry.boundingBox.makeEmpty();
        for(const {entry}of selected){
          for(let vertex=entry.start;vertex<entry.start+entry.count;vertex++)batch.index.array[count++]=vertex;
          const box=new THREE.Box3().setFromCenterAndSize(entry.sphere.center,new THREE.Vector3().setScalar(entry.sphere.radius*2));
          mesh.geometry.boundingBox.union(box);
        }
        batch.index.needsUpdate=true;mesh.geometry.setDrawRange(0,count);
        if(count)mesh.geometry.boundingBox.getBoundingSphere(mesh.geometry.boundingSphere);else mesh.geometry.boundingSphere.makeEmpty();
      }else{
        mesh.count=selected.length;selected.forEach(({entry},i)=>mesh.setMatrixAt(i,entry.matrix));
        if(mesh.count){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
      }
    }
    this.group.visible=this.visibleAnchors.length>0;
  }

  hide(){
    this.group.visible=false;this.visibleAnchors.length=0;this.lastCamera.set(Infinity,Infinity,Infinity);
    for(const b of Object.values(this.batches)){b.mesh.visible=false;if(b.kind==='root')b.mesh.geometry.setDrawRange(0,0);else b.mesh.count=0;}
  }

  dispose(){
    if(this.disposed)return;this.disposed=true;
    for(const batch of Object.values(this.batches)){batch.mesh.dispose?.();batch.mesh.geometry.dispose();}
    for(const material of Object.values(this.materials))material.dispose();
    for(const texture of this.ownedTextures)texture.dispose();this.group.removeFromParent();this.group.clear();
  }
}
