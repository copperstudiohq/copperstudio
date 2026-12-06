import * as THREE from './vendor/three.module.js';
import {SPIRE_SURFACE_MOSS_MESH as DATA} from './prepared-spire-surface-moss-data.js';
import {createSpiresGrowthMaterial} from './spires-growth-anatomy.js';
import {SPIRE_MOSS_FORMAT,SPIRE_MOSS_STYLES,decodeSpireMossBase64} from './spire-moss-codec.js';
import {SPIRE_MOSS_COVERAGE} from './spire-moss-coverage.js';
export const SPIRE_SURFACE_MOSS_LIMITS=Object.freeze({range:60,spires:32,triangles:48000});

/** A single opaque pooled draw: exact rock-conforming cushions plus fuzzy
 * crossed fronds, all authored offline. Mobile uses the same surface geometry. */
export class SpireSurfaceMossRenderer{
  constructor({decorateMaterial}={}){
    this.group=new THREE.Group();this.group.name='spire-exact-surface-moss';this.disposed=false;
    this.geometry=new THREE.BufferGeometry();
    if(DATA.encoding!==SPIRE_MOSS_FORMAT.name||DATA.stride!==SPIRE_MOSS_FORMAT.stride)throw new Error('Unsupported prepared surface-moss format.');
    const bytes=decodeSpireMossBase64(DATA.packed),view=new DataView(bytes.buffer),indexBytes=decodeSpireMossBase64(DATA.indices),indexView=new DataView(indexBytes.buffer);
    if(bytes.length!==DATA.vertices*DATA.stride||indexBytes.length!==DATA.indexCount*2)throw new Error('Prepared surface-moss vertices or indices are truncated.');
    const positions=new Float32Array(DATA.vertices*3),normals=new Int8Array(DATA.vertices*3),colors=new Uint16Array(DATA.vertices*3),
      parts=new Uint8Array(DATA.vertices),fiberUVs=new Uint8Array(DATA.vertices*2),seeds=new Uint16Array(DATA.vertices),glow=new Uint8Array(DATA.vertices);
    const palette=SPIRE_MOSS_STYLES.map(style=>new THREE.Color(style.color));
    this.sourceIndex=new Uint32Array(DATA.indexCount);
    for(const entry of DATA.entries){
      for(let local=0;local<entry.vertices;local++){
        const i=entry.vertexStart+local,offset=i*DATA.stride,styleId=view.getUint8(offset+9),style=SPIRE_MOSS_STYLES[styleId];
        if(!style)throw new Error(`Unknown surface-moss vertex style ${styleId}.`);
        for(let axis=0;axis<3;axis++){
          positions[i*3+axis]=entry.origin[axis]+view.getInt16(offset+axis*2,true)*SPIRE_MOSS_FORMAT.positionStep;
          normals[i*3+axis]=view.getInt8(offset+6+axis);
          colors[i*3+axis]=Math.round((axis===0?palette[styleId].r:axis===1?palette[styleId].g:palette[styleId].b)*65535);
        }
        parts[i]=style.part;fiberUVs[i*2]=style.uv[0]*255;fiberUVs[i*2+1]=style.uv[1]*255;
        seeds[i]=view.getUint16(offset+10,true);glow[i]=Math.round(style.glow*255);
      }
      for(let index=entry.start;index<entry.start+entry.count;index++){
        const local=indexView.getUint16(index*2,true);
        if(local>=entry.vertices)throw new Error(`Surface-moss index escapes ${entry.id}.`);
        this.sourceIndex[index]=entry.vertexStart+local;
      }
    }
    for(const [name,array,size,normalized]of[['position',positions,3,false],['normal',normals,3,true],['color',colors,3,true],
      ['mossPart',parts,1,false],['mossFiberUV',fiberUVs,2,true],['mossFiberSeed',seeds,1,true],['plantGlow',glow,1,true]])
      this.geometry.setAttribute(name,new THREE.BufferAttribute(array,size,normalized));
    this.geometry.setAttribute('mossCoverageDepth',this.geometry.attributes.mossFiberSeed);
    this.index=new THREE.BufferAttribute(new Uint32Array(Math.min(DATA.indexCount,SPIRE_SURFACE_MOSS_LIMITS.triangles*3)),1);this.index.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setIndex(this.index);this.geometry.setDrawRange(0,0);this.geometry.boundingBox=new THREE.Box3();this.geometry.boundingSphere=new THREE.Sphere();
    this.geometry.userData={prepared:true,coverageFraction:SPIRE_MOSS_COVERAGE,triangles:DATA.indexCount/3,fronds:DATA.entries.reduce((sum,e)=>sum+e.fronds,0),quantizationMetres:SPIRE_MOSS_FORMAT.positionStep};
    // The existing submarine cushions and these rock-conforming mats use
    // the same purple moss material, leaf fuzz and texture owner.
    this.material=createSpiresGrowthMaterial('moss',{value:0},{conforming:true});
    decorateMaterial?.(this.material);
    this.mesh=new THREE.Mesh(this.geometry,this.material);this.mesh.name='spire-conforming-moss-and-fuzz-batch';
    this.mesh.castShadow=false;this.mesh.receiveShadow=true;this.group.add(this.mesh);
    this.entries=DATA.entries.map((entry,order)=>{
      const b=entry.bounds,box=new THREE.Box3(new THREE.Vector3(b.minX/25-.16,b.minZ/25-.16,b.minY/25-.16),
        new THREE.Vector3(b.maxX/25+.16,b.maxZ/25+.16,b.maxY/25+.16));
      return{...entry,order,box,sphere:box.getBoundingSphere(new THREE.Sphere()),visible:false,distance:Infinity};
    });
    this.bounds=new THREE.Box3();this.visibleCount=0;this.group.visible=false;this.candidates=[];
    this.lastEye=new THREE.Vector3(Infinity,Infinity,Infinity);this.lastRange=null;
  }
  update(camera,range=SPIRE_SURFACE_MOSS_LIMITS.range){
    if(this.disposed)return;
    const eye=camera?.position??camera,valid=eye&&[eye.x,eye.y,eye.z].every(Number.isFinite);
    const distance=Math.min(Number.isFinite(range)&&range>0?range:SPIRE_SURFACE_MOSS_LIMITS.range,SPIRE_SURFACE_MOSS_LIMITS.range);
    if(valid&&this.lastEye.distanceToSquared(eye)<.16&&this.lastRange===distance)return;
    if(valid)this.lastEye.copy(eye);else this.lastEye.set(Infinity,Infinity,Infinity);this.lastRange=distance;
    this.candidates.length=0;
    for(const entry of this.entries){
      entry.visible=false;entry.distance=valid?entry.sphere.center.distanceToSquared(eye):Infinity;
      if(valid&&entry.distance<(distance+entry.sphere.radius)**2)this.candidates.push(entry);
    }
    this.candidates.sort((a,b)=>a.distance-b.distance||a.order-b.order);
    let cursor=0;this.bounds.makeEmpty();this.visibleCount=0;
    for(const entry of this.candidates){
      if(this.visibleCount>=SPIRE_SURFACE_MOSS_LIMITS.spires)break;
      if(cursor+entry.count>this.index.count)continue;
      entry.visible=true;this.visibleCount++;
      for(let index=entry.start;index<entry.start+entry.count;index++)this.index.array[cursor++]=this.sourceIndex[index];
      this.bounds.union(entry.box);
    }
    this.index.clearUpdateRanges();if(cursor)this.index.addUpdateRange(0,cursor);this.index.needsUpdate=true;
    this.geometry.setDrawRange(0,cursor);this.group.visible=this.mesh.visible=cursor>0;
    this.geometry.boundingBox.copy(this.bounds);
    if(cursor)this.bounds.getBoundingSphere(this.geometry.boundingSphere);else this.geometry.boundingSphere.makeEmpty();
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;this.geometry.dispose();this.material.dispose();
    this.group.removeFromParent();this.group.clear();
  }
}
