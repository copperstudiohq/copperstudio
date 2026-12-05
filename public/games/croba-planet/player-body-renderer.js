import * as THREE from './vendor/three.module.js';
import {createPlayerSuitModel} from './player-suit-model.js';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

/** Preserve the authored resting joint angles while applying a reusable pose. */
export function createPlayerSuitAnimator(model){
  if(!model?.rig)throw new TypeError('Player suit animation requires an articulated model.');
  const rig=model.rig,parts=[rig.torso,rig.pelvis,...rig.arms.flatMap(a=>[a.upper,a.forearm,a.hand]),...rig.legs.flatMap(a=>[a.upper,a.lower,a.foot])];
  const rotations=parts.map(part=>part.rotation.clone()),torsoScale=rig.torso.scale.clone();
  return({phase=0,blend=0,swimming=false,airborne=false,holdingItem=false,firstPerson=false,breath=0}={})=>{
    parts.forEach((part,i)=>part.rotation.copy(rotations[i]));
    const wave=Math.sin(phase)*blend,opposite=Math.sin(phase+Math.PI)*blend;
    rig.torso.rotation.x+=swimming?-.12:0;rig.torso.rotation.z+=Math.sin(phase*2)*blend*.012;
    rig.torso.scale.copy(torsoScale);rig.torso.scale.x*=1+Math.sin(breath*1.6)*.005;
    for(let i=0;i<2;i++){
      const stroke=i?opposite:wave,leg=rig.legs[i],arm=rig.arms[i];
      leg.upper.rotation.x+=(swimming?.20:.27)*stroke+(airborne?-.18:0);
      leg.lower.rotation.x+=Math.max(0,-stroke)*(swimming?.32:.44)+(airborne?.28:0);
      leg.foot.rotation.x-=Math.max(0,stroke)*.10;
      arm.upper.rotation.x+=-stroke*.16+(swimming?-.3:0);
      arm.forearm.rotation.x-=.08+(swimming?.12:0);
      arm.upper.visible=!(firstPerson&&i===0&&holdingItem);
    }
  };
}

/** A physical, camera-independent body remains below the explorer's real eye.
 * It shares the inspection model and only poses existing joints each frame. */
export class PlayerBodyRenderer{
  constructor(){
    this.group=new THREE.Group();this.group.name='explorer-first-person-body';
    this.model=createPlayerSuitModel({firstPerson:true});this.group.add(this.model);
    // At a visor viewpoint the upper chest would mask the legs. Omit only its
    // rigid shell; the torso pivot still carries the real shoulders and arms.
    for(const mesh of this.model.rig.torso.children)if(mesh.isMesh)mesh.visible=false;
    this.pose=createPlayerSuitAnimator(this.model);
    this.group.visible=false;this.disposed=false;this.stride=0;this.blend=0;
  }
  update(world,time,dt,moving,{playing=true,yaw=0,pitch=0,reducedMotion=false,holdingItem=false}={}){
    if(this.disposed)return;
    const player=world?.player;
    this.group.visible=Boolean(playing&&pitch<-.1&&player&&!world.squidEncounter&&!world.centipedeEncounter&&!world.treeStalkerEncounter&&!world.sandWormEncounter&&!world.rescueRecovery);
    if(!this.group.visible)return;
    if(![player.x,player.y,player.z,yaw].every(Number.isFinite))throw new TypeError('The player suit needs a finite explorer pose.');
    const delta=Number.isFinite(dt)?clamp(dt,0,.1):0,swimming=Boolean(player.swimming),airborne=Boolean(player.jumping||player.falling);
    const active=moving&&!airborne&&!reducedMotion;
    this.blend+=(Number(active)-this.blend)*Math.min(1,delta*9);
    if(reducedMotion)this.blend=0;
    if(active)this.stride+=delta*(swimming?4.1:7);
    // The camera is at the visor, slightly ahead of the spine. This keeps the
    // neck seal behind the eye instead of filling the view when looking down.
    this.group.position.set(player.x/25-Math.sin(yaw)*.23,player.z/25,player.y/25+Math.cos(yaw)*.23);
    this.group.rotation.set(0,Math.PI-yaw,0);
    this.pose({phase:this.stride,blend:this.blend,swimming,airborne,holdingItem,firstPerson:true,breath:reducedMotion?0:time});
  }
  dispose(){if(this.disposed)return;this.disposed=true;this.model.dispose();this.group.removeFromParent();this.group.clear();}
}
