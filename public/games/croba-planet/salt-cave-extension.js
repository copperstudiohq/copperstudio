/** Authored western mineral halls. Coordinates are simulation units (25/m).
 * This module stays independent of surface terrain to avoid a terrain/cave
 * import cycle; the prepared sulfur surface is checked against these roofs.
 */
const path=points=>Object.freeze(points.map(Object.freeze));
const hall=(id,points,widths)=>Object.freeze({id,path:path(points),widths:Object.freeze(widths),width:Math.max(...widths)});
export const WESTERN_SALT_CAVE_GRID=50;
export const SALT_CAVE_GRID_JOIN_X=3900;
export const WESTERN_SALT_CAVE_HALLS=Object.freeze([
 hall('western-connector',[[4350,-12800],[4000,-13200],[2700,-14000],[1600,-15000],[500,-16000],[-1300,-16900],[-2300,-17300]],[145,145,625,750,850,950,950]),
 hall('western-mineral-gallery',[[-2300,-17300],[-3400,-17600],[-4400,-17800],[-5500,-17500],[-6500,-17500],[-7000,-17400]],[950,950,950,700,450,250]),
 hall('western-salt-loop',[[-1300,-16900],[-1900,-18000],[-3100,-18400],[-4400,-17800]],[750,800,850,900]),
 hall('western-deep-loop',[[-4400,-17800],[-4900,-18500],[-5900,-18200],[-6500,-17500]],[700,600,300,400]),
]);
export const WESTERN_SALT_CAVE_CHAMBERS=Object.freeze([
 Object.freeze({id:'western-white-chamber',x:-2300,y:-17300,rx:1250,ry:1100}),
 Object.freeze({id:'western-cleavage-chamber',x:-4400,y:-17800,rx:1250,ry:1100}),
 Object.freeze({id:'western-terminal-chamber',x:-7000,y:-17400,rx:300,ry:250}),
]);
export const WESTERN_SALT_CAVE_BOUNDS=Object.freeze({minX:-7350,maxX:4525,minY:-19300,maxY:-12625});

/** Signed distance to the union of fixed halls and rounded chambers. */
export function westernSaltCaveField(x,y){
 let clearance=-Infinity,profileWidth=145;
 for(const hall of WESTERN_SALT_CAVE_HALLS)for(let i=1;i<hall.path.length;i++){
  const a=hall.path[i-1],b=hall.path[i],dx=b[0]-a[0],dy=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)));
  const width=hall.widths[i-1]+(hall.widths[i]-hall.widths[i-1])*t;
  const candidate=width-Math.hypot(x-a[0]-dx*t,y-a[1]-dy*t);
  if(candidate>clearance){clearance=candidate;profileWidth=width;}
 }
 for(const room of WESTERN_SALT_CAVE_CHAMBERS){
  const nx=(x-room.x)/room.rx,ny=(y-room.y)/room.ry;
  const radius=Math.min(room.rx,room.ry),candidate=(1-Math.hypot(nx,ny))*radius;
  if(candidate>clearance){clearance=candidate;profileWidth=radius;}
 }
 const edge=Math.max(0,Math.min(1,1-clearance/profileWidth));
 const grain=Math.sin(x*.013+y*.009)*Math.sin(y*.021)*3;
 const descent=Math.max(0,Math.min(1,(4000-x)/800)),depth=descent*descent*(3-2*descent);
 return{clearance,floor:-710-440*depth+40*edge**4+grain,roof:-255-170*edge**2+grain};
}

/** Sparse meshing envelopes keep empty terrain out of the cave build loop. */
export function westernSaltCaveMeshingBounds(){
 const result=[];
 for(const hall of WESTERN_SALT_CAVE_HALLS)for(let i=1;i<hall.path.length;i++){
  const a=hall.path[i-1],b=hall.path[i],margin=hall.width+50;
  result.push({minX:Math.min(a[0],b[0])-margin,maxX:Math.max(a[0],b[0])+margin,minY:Math.min(a[1],b[1])-margin,maxY:Math.max(a[1],b[1])+margin});
 }
 for(const room of WESTERN_SALT_CAVE_CHAMBERS)result.push({minX:room.x-room.rx-50,maxX:room.x+room.rx+50,minY:room.y-room.ry-50,maxY:room.y+room.ry+50});
 return result;
}
