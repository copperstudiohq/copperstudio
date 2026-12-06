import * as THREE from './vendor/three.module.js';

/** Closed faceted calving prism, inside the original unit downward cone.
 * Local wide attachmentY0 and tipY−1 preserve every existing physical spike. */
export function createArcticIcicleGeometry(){
  const positions=[],indices=[],sides=6,levels=[0,.17,.51,.80];
  for(const[level,t]of levels.entries())for(let side=0;side<sides;side++){
    const angle=side/sides*Math.PI*2+[0,.085,-.055,.035][level],remaining=1-t;
    const facet=[.97,.83,1,.88,.94,.86][side],radius=remaining*(level===0?facet:facet*.91);
    const bendX=remaining*Math.sin(t*Math.PI)*.035,bendZ=remaining*Math.sin(t*Math.PI*1.3)*.025;
    positions.push(Math.cos(angle)*radius+bendX,-t,Math.sin(angle)*radius+bendZ);
  }
  for(let layer=0;layer<levels.length-1;layer++)for(let side=0;side<sides;side++){
    const a=layer*sides+side,b=layer*sides+(side+1)%sides,c=a+sides,d=b+sides;
    indices.push(a,b,c,b,d,c);
  }
  const tip=positions.length/3;positions.push(0,-1,0);
  const cap=positions.length/3;positions.push(0,0,0);
  for(let side=0;side<sides;side++){indices.push((levels.length-1)*sides+side,(levels.length-1)*sides+(side+1)%sides,tip);indices.push(cap,(side+1)%sides,side);}
  const indexed=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(positions,3));indexed.setIndex(indices);
  const geometry=indexed.toNonIndexed();indexed.dispose();geometry.computeVertexNormals();
  const p=geometry.attributes.position,uv=new Float32Array(p.count*2),colors=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
    uv[i*2]=Math.atan2(p.getZ(i),p.getX(i))/Math.PI/2+.5;uv[i*2+1]=-p.getY(i);
    const shade=.91+.09*(-p.getY(i));colors.fill(shade,i*3,i*3+3);
  }
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  geometry.computeBoundingBox();geometry.computeBoundingSphere();geometry.userData={arcticCalvingIcicle:true,triangles:p.count/3,closed:true};return geometry;
}
/** Device-independent variation changes neither spike positions nor envelopes. */
export function setArcticIciclePose(spike,target=new THREE.Object3D()){
  if(!spike||![spike.x,spike.y,spike.z,spike.radius,spike.length].every(Number.isFinite)||spike.radius<=0||spike.length<=0)
    throw new TypeError('An Arctic icicle needs a finite positive physical cone.');
  const seed=(spike.seed??0)>>>0,hash=n=>{let v=Math.imul(n+1,374761393);v=Math.imul(v^(v>>>13),1274126177);return((v^(v>>>16))>>>0)/4294967296;};
  target.position.set(spike.x/25,spike.z/25,spike.y/25);target.rotation.set(0,hash(seed)*Math.PI*2,0);
  target.scale.set(spike.radius/25*(.88+.12*hash(seed+31)),spike.length/25,spike.radius/25*(.88+.12*hash(seed+73)));
  target.updateMatrix();return target;
}
