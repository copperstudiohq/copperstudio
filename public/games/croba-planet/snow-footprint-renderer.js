import * as THREE from './vendor/three.module.js';
import {highestIceAt,getIceSurface,getIceSurfaceHeight} from './ice-surface.js';
import {createSurfaceHeightIndex,sampleSurfaceHeight} from './snow-surface.js';
import {getPlatformVertices,pointInPolygon} from './terrain.js';
import {getStructureSupport} from './base-building.js';
import {wreckLocalPoint,wreckFloorAt} from './wreck-interior.js';
import {wreckWingHeight} from './wreck-wings.js';
import {LARGE_GLACIER_WRECK_SITE,largeWreckFloorAt,largeWreckRampStartY} from './large-glacier-wreck.js';
import {capRenderDistance} from './render-distance.js';
import {createSnowFootprintTextures,SNOW_PRINT_WIDTH,SNOW_PRINT_LENGTH} from './snow-footprint-texture.js';

export const SNOW_FOOTPRINT_CAPACITY=160;
export const SNOW_FOOTPRINT_LIFETIME=210;
export const SNOW_FOOTPRINT_STEP=.65*25;
const SIDE_OFFSET=.095*25,SCALE=25,LIFT=.009,GROUND_TOLERANCE=2;
const coverageIndexes=new WeakMap();
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);

/** A 3x3 mesh follows small snow ridges without a flat floating decal. */
export function createSnowFootprintGeometry(){
 const position=[],normal=[],uv=[],grid=[],index=[];
 for(let row=0;row<3;row++)for(let column=0;column<3;column++){
  position.push((column/2-.5)*SNOW_PRINT_WIDTH,0,(row/2-.5)*SNOW_PRINT_LENGTH);normal.push(0,1,0);uv.push(column/2,row/2);grid.push(column,row);
 }
 for(let row=0;row<2;row++)for(let column=0;column<2;column++){const a=row*3+column,b=a+1,c=a+3,d=c+1;index.push(a,c,b,b,c,d);}
 const geometry=new THREE.BufferGeometry();geometry.name='snow-bootprint-conforming-grid';
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setAttribute('snowGrid',new THREE.Float32BufferAttribute(grid,2));geometry.setIndex(index);geometry.computeBoundingSphere();return geometry;
}

/** Exact physical cap coverage rejects holes where the legacy height query's
 * edge fallback could otherwise put a decal over open air. */
function coveredHeight(platform,x,y){
 const surface=getIceSurface(platform);let index=coverageIndexes.get(surface);
 if(!index){index=createSurfaceHeightIndex(surface);coverageIndexes.set(surface,index);}
 if(sampleSurfaceHeight(index,x,y)===undefined)return null;
 return getIceSurfaceHeight(platform,x,y);
}

/** Sample physical, rotated snow vertices in world map units. Height offsets
 * are render metres, as consumed directly by the shared instance shader.
 * @param {object} world @param {number} x @param {number} y @param {number} heading
 * @param {{heights:Float32Array,x?:number,y?:number,z?:number,heading?:number,platformId?:string}} [target]
 */
export function sampleSnowFootprint(world,x,y,heading,target={heights:new Float32Array(9)}){
 if(!Array.isArray(world?.platforms)||![x,y,heading].every(Number.isFinite))return null;
 const platform=highestIceAt(world.platforms,x,y);if(!platform||(platform.z??0)<0)return null;
 const z=coveredHeight(platform,x,y);if(z===null)return null;
 const outline=getPlatformVertices(platform),fx=Math.cos(heading),fy=Math.sin(heading),rx=fy,ry=-fx;
 for(let row=0;row<3;row++)for(let column=0;column<3;column++){
  const across=(column/2-.5)*SNOW_PRINT_WIDTH*SCALE,forward=(row/2-.5)*SNOW_PRINT_LENGTH*SCALE;
  const px=x+rx*across+fx*forward,py=y+ry*across+fy*forward;
  if(!pointInPolygon(outline,px,py)||highestIceAt(world.platforms,px,py)!==platform)return null;
  const height=coveredHeight(platform,px,py);if(height===null)return null;
  target.heights[row*3+column]=(height-z)/SCALE;
 }
 // Steep crests and sudden ledges cannot hold an entire boot sole.
 for(let row=0;row<3;row++)for(let column=0;column<3;column++){
  const value=target.heights[row*3+column];
  if(column<2&&Math.abs(value-target.heights[row*3+column+1])>SNOW_PRINT_WIDTH*.5*.7)return null;
  if(row<2&&Math.abs(value-target.heights[(row+1)*3+column])>SNOW_PRINT_LENGTH*.5*.7)return null;
 }
 Object.assign(target,{x,y,z,heading,platformId:platform.id});return target;
}

function materialForPrints(maps,clock){
 const material=new THREE.MeshStandardMaterial({name:'pressed-snow-bootprints',map:maps.map,normalMap:maps.normalMap,normalScale:new THREE.Vector2(.7,.7),color:0xffffff,roughness:.97,metalness:0,transparent:true,opacity:1,alphaTest:.035,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 material.onBeforeCompile=shader=>{
  shader.uniforms.snowPrintNow=clock;
  shader.vertexShader=`attribute vec2 snowGrid;attribute vec3 snowRow0;attribute vec3 snowRow1;attribute vec3 snowRow2;attribute float snowBorn;
   uniform float snowPrintNow;varying float snowPrintFade;
   float snowHeight(float x,float y){vec3 row=y<.5?snowRow0:y<1.5?snowRow1:snowRow2;return x<.5?row.x:x<1.5?row.y:row.z;}
   \n${shader.vertexShader}`
   .replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
    float snowX0=max(0.,snowGrid.x-1.),snowX1=min(2.,snowGrid.x+1.),snowY0=max(0.,snowGrid.y-1.),snowY1=min(2.,snowGrid.y+1.);
    float snowDX=(snowHeight(snowX1,snowGrid.y)-snowHeight(snowX0,snowGrid.y))/((snowX1-snowX0)*${SNOW_PRINT_WIDTH*.5});
    float snowDZ=(snowHeight(snowGrid.x,snowY1)-snowHeight(snowGrid.x,snowY0))/((snowY1-snowY0)*${SNOW_PRINT_LENGTH*.5});
    objectNormal=normalize(vec3(-snowDX,1.,-snowDZ));`)
   .replace('#include <begin_vertex>',`#include <begin_vertex>
    transformed.y=snowHeight(snowGrid.x,snowGrid.y)+${LIFT};
    snowPrintFade=1.-smoothstep(90.,${SNOW_FOOTPRINT_LIFETIME.toFixed(1)},max(0.,snowPrintNow-snowBorn));`);
  shader.fragmentShader=`varying float snowPrintFade;\n${shader.fragmentShader}`.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=snowPrintFade;');
 };
 material.customProgramCacheKey=()=> 'pressed-snow-footprints-grid-v1';return material;
}

function onDeck(world,point){
 const support=getStructureSupport(world,point.x,point.y,point.z);if(support!==null&&Math.abs(point.z-support)<=GROUND_TOLERANCE)return true;
 if(world.ship?.designVersion===2){
  const local=wreckLocalPoint(world.ship,point.x,point.y),floor=wreckFloorAt(local.x,local.z),wing=wreckWingHeight(local.x,local.z),base=world.ship.z??0;
  if(floor!==null&&point.z>=base+floor*SCALE-GROUND_TOLERANCE)return true;
  if(wing!==null&&point.z>=base+wing*SCALE-GROUND_TOLERANCE)return true;
 }
 const site=LARGE_GLACIER_WRECK_SITE;
 if(Math.abs(point.x-site.x)<950&&Math.abs(point.y-site.y)<700&&world.platforms.some(p=>p.id===site.platformId)){
  const local=wreckLocalPoint(site,point.x,point.y),floor=largeWreckFloorAt(local.x,local.z,largeWreckRampStartY(world));
  if(floor!==null&&point.z>=site.z+floor*SCALE-GROUND_TOLERANCE)return true;
 }
 return false;
}

/** One fixed instance ring. A scene supplies its existing update clock and
 * playing/movement gate; this class owns no listeners, timers or render loop. */
export class SnowFootprintRenderer{
 constructor(world){
  if(!Array.isArray(world?.platforms))throw new TypeError('Snow footprints require the current physical island array.');
  this.group=new THREE.Group();this.group.name='pressed-snow-footprints';this.group.visible=false;this.disposed=false;
  this.surfaceMaps=createSnowFootprintTextures();this.geometry=createSnowFootprintGeometry();this.clock={value:Number.isFinite(world.elapsed)?world.elapsed:0};this.material=materialForPrints(this.surfaceMaps,this.clock);
  this.rows=[0,1,2].map(()=>new THREE.InstancedBufferAttribute(new Float32Array(SNOW_FOOTPRINT_CAPACITY*3),3).setUsage(THREE.DynamicDrawUsage));
  this.rows.forEach((attribute,index)=>this.geometry.setAttribute(`snowRow${index}`,attribute));
  this.born=new THREE.InstancedBufferAttribute(new Float32Array(SNOW_FOOTPRINT_CAPACITY),1).setUsage(THREE.DynamicDrawUsage);this.geometry.setAttribute('snowBorn',this.born);
  this.mesh=new THREE.InstancedMesh(this.geometry,this.material,SNOW_FOOTPRINT_CAPACITY);this.mesh.name='snow-bootprint-ring';this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.mesh.count=0;this.mesh.frustumCulled=false;this.group.add(this.mesh);
  this.records=Array.from({length:SNOW_FOOTPRINT_CAPACITY},()=>({active:false,x:0,y:0,z:0,heading:0,side:0,born:0,platformId:'',heights:new Float32Array(9)}));
  this.pose=new THREE.Object3D();this.sample={heights:new Float32Array(9)};this.last={x:0,y:0,z:0};this.lastPacked={x:Infinity,y:Infinity};this.activeCount=0;this.renderedCount=0;this.totalStamped=0;
  this._reset(world,this.clock.value);
 }
 _reset(world,now){
  this.world=world;this.mapId=world.mapId;this.platforms=world.platforms;this.player=world.player;this.respawns=world.respawns??0;this.lastElapsed=now;
  if(finite(world.player))Object.assign(this.last,{x:world.player.x,y:world.player.y,z:world.player.z});else Object.assign(this.last,{x:NaN,y:NaN,z:NaN});
  for(const record of this.records)record.active=false;
  this.cursor=0;this.distance=0;this.side=-1;this.activeCount=0;this.renderedCount=0;this.totalStamped=0;this.mesh.count=0;this.group.visible=false;this.dirty=true;
 }
 _stamp(world,x,y,z,heading,born){
  const side=this.side;this.side*=-1;
  const across=side*SIDE_OFFSET,px=x+Math.sin(heading)*across,py=y-Math.cos(heading)*across;
  const sample=sampleSnowFootprint(world,px,py,heading,this.sample);
  if(!sample||Math.abs(sample.z-z)>GROUND_TOLERANCE||onDeck(world,{x:px,y:py,z:sample.z}))return;
  const record=this.records[this.cursor];record.heights.set(sample.heights);
  Object.assign(record,{active:true,x:px,y:py,z:sample.z,heading,side,born,platformId:sample.platformId});
  this.cursor=(this.cursor+1)%SNOW_FOOTPRINT_CAPACITY;this.totalStamped++;this.dirty=true;
 }
 _pack(world,now,quality){
  let active=0;for(const record of this.records){if(record.active&&now-record.born>=SNOW_FOOTPRINT_LIFETIME){record.active=false;this.dirty=true;}if(record.active)active++;}this.activeCount=active;
  const p=world.player,range=capRenderDistance(quality,90)*SCALE;
  if(!this.dirty&&range===this.lastRange&&finite(p)&&Math.hypot(p.x-this.lastPacked.x,p.y-this.lastPacked.y)<25)return;
  let count=0;
  for(const record of this.records){
   if(!record.active||finite(p)&&Math.hypot(record.x-p.x,record.y-p.y)>range)continue;
   this.pose.position.set(record.x/SCALE,record.z/SCALE,record.y/SCALE);this.pose.rotation.set(0,Math.PI/2-record.heading,0);this.pose.updateMatrix();this.mesh.setMatrixAt(count,this.pose.matrix);
   this.born.setX(count,record.born);for(let row=0;row<3;row++)this.rows[row].setXYZ(count,record.heights[row*3],record.heights[row*3+1],record.heights[row*3+2]);count++;
  }
  this.mesh.count=count;this.renderedCount=count;this.group.visible=count>0;
  if(count){this.mesh.instanceMatrix.needsUpdate=true;this.born.needsUpdate=true;for(const row of this.rows)row.needsUpdate=true;}
  if(finite(p)){this.lastPacked.x=p.x;this.lastPacked.y=p.y;}this.lastRange=range;this.dirty=false;
 }
 update(world,_time,dt,moving,quality={}){
  if(this.disposed||!Number.isFinite(world?.elapsed))return;
  const now=world.elapsed,p=world.player;
  if(world!==this.world||world.mapId!==this.mapId||world.platforms!==this.platforms||p!==this.player||(world.respawns??0)!==this.respawns||now<this.lastElapsed-1e-8||now-this.lastElapsed>.25){this._reset(world,now);this.clock.value=now;return;}
  const delta=now-this.lastElapsed,distance=finite(p)&&finite(this.last)?Math.hypot(p.x-this.last.x,p.y-this.last.y):0;
  this.clock.value=now;
  if(distance>Math.max(1.5,delta*175+1.5)){this._reset(world,now);return;}
  const allowed=moving&&Number.isFinite(dt)&&dt>0&&delta>1e-8&&finite(p)&&!p.swimming&&!p.underwater&&!p.jumping&&!p.falling&&!p.saltCaveId&&!p.basinCaveId&&(p.health===undefined||p.health>0)
   &&!world.squidEncounter&&!world.treeStalkerEncounter&&!world.centipedeEncounter&&!world.sandWormEncounter&&!world.rescueRecovery;
  if(allowed&&distance>1e-6){
   const platform=highestIceAt(world.platforms,p.x,p.y),ground=platform&&coveredHeight(platform,p.x,p.y);
   if(platform&&(platform.z??0)>=0&&ground!==null&&Math.abs(p.z-ground)<=GROUND_TOLERANCE&&!onDeck(world,p)){
    const heading=Math.atan2(p.y-this.last.y,p.x-this.last.x);let along=0,needed=SNOW_FOOTPRINT_STEP-this.distance,steps=0;
    while(along+needed<=distance+1e-8&&steps++<3){
     along+=needed;const t=along/distance;
     this._stamp(world,this.last.x+(p.x-this.last.x)*t,this.last.y+(p.y-this.last.y)*t,this.last.z+(p.z-this.last.z)*t,heading,now-delta*(1-t));needed=SNOW_FOOTPRINT_STEP;this.distance=0;
    }
    this.distance+=Math.max(0,distance-along);
   }else this.distance=0;
  }else if(distance>1e-6||p?.swimming||p?.jumping||p?.falling)this.distance=0;
  if(finite(p)){this.last.x=p.x;this.last.y=p.y;this.last.z=p.z;}else Object.assign(this.last,{x:NaN,y:NaN,z:NaN});
  this.lastElapsed=now;this._pack(world,now,quality);
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;this.activeCount=0;this.renderedCount=0;this.mesh.count=0;this.mesh.dispose();this.geometry.dispose();this.material.dispose();this.surfaceMaps.dispose();this.group.removeFromParent();this.group.clear();
 }
}
