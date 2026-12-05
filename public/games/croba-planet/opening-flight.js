import * as THREE from './vendor/three.module.js';
import {SupplyMeshBuilder,createExplorerHand} from './tool-models.js';
import {createPlayerSuitModel} from './player-suit-model.js';
import {createOpeningCockpit} from './opening-cockpit.js';

export const OPENING_FLIGHT_DURATION=46;
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const smooth=n=>{const t=clamp(n);return t*t*(3-2*t);};
const between=(time,start,end)=>smooth((time-start)/(end-start));
const mix=(a,b,t)=>a+(b-a)*t;
const UP=new THREE.Vector3(0,1,0),FORWARD=new THREE.Vector3(0,0,1);
const SHOTS=Object.freeze([15.6,17.5,19.4]);
const PHASES=Object.freeze([
 [0,'orbit','Coasting past Croba','Croba passes beside the ship. The sun and open space lie ahead.'],
 [6,'mistake','The wrong switch','Your friend reaches across the console. The cloak begins to fail.'],
 [11,'spotted','Something sees you','An alien vessel draws alongside on the right. Your ship is no longer hidden.'],
 [15,'attack','Incoming fire','The enemy opens fire. The cabin shudders.'],
 [20,'breach','Window breach','The right window breaks. Your friend is pulled into space.'],
 [24,'brace','Lock the harness','Hold on. Pull the straps tight and secure your seat.'],
 [29,'descent','Croba’s Arctic pole','White glaciers, vast purple spruce forests and sulfuric volcanic regions rush closer.'],
 [40,'blackout','Impact imminent','The ice rises through the window.'],
 [44,'wake','A cold silence','Your rescue tether has brought you back to the wreck.'],
]);

/** @typedef {{seconds:number,phase:string,title:string,subtitle:string,blackout:number,progress:number,finished:boolean,press:number,cloak:number,enemy:number,hit:number,breach:number,extraction:number,brace:number,latch:number,descent:number}} OpeningFlightState */
/** A pure, seekable timeline. Wake deliberately fades onto the existing game
 * scene; the controller owns that handoff and withholds simulation until46s.
 * @param {number} seconds @returns {Readonly<OpeningFlightState>} */
export function sampleOpeningFlight(seconds){
 const time=clamp(Number.isFinite(seconds)?seconds:0,0,OPENING_FLIGHT_DURATION);
 const row=PHASES.findLast(phase=>time>=phase[0]);
 const hit=SHOTS.reduce((value,shot)=>Math.max(value,Math.max(0,1-Math.abs(time-shot-.12)/.26)),0);
 const blackout=time<44?between(time,40,42):1-between(time,44,46);
 return Object.freeze({seconds:time,phase:row[1],title:row[2],subtitle:row[3],blackout,progress:time/OPENING_FLIGHT_DURATION,finished:time>=OPENING_FLIGHT_DURATION,
  press:between(time,6.3,9)*(1-between(time,10.3,12)),cloak:1-between(time,9.5,10.5),enemy:between(time,11,14),hit,
  breach:between(time,19.6,20.2),extraction:between(time,20,24),brace:between(time,24,26.5),latch:between(time,26,27.2),descent:between(time,29,40)});
}

/** Bake directional shading without adding cinematic lights. The companion's
 * procedural suit atlas stays visible; its model owns the original materials. */
function unlit(group,{disposeMaterials=true}={}){
 const light=new THREE.Vector3(-.45,.75,.6).normalize(),converted=new Map();
 group.traverse(object=>{
  if(!object.isMesh)return;
  const geometry=object.geometry,position=geometry.attributes.position,normal=geometry.attributes.normal;
  if(!geometry.attributes.color)geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(position.count*3).fill(1),3));
  const color=geometry.attributes.color;
  for(let i=0;i<position.count;i++){
   const shade=.48+.52*Math.max(0,normal.getX(i)*light.x+normal.getY(i)*light.y+normal.getZ(i)*light.z);
   color.setXYZ(i,color.getX(i)*shade,color.getY(i)*shade,color.getZ(i)*shade);
  }
  const old=object.material;
  if(!converted.has(old))converted.set(old,new THREE.MeshBasicMaterial({name:old.name+'-cinematic',vertexColors:true,color:old.color,side:old.side,map:old.map??null,transparent:old.transparent,opacity:old.opacity}));
  object.material=converted.get(old);
 });
 if(disposeMaterials)for(const material of converted.keys())material.dispose();
 return group;
}
const finish=(builder,name)=>unlit(builder.finish(name));
const basic=(geometry,color,options={})=>new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,...options}));
function strap(builder,a,b,width,color){
 const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),direction=end.clone().sub(start),rotation=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP,direction.clone().normalize()));
 builder.box('grip',start.add(end).multiplyScalar(.5).toArray(),[width,direction.length(),.018],color,[rotation.x,rotation.y,rotation.z]);
}
function makeFriend(){
 const root=new THREE.Group();root.name='suited-friend';
 const model=createPlayerSuitModel(),rig=model.rig;model.rotation.y=Math.PI;model.position.y=-.30;root.add(model);
 for(const leg of rig.legs){leg.upper.rotation.x=-.95;leg.lower.rotation.x=.95;}
 const resting=rig.arms[1];resting.upper.rotation.set(-.2,0,.1);resting.forearm.rotation.x=-1.05;
 model.updateMatrixWorld(true);
 const reaching=rig.arms[0],shoulder=reaching.upper.getWorldPosition(new THREE.Vector3()),upperLength=Math.abs(reaching.forearm.position.y);
 // Preserve the camera-local IK wrappers and their 0.37-metre tip contract.
 // The complete new glove sits inside that reach, rather than past the switch.
 const upper=new THREE.Group(),fore=new THREE.Group();upper.name='friend-upperarm';fore.name='friend-forearm';
 const handBottom=Math.min(...reaching.hand.children.filter(part=>part.isMesh).map(part=>part.geometry.boundingBox.min.y));
 const foreReach=Math.abs(reaching.hand.position.y)+Math.abs(handBottom);
 reaching.forearm.removeFromParent();reaching.upper.removeFromParent();
 reaching.upper.position.set(0,0,0);reaching.upper.rotation.set(0,Math.PI,0);upper.add(reaching.upper);
 reaching.forearm.position.set(0,0,0);reaching.forearm.rotation.set(0,Math.PI,0);reaching.forearm.scale.y=.37/foreReach;fore.add(reaching.forearm);
 root.add(upper,fore);unlit(root,{disposeMaterials:false});
 return{root,model,rig,head:rig.head,upper,fore,shoulder,upperLength,foreLength:.37};
}
function planetRegion(normal){
 const lat=normal.y,lon=Math.atan2(normal.z,normal.x),ellipse=(y,x,ry,rx)=>((lat-y)/ry)**2+(Math.atan2(Math.sin(lon-x),Math.cos(lon-x))/rx)**2<1;
 if(lat>.81+.018*Math.sin(lon*7))return'ice';
 const main=ellipse(.38,1.1,.44,.68),far=ellipse(-.2,-1.15,.45,.85),east=ellipse(.25,2.5,.28,.38);
 if(!main&&!far&&!east)return'ocean';
 if(east||main&&lat<.22&&lon<.95)return'sulfur';
 if(main&&lat>.23&&lat<.72)return'forest';
 return main&&lat>=.72?'ice':'land';
}
function planetColor(normal,target){
 const lat=normal.y,lon=Math.atan2(normal.z,normal.x),grain=.035*Math.sin(normal.x*73+normal.z*31)*Math.sin(lat*83-lon*19),region=planetRegion(normal);
 target.setHex({ice:0xe1f0ee,sulfur:0xbe7943,forest:0x724992,land:0x7097a6,ocean:0x154a72}[region]);
 const light=.34+.66*Math.max(0,-normal.x*.5+normal.y*.55+normal.z*.65);target.multiplyScalar(Math.max(.1,light+grain));return target;
}
function makePlanet(){
 const root=new THREE.Group();root.name='croba-planet-polar-descent';
 const sphere=new THREE.SphereGeometry(100,80,48),p=sphere.attributes.position,colors=new Float32Array(p.count*3),normal=new THREE.Vector3(),tint=new THREE.Color();
 for(let i=0;i<p.count;i++){normal.fromBufferAttribute(p,i).normalize();planetColor(normal,tint);colors.set([tint.r,tint.g,tint.b],i*3);}sphere.setAttribute('color',new THREE.BufferAttribute(colors,3));
 root.add(new THREE.Mesh(sphere,new THREE.MeshBasicMaterial({vertexColors:true})));
 root.add(basic(new THREE.SphereGeometry(101.1,48,28),0x82c8e6,{transparent:true,opacity:.115,side:THREE.BackSide,depthWrite:false}));
 const treeBuilder=new SupplyMeshBuilder();for(let layer=0;layer<3;layer++)treeBuilder.add('grip',new THREE.ConeGeometry(.48-layer*.09,.86,6),[0,.28+layer*.32,0],[1,1,1],[0,0,0],layer===2?0xa67ac0:0x69458b);
 const source=finish(treeBuilder,'planet-spruce-prototype'),prototype=source.children[0];source.remove(prototype);
 const trees=new THREE.InstancedMesh(prototype.geometry,prototype.material,224),mountains=new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,5),new THREE.MeshBasicMaterial({color:0xd9e9e6}),96);
 const vents=new THREE.InstancedMesh(new THREE.ConeGeometry(.9,1.1,7),new THREE.MeshBasicMaterial({color:0xc18449}),32),pose=new THREE.Object3D();let treeCount=0,mountainCount=0,ventCount=0;
 for(let row=0;row<14;row++)for(let col=0;col<16;col++){
  const lat=.30+row*.025,lon=.65+col*.065+Math.sin(row*7+col)*.008,y=lat,r=Math.sqrt(1-y*y);normal.set(Math.cos(lon)*r,y,Math.sin(lon)*r);
  pose.position.copy(normal).multiplyScalar(100.1);pose.quaternion.setFromUnitVectors(UP,normal);pose.scale.setScalar(.8+.25*Math.sin(row*4+col*9));pose.updateMatrix();trees.setMatrixAt(treeCount++,pose.matrix);
 }
 for(let i=0;i<96;i++){const y=.83+(i%8)*.020,lon=i*2.39996,r=Math.sqrt(1-y*y);normal.set(Math.cos(lon)*r,y,Math.sin(lon)*r);pose.position.copy(normal).multiplyScalar(100);pose.quaternion.setFromUnitVectors(UP,normal);pose.scale.set(.7+(i%4)*.3,1.2+(i%7)*.38,.9+(i%3)*.2);pose.position.addScaledVector(normal,pose.scale.y*.35);pose.updateMatrix();mountains.setMatrixAt(mountainCount++,pose.matrix);}
 for(let i=0;i<32;i++){const y=.04+(i%8)*.018,lon=.70+Math.floor(i/8)*.04,r=Math.sqrt(1-y*y);normal.set(Math.cos(lon)*r,y,Math.sin(lon)*r);pose.position.copy(normal).multiplyScalar(100.2);pose.quaternion.setFromUnitVectors(UP,normal);pose.scale.setScalar(1+(i%3)*.25);pose.updateMatrix();vents.setMatrixAt(ventCount++,pose.matrix);}
 let ocean=0;for(let i=0;i<2048;i++){const y=1-2*(i+.5)/2048,lon=i*2.399963,r=Math.sqrt(1-y*y);normal.set(Math.cos(lon)*r,y,Math.sin(lon)*r);if(planetRegion(normal)==='ocean')ocean++;}
 trees.count=treeCount;mountains.count=mountainCount;vents.count=ventCount;root.add(trees,mountains,vents);root.userData={purpleSpruceTrees:treeCount,polarMountains:mountainCount,sulfurFeatures:ventCount,oceanFraction:ocean/2048};return root;
}
function makeEnemy(){
 const b=new SupplyMeshBuilder();b.sphere('metal',[0,0,0],[2.5,.65,1.6],0x423c61);b.sphere('metal',[0,.25,.8],[.85,.55,.85],0x5b526e);
 for(const side of[-1,1]){b.link('metal',[side*.9,0,.2],[side*3.7,-.55,-.6],.28,0x262f49,.12);b.link('metal',[side*3.7,-.55,-.6],[side*2.6,-.30,1.7],.11,0x9e7695,.22);b.sphere('lens',[side*.8,.05,1.5],[.22,.16,.16],0xfa775d);}
 b.sphere('lens',[0,.45,1.46],[.48,.30,.12],0x122839);b.sphere('lens',[0,.49,1.58],[.12,.12,.06],0xf5c077);return finish(b,'enemy-alien-vessel');
}

/** Isolated scene graph only. The caller supplies its existing renderer and
 * frame clock; this class creates no context, animation loop, timers or lights. */
export class OpeningFlight{
 constructor({reducedMotion=false}={}){
  this.scene=new THREE.Scene();this.scene.background=new THREE.Color(0x020812);this.scene.name='opening-flight';
  this.camera=new THREE.PerspectiveCamera(65,16/9,.025,1800);this.scene.add(this.camera);this.reducedMotion=Boolean(reducedMotion);this.disposed=false;
  this.cockpit=createOpeningCockpit();this.scene.add(this.cockpit);this.friend=makeFriend();this.scene.add(this.friend.root);
  this.planet=makePlanet();this.scene.add(this.planet);this.enemy=makeEnemy();this.scene.add(this.enemy);
  this.sun=basic(new THREE.SphereGeometry(19,24,16),0xffe3ab);this.sun.name='opening-sun';this.sun.position.set(-30,85,-350);this.scene.add(this.sun);
  for(const [radius,opacity]of[[24,.08],[30,.035]]){const halo=basic(new THREE.CircleGeometry(radius,40),0xffd9a0,{transparent:true,opacity,depthWrite:false});halo.position.copy(this.sun.position);this.scene.add(halo);}
  const starPositions=new Float32Array(700*3);for(let i=0;i<700;i++){const y=1-2*(i+.5)/700,r=Math.sqrt(1-y*y),a=i*2.399963;starPositions.set([Math.cos(a)*r*850,y*850,Math.sin(a)*r*850],i*3);}const starGeometry=new THREE.BufferGeometry();starGeometry.setAttribute('position',new THREE.BufferAttribute(starPositions,3));this.scene.add(new THREE.Points(starGeometry,new THREE.PointsMaterial({color:0xa8cadf,size:1.2,sizeAttenuation:false})));
  const glassMaterial=new THREE.MeshBasicMaterial({color:0x7bd2e0,transparent:true,opacity:.075,side:THREE.DoubleSide,depthWrite:false});glassMaterial.forceSinglePass=true;
  this.leftGlass=new THREE.Mesh(new THREE.PlaneGeometry(3.95,1.76),glassMaterial);this.leftGlass.position.set(0,1.64,-2.61);this.leftGlass.rotation.x=-.10;this.scene.add(this.leftGlass);
  this.rightGlass=new THREE.Mesh(new THREE.PlaneGeometry(3.6,1.76),glassMaterial);this.rightGlass.position.set(2.06,1.64,-.55);this.rightGlass.rotation.y=Math.PI/2;this.scene.add(this.rightGlass);
  this.cloak=basic(new THREE.SphereGeometry(3.5,20,12),0x74d9ed,{transparent:true,opacity:.035,side:THREE.BackSide,depthWrite:false});this.cloak.position.set(0,1,0);this.scene.add(this.cloak);
  this.button=basic(new THREE.CylinderGeometry(.075,.085,.035,18),0x8ce5e8);this.button.position.set(1.22,.91,-1.03);this.scene.add(this.button);
  this.player=new THREE.Group();this.player.name='visible-seated-player-and-harness';this.camera.add(this.player);
  const suit=new SupplyMeshBuilder();suit.box('grip',[0,-.63,-.32],[.6,.46,.26],0x2c516d);for(const side of[-1,1])strap(suit,[side*.27,-.05,-.73],[side*.035,-.34,-.69],.045,0xb2b7a9);this.playerSuit=finish(suit,'seated-player-suit');this.player.add(this.playerSuit);
  const lap=new SupplyMeshBuilder();for(const side of[-1,1]){lap.sphere('grip',[side*.17,-.55,-.59],[.125,.12,.31],0x4a687d);lap.box('grip',[side*.17,-.54,-.84],[.22,.12,.18],0x738b96);lap.box('grip',[side*.44,-.35,-.62],[.08,.08,.50],0x405b6c);lap.link('grip',[side*.31,-.44,-.65],[side*.31,-.22,-.65],.023,0x233d50);lap.box('grip',[side*.31,-.44,-.65],[.13,.045,.14],0x75949f);}this.lap=finish(lap,'visible-pilot-lap-chair-and-controls');this.player.add(this.lap);
  this.hands=[-1,1].map(side=>{const hand=unlit(createExplorerHand({firstPerson:false}));hand.name=side<0?'player-left-glove':'player-right-glove';this.player.add(hand);return hand;});
  this.hands[0].scale.x=-1;
  this.sleeves=[-1,1].map(()=>{const mesh=basic(new THREE.CylinderGeometry(.063,.075,1,12),0x536f85);this.player.add(mesh);return mesh;});
  this.buckle=basic(new THREE.BoxGeometry(.13,.095,.035),0xd9b481);this.buckle.position.set(0,-.34,-.70);this.player.add(this.buckle);
  this.latch=basic(new THREE.BoxGeometry(.04,.025,.041),0xe09a6b);this.latch.position.set(0,-.34,-.724);this.player.add(this.latch);
  this.laser=new THREE.InstancedMesh(new THREE.CylinderGeometry(.035,.035,1,6),new THREE.MeshBasicMaterial({color:0xff8770}),1);this.laser.count=0;this.scene.add(this.laser);
  const shardGeometry=new THREE.BufferGeometry();shardGeometry.setAttribute('position',new THREE.Float32BufferAttribute([-.18,-.08,0,.18,-.1,0,.03,.22,0],3));shardGeometry.computeVertexNormals();
  const shardMaterial=new THREE.MeshBasicMaterial({color:0xb5dbe8,transparent:true,opacity:.63,side:THREE.DoubleSide});shardMaterial.forceSinglePass=true;
  this.shards=new THREE.InstancedMesh(shardGeometry,shardMaterial,12);this.shards.count=0;this.scene.add(this.shards);
  this.flames=new THREE.InstancedMesh(new THREE.ConeGeometry(.14,1,6),new THREE.MeshBasicMaterial({color:0xffa056,transparent:true,opacity:.82}),14);this.flames.count=0;this.scene.add(this.flames);
  this.smoke=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshBasicMaterial({color:0x34414c,transparent:true,opacity:.23,depthWrite:false}),10);this.smoke.count=0;this.scene.add(this.smoke);
  for(const mesh of[this.laser,this.shards,this.flames,this.smoke])mesh.frustumCulled=false;
  const sparksGeometry=new THREE.BufferGeometry();sparksGeometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(48*3),3));this.sparks=new THREE.Points(sparksGeometry,new THREE.PointsMaterial({color:0xffd197,size:.035,transparent:true,opacity:.85}));this.sparks.visible=false;this.scene.add(this.sparks);
  this.pose=new THREE.Object3D();this.a=new THREE.Vector3();this.b=new THREE.Vector3();this.delta=new THREE.Vector3();this.target=new THREE.Vector3();this.elbow=new THREE.Vector3();this.bend=new THREE.Vector3();this.lastState=null;this.update(0);
 }
 /** @param {number} seconds @param {{aspect?:number,reducedMotion?:boolean}} [options] */
 update(seconds,{aspect=16/9,reducedMotion=this.reducedMotion}={}){
  if(this.disposed)return this.lastState;const state=sampleOpeningFlight(seconds),t=state.seconds;this.lastState=state;this.reducedMotion=Boolean(reducedMotion);
  this.camera.aspect=Number.isFinite(aspect)&&aspect>0?aspect:16/9;this.camera.fov=this.camera.aspect<.8?76:65;this.camera.updateProjectionMatrix();
  const glance=between(t,6,8)*(1-between(t,11,13)),follow=between(t,20,21)*(1-between(t,23.5,25)),braceLook=between(t,24,25)*(1-between(t,28,29));
  const shake=this.reducedMotion?0:state.hit*.025+state.breach*(1-state.descent)*.006;
  this.camera.position.set(-.45+Math.sin(t*39)*shake,1.44+Math.sin(t*31)*shake,-.35);this.target.set(mix(.1,.77,glance),mix(1.45,1.07,glance)-braceLook*.7,mix(-9,-.6,glance));
  const lift=between(t,20,21),travel=between(t,20.7,24);
  this.friend.root.position.set(.78+travel*10,.15+lift*.40,-.45-travel*.65);this.friend.root.rotation.set(lift*.7,travel*.4,-travel*.9);this.friend.root.visible=t<24;
  this.friend.head.rotation.y=(1.65+glance*.08)*(1-between(t,11,14));
  const sideGlance=between(t,11.3,12.8)*(1-between(t,23.5,25));this.target.lerp(new THREE.Vector3(26,3,-12),sideGlance);
  if(follow>0){this.a.set(this.friend.root.position.x,clamp(this.friend.root.position.y+.8,1.4,1.7),this.friend.root.position.z);this.target.lerp(this.a,follow);}
  this.camera.lookAt(this.target);if(!this.reducedMotion)this.camera.rotation.z+=Math.sin(t*13)*shake*.22;
  this.a.copy(this.friend.shoulder);this.target.set(mix(.34,.44,state.press),mix(.65,.75,state.press),mix(.10,-.58,state.press));this.delta.subVectors(this.target,this.a);const length=Math.min(this.friend.upperLength+this.friend.foreLength-.005,this.delta.length());this.delta.normalize();
  const along=(this.friend.upperLength**2-this.friend.foreLength**2+length*length)/(2*Math.max(.001,length)),height=Math.sqrt(Math.max(0,this.friend.upperLength**2-along*along));
  this.bend.set(.8,-.2,.25).addScaledVector(this.delta,-this.bend.dot(this.delta)).normalize();this.elbow.copy(this.a).addScaledVector(this.delta,along).addScaledVector(this.bend,height);
  this.friend.upper.position.copy(this.a);this.friend.upper.quaternion.setFromUnitVectors(UP.clone().negate(),this.elbow.clone().sub(this.a).normalize());
  this.friend.fore.position.copy(this.elbow);this.friend.fore.quaternion.setFromUnitVectors(UP.clone().negate(),this.target.clone().sub(this.elbow).normalize());
  this.button.position.y=.91-state.press*.018;this.button.material.color.setHex(state.cloak>.5?0x8ce5e8:0xf08b62);this.rightGlass.visible=state.breach<.4;
  this.cloak.visible=state.cloak>0;this.cloak.material.opacity=.035*state.cloak;
  const passing=between(t,0,29);this.planet.position.set(mix(mix(-145,-260,passing),0,state.descent),mix(-46,-113,state.descent),mix(mix(-235,-80,passing),-122,state.descent));this.planet.scale.setScalar(mix(1.1,1.32,state.descent));this.planet.rotation.set(-.06*state.descent,1.7+.002*t,.10*(1-state.descent));
  this.enemy.visible=state.enemy>0&&t<31;this.enemy.position.set(mix(42,26,state.enemy),3+Math.sin(t*.4)*.3,-12);this.enemy.rotation.set(.12,-1.1,.1);
  const grip=state.brace*(1-between(t,28.4,29.4));this.playerSuit.visible=t>=24&&t<29.4;this.buckle.visible=this.latch.visible=this.playerSuit.visible;
  for(let i=0;i<2;i++){
   const side=i?1:-1,hand=this.hands[i];hand.position.set(mix(side*.31,side<0?-.13:.035,grip),mix(-.29,side<0?-.13:-.31,grip),mix(-.65,-.69,grip));hand.rotation.set(-.15,grip*side*.32,side<0?.38:-.38+grip*.8);
   this.a.set(side*.48,-.53,-.24);this.b.copy(hand.position);this.delta.subVectors(this.b,this.a);this.sleeves[i].position.copy(this.a).add(this.b).multiplyScalar(.5);this.sleeves[i].quaternion.setFromUnitVectors(UP,this.delta.clone().normalize());this.sleeves[i].scale.set(1,this.delta.length(),1);
  }
  this.latch.material.color.setHex(state.latch>.8?0x9fe9d5:0xe09a6b);this.buckle.position.x=.03*(1-state.latch);
  const shot=SHOTS.find(at=>t>=at&&t<=at+(this.reducedMotion?.34:.18));this.laser.count=shot===undefined?0:1;
  if(this.laser.count){this.a.copy(this.enemy.position).add(new THREE.Vector3(0,0,1.6).applyQuaternion(this.enemy.quaternion));this.b.set(2.06,1.6,-.55);this.delta.subVectors(this.b,this.a);this.pose.position.copy(this.a).add(this.b).multiplyScalar(.5);this.pose.quaternion.setFromUnitVectors(UP,this.delta.clone().normalize());this.pose.scale.set(1,this.delta.length(),1);this.pose.updateMatrix();this.laser.setMatrixAt(0,this.pose.matrix);this.laser.instanceMatrix.needsUpdate=true;}
  this.shards.count=t>=20&&t<26?12:0;for(let i=0;i<this.shards.count;i++){const age=t-20;this.pose.position.set(2.06+age*(1+i*.13),1.6+Math.cos(i*5)*(.2+age*.4),-.55+Math.sin(i*7)*(.2+age*.55));this.pose.rotation.set(age+i,age*.5+i,i);this.pose.scale.setScalar(.5+(i%3)*.2);this.pose.updateMatrix();this.shards.setMatrixAt(i,this.pose.matrix);}if(this.shards.count)this.shards.instanceMatrix.needsUpdate=true;
  const burn=between(t,17.5,21);this.flames.count=burn>0?14:0;this.smoke.count=burn>0?10:0;this.sparks.visible=burn>0;
  for(let i=0;i<this.flames.count;i++){this.pose.position.set(-1.7+(i%7)*.43,.9+Math.sin(i*9)*.06,-1.55-Math.floor(i/7)*.25);this.pose.rotation.set(.2,0,.2*Math.sin(t*4+i));this.pose.scale.set(.7,.18+burn*(.25+.15*Math.sin((this.reducedMotion?0:t)*6+i)),.7);this.pose.updateMatrix();this.flames.setMatrixAt(i,this.pose.matrix);}if(this.flames.count)this.flames.instanceMatrix.needsUpdate=true;
  for(let i=0;i<this.smoke.count;i++){const rise=(t*.12+i*.13)%1;this.pose.position.set(-1.4+(i%5)*.62,1.1+rise*1.2,-1.7+rise*.5);this.pose.rotation.set(0,t*.1+i,0);this.pose.scale.setScalar(.12+rise*.3);this.pose.updateMatrix();this.smoke.setMatrixAt(i,this.pose.matrix);}if(this.smoke.count)this.smoke.instanceMatrix.needsUpdate=true;
  const spark=this.sparks.geometry.attributes.position;for(let i=0;i<48;i++){const age=(t*.7+i*.137)%1;spark.setXYZ(i,-1.4+(i%9)*.32+Math.sin(i*8)*age*.4,.9+Math.sin(age*Math.PI)*.7,-1.5+age*.8);}spark.needsUpdate=true;
  this.scene.updateMatrixWorld(true);return state;
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;this.cockpit.dispose();const geometry=new Set(),materials=new Set();
  this.scene.traverse(object=>{if(object.geometry)geometry.add(object.geometry);for(const material of Array.isArray(object.material)?object.material:object.material?[object.material]:[])materials.add(material);if(object.isInstancedMesh)object.dispose();});
  geometry.forEach(value=>value.dispose());materials.forEach(value=>value.dispose());
  // The new pilot gloves also own albedo/normal maps. Their posed geometry
  // and converted materials were released above; empty them before the owned
  // glove disposer releases its texture set without disposing meshes twice.
  for(const hand of this.hands){hand.clear();hand.dispose();}
  // Scene traversal owns the posed meshes and replacement unlit materials.
  // Clear them before the model releases its retained source materials/maps.
  this.friend.model.clear();this.friend.model.dispose();this.scene.clear();
 }
}
