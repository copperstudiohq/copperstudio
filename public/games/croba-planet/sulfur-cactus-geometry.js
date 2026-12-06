import * as THREE from './vendor/three.module.js';
import {PlantMesh} from './plant-mesh.js';

/** Dark waxy stems, pale yellow areoles and red leaves share one opaque pass. */
export const SULFUR_CACTUS_COLORS=Object.freeze({
  green:0x31432b,purple:0x4b3147,root:0x57493c,bark:0x756b60,knob:0xd9ae57,spine:0xeac88e,leaf:0xa0263a,
});
const TAU=Math.PI*2,V=(x,y,z)=>new THREE.Vector3(x,y,z);

/** A prepared root-fig cactus: plump ribbed pads joined by tangled fig roots,
 * knobbly areoles with small thorns, exposed roots and a red leaf crown.
 * All organs are merged; mobile uses this exact geometry and organ count. */
export function createSulfurCactusGeometry(variant=0){
  if(![0,1,2].includes(variant))throw new RangeError('Sulfur cactus prototype must be 0, 1 or 2.');
  const mesh=new PlantMesh(),palette=SULFUR_CACTUS_COLORS;
  const green=new THREE.Color(palette.green),purple=new THREE.Color(palette.purple),red=new THREE.Color(palette.leaf);
  const bark=new THREE.Color(palette.bark),padSurfaces=[],figConnections=[];
  const lean=(variant-1)*.07;
  const pods=[
    [-.04,.48,.04,.546,.38,.448], [.08+lean,1.31,.02,.476,.35,.406],
    [-.02+lean,2.08,-.02,.420,.32,.378], [.10+lean,2.80,0,.364,.30,.322],
    [1.15,1.35,-.02,.39,.33,.3375],
  ];
  const wood=(points,baseRadius,tipRadius,fromPad=null,toPad=null)=>{
    const curve=new THREE.CatmullRomCurve3(points,false,'centripetal'),centers=curve.getPoints(8);
    const frames=curve.computeFrenetFrames(8,false),strands=fromPad===null?3:4;
    const spread=fromPad===null?.07:toPad===4?.11:.18;
    for(let strand=0;strand<strands;strand++){
      const path=centers.map((center,i)=>{
        const u=i/8,angle=strand/strands*TAU+u*TAU*1.12+variant*.23+(fromPad??0)*.31;
        const reach=spread*(.60+.40*Math.sin(u*Math.PI));
        return center.clone().addScaledVector(frames.normals[i],Math.cos(angle)*reach)
          .addScaledVector(frames.binormals[i],Math.sin(angle)*reach);
      });
      const start=mesh.positions.length/3;
      mesh.tube(path,path.map((_,i)=>baseRadius+(tipRadius-baseRadius)*i/8),
        (u,v)=>bark.clone().multiplyScalar(.82+strand*.025+.10*Math.cos(v*TAU*5+u*.4)+.04*Math.sin(u*19)).getHex(),6);
      if(fromPad!==null)figConnections.push({start,lastRing:start+8*7,stride:7,fromPad,toPad,strand});
    }
  };
  wood([V(0,.08,0),V(-.01,.18,.02),V(-.04,.34,.04),V(-.04,.48,.04)],.07,.055);
  for(let i=0;i<3;i++){
    const [x,y,z,,height]=pods[i],[nextX,nextY,nextZ,,nextHeight]=pods[i+1];
    const lower=y+height,upper=nextY-nextHeight;
    // Four root-like strands wind around each other between the pads. Their
    // ends spread into the flesh rather than terminating on a single stick.
    wood([V(x,lower-.19,z),
      V((x+nextX)/2-.035,(lower+upper)/2,(z+nextZ)/2-.035),
      V(nextX,upper+.19,nextZ)],.042-i*.002,.032-i*.002,i,i+1);
  }
  wood([V(pods[1][0]+.22,1.30,.02),V(.57,1.22,-.015),V(.78,1.30,-.05),V(1.03,1.35,-.02)],.045,.034,1,4);
  for(let root=0;root<6;root++){
    const angle=root/6*TAU+variant*.53,length=.58+(root%3)*.10;
    const along=(fraction,height,bend=0)=>V(Math.cos(angle+bend)*length*fraction,height,Math.sin(angle+bend)*length*fraction);
    const elbow=along(.59,.072,.15);
    mesh.tube([along(.09,.24),along(.36,.115,-.09),elbow,along(.84,.032,.04),along(1,.012,-.11)],
      [.077,.053,.038,.019,.004],(u,t)=>bark.clone().lerp(new THREE.Color(palette.root),.32+.17*Math.sin(u*19+t*TAU*3)).getHex(),5);
    const fork=along(1.09,.013,.27+root%2*.13);
    mesh.tube([elbow,elbow.clone().lerp(fork,.56).setY(.029),fork],[.027,.013,.0035],palette.root,4);
  }
  pods.forEach(([x,y,z,rx,ry,rz],index)=>{
    const base=(index+variant)%2?green.clone():purple.clone();
    const start=mesh.positions.length/3;
    mesh.grid(10,16,(u,v)=>{
      const a=v*TAU,rib=1+.045*Math.cos(a*8+.4*u)+.025*Math.cos(a*3+index),bulge=Math.sin(u*Math.PI);
      return V(x+Math.cos(a)*rx*bulge*rib,y+Math.cos(u*Math.PI)*ry,z+Math.sin(a)*rz*bulge*rib);
    },(u,v)=>base.clone().multiplyScalar(.89+.08*Math.cos(v*TAU*8)+.06*Math.sin(u*31+v*39)).getHex());
    padSurfaces.push({start,count:mesh.positions.length/3-start});
    // Two staggered rings read as yellow cactus knobs from every side.
    for(let row=0;row<2;row++)for(let knob=0;knob<6;knob++){
      const a=knob/6*TAU+row*.43+index*.17,h=row?.34:-.30,bulge=Math.sqrt(1-h*h);
      const normal=V(Math.cos(a),.22,Math.sin(a)).normalize();
      const center=V(x+Math.cos(a)*rx*bulge*1.04,y+ry*h,z+Math.sin(a)*rz*bulge*1.04);
      const size=.037+.012*Math.sin(a*7+index)**2;
      mesh.ellipsoid(center,V(size*.92,size*1.12,size),palette.knob,{segments:5,rings:3});
      mesh.tube([center,center.clone().addScaledVector(normal,size+.018)], [.012,0],palette.spine,4);
    }
  });
  for(const index of [3,4]){
    const [x,y,z,,height]=pods[index],root=V(x,y+height*.73,z);
    const leaves=index===3?7:5;
    for(let leaf=0;leaf<leaves;leaf++){
      const a=leaf/leaves*TAU+index*.31+variant*.24,length=(index===3?.57:.36)*(.86+.14*Math.sin(leaf*2.7)**2);
      mesh.leaf(root,V(x+Math.cos(a)*length,y+height+.15+(leaf%2)*.11,z+Math.sin(a)*length),.078,
        (u,v)=>red.clone().multiplyScalar(.74+.31*Math.sin(u*Math.PI)+.10*(1-Math.abs(v*2-1))).getHex(),
        {segments:5,columns:2,curve:.045,cup:.27,twist:.20});
    }
  }
  const geometry=mesh.geometry({normalizeHeight:false});
  geometry.name=`root-fig-cactus-${variant}`;
  // Surface ranges permit geometric attachment checks without adding draws.
  geometry.userData={padSurfaces,figConnections};
  return geometry;
}
