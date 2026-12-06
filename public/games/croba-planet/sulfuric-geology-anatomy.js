import * as THREE from './vendor/three.module.js';
const TAU=Math.PI*2;
const color=new THREE.Color();
function meshBuilder(){
  const positions=[],colors=[],indices=[];
  const vertex=(x,y,z,tint)=>{const index=positions.length/3;positions.push(x,y,z);color.setHex(tint);colors.push(color.r,color.g,color.b);return index;};
  const face=(a,b,c)=>indices.push(a,b,c);
  return{positions,indices,vertex,face,finish(name,metadata={}){
    const indexed=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    indexed.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));indexed.setIndex(indices);
    const geometry=indexed.toNonIndexed();indexed.dispose();geometry.computeVertexNormals();
    const p=geometry.attributes.position,n=geometry.attributes.normal,uv=[];
    for(let i=0;i<p.count;i++){
      const nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i)),nz=Math.abs(n.getZ(i));
      uv.push(...(ny>=nx&&ny>=nz?[p.getX(i),p.getZ(i)]:nx>=nz?[p.getZ(i),p.getY(i)]:[p.getX(i),p.getY(i)]));
    }
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.computeBoundingBox();geometry.computeBoundingSphere();
    geometry.name=name;geometry.userData={preparedPrototype:true,...metadata};return geometry;
  }};
}
function connect(builder,a,b,inward=false){
  for(let i=0;i<a.length;i++){const j=(i+1)%a.length;
    if(inward){builder.face(a[i],a[j],b[i]);builder.face(a[j],b[j],b[i]);}
    else{builder.face(a[i],b[i],a[j]);builder.face(a[j],b[i],b[j]);}
  }
}
function cap(builder,ring,center,up){
  const middle=builder.vertex(...center,0x918b7d);
  for(let i=0;i<ring.length;i++){const next=(i+1)%ring.length;if(up)builder.face(middle,ring[next],ring[i]);else builder.face(middle,ring[i],ring[next]);}
}
function fumarole(){
  const builder=meshBuilder(),rings=[],sectors=24;
  const levels=[[-.5,1.10],[-.36,.98],[-.22,.79],[-.08,.70],[.06,.60],[.20,.54],[.34,.48],[.45,.41]];
  for(const [layer,[height,radius]]of levels.entries()){
    const ring=[];
    for(let side=0;side<sectors;side++){
      const angle=side/sectors*TAU,r=radius*(.91+.055*Math.sin(side*2.7+layer*.8)+.027*Math.cos(side*5.1-layer));
      const y=height+(layer===0?0:.014*Math.sin(side*1.9+layer*2.4));
      const cx=layer===0?0:.026*Math.sin(layer*.8),cz=layer===0?0:.026*Math.cos(layer*.7);
      ring.push(builder.vertex(cx+Math.cos(angle)*r,y,cz+Math.sin(angle)*r,
        layer<3?(side%3===0?0x8c8272:0xb4a995):side%4===0?0x7d7669:0xa69b85));
    }
    if(rings.length)connect(builder,rings.at(-1),ring);rings.push(ring);
  }
  cap(builder,rings[0],[0,-.5,0],false);
  const outer=rings.at(-1),inner=[];
  for(let layer=0;layer<3;layer++){
    const ring=[];
    for(let side=0;side<sectors;side++){
      const angle=side/sectors*TAU,at=outer[side]*3,radius=[.245,.205,.17][layer]*(1+.07*Math.sin(side*2.1));
      ring.push(builder.vertex(.026*Math.sin(5.6)+Math.cos(angle)*radius,
        layer===0?builder.positions[at+1]:[0,.25,.115][layer],.026*Math.cos(4.9)+Math.sin(angle)*radius,
        layer===0?0x8e8165:layer===1?0x514b3d:0x2a2923));
    }
    if(layer===0){
      for(let side=0;side<sectors;side++){const next=(side+1)%sectors;builder.face(outer[side],ring[side],outer[next]);builder.face(outer[next],ring[side],ring[next]);}
    }else connect(builder,ring,inner.at(-1),true);
    inner.push(ring);
  }
  cap(builder,inner.at(-1),[.026*Math.sin(5.6),.115,.026*Math.cos(4.9)],true);
  return{builder,sectors,rings};
}
/** Closed, fractured tapered basalt with an actual recessed fumarole throat.
 * Local dimensions preserve the old1.2m-radius/1m-high prototype envelope. */
export function createFumaroleRockGeometry(){
  return fumarole().builder.finish('fractured-fumarole-basalt',{anatomy:'closed irregular basalt buttress, chipped shoulders and recessed throat',triangles:528,collisionRadius:1.2});
}
/** Thin closed sulphur accretions seated on the same basalt's real facets. */
export function createFumaroleCrustGeometry(){
  const {builder:rock,sectors}=fumarole(),builder=meshBuilder(),point=index=>new THREE.Vector3().fromArray(rock.positions,index*3);
  const patches=[];
  for(let patch=0;patch<10;patch++){
    const layer=2+patch%5,side=(patch*7+3)%sectors,face=(layer-1)*sectors*2+side*2;
    const a=point(rock.indices[face*3]),b=point(rock.indices[face*3+1]),c=point(rock.indices[face*3+2]);
    const normal=new THREE.Vector3().crossVectors(b.clone().sub(a),c.clone().sub(a)).normalize();
    const weights=[[.19,.25],[.52,.16],[.66,.25],[.32,.52],[.15,.42]],lower=[],upper=[];
    for(const [u,v]of weights){
      const root=a.clone().multiplyScalar(1-u-v).addScaledVector(b,u).addScaledVector(c,v).addScaledVector(normal,.001);
      lower.push(builder.vertex(root.x,root.y,root.z,0xc1ac61));
      const top=root.clone().addScaledVector(normal,.009+.006*Math.sin(patch*2.1+u*5)**2);
      upper.push(builder.vertex(top.x,top.y,top.z,patch%3?0xe0ce84:0xbfa356));
    }
    connect(builder,lower,upper,true);
    for(let i=1;i<lower.length-1;i++){builder.face(lower[0],lower[i+1],lower[i]);builder.face(upper[0],upper[i],upper[i+1]);}
    patches.push({face,normal:normal.toArray()});
  }
  return builder.finish('fumarole-sulfur-accretion',{anatomy:'thin closed irregular sulfur crust attached to basalt facets',patches});
}
/** Intergrown prismatic salt with chipped corners, bevels and broken cleavage
 * planes. Every individual crystal is closed and fits the old cone's footprint. */
export function createSulfuricCrystalGeometry(){
  const builder=meshBuilder(),pieces=[];
  for(const [index,[cx,cz,rx,rz,height,turn]]of [[0,0,.105,.09,.96,.08],[-.12,.025,.060,.058,.66,-.16],
    [.12,.045,.055,.060,.78,.28],[.025,-.13,.061,.055,.62,-.23]].entries()){
    const outline=[[-1,-.65],[-.62,-1],[.58,-1],[1,-.60],[1,.62],[.57,1],[-.64,1],[-1,.55]],rings=[];
    for(let layer=0;layer<3;layer++){
      const ring=[],scale=layer===2?.78:1,y=-.5+height-(layer===0?height:layer===1?.06:0);
      for(const [side,[x,z]]of outline.entries()){
        const px=x*rx*scale,pz=z*rz*scale,chip=layer===2?.014*Math.sin(side*2.3+index)**2:0;
        ring.push(builder.vertex(cx+px*Math.cos(turn)-pz*Math.sin(turn),y-chip,
          cz+px*Math.sin(turn)+pz*Math.cos(turn),layer===2?0xf0e9d8:side%3===0?0xbdb6a6:0xe1d8c2));
      }
      if(rings.length)connect(builder,rings.at(-1),ring);rings.push(ring);
    }
    cap(builder,rings[0],[cx,-.5,cz],false);cap(builder,rings.at(-1),[cx,-.5+height-.009,cz],true);
    pieces.push({x:cx,z:cz,height});
  }
  return builder.finish('layered-chipped-salt-outcrop',{anatomy:'four intergrown closed salt prisms with broken cleavage planes',pieces});
}
