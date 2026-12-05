import * as THREE from './vendor/three.module.js';

const TILE=256,COLUMNS=4,ROWS=2;
const P={navy:0x233d50,dark:0x111f2a,cream:0xc2c8c0,metal:0x7f9199,rubber:0x1b2b35,copper:0xaf7950,thread:0x7c9aa4};
const FONT={
 A:['01110','10001','10001','11111','10001','10001','10001'],B:['11110','10001','10001','11110','10001','10001','11110'],C:['01111','10000','10000','10000','10000','10000','01111'],D:['11110','10001','10001','10001','10001','10001','11110'],
 E:['11111','10000','10000','11110','10000','10000','11111'],F:['11111','10000','10000','11110','10000','10000','10000'],G:['01111','10000','10000','10111','10001','10001','01111'],H:['10001','10001','10001','11111','10001','10001','10001'],
 I:['11111','00100','00100','00100','00100','00100','11111'],J:['00111','00010','00010','00010','00010','10010','01100'],K:['10001','10010','10100','11000','10100','10010','10001'],L:['10000','10000','10000','10000','10000','10000','11111'],
 M:['10001','11011','10101','10101','10001','10001','10001'],N:['10001','11001','11001','10101','10011','10011','10001'],O:['01110','10001','10001','10001','10001','10001','01110'],P:['11110','10001','10001','11110','10000','10000','10000'],
 Q:['01110','10001','10001','10001','10101','10010','01101'],R:['11110','10001','10001','11110','10100','10010','10001'],S:['01111','10000','10000','01110','00001','00001','11110'],T:['11111','00100','00100','00100','00100','00100','00100'],
 U:['10001','10001','10001','10001','10001','10001','01110'],V:['10001','10001','10001','10001','10001','01010','00100'],W:['10001','10001','10001','10101','10101','10101','01010'],X:['10001','10001','01010','00100','01010','10001','10001'],Y:['10001','10001','01010','00100','00100','00100','00100'],Z:['11111','00001','00010','00100','01000','10000','11111'],
 '0':['01110','10001','10011','10101','11001','10001','01110'],'1':['00100','01100','00100','00100','00100','00100','01110'],'2':['01110','10001','00001','00010','00100','01000','11111'],'3':['11110','00001','00001','01110','00001','00001','11110'],
 '4':['00010','00110','01010','10010','11111','00010','00010'],'5':['11111','10000','10000','11110','00001','00001','11110'],'6':['01110','10000','10000','11110','10001','10001','01110'],'7':['11111','00001','00010','00100','01000','01000','01000'],'8':['01110','10001','10001','01110','10001','10001','01110'],'9':['01110','10001','10001','01111','00001','00001','01110'],
 '/':['00001','00010','00010','00100','01000','01000','10000'],'-':['00000','00000','00000','11111','00000','00000','00000'],'.':['00000','00000','00000','00000','00000','00110','00110'],
};

/** Fixed cockpit graphics and material grain, generated once without a canvas,
 * network request or animation-time texture upload. Text is actual pixel glyphs. */
export function createOpeningCockpitAtlas(){
 const width=TILE*COLUMNS,height=TILE*ROWS,data=new Uint8Array(width*height*4);
 const put=(tile,x,y,color)=>{
  x=Math.round(x);y=Math.round(y);if(x<0||x>=TILE||y<0||y>=TILE)return;
  const at=((Math.floor(tile/COLUMNS)*TILE+TILE-1-y)*width+(tile%COLUMNS)*TILE+x)*4;
  data[at]=color>>>16&255;data[at+1]=color>>>8&255;data[at+2]=color&255;data[at+3]=255;
 };
 const rect=(tile,x,y,w,h,color)=>{for(let row=Math.max(0,y);row<Math.min(TILE,y+h);row++)for(let col=Math.max(0,x);col<Math.min(TILE,x+w);col++)put(tile,col,row,color);};
 const line=(tile,x0,y0,x1,y1,color,thickness=1)=>{
  const steps=Math.max(1,Math.ceil(Math.hypot(x1-x0,y1-y0)));for(let i=0;i<=steps;i++)rect(tile,Math.round(x0+(x1-x0)*i/steps),Math.round(y0+(y1-y0)*i/steps),thickness,thickness,color);
 };
 const text=(tile,value,x,y,scale=2,color=0x9ed2da)=>{
  for(const char of value){const glyph=FONT[char];if(glyph)for(let row=0;row<7;row++)for(let col=0;col<5;col++)if(glyph[row][col]==='1')rect(tile,x+col*scale,y+row*scale,scale,scale,color);x+=6*scale;}
 };
 for(let tile=0;tile<8;tile++)for(let y=0;y<TILE;y++)for(let x=0;x<TILE;x++){
  if(tile>=4){put(tile,x,y,0x07121d);continue;}
  const hash=(Math.imul(x+31,374761393)^Math.imul(y+71,668265263))>>>0,grain=(hash%13)-6;
  let tone=tile===0?226+grain:tile===1?211+grain+(y%3===0?8:0):tile===2?207+grain+((x%4<2)===(y%4<2)?10:-10):220+grain-((x+y)%23<3?30:0);
  if(tile<2&&((x*7+y*13)%293===0))tone-=30;
  tone=Math.max(0,Math.min(255,tone));put(tile,x,y,(tone<<16)|(tone<<8)|tone);
 }
 const cyan=0x68b4c6,dim=0x244a5c,white=0xb9d8db,copper=0xd49b66;
 for(const tile of[4,5,6]){rect(tile,12,10,232,28,0x183140);line(tile,12,43,243,43,cyan);text(tile,tile===4?'NAV / CROBA':tile===5?'FLIGHT':'SYSTEMS',22,17,2,white);}
 for(const radius of[28,54,80])for(let i=0;i<360;i++){const a=i/180*Math.PI;put(4,128+Math.cos(a)*radius,140+Math.sin(a)*radius,dim);}
 line(4,43,140,213,140,dim);line(4,128,55,128,225,dim);line(4,128,140,188,86,cyan);
 for(const [x,y]of[[102,111],[158,169],[183,90]]){rect(4,x-2,y-2,5,5,copper);line(4,x-5,y+7,x+5,y+7,cyan);}
 text(4,'PASSIVE',85,230,2,0x83bdad);text(4,'74 N',17,54,1,white);text(4,'018 E',202,54,1,white);
 for(let y=59;y<218;y++)for(let x=49;x<208;x++)if((x-128)**2+(y-138)**2<78**2)put(5,x,y,y<136?0x173e58:0x604e46);
 line(5,55,136,201,136,white,2);
 for(let row=0;row<5;row++){const y=94+row*21,w=row===2?72:22;line(5,128-w,y,128+w,y,white);}
 line(5,108,140,120,146,copper,2);line(5,120,146,128,139,copper,2);line(5,128,139,136,146,copper,2);line(5,136,146,148,140,copper,2);
 text(5,'CRUISE',92,229,2,white);text(5,'080',17,132,1,white);text(5,'120',216,132,1,white);
 for(const [i,label]of['PWR','O2','SHLD','FUEL'].entries()){
  const y=65+i*39;text(6,label,19,y,2,white);rect(6,84,y+1,150,12,dim);rect(6,86,y+3,Math.round([.92,.98,.82,.68][i]*144),8,i===3?copper:cyan);
  for(let tick=0;tick<6;tick++)line(6,87+tick*28,y+15,87+tick*28,y+19,dim);
 }
 text(6,'LIFE SUPPORT OK',35,230,2,0x83bdad);
 for(const [i,label]of['FLIGHT','CLOAK','AIR','AUX'].entries()){
  rect(7,8,i*64+8,240,45,0x172b38);line(7,12,i*64+9,243,i*64+9,dim);text(7,label,20,i*64+22,3,white);
 }
 const map=new THREE.DataTexture(data,width,height,THREE.RGBAFormat);map.name='opening-cockpit-materials-and-instruments';map.colorSpace=THREE.SRGBColorSpace;
 map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;
 map.userData={tileSize:TILE,columns:COLUMNS,rows:ROWS,navigation:4,horizon:5,systems:6,labels:7};
 let disposed=false;return{map,textures:[map],dispose(){if(disposed)return;disposed=true;map.dispose();}};
}

function roundedBox(width,height,depth,radius=.02){
 const geometry=new THREE.BoxGeometry(width,height,depth,4,4,2),position=geometry.attributes.position,normal=geometry.attributes.normal;
 const r=Math.min(radius,width*.45,height*.45,depth*.45),point=new THREE.Vector3(),inner=new THREE.Vector3(),direction=new THREE.Vector3();
 for(let i=0;i<position.count;i++){
  point.fromBufferAttribute(position,i);inner.set(Math.max(-width/2+r,Math.min(width/2-r,point.x)),Math.max(-height/2+r,Math.min(height/2-r,point.y)),Math.max(-depth/2+r,Math.min(depth/2-r,point.z)));
  direction.copy(point).sub(inner).normalize();point.copy(inner).addScaledVector(direction,r);position.setXYZ(i,point.x,point.y,point.z);normal.setXYZ(i,direction.x,direction.y,direction.z);
 }
 return geometry;
}

function dashboard(){
 const profile=[[.46,-2.17],[.61,-2.23],[.72,-2.23],[.81,-2.10],[.82,-1.87],[.795,-1.45],[.74,-1.20],[.65,-1.12],[.52,-1.17],[.43,-1.32]],xs=[-2,-1.7,-.9,0,.9,1.7,2],positions=[],uv=[],indices=[];
 for(const x of xs)for(let i=0;i<profile.length;i++){const [y,z]=profile[i];positions.push(x,y+.018*Math.cos(x*1.1),z);uv.push((x+2)/4,i/(profile.length-1));}
 for(let row=0;row<xs.length-1;row++)for(let i=0;i<profile.length;i++){
  const a=row*profile.length+i,b=row*profile.length+(i+1)%profile.length,c=a+profile.length,d=b+profile.length;indices.push(a,b,c,b,d,c);
 }
 for(const row of[0,xs.length-1])for(let i=1;i<profile.length-1;i++){const a=row*profile.length;if(row===0)indices.push(a,a+i+1,a+i);else indices.push(a,a+i,a+i+1);}
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

/** Bake all physical cabin details into three opaque unlit draws. UVs select
 * the same owned atlas; features retain geometry ranges for useful inspections. */
export function createOpeningCockpit(){
 const group=new THREE.Group();group.name='opening-cockpit';const surfaces=createOpeningCockpitAtlas();
 const material=new THREE.MeshBasicMaterial({name:'opening-cockpit-atlas',vertexColors:true,map:surfaces.map}),batches=new Map(),light=new THREE.Vector3(-.45,.75,.6).normalize();
 const add=(batch,name,geometry,position=[0,0,0],rotation=[0,0,0],surface=0,color=P.navy,rect=null)=>{
  const data=batches.get(batch)??{position:[],normal:[],uv:[],color:[],features:[]};batches.set(batch,data);
  const pose=new THREE.Object3D();pose.position.fromArray(position);pose.rotation.set(...rotation);pose.updateMatrix();
  const source=geometry.index?geometry.toNonIndexed():geometry.clone();geometry.dispose();source.applyMatrix4(pose.matrix);
  const p=source.attributes.position,n=source.attributes.normal,uv=source.attributes.uv,tint=new THREE.Color(color),start=data.position.length/3;
  for(let i=0;i<p.count;i++){
   data.position.push(p.getX(i),p.getY(i),p.getZ(i));data.normal.push(n.getX(i),n.getY(i),n.getZ(i));
   const u=rect?rect[0]+uv.getX(i)*rect[2]:uv.getX(i),v=rect?rect[1]+uv.getY(i)*rect[3]:uv.getY(i);
   data.uv.push((surface%COLUMNS+.006+u*.988)/COLUMNS,(Math.floor(surface/COLUMNS)+.006+v*.988)/ROWS);
   const shade=batch==='screens'?1:.48+.52*Math.max(0,n.getX(i)*light.x+n.getY(i)*light.y+n.getZ(i)*light.z);
   data.color.push(tint.r*shade,tint.g*shade,tint.b*shade);
  }
  data.features.push({name,start,count:p.count,surface,position:[...position]});source.dispose();
 };
 const box=(batch,name,p,size,color=P.navy,r=[0,0,0],surface=0,radius=.02)=>add(batch,name,roundedBox(...size,radius),p,r,surface,color);
 const link=(batch,name,a,b,radius,color=P.metal,surface=1)=>{
  const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),delta=end.clone().sub(start),rotation=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.clone().normalize()));
  add(batch,name,new THREE.CylinderGeometry(radius,radius,delta.length(),10),start.add(end).multiplyScalar(.5).toArray(),rotation.toArray().slice(0,3),surface,color);
 };
 const tube=(name,points,radius,color=P.rubber)=>add('details',name,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(point=>new THREE.Vector3(...point))),Math.max(8,points.length*5),radius,5,false),undefined,undefined,3,color);
 const fastener=(x,y,z,rotation=[Math.PI/2,0,0])=>add('details','recessed-fastener',new THREE.CylinderGeometry(.010,.010,.006,8),[x,y,z],rotation,1,P.metal);
 box('shell','cabin-floor',[0,-.18,-.1],[4.5,.28,6],P.dark);
 box('shell','molded-ceiling',[0,2.63,-.25],[4.5,.18,5.4],P.navy);
 box('shell','aft-pressure-wall',[0,1.1,2.1],[4.5,3,.18],P.dark);
 for(const side of[-1,1]){
  box('shell','lower-side-wall',[side*2.16,.40,-.15],[.18,1.1,5.5],P.navy);
  link('shell','forward-window-pillar',[side*2.1,.75,-2.5],[side*1.83,2.55,-2.7],.075,P.cream);
  link('shell','roof-longeron',[side*2.16,2.58,.9],[side*1.83,2.55,-2.7],.065,P.cream);
  box('shell','rear-window-post',[side*1.87,1.25,.8],[.10,2.5,.12],P.metal);
  for(const z of[-1.95,-.85,.30,1.35]){
   box('shell','recessed-side-panel',[side*2.045,.39,z],[.07,.49,.92],P.dark);
   box('details','side-panel-insert',[side*2.0,.41,z],[.028,.36,.78],P.navy,undefined,2);
   for(const y of[.22,.60])fastener(side*1.979,y,z+.34,[0,0,Math.PI/2]);
  }
  box('details','window-sill-grip',[side*1.99,.70,-.70],[.08,.055,2.8],P.rubber,undefined,3);
 }
 link('shell','front-lower-window-rail',[-2.1,.75,-2.5],[2.1,.75,-2.5],.075,P.metal);
 link('shell','front-upper-window-rail',[-1.83,2.55,-2.7],[1.83,2.55,-2.7],.065,P.cream);
 link('shell','front-window-divider',[.25,.75,-2.5],[.25,2.55,-2.7],.045,P.metal);
 add('shell','contoured-dashboard',dashboard(),undefined,undefined,0,P.navy);
 tube('dashboard-edge-piping',[[-1.98,.75,-1.20],[-1.2,.78,-1.16],[0,.79,-1.15],[1.2,.78,-1.16],[1.98,.75,-1.20]],.013,P.cream);
 for(const [i,x]of[-1.28,-.48,.5].entries()){
  const rotation=[-.50,0,0],center=[x,.90,-1.65];
  box('details','rounded-display-bezel',center,[.68,.37,.045],P.rubber,rotation,3,.03);
  add('screens',['navigation-radar','artificial-horizon','ship-systems'][i],new THREE.PlaneGeometry(.58,.278),[x,.913,-1.625],rotation,4+i,0xffffff);
  for(const side of[-1,1])fastener(x+side*.315,.91,-1.615);
  for(let button=0;button<5;button++)box('details','display-soft-key',[x-.22+button*.11,.725,-1.55],[.035,.014,.025],button===0?P.copper:P.metal);
 }
 for(const [i,x]of[-1.55,-1.12,-.15,.84,1.64].entries()){
  add('details','knurled-control-knob',new THREE.CylinderGeometry(.035,.035,.038,16),[x,.755,-1.145],[Math.PI/2,0,0],3,P.rubber);
  box('details','knob-index',[x,.777,-1.118],[.006,.018,.006],P.cream);
  for(let notch=0;notch<8;notch++){const angle=notch*Math.PI/4;box('details','knob-knurl',[x+Math.cos(angle)*.031,.755+Math.sin(angle)*.031,-1.123],[.005,.009,.006],P.metal,[0,0,angle]);}
  if(i<4)link('details','toggle-switch',[x+.08,.73,-1.14],[x+.08,.774,-1.115],.008,P.copper);
 }
 box('details','center-console',[.12,.42,-.57],[.31,.54,1.04],P.dark,[.08,0,0],0,.045);
 box('details','center-console-top',[.12,.70,-.68],[.28,.045,.66],P.navy,[-.12,0,0]);
 for(let i=0;i<5;i++){
  box('details','console-rocker',[.065+(i%2)*.10,.738,-.90+Math.floor(i/2)*.16],[.056,.018,.085],i===0?P.copper:P.rubber,[-.12,0,0],3);
  box('screens','rocker-indicator',[.065+(i%2)*.10,.75,-.915+Math.floor(i/2)*.16],[.022,.003,.008],0x769fa8);
 }
 // One physical steering station, on the left. The right seat has no yoke.
 link('details','left-yoke-column',[-.62,.35,-1.37],[-.62,.73,-.93],.035,P.dark);
 tube('left-steering-yoke',[[-.80,.87,-.91],[-.79,.76,-.88],[-.62,.70,-.86],[-.45,.76,-.88],[-.44,.87,-.91]],.026);
 box('details','left-yoke-hub',[-.62,.73,-.87],[.13,.09,.07],P.metal);
 for(const x of[-.80,-.44]){box('details','left-yoke-thumb-control',[x,.84,-.885],[.033,.025,.025],P.copper);}
 for(const x of[-.78,-.46]){
  link('details','left-rudder-pedal-mount',[x,-.02,-1.48],[x,.13,-1.34],.012,P.metal);
  box('details','left-rudder-pedal',[x,.14,-1.32],[.19,.25,.035],P.metal,[-.55,0,0],1);
  for(let i=0;i<4;i++)box('details','pedal-grip-rib',[x,.075+i*.044,-1.275+i*.023],[.16,.009,.008],P.rubber);
 }
 box('details','cloak-switch-pedestal',[1.22,.838,-1.03],[.27,.09,.25],P.dark,undefined,0,.025);
 box('details','cloak-switch-surround',[1.22,.886,-1.03],[.21,.012,.20],P.copper);
 add('screens','cloak-switch-label',new THREE.PlaneGeometry(.18,.044),[1.22,.898,-.942],[-Math.PI/2,0,0],7,0xffffff,[0,.5,1,.25]);
 for(const x of[-.62,.78]){
  box('shell','seat-rail',[x,.12,-.15],[.62,.12,.87],P.dark);
  box('details','contoured-seat-cushion',[x,.32,-.15],[.66,.19,.83],P.navy,undefined,2,.07);
  box('details','seat-back-cushion',[x,.86,.15],[.66,1.15,.20],P.navy,[-.12,0,0],2,.07);
  box('details','seat-headrest',[x,1.52,.08],[.52,.25,.18],P.cream,undefined,2,.06);
  for(const side of[-1,1]){
   box('details','seat-side-bolster',[x+side*.28,.40,-.16],[.105,.18,.72],P.dark,undefined,2,.035);
   box('details','seat-armrest',[x+side*.36,.51,-.16],[.08,.09,.70],P.metal,undefined,0,.025);
   tube('upholstery-seam',[[x+side*.23,.40,-.50],[x+side*.25,.41,-.10],[x+side*.23,.42,.18]],.0022,P.thread);
   tube('seat-back-seam',[[x+side*.23,.43,.015],[x+side*.26,.85,.025],[x+side*.22,1.36,-.001]],.0022,P.thread);
   box('details','seat-harness',[x+side*.19,.98,.011],[.035,.71,.015],P.rubber,[-.12,0,side*.11],3);
   box('details','harness-latch',[x+side*.16,.71,-.018],[.055,.052,.025],P.copper);
  }
  box('details','footwell-grip-mat',[x,-.029,-.91],[.78,.018,1.48],P.rubber,undefined,3);
 }
 tube('under-dash-cable',[[-1.22,.50,-1.23],[-1.30,.26,-1.08],[-1.18,.05,-.90],[-.94,.035,-.66]],.012);
 tube('center-console-cable',[[.30,.38,-.88],[.38,.19,-.68],[.36,.06,-.25],[.18,.04,.06]],.009);
 box('details','overhead-switch-console',[-.62,2.46,-1.52],[.88,.085,.47],P.dark,undefined,0,.035);
 for(let i=0;i<8;i++){
  box('details','overhead-toggle-base',[-.94+i*.09,2.41,-1.47],[.043,.014,.09],P.metal);
  link('details','overhead-toggle',[-.94+i*.09,2.40,-1.48],[-.94+i*.09,2.37,-1.45],.005,P.copper);
 }
 for(const side of[-1,1]){
  box('details','ceiling-vent-frame',[side*1.45,2.51,-.65],[.40,.035,.32],P.dark);
  for(let i=0;i<7;i++)box('details','ceiling-vent-louver',[side*1.45,2.488,-.77+i*.04],[.34,.014,.016],P.metal);
  box('screens','ceiling-light-diffuser',[side*1.20,2.51,.50],[.045,.018,1.55],0xc3d1c5);
 }
 for(const [batch,data]of batches){
  const geometry=new THREE.BufferGeometry();for(const [name,size]of[['position',3],['normal',3],['uv',2],['color',3]])geometry.setAttribute(name,new THREE.Float32BufferAttribute(data[name],size));
  geometry.computeBoundingBox();geometry.computeBoundingSphere();const mesh=new THREE.Mesh(geometry,material);mesh.name='opening-cockpit-'+batch;mesh.userData.features=data.features;group.add(mesh);
 }
 group.surfaceMaps=surfaces;group.userData={steeringStations:1,driverSide:'left',screenCount:3,zeroLights:true,preparedAtlas:true};
 let disposed=false;
 group.dispose=()=>{if(disposed)return;disposed=true;group.removeFromParent();for(const mesh of group.children)mesh.geometry.dispose();material.dispose();surfaces.dispose();group.clear();};
 return group;
}
