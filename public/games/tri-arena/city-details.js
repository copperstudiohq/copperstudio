/** Fine, fully destructible city models. All dimensions below are metres. */
export function addCityDetails({ cellSize: s, buildings, put, box }) {
  if (!(s > 0) || !Array.isArray(buildings) || typeof put !== 'function' || typeof box !== 'function') {
    throw new TypeError('City details require a voxel builder and building layout.');
  }
  const index = value => Math.round(value / s);
  const block = (x, y, z, width, height, depth, material, color, extra) => {
    const x0 = index(x), y0 = index(y), z0 = index(z);
    const x1 = index(x + width) - 1, y1 = index(y + height) - 1, z1 = index(z + depth) - 1;
    if (x1 >= x0 && y1 >= y0 && z1 >= z0) box(x0, y0, z0, x1, y1, z1, material, color, extra);
  };
  const voxel = (x, y, z, material, color, extra) => put(index(x), index(y), index(z), material, color, extra);

  for (const [number, building] of buildings.entries()) {
    const x0 = building.minIX * s, x1 = (building.maxIX + 1) * s;
    const z0 = building.minIZ * s, z1 = (building.maxIZ + 1) * s;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, roof = building.roofY;
    const trim = number % 2 ? 0xb67c51 : 0xddd2b5;
    const extra = feature => ({ buildingId: building.id, feature });
    const faces = [{ axis: 'z', plane: z1, start: x0, end: x1, sign: 1 },
      { axis: 'z', plane: z0, start: x0, end: x1, sign: -1 },
      { axis: 'x', plane: x0, start: z0, end: z1, sign: -1 },
      { axis: 'x', plane: x1, start: z0, end: z1, sign: 1 }];
    for (const face of faces) {
      const panel = (u, y, width, height, depth, material, color, feature) => {
        const plane = face.plane - (face.sign < 0 ? depth : 0);
        if (face.axis === 'z') block(u, y, plane, width, height, depth, material, color, extra(feature));
        else block(plane, y, u, depth, height, width, material, color, extra(feature));
      };
      for (let floor = 0; floor < building.floors; floor++) {
        const bottom = .8 + floor * 4 + .8;
        for (let u = face.start + 1.6; u + 1.6 <= face.end - .4; u += 4) {
          panel(u - s, bottom - s, 1.6 + 2 * s, s, .4, 'concrete', trim, 'window-sill');
          panel(u - s, bottom, s, 1.6, s, 'metal', trim, 'window-frame');
          panel(u + 1.6, bottom, s, 1.6, s, 'metal', trim, 'window-frame');
          panel(u - s, bottom + 1.6, 1.6 + 2 * s, s, s, 'concrete', trim, 'window-frame');
          panel(u + .6, bottom, s, 1.6, s, 'metal', trim, 'window-mullion');
          panel(u, bottom + .6, 1.6, s, s, 'metal', trim, 'window-mullion');
        }
      }
      // Narrow cornices and a real roof guardrail give each facade a finer silhouette.
      panel(face.start, roof - s, face.end - face.start, s, .4, 'concrete', trim, 'cornice');
      panel(face.start, roof + .8, face.end - face.start, s, s, 'metal', 0x526d70, 'roof-rail');
      for (let u = face.start; u < face.end; u += 1.6) panel(u, roof, s, .8, s, 'metal', 0x526d70, 'roof-rail');
    }
    const opening = building.door, doorLeft = opening.minIX * s, doorRight = (opening.maxIX + 1) * s;
    block(doorLeft - s, .8, z1, s, 2.6, s, 'metal', trim, extra('door-frame'));
    block(doorRight, .8, z1, s, 2.6, s, 'metal', trim, extra('door-frame'));
    block(doorLeft - s, 3.2, z1, doorRight - doorLeft + 2 * s, s, s, 'metal', trim, extra('door-frame'));
    // Retracted panels leave the middle of the entrance open for walking.
    for (const x of [doorLeft, doorRight - .4]) {
      block(x, .8, z1, .4, 2.4, s, 'wood', 0xa56845, extra('door-panel'));
      block(x, 1.6, z1 + s, s, .4, s, 'metal', 0xbfc6b5, extra('door-handle'));
    }
    if (number === 3 || number === 5) {
      for (let x = doorLeft - .4; x < doorRight + .4; x += s) {
        block(x, 3.4, z1, s, s, 1, 'metal', index(x) % 2 ? 0xb66d45 : 0x8caaa2, extra('awning'));
      }
    }
    // Hollow rooftop ventilation cabinet with separate louvres and a hatch handle.
    const vx = x0 + 3.2, vz = z0 + 3.2;
    block(vx, roof, vz, 1.6, s, 1.6, 'metal', 0x6a7c7b, extra('roof-vent'));
    for (const x of [vx, vx + 1.4]) block(x, roof + s, vz, s, .8, 1.6, 'metal', 0x899a93, extra('roof-vent'));
    for (const z of [vz, vz + 1.4]) block(vx, roof + s, z, 1.6, .8, s, 'metal', 0x899a93, extra('roof-vent'));
    for (let slat = 0; slat < 4; slat++) block(vx + slat * .4, roof + 1, vz, s, s, 1.6, 'metal', 0xb2b9a5, extra('roof-louvre'));
    block(cx, roof, cz, 1.6, s, 1.2, 'metal', 0x536d6d, extra('roof-hatch'));
    block(cx + .6, roof + s, cz + .4, .4, s, s, 'metal', 0xc3bda3, extra('roof-hatch'));

    for (let floor = 0; floor < building.floors; floor++) {
      const fy = .8 + floor * 4, sx = x0 + 1.6, sz = z0 + 2.4;
      for (let step = 0; step < 20; step++) {
        block(sx, fy, sz + step * .4, 1.6, (step + 1) * s, .4, 'wood', step % 2 ? 0xa08661 : 0x907451, extra('stairs'));
        for (const x of [sx - s, sx + 1.6]) {
          block(x, fy + (step + 1) * s + .8, sz + step * .4, s, .4, .4, 'metal', 0x69807c, extra('stairs'));
          if (step % 4 === 0) block(x, fy, sz + step * .4, s, (step + 1) * s + .8, s, 'metal', 0x69807c, extra('stairs'));
        }
      }
      const furniture = extra('furniture');
      // Table and computer, with individual legs, screen, stand and keyboard.
      block(cx - .8, fy + .8, cz - .4, 1.6, s, .8, 'wood', 0xa77b50, furniture);
      for (const x of [cx - .8, cx + .6]) for (const z of [cz - .4, cz + .2]) block(x, fy, z, s, .8, s, 'wood', 0x7d6142, furniture);
      block(cx, fy + 1, cz, s, .4, s, 'metal', 0x384d50, furniture);
      block(cx - .4, fy + 1.4, cz, 1, .6, s, 'metal', 0x31464b, furniture);
      block(cx - .2, fy + 1.6, cz - s, .6, s, s, 'glass', 0x8bb8ae, furniture);
      block(cx - .4, fy + 1, cz - .4, .8, s, s, 'metal', 0x596f6c, furniture);
      for (const z of [cz - 1.2, cz + .8]) {
        block(cx - .4, fy + .4, z, .8, s, .6, 'wood', 0x9b7754, furniture);
        for (const x of [cx - .4, cx + .2]) for (const zz of [z, z + .4]) block(x, fy, zz, s, .4, s, 'wood', 0x6d5943, furniture);
        block(cx - .4, fy + .6, z + .4, .8, .6, s, 'wood', 0x9b7754, furniture);
      }
      const sofaX = x1 - 2.8, sofaZ = z0 + 1.2;
      for (const x of [sofaX, sofaX + 1.6]) for (const z of [sofaZ, sofaZ + .6]) block(x, fy, z, s, .4, s, 'wood', 0x574e3a, furniture);
      block(sofaX, fy + .4, sofaZ, 1.8, .4, .8, 'wood', 0x718f88, furniture);
      block(sofaX, fy + .8, sofaZ + .6, 1.8, .6, s, 'wood', 0x718f88, furniture);
      for (const x of [cx - 1.2, cx + 1]) block(x, fy, z0 + .4, s, 1.8, .4, 'wood', 0x8a6847, furniture);
      for (const y of [0, .6, 1.2, 1.8]) {
        block(cx - 1.2, fy + y, z0 + .4, 2.4, s, .4, 'wood', 0xa08055, furniture);
        if (y < 1.8) for (let book = 0; book < 8; book++) block(cx - 1 + book * .2, fy + y + s, z0 + .4, s, .4, s,
          'wood', [0x9b6551, 0x638d87, 0xc1aa72, 0x7a8194][book % 4], furniture);
      }
    }
  }

  function tree(x, z, number) {
    const extra = { feature: 'tree', propId: `tree-${number}` };
    // Rounded lobes use the fine grid directly rather than subdivided coarse cubes.
    for (const [ox, oy, oz, radius] of [[0, 4.2, 0, 1.8], [.8, 4.8, .2, 1.2], [-.6, 4.6, -.4, 1.2]]) {
      for (let ix = index(x + ox - radius); ix <= index(x + ox + radius); ix++) for (let iy = index(oy - radius); iy <= index(oy + radius); iy++) for (let iz = index(z + oz - radius); iz <= index(z + oz + radius); iz++) {
        const dx = (ix + .5) * s - x - ox, dy = ((iy + .5) * s - oy) * 1.15, dz = (iz + .5) * s - z - oz;
        if (dx * dx + dy * dy + dz * dz <= radius * radius) put(ix, iy, iz, 'foliage', iy % 3 === 0 ? 0x7d9a5b : 0x5d804d, { ...extra, part: 'leaves' });
      }
    }
    block(x - s, 0, z - s, .4, 3.4, .4, 'wood', 0x785b3e, { ...extra, part: 'trunk' });
    for (const sign of [-1, 1]) for (let step = 0; step <= 7; step++) block(x + sign * step * s - s, 2.8 + step * .2, z - s, .4, .4, .4, 'wood', 0x806344, { ...extra, part: 'branch' });
  }
  [[-8, -8], [8, 8], [-8, 8], [8, -8], [-5, 33], [5, 33],
    [-53, -49], [-53, 12], [53, -38], [53, 32], [-31, 53], [27, 53],
  ].forEach(([x, z], i) => tree(x * .8, z * .8, i));

  function car(x, z, number) {
    const rotate = number >= 4, extra = { feature: 'car', propId: `car-${number}` };
    const color = [0xb85e50, 0xd3bc78, 0x729ba2, 0x87966e][number % 4];
    const local = (ix, iy, iz, material, tint, part = 'body') => {
      const u = (ix + .5) * s, v = (iz + .5) * s;
      put(index((rotate ? x + v : x + u) - s / 2), iy, index((rotate ? z - u : z + v) - s / 2), material, tint, { ...extra, part });
    };
    const piece = (x0, y0, z0, x1, y1, z1, material, tint, part) => {
      for (let ix = index(x0); ix < index(x1); ix++) for (let iy = index(y0); iy < index(y1); iy++) for (let iz = index(z0); iz < index(z1); iz++) local(ix, iy, iz, material, tint, part);
    };
    piece(-.6, .2, -1.6, .6, .6, 1.6, 'metal', 0x3f5154, 'chassis');
    piece(-1, .6, -2.2, 1, 1, 2.2, 'metal', color);
    piece(-.8, 1, -2.4, .8, 1.2, -.8, 'metal', color, 'hood');
    piece(-.8, 1, 1.2, .8, 1.2, 2.2, 'metal', color, 'boot');
    piece(-1, 1.8, -.6, 1, 2, 1.2, 'metal', color, 'roof');
    for (let row = 0; row < 4; row++) {
      const y = 1 + row * s, front = -.8 + Math.floor(row / 2) * s, rear = 1.2 - Math.floor(row / 2) * s;
      piece(-.8, y, front, .8, y + s, front + s, 'glass', 0x93bdc1, 'windshield');
      piece(-.8, y, rear - s, .8, y + s, rear, 'glass', 0x93bdc1, 'rear-window');
      for (const xx of [-1, .8]) piece(xx, y, front, xx + s, y + s, rear, 'glass', 0x93bdc1, 'side-window');
    }
    for (const xx of [-1, .8]) {
      piece(xx, 1, .2, xx + s, 1.8, .4, 'metal', color, 'door-pillar');
      piece(xx, 1, -.8, xx + s, 1.8, -.6, 'metal', color, 'door-pillar');
      piece(xx, 1, 1, xx + s, 1.8, 1.2, 'metal', color, 'door-pillar');
    }
    for (const zz of [-2.4, 2.2]) {
      piece(-.8, .6, zz, .8, .8, zz + s, 'metal', 0xaeb8aa, 'bumper');
      for (const xx of [-.8, .4]) piece(xx, .8, zz, xx + .4, 1, zz + s, 'glass', zz < 0 ? 0xf1df9b : 0xb9684c, 'light');
    }
    for (const xx of [-1.2, .8]) for (const zz of [-1.4, 1.4]) {
      for (let iy = 0; iy < 4; iy++) for (let iz = index(zz - .4); iz < index(zz + .4); iz++) {
        if (((iy + .5) * s - .4) ** 2 + ((iz + .5) * s - zz) ** 2 <= .17) for (let ix = index(xx); ix < index(xx + .4); ix++) local(ix, iy, iz, 'wood', 0x2f3939, 'wheel');
      }
      piece(xx, .2, zz - s, xx + .4, .6, zz + s, 'metal', 0xa6b1a3, 'wheel-hub');
    }
  }
  [[-15, -33], [-15, 2], [14, -4], [14, 30], [-30, 14], [0, -15], [31, -15]].forEach(([x, z], i) => car(x * .8, z * .8, i));

  let lamp = 0;
  const lampLocations = [-11, 19].flatMap(x => [-35, -7, 21, 37].map(z => [x, z]));
  lampLocations.push([-45, -41], [-45, 28], [44, -33], [44, 37], [-11, -53], [18, 53]);
  for (const [x, z] of lampLocations) {
    const xx = x * .8, zz = z * .8, extra = { feature: 'lamp', propId: `lamp-${lamp++}` };
    block(xx - s, 0, zz - s, .6, s, .6, 'metal', 0x526469, { ...extra, part: 'base' });
    block(xx, s, zz, s, 4.4, s, 'metal', 0x485b60, { ...extra, part: 'stem' });
    block(xx - 1.4, 4.4, zz, 1.6, s, s, 'metal', 0x485b60, { ...extra, part: 'arm' });
    block(xx - 1.4, 4.2, zz - s, .6, s, .6, 'glass', 0xf2dda4, { ...extra, part: 'bulb' });
    block(xx - 1.6, 4.4, zz - .4, 1, s, .8, 'metal', 0x76877c, { ...extra, part: 'shade' });
  }
  for (const z of [25, 32]) for (const x of [-6, 3]) {
    const xx = x * .8, zz = z * .8, extra = { feature: 'bench' };
    for (const leg of [0, 2.2]) block(xx + leg, 0, zz, s, .6, .8, 'metal', 0x536a64, extra);
    for (let slat = 0; slat < 3; slat++) block(xx, .6, zz + slat * s, 2.4, s, s, 'wood', 0xa28559, extra);
    block(xx, .6, zz + .6, s, .8, s, 'metal', 0x536a64, extra);
    block(xx + 2.2, .6, zz + .6, s, .8, s, 'metal', 0x536a64, extra);
    for (let slat = 0; slat < 3; slat++) block(xx, .8 + slat * s, zz + .6, 2.4, s, s, 'wood', 0xa28559, extra);
  }
  [[-21, 23], [21, -22], [-7, -21], [23, 8]].forEach(([x, z], number) => {
    const xx = x * .8, zz = z * .8, extra = { feature: 'barrel', explosiveGroup: `barrel-${number}` };
    for (let ix = -2; ix <= 2; ix++) for (let iz = -2; iz <= 2; iz++) if (ix * ix + iz * iz <= 5) {
      for (let iy = 0; iy < 6; iy++) voxel(xx + ix * s, iy * s, zz + iz * s, 'explosive', iy === 1 || iy === 4 ? 0x724b3b : 0xc96642, extra);
    }
  });
}
