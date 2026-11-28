import * as THREE from './vendor/three.module.js';
import {SULFURIC_ARCH as ARCH,SULFURIC_PASSAGE as PASSAGE,getSulfuricPassageFloor} from './sulfuric-biome.js';
import {SULFUR_GATE_CUT} from './sulfur-gate-cut.js';
import {getOrangeCliffMeshData} from './orange-cliff-surface.js';
import {createProjectedSulfurLiner} from './sulfur-gate-liner.js';

/** Cut a convex arch prism from real stone triangles. Interpolated colors keep
 * original cliffs intact; no transparent decal or concealed wall spans the hole. */
export function carveSulfuricPassage(source){
  const position=source.attributes.position,color=source.attributes.color,planes=[];
  for(let i=0;i<ARCH.length;i++){
    const a=ARCH[i],b=ARCH[(i+1)%ARCH.length],nx=b[1]-a[1],ny=a[0]-b[0];
    planes.push([nx,ny,0,-nx*(PASSAGE.x+a[0])/25-ny*a[1]/25]);
  }
  planes.push([0,0,1,-SULFUR_GATE_CUT.frontY/25],[0,0,-1,SULFUR_GATE_CUT.backY/25]);
  const positions=[],colors=[];let cut=0;
  const push=polygon=>{for(let i=1;i<polygon.length-1;i++)for(const p of [polygon[0],polygon[i],polygon[i+1]]){positions.push(...p.slice(0,3));colors.push(...p.slice(3));}};
  const split=(polygon,plane)=>{
    const inside=[],outside=[],distance=p=>plane[0]*p[0]+plane[1]*p[1]+plane[2]*p[2]+plane[3];
    for(let i=0;i<polygon.length;i++){
      const a=polygon[i],b=polygon[(i+1)%polygon.length],da=distance(a),db=distance(b),ain=da<=1e-8,bin=db<=1e-8;
      (ain?inside:outside).push(a);
      if(ain!==bin){const t=da/(da-db),point=a.map((v,c)=>v+(b[c]-v)*t);inside.push(point);outside.push(point);}
    }
    return {inside,outside};
  };
  for(let i=0;i<position.count;i+=3){
    const triangle=[0,1,2].map(j=>[position.getX(i+j),position.getY(i+j),position.getZ(i+j),color.getX(i+j),color.getY(i+j),color.getZ(i+j)]);
    const xs=triangle.map(p=>p[0]),ys=triangle.map(p=>p[1]),zs=triangle.map(p=>p[2]);
    if(Math.max(...xs)<(PASSAGE.x-150)/25||Math.min(...xs)>(PASSAGE.x+150)/25||Math.max(...ys)<PASSAGE.floor/25||Math.min(...ys)>PASSAGE.ceiling/25
      ||Math.max(...zs)<SULFUR_GATE_CUT.backY/25||Math.min(...zs)>SULFUR_GATE_CUT.frontY/25){push(triangle);continue;}
    let pending=triangle;
    for(const plane of planes){if(pending.length<3)break;const parts=split(pending,plane);if(parts.outside.length>=3)push(parts.outside);pending=parts.inside;}
    if(pending.length>=3)cut++;
  }
  if(!cut)return source;
  const result=new THREE.BufferGeometry();result.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  result.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));result.computeVertexNormals();result.computeBoundingSphere();
  result.userData.sulfuricOpening=true;source.dispose();return result;
}

/** One static draw joins the actual cut to fractured, embedded mineral lips.
 * Relief always expands away from ARCH; the shared player opening stays clear. */
export function createSulfuricTunnelGeometry(){
  const positions=[],uvs=[],colors=[],tint=new THREE.Color();let perimeter=0;
  const add=(p,color)=>{
    positions.push((p[0]+PASSAGE.x)/25,p[1]/25,p[2]/25);
    uvs.push((p[0]+p[2]*.37)/75,p[1]/75);tint.setHex(color);colors.push(tint.r,tint.g,tint.b);
  };
  const quad=(a,b,c,d,color)=>{for(const p of[a,b,c,b,d,c])add(p,color);};
  const center=(PASSAGE.floor+PASSAGE.ceiling)/2;
  const expand=(x,z,amount,y)=>[x*(1+amount/150),center+(z-center)*(1+amount/150),y];
  for(let i=0;i<ARCH.length;i++){
    const a=ARCH[i],b=ARCH[(i+1)%ARCH.length],front=PASSAGE.innerY,back=PASSAGE.outerY;
    const next=perimeter+Math.hypot(b[0]-a[0],b[1]-a[1]);
    const point=(u,v)=>{
      const x=a[0]+(b[0]-a[0])*u,z=a[1]+(b[1]-a[1])*u,y=front+(back-front)*v;
      // Adjacent faces share exact edge vertices: recesses cannot open cracks.
      const relief=i===0?0:Math.sin(u*Math.PI)*Math.sin(v*Math.PI)**2*(2+5*(.5+.5*Math.sin((perimeter+(next-perimeter)*u)*.11+y*.08)));
      const point=expand(x,z,relief,y),rise=getSulfuricPassageFloor(PASSAGE.x+x,y)-PASSAGE.floor;
      point[1]+=rise*Math.max(0,(50-z)/(50-PASSAGE.floor));return point;
    };
    for(let u=0;u<6;u++)for(let v=0;v<10;v++){
      quad(point(u/6,v/10),point((u+1)/6,v/10),point(u/6,(v+1)/10),point((u+1)/6,(v+1)/10),
        i===0?0xa78b5b:0xab8557);
    }
    perimeter=next;
  }
  const linerCount=positions.length/3;
  const normalA=new THREE.Vector3(),normalB=new THREE.Vector3(),normalC=new THREE.Vector3();
  const rockVertex=(p,shade=1)=>{
    const x=(p[0]+PASSAGE.x)/25,y=p[1]/25,z=p[2]/25;
    // The actual enclosing coast gets its orange pigment from the shared map,
    // with vertex colors disabled. Keep exterior vertices neutral so this
    // vertex-colored tunnel does not multiply that orange albedo a second time.
    tint.setRGB(shade,shade,shade);
    positions.push(x,y,z);uvs.push((p[0]+p[2]*.37)/75,p[1]/75);colors.push(tint.r,tint.g,tint.b);
  };
  const rockTriangle=(a,b,c,shade=1,solidCenter=null)=>{
    if(solidCenter){
      normalA.fromArray(b).sub(normalB.fromArray(a));normalC.fromArray(c).sub(normalB);normalA.cross(normalC);
      normalB.fromArray(a).add(normalC.fromArray(b)).add(normalC.fromArray(c)).multiplyScalar(1/3).sub(solidCenter);
      if(normalA.dot(normalB)<0)[b,c]=[c,b];
    }
    for(const p of[a,b,c])rockVertex(p,shade);
  };
  let slabCount=0;
  for(const [mouth,direction]of [[PASSAGE.innerY,1],[PASSAGE.outerY,-1]]){
    const at=(edge,u,offset,depth)=>{
      const a=ARCH[edge],b=ARCH[(edge+1)%ARCH.length],x=a[0]+(b[0]-a[0])*u,z=a[1]+(b[1]-a[1])*u;
      const p=expand(x,z,offset,mouth+direction*depth);
      p[1]+=(getSulfuricPassageFloor(PASSAGE.x+x,mouth)-PASSAGE.floor)*Math.max(0,(50-z)/(50-PASSAGE.floor));return p;
    };
    // A single shallow seam-cover joins the unchanged liner to buried stone.
    // Its varying outer edge is hidden among unequal fracture slabs, rather
    // than repeating a stack of concentric decorative rings. No floor lip.
    const outer=(edge,u)=>{
      const phase=edge+u,width=34+16*Math.sin(phase*1.37+.6)+8*Math.cos(phase*3.4);
      return at(edge,u,width,-2-2*Math.sin(phase*1.1)**2);
    };
    for(let edge=1;edge<ARCH.length;edge++)for(let step=0;step<6;step++){
      const u=step/6,v=(step+1)/6,a=at(edge,u,0,0),b=at(edge,v,0,0),c=outer(edge,u),d=outer(edge,v);
      rockTriangle(a,b,c);rockTriangle(b,d,c);
    }
    // Each closed wedge stays wholly outside one convex ARCH face. Its back
    // and outer corners bury into the real cliff, while the inner broken edge
    // projects only a few units. Long roof plates and offset shoulders have
    // different joints on each mouth; there is no radial brick rhythm.
    const slabs=[
      [1,0,.53,8,102,7],[1,.46,1,15,76,3],
      [2,.08,.91,5,96,8],[3,0,.92,13,124,5],
      [4,.10,1,6,91,10],[5,0,.81,17,112,4],
      [6,.12,1,8,75,8],[7,0,.86,4,119,6],
      [8,0,.41,12,83,4],[8,.36,1,5,108,9],
    ];
    for(const [index,spec]of slabs.entries()){
      const [edge,from,to,inset,width,projection]=spec,back=direction<0;
      const lo=Math.max(0,from+(back ? .035*Math.sin(index*2) : 0)),hi=Math.min(1,to+(back ? .025*Math.cos(index*1.7) : 0));
      const innerA=inset,innerB=inset+4*Math.sin(index*1.9),outerA=width,outerB=width*(.78+.18*Math.sin(index*1.3+.7));
      const relief=.45+projection*.04;
      const front=[at(edge,lo,innerA,relief),at(edge,hi,innerB,relief-.3),at(edge,lo,outerA,-3-index%3*.45),at(edge,hi,outerB,-2.6-index%4*.4)];
      const rear=front.map(p=>[p[0],p[1],p[2]-direction*(65+index%3*8)]),points=[...front,...rear];
      const middle=front.reduce((sum,p)=>sum.add(normalA.fromArray(p)),new THREE.Vector3()).multiplyScalar(.25);
      middle.z+=direction*.35;points.push(middle.toArray());
      const centroid=points.slice(0,8).reduce((sum,p)=>sum.add(normalA.fromArray(p)),new THREE.Vector3()).multiplyScalar(1/8);
      for(const face of[[0,1,8],[1,3,8],[3,2,8],[2,0,8],[4,6,5],[5,6,7]])rockTriangle(...face.map(i=>points[i]),1,centroid);
      for(const [a,b]of[[0,1],[1,3],[3,2],[2,0]]){
        rockTriangle(points[a],points[a+4],points[b],1,centroid);rockTriangle(points[b],points[a+4],points[b+4],1,centroid);
      }
      slabCount++;
    }
  }
  const projectedLinerStart=positions.length/3;
  for(const face of createProjectedSulfurLiner(getOrangeCliffMeshData().tops))
    rockTriangle(...face.map(p=>[p.x-PASSAGE.x,p.z,p.y]));
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  // Smooth the recessed liner while retaining crisp fracture faces on the lips.
  const normal=g.attributes.normal,position=g.attributes.position,averages=new Map(),key=i=>`${position.getX(i)},${position.getY(i)},${position.getZ(i)}`;
  for(let i=0;i<linerCount;i++){
    const k=key(i),sum=averages.get(k)??new THREE.Vector3();sum.x+=normal.getX(i);sum.y+=normal.getY(i);sum.z+=normal.getZ(i);averages.set(k,sum);
  }
  for(const sum of averages.values())sum.normalize();
  for(let i=0;i<linerCount;i++){const sum=averages.get(key(i));normal.setXYZ(i,sum.x,sum.y,sum.z);}
  g.userData.linerVertexCount=linerCount;g.userData.entranceSlabs=slabCount;
  g.userData.projectedLinerStart=projectedLinerStart;g.userData.projectedLinerCount=positions.length/3-projectedLinerStart;
  g.computeBoundingSphere();return g;
}
