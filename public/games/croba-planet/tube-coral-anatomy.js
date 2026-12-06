import * as THREE from './vendor/three.module.js';

export const TUBE_CORAL_TRIANGLE_BUDGET = 480;
const SIDES = 14, TAU = Math.PI * 2;
const OUTER = [0, .24, .49, .72, 1];
const INNER = [.025, ...OUTER.slice(1)];
const WIDTH = [.70, .66, .72, .77, .82];
// Each opening has six vertices. Alternating lengths, widths and offsets break
// up the holes while keeping each one within its own strip of living tissue.
export const TUBE_CORAL_PORES = Object.freeze([
  [1, 1, .56, .48, .68, .47], [2, 1, .38, .52, .63, .51], [3, 2, .45, .39, .46, .28],
  [1, 8, .45, .58, .68, .39], [2, 9, .56, .44, .72, .50], [3, 9, .52, .39, .51, .29],
].map(Object.freeze));
const HOLE = [[-.31,-.42],[.25,-.50],[.50,-.04],[.20,.46],[-.25,.48],[-.50,.06]];
const BORDER = [
  [0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,7,6],
  [2,3,8],[2,8,7],[3,0,9],[3,9,8],[0,4,9],
];
const wave = Array.from({length: SIDES}, (_, i) => {
  const angle = i * TAU / SIDES;
  return Math.sin(angle + .4) + .29 * Math.sin(angle * 3 - .2);
});
const waveMin = Math.min(...wave), waveSpan = Math.max(...wave) - waveMin;
const lipHeight = side => .958 + .042 * (wave[side % SIDES] - waveMin) / waveSpan;

function point(t, u, inner = false) {
  let band = 0;
  while (band < OUTER.length - 2 && t > OUTER[band + 1]) band++;
  const f = (t - OUTER[band]) / (OUTER[band + 1] - OUTER[band]);
  const angle = u * TAU, rib = .012 * Math.sin(angle * 5 + t * 1.4) + .009 * Math.cos(angle * 3 - t * 1.7);
  const wall = inner ? .113 - .035 * t : 0;
  const radius = THREE.MathUtils.lerp(WIDTH[band], WIDTH[band + 1], f) + rib - wall;
  const sample = u * SIDES, side = Math.floor(sample);
  const lip = THREE.MathUtils.lerp(lipHeight(side), lipHeight(side + 1), sample - side);
  return [
    .128 * t ** 1.5 + Math.cos(angle) * radius,
    t - (1 - lip + (inner ? .009 : .007)) * t ** 8,
    .033 * Math.sin(t * Math.PI) + Math.sin(angle) * radius * (.94 + .06 * t),
  ];
}

function wallColor(t, u, kind) {
  const flecks = .9 + .1 * Math.sin(u * TAU * 3 + t * 1.5) ** 2;
  if (kind === 'inner') {
    const light = (.15 + .85 * t ** 2.8) * flecks;
    return [light * .72, light * .85, light];
  }
  const base = (1 - THREE.MathUtils.smoothstep(t, .14, .67)) * .9;
  return [(.26 + base * .31) * flecks, (.58 + base * .19) * flecks, (.98 - base * .68) * flecks];
}

class Tissue {
  positions = [];
  uv = [];
  colors = [];
  indices = [];

  vertex(position, u, v, color) {
    const index = this.positions.length / 3;
    this.positions.push(...position);
    this.uv.push(u, v);
    this.colors.push(...color);
    return index;
  }

  triangle(a, b, c, inward) {
    if (inward) this.indices.push(a, b, c);
    else this.indices.push(a, c, b);
  }

  geometry(kind, seamRows = 0) {
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    result.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    result.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    result.setIndex(this.indices);
    result.computeVertexNormals();
    const normal = result.attributes.normal, smooth = new THREE.Vector3();
    for (let row = 0; row < seamRows; row++) {
      const a = row * (SIDES + 1), b = a + SIDES;
      smooth.set(normal.getX(a) + normal.getX(b), normal.getY(a) + normal.getY(b), normal.getZ(a) + normal.getZ(b)).normalize();
      normal.setXYZ(a, smooth.x, smooth.y, smooth.z);
      normal.setXYZ(b, smooth.x, smooth.y, smooth.z);
    }
    result.userData = {organicTube: true, part: kind, openEnded: kind !== 'deep-bottom'};
    result.computeBoundingBox();
    result.computeBoundingSphere();
    return result;
  }
}

function growthPore(row, side, u, v, width, height) {
  const t = OUTER[row], span = OUTER[row + 1] - t;
  return HOLE.map(([x, y]) => [(side + u + x * width) / SIDES, t + (v + y * height) * span]);
}

function tubeWall(kind, levels, pores) {
  const wall = new Tissue(), inward = kind === 'inner', stride = SIDES + 1;
  for (const [row, t] of levels.entries()) for (let side = 0; side <= SIDES; side++) {
    const u = side / SIDES;
    wall.vertex(point(t, u, inward), u, row / (levels.length - 1), wallColor(t, u, kind));
  }
  for (let row = 0; row < levels.length - 1; row++) for (let side = 0; side < SIDES; side++) {
    const a = row * stride + side, b = a + 1, c = b + stride, d = a + stride;
    const opening = pores.find(pore => pore.row === row && pore.side === side);
    if (!opening) {
      wall.triangle(a, b, c, inward);
      wall.triangle(a, c, d, inward);
      continue;
    }
    const holes = opening.loop.map(([u, t]) => wall.vertex(point(t, u, inward), u,
      (row + (t - levels[row]) / (levels[row + 1] - levels[row])) / (levels.length - 1), wallColor(t, u, kind)));
    const ring = [a, b, c, d, ...holes];
    for (const [i, j, k] of BORDER) wall.triangle(ring[i], ring[j], ring[k], inward);
  }
  if (inward) addPoreLinings(wall, pores);
  return wall.geometry(kind, levels.length);
}

function addPoreLinings(wall, pores) {
  for (const {loop} of pores) {
    const outer = loop.map(([u, t]) => wall.vertex(point(t, u), u, t, [.57,.72,.92]));
    const inner = loop.map(([u, t]) => wall.vertex(point(t, u, true), u, t, [.24,.32,.52]));
    for (const [i, a] of outer.entries()) {
      const next = (i + 1) % outer.length;
      wall.triangle(a, inner[i], outer[next], true);
      wall.triangle(outer[next], inner[i], inner[next], true);
    }
  }
}

function mouth() {
  const rim = new Tissue(), stride = SIDES + 1;
  for (let band = 0; band < 3; band++) for (let side = 0; side <= SIDES; side++) {
    const u = side / SIDES, outer = point(1, u), inner = point(1, u, true);
    const position = band === 0 ? outer : band === 2 ? inner
      : [(outer[0]+inner[0])*.5, lipHeight(side), (outer[2]+inner[2])*.5];
    const light = band === 1 ? 1 : band === 0 ? .56 : .38;
    rim.vertex(position, u, band * .14, [light*.88,light*.96,light]);
  }
  for (let band = 0; band < 2; band++) for (let side = 0; side < SIDES; side++) {
    const a = band * stride + side, b = a + 1, c = b + stride, d = a + stride;
    rim.triangle(a, b, c, false);
    rim.triangle(a, c, d, false);
  }
  return rim.geometry('rolled-mouth', 3);
}

function recessedBottom() {
  const floor = new Tissue(), t = INNER[0];
  floor.vertex([.128 * t ** 1.5, t, .033 * Math.sin(t * Math.PI)], .5, .5, [1,1,1]);
  for (let side = 0; side < SIDES; side++) {
    const p = point(t, side / SIDES, true);
    floor.vertex(p, .5 + p[0] * .5, .5 + p[2] * .5, [1,1,1]);
  }
  for (let side = 0; side < SIDES; side++) floor.triangle(0, 1 + side, 1 + (side + 1) % SIDES, false);
  return floor.geometry('deep-bottom');
}

/** Shared meshes for a tapered sponge with a deep mouth, a thin rolled lip,
 * and irregular openings through both tissue layers. */
export function createTubeCoralAnatomy() {
  const pores = TUBE_CORAL_PORES.map(args => ({row:args[0], side:args[1], loop:growthPore(...args)}));
  const outer = tubeWall('outer', OUTER, pores);
  const inner = tubeWall('inner', INNER, pores);
  outer.userData.poreCount = inner.userData.poreCount = pores.length;
  return {outer, inner, rim: mouth(), bottom: recessedBottom()};
}
