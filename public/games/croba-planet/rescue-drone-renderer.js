import * as THREE from './vendor/three.module.js';
import {buildRescueDroneAnatomy,RESCUE_DRONE_NOZZLE} from './rescue-drone-anatomy.js';
import {createRescueDroneDock,sampleRescueDroneDock} from './rescue-drone-docking.js';
import {createRescueDroneSurfaces} from './rescue-drone-surfaces.js';

export const RESCUE_DRONE_SECONDS=7;
export const RESCUE_DRONE_DOCK_SECONDS=12;
export const RESCUE_DRONE_SAMPLE_SECONDS=5.7;
const SCALE=25,EYE_METERS=1.44,CABLE_SEGMENTS=16,CABLE_RADIUS=.009;
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};

/** A visual response to an existing rescue, never a simulation or physics owner. */
export class RescueDroneRenderer{
  constructor(_world){
    this.group=new THREE.Group();this.group.name='rescue-recovery-drone';this.group.visible=false;
    this.drone=new THREE.Group();this.drone.name='dna-recovery-drone';this.group.add(this.drone);
    this.geometry=buildRescueDroneAnatomy();
    this.surfaces=createRescueDroneSurfaces();
    this.materials={
      shell:new THREE.MeshStandardMaterial({name:'recovery-white-navy-shell',vertexColors:true,roughness:.57,metalness:.72,
        ...this.surfaces.shell,normalScale:new THREE.Vector2(.35,.35)}),
      mechanics:new THREE.MeshStandardMaterial({name:'recovery-copper-mechanisms',vertexColors:true,roughness:.43,metalness:.9,
        ...this.surfaces.mechanics,normalScale:new THREE.Vector2(.25,.25)}),
      sample:new THREE.MeshBasicMaterial({name:'recovery-cyan-dna',vertexColors:true}),
      cable:new THREE.MeshStandardMaterial({name:'recovery-physical-tether',color:0xffffff,roughness:.64,metalness:.16,
        ...this.surfaces.cable,normalScale:new THREE.Vector2(.55,.55)})
    };
    for(const name of ['shell','mechanics','sample']){
      const mesh=new THREE.Mesh(this.geometry[name],this.materials[name]);mesh.name='recovery-'+name;this.drone.add(mesh);
    }
    this.probe=new THREE.Mesh(this.geometry.probe,this.materials.shell);this.probe.name='recovery-chest-probe';this.group.add(this.probe);
    this.cable=new THREE.InstancedMesh(this.geometry.cable,this.materials.cable,CABLE_SEGMENTS);
    this.cable.name='recovery-visible-tether';this.cable.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const color=new THREE.Color();for(let i=0;i<CABLE_SEGMENTS;i++)this.cable.setColorAt(i,color.setHex(i%4===0?0x254459:0xba8051));
    this.group.add(this.cable);
    // Exactly five nearby draws; private bounded instances are never global-bounds culled.
    this.group.traverse(object=>{if(object.isMesh){object.frustumCulled=false;object.castShadow=false;object.receiveShadow=false;}});
    this.anchor=new THREE.Vector3();this.forward=new THREE.Vector3();this.right=new THREE.Vector3();
    this.cableStart=new THREE.Vector3();this.cableEnd=new THREE.Vector3();
    this.segmentStart=new THREE.Vector3();this.segmentEnd=new THREE.Vector3();this.delta=new THREE.Vector3();
    this.coilOffset=new THREE.Vector3();this.stowedProbe=new THREE.Vector3();
    this.returnOrigin=new THREE.Vector3();this.liftPoint=new THREE.Vector3();this.approachPoint=new THREE.Vector3();this.overDock=new THREE.Vector3();
    this.samplingQuaternion=new THREE.Quaternion();this.dock=createRescueDroneDock();this.hasDock=false;this.dockDirty=false;
    this.dockShipX=NaN;this.dockShipY=NaN;this.dockShipZ=NaN;this.dockShipYaw=NaN;
    this.up=new THREE.Vector3(0,1,0);this.nozzle=new THREE.Vector3(...RESCUE_DRONE_NOZZLE);this.segment=new THREE.Object3D();
    this.eventId=null;this.eventStart=-1;this.lastElapsed=NaN;this.lastReducedMotion=false;this.disposed=false;
    this.phase='hidden';this.retraction=0;this.viewYaw=0;
    if(_world&&!_world.rescueRecovery){this.updateDock(_world.ship);this.park(_world);}
  }

  capture(world,camera,event){
    const player=world.player;
    this.anchor.set(player.x/SCALE,(player.z??0)/SCALE+EYE_METERS,player.y/SCALE);
    if(camera?.getWorldDirection)camera.getWorldDirection(this.forward);
    else this.forward.set(Math.cos(player.heading??0),0,Math.sin(player.heading??0));
    this.forward.y=0;
    if(this.forward.lengthSq()<1e-8)this.forward.set(Math.cos(player.heading??0),0,Math.sin(player.heading??0));
    this.forward.normalize();this.right.crossVectors(this.forward,this.up).normalize();
    this.viewYaw=Math.atan2(-this.forward.x,-this.forward.z);this.drone.rotation.set(0,this.viewYaw,0);
    this.samplingQuaternion.copy(this.drone.quaternion);
    this.probe.rotation.copy(this.drone.rotation);
    this.eventId=event.id;this.eventStart=event.startTime;this.lastElapsed=NaN;
  }

  /** world.elapsed is authoritative; render time intentionally cannot advance a rescue.
   * @param {object} world @param {number} _time @param {boolean} reducedMotion
   * @param {THREE.Camera} [camera] supplied after the Scene positions its camera.
   */
  update(world,_time,reducedMotion=false,camera){
    if(this.disposed)return;
    this.updateDock(world?.ship);
    const event=world?.rescueRecovery,elapsed=world?.elapsed;
    if(!event||event.id===undefined||!Number.isFinite(event.startTime)||!Number.isFinite(elapsed)||!world.player){
      this.eventId=null;this.lastElapsed=NaN;this.park(world,camera);return;
    }
    const age=elapsed-event.startTime;
    if(age<0||age>=RESCUE_DRONE_DOCK_SECONDS){this.park(world,camera);return;}
    if(age>=RESCUE_DRONE_SECONDS&&!this.hasDock){this.group.visible=false;this.phase='hidden';return;}
    if(event.id!==this.eventId||event.startTime!==this.eventStart)this.capture(world,camera,event);
    this.group.visible=true;
    if(elapsed===this.lastElapsed&&reducedMotion===this.lastReducedMotion&&!this.dockDirty)return;
    this.lastElapsed=elapsed;this.lastReducedMotion=reducedMotion;
    if(age<RESCUE_DRONE_SAMPLE_SECONDS){
      this.phase='sampling';
      const arrival=reducedMotion?0:1-smooth(0,1.15,age),bob=reducedMotion?0:Math.sin(age*2.7)*.035;
      this.drone.position.copy(this.anchor).addScaledVector(this.forward,2.65+arrival*1.05).addScaledVector(this.right,.72);
      this.drone.position.y+=.19+arrival*.53+bob;
      this.drone.rotation.set(0,this.viewYaw,reducedMotion?0:Math.sin(age*2.1)*.025);
    }else{
      this.phase='returning';this.returnToRoof(age,reducedMotion);
    }
    // Reduced motion removes hover/banking; a deliberate return still lands on the roof.
    this.updateTether(world,age<RESCUE_DRONE_SAMPLE_SECONDS?0:smooth(5.7,6.9,age));
  }

  updateDock(ship){
    this.dockDirty=false;
    if(!ship||!Number.isFinite(ship.x)||!Number.isFinite(ship.y)){this.hasDock=false;return;}
    const z=ship.z??0,yaw=ship.yaw??0;
    if(this.hasDock&&this.dockShipX===ship.x&&this.dockShipY===ship.y&&this.dockShipZ===z&&this.dockShipYaw===yaw)return;
    this.hasDock=Boolean(sampleRescueDroneDock(ship,this.dock));this.dockDirty=true;
    this.dockShipX=ship.x;this.dockShipY=ship.y;this.dockShipZ=z;this.dockShipYaw=yaw;
  }

  returnToRoof(age,reducedMotion){
    this.returnOrigin.copy(this.anchor).addScaledVector(this.forward,2.65).addScaledVector(this.right,.72);
    this.returnOrigin.y+=.19+(reducedMotion?0:Math.sin(5.7*2.7)*.035);
    this.liftPoint.copy(this.returnOrigin);this.liftPoint.y=Math.max(this.returnOrigin.y+4.9,this.hasDock?this.dock.cruiseHeight:0);
    if(age<7)this.drone.position.copy(this.returnOrigin).lerp(this.liftPoint,smooth(5.7,7,age));
    else{
      this.approachPoint.copy(this.dock.approach);this.approachPoint.y=this.liftPoint.y;
      this.overDock.copy(this.dock.position);this.overDock.y=this.liftPoint.y;
      if(age<9)this.drone.position.copy(this.liftPoint).lerp(this.approachPoint,smooth(7,9,age));
      else if(age<10.8)this.drone.position.copy(this.approachPoint).lerp(this.overDock,smooth(9,10.8,age));
      else this.drone.position.copy(this.overDock).lerp(this.dock.position,smooth(10.8,12,age));
    }
    this.drone.rotation.set(0,this.viewYaw,reducedMotion?0:Math.sin(5.7*2.1)*.025);
    if(this.hasDock)this.drone.quaternion.slerp(this.dock.quaternion,smooth(7,10.8,age));
  }

  park(world,camera){
    if(!this.hasDock){this.group.visible=false;this.phase='hidden';return;}
    if(this.phase!=='parked'||this.dockDirty){
      this.drone.position.copy(this.dock.position);this.drone.quaternion.copy(this.dock.quaternion);
      this.phase='parked';this.updateTether(null,1);
    }
    const point=camera?.position,player=world?.player;
    const x=point?.x??(player?.x??this.dock.position.x*25)/25;
    const y=point?.y??((player?.z??this.dock.position.y*25)/25+EYE_METERS);
    const z=point?.z??(player?.y??this.dock.position.z*25)/25;
    this.group.visible=(x-this.dock.position.x)**2+(y-this.dock.position.y)**2+(z-this.dock.position.z)**2<=80*80;
  }

  updateTether(world,retract){
    this.retraction=retract;
    // The anchored drone hovers at the recovery site; its tether follows the real player.
    const player=world?.player;
    if(player)this.probe.position.set(player.x/SCALE,(player.z??0)/SCALE+EYE_METERS-.28,player.y/SCALE)
        .addScaledVector(this.forward,.48).addScaledVector(this.right,.22);
    this.drone.updateMatrix();this.cableStart.copy(this.nozzle).applyMatrix4(this.drone.matrix);
    this.stowedProbe.copy(this.nozzle);this.stowedProbe.y-=.045;this.stowedProbe.applyMatrix4(this.drone.matrix);
    this.probe.position.lerp(this.stowedProbe,retract);
    this.probe.quaternion.copy(this.samplingQuaternion).slerp(this.drone.quaternion,retract);
    this.cableEnd.set(0,.045,0).applyQuaternion(this.probe.quaternion).add(this.probe.position);
    this.setCablePoint(this.segmentStart,0);
    for(let i=0;i<CABLE_SEGMENTS;i++){
      this.setCablePoint(this.segmentEnd,(i+1)/CABLE_SEGMENTS);
      this.delta.subVectors(this.segmentEnd,this.segmentStart);
      this.segment.position.copy(this.segmentStart).add(this.segmentEnd).multiplyScalar(.5);
      this.segment.quaternion.setFromUnitVectors(this.up,this.delta.normalize());
      this.segment.scale.set(CABLE_RADIUS,this.segmentStart.distanceTo(this.segmentEnd),CABLE_RADIUS);
      this.segment.updateMatrix();this.cable.setMatrixAt(i,this.segment.matrix);this.segmentStart.copy(this.segmentEnd);
    }
    this.cable.instanceMatrix.needsUpdate=true;
  }

  setCablePoint(out,t){
    out.copy(this.cableStart).lerp(this.cableEnd,t);out.y-=Math.sin(t*Math.PI)*.13*(1-this.retraction);
    this.coilOffset.set(Math.sin(t*Math.PI*2)*.055,(1-Math.cos(t*Math.PI*2))*.055,0)
      .applyQuaternion(this.drone.quaternion).multiplyScalar(this.retraction);
    return out.add(this.coilOffset);
  }

  dispose(){
    if(this.disposed)return;this.disposed=true;
    this.cable.dispose();for(const geometry of Object.values(this.geometry))geometry.dispose();
    for(const material of Object.values(this.materials))material.dispose();
    this.surfaces.dispose();
    this.group.removeFromParent();this.group.clear();this.drone.clear();
  }
}
