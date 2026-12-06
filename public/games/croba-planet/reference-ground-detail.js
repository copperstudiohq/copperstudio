import * as THREE from './vendor/three.module.js';
import {uploadAttributePrefix} from './dynamic-attribute-upload.js';
import {REFERENCE_GROUND_KINDS as KINDS,REFERENCE_GROUND_MODELS as MODELS,REFERENCE_GROUND_PATCHES as PATCHES,
  REFERENCE_GROUND_SITES as SITES} from './reference-ground-detail-data.js';
export {REFERENCE_GROUND_KINDS,REFERENCE_GROUND_BIOMES,REFERENCE_GROUND_PATCHES} from './reference-ground-detail-data.js';

export const REFERENCE_GROUND_LIMITS=Object.freeze({desktop:1500,mobile:900,range:24});
const PALETTES=[[0x657980,0x89979b,0xa3adb0,0x788b91,0x52676e,0xb7c1c1,0x94a9ae,0xc0cbce],
  [0x4a4e4f,0x646b6b,0x878d88,0xb5ab56,0x444b4c,0xa7aaa0,0xc0b659,0x856d4a],
  [0x454b50,0x5d6368,0x6a7074,0x7c8388,0x535960,0x8c9295,0x626b72,0x394147]];

/** Decode literal authored records; never samples terrain or chooses positions. */
export function decodeReferenceGroundDetails(data=SITES){
  if(data?.encoding!=='ground-fragments-24-v1'||data.stride!==24||!Number.isInteger(data.count)||data.count<0)
    throw new Error('Unsupported prepared ground-fragment format.');
  const binary=atob(data.packed),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  if(bytes.length!==data.count*24)throw new Error('Prepared ground-fragment records are truncated.');
  const view=new DataView(bytes.buffer),position=new Float32Array(data.count*3),normal=new Float32Array(data.count*3),
    scale=new Float32Array(data.count*3),kind=new Uint8Array(data.count),biome=new Uint8Array(data.count),yaw=new Float32Array(data.count),color=new Uint8Array(data.count);
  for(let i=0;i<data.count;i++){
    const at=i*24,diameter=view.getUint16(at+18,true)/1000,height=view.getUint8(at+20)/1000;
    for(let axis=0;axis<3;axis++){position[i*3+axis]=view.getFloat32(at+axis*4,true);normal[i*3+axis]=view.getInt8(at+12+axis)/127;}
    scale.set([diameter,height,diameter*view.getUint8(at+21)/255],i*3);
    kind[i]=view.getUint8(at+15);biome[i]=view.getUint8(at+16);yaw[i]=view.getUint8(at+17)/256*Math.PI*2;color[i]=view.getUint8(at+22);
    if(kind[i]>=KINDS.length||biome[i]>=3||color[i]>=8||diameter<.02||diameter>.28||height<=0
      ||![...position.subarray(i*3,i*3+3),...normal.subarray(i*3,i*3+3)].every(Number.isFinite))throw new Error(`Invalid prepared ground fragment ${i}.`);
  }
  return{count:data.count,position,normal,scale,kind,biome,yaw,color};
}
export function createReferenceGroundDetailGeometry(kind){
  const model=MODELS[kind];if(!model)throw new RangeError(`Unknown ground-fragment model: ${kind}.`);
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(model.positions,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(model.normals,3));if(model.indices)geometry.setIndex(model.indices);
  const uv=new Float32Array(model.positions.length/3*2),colors=new Float32Array(model.positions.length);
  for(let i=0;i<model.positions.length/3;i++){
    uv[i*2]=model.positions[i*3]+.5;uv[i*2+1]=model.positions[i*3+2]+.5;
    colors.fill(.87+model.positions[i*3+1]*.13,i*3,i*3+3);
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  geometry.computeBoundingBox();geometry.computeBoundingSphere();geometry.userData={prepared:true,kind,triangles:model.triangles};return geometry;
}

/** Five opaque pools, a global nearest-object budget, and fixed cached poses.
 * Mobile changes only the visible count, never the authored model or placement. */
export class ReferenceGroundDetailRenderer{
  constructor({decorateMaterial,mobile=false}={}){
    this.group=new THREE.Group();this.group.name='reference-physical-ground-fragments';this.disposed=false;this.mobile=mobile;this.data=decodeReferenceGroundDetails();this.batches={};
    this.poses=new Float32Array(this.data.count*16);this.positions=new Float32Array(this.data.count*3);this.colors=new Float32Array(this.data.count*3);
    this.selection=new Int32Array(1500);this.distances=new Float64Array(1500);this.count=0;this.limit=1500;
    this.lastCamera=new THREE.Vector3(Infinity,Infinity,Infinity);this.lastLimit=0;this.lastRange=-1;
    const pose=new THREE.Object3D(),normal=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),spin=new THREE.Quaternion(),color=new THREE.Color();
    for(const kind of KINDS){
      const geometry=createReferenceGroundDetailGeometry(kind),material=new THREE.MeshStandardMaterial({name:`reference-ground-${kind}`,color:0xffffff,vertexColors:true,roughness:kind==='ice'?.40:.92,metalness:0});
      material.userData.referenceGroundDetail={kind};decorateMaterial?.(material,{kind});
      const mesh=new THREE.InstancedMesh(geometry,material,1500);mesh.name=`nearby-${kind}-fragments`;mesh.count=0;mesh.visible=false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.setColorAt(0,new THREE.Color());mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow=false;mesh.receiveShadow=true;mesh.boundingSphere=new THREE.Sphere();this.group.add(mesh);
      this.batches[kind]={mesh,geometry,material,bounds:new THREE.Box3(),count:0};
    }
    for(let i=0;i<this.data.count;i++){
      const at=i*3;normal.set(this.data.normal[at],this.data.normal[at+2],this.data.normal[at+1]).normalize();
      pose.position.set(this.data.position[at]/25,this.data.position[at+2]/25,this.data.position[at+1]/25).addScaledVector(normal,-Math.min(.0015,this.data.scale[at+1]*.08));
      pose.quaternion.setFromUnitVectors(up,normal).multiply(spin.setFromAxisAngle(up,this.data.yaw[i]));pose.scale.fromArray(this.data.scale,at);pose.updateMatrix();
      pose.matrix.toArray(this.poses,i*16);pose.position.toArray(this.positions,at);
      color.setHex(this.data.kind[i]===3?[0xb3d6df,0xd1e4e7,0x89bdcb,0xe0ebec][this.data.color[i]%4]
        :this.data.kind[i]===4?[0xb9a04e,0xd1b958,0x988b58,0xb7a66f][this.data.color[i]%4]:PALETTES[this.data.biome[i]][this.data.color[i]]);
      color.toArray(this.colors,at);
    }
    this.patches=PATCHES.map(p=>{const box=new THREE.Box3();for(let i=p.start;i<p.start+p.count;i++)box.expandByPoint(new THREE.Vector3().fromArray(this.positions,i*3));box.expandByScalar(.35);return{...p,box};});
    this.matrix=new THREE.Matrix4();this.color=new THREE.Color();this.point=new THREE.Vector3();this.group.visible=false;
    this.group.userData={prepared:true,sites:this.data.count,models:KINDS.length,maximumVisible:1500,maximumTriangles:1500*Math.max(...Object.values(MODELS).map(m=>m.triangles))};
  }
  offer(index,distance){
    if(this.count<this.limit){let child=this.count++;while(child>0){const parent=(child-1)>>1;if(this.distances[parent]>=distance)break;this.selection[child]=this.selection[parent];this.distances[child]=this.distances[parent];child=parent;}this.selection[child]=index;this.distances[child]=distance;return;}
    if(distance>=this.distances[0])return;let parent=0;
    while(true){let child=parent*2+1;if(child>=this.count)break;if(child+1<this.count&&this.distances[child+1]>this.distances[child])child++;if(this.distances[child]<=distance)break;this.selection[parent]=this.selection[child];this.distances[parent]=this.distances[child];parent=child;}
    this.selection[parent]=index;this.distances[parent]=distance;
  }
  update(camera,quality,renderDistance=24){
    if(this.disposed)return;const eye=camera?.position??camera;
    if(!eye||![eye.x,eye.y,eye.z].every(Number.isFinite)){this.group.visible=false;for(const b of Object.values(this.batches)){b.mesh.count=0;b.mesh.visible=false;}this.lastLimit=0;return;}
    const range=Math.min(24,Number.isFinite(renderDistance)?Math.max(0,renderDistance):24);
    const cap=(quality?.mobile??this.mobile)?REFERENCE_GROUND_LIMITS.mobile:REFERENCE_GROUND_LIMITS.desktop;
    const scale=THREE.MathUtils.clamp(quality?.groundScale??1,.5,1);
    const limit=Math.floor(cap*scale);
    if(this.lastLimit===limit&&this.lastRange===range&&this.lastCamera.distanceToSquared(eye)<.25**2)return;
    this.lastCamera.copy(eye);this.lastLimit=limit;this.lastRange=range;this.limit=limit;this.count=0;
    if(range>0)for(const patch of this.patches){if(patch.box.distanceToPoint(eye)>range)continue;
      for(let i=patch.start;i<patch.start+patch.count;i++){const at=i*3,d=(eye.x-this.positions[at])**2+(eye.y-this.positions[at+1])**2+(eye.z-this.positions[at+2])**2;if(d<=range*range)this.offer(i,d);}
    }
    for(const b of Object.values(this.batches)){b.count=0;b.bounds.makeEmpty();}
    for(let slot=0;slot<this.count;slot++){
      const i=this.selection[slot],b=this.batches[KINDS[this.data.kind[i]]];this.matrix.fromArray(this.poses,i*16);b.mesh.setMatrixAt(b.count,this.matrix);
      this.color.fromArray(this.colors,i*3);b.mesh.setColorAt(b.count++,this.color);this.point.fromArray(this.positions,i*3);b.bounds.expandByPoint(this.point);
    }
    for(const b of Object.values(this.batches)){
      b.mesh.count=b.count;b.mesh.visible=b.count>0;
      uploadAttributePrefix(b.mesh.instanceMatrix,b.count);
      uploadAttributePrefix(b.mesh.instanceColor,b.count);
      if(b.count)b.bounds.expandByScalar(.35).getBoundingSphere(b.mesh.boundingSphere);else b.mesh.boundingSphere.makeEmpty();
    }
    this.group.visible=this.count>0;
  }
  dispose(){if(this.disposed)return;this.disposed=true;for(const b of Object.values(this.batches)){b.mesh.dispose();b.geometry.dispose();b.material.dispose();}this.group.removeFromParent();this.group.clear();}
}
