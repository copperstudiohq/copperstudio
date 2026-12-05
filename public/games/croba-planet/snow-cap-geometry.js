import * as THREE from './vendor/three.module.js';
import {getIceSurface} from './ice-surface.js';

/** Smooth normals are accumulated on the shared physical vertices before the
 * renderer expands triangles for its planar material UVs. Expansion first
 * gives each snow triangle a separate normal and visible flat faces. */
export function createSnowCapGeometry(floe){
  const surface=getIceSurface(floe),positions=new Float32Array(surface.positions.length);
  for(let i=0;i<surface.positions.length;i+=3){
    positions[i]=(surface.positions[i]-floe.x)/25;
    positions[i+1]=surface.positions[i+2]/25+.006;
    positions[i+2]=(surface.positions[i+1]-floe.y)/25;
  }
  const welded=new Map(),remap=[];
  for(let i=0;i<positions.length;i+=3){
    const key=[positions[i],positions[i+1],positions[i+2]].map(n=>n.toFixed(5)).join(':');
    if(!welded.has(key))welded.set(key,i/3);remap.push(welded.get(key));
  }
  const indexed=new THREE.BufferGeometry();indexed.setAttribute('position',new THREE.BufferAttribute(positions,3));
  indexed.setIndex(surface.indices.map(index=>remap[index]));indexed.computeVertexNormals();
  const geometry=indexed.toNonIndexed();indexed.dispose();
  const p=geometry.attributes.position,uv=new Float32Array(p.count*2);
  for(let i=0;i<p.count;i++){uv[i*2]=p.getX(i);uv[i*2+1]=p.getZ(i);}
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));geometry.userData.snowCap=true;
  geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
}
