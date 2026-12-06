import {createMarineDetailTexture,loadMarinePixels,marineDetailPixels} from './marine-texture-detail.js';
import {loadReferenceAtlas,REFERENCE_ATLAS_GLSL} from './reference-material-maps.js';
import {SULFUR_ARCH_GRID} from './sulfur-arch-canyon-data.js';

const ASSETS=Object.freeze({
  basalt:new URL('./assets/textures/sulfur-basalt-v258.jpg',import.meta.url).href,
  salt:new URL('./assets/textures/sulfur-gypsum-v258.jpg',import.meta.url).href,
});
const BASALT_VARIANTS=[ASSETS.basalt,...['basalt-layered','basalt-vesicular','basalt-cleaved'].map(name=>new URL(`./assets/textures/${name}-v258.jpg`,import.meta.url).href)];
const SIMULATION_UNITS_PER_METRE=25;
const canyonBounds=['minX','minY','maxX','maxY']
  .map(edge=>(SULFUR_ARCH_GRID[edge]/SIMULATION_UNITS_PER_METRE).toFixed(3)).join(',');
const CANYON_FLOOR_GLSL = `
float canyonFloorWeight(vec2 point) {
  const vec4 bounds=vec4(${canyonBounds});
  vec2 inset=min(point-bounds.xy,bounds.zw-point);
  return smoothstep(0.,2.2,min(inset.x,inset.y));
}
vec3 canyonFloorSample(vec2 uv,vec2 dx,vec2 dy) {
  return textureGrad(sulfurStoneColor,referenceAtlasUv(uv,1.),dx,dy).rgb;
}
float canyonFloorGrain(vec2 point,vec2 dx,vec2 dy) {
  // Fade each axis to a half-tile offset at wrapping boundaries. The same
  // low-contrast surface repeats continuously at every point and mip level.
  vec2 uv=point*.34,wrapped=fract(uv);
  vec2 blend=smoothstep(vec2(0.),vec2(.16),min(wrapped,1.-wrapped));
  vec2 gradX=dx*(.34*504./1024.),gradY=dy*(.34*504./1024.);
  vec3 row0=mix(canyonFloorSample(uv+vec2(.5,0.),gradX,gradY),
                canyonFloorSample(uv,gradX,gradY),blend.x);
  vec3 row1=mix(canyonFloorSample(uv+vec2(.5,.5),gradX,gradY),
                canyonFloorSample(uv+vec2(0.,.5),gradX,gradY),blend.x);
  return dot(mix(row1,row0,blend.y),vec3(.2126,.7152,.0722));
}
`;

/** One lazy image/relief pair per material family, owned by the Scene. */
export class SulfurMaterialDetail{
  constructor({onReady=()=>{},loadImage=loadMarinePixels,warn=console.warn}={}){
    this.onReady=onReady;this.loadImage=loadImage;this.warn=warn;this.disposed=false;
    this.maps={};this.jobs=new Map();this.owned=[];
    for(const kind of Object.keys(ASSETS)){
      const color=createMarineDetailTexture(new Uint8Array(kind==='salt'?[194,185,158,255]:[20,15,9,255]),1,1,`sulfur-${kind}-fallback`);
      const normal=createMarineDetailTexture(new Uint8Array([128,128,255,255]),1,1,`sulfur-${kind}-flat-relief`);
      this.owned.push(color,normal);this.maps[kind]={color:{value:color},normal:{value:normal}};
    }
  }
  start(){
    if(this.disposed)return;
    for(const kind of Object.keys(ASSETS))if(!this.jobs.has(kind)){
      const controller=new AbortController();let onAbort;
      const timeout=setTimeout(()=>controller.abort(new Error('Sulfur stone loading timed out.')),15000);
      const aborted=new Promise((_,reject)=>{onAbort=()=>reject(controller.signal.reason);controller.signal.addEventListener('abort',onAbort,{once:true});});
      const loading=Promise.resolve().then(()=>kind==='basalt'?loadReferenceAtlas(BASALT_VARIANTS,1.1,controller.signal,this.loadImage):this.loadImage(ASSETS[kind],1024,controller.signal));
      const promise=Promise.race([loading,aborted]).then(image=>{
        if(this.disposed||controller.signal.aborted)return;
        const pixels=kind==='basalt'?image:marineDetailPixels(image,.65);
        for(const channel of ['color','normal']){
          const texture=createMarineDetailTexture(pixels[channel],pixels.width,pixels.height,`sulfur-${kind}-${channel}`);
          texture.anisotropy=2;this.owned.push(texture);this.maps[kind][channel].value=texture;
        }
        this.onReady(kind);
      }).catch(error=>{if(!this.disposed)this.warn(`[Croba] Sulfur ${kind} detail unavailable; retaining its surface fallback.`,error);})
        .finally(()=>{clearTimeout(timeout);controller.signal.removeEventListener('abort',onAbort);});
      this.jobs.set(kind,{controller,promise});
    }
    return Promise.all([...this.jobs.values()].map(job=>job.promise));
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;
    for(const job of this.jobs.values())job.controller.abort();
    for(const texture of this.owned)texture.dispose();
  }
}

const applied=new WeakSet();
const NOISE=`
float sulfurStoneHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float sulfurStoneNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(sulfurStoneHash(i),sulfurStoneHash(i+vec2(1.,0.)),f.x),mix(sulfurStoneHash(i+vec2(0.,1.)),sulfurStoneHash(i+vec2(1.)),f.x),f.y);}
`;

const BLENDED_STONE_ATLAS=`
vec4 sulfurAtlas(sampler2D source,vec2 uv,vec2 dx,vec2 dy,float band){
  float tile=floor(band),blend=smoothstep(.12,.88,fract(band));
  float primary=blend>=.999?tile+1.:tile;
  vec4 surface=textureGrad(source,referenceAtlasUv(uv,primary),dx,dy);
  if(blend>.001&&blend<.999)surface=mix(surface,textureGrad(source,referenceAtlasUv(uv,tile+1.),dx,dy),blend);
  return surface;
}
`;

/** Regional triplanar stone. Call only on Sulfuric Land's own materials.
 * Shared uniforms can replace decoded maps without rebuilding these materials. */
export function applySulfurStoneDetail(material,owner,kind='basalt'){
  if(!material?.isMeshStandardMaterial||applied.has(material))return material;
  if(!owner?.maps?.basalt||!owner?.maps?.salt||!['basalt','ground','salt','sulfur','root','cliff','canyon-rock'].includes(kind))
    throw new TypeError('Sulfur surface detail needs its shared map owner and a known material family.');
  const maps=owner.maps[kind==='salt'||kind==='sulfur'?'salt':'basalt'];
  const gypsum=kind==='salt'||kind==='sulfur';
  const sample=(sampler,axes)=>{
    const uv=`vSulfurStoneWorld.${axes}`;
    if(gypsum)return `texture2D(${sampler},${uv}*.42)`;
    return `sulfurAtlas(${sampler},${uv}*.65,sulfurDx.${axes}*(.65*504./1024.),sulfurDy.${axes}*(.65*504./1024.),sulfurBand)`;
  };
  const previous=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey();
  material.onBeforeCompile=(shader,renderer)=>{
    previous(shader,renderer);shader.uniforms.sulfurStoneColor=maps.color;shader.uniforms.sulfurStoneNormal=maps.normal;
    shader.vertexShader=`varying vec3 vSulfurStoneWorld;\n${shader.vertexShader}`.replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
      vec4 sulfurStonePoint=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        sulfurStonePoint=instanceMatrix*sulfurStonePoint;
      #endif
      vSulfurStoneWorld=(modelMatrix*sulfurStonePoint).xyz;`);
    shader.fragmentShader=`uniform sampler2D sulfurStoneColor,sulfurStoneNormal;varying vec3 vSulfurStoneWorld;\n${NOISE}${REFERENCE_ATLAS_GLSL}${gypsum?'':BLENDED_STONE_ATLAS}${kind==='ground'?CANYON_FLOOR_GLSL:''}\n${shader.fragmentShader}`
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        vec3 sulfurDx=dFdx(vSulfurStoneWorld),sulfurDy=dFdy(vSulfurStoneWorld);
        float sulfurShade=clamp(max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))*1.6,.24,1.15);
        ${kind==='ground'?`
        float canyonFloor=canyonFloorWeight(vSulfurStoneWorld.xz);
        if(canyonFloor<.999){`:''}
        vec3 sulfurWeights=pow(abs(normalize(cross(sulfurDx,sulfurDy))),vec3(4.));sulfurWeights/=max(dot(sulfurWeights,vec3(1.)),.0001);
        float sulfurBand=sulfurStoneNoise(vSulfurStoneWorld.xz*.14+vSulfurStoneWorld.y*.03)*3.;
        vec3 sulfurPhoto=${sample('sulfurStoneColor','yz')}.rgb*sulfurWeights.x
          +${sample('sulfurStoneColor','xz')}.rgb*sulfurWeights.y
          +${sample('sulfurStoneColor','xy')}.rgb*sulfurWeights.z;
        vec3 sulfurNX=${sample('sulfurStoneNormal','yz')}.xyz*2.-1.;
        vec3 sulfurNY=${sample('sulfurStoneNormal','xz')}.xyz*2.-1.;
        vec3 sulfurNZ=${sample('sulfurStoneNormal','xy')}.xyz*2.-1.;
        vec3 sulfurGradient=vec3(sulfurNY.x*sulfurWeights.y+sulfurNZ.x*sulfurWeights.z,sulfurNX.x*sulfurWeights.x+sulfurNZ.y*sulfurWeights.z,sulfurNX.y*sulfurWeights.x+sulfurNY.y*sulfurWeights.y);
        ${kind==='root'?'diffuseColor.rgb*=clamp(.65+sulfurPhoto*2.,vec3(.65),vec3(1.12));':kind==='sulfur'?'diffuseColor.rgb=vec3(.72,.44,.018)*(.70+dot(sulfurPhoto,vec3(.2126,.7152,.0722))*.5)*sulfurShade;':'diffuseColor.rgb=sulfurPhoto*sulfurShade;'}
        ${kind==='canyon-rock'?`
        vec3 rock=vSulfurStoneWorld;
        float grain=dot(sulfurPhoto,vec3(.2126,.7152,.0722));
        float erosion=sulfurStoneNoise(rock.xz*.19+rock.y*.12);
        float beds=sulfurStoneNoise(vec2(rock.y*.94+erosion*.9,rock.x*.13+rock.z*.16));
        vec3 orangeRock=mix(vec3(.48,.142,.037),vec3(.71,.282,.088),beds*.73+erosion*.27);
        diffuseColor.rgb=orangeRock*mix(.65,1.14,smoothstep(.018,.35,grain))*sulfurShade;
        `:''}
        ${kind==='basalt'||kind==='ground'||kind==='cliff'?`
        vec3 sulfurP=vSulfurStoneWorld;
        float sulfurGray=dot(sulfurPhoto,vec3(.2126,.7152,.0722));
        float sulfurBrown=smoothstep(.71,.85,sulfurStoneNoise(sulfurP.xz*.11+sulfurP.y*.037));
        diffuseColor.rgb=mix(vec3(.86,.89,.92)*sulfurGray,sulfurPhoto,sulfurBrown*.6)*sulfurShade;
        float sulfurMacro=sulfurStoneNoise(sulfurP.xz*.23+vec2(sulfurP.y*.08,sulfurP.y*.19));
        float sulfurBroken=sulfurStoneNoise(sulfurP.xz*1.1+vec2(sulfurP.y*.73,-sulfurP.y*.21));
        float sulfurFine=sulfurStoneNoise(sulfurP.xy*4.7+sulfurP.z*.41);
        float sulfurDeposit=smoothstep(${kind==='ground'?'.60,.78':'.42,.69'},sulfurMacro*.72+sulfurBroken*.28);
        sulfurDeposit*=.72+.28*sulfurFine;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.48,.025)*(.74+.26*sulfurBroken)*sulfurShade,sulfurDeposit*${kind==='ground'?'.48':'.92'});`:''}
        ${kind==='cliff'?`
        float scarp=sulfurStoneNoise(sulfurP.xz*.19+sulfurP.y*.037);
        float strata=fract(sulfurP.y*.56+scarp*.84+sulfurBroken*.14);
        float joint=(1.-smoothstep(.015,.14,strata))*smoothstep(.25,.68,sulfurMacro);
        vec3 clayRock=mix(vec3(.29,.103,.036),vec3(.53,.225,.084),scarp);
        float surfaceGrain=mix(.56,1.27,smoothstep(.018,.36,sulfurGray));
        diffuseColor.rgb=clayRock*surfaceGrain*sulfurShade*(1.-joint*.32);
        `:''}
        ${kind==='ground'?`
        // Dry aprons, carbonate sheets and exposed layers share the stone atlas.
        // Stone relief is stronger at the erosion scarps than on the basin floor.
        float erosion=sulfurStoneNoise(sulfurP.xz*.19+vec2(sulfurMacro*1.6,sulfurBroken*.7));
        float mineral=smoothstep(.43,.64,sulfurMacro*.70+erosion*.30);
        float saltFilm=smoothstep(.69,.85,erosion*.75+sulfurBroken*.25)*(1.-sulfurWeights.x-sulfurWeights.z);
        float cliffFace=1.-smoothstep(.17,.79,sulfurWeights.y);
        float lamina=sulfurStoneNoise(vec2(sulfurP.y*1.26+erosion*.9,sulfurP.x*.15+sulfurP.z*.13));
        vec3 clay=mix(vec3(.32,.107,.038),vec3(.52,.24,.080),sulfurMacro);
        vec3 minerals=mix(clay,vec3(.64,.42,.074),mineral*.92);
        minerals=mix(minerals,vec3(.65,.55,.35),saltFilm*.74);
        vec3 cliff=mix(vec3(.25,.094,.038),vec3(.54,.235,.085),.32+.54*lamina);
        float stoneLevel=mix(.57,1.21,smoothstep(.02,.36,sulfurGray));
        float fissure=abs(sulfurStoneNoise(sulfurP.xz*1.08+erosion*.6)-.48);
        float antialias=max(.006,fwidth(fissure));
        float dryCrack=(1.-smoothstep(.010,.019+antialias,fissure))*(1.-smoothstep(.018,.075,max(length(sulfurDx),length(sulfurDy))));
        vec3 apron=mix(minerals,cliff,cliffFace*.98)*stoneLevel*(1.-dryCrack*.23)*sulfurShade;
        // Preserve the pale country immediately around the existing salt shaft.
        float saltShaft=smoothstep(9.,19.,distance(sulfurP.xz,vec2(206.,-550.)));
        diffuseColor.rgb=mix(diffuseColor.rgb,apron,saltShaft);
        `:''}
        normal=normalize(normal+mat3(viewMatrix)*sulfurGradient*${kind==='root'?'.18':kind==='salt'?'.40':kind==='ground'?'.75*(1.-canyonFloor)':'.75'});
        roughnessFactor=${kind==='salt'?'.64':kind==='sulfur'?'.83':'.94'};
        ${kind==='ground'?`
        }
        if(canyonFloor>.001){
          float grain=canyonFloorGrain(vSulfurStoneWorld.xz,sulfurDx.xz,sulfurDy.xz);
          float oxide=sulfurStoneNoise(vSulfurStoneWorld.xz*.08);
          vec3 orange=mix(vec3(.56,.187,.041),vec3(.70,.286,.075),oxide);
          vec3 floorColor=orange*mix(.84,1.11,smoothstep(.015,.35,grain))*sulfurShade;
          diffuseColor.rgb=mix(diffuseColor.rgb,floorColor,canyonFloor);
          roughnessFactor=mix(roughnessFactor,.91,canyonFloor);
        }`:''}`);
  };
  material.customProgramCacheKey=()=>`${key}|sulfur-concept-stone-v260-${kind}`;
  material.userData.sulfurStone=kind;material.needsUpdate=true;applied.add(material);return material;
}

export function decorateSulfurMaterial(material,owner){
  const name=material?.name??'';
  if(name.endsWith('-plant'))return material;
  const kind=name.endsWith('-salt')?'salt':name.endsWith('-sulfur')?'sulfur':name.endsWith('-root')?'root':
    name.endsWith('-ground')?'ground':name.endsWith('-cliff')?'cliff':name.endsWith('-canyon-rock')?'canyon-rock':'basalt';
  return applySulfurStoneDetail(material,owner,kind);
}
