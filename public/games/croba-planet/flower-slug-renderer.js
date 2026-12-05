import * as THREE from './vendor/three.module.js';
import {buildFlowerSlugAnatomy} from './flower-slug-anatomy.js';
import {createCreatureSurfaceMaps,applyCreatureSurface} from './creature-materials.js';
import {getWildlifeRenderPopulation} from './wildlife-lifecycle.js';
import {getFlowerSlugScale} from './flower-slugs.js';
import {capRenderDistance} from './render-distance.js';
import {uploadAttributePrefix} from './dynamic-attribute-upload.js';

export const FLOWER_SLUG_VISIBLE_LIMIT=24;
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
const nearest=(a,b)=>a.distance-b.distance;

/** One common tissue deformation keeps the eyes, neck and flower attached.
 * Its analytic Jacobian transforms the surface normal with the same crawl,
 * breathing and crown lean instead of letting specular highlights slide. */
function animated(material,{sourceGroundY,verticalScale}){
  const previous=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey.bind(material);
  const range=(a,b)=>`vec2(${((a-sourceGroundY)*verticalScale).toFixed(8)},${((b-sourceGroundY)*verticalScale).toFixed(8)})`;
  material.onBeforeCompile=shader=>{
    previous(shader);
    shader.vertexShader=`attribute vec2 slugMotion;
      const vec2 slugHeadRange=${range(.15,.55)},slugCrownRange=${range(.59,.72)},slugFootRange=${range(.012,.065)};
      float slugSmoothSlope(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return 6.*t*(1.-t)/(b-a);}
      void slugPose(vec3 p,vec3 n,out vec3 q,out vec3 normal){
        float phase=slugMotion.x,moving=slugMotion.y,head=smoothstep(slugHeadRange.x,slugHeadRange.y,p.y),dh=slugSmoothSlope(slugHeadRange.x,slugHeadRange.y,p.y);
        float crown=smoothstep(slugCrownRange.x,slugCrownRange.y,p.y),dc=slugSmoothSlope(slugCrownRange.x,slugCrownRange.y,p.y),body=1.-head;
        float foot=smoothstep(slugFootRange.x,slugFootRange.y,p.y),df=slugSmoothSlope(slugFootRange.x,slugFootRange.y,p.y),breath=sin(phase*.35);
        float wave=phase-p.z*18.,crawl=sin(wave)*.003*moving,vertical=.003*breath+crawl;
        float sx=1.+.016*breath*body,lean=sin(phase*.23)*.008,sway=sin(phase*.70)*.006,leanZ=sin(phase*.19)*.004;
        q=vec3(p.x*sx+lean*head+sway*crown,p.y+vertical*foot*body,p.z+leanZ*head);
        float xy=-p.x*.016*breath*dh+lean*dh+sway*dc,zy=leanZ*dh;
        float yy=1.+vertical*(df*body-foot*dh),yz=-cos(wave)*.054*moving*foot*body;
        normal.x=n.x/sx;normal.y=(n.y-xy*normal.x-zy*n.z)/(yy-zy*yz);normal.z=n.z-yz*normal.y;normal=normalize(normal);
      }
      ${shader.vertexShader}`.replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
        vec3 slugPosition,slugNormal;slugPose(position,objectNormal,slugPosition,slugNormal);objectNormal=slugNormal;`)
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed=slugPosition;');
  };
  material.customProgramCacheKey=()=>`${key()}|flower-slug-tissue-v1`;return material;
}

/** Three bounded shared draws, including inactive lifecycle reserve capacity.
 * Desktop and mobile use the same metre model and the same tissue animation. */
export class FlowerSlugRenderer{
  constructor(world){
    this.group=new THREE.Group();this.group.name='red-flower-mimic-slugs';this.disposed=false;
    const population=getWildlifeRenderPopulation(world,'flower-slug');this.capacity=Math.max(1,population.length);
    const ids=new Set();for(const animal of population){
      if(typeof animal?.id!=='string'||ids.has(animal.id)||!finite(animal)||!Number.isFinite(animal.heading))throw new TypeError('Flower slugs need unique ids and finite prepared poses.');
      ids.add(animal.id);
    }
    this.geometry=buildFlowerSlugAnatomy();this.maps=createCreatureSurfaceMaps('fish-skin',128);
    const tissue=this.geometry.skin.userData;
    this.motion=new THREE.InstancedBufferAttribute(new Float32Array(this.capacity*2),2).setUsage(THREE.DynamicDrawUsage);
    this.materials={
      skin:animated(applyCreatureSurface(new THREE.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,roughness:.55,clearcoat:.32,clearcoatRoughness:.35,ior:1.33,specularIntensity:.25}),this.maps,.10),tissue),
      face:animated(new THREE.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,roughness:.25,clearcoat:.48,clearcoatRoughness:.2,metalness:0}),tissue),
      flower:animated(applyCreatureSurface(new THREE.MeshPhysicalMaterial({color:0xffffff,vertexColors:true,roughness:.52,clearcoat:.24,clearcoatRoughness:.42,specularIntensity:.22}),this.maps,.055),tissue),
    };
    this.meshes={};
    for(const [kind,geometry]of Object.entries(this.geometry)){
      geometry.setAttribute('slugMotion',this.motion);
      const mesh=new THREE.InstancedMesh(geometry,this.materials[kind],this.capacity);mesh.name=`flower-slug-${kind}`;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.count=0;mesh.visible=false;mesh.castShadow=false;mesh.receiveShadow=true;
      mesh.boundingSphere=new THREE.Sphere().makeEmpty();this.meshes[kind]=mesh;this.group.add(mesh);
    }
    this.transform=new THREE.Object3D();this.selected=[];this.candidates=[];
    this.pool=Array.from({length:this.capacity},()=>({animal:null,distance:0}));this.meshList=Object.values(this.meshes);
  }
  update(world,_time,reducedMotion=false,camera,quality={}){
    if(this.disposed)return;
    const population=getWildlifeRenderPopulation(world,'flower-slug');
    if(population.length>this.capacity)throw new RangeError('Flower slug population exceeds its prepared render capacity.');
    const hasCamera=finite(camera),far=capRenderDistance(quality,50);let candidateCount=0,maxScale=0;
    for(const animal of population){
      if(animal.lifecycleInactive||animal.squidRespawnIn>0||animal.wormRespawnIn>0)continue;
      if(!finite(animal)||!Number.isFinite(animal.heading))throw new TypeError(`Invalid flower slug pose: ${animal.id}`);
      const distance=hasCamera?Math.hypot(animal.x/25-camera.x,animal.z/25-camera.y,animal.y/25-camera.z):0;
      if(distance>far)continue;
      const candidate=this.pool[candidateCount++];candidate.animal=animal;candidate.distance=distance;this.candidates[candidateCount-1]=candidate;
    }
    this.candidates.length=candidateCount;if(hasCamera)this.candidates.sort(nearest);this.selected.length=0;
    for(const {animal}of this.candidates){
      const slot=this.selected.length;if(slot>=FLOWER_SLUG_VISIBLE_LIMIT)break;
      const scale=getFlowerSlugScale(animal);
      if(!Number.isFinite(scale)||scale<=0)throw new TypeError(`Flower slug ${animal.id} needs a positive finite scale.`);
      this.transform.position.set(animal.x/25,animal.z/25,animal.y/25);
      this.transform.rotation.set(-(animal.pitch??0),Math.PI/2-animal.heading,animal.bank??0,'YXZ');this.transform.scale.setScalar(scale);this.transform.updateMatrix();
      for(const mesh of this.meshList)mesh.setMatrixAt(slot,this.transform.matrix);
      const still=reducedMotion||Boolean(animal.squidHeldBy),phase=still?0:animal.phase??0,move=still?0:THREE.MathUtils.clamp(animal.moveBlend??(animal.speed>0?1:0),0,1);
      this.motion.setXY(slot,phase,move);maxScale=Math.max(maxScale,scale);this.selected.push(animal.id);
    }
    const count=this.selected.length;this.group.visible=count>0;uploadAttributePrefix(this.motion,count);
    for(const mesh of this.meshList){
      mesh.count=count;mesh.visible=count>0;
      if(count){uploadAttributePrefix(mesh.instanceMatrix,count);mesh.computeBoundingSphere();mesh.boundingSphere.radius+=.04*maxScale;}
      else mesh.boundingSphere.makeEmpty();
    }
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;
    this.meshList.forEach(mesh=>mesh.dispose());Object.values(this.geometry).forEach(g=>g.dispose());
    Object.values(this.materials).forEach(m=>m.dispose());this.maps.dispose();this.group.removeFromParent();this.group.clear();
  }
}
