import {batchSuitParts} from './suit-geometry.js';
import {createCreatureSurfaceMaps,applyCreatureSurface} from './creature-materials.js';
import * as THREE from './vendor/three.module.js';
import {sharedBitePose} from './shared-bite-pose.js';
import {PLAYER_SUIT_PALETTE as PALETTE,applyPlayerSuitWear} from './player-suit-model.js';

/** Small bevelled ceramic panels keep chest, shin and glove transitions soft. */
function suitPlate(width,height,depth,radius=.014,notch=null){
 const r=Math.min(radius,width*.25,height*.25),x=-width/2,y=-height/2,shape=new THREE.Shape();
 shape.moveTo(x+r,y);
 if(notch==='knee'){shape.lineTo(x+width*.58,y);shape.lineTo(x+width*.62,y+.018);shape.lineTo(x+width*.76,y+.006);shape.lineTo(x+width*.79,y);}
 shape.lineTo(x+width-r,y);shape.quadraticCurveTo(x+width,y,x+width,y+r);
 shape.lineTo(x+width,y+height-r);shape.quadraticCurveTo(x+width,y+height,x+width-r,y+height);
 shape.lineTo(x+r,y+height);shape.quadraticCurveTo(x,y+height,x,y+height-r);
 if(notch==='chest'){shape.lineTo(x,y+height*.72);shape.lineTo(x+.018,y+height*.59);shape.lineTo(x+.004,y+height*.43);shape.lineTo(x,y+height*.41);}
 shape.lineTo(x,y+r);shape.quadraticCurveTo(x,y,x+r,y);
 return new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.003,bevelThickness:.003,curveSegments:3}).translate(0,0,-depth/2);
}
const tagged=(geometry,name,region)=>{geometry.userData.suitFeature=name;if(region)geometry.userData.suitWearRegion=region;return geometry;};
function batchCapturePart(group,keep=new Set()){
 const records=new Map();
 for(const mesh of group.children){
  if(!mesh.isMesh||keep.has(mesh))continue;
  let record=records.get(mesh.material);if(!record){record={count:0,features:[]};records.set(mesh.material,record);}
  const count=mesh.geometry.index?.count??mesh.geometry.attributes.position.count;
  if(mesh.geometry.userData.suitFeature){mesh.updateMatrix();record.features.push({name:mesh.geometry.userData.suitFeature,start:record.count,count,matrix:mesh.matrix.toArray(),wear:mesh.geometry.userData.suitWear});}
  record.count+=count;
 }
 batchSuitParts(group,keep);
 for(const mesh of group.children)if(mesh.isMesh&&records.has(mesh.material))mesh.userData.features=records.get(mesh.material).features;
}
function ribbon(points,width){
 const positions=[],uv=[],indices=[];
 points.forEach(([x,y],i)=>{const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],length=Math.hypot(b[0]-a[0],b[1]-a[1])||1,nx=-(b[1]-a[1])/length*width/2,ny=(b[0]-a[0])/length*width/2;positions.push(x+nx,y+ny,0,x-nx,y-ny,0);uv.push(i/(points.length-1),0,i/(points.length-1),1);if(i){const n=i*2;indices.push(n-2,n-1,n,n-1,n+1,n);}});
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}
const scratchStrokes=Object.freeze({
 chest:[[[-.43,-.23],[-.16,-.02],[.24,.21]],[[-.25,-.28],[-.10,-.18],[.12,.01]]],
 'left-shoulder':[[[-.3,.28],[-.13,.05],[.21,-.19]]],
 'right-knee':[[[-.23,.31],[-.10,.05],[.19,-.24]]],
 'left-shin':[[[-.29,.34],[-.04,.02],[.18,-.34]],[[-.12,.33],[.07,.08],[.26,-.13]]],
 'right-boot':[[[-.31,-.23],[-.06,.02],[.24,.19]]],
});
function armorTint(geometry,color){
 const base=new THREE.Color(color),position=geometry.getAttribute('position'),colors=new Float32Array(position.count*3);
 for(let i=0;i<position.count;i++){
  const shade=.96+.035*Math.sin(position.getX(i)*113+position.getY(i)*97+position.getZ(i)*71);
  colors[i*3]=base.r*shade;colors[i*3+1]=base.g*shade;colors[i*3+2]=base.b*shade;
 }
 geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));return geometry;
}
function refineWearPlate(geometry){
 const source=geometry.index?geometry.toNonIndexed():geometry.clone(),result=new THREE.BufferGeometry(),corners=[[[1,0,0],[.5,.5,0],[.5,0,.5]],[[.5,.5,0],[0,1,0],[0,.5,.5]],[[.5,0,.5],[0,.5,.5],[0,0,1]],[[.5,.5,0],[0,.5,.5],[.5,0,.5]]];
 for(const [name,attribute]of Object.entries(source.attributes)){
  const output=[];
  for(let i=0;i<attribute.count;i+=3)for(const triangle of corners)for(const weights of triangle)for(let k=0;k<attribute.itemSize;k++){
   let value=0;for(let j=0;j<3;j++)value+=attribute.array[(i+j)*attribute.itemSize+k]*weights[j];output.push(value);
  }
  result.setAttribute(name,new THREE.Float32BufferAttribute(output,attribute.itemSize));
 }
 result.userData={...geometry.userData};source.dispose();geometry.dispose();return result;
}

/** Reusable first-person suit legs. The beak occludes the boots as they are
 * pulled forward; there are no blood, wound or exposed-anatomy meshes. */
export class SharedFeedingSuit extends THREE.Group {
 constructor(){
  super();this.name='shared-feeding-suit';this.visible=false;this.disposed=false;
  this.surfaceMaps=createCreatureSurfaceMaps('suit-fabric',128);
  const fabric=new THREE.MeshStandardMaterial({name:'woven-fabric',color:PALETTE.fabric,vertexColors:true,roughness:.86,fog:false});
  applyCreatureSurface(fabric,this.surfaceMaps,.24);
  const seal=new THREE.MeshStandardMaterial({name:'rubber-seals',color:PALETTE.seal,roughness:.82,fog:false});
  const panel=new THREE.MeshStandardMaterial({name:'pressure-ceramic-armor',color:0xffffff,vertexColors:true,roughness:.54,metalness:.12,fog:false});
  // First-person suit geometry stays readable inside the surrounding mouth shell.
  for(const material of [fabric,seal,panel]){material.depthTest=false;material.depthWrite=false;}
  this.legs=[];this.cutCaps=[];this.upperLegs=[];
  const instrument=new THREE.MeshStandardMaterial({name:'chest-instruments',color:PALETTE.light,emissive:0x14383f,roughness:.42,fog:false,depthTest:false,depthWrite:false});
  const segment=(group,geometry,material,x,y,z,rotation=0,color=PALETTE.armor)=>{
   if(material===panel)armorTint(geometry,color);
   if(['chest','left-shin'].includes(geometry.userData.suitWearRegion))geometry=refineWearPlate(geometry);
   if(geometry.userData.suitWearRegion)applyPlayerSuitWear(geometry,{region:geometry.userData.suitWearRegion});
   const mesh=new THREE.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.rotation.x=rotation;mesh.frustumCulled=false;mesh.renderOrder=20;group.add(mesh);
   return mesh;
  };
  const scratches=(group,region,width,height,depth,x,y,z,rotation=0)=>{
   for(const stroke of scratchStrokes[region]){
    const points=stroke.map(([u,v])=>[u*width,v*height]);
    for(const [thickness,tint,lift]of[[.0037,0xb7c2c4,.0002],[.0015,0x354b55,.00045]]){
     const geometry=tagged(ribbon(points,thickness),region+'-abrasion');geometry.translate(0,0,depth/2+.003+lift);
     segment(group,geometry,panel,x,y,z,rotation,tint);
    }
   }
  };
  this.torso=new THREE.Group();this.torso.name='first-person-suit-torso-and-arms';this.add(this.torso);
  segment(this.torso,new THREE.SphereGeometry(1,20,14).scale(.265,.245,.155),fabric,0,-.49,-.53,-.25);
  segment(this.torso,new THREE.BoxGeometry(.235,.16,.035),seal,0,-.38,-.685,-.25);
  segment(this.torso,tagged(suitPlate(.195,.115,.038,.014,'chest'),'chipped-chest-cover'),panel,0,-.38,-.71,-.25);
  segment(this.torso,new THREE.BoxGeometry(.12,.043,.009),instrument,-.016,-.36,-.736,-.25);
  for(let i=0;i<3;i++)segment(this.torso,new THREE.BoxGeometry(.017,.014,.010),seal,-.045+i*.03,-.41,-.724,-.25);
  for(const side of [-1,1]){
   const path=new THREE.CatmullRomCurve3([new THREE.Vector3(side*.16,-.27,-.55),new THREE.Vector3(side*.17,-.42,-.69),new THREE.Vector3(side*.16,-.61,-.68)]);
   segment(this.torso,new THREE.TubeGeometry(path,12,.018,6,false),seal,0,0,0);
   segment(this.torso,suitPlate(.065,.05,.024),panel,side*.17,-.48,-.716,-.25,PALETTE.copper);
   const chest=segment(this.torso,tagged(suitPlate(.14,.16,.022,.025),side===1?'chest-armor':'intact-chest-armor',side===1?'chest':null),panel,side*.13,-.42,-.678,-.25);
   chest.rotation.z=side*-.12;
   if(side===1){const before=this.torso.children.length;scratches(this.torso,'chest',.14,.16,.022,side*.13,-.42,-.678,-.25);for(const mesh of this.torso.children.slice(before))mesh.rotation.z=side*-.12;}
  }
  // An actual ragged hole in the outer cloth, backed by an unbroken navy liner.
  const cover=new THREE.Shape();cover.moveTo(-.065,-.044);cover.lineTo(.065,-.044);cover.lineTo(.065,.044);cover.lineTo(-.065,.044);cover.closePath();
  const tear=new THREE.Path(),tearPoints=[[-.047,-.008],[-.033,.013],[-.021,.006],[-.005,.018],[.011,.008],[.033,.013],[.044,-.002],[.028,-.014],[.007,-.009],[-.011,-.017],[-.027,-.008],[-.038,-.019]];
  tearPoints.forEach(([x,y],i)=>i?tear.lineTo(x,y):tear.moveTo(x,y));tear.closePath();cover.holes.push(tear);
  const liner=tagged(new THREE.PlaneGeometry(.116,.073),'sealed-capture-liner'),color=new THREE.Color(PALETTE.navy),base=new THREE.Color(PALETTE.fabric),colors=new Float32Array(liner.attributes.position.count*3);
  for(let i=0;i<liner.attributes.position.count;i++){colors[i*3]=color.r/base.r;colors[i*3+1]=color.g/base.g;colors[i*3+2]=color.b/base.b;}
  liner.setAttribute('color',new THREE.BufferAttribute(colors,3));segment(this.torso,liner,fabric,-.025,-.565,-.681,-.25);
  segment(this.torso,tagged(new THREE.ExtrudeGeometry(cover,{depth:.002,bevelEnabled:false,steps:1,curveSegments:1}),'torn-capture-outer-cover'),fabric,-.025,-.565,-.677,-.25);
  for(let i=0;i<5;i++){
   const geometry=tagged(ribbon([[-.055+i*.020,-.034],[-.05+i*.020,-.021]],.002),'capture-repair-stitch');geometry.translate(0,0,.005);
   segment(this.torso,geometry,panel,-.025,-.565,-.677,-.25,PALETTE.darkMetal);
  }
  segment(this.torso,new THREE.BoxGeometry(.52,.075,.26),seal,0,-.65,-.61,-.25);
  const limb=(a,b,radius)=>{
   const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),delta=end.clone().sub(start);
   const mesh=new THREE.Mesh(new THREE.CapsuleGeometry(radius,Math.max(.01,delta.length()-radius*2),4,12),fabric);
   mesh.position.copy(start).add(end).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
   mesh.renderOrder=20;mesh.frustumCulled=false;this.torso.add(mesh);
  };
  for(const side of [-1,1]){
   limb([side*.29,-.30,-.5],[side*.43,-.45,-.8],.085);
   limb([side*.43,-.45,-.8],[side*.34,-.32,-1.15],.073);
   const shoulder=segment(this.torso,tagged(new THREE.SphereGeometry(1,14,10).scale(.095,.075,.106),side===1?'left-shoulder-armor':'intact-shoulder-armor',side===1?'left-shoulder':null),panel,side*.295,-.30,-.515,0,PALETTE.navy);
   shoulder.rotation.z=side*.15;
   segment(this.torso,new THREE.SphereGeometry(1,12,8).scale(.10,.085,.09),seal,side*.43,-.45,-.8);
   segment(this.torso,new THREE.TorusGeometry(.078,.015,5,14),panel,side*.35,-.34,-1.08,.35,PALETTE.copper);
   segment(this.torso,suitPlate(.096,.14,.018,.02),panel,side*.373,-.33,-.985,-1.12);
   segment(this.torso,new THREE.SphereGeometry(1,12,8).scale(.069,.053,.102),seal,side*.34,-.32,-1.19,-.15);
   for(let finger=0;finger<4;finger++){
    const x=side*.34+(finger-1.5)*.027;
    segment(this.torso,new THREE.CapsuleGeometry(.016,.065-finger*.005,3,6),seal,x,-.31,-1.295,-1.35);
    segment(this.torso,new THREE.SphereGeometry(1,8,6).scale(.019,.012,.022),panel,x,-.285,-1.258,0,PALETTE.navy);
   }
   segment(this.torso,new THREE.CapsuleGeometry(.021,.055,3,6),seal,side*.26,-.34,-1.21,-.65);
   segment(this.torso,suitPlate(.086,.055,.022),panel,side*.34,-.27,-1.16,-1.3);
   for(let fold=0;fold<3;fold++)segment(this.torso,new THREE.TorusGeometry(.079-fold*.002,.006,4,12),seal,side*(.35+fold*.006),-.34-fold*.006,-1.07+fold*.027,.35);
  }
  for(const side of [-1,1]){
   const leg=new THREE.Group();leg.position.x=side*.18;this.add(leg);this.legs.push(leg);
   const upper=new THREE.Group();upper.position.x=side*.18;this.add(upper);this.upperLegs.push(upper);
   segment(upper,new THREE.CylinderGeometry(.105,.105,.22,12),fabric,0,-.76,-.64,-1.15);
   segment(upper,suitPlate(.14,.11,.018,.02),panel,0,-.80,-.71,-1.12);
   segment(leg,new THREE.CylinderGeometry(.105,.105,.47,14),fabric,0,-.62,-.93,-1.15);
   const cap=new THREE.Mesh(new THREE.CircleGeometry(.103,12),seal);
   cap.position.set(0,-.71,-.72);cap.rotation.x=.42;
   cap.renderOrder=20;leg.add(cap);this.cutCaps.push(cap);
   segment(leg,new THREE.SphereGeometry(1,14,10).scale(.113,.105,.13),seal,0,-.53,-1.14);
   segment(leg,tagged(suitPlate(.17,.13,.025,.025,side===-1?'knee':null),side===-1?'right-knee-armor':'intact-knee-armor',side===-1?'right-knee':null),panel,0,-.447,-1.15,-1.12);
   if(side===-1)scratches(leg,'right-knee',.17,.13,.025,0,-.447,-1.15,-1.12);
   segment(leg,new THREE.CapsuleGeometry(.087,.37,4,12),fabric,0,-.40,-1.4,-1.2);
   segment(leg,tagged(suitPlate(.14,.24,.028,.025),side===1?'left-shin-armor':'intact-shin-armor',side===1?'left-shin':null),panel,0,-.29,-1.37,-1.15);
   if(side===1)scratches(leg,'left-shin',.14,.24,.028,0,-.29,-1.37,-1.15);
   segment(leg,suitPlate(.042,.25,.012),panel,side*.071,-.40,-1.39,-1.15,PALETTE.navy);
   segment(leg,new THREE.SphereGeometry(1,14,10).scale(.102,.092,.19),seal,0,-.25,-1.74);
   segment(leg,new THREE.BoxGeometry(.21,.028,.35),seal,0,-.34,-1.74);
   segment(leg,tagged(new THREE.SphereGeometry(1,14,8).scale(.10,.047,.145),side===-1?'right-boot-armor':'intact-boot-armor',side===-1?'right-boot':null),panel,0,-.208,-1.77,-.08);
   segment(leg,new THREE.TorusGeometry(.09,.012,5,14),panel,0,-.28,-1.58,.4,PALETTE.copper);
   for(let tread=0;tread<5;tread++)segment(leg,new THREE.BoxGeometry(.205,.016,.024),panel,0,-.356,-1.61-tread*.06,0,PALETTE.navy);
   segment(leg,new THREE.TorusGeometry(.106,.009,5,14),seal,0,-.67,-.83,.42);
   for(let fold=0;fold<4;fold++){
    segment(leg,new THREE.TorusGeometry(.09,.006,4,12),seal,0,-.38-fold*.01,-1.49+fold*.025,.42);
    segment(leg,new THREE.TorusGeometry(.108,.006,4,12),seal,0,-.55-fold*.012,-1.06+fold*.025,.42);
   }
   segment(leg,new THREE.BoxGeometry(.035,.21,.014),seal,.071,-.43,-1.385,-.4);
  }
  batchCapturePart(this.torso);
  for(const upper of this.upperLegs)batchCapturePart(upper);
  for(const leg of this.legs)batchCapturePart(leg,new Set(this.cutCaps));
  const legMaterials=new Map([fabric,seal,panel].map(material=>[material,material.clone()]));
  this.legMaterials=[...legMaterials.values()];
  for(const leg of this.legs)leg.traverse(mesh=>{if(mesh.material)mesh.material=legMaterials.get(mesh.material);});
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;
  const geometries=new Set(),materials=new Set();this.traverse(mesh=>{if(mesh.geometry)geometries.add(mesh.geometry);if(mesh.material)materials.add(mesh.material);});
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());this.surfaceMaps.dispose();this.clear();
 }
 update(encounter,camera){
  if(this.disposed)return;
  this.visible=Boolean((encounter?.partnerId||encounter?.legsEaten||encounter?.sharedFinish)
   &&['grabbed','observing','to-mouth','striking','shared-bite','handoff','eating'].includes(encounter.phase));
  if(!this.visible)return;
  this.position.copy(camera.position);this.quaternion.copy(camera.quaternion);
  const progress=encounter.phase==='shared-bite'?Math.max(0,Math.min(1,encounter.progress)):0;
  const pose=sharedBitePose(progress);
  for(const material of this.legMaterials){material.depthTest=pose.detached;material.depthWrite=pose.detached;}
  this.legs.forEach((leg,index)=>{
   leg.visible=!encounter.legsEaten&&pose.pull<.99;
   leg.traverse(mesh=>{if(mesh.isMesh)mesh.renderOrder=pose.detached?0:20;});
   // Keep the severed legs rigid: translate and roll into the beak, never shrink.
   leg.position.x=(index?1:-1)*.18*(1-pose.pull*.7);
   leg.position.z=-pose.present*.45-pose.pull*6;leg.position.y=pose.present*.16+pose.pull*.48;
   leg.rotation.z=pose.detached?(index?1:-1)*pose.pull*.16:0;
   leg.scale.set(1,1,1);this.cutCaps[index].visible=pose.detached;
   const upper=this.upperLegs[index];upper.position.z=-pose.present*.45;
   upper.position.y=pose.present*.16;upper.visible=true;
  });
 }
}
