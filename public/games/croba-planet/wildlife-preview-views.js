import {updateWoodlons} from './woodlons.js';
import {updatePenguins} from './alien-penguins.js';
import {updateHogwongs} from './tundra-hogwongs.js';
import {updateVoidFish} from './void-fish.js';
import {updateFrostHounds} from './frost-hounds.js';
import {updateLanternJellyfish} from './lantern-jellyfish.js';
import {updateCrabMovement} from './crab-movement.js';
import {updateFauna} from './fauna.js';
import {updateTreeStalkers} from './tree-stalker.js';
import {updateTuskjawSharks} from './tuskjaw-shark.js';
import {updateSulfurLizards} from './sulfur-lizards.js';

// Camera offsets are in simulation units: forward, side, height, focus height.
// Each view advances the same wildlife controller used during expeditions.
export const EXTRA_WILDLIFE_VIEWS={
  woodlon:{key:'woodlons',advance:updateWoodlons,camera:[40,95,60,15],motion:'Browsing and walking'},
  'three-eye-penguin':{key:'penguins',advance:updatePenguins,camera:[50,110,45,20],motion:'Colony movement'},
  'tundra-hogwong':{key:'hogwongs',advance:updateHogwongs,camera:[90,212,80,30],motion:'Grazing and walking'},
  'void-fish':{key:'voidFish',advance:updateVoidFish,camera:[65,195,70,0],motion:'Deep-water patrol',water:true},
  'frost-hound':{key:'frostHounds',advance:updateFrostHounds,camera:[65,205,64,0],motion:'Reef patrol',water:true},
  'lantern-jellyfish':{key:'jellyfish',advance:updateLanternJellyfish,camera:[112,275,-65,-60],motion:'Bell pulses and trailing tentacles',water:true},
  'coral-crab':{key:'crabs',advance:updateCrabMovement,camera:[38,67,35,13],motion:'Seabed walk and claw movement',water:true},
  'ice-isopod':{key:'isopods',advance:updateFauna,camera:[35,75,31,9],motion:'Crawling and antenna motion',water:true},
  'ice-centipede':{key:'centipedes',advance:updateFauna,camera:[-720,1410,785,55],motion:'Glacier patrol'},
  'tree-stalker':{key:'treeStalkers',advance:updateTreeStalkers,camera:[130,242,100,90],motion:'Stillness and stalking'},
  'tuskjaw-shark':{key:'tuskjawSharks',advance:updateTuskjawSharks,camera:[210,690,142,8],motion:'Patrol and jet propulsion',water:true},
  'sulfur-maw-lizard':{key:'sulfurLizards',advance:updateSulfurLizards,camera:[38,77,43,9],motion:'Ground movement and basking'},
};

export function selectWildlifeSpecimen(world,profile){
  const population=world[profile.key]??[];
  if(profile.key==='jellyfish')return population.find(animal=>animal.giant)??population[0];
  if(profile.key==='voidFish')return population.find(animal=>animal.z>-1300&&animal.z<-500)??population[0];
  return population[0];
}
