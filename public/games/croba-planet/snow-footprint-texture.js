import * as THREE from './vendor/three.module.js';

export const SNOW_PRINT_WIDTH=.24;
export const SNOW_PRINT_LENGTH=.42;
const clamp=value=>Math.max(0,Math.min(1,value));
const smooth=(a,b,value)=>{const t=clamp((value-a)/(b-a));return t*t*(3-2*t);};

/** One rounded boot sole, with a narrower heel, recessed chevron treads and a
 * soft displaced-powder lip. Both maps are immutable and shared by every print. */
export function createSnowFootprintTextures(){
 const size=128,height=new Float32Array(size*size),rgba=new Uint8Array(size*size*4),normal=new Uint8Array(size*size*4);
 const ellipse=(x,y,rx,ry)=>Math.sqrt(x*x/(rx*rx)+y*y/(ry*ry))-1;
 for(let row=0;row<size;row++)for(let column=0;column<size;column++){
  const u=(column/(size-1)-.5)*2,v=(row/(size-1)-.5)*2,index=row*size+column;
  const distance=Math.min(ellipse(u,v-.30,.72,.56),ellipse(u,v+.53,.50,.30),ellipse(u,v+.10,.52,.45));
  const sole=1-smooth(-.04,.045,distance),lip=smooth(-.10,.015,distance)*(1-smooth(.015,.19,distance));
  const band=((v+Math.abs(u)*.23+.12)%.26+.26)%.26,groove=(1-smooth(.024,.052,Math.abs(band-.13)))*sole;
  height[index]=-.014*sole-.007*groove+.006*lip;
  const alpha=clamp(sole*(.64+.16*groove)+lip*.40),powder=lip*(1-sole);
  const red=(180-51*groove)*(1-powder)+241*powder,green=(201-49*groove)*(1-powder)+247*powder,blue=(214-38*groove)*(1-powder)+250*powder;
  rgba[index*4]=Math.round(red);rgba[index*4+1]=Math.round(green);rgba[index*4+2]=Math.round(blue);rgba[index*4+3]=Math.round(alpha*255);
 }
 const at=(x,y)=>height[Math.max(0,Math.min(size-1,y))*size+Math.max(0,Math.min(size-1,x))],direction=new THREE.Vector3();
 for(let row=0;row<size;row++)for(let column=0;column<size;column++){
  const index=(row*size+column)*4;
  direction.set((at(column-1,row)-at(column+1,row))/(2*SNOW_PRINT_WIDTH/size),(at(column,row-1)-at(column,row+1))/(2*SNOW_PRINT_LENGTH/size),1).normalize();
  normal[index]=Math.round((direction.x*.5+.5)*255);normal[index+1]=Math.round((direction.y*.5+.5)*255);normal[index+2]=Math.round((direction.z*.5+.5)*255);normal[index+3]=255;
 }
 const texture=(data,name,color=false)=>{
  const map=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);map.name=name;map.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;
  map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;return map;
 };
 const map=texture(rgba,'pressed-snow-boot-and-powder',true),normalMap=texture(normal,'recessed-snow-sole-normal');let disposed=false;
 return{map,normalMap,heightField:height,size,textures:[map,normalMap],dispose(){if(disposed)return;disposed=true;map.dispose();normalMap.dispose();}};
}
