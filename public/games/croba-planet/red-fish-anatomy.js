import * as THREE from './vendor/three.module.js';
import { PlantMesh } from './plant-mesh.js';
import {RED_FISH_FIN_LAYOUT,
  RED_FISH_MODEL_LENGTH,RED_FISH_MODEL_CENTER,redFishLocalPoint} from './red-fish-body-layout.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const geometry = mesh => mesh.geometry({ normalizeHeight: false });

// Nose cavity, cheek, muscular trunk and siphon are one continuous surface.
// Each station gives its lengthwise position and the two cross-section radii.
const BODY_PROFILE=[
  [-.344,0,0],[-.355,.018,.010],[-.381,.025,.014],[-.4,.032,.020],
  [-.369,.063,.078],[-.288,.110,.125],[-.15,.151,.164],[.04,.162,.178],
  [.28,.153,.168],[.52,.136,.146],[.71,.105,.109],[.86,.076,.080],
  [.99,.059,.063],[1.13,.052,.052],[1.13,.039,.039],[1.035,.030,.030],[.96,0,0],
];
const bodyCenterY=z=>-.018*Math.exp(-((z+.39)**2)/.025)+.011*Math.exp(-((z-.06)**2)/.20);
const dorsal=new THREE.Color(0x592021),flank=new THREE.Color(0xb64c3c),belly=new THREE.Color(0xa1604c);
const dark=new THREE.Color(0x160b10);
function createBody(){
  const profile=new THREE.CatmullRomCurve3(BODY_PROFILE.map(point=>v(...point)),false,'centripetal');
  const sections=(BODY_PROFILE.length-1)*2;
  const rings=Array.from({length:sections+1},(_,i)=>{
    const p=profile.getPoint(i/sections),segment=Math.min(BODY_PROFILE.length-2,Math.floor(i/2));
    const a=BODY_PROFILE[segment],b=BODY_PROFILE[segment+1];
    return p.toArray().map((n,axis)=>THREE.MathUtils.clamp(n,Math.min(a[axis],b[axis]),Math.max(a[axis],b[axis])));
  });
  const shell=new PlantMesh(),tint=new THREE.Color();
  shell.grid(sections,28,(u,t)=>{
    const [z,rx,ry]=rings[Math.round(u*sections)],angle=t*Math.PI*2;
    return v(Math.cos(angle)*rx,bodyCenterY(z)+Math.sin(angle)*ry,z);
  },(u,t)=>{
    const angle=t*Math.PI*2,y=Math.sin(angle),z=rings[Math.round(u*sections)][0];
    tint.copy(flank).lerp(y>0?dorsal:belly,Math.abs(y)**1.5*.85);
    const mottling=.87+.075*Math.sin(z*29+angle*5)*Math.cos(z*47-angle*7);
    tint.multiplyScalar(mottling);
    tint.lerp(dark,Math.max(1-THREE.MathUtils.smoothstep(u,.09,.22),THREE.MathUtils.smoothstep(u,.86,.98)));
    return tint.getHex();
  });
  const indexed=geometry(shell),body=indexed.toNonIndexed();
  indexed.dispose();
  return body;
}

function addSkinDetails(body, detail) {
  const indexed = geometry(detail), extra = indexed.toNonIndexed(), joined = new THREE.BufferGeometry();
  indexed.dispose();
  for (const name of ['position', 'normal', 'uv', 'color']) {
    const a = body.attributes[name], b = extra.attributes[name], values = new Float32Array(a.array.length + b.array.length);
    values.set(a.array); values.set(b.array, a.array.length); joined.setAttribute(name, new THREE.BufferAttribute(values, a.itemSize));
  }
  body.dispose(); extra.dispose(); return joined;
}

/** Interpolate the actual rounded triangles before seating an eye or fold.
 * Sampling the analytic dome alone could place a socket above a coarse cap. */
function skinHeight(body, y, z) {
  const p = body.attributes.position; let height = 0;
  for (let i = 0; i < p.count; i += 3) {
    const ay = p.getY(i), az = p.getZ(i), by = p.getY(i + 1), bz = p.getZ(i + 1), cy = p.getY(i + 2), cz = p.getZ(i + 2);
    const divisor = (bz - cz) * (ay - cy) + (cy - by) * (az - cz);
    if (Math.abs(divisor) < 1e-12) continue;
    const a = ((bz - cz) * (y - cy) + (cy - by) * (z - cz)) / divisor;
    const b = ((cz - az) * (y - cy) + (ay - cy) * (z - cz)) / divisor, c = 1 - a - b;
    if (a >= -1e-7 && b >= -1e-7 && c >= -1e-7)
      height = Math.max(height, a * p.getX(i) + b * p.getX(i + 1) + c * p.getX(i + 2));
  }
  return height;
}

/** Six pectoral fins and the recessed jet retain their shared swim anchors.
 * The rounded head carries two separately seated eyes on each cheek.
 * @param {{mobile?:boolean}} [quality]
 */
export function createRedFishAnatomy({ mobile = false } = {}) {
  let body=createBody();
  const eyes=new PlantMesh(),fins=new PlantMesh(),details=new PlantMesh(),tint=new THREE.Color();
  const eyeCenters=[];
  for(const side of [-1,1]){
    for(const [y,z,radius] of [[.048,-.260,.033],[.109,-.207,.024]]){
      const surface=skinHeight(body,y,z),center=v(side*(surface-.003),y,z);
      eyeCenters.push(center.toArray());
      details.ellipsoid(center,v(radius*.54,radius*1.20,radius*1.27),0x63302c,{segments:10,rings:5});
      const iris=center.clone().add(v(side*radius*.31,0,-radius*.10));
      eyes.ellipsoid(iris,v(radius*.53,radius,radius*1.04),0x9a683d,{segments:14,rings:8});
      const pupil=iris.clone().add(v(side*radius*.42,0,-radius*.18));
      eyes.ellipsoid(pupil,v(radius*.20,radius*.58,radius*.48),0x071215,{segments:12,rings:6});
    }
    // A broad curved operculum and fine trailing slits follow the cheek.
    for(let slit=0;slit<3;slit++){
      const points=Array.from({length:7},(_,i)=>{
        const u=i/6,y=.113-u*.23+slit*.012,z=-.14+slit*.017+Math.sin(u*Math.PI)*.046;
        return v(side*(skinHeight(body,y,z)+.0004),y,z);
      });
      details.tube(points,slit===0?.0021:.0011,slit===0?0x6a2c28:0x834136,6);
    }
  }
  for(const side of [-1,1])details.tube([v(-.026,-.018+side*.014,-.391),v(0,-.018+side*.019,-.397),
    v(.026,-.018+side*.014,-.391)],.0019,0x854237,6);
  body=addSkinDetails(body,details);
  for (const fin of RED_FISH_FIN_LAYOUT) fins.grid(10,6,(u,t)=>{
    const spread=Math.sin(Math.PI*u),cross=t*2-1;
    const root=v(...fin.root),tip=v(...fin.tip),point=root.lerp(tip,u);
    // Broad pectoral membranes lie across XZ instead of standing upright like
    // leaves. A rounded fan grows out of a wide hinge and sweeps into the tip.
    const chord=.045*(1-u)**1.2+.095*spread**.7;
    point.z+=cross*chord;point.y+=.004*spread*(1-cross*cross);
    if(u===0){
      // Seat the full width of the hinge inside the body triangles.
      const skin=skinHeight(body,point.y,point.z);
      point.x=fin.side*Math.min(Math.abs(point.x),skin*.95);
    }
    return point;
  },(u,t)=>tint.setHex(0x973b36).lerp(new THREE.Color(0xb25d47),u*.7)
    .multiplyScalar(.84+.16*(.5+.5*Math.cos(t*Math.PI*12+Math.sin(u*Math.PI)*.18))).getHex());
  const result = { body, eyes: geometry(eyes), fins: geometry(fins) };
  for (const [name, g] of Object.entries(result)) {
    g.name = `red-bodied-fish-${name}`;
    if (name === 'fins') {
      const p = g.attributes.position, weight = [], slope = [];
      for (let i = 0; i < p.count; i++) {
        const fin=RED_FISH_FIN_LAYOUT[Math.floor(i/77)%6];
        const u=Math.floor(i/7)%11/10;
        // The buried hinge and outer tip anchor each flexing membrane.
        weight.push(Math.sin(Math.PI*u)**2);
        slope.push(Math.PI*Math.sin(Math.PI*2*u)/Math.max(.01,fin.tip[2]-fin.root[2]));
      }
      g.setAttribute('fishWave', new THREE.Float32BufferAttribute(weight, 1));
      g.setAttribute('fishWaveSlope', new THREE.Float32BufferAttribute(slope, 1));
    }
    g.computeBoundingBox();
  }
  const length=RED_FISH_MODEL_LENGTH,center=RED_FISH_MODEL_CENTER;
  for (const g of Object.values(result)) {
    g.translate(0, 0, -center).scale(1 / length, 1 / length, 1 / length);
    const slope = g.attributes.fishWaveSlope;
    if (slope) for (let i = 0; i < slope.count; i++) slope.setX(i, slope.getX(i) * length);
    g.computeBoundingBox(); g.computeBoundingSphere();
  }
  const normalized = redFishLocalPoint;
  result.body.userData = { streamlined: true, canonicalLengthMeters: 1, recessedMouth: true,
    eyeCenters: eyeCenters.map(normalized),
    finRoots:RED_FISH_FIN_LAYOUT.map(fin=>normalized(fin.root)),finTips:RED_FISH_FIN_LAYOUT.map(fin=>normalized(fin.tip)),finCount:6,
    jetCount:1,jetMouth:normalized([0,0,1.13]),jetBase:normalized([0,0,.81]),torso:true,
    torsoCenter:normalized([0,0,.28]),torsoLength:1.26/length };
  const weights=new Float32Array(result.body.attributes.position.count),positions=result.body.attributes.position;
  for(let i=0;i<weights.length;i++){
    const z=positions.getZ(i)*length+center,u=Math.max(0,Math.min(1,(z-.86)/.27));
    weights[i]=u*u*(3-2*u);
  }
  result.body.setAttribute('fishJetWeight',new THREE.BufferAttribute(weights,1));
  return result;
}
