import * as THREE from './vendor/three.module.js';

const SIZE=256,TAU=Math.PI*2;
const clamp=(n)=>Math.max(0,Math.min(1,n));
const smooth=(a,b,n)=>{const t=clamp((n-a)/(b-a));return t*t*(3-2*t);};
const wrap=(n,size)=>(n%size+size)%size;
function hash(x,y,seed){
  let n=(Math.imul(x,374761393)+Math.imul(y,668265263))^seed;
  n=Math.imul(n^(n>>>13),1274126177);return((n^(n>>>16))>>>0)/4294967295;
}
function noise(u,v,cells,seed){
  const x=u*cells,y=v*cells,ix=Math.floor(x),iy=Math.floor(y);
  const a=smooth(0,1,x-ix),b=smooth(0,1,y-iy);
  const at=(dx,dy)=>hash(wrap(ix+dx,cells),wrap(iy+dy,cells),seed);
  return(at(0,0)*(1-a)+at(1,0)*a)*(1-b)+(at(0,1)*(1-a)+at(1,1)*a)*b;
}

/** Small periodic PBR maps add surface wear, never displacement or new draws. */
function surface(profile){
  const pigment=new Uint8Array(SIZE*SIZE*4),normal=new Uint8Array(pigment.length),packed=new Uint8Array(pigment.length);
  const height=new Float32Array(SIZE*SIZE);
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
    const u=x/SIZE,v=y/SIZE,i=y*SIZE+x,j=i*4;
    const broad=noise(u,v,5,4159),grain=hash(x,y,7147),fine=noise(u,v,43,2767);
    let r,g,b,h,roughness,metal;
    if(profile==='shell'){
      const chips=smooth(.78,.92,noise(u,v,61,9011)+fine*.08);
      const scratch=(.5+.5*Math.sin((u*37+v*3)*TAU+broad*.8))**40*smooth(.43,.72,noise(u,v,11,1891));
      const dirt=smooth(.55,.84,broad)*.12;
      const tone=.91+grain*.055-dirt-chips*.18-scratch*.10;
      r=tone;g=tone*1.007;b=tone*1.015;
      h=.5-chips*.030-scratch*.012+(grain-.5)*.007;
      roughness=.79+fine*.13-chips*.30-scratch*.12;metal=.035+chips*.55;
    }else if(profile==='mechanics'){
      const brush=(.5+.5*Math.sin(v*TAU*111+noise(u,v,7,601)*.55));
      const patina=smooth(.63,.86,noise(u,v,13,9901)+fine*.13);
      const oil=smooth(.54,.85,broad)*.14;
      const tone=.87+brush*.07+(grain-.5)*.025-oil;
      r=tone*(1-patina*.78);g=tone*(1-patina*.12);b=tone*(1-patina*.22);
      h=.5+brush*.006+(grain-.5)*.006-patina*.015;
      roughness=.38+fine*.13+patina*.42+oil*.30;metal=.96-patina*.58;
    }else{
      const a=Math.sin((u*18+v*13)*TAU),broadBraid=Math.sin((u*18-v*13)*TAU);
      const weave=(a*broadBraid*.5+.5),rub=smooth(.64,.86,fine);
      const tone=.66+weave*.22+grain*.045+rub*.045;
      r=g=b=tone;h=.5+weave*.065+(grain-.5)*.007;
      roughness=.86+fine*.10-rub*.13;metal=.10;
    }
    pigment.set([Math.round(clamp(r)*255),Math.round(clamp(g)*255),Math.round(clamp(b)*255),255],j);
    packed.set([255,Math.round(clamp(roughness)*255),Math.round(clamp(metal)*255),255],j);
    height[i]=h;
  }
  const at=(x,y)=>height[wrap(y,SIZE)*SIZE+wrap(x,SIZE)];
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
    const dx=(at(x-1,y)-at(x+1,y))*9,dy=(at(x,y-1)-at(x,y+1))*9;
    const length=Math.hypot(dx,dy,1),j=(y*SIZE+x)*4;
    normal.set([Math.round((dx/length*.5+.5)*255),Math.round((dy/length*.5+.5)*255),Math.round((1/length*.5+.5)*255),255],j);
  }
  return{pigment,normal,packed};
}
function texture(bytes,name,color=false){
  const map=new THREE.DataTexture(bytes,SIZE,SIZE,THREE.RGBAFormat);
  map.name=name;map.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

/** Each drone renderer owns nine 256px maps (~3 MiB including mipmaps).
 * Roughness and metalness share the packed G/B map. No network or canvas.
 */
export function createRescueDroneSurfaces(){
  const ownedTextures=[],result={};let disposed=false;
  for(const kind of ['shell','mechanics','cable']){
    const pixels=surface(kind),map=texture(pixels.pigment,`rescue-${kind}-color`,true);
    const normalMap=texture(pixels.normal,`rescue-${kind}-normal`),packed=texture(pixels.packed,`rescue-${kind}-rough-metal`);
    result[kind]={map,normalMap,roughnessMap:packed,metalnessMap:packed};ownedTextures.push(map,normalMap,packed);
  }
  return{...result,ownedTextures,dispose(){if(disposed)return;disposed=true;for(const map of ownedTextures)map.dispose();}};
}
