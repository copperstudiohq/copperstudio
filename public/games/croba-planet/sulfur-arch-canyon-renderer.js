import * as THREE from './vendor/three.module.js';
import {SULFUR_ARCH_PIECES} from './sulfur-arch-canyon-data.js';

const MATERIAL_NAMES={basalt:'sulfur-concept-canyon-rock',sulfur:'sulfur-concept-sulfur',salt:'sulfur-concept-salt'};
/** Fixed prepared geology in three material pools. Collision uses these exact
 * triangles; renderer only reflects simulation Y/Z and reverses the winding. */
export class SulfurArchCanyonRenderer{
  constructor({decorateMaterial,pieces=SULFUR_ARCH_PIECES}={}){
    this.group=new THREE.Group();this.group.name='sulfur-concept-arch-canyon';this.disposed=false;this.batches={};
    const data=Object.fromEntries(Object.keys(MATERIAL_NAMES).map(key=>[key,{positions:[],normals:[],colors:[],uvs:[],entries:[]}]));
    for(const piece of pieces){
      const starts=Object.fromEntries(Object.entries(data).map(([id,d])=>[id,d.positions.length/3]));
      for(let f=0;f<piece.indices.length;f+=3){
        const n=piece.normals.slice(f,f+3);
        // Mineral deposits use a continuous world-space field in the shader.
        // Assigning whole triangles creates large artificial gold wedges.
        const material=piece.materialId==='salt'?'salt':piece.materialId==='sulfur'?'sulfur':'basalt',d=data[material];
        const ao=piece.materialId==='salt'?.55+.12*Math.max(0,n[2]):.38+.20*Math.max(0,n[2])+.025*Math.sin(f*1.7)**2;
        for(const corner of[0,2,1]){
          const offset=piece.indices[f+corner]*3,[x,y,z]=piece.vertices.slice(offset,offset+3);
          d.positions.push(x/25,z/25,y/25);d.normals.push(n[0],n[2],n[1]);
          d.colors.push(ao,ao,ao);d.uvs.push(x/75+z/113,y/75+z/97);
        }
      }
      for(const[id,d]of Object.entries(data)){
        const start=starts[id],count=d.positions.length/3-start;if(!count)continue;
        const b=piece.bounds,box=new THREE.Box3(new THREE.Vector3(b.minX/25,b.minZ/25,b.minY/25),new THREE.Vector3(b.maxX/25,b.maxZ/25,b.maxY/25));
        d.entries.push({id:piece.id,start,count,box,sphere:box.getBoundingSphere(new THREE.Sphere()),visible:null});
      }
    }
    for(const[id,d]of Object.entries(data)){
      const geometry=new THREE.BufferGeometry();
      for(const[name,array,size]of[['position',d.positions,3],['normal',d.normals,3],['color',d.colors,3],['uv',d.uvs,2]])geometry.setAttribute(name,new THREE.Float32BufferAttribute(array,size));
      const index=new THREE.BufferAttribute(new Uint32Array(d.positions.length/3),1);index.setUsage(THREE.DynamicDrawUsage);geometry.setIndex(index);
      geometry.boundingBox=new THREE.Box3();geometry.boundingSphere=new THREE.Sphere();
      const name=id==='basalt'&&pieces!==SULFUR_ARCH_PIECES?'sulfur-concept-basalt':MATERIAL_NAMES[id];
      const material=new THREE.MeshStandardMaterial({name,color:0xffffff,vertexColors:true,roughness:.92,metalness:0});
      decorateMaterial?.(material);
      const mesh=new THREE.Mesh(geometry,material);mesh.name=`sulfur-arch-${id}-batch`;mesh.castShadow=false;mesh.receiveShadow=true;this.group.add(mesh);
      mesh.visible=d.positions.length>0;if(!d.positions.length)geometry.setDrawRange(0,0);
      this.batches[id]={mesh,geometry,material,index,entries:d.entries,bounds:new THREE.Box3()};
    }
    this.group.userData={prepared:true,triangles:pieces.reduce((sum,p)=>sum+p.indices.length/3,0),pieces:pieces.length};this.update();
  }
  update(camera,range=150){
    if(this.disposed)return;
    const eye=camera?.position??camera,valid=eye&&[eye.x,eye.y,eye.z].every(Number.isFinite),distance=Number.isFinite(range)&&range>0?Math.min(range,180):150;
    let any=false;
    for(const batch of Object.values(this.batches)){
      let changed=false;
      for(const entry of batch.entries){const visible=!valid||entry.sphere.center.distanceToSquared(eye)<(distance+entry.sphere.radius)**2;if(visible!==entry.visible){entry.visible=visible;changed=true;}}
      if(changed){
        let cursor=0;batch.bounds.makeEmpty();
        for(const entry of batch.entries)if(entry.visible){for(let i=entry.start;i<entry.start+entry.count;i++)batch.index.array[cursor++]=i;batch.bounds.union(entry.box);}
        batch.index.needsUpdate=true;batch.geometry.setDrawRange(0,cursor);batch.mesh.visible=cursor>0;batch.geometry.boundingBox.copy(batch.bounds);
        if(cursor)batch.bounds.getBoundingSphere(batch.geometry.boundingSphere);else batch.geometry.boundingSphere.makeEmpty();
      }
      any||=batch.mesh.visible;
    }
    this.group.visible=any;
  }
  dispose(){if(this.disposed)return;this.disposed=true;for(const b of Object.values(this.batches)){b.geometry.dispose();b.material.dispose();}this.group.removeFromParent();this.group.clear();}
}
