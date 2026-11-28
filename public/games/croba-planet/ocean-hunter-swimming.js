import {OCEAN_HUNTER_JAW_PIVOT} from './ocean-hunter-anatomy.js';
import {createOceanHunterFlex} from './ocean-hunter-flex.js';

/** One spring backbone for every mesh. The curvature Jacobian bends normals
 * as well as positions. The jaw enters/leaves body coordinates around its
 * CPU hinge, so it stays attached without applying the hinge twice. */
export function applyOceanHunterSwimming(material,phase,motion,fin=false,flex=null,jawAngle=null,jetPower=null){
 flex??=createOceanHunterFlex();
 const previous=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey.bind(material),jaw=Boolean(jawAngle),jet=Boolean(jetPower);
 material.onBeforeCompile=shader=>{
  previous(shader);Object.assign(shader.uniforms,{hunterPhase:phase,hunterMotion:motion,hunterSpine:flex.centers});
  if(jaw)shader.uniforms.hunterJawAngle=jawAngle;
  if(jet)shader.uniforms.hunterJetPower=jetPower;
  shader.vertexShader=`uniform float hunterPhase,hunterMotion;uniform vec3 hunterSpine[8];
   ${fin?'attribute vec3 hunterFinRoot;attribute float hunterFinSide;':''}
   ${jaw?'uniform float hunterJawAngle;':''}
   ${jet?'attribute vec3 hunterJetRoot;attribute float hunterJetU;uniform float hunterJetPower;varying float hunterJetAlong;':''}
   mat3 hunterJawRotation(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
   mat3 hunterFinRotation(){
    ${fin?'float a=hunterFinSide*.14*sin(hunterPhase*.75+hunterFinRoot.z*.19)*hunterMotion;':'float a=0.;'}
    float c=cos(a),s=sin(a);return mat3(c,s,0.,-s,c,0.,0.,0.,1.);
   }
   void hunterBend(vec3 p,vec3 n,out vec3 positionOut,out vec3 normalOut){
    float coordinate=clamp((p.z+20.)/40.,0.,1.)*7.;int i=min(6,int(floor(coordinate)));float u=coordinate-float(i);
    vec3 b=hunterSpine[i],d=hunterSpine[i+1];
    vec3 a=i>0?hunterSpine[i-1]:2.*b-d,e=i<6?hunterSpine[i+2]:2.*d-b;
    vec3 q=-a+d,r=2.*a-5.*b+4.*d-e,s=-a+3.*b-3.*d+e;
    vec3 center=.5*(2.*b+u*(q+u*(r+u*s)));
    vec3 derivative=.5*(q+u*(2.*r+3.*u*s))*(7./40.);
    vec3 second=.5*(2.*r+6.*u*s)*(49./1600.);
    float speed=max(length(derivative),.0001);vec3 tangent=derivative/speed;
    vec3 tangentPrime=(second-tangent*dot(tangent,second))/speed;
    vec3 rawSide=vec3(tangent.z,0.,-tangent.x),rawPrime=vec3(tangentPrime.z,0.,-tangentPrime.x);
    float sideLength=max(length(rawSide),.0001);vec3 side=rawSide/sideLength;
    vec3 sidePrime=(rawPrime-side*dot(side,rawPrime))/sideLength;
    vec3 up=cross(tangent,side),upPrime=cross(tangentPrime,side)+cross(tangent,sidePrime);
    vec3 along=derivative+sidePrime*p.x+upPrime*p.y;
    positionOut=center+side*p.x+up*p.y;
    normalOut=normalize(cross(up,along)*n.x+cross(along,side)*n.y+cross(side,up)*n.z);
   }\n${shader.vertexShader}`
   .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
    vec3 hunterPosition=position,hunterNormal=objectNormal;mat3 hunterRotation=hunterFinRotation();
    ${fin?'hunterPosition=hunterFinRoot+hunterRotation*(hunterPosition-hunterFinRoot);hunterNormal=hunterRotation*hunterNormal;':''}
    ${jet?`float hunterPulse=.91+.09*sin(hunterPhase*4.)*hunterMotion;
      float hunterRadial=.70+.30*hunterJetPower,hunterAxial=(.60+.60*hunterJetPower)*hunterPulse;
      vec3 hunterScale=vec3(hunterRadial,hunterRadial,hunterAxial);
      hunterPosition=hunterJetRoot+(hunterPosition-hunterJetRoot)*hunterScale;
      hunterNormal=normalize(hunterNormal/hunterScale);hunterJetAlong=hunterJetU;`:''}
    ${jaw?`vec3 hunterPivot=vec3(${OCEAN_HUNTER_JAW_PIVOT.x},${OCEAN_HUNTER_JAW_PIVOT.y},${OCEAN_HUNTER_JAW_PIVOT.z});
      mat3 hunterJaw=hunterJawRotation(hunterJawAngle);hunterPosition=hunterPivot+hunterJaw*hunterPosition;hunterNormal=hunterJaw*hunterNormal;`:''}
    vec3 hunterPosed,hunterPosedNormal;hunterBend(hunterPosition,hunterNormal,hunterPosed,hunterPosedNormal);
    ${jaw?'mat3 hunterJawInverse=hunterJawRotation(-hunterJawAngle);hunterPosed=hunterJawInverse*(hunterPosed-hunterPivot);hunterPosedNormal=hunterJawInverse*hunterPosedNormal;':''}
    objectNormal=hunterPosedNormal;`)
   .replace('#include <begin_vertex>',`#include <begin_vertex>\ntransformed=hunterPosed;`);
  if(jet)shader.fragmentShader=`uniform float hunterPhase,hunterMotion,hunterJetPower;varying float hunterJetAlong;\n${shader.fragmentShader}`
   .replace('#include <alphamap_fragment>',`#include <alphamap_fragment>
    float hunterFlow=.75+.25*sin(hunterJetAlong*22.-hunterPhase*6.)*hunterMotion;
    diffuseColor.a*=smoothstep(0.,.12,hunterJetAlong)*(1.-smoothstep(.45,1.,hunterJetAlong))*hunterFlow*(.55+.45*hunterJetPower);`);
 };
 material.customProgramCacheKey=()=>`${key()}|ocean-hunter-spring-spine-v2:${fin?1:0}:${jaw?1:0}:${jet?1:0}`;
 return material;
}

