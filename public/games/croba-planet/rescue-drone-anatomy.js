import * as THREE from './vendor/three.module.js';

/** Metres, render axes (Y up); +Z faces the recovered player. */
export const RESCUE_DRONE_NOZZLE=Object.freeze([0,-.235,.34]);
export const RESCUE_DRONE_SKID_BOTTOM=-.3675;
export const RESCUE_DRONE_SKID_CONTACTS=Object.freeze([-1,1].flatMap(side=>[-.19,.24].map(z=>Object.freeze([side*.25,RESCUE_DRONE_SKID_BOTTOM,z]))));

class ColorBatch{
  constructor(){this.position=[];this.normal=[];this.uv=[];this.color=[];}
  add(source,color,position=[0,0,0],rotation=[0,0,0]){
    const geometry=source.index?source.toNonIndexed():source.clone();source.dispose();
    geometry.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),new THREE.Vector3(1,1,1)));
    const tint=new THREE.Color(color);
    this.position.push(...geometry.attributes.position.array);this.normal.push(...geometry.attributes.normal.array);
    this.uv.push(...geometry.attributes.uv.array);
    for(let i=0;i<geometry.attributes.position.count;i++)this.color.push(tint.r,tint.g,tint.b);
    geometry.dispose();return this;
  }
  geometry(){
    const geometry=new THREE.BufferGeometry();
    for(const name of ['position','normal','uv','color'])geometry.setAttribute(name,new THREE.Float32BufferAttribute(this[name],name==='uv'?2:3));
    geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
  }
}

const WHITE=0xdbe4e5,NAVY=0x183449,COPPER=0xb67948,DARK=0x102330;
const sphere=(x,y,z,segments=12,rings=7)=>new THREE.SphereGeometry(1,segments,rings).scale(x,y,z);
const ring=(radius,tube)=>new THREE.TorusGeometry(radius,tube,5,12);

/** Five bounded buffers; the cable is instanced by the renderer. No maps/lights. */
export function buildRescueDroneAnatomy(){
  const shell=new ColorBatch(),mechanics=new ColorBatch(),sample=new ColorBatch(),probe=new ColorBatch();
  shell.add(sphere(.32,.205,.275,16,9),WHITE,[0,.015,0]);
  shell.add(sphere(.315,.12,.268),NAVY,[0,-.11,.005]);
  shell.add(new THREE.BoxGeometry(.135,.05,.34),NAVY,[0,.195,-.015]);
  shell.add(new THREE.BoxGeometry(.22,.055,.055),NAVY,[0,.035,.267]);
  for(const side of [-1,1]){
    shell.add(new THREE.BoxGeometry(.055,.035,.43),NAVY,[side*.25,-.35,.025]);
    for(const z of [-.12,.17])mechanics.add(new THREE.CylinderGeometry(.011,.014,.15,6),COPPER,[side*.25,-.26,z]);
    // Ducted lift pods have actual recessed dark bores, white guards and copper vanes.
    shell.add(new THREE.BoxGeometry(.21,.07,.16),NAVY,[side*.34,.035,-.02]);
    shell.add(ring(.16,.038),WHITE,[side*.47,.065,.02]);
    shell.add(new THREE.CylinderGeometry(.145,.145,.045,12).rotateX(Math.PI/2),DARK,[side*.47,.065,-.012]);
    mechanics.add(ring(.115,.009),COPPER,[side*.47,.065,.026]);
    mechanics.add(sphere(.029,.029,.025,8,5),COPPER,[side*.47,.065,.043]);
    for(let blade=0;blade<3;blade++)mechanics.add(new THREE.BoxGeometry(.105,.019,.012),COPPER,
      [side*.47+Math.cos(blade*Math.PI*2/3)*.048,.065+Math.sin(blade*Math.PI*2/3)*.048,.035],[0,0,blade*Math.PI*2/3]);
    // Reinforced shell plates and two bent sample manipulators.
    shell.add(new THREE.BoxGeometry(.055,.075,.18),WHITE,[side*.265,-.055,.12],[0,0,side*.22]);
    mechanics.add(new THREE.CylinderGeometry(.016,.019,.145,6),COPPER,[side*.245,-.19,.14],[0,0,side*-.5]);
    mechanics.add(sphere(.027,.027,.027,8,5),COPPER,[side*.21,-.25,.14]);
    mechanics.add(new THREE.CylinderGeometry(.014,.014,.15,6),COPPER,[side*.148,-.265,.19],[.65,0,side*-1.1]);
    mechanics.add(new THREE.BoxGeometry(.018,.06,.032),COPPER,[side*.085,-.215,.24]);
    mechanics.add(new THREE.CylinderGeometry(.008,.008,.25,6),COPPER,[side*.083,-.015,.334]);
  }
  // A genuinely open sample cage exposes two helical molecular strands and rungs.
  shell.add(new THREE.BoxGeometry(.15,.285,.035),NAVY,[0,-.015,.278]);
  for(const y of [-.145,.115])mechanics.add(ring(.083,.014),COPPER,[0,y,.334],[Math.PI/2,0,0]);
  for(const phase of [0,Math.PI]){
    const path=[];for(let i=0;i<=20;i++){const a=i/20*Math.PI*3+phase;path.push(new THREE.Vector3(Math.cos(a)*.047,-.125+i/20*.22,.334+Math.sin(a)*.047));}
    sample.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path),20,.007,4,false),0x56e3e5);
  }
  for(let i=0;i<7;i++){
    const a=i/6*Math.PI*3;
    sample.add(new THREE.CylinderGeometry(.004,.004,.091,4).rotateZ(Math.PI/2),0x83eff0,[0,-.125+i/6*.22,.334],[0,-a,0]);
  }
  sample.add(sphere(.035,.02,.035,8,5),0x42cbd7,[0,-.13,.334]);
  for(const side of [-1,1])sample.add(sphere(.014,.012,.01,8,4),0x78dbe1,[side*.07,.035,.30]);
  mechanics.add(new THREE.CylinderGeometry(.027,.032,.08,8).rotateX(Math.PI/2),COPPER,RESCUE_DRONE_NOZZLE);
  // Reusable chest probe: insulated shell, copper sampling tip and retaining collar.
  probe.add(sphere(.042,.047,.070,10,6),NAVY);
  probe.add(ring(.037,.009),COPPER,[0,0,.047]);
  probe.add(new THREE.CylinderGeometry(.009,.015,.055,6).rotateX(Math.PI/2),COPPER,[0,0,.085]);
  probe.add(new THREE.BoxGeometry(.032,.015,.043),WHITE,[0,.044,-.01]);
  return {shell:shell.geometry(),mechanics:mechanics.geometry(),sample:sample.geometry(),probe:probe.geometry(),
    cable:new THREE.CylinderGeometry(1,1,1,5,1,false)};
}
