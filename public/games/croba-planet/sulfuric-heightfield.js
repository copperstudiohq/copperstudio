/** Exact height of the prepared fifty-unit triangle grid, before land masking.
 * The diagonal matches core terrain and the shared nonindexed perimeter mesh.
 * @param {{minX:number,maxX:number,minY:number,maxY:number,step:number,columns:number,rows:number}} grid
 * @param {Float32Array|readonly number[]} heights
 * @param {number} x @param {number} y
 */
export function sampleSulfuricHeightfield(grid,heights,x,y){
 x=Math.max(grid.minX,Math.min(grid.maxX,x));y=Math.max(grid.minY,Math.min(grid.maxY,y));
 const gx=(x-grid.minX)/grid.step,gy=(y-grid.minY)/grid.step;
 const c=Math.min(grid.columns-2,Math.floor(gx)),r=Math.min(grid.rows-2,Math.floor(gy)),u=gx-c,v=gy-r,i=r*grid.columns+c;
 const a=heights[i],b=heights[i+1],c1=heights[i+grid.columns],d=heights[i+grid.columns+1];
 return u+v<=1?a+(b-a)*u+(c1-a)*v:d+(c1-d)*(1-u)+(b-d)*(1-v);
}
