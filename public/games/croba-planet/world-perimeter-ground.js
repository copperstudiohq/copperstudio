import * as THREE from './vendor/three.module.js';
import {MAIN_COLLAR_CELLS,SULFUR_COLLAR_CELLS} from './world-perimeter-data.js';
import {getSeabedHeight} from './seabed.js';
import {getSulfuricTerrainHeight} from './sulfur-west-extension.js';
import {SULFUR_ARCH_GRID,SULFUR_ARCH_HEIGHTS,sulfurArchReplacesCell} from './sulfur-arch-canyon.js';

const CANYON_TRIANGLE_OFFSETS=[[0,0],[0,1],[1,0],[1,0],[0,1],[1,1]];

function canyonFloorNormals(grid) {
 const {columns,rows,step}=grid, normals=new Float32Array(columns*rows*3);
 const pointNormal=new THREE.Vector3();
 const height=(x,y)=>SULFUR_ARCH_HEIGHTS[y*columns+x];
 for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
  const left=Math.max(x-1,0),right=Math.min(x+1,columns-1);
  const north=Math.max(y-1,0),south=Math.min(y+1,rows-1);
  const dx=(height(right,y)-height(left,y))/((right-left)*step);
  const dz=(height(x,south)-height(x,north))/((south-north)*step);
  pointNormal.set(-dx,1,-dz).normalize().toArray(normals,(y*columns+x)*3);
 }
 return normals;
}

/** Fixed fifty-unit collar cells sample the prepared core and western heights.
 * No map placement or new height field is generated while loading. Cells
 * extend beneath the outward wall thickness, preventing exposed floor cracks. */
export function createPerimeterGround(region){
 const cells=region==='main'?MAIN_COLLAR_CELLS:region==='sulfur'?SULFUR_COLLAR_CELLS:null;
 if(!cells)throw new TypeError('Perimeter ground needs a known region.');
 const positions=[],colors=[],uvs=[],tint=new THREE.Color();
 const height=(x,y)=>region==='main'?getSeabedHeight(x,y):getSulfuricTerrainHeight(x,y);
 const emit=(x,y)=>{
  const z=height(x,y);positions.push(x/25,z/25,y/25);uvs.push(x/100,y/100);
  if(region==='main')tint.setHex(0xf2e6cf);
  else{
   const vein=.5+.5*Math.sin(x/130+Math.sin(y/180)*2.3),basalt=THREE.MathUtils.smoothstep(vein,.64,.86);
   tint.setHex(0xc8af43).lerp(new THREE.Color(0xca824e),basalt*.93).multiplyScalar(.86+.10*Math.sin(x/38)*Math.cos(y/43)+Math.min(.2,z/1800));
  }
  colors.push(tint.r,tint.g,tint.b);
 };
 for(const[x,y]of cells){
  if(region==='sulfur'&&sulfurArchReplacesCell(x,y))continue;
  for(const[dx,dy]of[[0,0],[0,50],[50,0],[50,0],[0,50],[50,50]])emit(x+dx,y+dy);
 }
 const canyonStart=positions.length;
 if(region==='sulfur'){
  const g=SULFUR_ARCH_GRID;
  for(let row=0;row<g.rows-1;row++)for(let col=0;col<g.columns-1;col++)
   for(const[dx,dy]of CANYON_TRIANGLE_OFFSETS)emit(g.minX+(col+dx)*g.step,g.minY+(row+dy)*g.step);
 }
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.computeVertexNormals();
 if(region==='sulfur'){
  const g=SULFUR_ARCH_GRID,normals=canyonFloorNormals(g),attribute=geometry.attributes.normal.array;
  let cursor=canyonStart;
  for(let row=0;row<g.rows-1;row++)for(let col=0;col<g.columns-1;col++){
   for(const[dx,dy]of CANYON_TRIANGLE_OFFSETS){
    const at=((row+dy)*g.columns+col+dx)*3;
    attribute[cursor++]=normals[at];attribute[cursor++]=normals[at+1];attribute[cursor++]=normals[at+2];
   }
  }
 }
 geometry.computeBoundingBox();geometry.computeBoundingSphere();geometry.userData={prepared:true,region,cells:cells.length,step:50};return geometry;
}
