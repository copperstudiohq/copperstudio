import {getSaltCave} from './salt-cave.js';
import {WORLD_BOUNDS,EYE_HEIGHT} from './terrain.js';
import {SULFURIC_GRID as GRID,SULFURIC_VENTS} from './sulfuric-biome-data.js';
import {FLAT_SULFURIC_HEIGHTS} from './flat-sulfuric-terrain-data.js';
import {NEW_PERIMETER_BOUNDS,isInsidePerimeter,closestPerimeterPoint} from './world-perimeter.js';
import {getSulfuricTerrainHeight} from './sulfur-west-extension.js';
import {getSulfurArchSupport,isSulfurArchCanyon} from './sulfur-arch-canyon.js';
export {getSulfuricTerrainHeight} from './sulfur-west-extension.js';

export const SULFURIC_LAND=Object.freeze({id:'sulfuric-land',name:'Sulfuric Land',...GRID});
export const SULFURIC_PASSAGE=Object.freeze({x:6100,halfWidth:150,floor:-85,ceiling:150,frontY:-11300,innerY:-11300,outerY:-11480});
/** Counter-clockwise arch cross-section in local X / absolute feet height. */
export const SULFURIC_ARCH=Object.freeze([[-150,-85],[150,-85],[150,50],[128,98],[80,135],[0,150],[-80,135],[-128,98],[-150,50]].map(p=>Object.freeze(p)));
export const SULFURIC_MAP_BOUNDS=NEW_PERIMETER_BOUNDS;
const heights=new Float32Array(FLAT_SULFURIC_HEIGHTS);
if(heights.length!==GRID.columns*GRID.rows||!heights.every(Number.isFinite))throw new Error('Sulfuric terrain needs finite heights matching the prepared grid.');
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

export function isSulfuricLand(x,y){return isInsidePerimeter('sulfur',x,y);}

/** Exact barycentric height on the same baked triangles used by the renderer. */
export function getSulfuricGround(x,y){
  const p=SULFURIC_PASSAGE;
  if(y>=p.outerY&&y<=p.innerY&&Math.abs(x-p.x)<=p.halfWidth)return getSulfuricPassageFloor(x,y);
  return terrainHeight(x,y);
}

function terrainHeight(x,y){
  if(!isSulfuricLand(x,y))return null;
  return getSulfuricTerrainHeight(x,y);
}

/** The same 6-by-10 triangles form the passage floor and its collision surface.
 * The ocean end stops flush at the cliff; the land end meets every baked vertex. */
export function getSulfuricPassageFloor(x,y){
  const p=SULFURIC_PASSAGE,gx=clamp((x-(p.x-p.halfWidth))/50,0,6),gy=clamp((p.innerY-y)/(p.innerY-p.outerY)*10,0,10);
  const c=Math.min(5,Math.floor(gx)),r=Math.min(9,Math.floor(gy)),u=gx-c,v=gy-r;
  const node=(column,row)=>{
    const t=row/10,land=terrainHeight(p.x-p.halfWidth+column*50,p.outerY);
    return p.floor+(land-p.floor)*t*t*(3-2*t);
  };
  const a=node(c,r),b=node(c+1,r),c1=node(c,r+1),d=node(c+1,r+1);
  return u+v<=1?a+(b-a)*u+(c1-a)*v:d+(c1-d)*(1-u)+(b-d)*(1-v);
}

/** Width decreases beneath the arch crown; a full player capsule must fit. */
export function sulfuricPassageWidth(top){
  if(!Number.isFinite(top)||top>SULFURIC_PASSAGE.ceiling)return -1;
  if(top<=50)return 150;
  const levels=[[50,150],[98,128],[135,80],[150,0]];
  for(let i=1;i<levels.length;i++)if(top<=levels[i][0]){
    const [a,aw]=levels[i-1],[b,bw]=levels[i];return aw+(bw-aw)*(top-a)/(b-a);
  }
  return 0;
}

/** The irregular authored coast and unchanged height-gated arch share the
 * same physical body clearance. WORLD_BOUNDS still anchors authored habitats. */
export function confineSulfuricWorld(player,radius=5){
  if(![player?.x,player?.y,player?.z,radius].every(Number.isFinite)||radius<0)return false;
  if(getSaltCave(player.x,player.y,player.z,EYE_HEIGHT,radius))return false;
  if(isInsidePerimeter('main',player.x,player.y,radius)||isInsidePerimeter('sulfur',player.x,player.y,radius))return false;
  const main=closestPerimeterPoint('main',player.x,player.y,radius),sulfur=closestPerimeterPoint('sulfur',player.x,player.y,radius);
  let bestX=main.x,bestY=main.y,distance=(bestX-player.x)**2+(bestY-player.y)**2;
  const consider=(minX,maxX,minY,maxY)=>{
    const x=clamp(player.x,minX,maxX),y=clamp(player.y,minY,maxY),d=(x-player.x)**2+(y-player.y)**2;
    if(d<distance){bestX=x;bestY=y;distance=d;}
  };
  const sulfurDistance=(sulfur.x-player.x)**2+(sulfur.y-player.y)**2;
  if(sulfurDistance<distance){bestX=sulfur.x;bestY=sulfur.y;distance=sulfurDistance;}
  const width=sulfuricPassageWidth(player.z+EYE_HEIGHT+radius)-radius;
  if(width>=0&&player.z>=getSulfuricPassageFloor(player.x,player.y)-.001)
    consider(SULFURIC_PASSAGE.x-width,SULFURIC_PASSAGE.x+width,GRID.maxY-radius,WORLD_BOUNDS.minY+radius);
  player.x=bestX;player.y=bestY;return distance>1e-12;
}

/** Save validation shares the playable union, with no player-radius inset. */
export function isSulfuricWorldPosition(player,radius=0){
  if(![player?.x,player?.y,player?.z].every(Number.isFinite))return false;
  const copy={x:player.x,y:player.y,z:player.z};return !confineSulfuricWorld(copy,radius);
}

/** Fixed basalt fumaroles are solid at their visible bases. */
export function resolveSulfuricRocks(player,radius=5){
  if(!isSulfuricLand(player?.x,player?.y))return;
  for(const [x,y,size]of SULFURIC_VENTS){
    const ground=getSulfuricGround(x,y),reach=1.2*size*25+radius;
    if(player.z>=ground+size*50||player.z+EYE_HEIGHT<ground)continue;
    const dx=player.x-x,dy=player.y-y,length=Math.hypot(dx,dy);
    if(length>=reach)continue;
    player.x=x+(length?dx/length:1)*(reach+.01);player.y=y+(length?dy/length:0)*(reach+.01);
  }
  if(!player.swimming&&!player.jumping&&!player.falling){
    const floor=getSulfuricGround(player.x,player.y),support=isSulfurArchCanyon(player.x,player.y)?getSulfurArchSupport(player.x,player.y,player.z,8):null;
    if(support)player.z=Math.max(floor??-Infinity,support.z);else if(floor!==null)player.z=floor;
  }
}

export function createSulfuricTerrainData(){
  const positions=new Float32Array(heights.length*3),indices=[];
  for(let r=0;r<GRID.rows;r++)for(let c=0;c<GRID.columns;c++){
    const i=r*GRID.columns+c;positions.set([(GRID.minX+c*GRID.step)/25,heights[i]/25,(GRID.minY+r*GRID.step)/25],i*3);
    if(r<GRID.rows-1&&c<GRID.columns-1)indices.push(i,i+GRID.columns,i+1,i+1,i+GRID.columns,i+GRID.columns+1);
  }
  return {positions,indices:new Uint16Array(indices)};
}
