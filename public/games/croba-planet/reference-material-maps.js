import {createMarineDetailTexture,loadMarinePixels,marineDetailPixels} from './marine-texture-detail.js';

const TILE=512,BORDER=4,INNER=TILE-BORDER*2;

/** Four independently authored materials share one padded atlas. Each tile's
 * normal is derived before packing, so neighboring materials cannot make seams. */
export function packReferenceMaterials(images,strength=.8){
  if(!Array.isArray(images)||images.length!==4)throw new TypeError('A reference material atlas requires four images.');
  const width=TILE*2,color=new Uint8Array(width*width*4),normal=new Uint8Array(color.length);
  images.forEach((image,tile)=>{
    const pixels=marineDetailPixels(image,strength),ox=tile%2*TILE,oy=Math.floor(tile/2)*TILE;
    for(let y=0;y<TILE;y++)for(let x=0;x<TILE;x++){
      const sx=Math.floor(((x-BORDER+INNER)%INNER)/INNER*pixels.width),sy=Math.floor(((y-BORDER+INNER)%INNER)/INNER*pixels.height);
      const source=(sy*pixels.width+sx)*4,target=((oy+y)*width+ox+x)*4;
      color.set(pixels.color.subarray(source,source+4),target);normal.set(pixels.normal.subarray(source,source+4),target);
    }
  });
  return{width,height:width,color,normal};
}

export async function loadReferenceAtlas(urls,strength,signal,loadImage=loadMarinePixels){
  if(!Array.isArray(urls)||urls.length!==4)throw new TypeError('Material variants require four source URLs.');
  const images=await Promise.all(urls.map(url=>loadImage(url,TILE,signal)));
  signal?.throwIfAborted();return packReferenceMaterials(images,strength);
}

/** Lazy regional atlases, loaded once and shared by stable shader uniforms. */
export class ReferenceMaterialMaps{
  constructor(families,{onReady=()=>{},loadImage=loadMarinePixels,warn=console.warn}={}){
    this.families=families;this.onReady=onReady;this.loadImage=loadImage;this.warn=warn;
    this.disposed=false;this.maps={};this.jobs=new Map();this.ownedTextures=[];
    for(const [kind,family] of Object.entries(families)){
      const color=createMarineDetailTexture(new Uint8Array([...(family.fallback??[90,95,100]),255]),1,1,`${kind}-reference-fallback`);
      const normal=createMarineDetailTexture(new Uint8Array([128,128,255,255]),1,1,`${kind}-reference-flat-normal`);
      this.ownedTextures.push(color,normal);this.maps[kind]={color:{value:color},normal:{value:normal}};
    }
  }
  start(kind){
    if(this.disposed)return;
    const family=this.families[kind];if(!family)throw new RangeError(`Unknown reference material: ${kind}`);
    if(this.jobs.has(kind))return this.jobs.get(kind).promise;
    const controller=new AbortController();let onAbort;
    const timeout=setTimeout(()=>controller.abort(new Error('Reference material loading timed out.')),15000);
    const aborted=new Promise((_,reject)=>{onAbort=()=>reject(controller.signal.reason);controller.signal.addEventListener('abort',onAbort,{once:true});});
    const promise=Promise.race([loadReferenceAtlas(family.urls,family.strength??.8,controller.signal,this.loadImage),aborted]).then(pixels=>{
      if(this.disposed||controller.signal.aborted)return;
      for(const channel of ['color','normal']){
        const texture=createMarineDetailTexture(pixels[channel],pixels.width,pixels.height,`${kind}-four-reference-${channel}`);
        texture.anisotropy=2;this.ownedTextures.push(texture);this.maps[kind][channel].value=texture;
      }
      this.onReady(kind);
    }).catch(error=>{if(!this.disposed)this.warn(`[Croba] ${kind} reference material unavailable; retaining its fallback.`,error);})
      .finally(()=>{clearTimeout(timeout);controller.signal.removeEventListener('abort',onAbort);});
    this.jobs.set(kind,{controller,promise});return promise;
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;
    for(const job of this.jobs.values())job.controller.abort();
    for(const texture of this.ownedTextures)texture.dispose();
  }
}

export const REFERENCE_ATLAS_GLSL=`
vec2 referenceAtlasUv(vec2 uv,float variant){
  float tile=mod(floor(variant),4.);
  return vec2(mod(tile,2.),floor(tile*.5))*.5+(vec2(4.)+fract(uv)*504.)/1024.;
}
vec4 referenceAtlasSample(sampler2D source,vec2 uv,float variant){
  // Differentiate the continuous metre coordinates, never the repeated atlas
  // coordinates. Otherwise every wrap selects a coarse, bleeding mip level.
  return textureGrad(source,referenceAtlasUv(uv,variant),dFdx(uv)*(504./1024.),dFdy(uv)*(504./1024.));
}`;
