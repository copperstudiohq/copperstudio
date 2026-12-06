import * as THREE from './vendor/three.module.js';
import {PlantMesh} from './plant-mesh.js';
import {createSaltCrystalGeometry} from './salt-crystal-geometry.js';

const TAU=Math.PI*2,V=(x,y,z)=>new THREE.Vector3(x,y,z);
export const SULFUR_CONCEPT_COLORS=Object.freeze({
  salt:0xf0e5cc,root:0x665144,green:0x3e613b,purple:0x693b63,knob:0xd9b157,red:0xbd3841,sulfur:0xd0a62c,
});

/** Small real cleavage chips. Large walkable white shelves belong to geology. */
export function createSulfurConceptSaltGeometry(){
  const geometry=createSaltCrystalGeometry();
  geometry.translate(0,.5,0).scale(.62,.11,.52).translate(0,-.004,0);
  const p=geometry.attributes.position,color=new Float32Array(p.count*3),tint=new THREE.Color();
  for(let i=0;i<p.count;i++){
    const grain=.94+.055*Math.sin(p.getX(i)*27+p.getZ(i)*39)**2;
    tint.setHex(SULFUR_CONCEPT_COLORS.salt).multiplyScalar(grain);color.set(tint.toArray(),i*3);
  }
  geometry.setAttribute('color',new THREE.BufferAttribute(color,3));
  geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();
  geometry.name='small-milky-cleavage-chips';geometry.userData.sulfurConcept='salt';return geometry;
}

/** Gnarled wood lies over the ledge, then runs down its south-facing wall.
 * Origins sit at the top-front edge; positive local Z lies behind the edge.
 */
export function createSulfurConceptRootGeometry({drapePoints,drapeNormals,projectSurface}={}){
  const mesh=new PlantMesh(),bark=new THREE.Color(SULFUR_CONCEPT_COLORS.root),paths=[];
  if(drapePoints&&(!Array.isArray(drapePoints)||drapePoints.length<3||drapePoints.some(p=>!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite))))
    throw new TypeError('Root drapes need at least three finite local surface points.');
  if(drapePoints&&(!Array.isArray(drapeNormals)||drapeNormals.length!==drapePoints.length))
    throw new TypeError('Root drapes need a supporting normal for each surface point.');
  const support=drapePoints?.map(p=>V(...p));
  const normals=drapeNormals?.map(n=>{
    const v=V(...n);if(![...v].every(Number.isFinite)||v.lengthSq()<.5)throw new TypeError('Root support normals must be finite unit directions.');return v.normalize();
  });
  const add=(controls,base,tip,segments=12,sides=6)=>{
    const curve=new THREE.CatmullRomCurve3(controls,false,'centripetal');let path=curve.getPoints(segments);
    const radii=path.map((_,i)=>{
      const u=i/segments;return(base+(tip-base)*u)*(1+.12*Math.sin(u*19+.7));
    });
    if(projectSurface)path=path.map((p,i)=>projectSurface(p,radii[i]));
    mesh.tube(path,radii,(u,v)=>bark.clone().multiplyScalar(.78+.14*Math.cos(v*TAU*5+u*.9)+.11*Math.sin(u*31)**2).getHex(),sides);
    paths.push({points:path.map(p=>p.toArray()),radii});return path;
  };
  const main=[];
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.57;
    const controls=support?support.map((p,j)=>{
      const n=normals[j],tangent=V(1,0,0).addScaledVector(n,-n.x).normalize();
      const u=j/(support.length-1),radius=(.14+(i%2)*.025)*(1-u)+.012*u;
      return p.clone().addScaledVector(tangent,x+.065*Math.sin(j*2.7+i))
        .addScaledVector(n,radius*.25);
    }):[V(x*.88,.06,.86+(i%2)*.24),V(x+.10,.15,.41),V(x-.06,.04,.05),
      V(x+.14,-.38,-.20),V(x-.13,-1.30,-.24),V(x+.07,-2.62+(i%2)*.27,-.19)];
    main.push(add(controls,.14+(i%2)*.025,.012));
  }
  // Side branches grow out of the parent wood; their first rings are buried
  // inside it. Thin terminal roots remain above the walk lane at real ledges.
  for(let i=0;i<7;i++){
    const source=main[i%4],start=source[3+i%5].clone(),side=i%2?1:-1;
    const end=support?main[(i+1)%4][6+i%4].clone():start.clone().add(V(side*(.48+i%3*.08),-.98,-.055));
    add([start,start.clone().lerp(end,.32).add(V(side*.08,.025,0)),
      start.clone().lerp(end,.73).add(V(-side*.045,0,-.025)),end],.059,support ? .02 : .004,7,5);
  }
  // Two lateral roots bind the four main trunks together on the ledge.
  for(let i=0;i<2;i++){
    const controls=support?main.map(path=>path[i+1].clone()):[V(-1.04,.04,.58+i*.21),V(-.45,.12,.43+i*.23),
      V(.15,.07,.53+i*.17),V(1.0,.03,.35+i*.24)];
    add(controls,.075,.028,10,5);
  }
  const geometry=mesh.geometry({normalizeHeight:false});
  geometry.name='gnarled-ledge-root-drapes';geometry.userData={sulfurConcept:'root',rootPaths:paths};return geometry;
}

/** Flattened green/purple cactus pads and thin red crowns from the reference.
 * This visual ledge plant is independent of the existing Root-Fig colonies.
 */
export function createSulfurConceptPlantGeometry(){
  const mesh=new PlantMesh(),colors=SULFUR_CONCEPT_COLORS,green=new THREE.Color(colors.green),purple=new THREE.Color(colors.purple);
  const pads=[
    {center:V(0,.48,0),radii:V(.31,.42,.13),tilt:.06,purple:false},
    {center:V(-.02,1.02,.01),radii:V(.37,.52,.14),tilt:.02,purple:false},
    {center:V(-.49,1.45,.02),radii:V(.30,.46,.115),tilt:.55,purple:true},
    {center:V(.49,1.36,-.015),radii:V(.30,.43,.115),tilt:-.58,purple:false},
    {center:V(.10,1.87,.01),radii:V(.33,.48,.13),tilt:-.12,purple:true},
  ];
  const padSurfaces=[],crownRoots=[];
  for(const [index,pad]of pads.entries()){
    const q=new THREE.Quaternion().setFromAxisAngle(V(0,0,1),pad.tilt),start=mesh.positions.length/3;
    const surface=(x,y,z)=>V(x,y,z).applyQuaternion(q).add(pad.center);
    mesh.grid(8,12,(u,v)=>{
      const a=v*TAU,bulge=Math.sin(u*Math.PI),pore=1+.022*Math.sin(u*31+a*7);
      return surface(Math.cos(a)*pad.radii.x*bulge*pore,Math.cos(u*Math.PI)*pad.radii.y,
        Math.sin(a)*pad.radii.z*bulge*pore);
    },(u,v)=>(pad.purple?purple:green).clone().multiplyScalar(.78+.15*Math.sin(u*Math.PI)+.10*Math.sin(v*TAU*11+u*7)**2).getHex());
    padSurfaces.push({start,count:mesh.positions.length/3-start,center:pad.center.toArray(),radii:pad.radii.toArray(),tilt:pad.tilt});
    // Both broad faces carry small golden areoles, not a row of floating balls.
    for(let i=0;i<4;i++){
      const y=(i%2?1:-1)*pad.radii.y*.32,x=(i<2?-1:1)*pad.radii.x*.32,z=-pad.radii.z*.89;
      const root=surface(x,y,z),normal=V(x*.5,y*.2,-1).normalize().applyQuaternion(q);
      mesh.ellipsoid(root,V(.027,.025,.018),colors.knob,{segments:4,rings:2});
      mesh.tube([root,root.clone().addScaledVector(normal,.053)],[.009,.001],0xdcca92,3);
    }
    if(index>=2){
      const root=surface(0,pad.radii.y*.84,0);crownRoots.push(root.toArray());
      for(let filament=0;filament<7;filament++){
        const a=filament/7*TAU+index*.47,length=.32+(filament%3)*.10;
        const tip=root.clone().add(V(Math.cos(a)*length,.17+(filament%2)*.12,Math.sin(a)*length*.72));
        const path=[root,root.clone().add(V(Math.cos(a)*.10,.20,Math.sin(a)*.07)),
          root.clone().lerp(tip,.7).add(V(0,.15,0)),tip];
        mesh.tube(path,[.015,.012,.007,.0015],(u)=>new THREE.Color(colors.red).multiplyScalar(.8+u*.27).getHex(),4);
      }
    }
  }
  const wood=new THREE.Color(colors.root);
  for(const tip of[V(-.34,1.15,.04),V(.34,1.11,.02),V(.04,1.57,.03)])
    mesh.tube([V(0,.06,.03),V(-.04,.40,.03),tip],[.047,.042,.016],wood,5);
  const geometry=mesh.geometry({normalizeHeight:false});
  geometry.name='green-purple-oval-cactus-pads-red-crowns';geometry.userData={sulfurConcept:'plant',padSurfaces,crownRoots};return geometry;
}

/** Thin real sulfur islands, with irregular raised edges and a rough surface. */
export function createSulfurConceptCrustGeometry(){
  const mesh=new PlantMesh(),color=new THREE.Color(SULFUR_CONCEPT_COLORS.sulfur);
  mesh.grid(3,18,(u,v)=>{
    const a=v*TAU,r=u*(.84+.11*Math.sin(a*3+.4)+.065*Math.cos(a*7));
    return V(Math.cos(a)*r,.004+Math.sin(u*Math.PI)*(.020+.005*Math.cos(a*9))*u,Math.sin(a)*r*.72);
  },(u,v)=>color.clone().multiplyScalar(.78+.18*Math.sin(v*TAU*9+u*17)**2).getHex());
  const geometry=mesh.geometry({normalizeHeight:false});
  geometry.name='thin-mustard-mineral-crust-islands';geometry.userData.sulfurConcept='sulfur';return geometry;
}
