import * as THREE from './vendor/three.module.js';

const SIDES=12,CORE_RADIUS=.84;
/** A bounded low-poly skin joins the actual articulated stations. Armor keeps
 * its independent hard joints; this continuous surface closes their moving
 * wedges without stretching or multiplying the expensive plate prototypes. */
export class WormContinuousBody{
  constructor(capacity,stations,material,name='worm-continuous-undershell'){
    this.capacity=capacity;this.stations=stations;this.count=0;this.indexCount=0;this.disposed=false;
    const vertices=capacity*stations*SIDES;
    this.positions=new Float32Array(vertices*3);this.normals=new Float32Array(vertices*3);
    this.soil=new Float32Array(vertices*3);const colors=new Float32Array(vertices*3),uv=new Float32Array(vertices*2);
    for(let i=0;i<vertices;i++){
      const shade=.91+.06*Math.cos(i%SIDES/SIDES*Math.PI*2);
      colors.set([.31*shade,.26*shade,.18*shade],i*3);
      uv.set([i%SIDES/SIDES,Math.floor(i/SIDES)%stations*.7],i*2);
    }
    this.indices=new Uint16Array(capacity*(stations-1)*SIDES*6);
    this.geometry=new THREE.BufferGeometry();
    for(const [name,array,size]of [['position',this.positions,3],['normal',this.normals,3],['wormSoil',this.soil,3]])
      this.geometry.setAttribute(name,new THREE.BufferAttribute(array,size).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
    this.geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    this.geometry.setIndex(new THREE.BufferAttribute(this.indices,1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setDrawRange(0,0);this.geometry.userData.continuousWormBody=true;
    this.mesh=new THREE.Mesh(this.geometry,material);this.mesh.name=name;this.mesh.visible=false;
    this.tangent=new THREE.Vector3();this.side=new THREE.Vector3();this.across=new THREE.Vector3();
    this.box=new THREE.Box3();this.geometry.boundingSphere=new THREE.Sphere();
  }
  reset(){this.count=0;this.indexCount=0;}
  add(segments,groundAt=null){
    if(this.disposed||this.count>=this.capacity||segments?.length!==this.stations)return false;
    const base=this.count*this.stations*SIDES;
    for(let row=0;row<segments.length;row++){
      const p=segments[row],front=segments[Math.max(0,row-1)],back=segments[Math.min(segments.length-1,row+1)];
      this.tangent.set(front.x-back.x,front.z-back.z,front.y-back.y);
      if(this.tangent.lengthSq()<1e-12)this.tangent.set(0,0,1);else this.tangent.normalize();
      if(row===0)this.side.set(1,0,0);
      // Parallel transport the cross section, avoiding a sudden 180-degree
      // frame flip when a breaching body points vertically through the soil.
      this.side.addScaledVector(this.tangent,-this.side.dot(this.tangent));
      if(this.side.lengthSq()<1e-8)this.side.set(0,1,0).addScaledVector(this.tangent,-this.tangent.y);
      if(this.side.lengthSq()<1e-8)this.side.set(0,0,1).addScaledVector(this.tangent,-this.tangent.z);
      this.side.normalize();this.across.crossVectors(this.tangent,this.side).normalize();
      const radius=Math.max(0,p.radius??0)/25*CORE_RADIUS;
      for(let side=0;side<SIDES;side++){
        const angle=side/SIDES*Math.PI*2,c=Math.cos(angle),s=Math.sin(angle),i=(base+row*SIDES+side)*3;
        const nx=this.side.x*c+this.across.x*s,ny=this.side.y*c+this.across.y*s,nz=this.side.z*c+this.across.z*s;
        const x=p.x/25+nx*radius,y=p.z/25+ny*radius,z=p.y/25+nz*radius;
        this.positions[i]=x;this.positions[i+1]=y;this.positions[i+2]=z;
        this.normals[i]=nx;this.normals[i+1]=ny;this.normals[i+2]=nz;
        this.soil[i]=groundAt?(groundAt(x*25,z*25)??p.ground??0)/25:0;this.soil[i+1]=this.soil[i+2]=0;
      }
      if(!row||Math.hypot(p.x-front.x,p.y-front.y,p.z-front.z)<1e-6)continue;
      for(let side=0;side<SIDES;side++){
        const next=(side+1)%SIDES,a=base+(row-1)*SIDES+side,b=base+row*SIDES+side;
        const c=base+(row-1)*SIDES+next,d=base+row*SIDES+next;
        const index=this.indexCount;this.indices[index]=a;this.indices[index+1]=b;this.indices[index+2]=c;
        this.indices[index+3]=c;this.indices[index+4]=b;this.indices[index+5]=d;this.indexCount+=6;
      }
    }
    this.count++;return true;
  }
  finish(){
    this.mesh.visible=this.indexCount>0;this.geometry.setDrawRange(0,this.indexCount);
    if(!this.indexCount)return;
    for(const name of ['position','normal','wormSoil'])this.geometry.attributes[name].needsUpdate=true;
    this.geometry.index.needsUpdate=true;
    this.box.setFromArray(this.positions.subarray(0,this.count*this.stations*SIDES*3));
    this.box.getBoundingSphere(this.geometry.boundingSphere);
  }
  dispose(){if(this.disposed)return;this.disposed=true;this.geometry.dispose();this.mesh.removeFromParent();}
}
