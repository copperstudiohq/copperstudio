import * as THREE from './vendor/three.module.js';
import {getIceDepth} from './terrain.js';
import {getIceBaseSurface} from './ice-surface.js';
import {createGlacierShellSections} from './glacier-shell-profile.js';
import {islandIceStyle} from './island-ice-style.js';
import {carveBasinIceGeometry} from './basin-cave-renderer.js';
import {createSculptedIslandSections,smoothIslandIceNormals} from './island-ice-sculpture.js';

/** The concave basin shelf keeps its literal top triangulation underneath.
 * A center fan would cut across its open-water side and bury cave approaches.
 * Snow owns the upper cap; this ice draw closes the bottom and vertical rim. */
function createBasinApronGeometry(floe){
 const surface=getIceBaseSurface(floe),p=surface.positions,positions=[],colors=[],edges=new Map();
 const depth=getIceDepth(floe),pale=new THREE.Color(0xe4f0f3),dense=new THREE.Color(0x7bb6c9);
 const point=(index,bottom=false)=>[(p[index*3]-floe.x)/25,bottom?-depth/25:p[index*3+2]/25,(p[index*3+1]-floe.y)/25];
 const triangle=(a,b,c)=>{for(const v of [a,b,c]){positions.push(...v);const tint=v[1]<0?dense:pale;colors.push(tint.r,tint.g,tint.b);}};
 for(let i=0;i<surface.indices.length;i+=3){
  const ids=surface.indices.slice(i,i+3);
  triangle(point(ids[0],true),point(ids[2],true),point(ids[1],true));
  for(let j=0;j<3;j++){
   const a=ids[j],b=ids[(j+1)%3],key=a<b?`${a}:${b}`:`${b}:${a}`;
   if(edges.has(key))edges.delete(key);else edges.set(key,[a,b]);
  }
 }
 for(const [a,b]of edges.values()){
  triangle(point(a),point(a,true),point(b));triangle(point(b),point(a,true),point(b,true));
 }
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geometry.computeVertexNormals();geometry.computeBoundingSphere();
 geometry.userData.basinBorderJoin=true;return geometry;
}

/** Sculpted calving faces stay within the existing physical ice taper. The
 * exact top/base outlines, prepared walking surfaces and cave cuts remain shared. */
export function createFloatingGlacierGeometry(floe,vertices){
 if(!floe||!Number.isFinite(floe.x)||!Number.isFinite(floe.y)||!Array.isArray(vertices)||vertices.length<3||vertices.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))throw new TypeError('Glacier faces need a finite ice volume and at least three outline points.');
 if(floe.basinBorderJoin)return createBasinApronGeometry(floe);
 const depth=getIceDepth(floe),seed=floe.seed??0,positions=[],colors=[];
 const style=islandIceStyle(floe.iceStyle);
 const pale=new THREE.Color(style?.pale??0xe4f0f3),dense=new THREE.Color(style?.deep??0x4b9fb9),tint=new THREE.Color();
 // The basin's exact legacy shell also defines its cut cave mouths.
 const sculpted=floe.biome!=='iceberg-tundra';
 const sections=sculpted?createSculptedIslandSections(floe,vertices):createGlacierShellSections(floe,vertices);
 const area=vertices.reduce((sum,a,i)=>{const b=vertices[(i+1)%vertices.length];return sum+a.x*b.y-b.x*a.y;},0);
 const triangle=(a,b,c)=>{
  for(const p of area>=0?[a,b,c]:[a,c,b]){
   positions.push(...p);
   const fraction=Math.max(0,Math.min(1,-p[1]*25/depth));
   const bubbles=Math.sin((p[0]+floe.x/25)*.31+(p[2]+floe.y/25)*.17+seed*.07)*.035;
   tint.copy(pale).lerp(dense,THREE.MathUtils.clamp(fraction*.82+bubbles,0,1));colors.push(tint.r,tint.g,tint.b);
  }
 };
 for(let layer=0;layer<sections.length-1;layer++)for(let edge=0;edge<sections[layer].length;edge++){
  const next=(edge+1)%sections[layer].length;
  triangle(sections[layer][edge],sections[layer][next],sections[layer+1][edge]);
  triangle(sections[layer][next],sections[layer+1][next],sections[layer+1][edge]);
 }
 const base=sections.at(-1);
 for(let i=0;i<base.length;i++)triangle([0,-depth/25,0],base[i],base[(i+1)%base.length]);
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
 geometry.computeVertexNormals();geometry.computeBoundingSphere();
 if(sculpted)smoothIslandIceNormals(geometry);
 const result=carveBasinIceGeometry(geometry,floe);result.userData.glacialSculpture=true;return result;
}
