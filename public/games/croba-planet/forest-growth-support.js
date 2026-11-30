import {getForestHeight} from './forest-terrain.js';

/** Decoration support is separate from walkable forest ground. Crown trees
 * carry a tiny literal patch of the actual border mesh; querying their roots
 * cannot make an unreachable rim into a player platform. */
export function getForestGrowthHeight(worldOrForest,growth,x=growth.x,y=growth.y){
 if(growth.support?.kind!=='border-crown')return getForestHeight(worldOrForest,x,y);
 let height=null;
 for(const [a,b,c]of growth.support.triangles){
  const denominator=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
  if(Math.abs(denominator)<1e-8)continue;
  const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/denominator;
  const v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/denominator,w=1-u-v;
  if(u>=-1e-7&&v>=-1e-7&&w>=-1e-7){const z=u*a[2]+v*b[2]+w*c[2];if(height===null||z>height)height=z;}
 }
 return height;
}
