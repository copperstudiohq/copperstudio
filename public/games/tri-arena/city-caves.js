/** Thin, connected rock shells create a real underground city layer without solid-volume fill. */
export const CITY_CAVES = Object.freeze({ floorY: -8, ceilingY: -.4, minY: -12, stairWidth: 3.2,
  headroom: 3.2, consumeRadius: 1.4, consumeMaxRadius: 2.5, consumeLimit: 512, consumeParticles: 24 });
const STAIRS = Object.freeze([{ x: 0, z: 15, dx: 0, dz: -1 }, { x: 7.6, z: 4.8, dx: 1, dz: 0 }]);
const ORE_VEINS = Object.freeze([
  { id: 'east-lower', x: 12, z: -5.2, approach: { x: 10, y: -8, z: -5.2 } },
  { id: 'east-upper', x: 12, z: 6.4, approach: { x: 10, y: -8, z: 6.4 } },
  { id: 'west-lower', x: -12, z: -6.4, approach: { x: -10, y: -8, z: -6.4 } },
]);

function stairAt(x, z) {
  for (const stair of STAIRS) {
    const along = (x - stair.x) * stair.dx + (z - stair.z) * stair.dz;
    const across = (x - stair.x) * -stair.dz + (z - stair.z) * stair.dx;
    if (along >= 0 && along < 16 && Math.abs(across) < CITY_CAVES.stairWidth / 2) {
      return { stair, along, across, floorY: -Math.floor((along + 1e-7) / .4) * .2 };
    }
  }
  return null;
}

/** Authoring omits only these surface pixels; the rest of the city stays at the same coordinates. */
export function isCaveEntrance(ix, iz, cellSize = .2) {
  const at = stairAt((ix + .5) * cellSize, (iz + .5) * cellSize);
  return Boolean(at && at.floorY + CITY_CAVES.headroom > CITY_CAVES.ceilingY);
}

export function addCityCaves({ cellSize: s, halfSize, put, box }) {
  const min = -Math.round(halfSize / s), max = -min - 1;
  const floor = Math.round(CITY_CAVES.floorY / s) - 1, ceiling = Math.round(CITY_CAVES.ceilingY / s) - 1;
  const extra = feature => ({ terrain: true, cave: true, feature });
  const clearForStairs = (x, y, z) => {
    const at = stairAt((x + .5) * s, (z + .5) * s);
    return at && Math.abs(at.across) < CITY_CAVES.stairWidth / 2 - s
      && (y + .5) * s > at.floorY && (y + .5) * s < at.floorY + CITY_CAVES.headroom;
  };
  const rock = (x, y, z, feature = 'cave-wall', color = 0x484b50) => {
    if (clearForStairs(x, y, z)) return;
    const worldX = (x + .5) * s, worldY = (y + .5) * s, worldZ = (z + .5) * s;
    const vein = feature === 'cave-partition' && worldY > -7.6 && worldY < -4.8
      && ORE_VEINS.find(vein => Math.abs(worldX - vein.x) < .7 && Math.abs(worldZ - vein.z) < 1.6);
    put(x, y, z, vein ? 'copper-ore' : 'rock', vein ? (x + y + z) % 3 ? 0xc98b46 : 0xe7b66b : color,
      vein ? { ...extra('copper-ore'), veinId: vein.id } : extra(feature));
  };
  box(min, floor, min, max, floor, max, 'rock', 0x3e454b, extra('cave-floor'));
  for (let u = min; u <= max; u++) for (let y = floor + 1; y <= ceiling; y++) {
    rock(min, y, u); rock(max, y, u); rock(u, y, min); rock(u, y, max);
  }
  // Rippling partitions divide nine chambers. Wide rounded arches keep every room connected.
  for (const axis of ['x', 'z']) for (const position of [-12, 12]) {
    let previous = Math.round(position / s);
    for (let u = Math.round(-30 / s); u <= Math.round(30 / s); u++) {
      const worldU = (u + .5) * s, ripple = Math.round(Math.sin(worldU * .32 + position) * 1.5);
      const at = Math.round(position / s) + ripple;
      for (let y = floor + 1; y <= ceiling; y++) {
        const arch = [-20, 0, 20].some(center => {
          const d = Math.abs(worldU - center);
          return d < 2 && (y + .5) * s < CITY_CAVES.floorY + 3.2 + .6 * Math.sqrt(1 - (d / 2) ** 2);
        });
        if (arch) continue;
        for (let v = Math.min(previous, at); v <= Math.max(previous, at); v++) {
          rock(axis === 'x' ? v : u, y, axis === 'x' ? u : v, 'cave-partition', y % 5 ? 0x494c50 : 0x535454);
        }
      }
      previous = at;
    }
  }
  for (const [px, pz] of [[-20, -20], [20, 20], [-20, 20], [20, -20], [-4, -24], [4, 24]]) {
    for (let x = Math.round((px - .8) / s); x <= Math.round((px + .8) / s); x++) {
      for (let z = Math.round((pz - .8) / s); z <= Math.round((pz + .8) / s); z++) {
        for (let y = floor + 1; y <= ceiling; y++) {
          const radius = .6 + .08 * Math.sin(y * .6);
          if (((x + .5) * s - px) ** 2 + ((z + .5) * s - pz) ** 2 <= radius ** 2) rock(x, y, z, 'cave-pillar', 0x505054);
        }
      }
    }
  }
  for (const stair of STAIRS) {
    const crossX = -stair.dz, crossZ = stair.dx;
    for (let step = 0; step < 40; step++) {
      const top = -step * s, iy = Math.round(top / s) - 1;
      for (let across = -8; across < 8; across++) for (let depth = 0; depth < 2; depth++) {
        const distance = step * .4 + (depth + .5) * s, lateral = (across + .5) * s;
        const x = Math.floor((stair.x + stair.dx * distance + crossX * lateral) / s);
        const z = Math.floor((stair.z + stair.dz * distance + crossZ * lateral) / s);
        put(x, iy, z, 'rock', step % 2 ? 0x77756a : 0x686b66, extra('cave-stairs'));
        if (across === -8 || across === 7) {
          for (let supportY = floor + 1; supportY < iy; supportY++) put(x, supportY, z, 'rock', 0x535858, extra('cave-stair-wall'));
        }
        if (depth === 1 && iy - 1 > floor) put(x, iy - 1, z, 'rock', 0x5d625f, extra('cave-stairs'));
      }
    }
  }
  const chambers = [];
  for (const x of [-24, 0, 24]) for (const z of [-24, 0, 24]) {
    chambers.push({ x: stairAt(x, z) ? x + 4 : x, y: CITY_CAVES.floorY, z });
  }
  return { floorY: CITY_CAVES.floorY, ceilingY: CITY_CAVES.ceilingY,
    oreVeins: ORE_VEINS.map(vein => ({ id: vein.id, point: { x: vein.x, y: -6.4, z: vein.z }, approach: { ...vein.approach } })),
    entrances: STAIRS.map(stair => ({ x: stair.x - stair.dx * .2, y: 0, z: stair.z - stair.dz * .2,
      direction: { x: stair.dx, y: 0, z: stair.dz }, landing: { x: stair.x + stair.dx * 16, y: CITY_CAVES.floorY, z: stair.z + stair.dz * 16 } })),
    chambers, lights: [...chambers.map(point => ({ ...point, y: point.y + 3 })), ...STAIRS.map(stair => ({ x: stair.x, y: .8, z: stair.z }))] };
}
