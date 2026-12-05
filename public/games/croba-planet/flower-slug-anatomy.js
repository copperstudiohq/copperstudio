import * as THREE from './vendor/three.module.js';
import {PlantMesh} from './plant-mesh.js';

const TAU=Math.PI*2,V=(x,y,z)=>new THREE.Vector3(x,y,z);
export const FLOWER_SLUG_COLORS=Object.freeze({navy:0x102943,green:0x1d4b37,foot:0x12313a,iris:0xb5ca73,petal:0xbc3447});

/** Local metres: +Z forward, Y up. A continuous rising back forms the tall
 * sealed head; the three eyes and flower are embedded organs, never stalks.
 * @returns {{skin:THREE.BufferGeometry,face:THREE.BufferGeometry,flower:THREE.BufferGeometry}} */
export function buildFlowerSlugAnatomy(){
  const skin=new PlantMesh(),face=new PlantMesh(),flower=new PlantMesh();
  const tint=new THREE.Color(),navy=new THREE.Color(FLOWER_SLUG_COLORS.navy),green=new THREE.Color(FLOWER_SLUG_COLORS.green),red=new THREE.Color(FLOWER_SLUG_COLORS.petal),other=new THREE.Color();
  const spine=new THREE.CatmullRomCurve3([
    V(0,.045,-.405),V(0,.075,-.32),V(0,.115,-.16),V(0,.125,.04),
    V(0,.18,.18),V(0,.32,.255),V(0,.50,.265),V(0,.59,.26),V(0,.635,.245),
  ],false,'catmullrom',.5);
  const widths=new THREE.CatmullRomCurve3([
    V(0,0,0),V(.095,.045,0),V(.15,.085,0),V(.15,.09,0),
    V(.14,.13,0),V(.115,.105,0),V(.135,.115,0),V(.11,.10,0),V(0,0,0),
  ],false,'catmullrom',.5);
  const rows=40,centres=[],frames=[],radii=[];
  for(let row=0;row<=rows;row++){
    const u=row/rows,tangent=spine.getTangent(u);
    centres.push(spine.getPoint(u));frames.push(V(0,tangent.z,-tangent.y).normalize());radii.push(widths.getPoint(u));
  }
  skin.grid(rows,24,(u,v)=>{
    const row=Math.round(u*rows),a=v*TAU,r=radii[row],p=centres[row].clone();
    p.x+=Math.cos(a)*Math.max(0,r.x);p.addScaledVector(frames[row],Math.sin(a)*Math.max(0,r.y));return p;
  },(u,v)=>{
    const top=THREE.MathUtils.smoothstep(Math.sin(v*TAU),-.05,.8),mottle=Math.sin(u*53+v*91)*Math.sin(v*137-u*89);
    return tint.copy(navy).lerp(green,top*.95).multiplyScalar(.93+.045*mottle+.025*Math.sin(u*21+v*17)).getHex();
  });
  // The wide, low muscular foot overlaps the sealed underside. Its anchor
  // remains at ground level while breathing/crawling deform the flesh above.
  skin.ellipsoid(V(0,.039,-.04),V(.165,.037,.38),(u,v)=>tint.setHex(FLOWER_SLUG_COLORS.foot)
    .lerp(other.setHex(0x1b4037),Math.max(0,Math.cos(u*Math.PI))*.35).getHex(),{segments:24,rings:10});

  // Seat every lens on actual generated triangles, so neither the eye backs
  // nor their soft socket folds float ahead of the curved, mouthless face.
  const shell=skin.geometry({normalizeHeight:false}),probeMaterial=new THREE.MeshBasicMaterial(),probe=new THREE.Mesh(shell,probeMaterial),eyeCenters=[];
  probe.updateMatrixWorld(true);
  try{
    for(const [x,y]of[[-.075,.485],[.075,.485],[0,.552]]){
      const hit=new THREE.Raycaster(V(x,y,.8),V(0,0,-1),0,1).intersectObject(probe)[0];
      if(!hit)throw new Error('The flower slug eye could not be seated on its sealed head.');
      const centre=hit.point.clone(),normal=hit.face.normal.clone().normalize();
      if(normal.z<0)normal.negate();
      const rotation=new THREE.Quaternion().setFromUnitVectors(V(0,0,1),normal);
      const local=(lx,ly,lz)=>V(lx,ly,lz).applyQuaternion(rotation).add(centre);
      const ellipsoid=(target,offset,radius,color,segments=12,rings=8)=>target.grid(rings,segments,(u,v)=>{
        const theta=u*Math.PI,a=v*TAU;
        return local(offset.x+Math.sin(theta)*Math.cos(a)*radius.x,offset.y+Math.cos(theta)*radius.y,offset.z+Math.sin(theta)*Math.sin(a)*radius.z);
      },color);
      skin.grid(4,18,(u,v)=>{
        const a=v*TAU,c=u*TAU;
        return local(Math.cos(a)*(.041+Math.cos(c)*.0055),Math.sin(a)*(.047+Math.cos(c)*.0055),.004+Math.sin(c)*.0055);
      },(u,v)=>tint.copy(navy).lerp(green,.2+.12*Math.sin(v*TAU)).getHex());
      ellipsoid(face,V(0,0,.001),V(.041,.047,.016),0x071d29);
      ellipsoid(face,V(0,0,.011),V(.033,.039,.017),(u,v)=>tint.setHex(FLOWER_SLUG_COLORS.iris)
        .multiplyScalar(.86+.14*Math.sin(v*37+u*13)**2).getHex());
      ellipsoid(face,V(0,0,.027),V(.010,.026,.0045),0x020b11,10,6);
      ellipsoid(face,V(-.009,.013,.031),V(.004,.006,.003),0xd3e7d6,6,4);
      eyeCenters.push(local(0,0,.011).toArray());
    }
  }finally{shell.dispose();probeMaterial.dispose();}

  // Closed, thick petals cup directly around the crown. There is no stem,
  // branch, hidden jaw or mouth-shaped dark opening beneath the flower mimic.
  const crown=V(0,.636,.245),petals=8;
  flower.ellipsoid(crown,V(.081,.036,.078),0x8e263a,{segments:16,rings:8});
  for(let petal=0;petal<petals;petal++){
    const a=petal/petals*TAU+(petal%2)*.07,length=.15+(petal%3)*.008;
    flower.grid(7,12,(u,v)=>{
      const cross=v*TAU,envelope=Math.sin(u*Math.PI),radial=.018+u*length;
      const width=.061*envelope**.72,thickness=.012*envelope;
      return crown.clone().add(V(Math.sin(a)*radial+Math.cos(a)*Math.cos(cross)*width,
        Math.sin(u*Math.PI)*(.053+(petal%2)*.01)-.012*u+Math.sin(cross)*thickness,
        Math.cos(a)*radial-Math.sin(a)*Math.cos(cross)*width));
    },(u,v)=>tint.copy(red).lerp(other.setHex(0xe16a6b),Math.sin(u*Math.PI)*(.13+.12*Math.sin(v*TAU)))
      .multiplyScalar(.84+.12*u+.04*Math.sin(v*29+u*13)).getHex());
  }
  const result={skin:skin.geometry({normalizeHeight:false}),face:face.geometry({normalizeHeight:false}),flower:flower.geometry({normalizeHeight:false})};
  const bounds=new THREE.Box3();for(const geometry of Object.values(result))bounds.union(geometry.boundingBox);
  // Adult height is exactly one metre, measured from the grounded muscular
  // foot to the tallest petal. All attached tissue uses this one transform.
  const sourceGroundY=bounds.min.y,verticalScale=1/(bounds.max.y-sourceGroundY);
  bounds.makeEmpty();
  for(const geometry of Object.values(result)){
    geometry.translate(0,-sourceGroundY,0).scale(1,verticalScale,1);geometry.computeBoundingBox();geometry.computeBoundingSphere();bounds.union(geometry.boundingBox);
  }
  for(const centre of eyeCenters)centre[1]=(centre[1]-sourceGroundY)*verticalScale;
  const triangles=Object.values(result).reduce((sum,g)=>sum+g.index.count/3,0);
  if(triangles>7000)throw new Error('Flower slug anatomy exceeds its 7,000-triangle budget.');
  const metadata={eyeCount:3,mouthVisible:false,petalCount:petals,eyeCenters,lengthMeters:bounds.max.z-bounds.min.z,
    heightMeters:bounds.max.y,headHeightMeters:(.635-sourceGroundY)*verticalScale,sourceGroundY,verticalScale,totalTriangles:triangles,forwardAxis:'+Z'};
  for(const [name,geometry]of Object.entries(result)){
    geometry.name=`flower-slug-${name}`;Object.assign(geometry.userData,metadata);geometry.userData.triangleCount=geometry.index.count/3;
  }
  return result;
}
