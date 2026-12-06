import {SULFUR_ARCH_CANYON as LOCATION,SULFUR_ARCH_GRID as GRID,SULFUR_ARCH_HEIGHTS as HEIGHTS,
  SULFUR_ARCH_PIECES as PIECES,SULFUR_CONCEPT_DECOR_ANCHORS} from './sulfur-arch-canyon-data.js';
import {sampleSulfuricHeightfield} from './sulfuric-heightfield.js';
export {SULFUR_ARCH_CANYON,SULFUR_ARCH_GRID,SULFUR_ARCH_HEIGHTS,SULFUR_ARCH_PIECES,
  SULFUR_ARCH_POOLS,SULFUR_CONCEPT_DECOR_ANCHORS} from './sulfur-arch-canyon-data.js';
export const SULFUR_ARCH_ANCHORS=SULFUR_CONCEPT_DECOR_ANCHORS;
const byId=new Map(PIECES.map(piece=>[piece.id,piece]));
export const SULFUR_ARCH_BOUNDS=Object.freeze(Object.fromEntries(['minX','maxX','minY','maxY','minZ','maxZ'].map(key=>[key,
  (key.startsWith('min')?Math.min:Math.max)(...PIECES.map(p=>p.bounds[key]))])));
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
const outside=(point,radius,b)=>point.x+radius<b.minX||point.x-radius>b.maxX||point.y+radius<b.minY||point.y-radius>b.maxY||point.z+radius<b.minZ||point.z-radius>b.maxZ;
export const isSulfurArchCanyon=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)
  &&x>=GRID.minX&&x<=GRID.maxX&&y>=GRID.minY&&y<=GRID.maxY;

/** Simulation-unit height on the exact prepared one-metre terrain triangles. */
export function getSulfurArchGround(x,y){
  return isSulfurArchCanyon(x,y)?sampleSulfuricHeightfield(GRID,HEIGHTS,x,y):null;
}
/** Whether a coarse50-unit terrain cell is replaced by the detailed pool bed. */
export const sulfurArchReplacesCell=(x,y)=>x>=GRID.minX&&x<GRID.maxX&&y>=GRID.minY&&y<GRID.maxY;

/** Exact authored face attachment, in simulation XYZ. */
export function sampleSulfurArchFace(id,triangleIndex,u=1/3,v=1/3){
  const piece=byId.get(id);
  if(!piece||!Number.isInteger(triangleIndex)||triangleIndex<0||triangleIndex>=piece.indices.length/3
    ||![u,v].every(Number.isFinite)||u<0||v<0||u+v>1+1e-9)throw new RangeError('A sulfur geology anchor needs a valid triangle and barycentric weights.');
  const f=triangleIndex*3,weights=[1-u-v,u,v],point={};
  for(const[axis,key]of[[0,'x'],[1,'y'],[2,'z']])point[key]=weights.reduce((sum,w,j)=>sum+piece.vertices[piece.indices[f+j]*3+axis]*w,0);
  point.normal={x:piece.normals[f],y:piece.normals[f+1],z:piece.normals[f+2]};return point;
}
function nearestTriangle(p,vertices,a,b,c){
  const A=vertices.slice(a,a+3),B=vertices.slice(b,b+3),C=vertices.slice(c,c+3),P=[p.x,p.y,p.z];
  const sub=(a,b)=>a.map((v,i)=>v-b[i]),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),ab=sub(B,A),ac=sub(C,A),ap=sub(P,A);
  const d1=dot(ab,ap),d2=dot(ac,ap);let u=0,v=0;
  if(!(d1<=0&&d2<=0)){
    const bp=sub(P,B),d3=dot(ab,bp),d4=dot(ac,bp);
    if(d3>=0&&d4<=d3)u=1;
    else{
      const vc=d1*d4-d3*d2;
      if(vc<=0&&d1>=0&&d3<=0)u=d1/(d1-d3);
      else{
        const cp=sub(P,C),d5=dot(ab,cp),d6=dot(ac,cp);
        if(d6>=0&&d5<=d6)v=1;
        else{
          const vb=d5*d2-d1*d6;
          if(vb<=0&&d2>=0&&d6<=0)v=d2/(d2-d6);
          else{const va=d3*d6-d5*d4;if(va<=0&&d4-d3>=0&&d5-d6>=0){v=(d4-d3)/(d4-d3+d5-d6);u=1-v;}
            else{const denominator=1/(va+vb+vc);u=vb*denominator;v=vc*denominator;}}
        }
      }
    }
  }
  return A.map((value,i)=>value+ab[i]*u+ac[i]*v);
}

/** Sphere contact against real closed convex pieces, not the arch envelope.
 * Optional pieces allow decoration to share this exact contact implementation. */
export function getSulfurArchCollision(point,radius=0,pieces=PIECES){
  if(!finite(point)||!Number.isFinite(radius)||radius<0)return null;
  if(pieces===PIECES&&outside(point,radius,SULFUR_ARCH_BOUNDS))return null;
  let result=null;
  const floor=getSulfurArchGround(point.x,point.y)??LOCATION.floor;
  for(const piece of pieces){
    const b=piece.bounds;
    if(point.x+radius<b.minX||point.x-radius>b.maxX||point.y+radius<b.minY||point.y-radius>b.maxY||point.z+radius<b.minZ||point.z-radius>b.maxZ)continue;
    const p=piece.vertices,n=piece.normals,indices=piece.indices;let maximum=-Infinity,face=0,escapeMaximum=-Infinity,escapeFace=0;
    for(let f=0;f<indices.length;f+=3){
      const a=indices[f]*3,d=n[f]*(point.x-p[a])+n[f+1]*(point.y-p[a+1])+n[f+2]*(point.z-p[a+2]);if(d>maximum){maximum=d;face=f;}
      const projected={x:point.x-n[f]*d,y:point.y-n[f+1]*d,z:point.z-n[f+2]*d};
      const buried=n[f+2]<0&&point.z>=floor-1e-6&&projected.z<=(getSulfurArchGround(projected.x,projected.y)??LOCATION.floor)+1;
      if(!buried&&d>escapeMaximum){escapeMaximum=d;escapeFace=f;}
    }
    if(maximum>radius)continue;
    // Only an already embedded centre ignores a downward cap buried in land.
    // Exterior contacts and real high overhead undersides keep their normals.
    if(maximum<=0&&escapeMaximum> -Infinity){maximum=escapeMaximum;face=escapeFace;}
    let normal={x:n[face],y:n[face+1],z:n[face+2]},penetration,contact;
    if(maximum<=0){penetration=radius-maximum;contact={x:point.x-normal.x*maximum,y:point.y-normal.y*maximum,z:point.z-normal.z*maximum};}
    else{
      let nearest=null,best=Infinity;
      for(let f=0;f<indices.length;f+=3){const q=nearestTriangle(point,p,indices[f]*3,indices[f+1]*3,indices[f+2]*3),d=(point.x-q[0])**2+(point.y-q[1])**2+(point.z-q[2])**2;if(d<best){best=d;nearest=q;}}
      const distance=Math.sqrt(best);if(distance>=radius)continue;
      penetration=radius-distance;contact={x:nearest[0],y:nearest[1],z:nearest[2]};
      if(distance>1e-9)normal={x:(point.x-contact.x)/distance,y:(point.y-contact.y)/distance,z:(point.z-contact.z)/distance};
    }
    if(penetration>0&&(!result||penetration>result.penetration))result={id:piece.id,kind:'sulfur-arch-geology',normal,penetration,point:contact};
  }
  return result;
}
/** Highest upward-facing real surface within reach of the player's feet.
 * A crown high overhead is never mistaken for a floor beneath the arch. */
export function getSulfurArchSupport(x,y,feetZ,maxRise=8,pieces=PIECES){
  if(![x,y,feetZ,maxRise].every(Number.isFinite)||maxRise<0)return null;
  const bounds=SULFUR_ARCH_BOUNDS;
  if(pieces===PIECES&&(x<bounds.minX||x>bounds.maxX||y<bounds.minY||y>bounds.maxY||feetZ+maxRise<bounds.minZ))return null;
  let result=null;
  for(const piece of pieces){const b=piece.bounds;if(x<b.minX||x>b.maxX||y<b.minY||y>b.maxY||b.minZ>feetZ+maxRise)continue;
    for(let f=0;f<piece.indices.length;f+=3){
      const nz=piece.normals[f+2];if(nz<.82)continue;
      const p=piece.indices.slice(f,f+3).map(i=>piece.vertices.slice(i*3,i*3+3)),[a,b,c]=p;
      const denominator=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(denominator)<1e-9)continue;
      const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/denominator,v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/denominator;
      if(u<0||v<0||u+v>1+1e-9)continue;
      const z=a[2]*u+b[2]*v+c[2]*(1-u-v);
      if(z<=feetZ+maxRise+1e-7&&(!result||z>result.z))result={id:piece.id,x,y,z,normal:{x:piece.normals[f],y:piece.normals[f+1],z:nz}};
    }
  }
  return result;
}

/** Bounded swept body contact. Returns a pose; caller owns jump/fall flags. */
export function resolveSulfurArchMovement(from,to,bodyHeight=36,radius=5,pieces=PIECES){
  if(!finite(from)||!finite(to)||![bodyHeight,radius].every(Number.isFinite)||bodyHeight<=0||radius<=0)return{...to};
  const b=SULFUR_ARCH_BOUNDS;
  if(pieces===PIECES&&(Math.max(from.x,to.x)+radius<b.minX||Math.min(from.x,to.x)-radius>b.maxX
    ||Math.max(from.y,to.y)+radius<b.minY||Math.min(from.y,to.y)-radius>b.maxY
    ||Math.max(from.z,to.z)+bodyHeight+radius<b.minZ||Math.min(from.z,to.z)-radius>b.maxZ))return{...to};
  const offsets=[radius,bodyHeight/2,bodyHeight-radius],length=Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z);
  const steps=Math.max(1,Math.min(96,Math.ceil(length/Math.max(2,radius*.7))));let current={...from};
  const delta={x:(to.x-from.x)/steps,y:(to.y-from.y)/steps,z:(to.z-from.z)/steps};
  const startedAboveGround=from.z>=(getSulfurArchGround(from.x,from.y)??LOCATION.floor)-1e-6;
  const occupied=p=>offsets.some(offset=>getSulfurArchCollision({...p,z:p.z+offset},radius,pieces));
  if(occupied(current)){
    // Old dry saves can begin in a new pillar. Find a clear exit from the
    // entire union, so neighbouring wedges cannot push the body back and forth.
    let best=null,bestDistance=Infinity;
    for(let direction=0;direction<17;direction++){
      const angle=direction/16*Math.PI*2,axis=direction===16?[0,0,1]:[Math.cos(angle),Math.sin(angle),0];
      const candidate=distance=>{
        const p={x:from.x+axis[0]*distance,y:from.y+axis[1]*distance,z:from.z+axis[2]*distance};
        p.z=Math.max(p.z,getSulfurArchGround(p.x,p.y)??LOCATION.floor);return p;
      };
      let low=0,high=8;while(high<=512&&occupied(candidate(high))){low=high;high*=2;}
      if(high>512)continue;
      for(let iteration=0;iteration<12;iteration++){const middle=(low+high)/2;if(occupied(candidate(middle)))low=middle;else high=middle;}
      const p=candidate(high+.002),distance=Math.hypot(p.x-from.x,p.y-from.y,p.z-from.z);
      if(!occupied(p)&&distance<bestDistance){best=p;bestDistance=distance;}
    }
    if(best)current=best;
  }
  for(let step=0;step<steps;step++){
    let next={x:current.x+delta.x,y:current.y+delta.y,z:current.z+delta.z};
    for(let iteration=0;iteration<12;iteration++){
      let hit=null;for(const offset of offsets){const contact=getSulfurArchCollision({...next,z:next.z+offset},radius,pieces);if(contact&&(!hit||contact.penetration>hit.penetration))hit=contact;}
      if(!hit)break;
      const amount=hit.penetration+.001;next={x:next.x+hit.normal.x*amount,y:next.y+hit.normal.y*amount,z:next.z+hit.normal.z*amount};
      // Grounded wall contact must clear at the final terrain height. A
      // downward-sloping face cannot borrow space underneath the floor and
      // become embedded again when the world restores walking support.
      if(startedAboveGround)next.z=Math.max(next.z,getSulfurArchGround(next.x,next.y)??LOCATION.floor);
    }
    if(offsets.some(offset=>getSulfurArchCollision({...next,z:next.z+offset},radius,pieces)))break;
    current=next;
  }
  return current;
}
