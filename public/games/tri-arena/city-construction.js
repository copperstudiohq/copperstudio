export const CITY_DEMOLITION = Object.freeze({
  pay: 150,
  fraction: .8,
  site: Object.freeze({ x: 0, y: 0, z: -37.5 }),
  office: Object.freeze({ x: 6, y: 0, z: -35 }),
  bounds: Object.freeze({ minX: -3.6, maxX: 3.6, minZ: -36, maxZ: -31.6 }),
});

export function atCityDemolitionSite(point) {
  const { bounds } = CITY_DEMOLITION;
  return point.x >= bounds.minX - .15 && point.x <= bounds.maxX + .15
    && point.z >= bounds.minZ - .15 && point.z <= bounds.maxZ + .15 && point.y >= 0 && point.y <= 4.5;
}

/** An old masonry workshop with openings and structural supports, built from ordinary city cells. */
export function addCityConstructionSite(size, put) {
  const { bounds } = CITY_DEMOLITION;
  const minX = Math.round(bounds.minX / size), maxX = Math.round(bounds.maxX / size);
  const minZ = Math.round(bounds.minZ / size), maxZ = Math.round(bounds.maxZ / size);
  const extra = { feature: 'demolition-workshop' };
  for (let x = minX; x < maxX; x++) for (let z = minZ; z < maxZ; z++) {
    put(x, 0, z, 'concrete', 0x918579, extra);
    if (x < maxX - 4 || z >= minZ + 3) put(x, 19, z, 'metal', 0x79594b, extra);
    if (x !== minX && x !== maxX - 1 && z !== minZ && z !== maxZ - 1) continue;
    for (let y = 1; y < 19; y++) {
      if (z === minZ && Math.abs(x) < 5 && y < 13) continue;
      const window = (z === minZ || z === maxZ - 1) && Math.abs(x) >= 8 && Math.abs(x) <= 13 && y >= 7 && y <= 13;
      put(x, y, z, window ? 'glass' : 'brick', window ? 0x829598 : 0x957064, extra);
    }
  }
  for (const x of [minX - 4, maxX + 3]) for (const z of [minZ - 1, maxZ]) {
    for (let y = 0; y < 7; y++) {
      put(x, y, z, 'metal', y % 4 < 2 ? 0xe7a342 : 0x423e37, { feature: 'construction-marker' });
    }
  }
}
