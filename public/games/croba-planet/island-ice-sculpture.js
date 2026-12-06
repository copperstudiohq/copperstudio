import * as THREE from './vendor/three.module.js';
import {getIceDepth,getIceScale} from './terrain.js';
import {getIceSurfaceHeight} from './ice-surface.js';

const clamp=(value,low=0,high=1)=>Math.max(low,Math.min(high,value));
const smooth=value=>{const t=clamp(value);return t*t*(3-2*t);};
const CREASE_COSINE=Math.cos(70*Math.PI/180);

/** Fixed-detail, device-independent melt pockets and rolled calving lips.
 * Positions are local render metres, Y up. Top and bottom keep the literal
 * outline; every other point stays inside the same physical ice section.
 * Twelve rings and at most eight columns per old edge bound the body to184
 * triangles per edge, including its existing separately emitted bottom cap.
 */
export function createSculptedIslandSections(floe,vertices){
  if(!floe||!Array.isArray(vertices)||vertices.length<3
    ||vertices.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))
    throw new TypeError('Island ice sculpture needs a finite authored outline.');
  const depthUnits=getIceDepth(floe),depth=depthUnits/25,seed=floe.seed??0;
  const rimHeights=Array.isArray(floe.rimHeights)&&floe.rimHeights.length===vertices.length
    &&floe.rimHeights.every(Number.isFinite)?floe.rimHeights:null;
  const lip=Math.min(.60,depth*.23);
  const depths=[0,lip*.18,lip*.55,lip,
    ...[.14,.29,.45,.61,.75,.87,.95,1].map(t=>lip+(depth-lip)*t)];
  const columns=[];let perimeter=0,maxSpacing=0;
  for(let edge=0;edge<vertices.length;edge++){
    const a=vertices[edge],b=vertices[(edge+1)%vertices.length];
    const length=Math.hypot(b.x-a.x,b.y-a.y)/25;
    // Authored rounded rims already subdivide each old corner. Short arcs
    // need one column, rather than multiplying their detail a second time.
    const minimum=floe.roundedIceRim?(length<=1.5?1:2):3;
    const count=clamp(Math.ceil(length/2.7),minimum,8);
    maxSpacing=Math.max(maxSpacing,length/count);
    for(let i=0;i<count;i++){
      const t=i/count,x=(a.x+(b.x-a.x)*t-floe.x)/25,z=(a.y+(b.y-a.y)*t-floe.y)/25;
      const radius=Math.hypot(x,z);
      const phase=(floe.x/25+x)*.34+(floe.y/25+z)*.21+seed*.031;
      const broad=.5+.5*Math.sin(phase+.55*Math.sin(phase*.47+seed*.017));
      // Literal heights retain each original height-field plane break. A
      // boundary query can miss its triangle by floating-point normalization.
      const top=floe.roundedIceRim?(rimHeights?
        (rimHeights[edge]+(rimHeights[(edge+1)%vertices.length]-rimHeights[edge])*t)/25:
        (getIceSurfaceHeight(floe,floe.x+x*25,floe.y+z*25)-(floe.z??0))/25):0;
      columns.push({x,z,radius,phase,broad,top,along:perimeter+length*t});
    }
    perimeter+=length;
  }
  // Broad scallops are sampled by at least 2.7 columns even on the longest
  // face. Their phase closes around the coast instead of making a seam.
  const pocketCycles=Math.max(2,Math.round(perimeter/Math.max(5,maxSpacing*2.7)));
  const toothCycles=Math.max(2,Math.round(perimeter/Math.max(6.5,maxSpacing*2.3)));
  for(const column of columns){
    const phase=column.along/perimeter*Math.PI*2*pocketCycles+seed*.017;
    column.pocket=(.5+.5*Math.sin(phase+.65*Math.sin(column.phase*.47)))**1.4;
    const toothPhase=column.along/perimeter*toothCycles+seed*.00073;
    const saw=1-Math.abs(((toothPhase%1+1)%1)*2-1);
    column.toothPower=1+.98*saw*(.70+.30*column.broad)+.16*(.5+.5*Math.sin(column.phase*.37+seed*.013));
  }
  return depths.map((nominal,layer)=>columns.map(column=>{
    const {x,z,radius,phase,broad,pocket,top}=column;
    if(layer===0)return[x,top,z];
    if(layer===depths.length-1){const scale=getIceScale(floe,-depthUnits);return[x*scale,-depth,z*scale];}
    // A monotone power warp lifts broad melt slots between downward teeth.
    // Depth remains strictly ordered, while metre-scale calving replaces the
    // former nearly horizontal skirt. The literal base never moves.
    const u=clamp((nominal-lip)/(depth-lip));
    const distance=nominal<=lip?nominal:lip+(depth-lip)*u**column.toothPower;
    const fraction=distance/depth;
    const amplitude=Math.min(1.40,Math.max(.40,Math.min(floe.rx,floe.ry)/25*.14),radius*.18);
    const roll=Math.sin(Math.PI/2*clamp(distance/lip))**1.5;
    const baseFade=smooth((1-fraction)/.14);
    const depthWave=.5+.5*Math.sin(distance*.95+phase*.55+layer*.20);
    const hollow=amplitude*roll*baseFade*(.06+.15*broad+.68*pocket+.11*depthWave);
    // The clipped walking field may reach above the former level rim. Match
    // that exact edge, then blend its height into the rounded upper shoulder.
    // A longer blend for an unusually negative cap also keeps layer order.
    const capBlend=1-smooth(distance/Math.max(lip,-top*2));
    const height=-distance+top*capBlend,scale=getIceScale(floe,height*25);
    const radial=radius>1e-8?Math.max(0,scale-hollow/radius):scale;
    return[x*radial,height,z*radial];
  }));
}

/** Area-weighted normals join duplicated triangle vertices across the curved
 * shell. Sharp fracture turns and the bottom rim keep their original crease.
 * This changes shading only: no welding, topology changes or shader passes.
 */
export function smoothIslandIceNormals(geometry){
  const positions=geometry?.attributes?.position;
  if(!positions||positions.count%3)throw new TypeError('Island ice normals need non-indexed triangle positions.');
  const normals=new Float32Array(positions.count*3),faces=new Float64Array(positions.count*3),groups=new Map();
  for(let i=0;i<positions.count;i+=3){
    const ax=positions.getX(i),ay=positions.getY(i),az=positions.getZ(i);
    const bx=positions.getX(i+1)-ax,by=positions.getY(i+1)-ay,bz=positions.getZ(i+1)-az;
    const cx=positions.getX(i+2)-ax,cy=positions.getY(i+2)-ay,cz=positions.getZ(i+2)-az;
    const nx=by*cz-bz*cy,ny=bz*cx-bx*cz,nz=bx*cy-by*cx;
    for(let j=0;j<3;j++){
      const index=i+j;faces[index*3]=nx;faces[index*3+1]=ny;faces[index*3+2]=nz;
      const key=[positions.getX(index),positions.getY(index),positions.getZ(index)].map(n=>Math.round(n*100000)).join(':');
      const group=groups.get(key);if(group)group.push(index);else groups.set(key,[index]);
    }
  }
  for(const group of groups.values())for(const index of group){
    const at=index*3,nx=faces[at],ny=faces[at+1],nz=faces[at+2],length=Math.hypot(nx,ny,nz);
    let sx=0,sy=0,sz=0;
    for(const neighbor of group){
      const offset=neighbor*3,x=faces[offset],y=faces[offset+1],z=faces[offset+2];
      if(nx*x+ny*y+nz*z<length*Math.hypot(x,y,z)*CREASE_COSINE)continue;
      sx+=x;sy+=y;sz+=z;
    }
    const total=Math.hypot(sx,sy,sz)||1;
    normals[at]=sx/total;normals[at+1]=sy/total;normals[at+2]=sz/total;
  }
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  return geometry;
}
