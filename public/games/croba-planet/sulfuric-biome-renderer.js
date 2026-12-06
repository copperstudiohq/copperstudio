import {carveSaltGeyserShaft} from './salt-cave-geometry.js';
import * as THREE from './vendor/three.module.js';
import {SULFURIC_LAND as LAND,SULFURIC_PASSAGE,getSulfuricGround,createSulfuricTerrainData} from './sulfuric-biome.js';
import {SULFURIC_VENTS,SULFURIC_POOLS} from './sulfuric-biome-data.js';
import {createSulfuricTunnelGeometry} from './sulfuric-passage-geometry.js';
import {createBackgroundSmokeTexture} from './background-smoke-texture.js';
import {SulfuricGeyserRenderer} from './sulfuric-geyser-renderer.js';
import {SulfuricPondRenderer} from './sulfuric-pond-renderer.js';
import {SulfurCactusRenderer} from './sulfur-cactus-renderer.js';
import {matchEntranceRock} from './entrance-rock-surface.js';
import {createFumaroleRockGeometry,createFumaroleCrustGeometry,createSulfuricCrystalGeometry} from './sulfuric-geology-anatomy.js';
import {capRenderDistance} from './render-distance.js';
export const SULFUR_GEOLOGY_LIMITS=Object.freeze({range:110,vents:16});

/** Fixed terrain and bounded mineral/vent batches, identical on every device. */
export class SulfuricBiomeRenderer{
  constructor(materials,cliffSurface={}, {decorateMaterial}={}){
    this.group=new THREE.Group();this.group.name='sulfuric-land';this.disposed=false;this.time={value:0};
    this.geometries=[];this.materials=[];this.instances=[];this.texture=createBackgroundSmokeTexture(128);
    const ownMaterial=m=>{this.materials.push(m);return m;},ownGeometry=g=>{this.geometries.push(g);return g;};
    const stone=ownMaterial(new THREE.MeshStandardMaterial({name:'sulfuric-ground',color:0xffffff,vertexColors:true,roughness:.94,normalMap:materials?.rock?.normalMap??null,normalScale:new THREE.Vector2(.6,.6)}));
    const dark=ownMaterial(new THREE.MeshStandardMaterial({name:'sulfuric-basalt',color:0xffffff,vertexColors:true,roughness:.97,normalMap:materials?.rock?.normalMap??null}));
    const sulfur=ownMaterial(new THREE.MeshStandardMaterial({name:'sulfuric-sulfur',color:0xe2c763,vertexColors:true,roughness:.88}));
    const salt=ownMaterial(new THREE.MeshStandardMaterial({name:'sulfuric-salt',color:0xffffff,vertexColors:true,roughness:.71,metalness:.015}));
    const data=createSulfuricTerrainData(),terrain=new THREE.BufferGeometry();
    terrain.setAttribute('position',new THREE.BufferAttribute(data.positions,3));terrain.setIndex(new THREE.BufferAttribute(data.indices,1));
    const colors=new Float32Array(data.positions.length),tint=new THREE.Color();
    for(let i=0;i<data.positions.length/3;i++){
      const x=data.positions[i*3]*25,y=data.positions[i*3+2]*25;
      const shade=.91+.045*Math.sin(x/67+y/113)*Math.cos(y/89)+.025*Math.sin(x/210-y/170);
      tint.setRGB(shade,shade,shade);
      colors.set(tint.toArray(),i*3);
    }
    terrain.setAttribute('color',new THREE.BufferAttribute(colors,3));
    const uv=new Float32Array(data.positions.length/3*2);for(let i=0;i<data.positions.length/3;i++){uv[i*2]=data.positions[i*3]/4;uv[i*2+1]=data.positions[i*3+2]/4;}
    terrain.setAttribute('uv',new THREE.BufferAttribute(uv,2));terrain.computeVertexNormals();terrain.computeBoundingSphere();
    const ground=new THREE.Mesh(ownGeometry(carveSaltGeyserShaft(terrain)),stone);ground.name='sulfuric-authored-ground';this.group.add(ground);
    // The shared irregular perimeter supplies the real rim. The former
    // rectangular ridge must not remain as a wall inside the expanded land.
    const tunnelMaterial=ownMaterial(new THREE.MeshStandardMaterial({name:'sulfur-entry-transition',color:0xffffff,vertexColors:true,roughness:.94,map:materials?.rock?.map??null,normalMap:materials?.rock?.normalMap??null,normalScale:new THREE.Vector2(.65,.65),side:THREE.DoubleSide}));
    tunnelMaterial.forceSinglePass=true;
    const tunnelGeometry=ownGeometry(createSulfuricTunnelGeometry());matchEntranceRock(tunnelMaterial,tunnelGeometry,materials?.rock,cliffSurface);
    const tunnel=new THREE.Mesh(tunnelGeometry,tunnelMaterial);tunnel.name='shell-field-sulfur-arch';this.group.add(tunnel);
    const transform=new THREE.Object3D();
    const batch=(geometry,material,count,name)=>{const mesh=new THREE.InstancedMesh(ownGeometry(geometry),material,count);mesh.name=name;this.instances.push(mesh);this.group.add(mesh);return mesh;};
    const chimneys=batch(createFumaroleRockGeometry(),dark,SULFURIC_VENTS.length,'sulfuric-fumarole-chimneys');
    const mineralCrust=batch(createFumaroleCrustGeometry(),sulfur,SULFURIC_VENTS.length,'sulfuric-fumarole-mineral-crust');
    const crystals=batch(createSulfuricCrystalGeometry(),salt,SULFURIC_VENTS.length*6,'sulfur-crystal-outcrops');
    let crystal=0;
    SULFURIC_VENTS.forEach(([x,y,size],i)=>{
      const z=getSulfuricGround(x,y);transform.position.set(x/25,z/25+size,y/25);transform.scale.set(size,size*2,size);transform.rotation.set(0,i*.8,.08*Math.sin(i));transform.updateMatrix();chimneys.setMatrixAt(i,transform.matrix);mineralCrust.setMatrixAt(i,transform.matrix);
      for(let j=0;j<6;j++){
        const angle=j/6*Math.PI*2+i,px=x+Math.cos(angle)*40*size,py=y+Math.sin(angle)*40*size,h=.55+(j%3)*.38;
        transform.position.set(px/25,getSulfuricGround(px,py)/25+h/2,py/25);transform.scale.set(1,h,1);transform.rotation.set(.15*Math.cos(angle),angle,.18*Math.sin(angle));transform.updateMatrix();crystals.setMatrixAt(crystal++,transform.matrix);
      }
    });
    this.ponds=new SulfuricPondRenderer(materials);this.group.add(this.ponds.group);
    const steamMaterial=ownMaterial(new THREE.MeshBasicMaterial({color:0xeee3b0,map:this.texture,transparent:true,opacity:.40,depthWrite:false,side:THREE.DoubleSide}));
    steamMaterial.forceSinglePass=true;
    steamMaterial.onBeforeCompile=shader=>{
      shader.uniforms.sulfurTime=this.time;
      shader.vertexShader=`uniform float sulfurTime;varying float sulfurFade;\n${shader.vertexShader}`.replace('#include <project_vertex>',`
        vec4 puff=instanceMatrix*vec4(0.,0.,0.,1.);float seed=puff.x*.13+puff.z*.19+puff.y*.37;
        float cycle=fract(sulfurTime*.065+seed);sulfurFade=sin(cycle*3.14159);
        puff.y+=cycle*4.;puff.x+=sin(sulfurTime*.17+seed)*.6;
        vec4 mvPosition=modelViewMatrix*puff;
        mvPosition.xy+=position.xy*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz))*(.65+cycle*.55);
        gl_Position=projectionMatrix*mvPosition;`);
      shader.fragmentShader=`varying float sulfurFade;\n${shader.fragmentShader}`.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=sulfurFade;');
    };
    steamMaterial.customProgramCacheKey=()=> 'sulfuric-soft-steam-v1';
    const steam=batch(new THREE.PlaneGeometry(1,1),steamMaterial,SULFURIC_VENTS.length*5,'sulfuric-steam');steam.frustumCulled=false;
    SULFURIC_VENTS.forEach(([x,y,size],i)=>{for(let j=0;j<5;j++){
      transform.position.set(x/25+.3*Math.sin(j*2+i),(getSulfuricGround(x,y)/25)+size*2+j*1.2,y/25+.3*Math.cos(j+i));
      transform.rotation.set(0,0,0);transform.scale.set((1.5+j*.55)*size,(2+j*.7)*size,1);transform.updateMatrix();steam.setMatrixAt(i*5+j,transform.matrix);
    }});
    for(const mesh of this.instances){
      mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();mesh.castShadow=false;mesh.receiveShadow=mesh!==steam;
      mesh.userData.ventInstances={perVent:mesh.count/SULFURIC_VENTS.length,matrices:mesh.instanceMatrix.array.slice()};
    }
    this.geologyEntries=SULFURIC_VENTS.map(([x,y,size],id)=>({id,position:new THREE.Vector3(x/25,getSulfuricGround(x,y)/25+size,y/25),radius:3*size+10,distance:Infinity}));
    this.geologyCandidates=[];this.geologyCamera=new THREE.Vector3(Infinity,Infinity,Infinity);this.geologyRange=null;
    this.visibleVents=null;
    for(const material of this.materials)if(material.isMeshStandardMaterial&&material!==tunnelMaterial)decorateMaterial?.(material);
    this.geysers=new SulfuricGeyserRenderer();this.group.add(this.geysers.group);
    this.cacti=new SulfurCactusRenderer();this.group.add(this.cacti.group);
    this.minX=Math.min(LAND.minX,...SULFURIC_POOLS.map(([x,,radius])=>x-radius*2.2));
  }
  update(camera,time,reducedMotion=false,simulationTime=time,quality={}){
    if(this.disposed)return;
    const x=camera.x*25,y=camera.z*25,dx=Math.max(this.minX-x,0,x-LAND.maxX),dy=Math.max(LAND.minY-y,0,y-SULFURIC_PASSAGE.frontY);
    this.group.visible=Math.hypot(dx,dy)<5000;this.time.value=reducedMotion?0:time;
    this.ponds.update(simulationTime,reducedMotion);
    this.geysers.update(simulationTime,reducedMotion,camera,quality);
    this.cacti.update(camera,quality);
    this.updateGeology(camera,quality);
  }
  /** Whole-vent groups preserve every authored instance transform. Near/far
   * selection changes only the bounded matrix pool, never prototype quality. */
  updateGeology(camera,quality={}){
    const range=capRenderDistance(quality,SULFUR_GEOLOGY_LIMITS.range);
    if(this.geologyRange===range&&this.geologyCamera.distanceToSquared(camera)<.16)return;
    this.geologyRange=range;this.geologyCamera.copy(camera);this.geologyCandidates.length=0;
    for(const entry of this.geologyEntries){entry.distance=entry.position.distanceToSquared(camera);
      if(entry.distance<(range+entry.radius)**2)this.geologyCandidates.push(entry);}
    this.geologyCandidates.sort((a,b)=>a.distance-b.distance||a.id-b.id);
    this.geologyCandidates.length=Math.min(this.geologyCandidates.length,SULFUR_GEOLOGY_LIMITS.vents);
    const selected=this.geologyCandidates.map(entry=>entry.id),key=selected.join(',');if(key===this.visibleVents)return;
    this.visibleVents=key;
    for(const mesh of this.instances){
      const {perVent,matrices}=mesh.userData.ventInstances;
      for(let index=0;index<selected.length;index++){
        const from=selected[index]*perVent,to=index*perVent;
        mesh.instanceMatrix.array.set(matrices.subarray(from*16,(from+perVent)*16),to*16);
      }
      mesh.count=selected.length*perVent;mesh.visible=mesh.count>0;
      if(mesh.count){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();}
    }
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;this.instances.forEach(m=>m.dispose());this.geometries.forEach(g=>g.dispose());
    this.materials.forEach(m=>m.dispose());this.texture.dispose();this.geysers.dispose();this.ponds.dispose();this.cacti.dispose();this.group.removeFromParent();this.group.clear();
  }
}
