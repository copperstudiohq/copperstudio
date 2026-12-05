import * as THREE from './vendor/three.module.js';

export const EXPLORER_GLOVE_PALETTE=Object.freeze({cloth:0xb6c1c4,navy:0x28404f,rubber:0x26383f,thread:0xd5dbd9,copper:0x9e6d4e,steel:0x87999f});
const FINGERS=Object.freeze([[-.048,.049],[-.016,.069],[.018,.064],[.048,.043]].map(p=>Object.freeze(p)));
const THUMB=Object.freeze([[-.055,-.037,.029],[-.080,-.003,.004],[-.071,.028,-.032],[-.035,.025,-.051]].map(p=>Object.freeze(p)));

/** Small tileable warp/weft relief. Data textures work in browsers and model
 * capture without a canvas; every device receives the same pressure fabric. */
function clothMaps(size=128){
  const color=new Uint8Array(size*size*4),normal=new Uint8Array(size*size*4),TAU=Math.PI*2;
  const height=(x,y)=>{
    const warp=Math.cos(x/4*TAU),weft=Math.cos(y/4*TAU),over=((Math.floor(x/4)+Math.floor(y/4))%2+2)%2;
    return(over?warp*.7+weft*.25:warp*.25+weft*.7)+Math.sin(x/size*TAU*3+y/size*TAU*2)*.10;
  };
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4,h=height(x,y),shade=Math.round(246+h*5);
    color[i]=color[i+1]=color[i+2]=shade;color[i+3]=255;
    const dx=(height(x+1,y)-height(x-1,y))*.24,dy=(height(x,y+1)-height(x,y-1))*.24,length=Math.hypot(dx,dy,1);
    normal[i]=Math.round(128-dx/length*127);normal[i+1]=Math.round(128-dy/length*127);normal[i+2]=Math.round(128+127/length);normal[i+3]=255;
  }
  const texture=data=>{const t=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(6,10);t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.needsUpdate=true;return t;};
  const map=texture(color);map.colorSpace=THREE.SRGBColorSpace;
  return{map,normalMap:texture(normal)};
}

function closedTaper(builder,kind,a,b,r0,r1,color){
  const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),axis=end.clone().sub(start);
  const rotation=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.clone().normalize()));
  return builder.add(kind,new THREE.CylinderGeometry(r1,r0,axis.length(),24,8,false),start.add(end).multiplyScalar(.5).toArray(),[1,1,1],[rotation.x,rotation.y,rotation.z],color);
}

/** Narrow surface-following strips give abrasion a dark cut and pale rubbed
 * edge. Their geometry stays local to the worn panel, not a repeating scratch
 * texture across every finger and cloth surface. */
function abrasion(builder,kind,surface,a,b,width,color,offset=.00018,front=1){
  const rows=6,position=[],uv=[],indices=[],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy),nx=-dy/length,ny=dx/length;
  for(let row=0;row<=rows;row++){
    const t=row/rows,jag=Math.sin(t*Math.PI)*Math.sin(t*9.3)*width*.36,w=width*(.18+.82*Math.sin(t*Math.PI));
    for(const side of[-1,1]){
      const x=a[0]+dx*t+nx*(side*w+jag),y=a[1]+dy*t+ny*(side*w+jag);
      position.push(x,y,surface(x,y)+front*offset);uv.push(t,(side+1)/2);
    }
    if(row<rows){const at=row*2,next=at+2;indices.push(...(front>0?[at,next,at+1,at+1,next,next+1]:[at,at+1,next,at+1,next+1,next]));}
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
  builder.add(kind,geometry,[0,0,0],[1,1,1],[0,0,0],color);
}

function addWear(builder){
  const b=builder,regions=[];
  const record=(kind,name,build)=>{const start=(b.parts.get(kind)?.position.length??0)/3;build();regions.push({kind,name,start,count:b.parts.get(kind).position.length/3-start});};
  const shell=(cx,cy,cz,rx,ry,rz,front=1)=>(x,y)=>cz+front*rz*Math.sqrt(Math.max(0,1-((x-cx)/rx)**2-((y-cy)/ry)**2));
  const scratch=(kind,surface,a,c,width,front=1)=>{
    abrasion(b,kind,surface,a,c,width,0x152a36,.00016,front);
    abrasion(b,kind,surface,a,c,width*.35,0x71858c,.00023,front);
  };
  FINGERS.forEach(([x,y],i)=>{
    const radius=(.017-i*.0011)*.88,surface=shell(x,y+.009,-.020,radius,.017,.010,-1);
    record('rubber',`knuckle-${i}`,()=>{
      scratch('rubber',surface,[x-radius*.60,y+.013],[x+radius*.42,y+.005],.00047,-1);
      if(i<3)scratch('rubber',surface,[x-radius*.25,y+.003],[x+radius*.48,y-.001],.00034,-1);
    });
  });
  record('rubber','back-panel-scuffs',()=>{
    const surface=shell(.006,-.014,.069,.049,.064,.006);
    scratch('rubber',surface,[-.021,.009],[.004,-.004],.00065);
    scratch('rubber',surface,[-.014,-.001],[.016,-.016],.00043);
    scratch('rubber',surface,[-.003,-.036],[.022,-.042],.0005);
  });
  // A torn outer repair patch rests on the existing solid navy panel. The
  // ragged edge exposes only that liner; the pressure sleeve remains closed.
  const lining=shell(.059,-.258,.141,.039,.072,.008);
  const edge=[[.040,-.206],[.060,-.202],[.075,-.210],[.069,-.213],[.073,-.217],[.067,-.220],[.071,-.224],[.062,-.229],[.041,-.229]];
  record('grip','torn-wrist-patch',()=>{
    const outline=new THREE.Shape();edge.forEach(([x,y],i)=>i?outline.lineTo(x,y):outline.moveTo(x,y));outline.closePath();
    const geometry=new THREE.ExtrudeGeometry(outline,{depth:.0007,bevelEnabled:false,steps:1}),p=geometry.attributes.position;
    for(let i=0;i<p.count;i++)p.setZ(i,lining(p.getX(i),p.getY(i))+.00018+p.getZ(i));
    geometry.computeVertexNormals();b.add('grip',geometry,[0,0,0],[1,1,1],[0,0,0],0xc4cccc);
  });
  record('grip','frayed-outer-seam',()=>{
    for(let i=2;i<7;i++){
      const [x,y]=edge[i],direction=i%2?1:-1,z=lining(x,y)+.00085;
      b.link('grip',[x-.0006,y,z],[x+.0012,y+direction*.0016,z+.0002],.00038,0x91a3aa);
      if(i%2===0)b.link('grip',[x,y-.0005,z],[x+.0018,y-direction*.0012,z+.00015],.00028,0xc3cecf);
    }
  });
  record('metal','copper-clasp-scratches',()=>{
    const rotate=([x,y])=>[.070+x*Math.cos(-.16)-y*Math.sin(-.16),-.173+x*Math.sin(-.16)+y*Math.cos(-.16)];
    for(const y of[-.001,.001]){
      const a=rotate([-.006,y]),c=rotate([.0045,y-.0007]);
      abrasion(b,'metal',()=>.0775,a,c,.00018,0x495b64,.00005);
      abrasion(b,'metal',()=>.0775,a,c,.00007,0x9ea8aa,.00011);
    }
  });
  return regions;
}

/** Refined glove construction supplied with the existing three-bucket supply
 * builder. Its palm/finger paths retain the established held-tool grip frame. */
export function buildExplorerGlove(builder,{firstPerson=true}={}){
  const b=builder,P=EXPLORER_GLOVE_PALETTE;b.clothNoise=true;
  const palm=new THREE.SphereGeometry(1,32,20),points=palm.attributes.position;
  for(let i=0;i<points.count;i++){
    const x=points.getX(i),y=points.getY(i),z=points.getZ(i),wrist=1-.14*Math.max(0,-y);
    points.setXYZ(i,.007+x*.066*wrist,-.008+y*.091,.037+z*.034);
  }
  palm.computeVertexNormals();b.add('grip',palm,[0,0,0],[1,1,1],[0,0,0],P.cloth);
  b.sphere('grip',[-.034,-.035,.026],[.040,.058,.035],0x9fadb2,24);
  b.sphere('rubber',[.006,-.014,.069],[.049,.064,.006],P.rubber,24);
  // Tailored sleeve and a separate pressure seal fit the original cropped
  // forearm, so phone framing and the physical yo-yo anchor stay unchanged.
  closedTaper(b,'grip',[.012,-.09,.043],[.026,-.18,.067],.035,.043,P.cloth);
  closedTaper(b,'grip',[.026,-.17,.067],[.065,-.33,.13],.048,.067,0xabb7bb);
  b.sphere('grip',[.059,-.258,.141],[.039,.072,.008],P.navy,24);
  b.add('rubber',new THREE.TorusGeometry(.047,.007,8,24),[.026,-.17,.067],[1,1,1],[Math.PI/2,0,-.14],P.rubber);
  for(let ring=0;ring<5;ring++){
    const t=ring/4;
    b.add('rubber',new THREE.TorusGeometry(.038+t*.006,.0028,6,24),[.016+t*.009,-.11-t*.045,.048+t*.015],[1,1,1],[Math.PI/2,0,-.14],ring%2?0x40525b:P.rubber);
  }
  const fingerPaths=[];
  const finger=(path,radius,endRadius,cloth)=>{
    const curve=new THREE.CatmullRomCurve3(path.map(p=>new THREE.Vector3(...p))),segments=32,sides=16;
    const geometry=new THREE.TubeGeometry(curve,segments,1,sides,false),position=geometry.attributes.position;
    for(let row=0;row<=segments;row++){
      const t=row/segments,center=curve.getPointAt(t),fold=Math.exp(-(((t-.38)/.075)**2))+Math.exp(-(((t-.72)/.06)**2));
      const r=THREE.MathUtils.lerp(radius,endRadius,t)*(1-.035*fold+.018*Math.sin(t*Math.PI*4));
      for(let side=0;side<=sides;side++){
        const index=row*(sides+1)+side;
        position.setXYZ(index,center.x+(position.getX(index)-center.x)*r,center.y+(position.getY(index)-center.y)*r,center.z+(position.getZ(index)-center.z)*r);
      }
    }
    geometry.computeVertexNormals();b.add('grip',geometry,[0,0,0],[1,1,1],[0,0,0],cloth);
    const tip=path.at(-1);b.sphere('rubber',tip,[endRadius,endRadius*.95,endRadius],P.rubber,16);
    fingerPaths.push(path.map(p=>[...p]));return curve;
  };
  FINGERS.forEach(([x,y],i)=>{
    const r=.017-i*.0011,path=[[x,y-.010,.030],[x,y+.010,-.015],[x,y-.011,-.049],[x,y-.039,-.037]];
    finger(path,r,r*.78,P.cloth);
    // Thin overlapping impact pads follow the phalanges. The flexible sleeve
    // remains continuous beneath them instead of joining disconnected beads.
    b.sphere('rubber',[x,y+.009,-.020],[r*.88,.017,.010],P.navy,16);
    b.sphere('rubber',[x,y-.013,-.057],[r*.79,.011,.004],0x334a56,12);
    for(let crease=0;crease<2;crease++)b.link('rubber',[x-r*.62,y-.010-crease*.006,-.064],[x+r*.62,y-.010-crease*.006,-.064],.0012,0x61747d);
    b.link('grip',[x-r*.67,y-.020,.042],[x-r*.67,y+.002,.019],.0009,P.thread);
    for(let stitch=0;stitch<3;stitch++)b.link('grip',[x-r*.75,y-.018+stitch*.006,.040-stitch*.006],[x-r*.60,y-.017+stitch*.006,.039-stitch*.006],.00055,P.thread);
  });
  finger(THUMB,.023,.016,0xaab8bc);
  b.sphere('rubber',[-.043,.028,-.063],[.022,.013,.004],P.navy,20);
  // Fitted panel edges and small bar tacks sit just above the padded back.
  for(const sign of[-1,1]){
    b.link('grip',[sign*.039,-.058,.067],[sign*.032,.010,.066],.0011,P.thread);
    for(let stitch=0;stitch<7;stitch++)b.link('grip',[sign*.040,-.053+stitch*.009,.068],[sign*.034,-.050+stitch*.009,.070],.00065,P.thread);
  }
  for(const x of[-.020,.012,.040])b.link('grip',[x,-.043,.075],[x*.86,.019,.075],.0012,0x8d9fa7);
  // A low copper latch and recessed steel fasteners add wear without growing
  // the hand silhouette or placing a sharp floating plate near the grip.
  b.box('metal',[.070,-.173,.070],[.023,.022,.010],P.steel,[0,0,-.16]);
  b.box('metal',[.070,-.173,.076],[.017,.006,.003],P.copper,[0,0,-.16]);
  for(const dy of[-.006,.006])b.sphere('metal',[.070,-.173+dy,.077],[.0023,.0023,.0013],0x6a7c84,8);
  b.link('metal',[.058,-.183,.077],[.078,-.186,.077],.00065,0x5d727b);
  const wearRegions=addWear(b);
  const model=b.finish('explorer-insulated-glove',{firstPerson}),maps=clothMaps();
  let triangles=0;
  for(const mesh of model.children){
    triangles+=(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3;
    if(mesh.name.endsWith('-grip')){mesh.material.map=maps.map;mesh.material.normalMap=maps.normalMap;mesh.material.normalScale.set(.16,.16);mesh.material.roughness=.88;mesh.material.needsUpdate=true;}
    if(mesh.name.endsWith('-rubber'))mesh.material.roughness=.76;
  }
  if(triangles>18000){model.dispose();maps.map.dispose();maps.normalMap.dispose();throw new Error('Explorer glove exceeds its 18,000-triangle budget.');}
  model.userData={fingerCount:5,knuckleCount:9,sleeve:true,gloved:true,exposedSkin:false,gripOrigin:[0,0,0],fingerPaths,triangleCount:triangles,fabricTextures:[maps.map,maps.normalMap],
    wear:{localized:true,pressureLiningIntact:true,exposedSkin:false,backing:'navy',regions:wearRegions}};
  const release=model.dispose;let disposed=false;
  model.dispose=()=>{if(disposed)return;disposed=true;release();maps.map.dispose();maps.normalMap.dispose();};return model;
}
