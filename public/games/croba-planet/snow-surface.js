import {CRASH_IMPACT_DATA} from './crash-impact-data.js';
import {STARTER_WRECK_SITE} from './wreck-roof-cargo.js';

const clamp=value=>Math.max(0,Math.min(1,value));
const smooth=value=>{const t=clamp(value);return t*t*(3-2*t);};
// Match the fixed protected rectangles in prepare-crash-impacts.mjs. A small
// margin also keeps midpoint interpolation outside the actual hull and ramps.
const crashPads={
  'outer-ice-12':{...STARTER_WRECK_SITE,minZ:-12,maxZ:8.8},
  'hunting-glacier':{x:-1550,y:-1110,yaw:Math.PI/2,minZ:-24.8,maxZ:24.2},
};

/** A single, conforming refinement adds a thin settled powder surface. All
 * authored points remain exact: only shared edge midpoints can rise by up to
 * three centimetres. The waterline, level ship/resting corridors and a 75cm
 * strip beside every boundary (including holes) retain their original height.
 * Coordinates and elevations are simulation map units, 25 per metre. */
export function refineSnowSurface(floe,surface){
  if(!floe.relief||(floe.z??0)<0)return surface;
  const {positions:p,indices:source}=surface,positions=[...p],indices=[];
  const canonical=[],points=new Map(),edges=new Map(),midpoints=new Map();
  for(let i=0;i<p.length;i+=3){
    const key=[p[i],p[i+1],p[i+2]].map(n=>n.toFixed(7)).join(':');
    if(!points.has(key))points.set(key,i/3);canonical.push(points.get(key));
  }
  const edgeKey=(a,b)=>{a=canonical[a];b=canonical[b];return a<b?`${a}:${b}`:`${b}:${a}`;};
  for(let i=0;i<source.length;i+=3)for(const[a,b]of[[source[i],source[i+1]],[source[i+1],source[i+2]],[source[i+2],source[i]]]){
    const key=edgeKey(a,b),edge=edges.get(key);
    if(edge)edge.count++;else edges.set(key,{a:a*3,b:b*3,count:1});
  }
  const boundary=[...edges.values()].filter(edge=>edge.count===1);
  const corridor=floe.relief.restingCorridor??CRASH_IMPACT_DATA[floe.id]?.baseRelief.restingCorridor;
  const pad=crashPads[floe.id],cos=Math.cos(pad?.yaw??0),sin=Math.sin(pad?.yaw??0);
  const boundaryDistance=(x,y)=>{
    let distance=Infinity;
    for(const{a,b}of boundary){
      const dx=p[b]-p[a],dy=p[b+1]-p[a+1],length=dx*dx+dy*dy;
      const t=length?clamp(((x-p[a])*dx+(y-p[a+1])*dy)/length):0;
      distance=Math.min(distance,(x-p[a]-dx*t)**2+(y-p[a+1]-dy*t)**2);
    }
    return Math.sqrt(distance);
  };
  const midpoint=(a,b)=>{
    const key=edgeKey(a,b);if(midpoints.has(key))return midpoints.get(key);
    const x=(p[a*3]+p[b*3])/2,y=(p[a*3+1]+p[b*3+1])/2,z=(p[a*3+2]+p[b*3+2])/2;
    const edgeFade=smooth((boundaryDistance(x,y)-18.75)/18.75);
    const levelFade=smooth((z-(floe.z??0)-1)/3);
    const corridorFade=corridor?smooth((Math.abs((corridor.axis==='x'?x:y)-corridor.center)-corridor.halfWidth)/25):1;
    let padFade=1;
    if(pad){
      const dx=(x-pad.x)/25,dy=(y-pad.y)/25,across=dx*cos-dy*sin,along=dx*sin+dy*cos;
      padFade=smooth(Math.max(Math.abs(across)-8.9,pad.minZ-along,along-pad.maxZ)-.5);
    }
    const wave=.5+.25*Math.sin(x*.018+y*.012)+.25*Math.sin(x*.009-y*.021+1.4);
    const height=z+(.25+.5*wave)*edgeFade*levelFade*corridorFade*padFade;
    const index=positions.length/3;positions.push(x,y,height);midpoints.set(key,index);return index;
  };
  for(let i=0;i<source.length;i+=3){
    const a=source[i],b=source[i+1],c=source[i+2],ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a);
    indices.push(a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca);
  }
  return{positions,indices};
}

/** Cached uniform bins keep foot/animal queries local after refinement. This
 * indexes the exact physical triangles; it never approximates their heights. */
export function createSurfaceHeightIndex(surface){
  const{positions:p,indices}=surface;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(let i=0;i<p.length;i+=3){minX=Math.min(minX,p[i]);maxX=Math.max(maxX,p[i]);minY=Math.min(minY,p[i+1]);maxY=Math.max(maxY,p[i+1]);}
  const width=Math.max(1e-7,maxX-minX),height=Math.max(1e-7,maxY-minY),target=Math.max(1,indices.length/24);
  const nx=Math.max(1,Math.min(32,Math.ceil(Math.sqrt(target*width/height))));
  const ny=Math.max(1,Math.min(32,Math.ceil(Math.sqrt(target*height/width))));
  const bins=Array.from({length:nx*ny},()=>[]),triangles=[];
  const cellX=x=>Math.max(0,Math.min(nx-1,Math.floor((x-minX)/width*nx)));
  const cellY=y=>Math.max(0,Math.min(ny-1,Math.floor((y-minY)/height*ny)));
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
    const denominator=(p[b+1]-p[c+1])*(p[a]-p[c])+(p[c]-p[b])*(p[a+1]-p[c+1]);
    if(Math.abs(denominator)<1e-10)continue;
    const triangle={ax:p[a],ay:p[a+1],az:p[a+2],bx:p[b],by:p[b+1],bz:p[b+2],cx:p[c],cy:p[c+1],cz:p[c+2],denominator};
    const index=triangles.length;triangles.push(triangle);
    const x0=cellX(Math.min(p[a],p[b],p[c])-1e-7),x1=cellX(Math.max(p[a],p[b],p[c])+1e-7);
    const y0=cellY(Math.min(p[a+1],p[b+1],p[c+1])-1e-7),y1=cellY(Math.max(p[a+1],p[b+1],p[c+1])+1e-7);
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)bins[y*nx+x].push(index);
  }
  return{minX,minY,maxX,maxY,width,height,nx,ny,bins,triangles};
}

/** Undefined means outside the triangulated cap, so the caller can retain its
 * existing micron-scale rim fallback. Barycentric arithmetic matches the
 * original height sampler, including exact authored vertex contacts. */
export function sampleSurfaceHeight(index,x,y){
  if(!Number.isFinite(x)||!Number.isFinite(y))return undefined;
  if(x<index.minX-1e-7||x>index.maxX+1e-7||y<index.minY-1e-7||y>index.maxY+1e-7)return undefined;
  const cx=Math.max(0,Math.min(index.nx-1,Math.floor((x-index.minX)/index.width*index.nx)));
  const cy=Math.max(0,Math.min(index.ny-1,Math.floor((y-index.minY)/index.height*index.ny)));
  for(const id of index.bins[cy*index.nx+cx]){
    const p=index.triangles[id];
    const u=((p.by-p.cy)*(x-p.cx)+(p.cx-p.bx)*(y-p.cy))/p.denominator;
    const v=((p.cy-p.ay)*(x-p.cx)+(p.ax-p.cx)*(y-p.cy))/p.denominator;
    if(u>=-1e-8&&v>=-1e-8&&u+v<=1+1e-8)return p.az*u+p.bz*v+p.cz*(1-u-v);
  }
  return undefined;
}
