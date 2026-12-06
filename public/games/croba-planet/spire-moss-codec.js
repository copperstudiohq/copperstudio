/** Compact offline moss-vertex contract. Positions are local render metres;
 * half-millimetre quantization fits taller stacks and is below a moss fiber. */
export const SPIRE_MOSS_FORMAT=Object.freeze({name:'indexed-spire-moss-12-v3',stride:12,positionStep:.0005});
export const SPIRE_MOSS_STYLES=Object.freeze([
  {color:0x392247,part:0,uv:[0,0],glow:.045},{color:0x2f1d3c,part:0,uv:[0,0],glow:.045},
  {color:0x2a1937,part:0,uv:[0,0],glow:.045},{color:0x3a244b,part:1,uv:[0,0],glow:.14},
  {color:0x3a244b,part:1,uv:[1,0],glow:.14},{color:0x68447e,part:1,uv:[0,1],glow:.56},
  {color:0x68447e,part:1,uv:[1,1],glow:.56},
].map(style=>Object.freeze({...style,uv:Object.freeze(style.uv)})));
export function decodeSpireMossBase64(value){
  const binary=atob(value),bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return bytes;
}
