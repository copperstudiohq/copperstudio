import * as THREE from './vendor/three.module.js';

/** One atlas keeps fabric, ceramic, rubber and metal on the same
 * rigid-part batch. No canvas, downloaded image or per-frame texture work. */
export const PLAYER_SUIT_SURFACES=Object.freeze({fabric:0,armor:1,seal:2,metal:3,wornFabric:4,wornArmor:5});
export const PLAYER_SUIT_ATLAS=Object.freeze({columns:4,rows:2,tileSize:128});
const slashes=[[.16,.22,.78,.62,.007],[.23,.29,.62,.58,.0035],[.57,.72,.84,.82,.005],[.16,.82,.34,.65,.003]];
function scratchDistance(u,v,[ax,ay,bx,by,width]){
 const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((u-ax)*dx+(v-ay)*dy)/(dx*dx+dy*dy)));
 return{distance:Math.hypot(u-ax-t*dx,v-ay-t*dy),width,t};
}
export function createPlayerSuitSurfaces(){
 const tile=PLAYER_SUIT_ATLAS.tileSize,width=tile*PLAYER_SUIT_ATLAS.columns,heightPixels=tile*PLAYER_SUIT_ATLAS.rows,pixels=width*heightPixels,albedo=new Uint8Array(pixels*4),rough=new Uint8Array(pixels*4),normal=new Uint8Array(pixels*4),metal=new Uint8Array(pixels*4),height=new Float32Array(pixels);
 const noise=(x,y)=>{const a=Math.sin(x*127.1+y*311.7)*43758.5453;return a-Math.floor(a);};
 for(let y=0;y<heightPixels;y++)for(let x=0;x<width;x++){
  const u=x%tile,v=y%tile,surface=Math.floor(x/tile)+PLAYER_SUIT_ATLAS.columns*Math.floor(y/tile),grain=noise(x,y),i=y*width+x,p=i*4;
  const weave=(u%4<2?1:-1)*(v%4<2?1:-1),s=u/(tile-1),t=v/(tile-1);
  let tone,h,r,m;
  if(surface===0||surface===4){tone=220+weave*10+grain*14;h=weave*.32+grain*.16;r=218+grain*25;m=0;}
  else if(surface===1||surface===5){tone=238+grain*15;h=grain*.12;r=132+grain*27;m=36;}
  else if(surface===2){tone=225+grain*16-(v%9<2?13:0);h=(v%9<2?-.22:.08)+grain*.08;r=211+grain*23;m=0;}
  else{tone=226+grain*16-Math.sin(v*2.7)*5;h=grain*.08+Math.sin(v*2.7)*.06;r=111+grain*37;m=214;}
  if(surface===4||surface===5){
   // Broad contact stains and a few irregular slashes, rather than a repeating
   // diagonal stripe/noise applied indiscriminately to every piece of armor.
   const grime=Math.exp(-((s-.14)**2/.035+(t-.18)**2/.10))*.31+Math.exp(-((s-.80)**2/.06+(t-.91)**2/.018))*.22;
   tone*=1-grime;r=Math.min(250,r+grime*45);
   if(surface===5)for(const slash of slashes){
    const mark=scratchDistance(s,t,slash),ragged=1+(noise(u,Math.floor(v/3))-.5)*.24;
    if(mark.distance<mark.width*ragged){tone=72+grain*36;h=-.78;r=194+grain*25;m=104;}
    else if(mark.distance<mark.width*2.65*ragged){tone=251;h=.19;r=169;m=136;}
   }
  }
  height[i]=h;
  for(let k=0;k<3;k++){albedo[p+k]=Math.max(0,Math.min(255,tone));rough[p+k]=r;metal[p+k]=m;}
  albedo[p+3]=rough[p+3]=normal[p+3]=metal[p+3]=255;
 }
 for(let y=0;y<heightPixels;y++)for(let x=0;x<width;x++){
  const ox=Math.floor(x/tile)*tile,oy=Math.floor(y/tile)*tile,at=(a,b)=>height[(oy+(b+tile)%tile)*width+ox+(a+tile)%tile],u=x%tile,v=y%tile,p=(y*width+x)*4;
  const n=new THREE.Vector3((at(u-1,v)-at(u+1,v))*.8,(at(u,v-1)-at(u,v+1))*.8,1).normalize();
  normal[p]=(n.x*.5+.5)*255;normal[p+1]=(n.y*.5+.5)*255;normal[p+2]=(n.z*.5+.5)*255;
 }
 const texture=(data,name,color=false)=>{
  const result=new THREE.DataTexture(data,width,heightPixels,THREE.RGBAFormat);result.name='explorer-'+name;result.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;
  result.wrapS=result.wrapT=THREE.ClampToEdgeWrapping;result.magFilter=THREE.LinearFilter;result.minFilter=THREE.LinearMipmapLinearFilter;result.generateMipmaps=true;result.needsUpdate=true;return result;
 };
 const maps={map:texture(albedo,'surface-atlas',true),normalMap:texture(normal,'micro-normal'),roughnessMap:texture(rough,'roughness'),metalnessMap:texture(metal,'metalness')};
 let disposed=false;
 return{...maps,textures:Object.values(maps),dispose(){if(disposed)return;disposed=true;for(const value of Object.values(maps))value.dispose();}};
}
