import * as THREE from './vendor/three.module.js';
import {createPlayerSuitSurfaces,PLAYER_SUIT_SURFACES,PLAYER_SUIT_ATLAS} from './player-suit-surfaces.js';

export const PLAYER_SUIT_PALETTE=Object.freeze({fabric:0xc6ced1,armor:0xe5e9e9,navy:0x203b52,seal:0x17232b,copper:0xb87845,darkMetal:0x42545d,light:0xb9e8ef});
const P=PLAYER_SUIT_PALETTE;
const WEAR_REGIONS=Object.freeze({
 chest:{center:[.25,.58],radius:[.34,.33],depth:.0038,turn:0},
 'left-shoulder':{center:[.76,.66],radius:[.42,.48],depth:.006,turn:1},
 'right-knee':{center:[.69,.45],radius:[.42,.44],depth:.004,turn:2},
 'left-shin':{center:[.32,.48],radius:[.40,.43],depth:.0036,turn:3},
 'right-boot':{center:[.33,.68],radius:[.36,.50],depth:.003,turn:1},
});

/** Localized outer-shell damage. Mutates only front-facing vertices, never
 * pivots, UVs or the back of a pressure layer. Color is a tint multiplier, so
 * existing vertex-colored capture gear can use this helper without the atlas. */
export function applyPlayerSuitWear(geometry,{region,seed=0}={}){
 const damage=WEAR_REGIONS[region];if(!damage)throw new RangeError(`Unknown suit wear region: ${region}`);
 if(!Number.isFinite(seed))throw new TypeError('Suit wear seed must be finite');
 const position=geometry?.attributes?.position;if(!position)throw new TypeError('Suit wear requires a position geometry');
 geometry.computeBoundingBox();const box=geometry.boundingBox,size=box.getSize(new THREE.Vector3()),normals=geometry.attributes.normal,colors=geometry.attributes.color??new THREE.Float32BufferAttribute(new Float32Array(position.count*3).fill(1),3);
 const amounts=new Float32Array(position.count);let displacedVertices=0,maxIndent=0;
 for(let i=0;i<position.count;i++){
  if(normals&&normals.getZ(i)<.25)continue;
  const u=(position.getX(i)-box.min.x)/(size.x||1),v=(position.getY(i)-box.min.y)/(size.y||1),distance=((u-damage.center[0])/damage.radius[0])**2+((v-damage.center[1])/damage.radius[1])**2;
  const contact=Math.max(0,1-distance),dent=damage.depth*contact*contact,grime=contact*.32;
  if(dent>1e-7){position.setZ(i,position.getZ(i)-dent);displacedVertices++;maxIndent=Math.max(maxIndent,dent);}
  amounts[i]=contact;
  const edge=Math.max(0,1-Math.min(u,1-u,v,1-v)*10),mottle=.96+.04*Math.sin(u*19+v*13+seed);
  const factor=Math.max(.48,mottle-grime-edge*.07);colors.setXYZ(i,colors.getX(i)*factor,colors.getY(i)*factor,colors.getZ(i)*factor);
 }
 position.needsUpdate=colors.needsUpdate=true;geometry.setAttribute('color',colors);geometry.setAttribute('suitWear',new THREE.Float32BufferAttribute(amounts,1));geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
 geometry.userData.suitWear={region,seed,turn:damage.turn,displacedVertices,maxIndent};return geometry;
}

/** Smooth cross-section tailoring rather than separate spherical body blobs. */
function loft(rings,sides=20){
 const positions=[],uv=[],indices=[];
 rings.forEach(([y,rx,rz,z=0],row)=>{
  for(let i=0;i<=sides;i++){const a=i/sides*Math.PI*2;positions.push(Math.sin(a)*rx,y,Math.cos(a)*rz+z);uv.push(i/sides,row/(rings.length-1));}
 });
 const ascending=rings.at(-1)[0]>rings[0][0];
 for(let row=0;row<rings.length-1;row++)for(let i=0;i<sides;i++){
  const a=row*(sides+1)+i,b=a+sides+1;if(ascending)indices.push(a,a+1,b,b,a+1,b+1);else indices.push(a,b,a+1,b,b+1,a+1);
 }
 for(const [row,reverse]of[[0,true],[rings.length-1,false]]){
  const [y,,,z=0]=rings[row],center=positions.length/3;positions.push(0,y,z);uv.push(.5,.5);
  for(let i=0;i<sides;i++){const a=row*(sides+1)+i,flip=reverse===ascending;indices.push(center,flip?a+1:a,flip?a:a+1);}
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();return g;
}
function roundedBox(w,h,d,r=.012){
 const g=new THREE.BoxGeometry(w,h,d,3,3,2),pos=g.attributes.position,norm=g.attributes.normal;
 for(let i=0;i<pos.count;i++){
  const p=new THREE.Vector3().fromBufferAttribute(pos,i),inner=new THREE.Vector3(Math.max(-w/2+r,Math.min(w/2-r,p.x)),Math.max(-h/2+r,Math.min(h/2-r,p.y)),Math.max(-d/2+r,Math.min(d/2-r,p.z))),n=p.clone().sub(inner).normalize();
  p.copy(inner).addScaledVector(n,r);pos.setXYZ(i,p.x,p.y,p.z);norm.setXYZ(i,n.x,n.y,n.z);
 }
 return g;
}
function plate(points,depth=.022,bevel=.008){
 const shape=new THREE.Shape();points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.closePath();
 const g=new THREE.ExtrudeGeometry(shape,{depth:Math.max(.001,depth-2*bevel),bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:3,steps:1,curveSegments:4});g.translate(0,0,-depth/2+bevel);
 // Extrusion UVs use world coordinates: normalize once before atlas packing.
 const uv=g.attributes.uv;let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(let i=0;i<uv.count;i++){minX=Math.min(minX,uv.getX(i));maxX=Math.max(maxX,uv.getX(i));minY=Math.min(minY,uv.getY(i));maxY=Math.max(maxY,uv.getY(i));}
 for(let i=0;i<uv.count;i++)uv.setXY(i,(uv.getX(i)-minX)/(maxX-minX||1),(uv.getY(i)-minY)/(maxY-minY||1));return g;
}
function tube(points,r=.008,segments=12,sides=6){return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),segments,r,sides,false);}

/** Bake only within a rigid joint. Every independent joint retains its pivot. */
function builder(group,material){
 const data={position:[],normal:[],uv:[],color:[]},features=[];
 return{
  add(geometry,surface,color,position=[0,0,0],rotation=[0,0,0],name='detail'){
   const matrix=new THREE.Matrix4().compose(new THREE.Vector3(...position),new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),new THREE.Vector3(1,1,1)),source=geometry.index?geometry.toNonIndexed():geometry.clone();source.applyMatrix4(matrix);
   const wear=geometry.userData.suitWear;
   if(wear&&surface==='armor')surface='wornArmor';
   const c=new THREE.Color(color),tile=PLAYER_SUIT_SURFACES[surface],columns=PLAYER_SUIT_ATLAS.columns,rows=PLAYER_SUIT_ATLAS.rows,ox=tile%columns/columns,oy=Math.floor(tile/columns)/rows,start=data.position.length/3;
   const pos=source.attributes.position,norm=source.attributes.normal,uv=source.attributes.uv,tint=source.attributes.color;
   for(let i=0;i<pos.count;i++){
    data.position.push(pos.getX(i),pos.getY(i),pos.getZ(i));data.normal.push(norm.getX(i),norm.getY(i),norm.getZ(i));
    let u=Math.max(0,Math.min(1,uv?.getX(i)??0)),v=Math.max(0,Math.min(1,uv?.getY(i)??0));
    for(let turn=0;turn<(wear?.turn??0);turn++){const old=u;u=v;v=1-old;}
    data.uv.push(ox+.006+u*(1/columns-.012),oy+.006+v*(1/rows-.012));data.color.push(c.r*(tint?.getX(i)??1),c.g*(tint?.getY(i)??1),c.b*(tint?.getZ(i)??1));
   }
   features.push({name,surface,start,count:pos.count,...(wear?{wear:{...wear}}:{})});source.dispose();geometry.dispose();
  },
  finish(){const g=new THREE.BufferGeometry();for(const [name,array]of Object.entries(data))g.setAttribute(name,new THREE.Float32BufferAttribute(array,name==='uv'?2:3));g.computeBoundingBox();g.computeBoundingSphere();const mesh=new THREE.Mesh(g,material);mesh.name=group.name+'-shell';mesh.userData.features=features;group.add(mesh);return mesh;},
 };
}
const groupAt=(parent,name,x,y,z)=>{const group=new THREE.Group();group.name=name;group.position.set(x,y,z);parent.add(group);return group;};
const ring=(b,radius,y,color=P.seal,thickness=.007,z=0)=>b.add(new THREE.TorusGeometry(radius,thickness,5,18),'seal',color,[0,y,z],[Math.PI/2,0,0],'pressure-seal');
function bellows(b,y,radius,count=5,span=.055){
 b.add(new THREE.CylinderGeometry(radius*.91,radius*.91,span+.016,16),'seal',P.seal,[0,y,0],undefined,'joint-gaiter');
 for(let i=0;i<count;i++)ring(b,radius,y+(i/(count-1)-.5)*span,P.seal,.0045);
}
function strap(b,width,height,x,y,z){
 b.add(roundedBox(width,height,.012,.004),'seal',P.navy,[x,y,z],undefined,'woven-harness');
 b.add(roundedBox(width*1.35,.032,.018,.004),'metal',P.copper,[x,y-.025,z+.008],undefined,'harness-buckle');
 b.add(roundedBox(width*.65,.015,.020,.003),'seal',P.seal,[x,y-.025,z+.010],undefined,'buckle-inset');
}

function addTornCover(b){
 const shape=new THREE.Shape();shape.moveTo(-.055,-.036);shape.lineTo(.055,-.036);shape.lineTo(.055,.036);shape.lineTo(-.055,.036);shape.closePath();
 const hole=new THREE.Path();
 // The irregular opening actually removes outer cover triangles. The darker
 // navy pressure liner remains continuous underneath it.
 const tear=[[-.039,-.005],[-.028,.010],[-.019,.005],[-.005,.014],[.006,.007],[.023,.012],[.035,.001],[.028,-.011],[.011,-.006],[-.006,-.013],[-.020,-.006],[-.030,-.014]];
 tear.forEach(([x,y],i)=>i?hole.lineTo(x,y):hole.moveTo(x,y));hole.closePath();shape.holes.push(hole);
 const cover=new THREE.ExtrudeGeometry(shape,{depth:.002,bevelEnabled:false,steps:1,curveSegments:1}),uv=cover.attributes.uv;
 for(let i=0;i<uv.count;i++)uv.setXY(i,(uv.getX(i)+.055)/.11,(uv.getY(i)+.036)/.072);
 b.add(roundedBox(.096,.054,.003,.001),'fabric',P.navy,[-.025,-.102,.139],undefined,'sealed-liner-under-tear');
 b.add(cover,'wornFabric',P.fabric,[-.025,-.102,.142],undefined,'torn-outer-waist-cover');
 for(let i=0;i<tear.length;i++){
  const a=tear[i],next=tear[(i+1)%tear.length],dx=next[0]-a[0],dy=next[1]-a[1];
  b.add(tube([[a[0],a[1],0],[a[0]+dx*.45,a[1]+dy*.45,.0015]],.0011,2,4),'wornFabric',P.fabric,[-.025,-.102,.145],undefined,'frayed-tear-fibers');
 }
 // One repaired corner: deliberately uneven short stitches, not a stripe
 // wrapped around every armor panel.
 for(let i=0;i<5;i++){
  const x=-.067+i*.016,y=-.13+(i%2)*.001;
  b.add(tube([[x,y,.145],[x+.004,y+.009,.146],[x+.010,y+.010,.145]],.0012,3,4),'fabric',P.darkMetal,undefined,undefined,'waist-repair-stitch');
 }
}

function buildTorso(torso,material){
 const b=builder(torso,material);
 b.add(loft([[-.17,.145,.105],[-.13,.16,.112],[-.05,.17,.12],[.08,.205,.135],[.19,.224,.12],[.245,.19,.105],[.275,.12,.09]]),'fabric',P.fabric,undefined,undefined,'tailored-pressure-torso');
 // Anatomical chest shell narrows at the waist and under the arm sockets.
 b.add(applyPlayerSuitWear(plate([[-.145,.195],[-.160,.155],[-.136,.140],[-.158,.122],[-.17,.10],[-.127,.005],[.127,.005],[.17,.10],[.145,.195]],.032,.003),{region:'chest'}),'armor',P.armor,[0,.005,.135],undefined,'cuirass');
 for(const s of[-1,1]){
  b.add(plate([[-.055,.07],[-.072,-.025],[-.035,-.095],[.048,-.08],[.06,.045]],.018),'armor',P.navy,[s*.125,-.075,.114],[0,s*.14,s*-.12],'abdominal-side-shell');
  strap(b,.027,.29,s*.125,.075,.16);
  b.add(tube([[s*.18,.19,.087],[s*.21,.13,.04],[s*.198,-.03,.045],[s*.15,-.11,.095]],.0045,12,5),'fabric',P.navy,undefined,undefined,'tailored-side-seam');
  for(let i=0;i<3;i++)b.add(tube([[s*.13,-.09-i*.021,.105],[s*.09,-.10-i*.021,.126],[s*.035,-.105-i*.021,.137]],.0033,8,5),'fabric',P.fabric,undefined,undefined,'waist-compression-fold');
 }
 b.add(roundedBox(.099,.087,.022,.009),'metal',P.darkMetal,[0,.091,.173],undefined,'chest-life-support-module');
 b.add(roundedBox(.069,.033,.004,.002),'armor',P.navy,[0,.106,.188],undefined,'instrument-screen');
 for(let i=0;i<3;i++)b.add(new THREE.CylinderGeometry(.004,.004,.004,8),'metal',i===0?P.light:P.copper,[-.021+i*.021,.077,.188],[Math.PI/2,0,0],'instrument-button');
 b.add(roundedBox(.185,.021,.012,.003),'armor',P.navy,[0,.208,.151],undefined,'chest-insignia');
 b.add(roundedBox(.044,.014,.014,.003),'metal',P.copper,[-.05,.209,.154],undefined,'copper-service-mark');
 addTornCover(b);
 bellows(b,.29,.098,4,.028);ring(b,.103,.313,P.copper,.008);
 b.finish();
}
function buildPelvis(pelvis,material){
 const b=builder(pelvis,material);
 b.add(loft([[.095,.148,.105],[.05,.172,.12],[-.025,.168,.112],[-.09,.135,.095],[-.115,.10,.08]]),'fabric',P.navy,undefined,undefined,'pelvic-pressure-gusset');
 b.add(loft([[.095,.153,.109],[.075,.157,.115],[.035,.175,.125],[.014,.174,.122]]),'seal',P.seal,undefined,undefined,'waist-belt');
 b.add(roundedBox(.07,.046,.017,.007),'metal',P.copper,[0,.05,.127],undefined,'waist-buckle');
 b.add(roundedBox(.035,.025,.02,.004),'seal',P.darkMetal,[0,.05,.132],undefined,'buckle-recess');
 for(const s of[-1,1]){
  b.add(plate([[-.052,.065],[-.064,-.012],[-.032,-.083],[.041,-.06],[.06,.05]],.023),'armor',P.armor,[s*.10,-.015,.104],[0,s*.12,0],'hip-shell');
  b.add(roundedBox(.057,.065,.044,.009),'fabric',P.fabric,[s*.174,.005,.015],[0,0,s*.06],'belt-pouch');
  b.add(roundedBox(.043,.013,.046,.004),'seal',P.navy,[s*.174,.027,.020],undefined,'pouch-flap');
 }
 b.finish();
}

function buildArm(upper,forearm,hand,material,side){
 let b=builder(upper,material);
 b.add(loft([[.043,.065,.067],[.015,.076,.073],[-.055,.075,.073],[-.15,.064,.06],[-.24,.055,.054],[-.281,.052,.052]]),'fabric',P.fabric,undefined,undefined,'upper-arm-tailoring');
 const shoulder=roundedBox(.125,.108,.125,.032);
 b.add(side===1?applyPlayerSuitWear(shoulder,{region:'left-shoulder'}):shoulder,'armor',P.armor,[side*.013,-.012,.003],[0,0,side*.08],'shoulder-pauldron');
 b.add(roundedBox(.025,.073,.105,.011),'armor',P.navy,[side*.065,-.028,.005],[0,0,side*.08],'shoulder-navy-inset');
 b.add(roundedBox(.083,.066,.015,.006),'armor',P.navy,[0,-.135,.059],undefined,'upper-arm-patch');
 b.add(roundedBox(.044,.010,.018,.003),'metal',P.copper,[0,-.135,.067],undefined,'suit-rank-bar');
 for(let i=0;i<3;i++)ring(b,.057,-.215-i*.017,P.fabric,.0035);
 b.finish();
 b=builder(forearm,material);bellows(b,0,.053,5,.052);
 b.add(loft([[-.018,.052,.054],[-.065,.063,.058],[-.13,.057,.055],[-.205,.044,.045],[-.244,.042,.044]]),'fabric',P.fabric,undefined,undefined,'forearm-tailoring');
 b.add(plate([[-.042,.065],[-.049,.005],[-.034,-.095],[.034,-.095],[.048,.005],[.041,.065]],.026),'armor',P.armor,[0,-.115,.049],undefined,'forearm-shell');
 b.add(roundedBox(.057,.042,.012,.006),'metal',P.darkMetal,[0,-.112,.069],undefined,'wrist-telemetry');
 b.add(roundedBox(.037,.022,.004,.003),'armor',P.navy,[0,-.108,.077],undefined,'wrist-display');
 ring(b,.044,-.235,P.copper,.007);ring(b,.045,-.218,P.seal,.005);
 b.add(roundedBox(.072,.059,.046,.017),'armor',P.navy,[0,.004,.041],undefined,'elbow-cap');b.finish();
 b=builder(hand,material);
 b.add(loft([[.012,.041,.039],[-.025,.043,.039],[-.07,.043,.027],[-.105,.037,.023]]),'seal',P.seal,undefined,undefined,'anatomical-glove-palm');
 b.add(roundedBox(.067,.064,.017,.014),'armor',P.armor,[0,-.056,-.025],undefined,'glove-knuckle-shell');
 for(let i=0;i<4;i++){
  const x=(i-1.5)*.021,len=[.074,.089,.083,.061][i],curl=.012+(i===3?.008:0);
  b.add(tube([[x,-.095,0],[x,-.12,.003],[x,-.10-len*.72,curl],[x,-.10-len,curl+.014]],.0105,8,7),'seal',P.seal,undefined,undefined,'articulated-glove-finger');
  b.add(roundedBox(.016,.022,.009,.004),'armor',P.navy,[x,-.113,-.009],undefined,'finger-knuckle-pad');
 }
 b.add(tube([[-side*.034,-.025,.004],[-side*.061,-.055,.011],[-side*.063,-.085,.024],[-side*.050,-.105,.035]],.014,9,7),'seal',P.seal,undefined,undefined,'opposable-glove-thumb');
 ring(b,.041,.004,P.navy,.005);b.finish();
}

function buildLeg(upper,lower,foot,material,side){
 let b=builder(upper,material);
 b.add(loft([[.045,.087,.09],[0,.099,.098],[-.085,.098,.094],[-.21,.084,.085],[-.325,.069,.069],[-.39,.065,.064]]),'fabric',P.fabric,undefined,undefined,'tailored-thigh');
 b.add(plate([[-.06,.065],[-.072,-.04],[-.044,-.16],[.044,-.16],[.07,-.04],[.06,.065]],.025),'armor',P.armor,[0,-.13,.084],[0,0,side*-.03],'thigh-front-armor');
 b.add(roundedBox(.027,.19,.079,.010),'armor',P.navy,[side*.082,-.15,.018],[0,0,side*-.05],'outer-thigh-rail');
 b.add(roundedBox(.066,.082,.022,.007),'fabric',P.navy,[side*.046,-.2,.087],undefined,'utility-pocket');
 b.add(roundedBox(.052,.013,.027,.004),'metal',P.copper,[side*.046,-.178,.091],undefined,'pocket-clasp');
 for(let i=0;i<3;i++)ring(b,.068,-.335-i*.019,P.fabric,.0035);b.finish();
 b=builder(lower,material);bellows(b,0,.064,5,.06);
 b.add(loft([[-.025,.062,.063],[-.08,.075,.074,-.005],[-.18,.065,.064,-.009],[-.27,.047,.049],[-.32,.046,.047]]),'fabric',P.fabric,undefined,undefined,'tailored-calf');
 const knee=side===-1?plate([[-.05,.045],[-.057,-.012],[-.035,-.065],[.016,-.065],[.019,-.046],[.035,-.052],[.057,-.012],[.05,.045]],.029,.003):plate([[-.05,.045],[-.057,-.012],[-.035,-.065],[.035,-.065],[.057,-.012],[.05,.045]],.029);
 b.add(side===-1?applyPlayerSuitWear(knee,{region:'right-knee'}):knee,'armor',P.armor,[0,-.005,.071],undefined,'floating-knee-shell');
 const shin=plate([[-.044,.07],[-.049,.012],[-.029,-.12],[.029,-.12],[.049,.012],[.044,.07]],.027);
 b.add(side===1?applyPlayerSuitWear(shin,{region:'left-shin'}):shin,'armor',P.armor,[0,-.18,.058],undefined,'shin-guard');
 b.add(roundedBox(.019,.12,.012,.004),'armor',P.navy,[side*.025,-.18,.076],undefined,'shin-reinforcement');
 ring(b,.048,-.292,P.copper,.006);bellows(b,-.315,.047,3,.023);b.finish();
 b=builder(foot,material);
 b.add(loft([[.087,.048,.052,-.014],[.04,.061,.069,-.008],[-.005,.074,.102,.018],[-.052,.077,.124,.038]]),'seal',P.seal,undefined,undefined,'sealed-ankle-boot');
 b.add(roundedBox(.155,.085,.275,.025),'armor',P.navy,[0,-.035,.05],undefined,'molded-toe-boot');
 const toe=roundedBox(.148,.040,.13,.015);
 b.add(side===-1?applyPlayerSuitWear(toe,{region:'right-boot'}):toe,'armor',P.armor,[0,.006,.118],undefined,'toe-impact-cap');
 b.add(roundedBox(.161,.029,.285,.009),'seal',P.seal,[0,-.076,.05],undefined,'boot-midsole');
 for(let i=0;i<7;i++)b.add(roundedBox(.156,.010,.021,.003),'seal',P.darkMetal,[0,-.095,-.065+i*.038],undefined,'boot-tread');
 for(const x of[-.057,.057])b.add(roundedBox(.025,.057,.045,.006),'metal',P.copper,[x,.020,-.022],undefined,'ankle-latch');
 b.finish();
}

function visorGeometry(){
 const p=[],uv=[],index=[],rows=14,cols=28;
 for(let r=0;r<=rows;r++)for(let c=0;c<=cols;c++){
  const latitude=-.48+r/rows*1.05,azimuth=-1+c/cols*2;
  p.push(.190*Math.sin(azimuth)*Math.cos(latitude),.085+.219*Math.sin(latitude),.173*Math.cos(azimuth)*Math.cos(latitude));uv.push(c/cols,r/rows);
 }
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const a=r*(cols+1)+c,b=a+cols+1;index.push(a,a+1,b,b,a+1,b+1);}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();return g;
}
function buildHelmet(head,material,visorMaterial){
 const b=builder(head,material);
 b.add(new THREE.SphereGeometry(1,32,24).scale(.184,.215,.164),'armor',P.armor,[0,.085,0],undefined,'sealed-helmet-shell');
 b.add(loft([[-.11,.104,.098],[-.08,.137,.116],[-.035,.156,.13]]),'armor',P.navy,[0,0,.004],undefined,'helmet-neck-yoke');
 ring(b,.107,-.105,P.copper,.008);
 const boundary=[];
 const point=(a,l)=>[.194*Math.sin(a)*Math.cos(l),.085+.222*Math.sin(l),.178*Math.cos(a)*Math.cos(l)];
 for(let i=0;i<=20;i++)boundary.push(point(-1+i/20*2,.57));
 for(let i=1;i<=12;i++)boundary.push(point(1,.57-i/12*1.05));
 for(let i=1;i<=20;i++)boundary.push(point(1-i/20*2,-.48));
 for(let i=1;i<=12;i++)boundary.push(point(-1,-.48+i/12*1.05));
 b.add(tube(boundary,.0085,80,7),'seal',P.darkMetal,undefined,undefined,'continuous-visor-frame');
 for(const s of[-1,1]){
  b.add(new THREE.CylinderGeometry(.033,.033,.016,16),'metal',P.darkMetal,[s*.176,.079,.012],[0,0,Math.PI/2],'helmet-hinge');
  b.add(new THREE.CylinderGeometry(.020,.020,.019,16),'metal',P.copper,[s*.184,.079,.012],[0,0,Math.PI/2],'hinge-service-cap');
  b.add(roundedBox(.032,.024,.020,.006),'armor',P.navy,[s*.105,.241,.077],[.3,0,s*-.18],'helmet-lamp-housing');
  b.add(roundedBox(.024,.012,.006,.003),'armor',P.light,[s*.105,.242,.090],[.3,0,s*-.18],'helmet-lamp-lens');
 }
 b.add(roundedBox(.075,.023,.024,.007),'metal',P.darkMetal,[0,-.044,.135],undefined,'chin-respirator');
 for(let i=0;i<5;i++)b.add(roundedBox(.005,.013,.003,.001),'seal',P.seal,[-.024+i*.012,-.044,.149],undefined,'respirator-slot');
 b.finish();const visor=new THREE.Mesh(visorGeometry(),visorMaterial);visor.name='sealed-optical-visor';head.add(visor);
}
function buildBackpack(backpack,material){
 const b=builder(backpack,material);
 b.add(roundedBox(.258,.344,.128,.027),'armor',P.navy,[0,0,-.017],undefined,'compact-life-support-pack');
 b.add(roundedBox(.206,.272,.030,.018),'armor',P.armor,[0,0,-.087],undefined,'backpack-service-panel');
 b.add(roundedBox(.100,.085,.013,.009),'metal',P.darkMetal,[0,.047,-.109],undefined,'pack-instruments');
 for(let i=0;i<4;i++)b.add(roundedBox(.077,.006,.014,.002),'seal',P.seal,[0,.066-i*.017,-.119],undefined,'pack-vent');
 for(const s of[-1,1]){
  b.add(new THREE.CapsuleGeometry(.034,.15,4,14),'metal',P.darkMetal,[s*.133,-.015,-.029],undefined,'oxygen-reservoir');
  b.add(new THREE.TorusGeometry(.035,.004,5,18),'metal',P.copper,[s*.133,.045,-.029],[Math.PI/2,0,0],'reservoir-band');
  b.add(tube([[s*.128,.075,-.020],[s*.16,.18,.012],[s*.19,.195,.086],[s*.174,.145,.208]],.010,16,7),'seal',P.seal,undefined,undefined,'sealed-breathing-hose');
  b.add(new THREE.CylinderGeometry(.017,.017,.018,12),'metal',P.copper,[s*.174,.145,.208],[Math.PI/2,0,0],'hose-coupler');
 }
 b.add(roundedBox(.148,.022,.016,.004),'metal',P.copper,[0,-.105,-.108],undefined,'pack-emergency-handle');b.finish();
}

/** Full-scale explorer, meters, +Z forward / +Y up, boots planted at Y=0.
 * Rig pivots are nested anatomically. Posing never rebuilds geometry or maps.
 * firstPerson omits the obstructing helmet/backpack from visibility only;
 * desktop and mobile deliberately use this identical topology. */
export function createPlayerSuitModel({firstPerson=false}={}){
 const model=new THREE.Group();model.name='croba-explorer-suit';
 const surfaces=createPlayerSuitSurfaces(),material=new THREE.MeshStandardMaterial({name:'explorer-atlas',vertexColors:true,map:surfaces.map,normalMap:surfaces.normalMap,roughnessMap:surfaces.roughnessMap,metalnessMap:surfaces.metalnessMap,roughness:1,metalness:1,normalScale:new THREE.Vector2(.4,.4)});
 const visorMaterial=new THREE.MeshStandardMaterial({name:'explorer-optical-visor',color:0x082b40,roughness:.16,metalness:.58,emissive:0x03121a,emissiveIntensity:.3});
 const torso=groupAt(model,'explorer-torso',0,1.03,0),pelvis=groupAt(model,'explorer-pelvis',0,.82,0),head=groupAt(torso,'explorer-helmet',0,.39,0),backpack=groupAt(torso,'explorer-backpack',0,.06,-.154),arms=[],legs=[];
 buildTorso(torso,material);buildPelvis(pelvis,material);buildHelmet(head,material,visorMaterial);buildBackpack(backpack,material);
 for(const side of[-1,1]){
  const upper=groupAt(torso,side<0?'right-upper-arm':'left-upper-arm',side*.245,.23,0),forearm=groupAt(upper,'forearm',0,-.285,0),hand=groupAt(forearm,'glove',0,-.25,0);
  buildArm(upper,forearm,hand,material,side);arms.push({upper,forearm,hand});
  const thigh=groupAt(pelvis,side<0?'right-thigh':'left-thigh',side*.105,0,0),lower=groupAt(thigh,'lower-leg',0,-.40,0),foot=groupAt(lower,'boot',0,-.32,0);
  buildLeg(thigh,lower,foot,material,side);legs.push({upper:thigh,lower,foot});
 }
 model.rig={head,torso,pelvis,arms,legs};model.surfaceMaps=surfaces;
 model.userData={height:1.72,eyeHeight:1.44,units:'meters',forward:'+Z',mobileGeometry:'shared',firstPerson};
 head.visible=backpack.visible=!firstPerson;
 let disposed=false;
 model.dispose=()=>{if(disposed)return;disposed=true;const geometries=new Set();model.traverse(object=>{if(object.geometry)geometries.add(object.geometry);});geometries.forEach(g=>g.dispose());material.dispose();visorMaterial.dispose();surfaces.dispose();model.clear();};
 model.updateMatrixWorld(true);return model;
}
