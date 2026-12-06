import {ReferenceMaterialMaps,REFERENCE_ATLAS_GLSL} from './reference-material-maps.js';
import {BLUE_OCEAN_START_X} from './terrain.js';
import {getArcticGarden} from './arctic-gardens.js';
import {CLIFF_CANYON_GRID} from './cliff-canyon-data.js';
import {isSulfuricLand} from './sulfuric-biome.js';
import {ARCTIC_CHANNEL_GRID,ARCTIC_CHANNEL_REEFS} from './arctic-shallow-channel-data.js';
import * as THREE from './vendor/three.module.js';

const asset=name=>new URL(`./assets/textures/${name}-v258.jpg`,import.meta.url).href;
export const ARCTIC_REFERENCE_MATERIALS=Object.freeze({
  ice:{urls:['arctic-glacial-ice','ice-bubbly','ice-clear','ice-frosted'].map(asset),strength:1.15,fallback:[72,134,157]},
  sand:{urls:['arctic-sandy-gravel','sand-fine','sand-gravel','sand-coarse'].map(asset),strength:.95,fallback:[119,116,102]},
});
export class ArcticReferenceMaterials extends ReferenceMaterialMaps{
  constructor(options){super(ARCTIC_REFERENCE_MATERIALS,options);}
  start(){return Promise.all(['ice','sand'].map(kind=>super.start(kind)));}
}

export function arcticSandWeight(x,y){
  if(![x,y].every(Number.isFinite)||x>=BLUE_OCEAN_START_X||isSulfuricLand(x,y))return 0;
  const c=CLIFF_CANYON_GRID;
  const cliffDistance=Math.hypot(Math.max(c.minX-x,0,x-c.maxX),Math.max(c.minY-y,0,y-c.maxY));
  const coast=THREE.MathUtils.smoothstep(BLUE_OCEAN_START_X-x,0,500)*THREE.MathUtils.smoothstep(cliffDistance,0,300);
  if(coast===0)return 0;
  const garden=getArcticGarden(x,y);
  return coast*(1-(garden?.blend??0));
}
export const isArcticReferenceGround=(x,y)=>arcticSandWeight(x,y)>0;

export function addArcticReferenceMask(geometry){
  const p=geometry.attributes.position,mask=new Uint8Array(p.count),reefMask=new Uint8Array(p.count);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)*25,y=p.getZ(i)*25;
    mask[i]=Math.round(255*arcticSandWeight(x,y));
    if(!mask[i])continue;
    if(x<ARCTIC_CHANNEL_GRID.minX||x>ARCTIC_CHANNEL_GRID.maxX||y<ARCTIC_CHANNEL_GRID.minY||y>ARCTIC_CHANNEL_GRID.maxY)continue;
    let coverage=0;
    for(const reef of ARCTIC_CHANNEL_REEFS){
      const u=(x-reef.x)/reef.rx,v=(y-reef.y)/reef.ry,angle=Math.atan2(v,u);
      const radius=Math.hypot(u,v)/(1+.09*Math.sin(angle*5+reef.phase));
      coverage=Math.max(coverage,1-THREE.MathUtils.smoothstep(radius,.67,1.06));
    }
    reefMask[i]=Math.round(coverage*255);
  }
  geometry.setAttribute('arcticReference',new THREE.BufferAttribute(mask,1,true));
  geometry.setAttribute('arcticReef',new THREE.BufferAttribute(reefMask,1,true));
  return geometry;
}

const applied=new WeakSet();
const NOISE=`
float arcticRefHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float arcticRefNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(arcticRefHash(i),arcticRefHash(i+vec2(1.,0.)),f.x),mix(arcticRefHash(i+vec2(0.,1.)),arcticRefHash(i+vec2(1.)),f.x),f.y);}
`;
/** Ice and sandy gravel each have four detailed material variants. The
 * regional floor mask leaves adjacent biomes' existing shader result intact. */
export function applyArcticReferenceMaterial(material,owner,kind='ice',{variant=-1,masked=kind==='sand',reefMaps}={}){
  if(!material?.isMeshStandardMaterial||applied.has(material))return material;
  const maps=owner?.maps?.[kind];if(!maps)throw new TypeError('Arctic detail needs its regional material map owner.');
  const ridge=kind==='ice'&&material.userData.iceRidge===true;
  const previous=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey();
  material.onBeforeCompile=(shader,renderer)=>{
    previous(shader,renderer);shader.uniforms.arcticRefColor=maps.color;shader.uniforms.arcticRefNormal=maps.normal;
    shader.uniforms.arcticRefVariant={value:variant};
    if(reefMaps)shader.uniforms.arcticReefColor=reefMaps.color;
    shader.vertexShader=`varying vec3 vArcticRefWorld;${masked?'attribute float arcticReference;varying float vArcticReference;':''}
      ${reefMaps?'attribute float arcticReef;varying float vArcticReef;':''}\n${shader.vertexShader}`
      .replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
        vec4 arcticRefPoint=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          arcticRefPoint=instanceMatrix*arcticRefPoint;
        #endif
        vArcticRefWorld=(modelMatrix*arcticRefPoint).xyz;${masked?'vArcticReference=arcticReference;':''}
        ${reefMaps?'vArcticReef=arcticReef;':''}`);
    shader.fragmentShader=`uniform sampler2D arcticRefColor,arcticRefNormal;uniform float arcticRefVariant;
      varying vec3 vArcticRefWorld;${masked?'varying float vArcticReference;':''}
      ${reefMaps?'uniform sampler2D arcticReefColor;varying float vArcticReef;':''}\n${NOISE}${REFERENCE_ATLAS_GLSL}\n${shader.fragmentShader}`
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 arcticDx=dFdx(vArcticRefWorld),arcticDy=dFdy(vArcticRefWorld);
        float arcticMask=${masked?'clamp(vArcticReference,0.,1.)':'1.'};
        vec3 arcticCross=cross(arcticDx,arcticDy);
        vec3 arcticWeights=pow(abs(arcticCross*inversesqrt(max(dot(arcticCross,arcticCross),.000000000001))),vec3(4.));
        arcticWeights/=max(dot(arcticWeights,vec3(1.)),.0001);
        float arcticRegion=arcticRefNoise(vArcticRefWorld.xz*.075+vArcticRefWorld.y*.023)*${kind==='sand'?'2.999':'3.'};
        float arcticVariant=arcticRefVariant<0.?floor(arcticRegion):arcticRefVariant;
        ${kind==='sand'?`
        vec3 arcticGradient=vec3(0.);
        if(arcticMask>.001){
          float arcticMix=arcticRefVariant<0.?smoothstep(.10,.90,fract(arcticRegion)):0.;
          vec2 sandUv=vArcticRefWorld.xz*1.1;
          vec2 sandDx=arcticDx.xz*(1.1*504./1024.),sandDy=arcticDy.xz*(1.1*504./1024.);
          vec2 sandA=referenceAtlasUv(sandUv,arcticVariant),sandB=referenceAtlasUv(sandUv,arcticVariant+1.);
          vec3 arcticPhoto=mix(textureGrad(arcticRefColor,sandA,sandDx,sandDy).rgb,textureGrad(arcticRefColor,sandB,sandDx,sandDy).rgb,arcticMix);
          vec3 arcticN=mix(textureGrad(arcticRefNormal,sandA,sandDx,sandDy).xyz,textureGrad(arcticRefNormal,sandB,sandDx,sandDy).xyz,arcticMix)*2.-1.;
          arcticGradient=vec3(arcticN.x,0.,arcticN.y);
          float arcticPatch=arcticRefNoise(vArcticRefWorld.xz*.19)-.5;
          arcticMask=clamp(arcticMask+arcticPatch*arcticMask*(1.-arcticMask)*.92,0.,1.);
          diffuseColor.rgb=mix(diffuseColor.rgb,arcticPhoto*.94,arcticMask);
          roughnessFactor=mix(roughnessFactor,.94,arcticMask);
        }`:`
        float arcticMix=arcticRefVariant<0.?smoothstep(.10,.90,fract(arcticRegion)):0.;
        vec3 arcticUV=vArcticRefWorld*.72;
        vec3 iceDx=arcticDx*(.72*504./1024.),iceDy=arcticDy*(.72*504./1024.);
        float primary=arcticMix>=.999?arcticVariant+1.:arcticVariant;
        vec3 arcticPhoto=textureGrad(arcticRefColor,referenceAtlasUv(arcticUV.yz,primary),iceDx.yz,iceDy.yz).rgb*arcticWeights.x
          +textureGrad(arcticRefColor,referenceAtlasUv(arcticUV.xz,primary),iceDx.xz,iceDy.xz).rgb*arcticWeights.y
          +textureGrad(arcticRefColor,referenceAtlasUv(arcticUV.xy,primary),iceDx.xy,iceDy.xy).rgb*arcticWeights.z;
        if(arcticMix>.001&&arcticMix<.999){
          float secondary=arcticVariant+1.;
          vec3 adjacent=textureGrad(arcticRefColor,referenceAtlasUv(arcticUV.yz,secondary),iceDx.yz,iceDy.yz).rgb*arcticWeights.x
            +textureGrad(arcticRefColor,referenceAtlasUv(arcticUV.xz,secondary),iceDx.xz,iceDy.xz).rgb*arcticWeights.y
            +textureGrad(arcticRefColor,referenceAtlasUv(arcticUV.xy,secondary),iceDx.xy,iceDy.xy).rgb*arcticWeights.z;
          arcticPhoto=mix(arcticPhoto,adjacent,arcticMix);
        }
        // All four colors share their etched base ice relief.
        float iceNormalVariant=max(arcticRefVariant,0.);
        vec3 arcticNX=referenceAtlasSample(arcticRefNormal,arcticUV.yz,iceNormalVariant).xyz*2.-1.;
        vec3 arcticNY=referenceAtlasSample(arcticRefNormal,arcticUV.xz,iceNormalVariant).xyz*2.-1.;
        vec3 arcticNZ=referenceAtlasSample(arcticRefNormal,arcticUV.xy,iceNormalVariant).xyz*2.-1.;
        vec3 arcticGradient=vec3(arcticNY.x*arcticWeights.y+arcticNZ.x*arcticWeights.z,
          arcticNX.x*arcticWeights.x+arcticNZ.y*arcticWeights.z,arcticNX.y*arcticWeights.x+arcticNY.y*arcticWeights.y);`}
        ${kind==='ice'?`
        float arcticFrost=smoothstep(.38,.72,dot(arcticPhoto,vec3(.2126,.7152,.0722)));
        vec3 arcticAlbedo=arcticPhoto*(.90+.10*max(0.,arcticWeights.y));
        ${ridge?`float driftFrost=0.;
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          driftFrost=smoothstep(.60,.88,vColor.r);
        #endif
        arcticAlbedo=mix(arcticAlbedo,vec3(.76,.88,.94)*mix(.84,1.08,arcticFrost),driftFrost*.90);`:''}
        diffuseColor.rgb=mix(diffuseColor.rgb,arcticAlbedo,.88*arcticMask);
        roughnessFactor=mix(roughnessFactor,${ridge?'max(driftFrost*.90,mix(.32,.68,arcticFrost))':'mix(.16,.56,arcticFrost)'},arcticMask);
        float arcticEdge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        totalEmissiveRadiance+=vec3(.006,.025,.032)*arcticEdge*arcticMask;`:''}
        ${reefMaps?`
        vec2 reefUv=vArcticRefWorld.xz*.44;
        vec2 reefDx=arcticDx.xz*(.44*504./1024.),reefDy=arcticDy.xz*(.44*504./1024.);
        if(vArcticReef>.002){
          vec3 reefPhoto=textureGrad(arcticReefColor,referenceAtlasUv(reefUv,1.),reefDx,reefDy).rgb;
          float reefGrain=dot(reefPhoto,vec3(.2126,.7152,.0722));
          vec3 slate=vec3(.16,.21,.23)*mix(.65,1.24,smoothstep(.02,.31,reefGrain));
          diffuseColor.rgb=mix(diffuseColor.rgb,slate,vArcticReef);
          roughnessFactor=mix(roughnessFactor,.85,vArcticReef);
          arcticGradient*=1.-.78*vArcticReef;
        }
        // The eastern volcanic shelves reuse the reef atlas already bound to
        // this terrain material, keeping its sampler count stable.
        vec2 basin=vArcticRefWorld.xz;
        float spireShelf=smoothstep(376.,414.,basin.x)*(1.-smoothstep(617.,640.,basin.x))
          *smoothstep(-271.,-220.,basin.y)*(1.-smoothstep(-88.,-55.,basin.y));
        if(spireShelf>.002){
          float fracture=.5+.5*sin(basin.x*.83+sin(basin.y*1.6)+vArcticRefWorld.y*.5)
            *cos(basin.y*.75+sin(basin.x*.9));
          float lavaBlend=spireShelf*mix(.52,.98,smoothstep(.28,.64,fracture));
          vec3 lava=textureGrad(arcticReefColor,referenceAtlasUv(reefUv,2.),reefDx,reefDy).rgb;
          diffuseColor.rgb=mix(diffuseColor.rgb,lava*vec3(.69,.76,.80),lavaBlend);
        }`:''}
        normal=normalize(${kind==='ice'?'mix(normal,nonPerturbedNormal,arcticMask*.82)':'normal'}+mat3(viewMatrix)*arcticGradient*${kind==='ice'?'.95':'.65'}*arcticMask);`);
  };
  material.customProgramCacheKey=()=>`${key}|arctic-reference-v260:${kind}:${variant}:${masked}:${Boolean(reefMaps)}:${ridge}`;
  material.userData.arcticReference=kind;material.needsUpdate=true;applied.add(material);return material;
}
