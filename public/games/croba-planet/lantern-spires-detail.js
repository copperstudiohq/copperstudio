/** Regional appearance only. Instance matrices, pulse clocks, arm endpoints
 * and stinger collision remain owned by the shared lantern implementation. */
const VERTEX={
  bell:`
    float lanternAngle=atan(position.z,position.x+.000001);
    float lanternLip=1.-smoothstep(.02,.18,abs(position.y+.20));
    transformed.y+=sin(lanternAngle*8.+.35)*.012*lanternLip;
  `,
  rim:`
    vec2 lanternRadial=normalize(position.xz);
    float lanternAngle=atan(position.z,position.x+.000001);
    vec3 lanternOldRim=vec3(lanternRadial.x,sin(lanternAngle*8.)*.045,lanternRadial.y);
    float lanternEdgeY=-.2486898872;
    float lanternEdgeRadius=.9685831611*(1.+.035*cos(lanternAngle*8.)*pow(1.-lanternEdgeY,2.));
    float lanternLip=1.-smoothstep(.02,.18,abs(lanternEdgeY+.20));
    float lanternEdgeRipple=sin(lanternAngle*8.+.35)*.012*lanternLip;
    vec3 lanternRimCenter=vec3(lanternRadial.x*lanternEdgeRadius,
      lanternRimShape.x+lanternRimShape.y*(lanternEdgeY+lanternEdgeRipple),lanternRadial.y*lanternEdgeRadius);
    transformed=lanternRimCenter+(transformed-lanternOldRim)*.25;
  `,
  core:`
    // Four separately placed flattened organs share this existing sphere.
  `,
  arm:`
    float lanternAlong=clamp(position.y+.5,0.,1.);
    float lanternOldRadius=mix(1.,.65,lanternAlong);
    float lanternNewRadius=mix(1.,lanternArmEndRatio,lanternAlong);
    transformed.xz*=lanternNewRadius/lanternOldRadius;
  `,
};

const FRAGMENT={
  bell:`
    // Derivatives are evaluated for the complete quad, before the regional
    // branch. The periodic field stays continuous across the angular seam.
    float lanternAngle=atan(vLanternLocal.z,vLanternLocal.x+.000001);
    float lanternWave=sin(lanternAngle*6.+sin(vLanternLocal.y*5.)*.18);
    float lanternFineWave=sin(lanternAngle*12.-vLanternLocal.y*3.);
    float lanternVein=(1.-smoothstep(.008,.018+fwidth(lanternWave)*.65,abs(lanternWave)))
      *smoothstep(.12,.48,length(vLanternLocal.xz));
    float lanternFineVein=(1.-smoothstep(.006,.014+fwidth(lanternFineWave)*.65,abs(lanternFineWave)))
      *smoothstep(.45,.95,length(vLanternLocal.xz))*.30;
    float lanternEdge=1.-smoothstep(.025,.11,abs(vLanternLocal.y+.20));
    float lanternFresnel=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),2.);
    if(vLanternSpiresDetail>.5){
      float lanternChannels=clamp(lanternVein+lanternFineVein,0.,1.);
      diffuseColor.rgb=mix(vec3(.36,.26,.45),vec3(.67,.47,.68),lanternChannels*.45+lanternEdge*.04);
      diffuseColor.a*=.20+lanternFresnel*.28+lanternChannels*.12+lanternEdge*.025;
      roughnessFactor=mix(roughnessFactor,.38,.8);
    }
  `,
  rim:`
    // The thin bell edge supplies the regional silhouette; an opaque torus
    // would read as a neon wire even at low emission. Ordinary rims remain.
    if(vLanternSpiresDetail>.5)discard;
  `,
  core:`
    if(vLanternSpiresDetail>.5)diffuseColor.rgb=vec3(.63,.24,.40);
  `,
  arm:`
    if(vLanternSpiresDetail>.5){
      float lanternFiber=.91+.09*sin(vLanternLocal.y*17.+atan(vLanternLocal.z,vLanternLocal.x+.000001)*5.);
      diffuseColor.rgb=vec3(.51,.32,.49)*lanternFiber;
    }
  `,
};

const EMISSIVE={
  bell:'vec3(.11,.055,.13)*(.20+lanternVein*.18+lanternFineVein*.10)',
  rim:'vec3(0.)',core:'vec3(.12,.025,.065)',arm:'vec3(.035,.012,.040)',
};

/** Compose with the existing medium/material hooks, retaining their resources
 * and blend modes. A zero regional flag follows the original shader path. */
export function applyLanternSpiresDetail(material,kind){
  if(!Object.hasOwn(VERTEX,kind))throw new RangeError('Lantern detail needs bell, rim, core or arm geometry.');
  if(!material?.isMeshStandardMaterial)throw new TypeError('Lantern detail requires the existing physical or standard material.');
  if(material.userData.lanternSpiresDetail)return material;
  const previous=material.onBeforeCompile.bind(material),cache=material.customProgramCacheKey.bind(material);
  material.onBeforeCompile=shader=>{
    previous(shader);
    shader.vertexShader=`attribute float lanternSpiresDetail;${kind==='arm'?'attribute float lanternArmEndRatio;':kind==='rim'?'attribute vec2 lanternRimShape;':''}
      varying float vLanternSpiresDetail;varying vec3 vLanternLocal;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vLanternSpiresDetail=lanternSpiresDetail;
        if(lanternSpiresDetail>.5){${VERTEX[kind]}}
        vLanternLocal=transformed;`);
    if(kind==='arm')shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
      if(lanternSpiresDetail>.5){
        vec2 lanternRadialNormal=normalize(objectNormal.xz);
        objectNormal=normalize(vec3(lanternRadialNormal.x,1.-lanternArmEndRatio,lanternRadialNormal.y));
      }`);
    shader.fragmentShader=`varying float vLanternSpiresDetail;varying vec3 vLanternLocal;\n${shader.fragmentShader}`
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>\n${FRAGMENT[kind]}`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        if(vLanternSpiresDetail>.5)totalEmissiveRadiance=${EMISSIVE[kind]};`);
  };
  material.customProgramCacheKey=()=>`${cache()}|lantern-spires-optics-v258b-${kind}`;
  material.userData.lanternSpiresDetail=kind;material.needsUpdate=true;return material;
}
