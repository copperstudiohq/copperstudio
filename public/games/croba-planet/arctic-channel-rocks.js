import {getSeabedHeight} from './seabed.js';
import {ARCTIC_CHANNEL_GRID as GRID} from './arctic-shallow-channel-data.js';
import {WATER_LEVEL} from './terrain.js';

/** Re-seat the few legacy boulders inside the shallows on the raised bed.
 * Use the lowest point on the footprint so banks cannot leave a floating
 * edge. Narrow a footprint where it would otherwise straddle a steep drop. */
export function anchorArcticChannelRock(rock){
  const radius=Math.max(rock.rx,rock.ry);
  if(rock.source!=='marine'||rock.x+radius<GRID.minX||rock.x-radius>GRID.maxX
    ||rock.y+radius<GRID.minY||rock.y-radius>GRID.maxY)return Object.freeze(rock);
  const supportZ=getSeabedHeight(rock.x,rock.y);
  const c=Math.cos(rock.heading),s=Math.sin(rock.heading);
  for(const factor of [1,.85,.70,.56,.42,.30,.20,.10,.04,.015,.005]){
    const rx=rock.rx*factor,ry=rock.ry*factor;
    let low=supportZ,high=supportZ;
    for(let i=0;i<12;i++){
      const direction=i*Math.PI/6,dx=Math.cos(direction)*rx,dy=Math.sin(direction)*ry;
      const z=getSeabedHeight(rock.x+dx*c+dy*s,rock.y-dx*s+dy*c);
      low=Math.min(low,z);high=Math.max(high,z);
    }
    const height=Math.min(rock.height,53,(WATER_LEVEL-27-low)/.8);
    if(high-low<=height*.28){
      const z=low-height*.2;
      if(factor===1&&height===rock.height&&Math.abs(z-rock.z)<.000002
        &&Math.abs(supportZ-rock.supportZ)<.000002)return Object.freeze(rock);
      return Object.freeze({...rock,rx,ry,supportZ,height,z});
    }
  }
  const height=Math.min(rock.height,53,(WATER_LEVEL-27-supportZ)/.8);
  return Object.freeze({...rock,rx:rock.rx*.015,ry:rock.ry*.015,supportZ,height,z:supportZ-height*.2});
}
