export const CITY_GARAGE = Object.freeze({ name: 'South Plaza Garage', x: 0, z: 30, turn: 0, accessX: 2.4, accessZ: 26.4 });
export const CITY_GEAR_SHOP = Object.freeze({ name: 'Roadside Gear Shop', x: 5.8, z: 17, accessX: 5.8, accessZ: 14 });

export function atCityCounter(player, counter) {
  return Math.abs(player.y) <= 1.2 && Math.hypot(player.x - counter.accessX, player.z - counter.accessZ) <= 2.2;
}

const signLetters = {
  G: ['111', '100', '101', '101', '111'],
  A: ['010', '101', '111', '101', '101'],
  R: ['110', '101', '110', '101', '101'],
  E: ['111', '100', '110', '100', '111'],
};

function voxelBuilder(site, size, put, feature) {
  const originX = Math.round(site.x / size), originZ = Math.round(site.z / size);
  return (x0, y0, z0, x1, y1, z1, material, color) => {
    for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) {
      put(originX + x, y, originZ + z, material, color, { feature });
    }
  };
}

function sign(block, word, z, y, color) {
  for (const [letterIndex, letter] of [...word].entries()) {
    const start = word.length * 2 - 2 - letterIndex * 4;
    for (const [line, row] of signLetters[letter].entries()) {
      for (const [column, pixel] of [...row].entries()) {
        if (pixel === '1') block(start - column, y - line, z, start - column + 1, y - line + 1, z + 1, 'metal', color);
      }
    }
  }
}

/** The two storefronts use real, destructible city voxels. Both entrances face north. */
export function addCityStorefronts(size, put) {
  const bay = voxelBuilder(CITY_GARAGE, size, put, 'garage');
  bay(-13, 0, -14, -12, 14, 14, 'brick', 0x708482);
  bay(12, 0, -14, 13, 14, 14, 'brick', 0x708482);
  bay(-12, 0, 13, 12, 14, 14, 'brick', 0x596e6b);
  bay(-14, 14, -15, 14, 15, 15, 'metal', 0x8c634b);
  bay(-13, 15, -15, 13, 20, -14, 'metal', 0x24423d);
  for (const side of [-13, 12]) bay(side, 0, -15, side + 1, 15, -14, 'metal', 0xc28b5b);
  sign(bay, 'GARAGE', -16, 19, 0xf3d7a2);

  const shop = voxelBuilder(CITY_GEAR_SHOP, size, put, 'gear-shop');
  shop(-12, 0, -11, -11, 14, 11, 'brick', 0xa59577);
  shop(11, 0, -11, 12, 14, 11, 'brick', 0xa59577);
  shop(-11, 0, 10, 11, 14, 11, 'brick', 0xa59577);
  shop(-12, 14, -11, 12, 15, 11, 'metal', 0x356760);
  for (const [start, end] of [[-11, -3], [3, 11]]) {
    shop(start, 0, -11, end, 4, -10, 'brick', 0x4c8276);
    shop(start, 4, -11, end, 12, -10, 'glass', 0xa9d2ce);
    shop(start, 12, -11, end, 14, -10, 'metal', 0x356760);
  }
  shop(-3, 12, -11, 3, 14, -10, 'metal', 0x356760);
  for (let x = -12; x < 12; x += 2) {
    shop(x, 12, -13, x + 2, 13, -11, 'metal', x % 4 === 0 ? 0x4c8276 : 0xe7d2a7);
  }
  shop(-11, 15, -11, 11, 20, -10, 'metal', 0x223f3b);
  sign(shop, 'GEAR', -12, 19, 0xe6e1ab);
}
