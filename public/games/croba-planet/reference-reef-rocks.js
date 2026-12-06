import { getSeabedHeight } from './seabed.js';
import { WATER_LEVEL } from './terrain.js';
import { ARCTIC_CHANNEL_TUBES } from './arctic-shallow-channel-data.js';
import { SPIRES_FLOOR_ROCKS } from './spires-floor-rock-data.js';

// Each list is hand placed across a bank. Radii, height and position use
// simulation units. Leave the bright sediment route open down the middle.
const arctic=[
  [-5160,-94,44,25,32,.31],[-5100,-108,49,29,39,.63],[-5015,-119,55,33,45,.28],
  [-4920,-118,43,32,41,1.10],[-4780,-104,56,28,47,.57],[-4672,-99,44,31,34,2.1],
  [-5178,169,48,31,38,.51],[-5120,192,50,37,44,2.6],[-5038,207,54,31,39,.3],
  [-4930,240,54,40,49,.55],[-4779,249,61,45,43,.77],[-4635,234,61,39,47,1.2],
  [-4525,254,58,43,50,2.8],[-4447,266,48,31,36,.75],
];
const kelp=[
  [-4515,-4183,45,35,57,.51],[-4443,-4117,51,40,68,1.34],[-4353,-4048,53,43,71,2.8],
  [-4275,-3971,44,36,64,.55],[-4160,-3855,48,34,65,2.3],
  [-4453,-4381,50,36,58,.38],[-4370,-4341,57,38,77,1.1],[-4290,-4306,53,37,75,.22],
  [-4192,-4233,47,33,69,2.7],[-4110,-4150,50,37,73,.65],[-4016,-4092,50,37,61,.38],
];

function seat([x,y,rx,ry,height,heading],finish,index) {
  const supportZ=getSeabedHeight(x,y),c=Math.cos(heading),s=Math.sin(heading);
  let low=supportZ;
  for(let i=0;i<12;i++){
    const angle=i*Math.PI/6,dx=Math.cos(angle)*rx,dy=Math.sin(angle)*ry;
    low=Math.min(low,getSeabedHeight(x+dx*c+dy*s,y-dx*s+dy*c));
  }
  const h=Math.min(height,(WATER_LEVEL-27-low)/.8);
  return Object.freeze({id:`${finish}-reef-rock-${index}`,source:'marine',size:'rock',
    biome:finish==='arctic'?'arctic-shallow-channel':'blue-kelp-forest',
    habitat:'marine',finish,x,y,rx,ry,height:h,heading,style:index%3,
    supportZ,z:low-h*.2});
}

export const REFERENCE_REEF_ROCKS=Object.freeze([
  ...arctic.map((site,index)=>seat(site,'arctic',index)).filter(rock=>!ARCTIC_CHANNEL_TUBES.some(tube=>
    Math.hypot(rock.x-tube.x,rock.y-tube.y)<Math.max(rock.rx,rock.ry)+tube.radius+2)),
  ...kelp.map((site,index)=>seat(site,'kelp',index)),
  ...SPIRES_FLOOR_ROCKS,
]);
