import {createMarineDetailTexture,loadMarinePixels,marineDetailPixels} from './marine-texture-detail.js';
import {loadReferenceAtlas,REFERENCE_ATLAS_GLSL} from './reference-material-maps.js';
const ASSETS=Object.freeze(['spires-basalt-v258.jpg','basalt-layered-v258.jpg','basalt-vesicular-v258.jpg','basalt-cleaved-v258.jpg'].map(file=>new URL('./assets/textures/'+file,import.meta.url).href));
const clamp=(value,low=0,high=1)=>Math.max(low,Math.min(high,value));
const smooth=(a,b,value)=>{const t=clamp((value-a)/(b-a));return t*t*(3-2*t);};

/** Neutral linear basalt albedo with roughness packed in alpha. The two-map
 * format provides color/normal/roughness without a third sampled texture. */
function neutralStonePixels(pixels){
  for(let i=0;i<pixels.color.length;i+=4){
    const grey=pixels.color[i]*.2126+pixels.color[i+1]*.7152+pixels.color[i+2]*.0722;
    pixels.color[i]=Math.round(grey*.96);pixels.color[i+1]=Math.round(grey*.99);pixels.color[i+2]=Math.min(255,Math.round(grey*1.025));
    const linear=grey/255,luma=linear<=.0031308?linear*12.92:1.055*linear**(1/2.4)-.055;
    pixels.color[i+3]=Math.round((.80+.13*(1-luma))*255);
  }
  return pixels;
}
export function spiresStonePixels(image){return neutralStonePixels(marineDetailPixels(image,1.35));}

/** One lazy shared map owner per Scene. Stable uniforms swap complete GPU
 * objects; slow/failed/late decoders cannot resize or mutate live fallbacks. */
export class SpiresStoneDetail{
  constructor({onReady=()=>{},loadImage=loadMarinePixels,warn=console.warn,urls=ASSETS}={}){
    if(typeof loadImage!=='function')throw new TypeError('Spire stone detail requires an image decoder.');
    this.onReady=onReady;this.loadImage=loadImage;this.warn=warn;if(!Array.isArray(urls)||urls.length!==4)throw new TypeError('Spire stone variants need four URLs.');this.urls=urls;this.state='idle';this.disposed=false;
    const color=createMarineDetailTexture(new Uint8Array([15,17,19,225]),1,1,'spires-basalt-fallback');
    const normal=createMarineDetailTexture(new Uint8Array([128,128,255,255]),1,1,'spires-basalt-flat-relief');
    this.maps={color:{value:color},normal:{value:normal}};this.ownedTextures=[color,normal];
  }
  start(){
    if(this.disposed||this.state!=='idle')return this.promise;
    this.state='pending';this.controller=new AbortController();let onAbort;
    const timeout=setTimeout(()=>this.controller.abort(new Error('Spire stone loading timed out.')),15000);
    const aborted=new Promise((_,reject)=>{onAbort=()=>reject(this.controller.signal.reason);this.controller.signal.addEventListener('abort',onAbort,{once:true});});
    const loading=loadReferenceAtlas(this.urls,1.35,this.controller.signal,this.loadImage);
    this.promise=Promise.race([loading,aborted]).then(image=>{
      if(this.disposed||this.controller.signal.aborted)return;
      const pixels=neutralStonePixels(image);
      for(const kind of['color','normal']){
        const texture=createMarineDetailTexture(pixels[kind],pixels.width,pixels.height,`spires-fractured-basalt-${kind}`);
        texture.anisotropy=2;this.ownedTextures.push(texture);this.maps[kind].value=texture;
      }
      this.state='ready';this.onReady();
    }).catch(error=>{
      if(!this.disposed){this.state='failed';this.warn('[Croba] Spire stone detail unavailable; retaining gray basalt.',error);}
    }).finally(()=>{clearTimeout(timeout);this.controller.signal.removeEventListener('abort',onAbort);});
    return this.promise;
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;this.state='disposed';this.controller?.abort();
    for(const texture of this.ownedTextures)texture.dispose();
  }
}
const hash=(x,y)=>{const value=Math.sin(x*127.1+y*311.7)*43758.5453;return value-Math.floor(value);};
const noise=(x,y)=>{
  const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);
  return(hash(ix,iy)*(1-u)+hash(ix+1,iy)*u)*(1-v)+(hash(ix,iy+1)*(1-u)+hash(ix+1,iy+1)*u)*v;
};
/** Reference metre-scale seam field used to verify stable world-space detail.
 * It only changes surface shading; the authored210-spire geometry stays exact. */
export function sampleSpiresStoneSeam(x,y,z){
  if(![x,y,z].every(Number.isFinite))throw new TypeError('Spire stone samples need finite metre coordinates.');
  const first=noise(x*.62+z*.18,y*.65+z*.25),second=noise(z*.8-x*.21+19.2,y*.43+x*.15+8.7);
  const seam=1-smooth(.006,.014,Math.min(Math.abs(first-.52),Math.abs(second-.48)));
  return{seam,height:-.0045*seam,shade:1-.20*seam};
}
const applied=new WeakSet();
const GLSL=`
float spireStoneHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float spireStoneNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(spireStoneHash(i),spireStoneHash(i+vec2(1.,0.)),f.x),mix(spireStoneHash(i+vec2(0.,1.)),spireStoneHash(i+vec2(1.)),f.x),f.y);}
`;

/** Regional opaque triplanar PBR. Chain this before applyWaterMedium and replace
 * the old applyBasaltDetail decorator on spires, rather than stacking both. */
export function applySpiresStoneDetail(material,owner,{warm=false}={}){
  if(!material?.isMeshStandardMaterial||applied.has(material))return material;
  if(!owner?.maps?.color?.value?.isTexture||!owner?.maps?.normal?.value?.isTexture)
    throw new TypeError('Spire stone needs its shared color/roughness and normal map owner.');
  const previous=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey();
  const groundDetail=Boolean(material.userData.referenceGroundDetail);
  const variantDeclaration=groundDetail?'':'attribute float spireMaterialVariant;';
  const variantAssignment=groundDetail?`vSpireStoneVariant=0.;
      #ifdef USE_INSTANCING
        vec2 spireSite=floor(instanceMatrix[3].xz*7.);
        vSpireStoneVariant=floor(fract(sin(dot(spireSite,vec2(127.1,311.7)))*43758.5453)*4.);
      #endif`:'vSpireStoneVariant=spireMaterialVariant;';
  material.onBeforeCompile=(shader,renderer)=>{
    previous(shader,renderer);shader.uniforms.spireStoneColor=owner.maps.color;shader.uniforms.spireStoneNormal=owner.maps.normal;
    shader.vertexShader=`${variantDeclaration}varying float vSpireStoneVariant;varying vec3 vSpireStoneWorld;\n${shader.vertexShader}`.replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
      vec4 spireStonePoint=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        spireStonePoint=instanceMatrix*spireStonePoint;
      #endif
      vSpireStoneWorld=(modelMatrix*spireStonePoint).xyz;${variantAssignment}`);
    shader.fragmentShader=`uniform sampler2D spireStoneColor,spireStoneNormal;varying float vSpireStoneVariant;varying vec3 vSpireStoneWorld;\n${REFERENCE_ATLAS_GLSL}\n${GLSL}\n${shader.fragmentShader}`
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 spireDx=dFdx(vSpireStoneWorld),spireDy=dFdy(vSpireStoneWorld),spireCross=cross(spireDx,spireDy);
        vec3 spireGeoN=spireCross*inversesqrt(max(dot(spireCross,spireCross),.000000000001));
        vec3 spireWeights=pow(abs(spireGeoN),vec3(4.));spireWeights/=max(dot(spireWeights,vec3(1.)),.0001);
        vec3 spireUv=vSpireStoneWorld*.82;
        vec4 spirePhoto=referenceAtlasSample(spireStoneColor,spireUv.yz,vSpireStoneVariant)*spireWeights.x
          +referenceAtlasSample(spireStoneColor,spireUv.xz,vSpireStoneVariant)*spireWeights.y
          +referenceAtlasSample(spireStoneColor,spireUv.xy,vSpireStoneVariant)*spireWeights.z;
        float spireGrading=smoothstep(.35,.76,spireStoneNoise(vSpireStoneWorld.xz*.13+vSpireStoneWorld.y*.09));
        if(spireGrading>.001){
          float nearbyTile=mod(vSpireStoneVariant+1.,4.);
          vec3 gx=spireDx*(.82*504./1024.),gy=spireDy*(.82*504./1024.);
          vec4 adjacent=textureGrad(spireStoneColor,referenceAtlasUv(spireUv.yz,nearbyTile),gx.yz,gy.yz)*spireWeights.x
            +textureGrad(spireStoneColor,referenceAtlasUv(spireUv.xz,nearbyTile),gx.xz,gy.xz)*spireWeights.y
            +textureGrad(spireStoneColor,referenceAtlasUv(spireUv.xy,nearbyTile),gx.xy,gy.xy)*spireWeights.z;
          spirePhoto=mix(spirePhoto,adjacent,spireGrading*.51);
        }
        float spireFirst=spireStoneNoise(vec2(vSpireStoneWorld.x*.62+vSpireStoneWorld.z*.18,vSpireStoneWorld.y*.65+vSpireStoneWorld.z*.25));
        float spireSecond=spireStoneNoise(vec2(vSpireStoneWorld.z*.8-vSpireStoneWorld.x*.21+19.2,vSpireStoneWorld.y*.43+vSpireStoneWorld.x*.15+8.7));
        float spireGap=min(abs(spireFirst-.52),abs(spireSecond-.48));
        float spirePixel=max(length(spireDx),length(spireDy)),spireAA=max(fwidth(spireGap),.0005);
        float spireSeam=(1.-smoothstep(.006-spireAA,.014+spireAA,spireGap))*(1.-smoothstep(.025,.12,spirePixel));
        float spireRelief=-.0045*spireSeam;
        float spireShade=clamp(max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))*4.2,.60,1.04);
        diffuseColor.rgb=spirePhoto.rgb*spireShade*(1.-.20*spireSeam);
        ${warm?`
        float ochre=spireStoneNoise(vSpireStoneWorld.xz*.55+vSpireStoneWorld.y*.15);
        float stoneLuma=dot(spirePhoto.rgb,vec3(.2126,.7152,.0722));
        vec3 weathered=mix(vec3(.18,.087,.04),vec3(.44,.195,.054),smoothstep(.24,.75,ochre));
        vec3 moss=mix(weathered,vec3(.062,.123,.082),smoothstep(.72,.86,ochre)*.58);
        diffuseColor.rgb=moss*spireShade*mix(.52,1.40,smoothstep(.04,.44,stoneLuma))*(1.-.20*spireSeam);`:''}`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(spirePhoto.a+spireSeam*.035,.78,.96);')
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 spireNX=referenceAtlasSample(spireStoneNormal,vSpireStoneWorld.yz*.82,vSpireStoneVariant).xyz*2.-1.;
        vec3 spireNY=referenceAtlasSample(spireStoneNormal,vSpireStoneWorld.xz*.82,vSpireStoneVariant).xyz*2.-1.;
        vec3 spireNZ=referenceAtlasSample(spireStoneNormal,vSpireStoneWorld.xy*.82,vSpireStoneVariant).xyz*2.-1.;
        vec3 spireFine=vec3(spireNY.x*spireWeights.y+spireNZ.x*spireWeights.z,spireNX.x*spireWeights.x+spireNZ.y*spireWeights.z,spireNX.y*spireWeights.x+spireNY.y*spireWeights.y);
        vec3 spireRx=cross(spireDy,spireGeoN),spireRy=cross(spireGeoN,spireDx);
        float spireDet=max(abs(dot(spireDx,spireRx)),.00000001);
        vec3 spireMacro=clamp((dFdx(spireRelief)*spireRx+dFdy(spireRelief)*spireRy)/spireDet,vec3(-.25),vec3(.25));
        normal=normalize(normal+mat3(viewMatrix)*(spireFine*.85-spireMacro));`);
  };
  material.map=null;material.normalMap=null;material.roughnessMap=null;material.metalnessMap=null;
  material.metalness=0;material.roughness=.88;
  if(!groundDetail)material.defaultAttributeValues={...(material.defaultAttributeValues??{}),spireMaterialVariant:[0]};
  material.customProgramCacheKey=()=>`${key}|spires-four-fractured-stone-v258|${groundDetail?'instance-site':'spire-attribute'}${warm?'|ochre':''}`;
  material.userData.spiresStone={tileMetres:1/.82,textureSamples:6,variants:4,geometryDisplacement:false};
  material.needsUpdate=true;applied.add(material);return material;
}
