import * as THREE from './vendor/three.module.js';

/** Bake rigid details into a few material batches. Independently hidden cut
 * caps stay separate; animation continues to move complete limb groups. */
export function batchSuitParts(group,keep=new Set()){
 const batches=new Map(),sources=new Set(),retained=new Set([...keep].map(mesh=>mesh.geometry));
 const append=(target,values)=>{for(let i=0;i<values.length;i++)target.push(values[i]);};
 for(const mesh of [...group.children]){
  if(!mesh.isMesh||keep.has(mesh))continue;
  mesh.updateMatrix();const geometry=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone();geometry.applyMatrix4(mesh.matrix);
  if(!['position','normal','uv'].every(name=>geometry.hasAttribute(name))){geometry.dispose();throw new TypeError('Suit parts require position, normal and UV attributes before batching.');}
  let data=batches.get(mesh.material);if(!data){data={position:[],normal:[],uv:[],color:[],hasColor:false};batches.set(mesh.material,data);}
  for(const name of ['position','normal','uv'])append(data[name],geometry.attributes[name].array);
  const color=geometry.getAttribute('color');
  if(color){append(data.color,color.array);data.hasColor=true;}
  else for(let i=0;i<geometry.attributes.position.count;i++)data.color.push(1,1,1);
  geometry.dispose();sources.add(mesh.geometry);group.remove(mesh);
 }
 for(const geometry of sources)if(!retained.has(geometry))geometry.dispose();
 for(const [material,data] of batches){
  const geometry=new THREE.BufferGeometry();
  for(const name of ['position','normal','uv'])geometry.setAttribute(name,new THREE.Float32BufferAttribute(data[name],name==='uv'?2:3));
  if(data.hasColor)geometry.setAttribute('color',new THREE.Float32BufferAttribute(data.color,3));
  geometry.computeBoundingSphere();const mesh=new THREE.Mesh(geometry,material);mesh.name='suit-'+material.name+'-batch';mesh.renderOrder=20;mesh.frustumCulled=false;group.add(mesh);
 }
}
