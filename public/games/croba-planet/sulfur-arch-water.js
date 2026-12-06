import * as THREE from './vendor/three.module.js';
import {SULFUR_ARCH_POOLS,SULFUR_ARCH_CANYON,getSulfurArchGround,getSulfurArchSupport,resolveSulfurArchMovement} from './sulfur-arch-canyon.js';
import {EYE_HEIGHT,PLAYER_RADIUS} from './terrain.js';
import {createBackgroundSmokeTexture} from './background-smoke-texture.js';

export function getSulfurArchPond(x,y){
  if(!Number.isFinite(x)||!Number.isFinite(y))return null;
  for(const pool of SULFUR_ARCH_POOLS){
    if(Math.abs(x-pool.x)>pool.rx*1.3||Math.abs(y-pool.y)>pool.ry*1.3)continue;
    let inside=false;
    for(let i=0,j=pool.polygon.length-1;i<pool.polygon.length;j=i++){
      const a=pool.polygon[i],b=pool.polygon[j];
      if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
    }
    if(inside)return pool;
  }
  return null;
}
export function sulfurArchWaterLevel(player){
  const pool=getSulfurArchPond(player?.x,player?.y);
  return pool&&Number.isFinite(player?.z)&&player.z>=pool.bed-60?pool.level:null;
}

/** Local wading/swimming joins the real prepared shore without borrowing the
 * ocean's lower waterline. Existing cave movement retains priority. */
export function stepSulfurArchPondPlayer(world,input,dx,dy,dt,groundAt){
  const p=world.player,current=getSulfurArchPond(p.x,p.y);
  const next={x:p.x+dx*(p.swimming?110:150)*dt,y:p.y+dy*(p.swimming?110:150)*dt,z:p.z};
  const destination=getSulfurArchPond(next.x,next.y),pool=current??destination;
  if(!pool||p.z<pool.bed-60||p.z>pool.level+14||(p.jumping||p.falling)&&p.z>pool.level)return false;
  const ground=groundAt(next.x,next.y);if(!Number.isFinite(ground))return false;
  const support=getSulfurArchSupport(next.x,next.y,p.z,8,world.sulfurCanyonPieces),floor=Math.max(ground,support?.z??-Infinity);
  const surface=pool.level-EYE_HEIGHT+9;
  const vertical=Math.max(-1,Math.min(1,(input.swimVertical??0)+(input.ascend||input.jump?1:0)-(input.dive?1:0)));
  next.z=floor<surface-1?Math.max(floor,Math.min(surface,p.z+vertical*90*dt)):floor;
  const clear=resolveSulfurArchMovement(p,next,EYE_HEIGHT,PLAYER_RADIUS,world.sulfurCanyonPieces);
  Object.assign(p,clear,{swimming:Boolean(destination&&floor<surface-1&&clear.z<surface+2),jumping:false,falling:false,fallVelocity:0,jumpTime:0});
  delete p.jumpBaseZ;if(dx||dy)p.heading=Math.atan2(dy,dx);
  p.underwater=p.swimming&&p.z+EYE_HEIGHT<pool.level;p.wetTime+=dt;world.lastJumpInput=Boolean(input.jump);
  return true;
}

const STEAM_SITES=Object.freeze([[-1150,-15785],[-1550,-15725],[-2070,-15765],[-2440,-15800],[-2920,-15730],[-3330,-15770]].map(Object.freeze));

/** One water draw and one bounded steam draw for literal prepared pool sites. */
export class SulfurArchWaterRenderer{
  constructor(){
    this.group=new THREE.Group();this.group.name='sulfur-arch-geothermal-pools';this.disposed=false;this.time={value:0};
    const positions=[],depths=[],uvs=[],normals=[],indices=[];
    for(const pool of SULFUR_ARCH_POOLS){
      const start=positions.length/3,segments=pool.polygon.length,rings=12;
      const add=(x,y)=>{positions.push(x/25,pool.level/25+.002,y/25);normals.push(0,1,0);uvs.push(x/25,y/25);depths.push(Math.max(0,(pool.level-getSulfurArchGround(x,y))/25));};
      add(pool.x,pool.y);
      for(let ring=1;ring<=rings;ring++)for(const p of pool.polygon)add(pool.x+(p[0]-pool.x)*ring/rings,pool.y+(p[1]-pool.y)*ring/rings);
      for(let j=0;j<segments;j++)indices.push(start,start+1+(j+1)%segments,start+1+j);
      for(let ring=1;ring<rings;ring++)for(let j=0;j<segments;j++){
        const a=start+1+(ring-1)*segments+j,b=start+1+(ring-1)*segments+(j+1)%segments,c=a+segments,d=b+segments;
        indices.push(a,b,c,b,d,c);
      }
    }
    this.geometry=new THREE.BufferGeometry();
    for(const[name,array,size]of[['position',positions,3],['normal',normals,3],['uv',uvs,2],['pondDepth',depths,1]])this.geometry.setAttribute(name,new THREE.Float32BufferAttribute(array,size));
    this.geometry.setIndex(indices);this.geometry.computeBoundingSphere();
    this.material=new THREE.MeshStandardMaterial({name:'sulfur-arch-turquoise-water',color:0xffffff,roughness:.16,metalness:.06,transparent:true,opacity:.88,depthWrite:false,side:THREE.DoubleSide,envMapIntensity:1.2});
    this.material.forceSinglePass=true;this.material.userData.waterLevel=20/25;this.material.userData.waterMedium='sulfuric';
    this.material.onBeforeCompile=shader=>{
      shader.uniforms.archPondTime=this.time;
      shader.vertexShader=`attribute float pondDepth;uniform float archPondTime;varying float vArchPondDepth;varying vec2 vArchPondCoord;\n${shader.vertexShader}`
        .replace('#include <begin_vertex>',`#include <begin_vertex>\nvArchPondDepth=pondDepth;vArchPondCoord=uv;transformed.y+=sin(position.x*3.1+position.z*2.7+archPondTime*.8)*.004;`);
      shader.fragmentShader=`uniform float archPondTime;varying float vArchPondDepth;varying vec2 vArchPondCoord;\n${shader.fragmentShader}`
        .replace('#include <color_fragment>',`#include <color_fragment>
          float archDepth=smoothstep(.02,1.8,vArchPondDepth);
          diffuseColor.rgb=mix(vec3(.10,.52,.56),vec3(.012,.25,.29),archDepth);
          float archRipple=sin(vArchPondCoord.x*5.7+archPondTime*.32)*sin(vArchPondCoord.y*6.3-archPondTime*.27);
          diffuseColor.rgb+=vec3(.025,.035,.020)*smoothstep(.72,.98,archRipple);`)
        .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>\nnormal=normalize(normal+vec3(sin(vArchPondCoord.x*8.+archPondTime*.7),cos(vArchPondCoord.y*9.-archPondTime*.6),0.)*.035);`);
    };
    this.material.customProgramCacheKey=()=> 'sulfur-arch-geothermal-water-v258';
    this.mesh=new THREE.Mesh(this.geometry,this.material);this.mesh.name='sulfur-arch-pool-water';this.group.add(this.mesh);
    this.steamTexture=createBackgroundSmokeTexture(128);this.steamGeometry=new THREE.PlaneGeometry(1,1);
    this.steamMaterial=new THREE.MeshBasicMaterial({name:'sulfur-arch-soft-steam',color:0xeee7c5,map:this.steamTexture,transparent:true,opacity:.28,depthWrite:false,side:THREE.DoubleSide});
    this.steamMaterial.forceSinglePass=true;
    this.steamMaterial.onBeforeCompile=shader=>{
      shader.uniforms.archSteamTime=this.time;
      shader.vertexShader=`uniform float archSteamTime;varying float archSteamFade;\n${shader.vertexShader}`.replace('#include <project_vertex>',`
        vec4 puff=instanceMatrix*vec4(0.,0.,0.,1.);float phase=fract(archSteamTime*.045+puff.x*.13+puff.z*.19+puff.y*.37);
        archSteamFade=sin(phase*3.14159);puff.y+=phase*6.;puff.x+=sin(archSteamTime*.13+puff.z)*.7;
        vec4 mvPosition=modelViewMatrix*puff;mvPosition.xy+=position.xy*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz))*(.7+phase*.6);
        gl_Position=projectionMatrix*mvPosition;`);
      shader.fragmentShader=`varying float archSteamFade;\n${shader.fragmentShader}`.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=archSteamFade;');
    };
    this.steamMaterial.customProgramCacheKey=()=> 'sulfur-arch-soft-steam-v258';
    this.steam=new THREE.InstancedMesh(this.steamGeometry,this.steamMaterial,STEAM_SITES.length*4);this.steam.name='sulfur-arch-steam';this.steam.frustumCulled=false;
    const pose=new THREE.Object3D();
    for(const[i,[x,y]]of STEAM_SITES.entries())for(let j=0;j<4;j++){
      pose.position.set(x/25+.2*Math.sin(i+j),.8+j*.9,y/25+.2*Math.cos(i-j));pose.scale.set(2.2+j*.6,2.7+j*.9,1);pose.updateMatrix();this.steam.setMatrixAt(i*4+j,pose.matrix);
    }
    this.steam.instanceMatrix.needsUpdate=true;this.group.add(this.steam);
  }
  update(camera,time,reducedMotion=false){
    if(this.disposed)return;const x=camera.x*25,y=camera.z*25,b=SULFUR_ARCH_CANYON;
    const dx=Math.max(b.minX-x,0,x-b.maxX),dy=Math.max(b.minY-y,0,y-b.maxY);
    this.group.visible=Math.hypot(dx,dy)<3500;this.time.value=reducedMotion?0:Number.isFinite(time)?Math.max(0,time):0;
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;this.steam.dispose();this.geometry.dispose();this.material.dispose();
    this.steamGeometry.dispose();this.steamMaterial.dispose();this.steamTexture.dispose();this.group.removeFromParent();this.group.clear();
  }
}
