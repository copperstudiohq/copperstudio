import { getSeabedHeight } from './seabed.js';
import { WATER_LEVEL } from './terrain.js';
import { getWorldRockSandSurface, getWorldRockTopSurface } from './world-rock-sand.js';

/** @typedef {{id:string,x:number,y:number,height:number,width:number,heading:number,z?:number,rockId?:string}} KelpRoot */

/** Resolve fixed plant locations against the current rock poses once per scene.
 * Rock-top clumps have explicit hosts. Seabed clumps acquire a host only where
 * their root is covered by the rock's actual triangles above the floor.
 * @param {ReadonlyArray<import('./world-rock-geometry.js').WorldRock>} rocks */
export function createKelpRockAnchors(rocks) {
  const marineRocks = rocks.filter(rock => rock.habitat === 'marine');
  const byId = new Map(marineRocks.map(rock => [rock.id, rock]));
  const candidates = marineRocks.map(rock => ({ rock, radius: Math.max(rock.rx, rock.ry) }));

  /** @template {KelpRoot} T @param {T} plant */
  return function anchor(plant, { upright = false } = {}) {
    let host, surface;
    if (plant.rockId) {
      host = byId.get(plant.rockId);
      if (!host) return null;
      surface = rockSurface(host, plant.x, plant.y);
      if (!surface || surface.z <= getSeabedHeight(plant.x, plant.y)) return null;
      if (surface.z + plant.height > WATER_LEVEL - 10) return null;
    } else {
      for (const { rock, radius } of candidates) {
        if (Math.abs(rock.x - plant.x) > radius || Math.abs(rock.y - plant.y) > radius) continue;
        const contact = rockSurface(rock, plant.x, plant.y);
        if (!contact || contact.z <= (surface?.z ?? plant.z)) continue;
        host = rock;
        surface = contact;
      }
      if (!surface) return plant;
    }

    // Keep an upright kelp column's original canopy height.
    const height = upright ? plant.z + plant.height - surface.z : plant.height;
    if (height <= 0) return null;
    const { x, y, z } = surface.normal;
    return { ...plant, z: surface.z, height, rockId: host.id, normal: upright ? undefined : [x, z, y] };
  };
}

function rockSurface(rock, x, y) {
  return getWorldRockSandSurface(rock, x, y) ?? getWorldRockTopSurface(rock, x, y);
}
