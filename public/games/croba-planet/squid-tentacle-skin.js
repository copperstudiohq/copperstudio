import * as THREE from './vendor/three.module.js';
import {uploadAttributePrefix} from './dynamic-attribute-upload.js';

export const SQUID_TENTACLE_SIDES=12;
export const SQUID_TENTACLE_SUBDIVISIONS=4;
export const SQUID_TENTACLE_RINGS=8*SQUID_TENTACLE_SUBDIVISIONS+1;
const ARMS=8,LINKS=8,TAPER=.84,STRIDE=SQUID_TENTACLE_SIDES+1;
const ROOT_RINGS=3;
export const SQUID_TENTACLE_VERTICES_PER_ARM=(SQUID_TENTACLE_RINGS+ROOT_RINGS)*STRIDE+2;
const VERTICES_PER_ARM=SQUID_TENTACLE_VERTICES_PER_ARM;
const INDICES_PER_ARM=(SQUID_TENTACLE_RINGS-1+ROOT_RINGS)*SQUID_TENTACLE_SIDES*6+SQUID_TENTACLE_SIDES*6;
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};

/** Four painted rings live in the skin instead of separate raised cylinders. */
export function squidTentacleBand(link){
  const centre=Math.floor(link/2)*2+1.5;
  return 1-smooth((Math.abs(link-centre)-.06)/.22);
}

/** One bounded soft surface follows every physical joint exactly. Cubic centre
 * offsets borrow their thickness from the same capsule radius, so the complete
 * circular cross section stays inside the physical tapered capsule envelope.
 * No simulation point, grip or animation clock is changed here. */
export class SquidTentacleSkin{
  constructor(capacity,material){
    if(!Number.isInteger(capacity)||capacity<0)throw new RangeError('Tentacle skin needs a nonnegative animal capacity.');
    this.capacity=capacity;this.count=0;this.disposed=false;this.slots=new Map();
    const vertices=capacity*ARMS*VERTICES_PER_ARM,indices=capacity*ARMS*INDICES_PER_ARM;
    this.positions=new Float32Array(vertices*3);this.normals=new Float32Array(vertices*3);
    const colors=new Float32Array(vertices*3),uv=new Float32Array(vertices*2),bands=new Float32Array(vertices);
    const index=new(vertices>65535?Uint32Array:Uint16Array)(indices),gray=new THREE.Color(0x39424a),blue=new THREE.Color(0x267fe3),tint=new THREE.Color();
    let at=0;
    for(let arm=0;arm<capacity*ARMS;arm++){
      const base=arm*VERTICES_PER_ARM;
      for(let ring=0;ring<SQUID_TENTACLE_RINGS;ring++)for(let side=0;side<=SQUID_TENTACLE_SIDES;side++){
        const vertex=base+ring*STRIDE+side,u=ring/(SQUID_TENTACLE_RINGS-1),band=squidTentacleBand(u*LINKS);
        tint.copy(gray).lerp(blue,band);colors.set(tint.toArray(),vertex*3);uv.set([side/SQUID_TENTACLE_SIDES,u*4],vertex*2);bands[vertex]=band;
        if(ring<SQUID_TENTACLE_RINGS-1&&side<SQUID_TENTACLE_SIDES){
          const a=vertex,b=vertex+STRIDE;
          index.set([a,b,a+1,a+1,b,b+1],at);at+=6;
        }
      }
      for(let end=0;end<2;end++){
        const centre=base+(SQUID_TENTACLE_RINGS+ROOT_RINGS)*STRIDE+end,ring=base+(end?(SQUID_TENTACLE_RINGS-1)*STRIDE:SQUID_TENTACLE_RINGS*STRIDE);
        colors.set(gray.toArray(),centre*3);uv.set([.5,end*4],centre*2);
        for(let side=0;side<SQUID_TENTACLE_SIDES;side++){
          index.set(end?[centre,ring+side+1,ring+side]:[centre,ring+side,ring+side+1],at);at+=3;
        }
      }
      for(let root=0;root<ROOT_RINGS;root++)for(let side=0;side<=SQUID_TENTACLE_SIDES;side++){
        const vertex=base+(SQUID_TENTACLE_RINGS+root)*STRIDE+side;
        colors.set(gray.toArray(),vertex*3);uv.set([side/SQUID_TENTACLE_SIDES,-.25*(1-(root+1)/(ROOT_RINGS+1))],vertex*2);
        if(side<SQUID_TENTACLE_SIDES){
          const next=root===ROOT_RINGS-1?base+side:vertex+STRIDE;
          index.set([vertex,next,vertex+1,vertex+1,next,next+1],at);at+=6;
        }
      }
    }
    this.geometry=new THREE.BufferGeometry();
    this.geometry.setAttribute('position',new THREE.BufferAttribute(this.positions,3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('normal',new THREE.BufferAttribute(this.normals,3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
    this.geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    this.geometry.setAttribute('squidBand',new THREE.BufferAttribute(bands,1));
    this.geometry.setIndex(new THREE.BufferAttribute(index,1));this.geometry.setDrawRange(0,0);
    this.geometry.boundingBox=new THREE.Box3();this.geometry.boundingSphere=new THREE.Sphere();
    this.mesh=new THREE.Mesh(this.geometry,material);this.mesh.name='eight-continuous-squid-tentacles';
    this.mesh.visible=false;this.mesh.castShadow=true;this.mesh.receiveShadow=true;
    this.nodes=Array.from({length:LINKS+1},()=>new THREE.Vector3());
    this.centres=Array.from({length:SQUID_TENTACLE_RINGS},()=>new THREE.Vector3());
    this.radii=new Float64Array(SQUID_TENTACLE_RINGS);this.frameHistory=new Map();
    this.m0=new THREE.Vector3();this.m1=new THREE.Vector3();this.linear=new THREE.Vector3();this.offset=new THREE.Vector3();
    this.tangent=new THREE.Vector3();this.side=new THREE.Vector3();this.across=new THREE.Vector3();this.normal=new THREE.Vector3();this.point=new THREE.Vector3();
    this.cos=new Float64Array(STRIDE);this.sin=new Float64Array(STRIDE);
    for(let side=0;side<STRIDE;side++){const angle=side/SQUID_TENTACLE_SIDES*Math.PI*2;this.cos[side]=Math.cos(angle);this.sin[side]=Math.sin(angle);}
  }
  begin(){this.count=0;this.slots.clear();this.geometry.boundingBox.makeEmpty();}
  add(squid){
    if(this.disposed)return;
    if(this.count>=this.capacity)throw new RangeError('Tentacle skin exceeds its prepared animal capacity.');
    this.slots.set(squid.id,this.count);
    let frames=this.frameHistory.get(squid.id);if(!frames){frames=Array.from({length:ARMS},()=>new THREE.Vector3());this.frameHistory.set(squid.id,frames);}
    const radius=(Number.isFinite(squid.armRadius)&&squid.armRadius>0?squid.armRadius:2.7*squid.headRadius/15)/25;
    for(let arm=0;arm<ARMS;arm++){
      for(let joint=0;joint<=LINKS;joint++){const p=squid.tentacles[arm][joint];this.nodes[joint].set(p.x/25,p.z/25,p.y/25);}
      for(let ring=0;ring<SQUID_TENTACLE_RINGS;ring++){
        const u=ring/SQUID_TENTACLE_SUBDIVISIONS,link=Math.min(LINKS-1,Math.floor(u)),t=u-link,t2=t*t,t3=t2*t;
        const a=this.nodes[link],b=this.nodes[link+1],centre=this.centres[ring];
        this.m0.copy(b).sub(this.nodes[Math.max(0,link-1)]).multiplyScalar(link===0?1:.5);
        this.m1.copy(this.nodes[Math.min(LINKS,link+2)]).sub(a).multiplyScalar(link===LINKS-1?1:.5);
        centre.copy(a).multiplyScalar(2*t3-3*t2+1).addScaledVector(this.m0,t3-2*t2+t)
          .addScaledVector(b,-2*t3+3*t2).addScaledVector(this.m1,t3-t2);
        this.linear.copy(a).lerp(b,t);this.offset.copy(centre).sub(this.linear);
        const nominal=radius*TAPER**link*(1+(TAPER-1)*t),offset=this.offset.length(),budget=nominal*.18;
        if(offset>budget)this.offset.multiplyScalar(budget/offset);
        centre.copy(this.linear).add(this.offset);
        this.radii[ring]=Math.max(nominal*.8,nominal-this.offset.length());
      }
      const base=(this.count*ARMS+arm)*VERTICES_PER_ARM;
      for(let ring=0;ring<SQUID_TENTACLE_RINGS;ring++){
        const centre=this.centres[ring],before=this.centres[Math.max(0,ring-1)],after=this.centres[Math.min(SQUID_TENTACLE_RINGS-1,ring+1)];
        this.tangent.copy(after).sub(before);if(this.tangent.lengthSq()<1e-12)this.tangent.set(0,-1,0);else this.tangent.normalize();
        if(!ring)this.side.copy(frames[arm]);
        this.side.addScaledVector(this.tangent,-this.side.dot(this.tangent));
        if(this.side.lengthSq()<1e-8){
          this.side.set(Math.abs(this.tangent.x)<.8?1:0,Math.abs(this.tangent.x)<.8?0:1,0);
          this.side.addScaledVector(this.tangent,-this.side.dot(this.tangent));
        }
        this.side.normalize();if(!ring)frames[arm].copy(this.side);
        this.across.crossVectors(this.side,this.tangent).normalize();
        const radius=this.radii[ring],span=before.distanceTo(after)||1,dr=(this.radii[Math.min(SQUID_TENTACLE_RINGS-1,ring+1)]-this.radii[Math.max(0,ring-1)])/span;
        for(let side=0;side<STRIDE;side++){
          const vertex=base+ring*STRIDE+side;
          this.normal.copy(this.side).multiplyScalar(this.cos[side]).addScaledVector(this.across,this.sin[side]);
          this.point.copy(centre).addScaledVector(this.normal,radius);
          const at=vertex*3;this.positions[at]=this.point.x;this.positions[at+1]=this.point.y;this.positions[at+2]=this.point.z;
          this.geometry.boundingBox.expandByPoint(this.point);
          this.normal.addScaledVector(this.tangent,-dr).normalize();this.normals[at]=this.normal.x;this.normals[at+1]=this.normal.y;this.normals[at+2]=this.normal.z;
        }
      }
      // A smooth root hemisphere joins the mantle inside the physical root
      // sphere. A flat cap here would leave a hole where that sphere touched it.
      this.tangent.copy(this.centres[1]).sub(this.centres[0]).normalize();
      this.side.copy(frames[arm]);this.across.crossVectors(this.side,this.tangent).normalize();
      for(let root=0;root<ROOT_RINGS;root++){
        const angle=(root+1)/(ROOT_RINGS+1)*Math.PI/2,around=Math.sin(angle),back=-Math.cos(angle),radius=this.radii[0];
        for(let side=0;side<STRIDE;side++){
          const at=(base+(SQUID_TENTACLE_RINGS+root)*STRIDE+side)*3;
          this.normal.copy(this.side).multiplyScalar(this.cos[side]*around).addScaledVector(this.across,this.sin[side]*around).addScaledVector(this.tangent,back);
          this.point.copy(this.centres[0]).addScaledVector(this.normal,radius);this.geometry.boundingBox.expandByPoint(this.point);
          this.positions[at]=this.point.x;this.positions[at+1]=this.point.y;this.positions[at+2]=this.point.z;
          this.normals[at]=this.normal.x;this.normals[at+1]=this.normal.y;this.normals[at+2]=this.normal.z;
        }
      }
      for(let end=0;end<2;end++){
        const vertex=base+(SQUID_TENTACLE_RINGS+ROOT_RINGS)*STRIDE+end,centre=this.centres[end*(SQUID_TENTACLE_RINGS-1)];
        const at=vertex*3;this.positions[at]=centre.x;this.positions[at+1]=centre.y;this.positions[at+2]=centre.z;
        this.tangent.copy(end?this.centres.at(-1):this.centres[0]).sub(end?this.centres.at(-2):this.centres[1]).normalize();
        if(!end){this.point.copy(centre).addScaledVector(this.tangent,this.radii[0]);this.positions[at]=this.point.x;this.positions[at+1]=this.point.y;this.positions[at+2]=this.point.z;this.geometry.boundingBox.expandByPoint(this.point);}
        this.normals[at]=this.tangent.x;this.normals[at+1]=this.tangent.y;this.normals[at+2]=this.tangent.z;
      }
    }
    this.count++;
  }
  finish(){
    this.mesh.visible=this.count>0;this.geometry.setDrawRange(0,this.count*ARMS*INDICES_PER_ARM);
    if(!this.count){this.geometry.boundingSphere.makeEmpty();return;}
    const vertices=this.count*ARMS*VERTICES_PER_ARM;
    uploadAttributePrefix(this.geometry.attributes.position,vertices);uploadAttributePrefix(this.geometry.attributes.normal,vertices);
    this.geometry.boundingBox.getBoundingSphere(this.geometry.boundingSphere);
  }
  dispose(){if(this.disposed)return;this.disposed=true;this.geometry.dispose();this.mesh.removeFromParent();this.frameHistory.clear();this.slots.clear();}
}
