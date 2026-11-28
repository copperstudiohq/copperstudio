import {SULFURIC_ARCH,SULFURIC_PASSAGE} from './sulfuric-biome.js';
import {SULFUR_GATE_CUT} from './sulfur-gate-cut.js';

const EPS=1e-7;
const distance=(plane,p)=>plane[0]*p.x+plane[1]*p.y+plane[2]*p.z+plane[3];
const between=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});
const near=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<EPS;

function clip(polygon,plane){
  const result=[];
  for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length],da=distance(plane,a),db=distance(plane,b);
    const inside=da<=EPS,nextInside=db<=EPS;
    if(inside)result.push(a);
    if(inside!==nextInside)result.push(between(a,b,da/(da-db)));
  }
  return result.filter((p,i)=>!near(p,result[(i+result.length-1)%result.length]));
}

function prismPlanes(triangle){
  const {a,b,c,normal,low}=triangle,points=[a,b,c],planes=[];
  for(let i=0;i<3;i++){
    const p=points[i],q=points[(i+1)%3],other=points[(i+2)%3];
    let nx=q.y-p.y,ny=p.x-q.x,d=-nx*p.x-ny*p.y;
    if(nx*other.x+ny*other.y+d>0){nx=-nx;ny=-ny;d=-d;}
    const length=Math.hypot(nx,ny);
    planes.push([nx/length,ny/length,0,d/length]);
  }
  planes.push([normal.x,normal.y,normal.z,-normal.x*a.x-normal.y*a.y-normal.z*a.z]);
  planes.push([0,0,-1,low]);
  return planes;
}

/** Clip each bore face against the ordinary hill's exact triangular columns.
 * The resulting sleeve stops at the real terrain, rather than projecting a
 * separate arch or roof beyond the hill. Points use simulation XYZ (Z up).
 * @param {ReadonlyArray<object>} triangles Uncut supporting hill triangles.
 * @returns {Array<Array<{x:number,y:number,z:number}>>} Renderer-wound triangles.
 */
export function createProjectedSulfurLiner(triangles){
  const faces=[],front=SULFUR_GATE_CUT.frontY,back=SULFURIC_PASSAGE.innerY;
  for(const triangle of triangles){
    const points=[triangle.a,triangle.b,triangle.c];
    if(Math.max(...points.map(p=>p.x))<SULFUR_GATE_CUT.minX-EPS
      ||Math.min(...points.map(p=>p.x))>SULFUR_GATE_CUT.maxX+EPS
      ||Math.max(...points.map(p=>p.y))<back-EPS
      ||Math.min(...points.map(p=>p.y))>front+EPS)continue;
    const planes=prismPlanes(triangle);
    for(let edge=0;edge<SULFURIC_ARCH.length;edge++){
      const a=SULFURIC_ARCH[edge],b=SULFURIC_ARCH[(edge+1)%SULFURIC_ARCH.length];
      let polygon=[{x:SULFURIC_PASSAGE.x+a[0],y:back,z:a[1]},
        {x:SULFURIC_PASSAGE.x+b[0],y:back,z:b[1]},
        {x:SULFURIC_PASSAGE.x+b[0],y:front,z:b[1]},
        {x:SULFURIC_PASSAGE.x+a[0],y:front,z:a[1]}];
      for(const plane of planes){polygon=clip(polygon,plane);if(polygon.length<3)break;}
      if(polygon.length<3)continue;
      const into={x:a[1]-b[1],z:b[0]-a[0]};
      // A vertical bore face can coincide with a shared column edge. Only
      // the column on its remaining-rock side owns that face; emitting both
      // sides would overlap the sleeve even when their triangulation differs.
      const center=polygon.reduce((sum,p)=>({x:sum.x+p.x,y:sum.y+p.y,z:sum.z+p.z}),{x:0,y:0,z:0});
      const length=Math.hypot(into.x,into.z),sample={x:center.x/polygon.length-into.x/length*.001,
        y:center.y/polygon.length,z:center.z/polygon.length-into.z/length*.001};
      if(planes.some(plane=>distance(plane,sample)>EPS))continue;
      for(let i=1;i<polygon.length-1;i++){
        let [p,q,r]=[polygon[0],polygon[i],polygon[i+1]];
        const u={x:q.x-p.x,y:q.y-p.y,z:q.z-p.z},v={x:r.x-p.x,y:r.y-p.y,z:r.z-p.z};
        const nx=u.y*v.z-u.z*v.y,ny=u.z*v.x-u.x*v.z,nz=u.x*v.y-u.y*v.x;
        if(nx*nx+ny*ny+nz*nz<1e-12)continue;
        if(nx*into.x+nz*into.z<0)[q,r]=[r,q];
        // Swapping Y/Z into renderer axes reverses triangle winding.
        faces.push([p,r,q]);
      }
    }
  }
  return faces;
}
