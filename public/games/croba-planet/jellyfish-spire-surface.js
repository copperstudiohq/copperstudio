/** Offline geometry utilities. Coordinates are simulation XYZ (25 units/metre),
 * areas are square metres. Floor clipping uses the rendered grid's exact planes. */
import { JELLYFISH_SPIRES_GRID as GRID, JELLYFISH_SPIRES_HEIGHTS as HEIGHTS } from './jellyfish-spires-data.js';
import {SPIRE_MOSS_COVERAGE} from './spire-moss-coverage.js';

const EPS=1e-8,UNITS=25;
const mix=(a,b,t)=>a.map((value,index)=>value+(b[index]-value)*t);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a,b)=>a.map((value,index)=>value-b[index]);
export const triangleAreaM2=(a,b,c)=>Math.hypot(...cross(sub(b,a),sub(c,a)))/(2*UNITS*UNITS);
function clip(polygon,distance){
  const result=[];
  for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length],da=distance(a),db=distance(b),ain=da>=-EPS,bin=db>=-EPS;
    if(ain)result.push(a);
    if(ain!==bin)result.push(mix(a,b,da/(da-db)));
  }
  return result;
}
function records(polygon,faceId,normal,prefix){
  const result=[];
  for(let i=1;i<polygon.length-1;i++){
    const a=polygon[0].slice(0,3),b=polygon[i].slice(0,3),c=polygon[i+1].slice(0,3),areaM2=triangleAreaM2(a,b,c);
    if(areaM2>1e-11)result.push(Object.freeze({id:`${prefix}-${faceId}-${i}`,faceId,
      a:Object.freeze(a),b:Object.freeze(b),c:Object.freeze(c),normal:Object.freeze([...normal]),areaM2,
      ...(polygon[0].length>3?{fieldValues:Object.freeze([polygon[0][3],polygon[i][3],polygon[i+1][3]])}:{})}));
  }
  return result;
}
function floorTriangles(column,row){
  const x=GRID.minX+column*GRID.step,y=GRID.minY+row*GRID.step,i=row*GRID.columns+column,s=GRID.step;
  const a=[x,y,HEIGHTS[i]*UNITS],b=[x+s,y,HEIGHTS[i+1]*UNITS],c=[x,y+s,HEIGHTS[i+GRID.columns]*UNITS],d=[x+s,y+s,HEIGHTS[i+GRID.columns+1]*UNITS];
  return [[a,b,c],[d,c,b]];
}
/** Surface pieces above the actual piecewise-planar seabed, without buried area.
 * Clipping in XY first makes the subsequent height-plane cut exact, including
 * a rock face crossing the floor diagonal or multiple grid cells. */
export function collectExposedSpireTriangles(spire){
  if(!spire?.vertices||!spire.indices||!spire.normals)throw new TypeError('An authored spire mesh is required.');
  const result=[];
  for(let faceId=0;faceId<spire.indices.length/3;faceId++){
    const face=spire.indices.slice(faceId*3,faceId*3+3).map(index=>spire.vertices.slice(index*3,index*3+3));
    const normal=spire.normals.slice(faceId*3,faceId*3+3);
    const xs=face.map(p=>p[0]),ys=face.map(p=>p[1]);
    const minC=Math.max(0,Math.floor((Math.min(...xs)-GRID.minX)/GRID.step));
    const maxC=Math.min(GRID.columns-2,Math.floor((Math.max(...xs)-GRID.minX)/GRID.step));
    const minR=Math.max(0,Math.floor((Math.min(...ys)-GRID.minY)/GRID.step));
    const maxR=Math.min(GRID.rows-2,Math.floor((Math.max(...ys)-GRID.minY)/GRID.step));
    for(let row=minR;row<=maxR;row++)for(let col=minC;col<=maxC;col++)for(const [part,floor]of floorTriangles(col,row).entries()){
      let polygon=face;
      for(let edge=0;edge<3&&polygon.length;edge++){
        const a=floor[edge],b=floor[(edge+1)%3];
        polygon=clip(polygon,p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]));
      }
      if(polygon.length<3)continue;
      const a=floor[0],n=cross(sub(floor[1],a),sub(floor[2],a));
      polygon=clip(polygon,p=>p[2]-a[2]+(n[0]*(p[0]-a[0])+n[1]*(p[1]-a[1]))/n[2]);
      result.push(...records(polygon,faceId,normal,`${spire.id}-${row}-${col}-${part}`));
    }
  }
  return Object.freeze(result);
}
function field(spire,p){
  const x=(p[0]-spire.x)/UNITS,y=(p[1]-spire.y)/UNITS,z=(p[2]-spire.floorZ)/UNITS;
  // Continuous mats wrap across the fractured rock faces.
  const phase=Number(spire.id.match(/\d+$/)?.[0]??0)*1.71;
  return Math.sin(x*1.48+y*.73+z*.91+phase)+.68*Math.cos(y*1.61-z*.57-phase*.7)
    +.31*Math.sin(x*2.9-y*1.8+z*1.37+phase*.31)-z*.035;
}
function refineTriangle(points,spire,maxEdge=13.75){
  const scored=points.map(p=>[...p.slice(0,3),field(spire,p)]),lengths=points.map((p,i)=>Math.hypot(...sub(p,points[(i+1)%3])));
  const longest=Math.max(...lengths),node={points:scored,areaM2:triangleAreaM2(...points),sorted:scored.map(p=>p[3]).sort((a,b)=>a-b)};
  if(longest>maxEdge){
    const edge=lengths.indexOf(longest),a=points[edge],b=points[(edge+1)%3],c=points[(edge+2)%3],middle=mix(a,b,.5);
    node.children=[refineTriangle([a,middle,c],spire,maxEdge),refineTriangle([middle,b,c],spire,maxEdge)];
    node.low=Math.min(...node.children.map(child=>child.low));node.high=Math.max(...node.children.map(child=>child.high));
  }else{node.low=node.sorted[0];node.high=node.sorted[2];}
  return node;
}
function upperArea(triangle,threshold){
  const [a,b,c]=triangle.sorted;
  if(threshold<=a)return triangle.areaM2;
  if(threshold>=c)return 0;
  if(threshold<b)return triangle.areaM2*(1-(threshold-a)**2/((b-a)*(c-a)));
  return triangle.areaM2*(c-threshold)**2/((c-a)*(c-b));
}
/** An offline continuous moss-island contour, sampled at <=55cm edge spacing.
 * Wholly bare original triangles stay intact for inexpensive shell packing.
 * The threshold is solved from polygon area, never face/anchor counts. */
function excludeShellSeats(exposed,reservedBare) {
  const byFace=new Map();
  for(const seat of reservedBare){
    if(!byFace.has(seat.triangleIndex))byFace.set(seat.triangleIndex,[]);
    byFace.get(seat.triangleIndex).push(seat.bareSeat);
  }
  const open=[],bare=[];
  for(const face of exposed){
    const seats=byFace.get(face.faceId);
    if(!seats){open.push(face);continue;}
    let remaining=[[face.a,face.b,face.c]];
    for(const seat of seats){
      const next=[];
      let cut=false;
      for(const polygon of remaining){
        let overlap=polygon;
        const cuts=[];
        for(let edge=0;edge<3&&overlap.length>=3;edge++){
          const a=seat[edge],b=seat[(edge+1)%3],c=seat[(edge+2)%3];
          const n=cross(face.normal,sub(b,a));
          const signed=p=>n.reduce((sum,value,axis)=>sum+value*(p[axis]-a[axis]),0);
          const direction=signed(c)>=0?1:-1;
          const outside=clip(overlap,p=>-direction*signed(p));
          if(outside.length>=3)cuts.push(outside);
          overlap=clip(overlap,p=>direction*signed(p));
        }
        const piece=overlap.length>=3?records(overlap,face.faceId,face.normal,face.id+'-shell'):[];
        if(piece.length){bare.push(...piece);next.push(...cuts);cut=true;}
        else next.push(polygon);
      }
      if(cut)remaining=next;
    }
    for(const [index,polygon]of remaining.entries())open.push(...records(polygon,face.faceId,face.normal,face.id+'-open-'+index));
  }
  return{open,bare};
}

export function partitionSpireMossSurface(spire,fraction=SPIRE_MOSS_COVERAGE,reservedBare=[]){
  if(!(fraction>0&&fraction<1))throw new RangeError('Moss fraction must be between zero and one.');
  const exposed=collectExposedSpireTriangles(spire),totalAreaM2=exposed.reduce((sum,t)=>sum+t.areaM2,0);
  if(!(totalAreaM2>0))throw new Error(`No exposed rock surface for ${spire.id}.`);
  const {open,bare}=reservedBare.length?excludeShellSeats(exposed,reservedBare):{open:exposed,bare:[]};
  const groups=open.map(source=>({source,node:refineTriangle([source.a,source.b,source.c],spire)}));
  const triangles=[];
  const collect=node=>{if(node.children)node.children.forEach(collect);else triangles.push(node);};
  groups.forEach(group=>collect(group.node));
  let low=Infinity,high=-Infinity;
  for(const t of triangles){low=Math.min(low,t.sorted[0]);high=Math.max(high,t.sorted[2]);}
  const target=Math.min(totalAreaM2*fraction,.99*open.reduce((sum,t)=>sum+t.areaM2,0));
  for(let step=0;step<58;step++){
    const middle=(low+high)*.5,area=triangles.reduce((sum,t)=>sum+upperArea(t,middle),0);
    if(area>target)low=middle;else high=middle;
  }
  const threshold=(low+high)*.5,mossPatches=[],bareTriangles=bare;
  for(const {source,node}of groups){
    let index=0;
    const emit=current=>{
      const suffix=index++;
      if(current.high<=threshold){bareTriangles.push(...records(current.points,source.faceId,source.normal,`${source.id}-bare-${suffix}`));return;}
      if(current.low>=threshold){mossPatches.push(...records(current.points,source.faceId,source.normal,`${source.id}-moss-${suffix}`));return;}
      if(current.children){current.children.forEach(emit);return;}
      mossPatches.push(...records(clip(current.points,p=>p[3]-threshold),source.faceId,source.normal,`${source.id}-moss-${suffix}`));
      bareTriangles.push(...records(clip(current.points,p=>threshold-p[3]),source.faceId,source.normal,`${source.id}-bare-${suffix}`));
    };
    emit(node);
  }
  const mossAreaM2=mossPatches.reduce((sum,t)=>sum+t.areaM2,0);
  return Object.freeze({spireId:spire.id,totalAreaM2,mossAreaM2,threshold,
    mossPatches:Object.freeze(mossPatches),bareTriangles:Object.freeze(bareTriangles)});
}
