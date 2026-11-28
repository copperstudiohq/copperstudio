import * as THREE from './assets/three.module.js';
import { COPPER_HILLS_SIZE, COPPER_HILLS_GRID, copperHillsHeightAt } from './copper-hills-layout.js';

const COPPER = 0xb87949, EDGE = 0xd8a466, OXIDE = 0x4b8677, DARK = 0x4c4435;
const TEXTURE_SCALE = 2.8;
const TRACK_HALF_LENGTH = 100, CUTTING_HALF_WIDTH = 3;
const smooth = (low, high, value) => {
  const fraction = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return fraction * fraction * (3 - 2 * fraction);
};

/** A broad, walkable copper upland crossed by an occasional passing train. */
export function buildCopperHills(arena) {
  if (!arena?.scene?.isScene || typeof arena.box !== 'function' || typeof arena.surfaceMaterial !== 'function'
    || !arena.worldGeometries?.add || !arena.materials?.set) {
    throw new TypeError('Copper Hills needs a scene, box/surface factories and owned geometry/material collections.');
  }
  function box(name, x, y, z, width, height, depth, color = COPPER, parent) {
    const mesh = arena.box(x, y, z, width, height, depth, color, 0, 'copper');
    mesh.name = name;
    if (parent) parent.add(mesh);
    return mesh;
  }
  function ownGeometry(geometry) {
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    arena.worldGeometries.add(geometry);
    return geometry;
  }
  let terrainMaterial = arena.materials.get('copper-hills-wet-terrain');
  if (!terrainMaterial) {
    terrainMaterial = arena.surfaceMaterial('copper', 0xffffff).clone();
    terrainMaterial.name = 'copper-hills-rain-worn-patina';
    Object.assign(terrainMaterial, { vertexColors: true, flatShading: true, roughness: .66, metalness: .67, bumpScale: .035 });
    arena.materials.set('copper-hills-wet-terrain', terrainMaterial);
  }
  const copper = new THREE.Color(COPPER), patina = new THREE.Color(OXIDE), bright = new THREE.Color(EDGE), color = new THREE.Color();

  /** All terrain vertices use the same triangle sampler as the simulation. */
  function terrainGeometry(width, depth, columns, rows, heightAt, offsetX = 0, offsetZ = 0) {
    const positions = [], colors = [], uv = [], indices = [];
    for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
      const x = offsetX - width / 2 + column / columns * width;
      const z = offsetZ - depth / 2 + row / rows * depth, y = heightAt(x, z);
      positions.push(x, y, z); uv.push(x / TEXTURE_SCALE, z / TEXTURE_SCALE);
      const weather = .5 + .24 * Math.sin(x * .27 + Math.sin(z * .21) * 1.6) + .19 * Math.cos(z * .31 - x * .11);
      color.copy(copper).lerp(bright, .12 + Math.sin(y * 5.4) * .08);
      color.lerp(patina, smooth(.57, .82, weather) * .9);
      colors.push(color.r, color.g, color.b);
    }
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const a = row * (columns + 1) + column, b = a + 1, c = a + columns + 1, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    return ownGeometry(geometry);
  }

  const { width, depth, halfWidth, halfDepth } = COPPER_HILLS_SIZE;
  const ground = new THREE.Mesh(terrainGeometry(width, depth, COPPER_HILLS_GRID.columns, COPPER_HILLS_GRID.rows, copperHillsHeightAt), terrainMaterial);
  ground.name = 'copper-hills-walkable-ground'; ground.receiveShadow = true;
  ground.userData = { ...COPPER_HILLS_GRID, heightAt: copperHillsHeightAt };
  arena.scene.add(ground);
  const distantGeometry = new THREE.PlaneGeometry(210, 180); distantGeometry.rotateX(-Math.PI / 2);
  const distantUv = distantGeometry.attributes.uv, distantPosition = distantGeometry.attributes.position;
  for (let vertex = 0; vertex < distantPosition.count; vertex++) {
    distantUv.setXY(vertex, distantPosition.getX(vertex) / TEXTURE_SCALE, distantPosition.getZ(vertex) / TEXTURE_SCALE);
  }
  const distantGround = new THREE.Mesh(ownGeometry(distantGeometry), arena.surfaceMaterial('copper', 0x8d6848));
  distantGround.name = 'copper-hills-distant-ground'; distantGround.position.y = -.8; distantGround.receiveShadow = true;
  arena.scene.add(distantGround);
  box('copper-hills-foundation', 0, -.55, 0, width + .1, 1, depth + .1, 0x805333);

  // Close the heightfield perimeter down to its foundation. These are visual
  // retaining courses outside the movement bounds, rather than invisible cliffs.
  for (const side of [-1, 1]) {
    for (let z = -halfDepth; z < halfDepth; z++) {
      const top = Math.max(copperHillsHeightAt(side * halfWidth, z), copperHillsHeightAt(side * halfWidth, z + 1));
      box('copper-hills-edge-course', side * (halfWidth + .12), top / 2 - .4, z + .5, .25, top + .8, 1.01, z % 3 ? COPPER : OXIDE);
    }
    for (let x = -halfWidth; x < halfWidth; x++) {
      const top = Math.max(copperHillsHeightAt(x, side * halfDepth), copperHillsHeightAt(x + 1, side * halfDepth));
      box('copper-hills-edge-course', x + .5, top / 2 - .4, side * (halfDepth + .12), 1.01, top + .8, .25, x % 4 ? COPPER : OXIDE);
    }
  }

  // Flush track crosses the valley and continues beyond the train's entry points.
  // Outer embankments meet the rail bed without changing the playable hills.
  const approachLength = TRACK_HALF_LENGTH - halfWidth;
  for (const side of [-1, 1]) {
    box('copper-hills-railway-embankment', side * (halfWidth + approachLength / 2), -.4, 0,
      approachLength, .8, 5.2, DARK);
  }
  for (let x = -TRACK_HALF_LENGTH; x <= TRACK_HALF_LENGTH; x += 1.25) {
    box('copper-hills-railway-sleeper', x, .017, 0, .26, .034, 3.3, DARK);
  }
  for (const z of [-1.08, 1.08]) {
    box('copper-hills-railway-rail', 0, .053, z, TRACK_HALF_LENGTH * 2, .04, .13, EDGE);
    for (const x of [-31, 31]) box('copper-hills-track-fishplate', x, .05, z, .65, .055, .18, COPPER);
  }

  // Low boundary posts follow every hill without covering the central sightline.
  for (const side of [-1, 1]) {
    for (let x = -halfWidth; x <= halfWidth; x += 4) {
      const z = side * (halfDepth + .2), y = copperHillsHeightAt(x, z);
      box('copper-hills-boundary-post', x, y + .55, z, .24, 1.1, .24, OXIDE);
      if (x < halfWidth) {
        const nextY = copperHillsHeightAt(x + 4, z), rail = box('copper-hills-boundary-rail', x + 2, (y + nextY) / 2 + .88, z, Math.hypot(4, nextY - y), .12, .13, EDGE);
        rail.rotation.z = Math.atan2(nextY - y, 4);
      }
    }
    for (let z = -halfDepth + 4; z < halfDepth; z += 4) {
      const x = side * (halfWidth + .2), y = copperHillsHeightAt(x, z);
      box('copper-hills-boundary-post', x, y + .55, z, .24, 1.1, .24, OXIDE);
    }
  }

  function signal(x, z, direction) {
    const post = new THREE.Group(); post.name = 'copper-hills-railway-semaphore'; post.position.set(x, -.8, z);
    arena.scene.add(post);
    box('copper-hills-signal-foot', 0, .22, 0, 1.5, .44, 1.5, DARK, post);
    box('copper-hills-signal-post', 0, 3.3, 0, .3, 6.1, .3, OXIDE, post);
    box('copper-hills-semaphore-arm', direction * .95, 5.85, 0, 2.25, .45, .25, 0xc77148, post);
    box('copper-hills-semaphore-white-stripe', direction * 1.55, 5.85, -.14, .28, .45, .035, 0xe9d6ac, post);
    box('copper-hills-signal-lens-housing', 0, 4.7, -.12, .85, 1.35, .45, DARK, post);
    for (const [offset, lens] of [[.33, 0xb34f36], [-.33, 0x76ad8b]]) {
      box('copper-hills-signal-lens', 0, 4.7 + offset, -.36, .38, .38, .08, lens, post);
    }
    for (let step = 0; step < 12; step++) box('copper-hills-signal-ladder-rung', 0, .55 + step * .42, .42, .65, .07, .08, EDGE, post);
    for (const side of [-1, 1]) box('copper-hills-signal-ladder', side * .35, 3, .42, .07, 5.4, .08, COPPER, post);
  }
  signal(-36, 3.6, 1); signal(36, -3.6, -1);

  function freightWagon(x, z, angle, oxidized) {
    const wagon = new THREE.Group(); wagon.name = 'copper-hills-abandoned-freight-wagon';
    wagon.position.set(x, -.8, z); wagon.rotation.y = angle; arena.scene.add(wagon);
    const finish = oxidized ? OXIDE : COPPER;
    box('copper-hills-freight-underframe', 0, .8, 0, 7.2, .4, 3, DARK, wagon);
    box('copper-hills-freight-floor', 0, 1.15, 0, 7.5, .3, 3.2, finish, wagon);
    for (const side of [-1, 1]) {
      box('copper-hills-freight-side', 0, 2.2, side * 1.5, 7.5, 1.9, .18, finish, wagon);
      box('copper-hills-freight-end', side * 3.65, 2.2, 0, .2, 1.9, 3.1, finish, wagon);
      for (const x of [-2.5, 2.5]) {
        box('copper-hills-freight-wheel', x, .5, side * 1.35, .95, .95, .35, DARK, wagon);
        box('copper-hills-freight-wheel-hub', x, .5, side * 1.55, .38, .38, .12, EDGE, wagon);
      }
      for (let x = -3; x <= 3; x += 1.5) box('copper-hills-freight-rib', x, 2.2, side * 1.62, .15, 2, .15, EDGE, wagon);
      box('copper-hills-freight-coupler', side * 4.1, 1, 0, .9, .2, .35, DARK, wagon);
    }
    for (let ore = 0; ore < 9; ore++) box('copper-hills-freight-ore', (ore % 3 - 1) * 1.8, 1.7 + (ore % 2) * .2,
      (Math.floor(ore / 3) - 1) * .8, 1.55, .85, .75, ore % 3 ? 0x97683d : OXIDE, wagon);
  }
  freightWagon(-20, -29.5, -.08, true); freightWagon(-10.4, -29.2, .04, false);
  freightWagon(22, 29.5, .13, true);

  const tank = new THREE.Group(); tank.name = 'copper-hills-railway-water-tower'; tank.position.set(38, -.8, 17); arena.scene.add(tank);
  for (const x of [-1.9, 1.9]) for (const z of [-1.9, 1.9]) box('copper-hills-water-tower-leg', x, 3.4, z, .48, 6.8, .48, DARK, tank);
  for (const y of [2.2, 4.4, 6.2]) for (const side of [-1, 1]) {
    box('copper-hills-water-tower-brace', 0, y, side * 1.9, 4.2, .22, .22, OXIDE, tank);
    box('copper-hills-water-tower-brace', side * 1.9, y, 0, .22, .22, 4.2, OXIDE, tank);
  }
  box('copper-hills-water-tank', 0, 8, 0, 5.5, 3.6, 5.5, COPPER, tank);
  for (const y of [6.4, 7.4, 8.5, 9.6]) {
    box('copper-hills-water-tank-band', 0, y, 0, 5.65, .13, 5.65, OXIDE, tank);
  }
  box('copper-hills-water-tank-roof', 0, 9.95, 0, 6, .4, 6, EDGE, tank);
  box('copper-hills-water-spout', -3.6, 6.5, 0, 2.6, .35, .35, OXIDE, tank);
  box('copper-hills-water-spout-elbow', -4.8, 5.8, 0, .35, 1.7, .35, OXIDE, tank);

  // Coarser silhouettes remain beyond the playable hills. The railway cutting
  // stays open to the sky, with banks rising beyond the three-metre clearance.
  for (const [x, z, width, depth, height] of [
    [-50, -26, 28, 28, 13], [-19, -43, 36, 26, 15], [23, -44, 42, 28, 18], [52, -12, 28, 38, 14],
    [-52, 14, 28, 38, 16], [-21, 44, 38, 28, 14], [23, 45, 42, 28, 17], [50, 29, 28, 26, 12],
  ]) {
    const geometry = terrainGeometry(width, depth, Math.round(width / 2), Math.round(depth / 2), (px, pz) => {
      const radius = ((px - x) / (width / 2)) ** 2 + ((pz - z) / (depth / 2)) ** 2;
      const rise = Math.floor(Math.max(0, 1 - radius) ** 1.4 * height / .65) * .65;
      return -.78 + rise * smooth(CUTTING_HALF_WIDTH, 8, Math.abs(pz));
    }, x, z);
    const hill = new THREE.Mesh(geometry, terrainMaterial); hill.name = 'copper-hills-distant-terraced-ridge';
    hill.castShadow = hill.receiveShadow = true; arena.scene.add(hill);
  }
  return { ground, distantGround };
}
