import { advanceDebrisBody, settleDebrisBody } from './debris-physics.js';
import { addCityDetails } from './city-details.js';
import { bodyBasis, bodyPoint, bodyLocalPoint, bodyDirection, bodyLocalDirection, bodyBounds } from './city-body.js';
import { CITY_LASER_SWORD, createLaserSwordCut, laserSwordIntersects } from './city-laser-sword.js';
import { CITY_CAVES, addCityCaves, isCaveEntrance } from './city-caves.js';
import { addCityStorefronts } from './city-garages.js';
import { addCityConstructionSite } from './city-construction.js';

/** Metre-scale destruction sandbox. This module has no browser or renderer dependencies. */
const CITY_CELL_SIZE = .2, CITY_HALF_SIZE = 44.8;
export const CITY_CONFIG = Object.freeze({ cellSize: CITY_CELL_SIZE, halfSize: CITY_HALF_SIZE, gravity: 22,
  width: Math.round(2 * CITY_HALF_SIZE / CITY_CELL_SIZE), chunkSize: 64, hammerReach: 4.6, maxDebris: 700, maxEffects: 40 });
export const CITY_MATERIALS = Object.freeze(Object.fromEntries(Object.entries({
  soil: { hp: 1, color: 0x695b44 }, grass: { hp: 1, color: 0x728451 },
  asphalt: { hp: 2, color: 0x454954 }, concrete: { hp: 3, color: 0xb9b4a3 },
  brick: { hp: 3, color: 0xb17559 }, plaster: { hp: 2, color: 0xd5ccae },
  glass: { hp: 1, color: 0x8bc4ce }, wood: { hp: 1, color: 0x997044 },
  metal: { hp: 5, color: 0x677e85 }, foliage: { hp: 1, color: 0x597c4f },
  explosive: { hp: 1, color: 0xd65c3e },
  rock: { hp: 4, color: 0x484b50 },
  'copper-ore': { hp: 4, color: 0xd69550 },
}).map(([id, value]) => [id, Object.freeze({ id, ...value })])));

// Original building envelopes stay in metres; thin structural planes use real .2m pixels.
const LAYOUT_SIZE = .8, REFINE = LAYOUT_SIZE / CITY_CONFIG.cellSize;
const S = CITY_CONFIG.cellSize, HALF = S / 2, MIN = -CITY_CONFIG.width / 2, MAX = -MIN - 1;
const ANCHOR_Y = Math.round(CITY_CAVES.floorY / S) - 1, MIN_Y = ANCHOR_Y, MAX_Y = Math.round(16 / S) - 1;
// Empty padding prevents six-neighbor flat addresses from wrapping at a world edge.
const GRID_SIDE = CITY_CONFIG.width + 2, GRID_LAYER = GRID_SIDE * GRID_SIDE;
const GRID_LENGTH = GRID_LAYER * (MAX_Y - MIN_Y + 3);
const NEIGHBORS = [1, -1, GRID_LAYER, -GRID_LAYER, GRID_SIDE, -GRID_SIDE];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const key = (x, y, z) => (y - MIN_Y + 1) * GRID_LAYER + (z - MIN + 1) * GRID_SIDE + x - MIN + 1;
const validPoint = point => point && ['x', 'y', 'z'].every(axis => Number.isFinite(point[axis]));
const cellPoint = cell => ({ x: cell.x, y: cell.y, z: cell.z });
const aliveFalling = cell => cell?.falling === true && cell.hp > 0;
const paintableCarParts = new Set(['body', 'hood', 'boot', 'roof', 'door-pillar']);
const squaredDistance = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
const inside = (bounds, x, y, z) => x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY && z >= bounds.minZ && z <= bounds.maxZ;
const overlaps = (a, b) => a.maxX >= b.minX && a.minX <= b.maxX && a.maxY >= b.minY && a.minY <= b.maxY && a.maxZ >= b.minZ && a.minZ <= b.maxZ;

function randomSource(seed) {
  let state = 2166136261;
  for (const char of String(seed)) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => { state += 0x6d2b79f5; let value = state;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296; };
}

/** Small material variation reveals individual fine pixels without adding outlines. */
function pixelColor(color, material, address, seed) {
  let value = Math.imul(address ^ seed, 0x45d9f3b);
  value = Math.imul(value ^ value >>> 16, 0x45d9f3b); value ^= value >>> 16;
  const amount = material === 'glass' ? .012 : ['brick', 'plaster', 'asphalt'].includes(material) ? .045 : .04;
  const scale = 1 + ((value >>> 0) / 4294967296 * 2 - 1) * amount;
  return (clamp(Math.round((color >> 16 & 255) * scale), 0, 255) << 16)
    | (clamp(Math.round((color >> 8 & 255) * scale), 0, 255) << 8) | clamp(Math.round((color & 255) * scale), 0, 255);
}

/** Slab intersection also supplies the real entry face for charges and hammer impacts. */
function rayBox(origin, direction, box, range) {
  let near = 0, far = range, normal = { x: 0, y: 0, z: 0 };
  for (const axis of ['x', 'y', 'z']) {
    const low = box[`min${axis.toUpperCase()}`], high = box[`max${axis.toUpperCase()}`];
    if (Math.abs(direction[axis]) < 1e-10) { if (origin[axis] < low || origin[axis] > high) return null; continue; }
    const a = (low - origin[axis]) / direction[axis], b = (high - origin[axis]) / direction[axis];
    const entry = Math.min(a, b);
    if (entry > near) { near = entry; normal = { x: 0, y: 0, z: 0 }; normal[axis] = direction[axis] > 0 ? -1 : 1; }
    far = Math.min(far, Math.max(a, b));
    if (near > far) return null;
  }
  return far >= 0 ? { distance: near, far, normal } : null;
}

/** Traverse occupied grid cells, including a falling section's translated local grid. */
function walkRay(origin, dir, entry, readCell) {
  if (!entry) return null;
  let distance = entry.distance, normal = entry.normal;
  const coords = {}, step = {}, next = {}, delta = {};
  for (const axis of ['x', 'y', 'z']) {
    coords[axis] = Math.floor((origin[axis] + dir[axis] * (distance + 1e-7)) / S);
    step[axis] = Math.sign(dir[axis]); delta[axis] = step[axis] ? S / Math.abs(dir[axis]) : Infinity;
    next[axis] = step[axis] ? (((coords[axis] + (step[axis] > 0 ? 1 : 0)) * S) - origin[axis]) / dir[axis] : Infinity;
  }
  while (distance <= entry.far + 1e-8) {
    const cell = readCell(coords.x, coords.y, coords.z);
    if (cell) return { cell, distance, normal, point: { x: origin.x + dir.x * distance, y: origin.y + dir.y * distance, z: origin.z + dir.z * distance } };
    const travel = Math.min(next.x, next.y, next.z);
    if (!Number.isFinite(travel)) break;
    normal = { x: 0, y: 0, z: 0 };
    for (const axis of ['x', 'y', 'z']) if (next[axis] <= travel + 1e-9) {
      coords[axis] += step[axis]; next[axis] += delta[axis]; normal[axis] = -step[axis];
    }
    distance = travel;
  }
  return null;
}

function sectionBounds(section) {
  const box = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  for (const cell of section.cells) if (aliveFalling(cell)) for (const axis of ['x', 'y', 'z']) {
    const value = cell[axis], upper = axis.toUpperCase();
    box[`min${upper}`] = Math.min(box[`min${upper}`], value - HALF);
    box[`max${upper}`] = Math.max(box[`max${upper}`], value + HALF);
  }
  return box;
}

export class CityWorld {
  constructor({ seed = 'copper-city' } = {}) { this.generation = 0; this.reset(seed); }

  reset(seed = this.seed) {
    if (!['string', 'number'].includes(typeof seed) || typeof seed === 'number' && !Number.isFinite(seed)) {
      throw new TypeError('City seed must be a string or finite number.');
    }
    this.seed = seed; this.generation++; this.revision = 0; this._random = randomSource(seed);
    this.cells = []; this.chunks = new Map(); this._grid = new Int32Array(GRID_LENGTH); this._dirty = new Set();
    this._layout = new Map(); this._debrisCursor = 0;
    this._colorSeed = Math.floor(randomSource(`${seed}:pixels`)() * 4294967296);
    this.fallingSections = []; this.debris = []; this.effects = []; this._events = [];
    this._nextSection = 1; this._nextEffect = 1;
    this.spawn = { x: 0, y: .05, z: 20 };
    const edge = CITY_CONFIG.halfSize;
    this.bounds = { minX: -edge, maxX: edge, minZ: -edge, maxZ: edge, minY: CITY_CAVES.minY, maxY: 28.8 };
    this.buildings = [];
    this.stats = { total: 0, destroyed: 0, collapsed: 0, explosions: 0 };
    this.personalCar = null;
    this._generate(); this._refine(); this.stats.total = this.cells.length; this._commit();
    return this;
  }

  _put(ix, iy, iz, material, color = CITY_MATERIALS[material]?.color, extra = {}) {
    const definition = CITY_MATERIALS[material];
    if (!definition) throw new RangeError(`Unknown city material: ${String(material)}`);
    const address = `${ix},${iy},${iz}`, existing = this._layout.get(address);
    if (existing) { Object.assign(existing, { material, color, hp: definition.hp, maxHp: definition.hp }, extra); return existing; }
    const cell = { ix, iy, iz, color, material, hp: definition.hp, maxHp: definition.hp, active: true, ...extra };
    this._layout.set(address, cell);
    return cell;
  }

  _refine() {
    const definitions = new Map(this.buildings.map(building => [building.id, building]));
    for (const original of this._layout.values()) {
      const building = definitions.get(original.buildingId);
      for (let dx = 0; dx < REFINE; dx++) for (let dy = 0; dy < REFINE; dy++) for (let dz = 0; dz < REFINE; dz++) {
        // Two fine ground layers retain a real destructible substrate without hidden solid fill.
        if (original.iy < 0 && dy < REFINE - 2) continue;
        if (building) {
          const perimeter = original.ix === building.minIX && dx === 0 || original.ix === building.maxIX && dx === REFINE - 1
            || original.iz === building.minIZ && dz === 0 || original.iz === building.maxIZ && dz === REFINE - 1;
          const slab = original.feature === 'floor' || original.feature === 'roof';
          if (!perimeter && !(slab && dy === REFINE - 1)) continue;
        }
        const ix = original.ix * REFINE + dx, iy = original.iy * REFINE + dy, iz = original.iz * REFINE + dz;
        if (original.iy < 0 && isCaveEntrance(ix, iz, S)) continue;
        const substrate = original.iy < 0 && dy === REFINE - 2;
        this._putFine(ix, iy, iz, substrate ? 'rock' : original.material, substrate ? undefined : original.color,
          { terrain: original.iy < 0, ...(substrate ? { cave: true, feature: 'cave-ceiling' } : {}),
            ...(original.buildingId ? { buildingId: original.buildingId } : {}), ...(original.feature ? { feature: original.feature } : {}) });
      }
    }
    this._layout = null;
    for (const building of this.buildings) {
      building.minIX *= REFINE; building.minIZ *= REFINE;
      building.maxIX = (building.maxIX + 1) * REFINE - 1; building.maxIZ = (building.maxIZ + 1) * REFINE - 1;
      for (const axis of ['ix', 'iy', 'iz']) building.door[axis] = building.door[axis] * REFINE + REFINE - 1;
      building.door.minIX *= REFINE; building.door.maxIX = (building.door.maxIX + 1) * REFINE - 1;
      building.door.minIY *= REFINE; building.door.maxIY = (building.door.maxIY + 1) * REFINE - 1;
    }
    addCityDetails({ cellSize: S, buildings: this.buildings,
      put: (ix, iy, iz, material, color, extra) => this._putFine(ix, iy, iz, material, color, extra),
      box: (x0, y0, z0, x1, y1, z1, material, color, extra) => {
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) this._putFine(x, y, z, material, color, extra);
      } });
    addCityStorefronts(S, (...args) => this._putFine(...args));
    addCityConstructionSite(S, (...args) => this._putFine(...args));
    this._personalCarTemplate = [];
    this._demolitionCells = [];
    for (const cell of this.cells) {
      if (cell.propId === 'car-0') this._personalCarTemplate.push({ ...cell });
      if (cell.feature === 'demolition-workshop') this._demolitionCells.push(cell);
    }
    this.caves = addCityCaves({ cellSize: S, halfSize: CITY_CONFIG.halfSize,
      put: (ix, iy, iz, material, color, extra) => this._putFine(ix, iy, iz, material, color, extra),
      box: (x0, y0, z0, x1, y1, z1, material, color, extra) => {
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) this._putFine(x, y, z, material, color, extra);
      } });
    this.oreVeins = this.caves.oreVeins;
    this._oreCells = this.cells.filter(cell => cell.material === 'copper-ore');
    this._supportMarks = new Uint32Array(this.cells.length + 1); this._supportEpoch = 0;
    this._supportQueue = new Uint32Array(this.cells.length); this._collapsed = new Uint8Array(this.cells.length + 1);
    this._addresses = new Uint32Array(this.cells.length + 1);
    for (const cell of this.cells) this._addresses[cell.id] = cell.address;
  }

  /** Fine detail shares the exact structural occupancy; overlapping authored pieces update one stable record. */
  _putFine(ix, iy, iz, material, color = CITY_MATERIALS[material]?.color, extra = {}) {
    const definition = CITY_MATERIALS[material];
    if (!definition) throw new RangeError(`Unknown city material: ${String(material)}`);
    if (!Number.isSafeInteger(ix) || !Number.isSafeInteger(iy) || !Number.isSafeInteger(iz)
      || ix < MIN || ix > MAX || iz < MIN || iz > MAX || iy < MIN_Y || iy > MAX_Y) {
      throw new RangeError('City detail must lie within the city footprint and its cave-bedrock to 16m occupied height.');
    }
    const address = key(ix, iy, iz), existing = this._grid[address];
    const appearance = { material, color: pixelColor(color, material, address, this._colorSeed), hp: definition.hp, maxHp: definition.hp, ...extra };
    if (existing) { const cell = this.cells[existing - 1]; Object.assign(cell, appearance); return cell; }
    const cell = { id: this.cells.length + 1, ix, iy, iz, address, x: (ix + .5) * S, y: (iy + .5) * S,
      z: (iz + .5) * S, size: S, active: true, ...appearance };
    const chunkId = `${Math.floor(ix / CITY_CONFIG.chunkSize)},${Math.floor(iz / CITY_CONFIG.chunkSize)}`;
    cell.chunkId = chunkId;
    let chunk = this.chunks.get(chunkId);
    if (!chunk) { chunk = { id: chunkId, revision: 0, cells: [] }; this.chunks.set(chunkId, chunk); }
    chunk.cells.push(cell); this.cells.push(cell); this._grid[address] = cell.id; this._dirty.add(chunkId);
    return cell;
  }

  _box(x0, y0, z0, x1, y1, z1, material, color, extra) {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) this._put(x, y, z, material, color, extra);
  }

  _generate() {
    const outerBand = (at, min, max) => {
      const mirrored = at < 0 ? -at - 1 : at;
      return mirrored >= min && mirrored <= max;
    };
    const road = at => at >= -18 && at <= -12 || at >= 11 && at <= 17 || outerBand(at, 46, 51);
    const pavement = at => at >= -20 && at <= -10 || at >= 9 && at <= 19 || outerBand(at, 45, 52);
    const laneCenter = at => at === -15 || at === 14 || outerBand(at, 48, 48);
    const layoutMin = -Math.round(CITY_CONFIG.halfSize / LAYOUT_SIZE), layoutMax = -layoutMin - 1;
    for (let x = layoutMin; x <= layoutMax; x++) for (let z = layoutMin; z <= layoutMax; z++) {
      const street = road(x) || road(z), sidewalk = pavement(x) || pavement(z);
      let color = street ? CITY_MATERIALS.asphalt.color : sidewalk ? 0xb5b3a5 : 0x76845a;
      if (street && (laneCenter(x) && z % 6 < 3 || laneCenter(z) && x % 6 < 3)) color = 0xe9d99b;
      this._put(x, -1, z, street ? 'asphalt' : sidewalk ? 'concrete' : 'grass', color);
    }
    const plots = [[-29, -29], [0, -29], [29, -29], [-29, 0], [29, 0], [-29, 29], [29, 29]];
    const colors = [0xbb795c, 0xd8c49d, 0x839fa1, 0xb59572, 0x9ca99b, 0xcaa776, 0x8b8b9b];
    for (const [index, [x, z]] of plots.entries()) this._building(x, z, index, colors[index]);
    // The central park and southern arrival plaza keep their real ground and destructible amenities.
    this._box(-7, -1, -7, 7, -1, 7, 'concrete', 0xbbbaa9);
    this._box(-3, 0, -3, 3, 0, 3, 'concrete', 0x939fa1);
    this._box(-2, 1, -2, 2, 1, 2, 'glass', 0x77b6c1);
  }

  _building(cx, cz, index, color) {
    const width = index % 2 ? 19 : 17, depth = index % 3 ? 17 : 19;
    const x0 = cx - Math.floor(width / 2), x1 = x0 + width - 1;
    const z0 = cz - Math.floor(depth / 2), z1 = z0 + depth - 1;
    const floors = 2 + (this._random() < .38 ? 1 : 0), roof = floors * 5;
    const id = `building-${index}`;
    this.buildings.push({ id, name: ['Brick workshops', 'Civic apartments', 'Blue offices', 'Corner store', 'Garden flats', 'Copper warehouse', 'North studios'][index],
      minIX: x0, maxIX: x1, minIZ: z0, maxIZ: z1, floors, roofY: (roof + 1) * LAYOUT_SIZE,
      door: { ix: cx, iy: 2, iz: z1, minIX: cx - 1, maxIX: cx + 1, minIY: 1, maxIY: 3 } });
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      for (let floor = 0; floor <= floors; floor++) {
        const shaft = floor > 0 && floor < floors && x >= x0 + 2 && x <= x0 + 4 && z >= z0 + 3 && z <= z0 + 12;
        if (!shaft) this._put(x, floor * 5, z, floor === floors ? 'metal' : 'concrete', floor === floors ? 0x776b61 : 0xb9b4a3,
          { buildingId: id, feature: floor === floors ? 'roof' : 'floor' });
      }
      if (x !== x0 && x !== x1 && z !== z0 && z !== z1) continue;
      for (let y = 1; y < roof; y++) {
        if (y % 5 === 0) continue;
        const doorway = z === z1 && Math.abs(x - cx) <= 1 && y <= 3;
        if (doorway) continue;
        const window = y % 5 >= 2 && y % 5 <= 3 && (z === z0 || z === z1 ? (x - x0) % 5 >= 2 && (x - x0) % 5 <= 3 : (z - z0) % 5 >= 2 && (z - z0) % 5 <= 3);
        this._put(x, y, z, window ? 'glass' : index % 2 ? 'plaster' : 'brick', window ? undefined : color,
          { buildingId: id, feature: window ? 'window-pane' : 'wall' });
      }
    }
  }

  _commit() {
    if (!this._dirty.size) return;
    for (const id of this._dirty) this.chunks.get(id).revision++;
    this._dirty.clear(); this.revision++;
  }

  _markChanged(cell) {
    const size = CITY_CONFIG.chunkSize, x = Math.floor(cell.ix / size), z = Math.floor(cell.iz / size);
    this._dirty.add(cell.chunkId);
    // A neighbor chunk may now need to render the newly exposed side of its boundary pixel.
    if (cell.ix === x * size && this.chunks.has(`${x - 1},${z}`)) this._dirty.add(`${x - 1},${z}`);
    if (cell.ix === (x + 1) * size - 1 && this.chunks.has(`${x + 1},${z}`)) this._dirty.add(`${x + 1},${z}`);
    if (cell.iz === z * size && this.chunks.has(`${x},${z - 1}`)) this._dirty.add(`${x},${z - 1}`);
    if (cell.iz === (z + 1) * size - 1 && this.chunks.has(`${x},${z + 1}`)) this._dirty.add(`${x},${z + 1}`);
  }

  /** Exposed-face bits are +X, -X, +Y, -Y, +Z, -Z, for both static and falling occupancy. */
  exposedFaces(cell, section) {
    if (section ? !aliveFalling(cell) : !cell?.active) return 0;
    let mask = 0;
    for (let face = 0; face < NEIGHBORS.length; face++) {
      const address = cell.address + NEIGHBORS[face];
      const occupied = section ? aliveFalling(section.lookup.get(address)) : this._grid[address] > 0;
      if (!occupied) mask |= 1 << face;
    }
    return mask;
  }

  _refreshSection(section) {
    if (!section.cells.some(aliveFalling)) {
      section.finished = true; section.sleeping = true; section.contactCells = []; section.surfaceCells = []; return;
    }
    section.localBounds = sectionBounds(section);
    section.pivot ??= { x: (section.localBounds.minX + section.localBounds.maxX) / 2, y: section.localBounds.minY,
      z: (section.localBounds.minZ + section.localBounds.maxZ) / 2 };
    section.rotation ??= { x: 0, y: 0, z: 0 }; section.angularVelocity ??= { x: 0, y: 0, z: 0 };
    section.vx ??= 0; section.vz ??= 0; section.kind ??= 'rubble';
    section.bounds = bodyBounds(section);
    // Only downward-exposed pixels can be the first contact of a vertical rigid fall.
    section.contactCells = section.cells.filter(cell => aliveFalling(cell)
      && !aliveFalling(section.lookup.get(cell.address - GRID_LAYER)));
    section.surfaceCells = section.cells.filter(cell => aliveFalling(cell) && this.exposedFaces(cell, section));
    section.radius = Math.hypot(section.localBounds.maxX - section.localBounds.minX,
      section.localBounds.maxY - section.localBounds.minY, section.localBounds.maxZ - section.localBounds.minZ) / 2;
  }

  refreshBody(section) {
    if (!this.fallingSections.includes(section) || !validPoint(section.offset) || !validPoint(section.rotation)) {
      throw new TypeError('Refresh requires a movable city body with a finite offset and rotation.');
    }
    const previous = section.bounds;
    section.bounds = bodyBounds(section); section.sleeping = false; section.restTime = 0;
    if (previous) this._wakeSupportedBodies(section, previous);
    return section;
  }

  detachProp(propId, { kind = 'vehicle' } = {}) {
    const existing = this.fallingSections.find(section => !section.finished
      && section.cells.some(cell => aliveFalling(cell) && cell.propId === propId));
    if (existing) { existing.kind = kind; return existing; }
    const cells = this.cells.filter(cell => cell.active && cell.propId === propId && cell.feature === 'car');
    if (!cells.length) return null;
    for (const cell of cells) { this._grid[cell.address] = 0; cell.active = false; cell.falling = true; this._markChanged(cell); }
    const section = { id: this._nextSection++, revision: 0, propId, kind, driven: false, cells,
      offset: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, angularVelocity: { x: 0, y: 0, z: 0 },
      vx: 0, vy: 0, vz: 0, lookup: new Map(cells.map(cell => [cell.address, cell])) };
    this._refreshSection(section); this.fallingSections.push(section); this._commit(); return section;
  }

  /** A garage dispatch swaps one physical body only after checking the new bay. */
  dispatchPersonalCar(garage, color, player) {
    const previous = this.personalCar;
    if (previous?.driven) return null;
    const cells = this._personalCarTemplate.map(cell => ({
      ...cell, active: false, falling: true, propId: 'personal-car',
    }));
    const section = {
      id: this._nextSection, revision: 0, propId: 'personal-car', kind: 'vehicle', driven: false, cells,
      offset: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: garage.turn * Math.PI / 2, z: 0 },
      lookup: new Map(cells.map(cell => [cell.address, cell])), vy: 0,
    };
    this._refreshSection(section);
    section.offset = { x: garage.x - section.pivot.x, y: .025 - section.pivot.y, z: garage.z - section.pivot.z };
    this._refreshSection(section);
    const { bounds } = section;
    const playerInBay = player.x > bounds.minX - .35 && player.x < bounds.maxX + .35
      && player.z > bounds.minZ - .35 && player.z < bounds.maxZ + .35
      && player.y < bounds.maxY && player.y + 1.65 > bounds.minY;
    if (playerInBay || this._bodyCollision(section, 'horizontal', 0, previous)) return null;
    for (const cell of section.contactCells) {
      if (cell.part !== 'wheel') continue;
      const at = bodyPoint(section, cell);
      if (!this.isSolid(at.x, bounds.minY - .06, at.z, { ignoreSection: previous })) return null;
    }

    this._nextSection++;
    if (previous) {
      if (this.fallingSections.includes(previous)) this._wakeSupportedBodies(previous, previous.bounds);
      previous.finished = true;
      this.fallingSections = this.fallingSections.filter(body => body !== previous);
    }
    this.personalCar = section;
    this.fallingSections.push(section);
    this.repaintPersonalCar(color);
    return section;
  }

  repaintPersonalCar(color) {
    const section = this.personalCar;
    if (!section || section.finished) return;
    for (const cell of section.cells) {
      if (paintableCarParts.has(cell.part)) cell.color = pixelColor(color, cell.material, cell.address, this._colorSeed);
    }
    section.revision++;
  }

  get demolitionTotal() { return this._demolitionCells.length; }

  get demolitionRemaining() {
    return this._demolitionCells.reduce((count, cell) => count + Number(cell.active || aliveFalling(cell)), 0);
  }

  setBodyYaw(section, yaw) {
    if (!Number.isFinite(yaw)) throw new TypeError('City body yaw must be finite.');
    const previous = section.rotation.y; section.rotation.y = yaw; this.refreshBody(section);
    if (this._bodyCollision(section, 'horizontal')) { section.rotation.y = previous; section.bounds = bodyBounds(section); return false; }
    return true;
  }

  _bodyImpulse(section, { point, direction, power }) {
    if (section.finished) return;
    const center = { x: (section.bounds.minX + section.bounds.maxX) / 2, z: (section.bounds.minZ + section.bounds.maxZ) / 2 };
    let dx = direction?.x ?? center.x - point.x, dz = direction?.z ?? center.z - point.z;
    const length = Math.hypot(dx, dz);
    if (length < .05) return; // A centered support removal remains a symmetric vertical fall.
    dx /= length; dz /= length;
    const massScale = clamp(15 / Math.sqrt(Math.max(1, section.cells.length)), .15, 1), strength = power * massScale;
    section.vx = clamp(section.vx + dx * strength, -12, 12); section.vz = clamp(section.vz + dz * strength, -12, 12);
    section.vy = Math.min(3, section.vy + strength * .03);
    const spin = Math.min(.7, strength * .2);
    if (section.kind !== 'vehicle' || !section.driven) {
      section.angularVelocity.x = clamp(section.angularVelocity.x + dz * spin, -.8, .8);
      section.angularVelocity.z = clamp(section.angularVelocity.z - dx * spin, -.8, .8);
    }
    section.sleeping = false; section.restTime = 0;
  }

  _wakeSupportedBodies(section, previous) {
    const area = { minX: previous.minX - S, maxX: previous.maxX + S, minY: previous.minY - S,
      maxY: previous.maxY + S, minZ: previous.minZ - S, maxZ: previous.maxZ + S };
    for (const other of this.fallingSections) if (other !== section && other.sleeping && overlaps(area, other.bounds)) {
      other.sleeping = false; other.restTime = 0;
    }
  }

  /** Narrow phase tests real occupied pixels, including sleeping bodies, and never tests the body against itself. */
  _bodyCollision(section, axis = 'horizontal', sign = 0, ignoreSection = null) {
    if (section.bounds.minX < this.bounds.minX || section.bounds.maxX > this.bounds.maxX
      || section.bounds.minZ < this.bounds.minZ || section.bounds.maxZ > this.bounds.maxZ) return { edge: true };
    const others = this.fallingSections.filter(other => other !== section && other !== ignoreSection && !other.finished && overlaps(section.bounds, other.bounds));
    const m = bodyBasis(section), row = axis === 'x' ? 0 : axis === 'y' ? 3 : 6;
    const offset = axis === 'horizontal' ? { x: 0, y: 0, z: 0 }
      : { x: Math.sign(m[row] * sign) * HALF, y: Math.sign(m[row + 1] * sign) * HALF, z: Math.sign(m[row + 2] * sign) * HALF };
    const cells = axis === 'y' && sign < 0 && !section.rotation.x && !section.rotation.z ? section.contactCells : section.surfaceCells;
    const at = {}, local = {}, pivot = section.pivot, shift = section.offset;
    for (const cell of cells) {
      const x = cell.x + offset.x - pivot.x, y = cell.y + offset.y - pivot.y, z = cell.z + offset.z - pivot.z;
      at.x = pivot.x + shift.x + m[0] * x + m[1] * y + m[2] * z;
      at.y = pivot.y + shift.y + m[3] * x + m[4] * y + m[5] * z;
      at.z = pivot.z + shift.z + m[6] * x + m[7] * y + m[8] * z;
      if (axis !== 'horizontal') at[axis] += sign * .0001;
      const ix = Math.floor(at.x / S), iy = Math.floor(at.y / S), iz = Math.floor(at.z / S);
      if (ix >= MIN && ix <= MAX && iz >= MIN && iz <= MAX && iy >= MIN_Y && iy <= MAX_Y
        && this._grid[key(ix, iy, iz)]) return { cell: this.cells[this._grid[key(ix, iy, iz)] - 1] };
      for (const other of others) if (inside(other.bounds, at.x, at.y, at.z)) {
        bodyLocalPoint(other, at, local);
        if (!inside(other.localBounds, local.x, local.y, local.z)) continue;
        const hit = other.lookup.get(key(Math.floor(local.x / S), Math.floor(local.y / S), Math.floor(local.z / S)));
        if (aliveFalling(hit)) return { cell: hit, section: other };
      }
    }
    return null;
  }

  _moveBodyAxis(section, axis, distance, dt) {
    if (Math.abs(distance) < 1e-9) return false;
    const previous = section.offset[axis], sign = Math.sign(distance);
    section.offset[axis] += distance; section.bounds = bodyBounds(section);
    const collision = this._bodyCollision(section, axis, sign);
    if (!collision) return false;
    let low = 0, high = 1;
    for (let step = 0; step < 5; step++) {
      const mid = (low + high) / 2; section.offset[axis] = previous + distance * mid; section.bounds = bodyBounds(section);
      if (this._bodyCollision(section, axis, sign)) high = mid; else low = mid;
    }
    section.offset[axis] = previous + distance * low; section.bounds = bodyBounds(section);
    section[`v${axis}`] = 0;
    if (collision.section && axis !== 'y' && !collision.section.driven) {
      collision.section[`v${axis}`] = clamp(collision.section[`v${axis}`] + distance / dt * .12, -3, 3);
      collision.section.sleeping = false; collision.section.restTime = 0;
    }
    return axis === 'y' && sign < 0;
  }

  _advanceBody(section, dt) {
    if (section.kinematic || section.sleeping && !section.driven) return;
    const previousBounds = section.bounds, oldX = section.offset.x, oldY = section.offset.y, oldZ = section.offset.z;
    const angular = section.angularVelocity;
    for (const axis of ['x', 'y', 'z']) section[`v${axis}`] = clamp(Number.isFinite(section[`v${axis}`]) ? section[`v${axis}`] : 0, -25, 25);
    const travel = Math.max(Math.hypot(section.vx, section.vy, section.vz) * dt,
      Math.hypot(angular.x, angular.y, angular.z) * section.radius * dt);
    const steps = Math.max(1, Math.min(16, Math.ceil(travel / (S * .4)))), step = dt / steps;
    let grounded = false;
    for (let at = 0; at < steps; at++) {
      const old = { ...section.rotation };
      if (Math.hypot(angular.x, angular.y, angular.z) > .001) {
        for (const axis of ['x', 'y', 'z']) section.rotation[axis] += angular[axis] * step;
        section.bounds = bodyBounds(section);
        if (this._bodyCollision(section, 'horizontal') || this._bodyCollision(section, 'y', -1)) {
          Object.assign(section.rotation, old); section.bounds = bodyBounds(section);
          angular.x *= .25; angular.y *= .25; angular.z *= .25;
        }
      }
      this._moveBodyAxis(section, 'x', section.vx * step, step);
      this._moveBodyAxis(section, 'z', section.vz * step, step);
      const fall = section.vy * step - .5 * CITY_CONFIG.gravity * step * step;
      section.vy -= CITY_CONFIG.gravity * step;
      grounded = this._moveBodyAxis(section, 'y', fall, step) || grounded;
    }
    if (grounded) {
      const damping = Math.exp(-dt * (section.kind === 'vehicle' ? 2 : 5));
      if (!section.driven) { section.vx *= damping; section.vz *= damping; }
      angular.x *= damping; angular.y *= damping; angular.z *= damping;
      if (!section.driven && Math.hypot(section.vx, section.vz) < .12 && Math.hypot(angular.x, angular.y, angular.z) < .05) section.restTime = (section.restTime || 0) + dt;
      else section.restTime = 0;
      if (section.restTime >= .35) {
        section.sleeping = true; section.vx = section.vy = section.vz = 0;
        angular.x = angular.y = angular.z = 0;
        this._settleBody(section);
      }
    } else section.restTime = 0;
    if (Math.hypot(section.offset.x - oldX, section.offset.y - oldY, section.offset.z - oldZ) > .0001) {
      this._wakeSupportedBodies(section, previousBounds);
    }
    if (section.bounds.maxY < this.bounds.minY) {
      for (const cell of section.cells) if (aliveFalling(cell)) {
        cell.falling = false; cell.hp = 0;
        if (section !== this.personalCar) this.stats.destroyed++;
      }
      section.finished = true;
    }
  }

  /** Vertical, grid-aligned rubble may rejoin its original render chunks after checking every destination. */
  _settleBody(section) {
    if (section.kind === 'vehicle' || Math.hypot(section.rotation.x, section.rotation.y, section.rotation.z) > 1e-6) return;
    const dx = Math.round(section.offset.x / S), dy = Math.round(section.offset.y / S), dz = Math.round(section.offset.z / S);
    if (dx || dz) return; // Laterally displaced pieces retain their exact sleeping body pose.
    if (Math.abs(section.offset.x - dx * S) > 1e-5 || Math.abs(section.offset.z - dz * S) > 1e-5) return;
    for (const cell of section.cells) if (aliveFalling(cell)) {
      const x = cell.ix + dx, y = cell.iy + dy, z = cell.iz + dz;
      if (x < MIN || x > MAX || z < MIN || z > MAX || y < MIN_Y || y > MAX_Y || this._grid[key(x, y, z)]) return;
    }
    for (const cell of section.cells) if (aliveFalling(cell)) {
      cell.ix += dx; cell.iy += dy; cell.iz += dz;
      cell.x = (cell.ix + .5) * S; cell.y = (cell.iy + .5) * S; cell.z = (cell.iz + .5) * S;
      cell.address = key(cell.ix, cell.iy, cell.iz); this._addresses[cell.id] = cell.address;
      cell.active = true; cell.falling = false; this._grid[cell.address] = cell.id; this._markChanged(cell);
    }
    section.finished = true;
  }

  getCell(ix, iy, iz) {
    if (!Number.isSafeInteger(ix) || !Number.isSafeInteger(iy) || !Number.isSafeInteger(iz)
      || ix < MIN || ix > MAX || iz < MIN || iz > MAX || iy < MIN_Y || iy > MAX_Y) return null;
    const id = this._grid[key(ix, iy, iz)]; return id ? this.cells[id - 1] : null;
  }

  isSolid(x, y, z, { ignoreSection } = {}) {
    if (![x, y, z].every(Number.isFinite)) return false;
    if (this.getCell(Math.floor(x / S), Math.floor(y / S), Math.floor(z / S))) return true;
    for (const section of this.fallingSections) {
      if (section === ignoreSection) continue;
      if (x < section.bounds.minX || x >= section.bounds.maxX || y < section.bounds.minY || y >= section.bounds.maxY
        || z < section.bounds.minZ || z >= section.bounds.maxZ) continue;
      const local = bodyLocalPoint(section, { x, y, z });
      if (!inside(section.localBounds, local.x, local.y, local.z)) continue;
      const address = key(Math.floor(local.x / S), Math.floor(local.y / S), Math.floor(local.z / S));
      if (aliveFalling(section.lookup.get(address))) return true;
    }
    return false;
  }

  groundHeight(x, z, fromY = Infinity, { ignoreSection } = {}) {
    if (![x, z].every(Number.isFinite) || !(Number.isFinite(fromY) || fromY === Infinity)) return null;
    let height = null;
    const ix = Math.floor(x / S), iz = Math.floor(z / S);
    for (let iy = Math.min(MAX_Y, Number.isFinite(fromY) ? Math.floor(fromY / S) : MAX_Y); iy >= ANCHOR_Y; iy--) {
      const cell = this.getCell(ix, iy, iz), top = (iy + 1) * S;
      if (cell && top <= fromY + 1e-7) { height = top; break; }
    }
    for (const section of this.fallingSections) {
      if (section === ignoreSection) continue;
      if (x < section.bounds.minX || x >= section.bounds.maxX || z < section.bounds.minZ || z >= section.bounds.maxZ) continue;
      if (section.rotation.x || section.rotation.y || section.rotation.z) {
        const top = Math.min(Number.isFinite(fromY) ? fromY : section.bounds.maxY + S, section.bounds.maxY + S);
        const origin = { x, y: top, z }, direction = { x: 0, y: -1, z: 0 };
        const hit = this._rayBody(section, origin, direction, Math.max(S, top - section.bounds.minY + S));
        if (hit && hit.point.y <= fromY + 1e-7 && (height === null || hit.point.y > height)) height = hit.point.y;
        continue;
      }
      const localX = Math.floor((x - section.offset.x) / S), localZ = Math.floor((z - section.offset.z) / S);
      const limit = Number.isFinite(fromY) ? Math.min(MAX_Y, Math.floor((fromY - section.offset.y) / S)) : MAX_Y;
      for (let iy = limit; iy >= ANCHOR_Y; iy--) {
        const cell = section.lookup.get(key(localX, iy, localZ));
        const top = (iy + 1) * S + section.offset.y;
        if (cell && aliveFalling(cell) && top <= fromY + 1e-7) {
          if (height === null || top > height) height = top;
          break;
        }
      }
    }
    return height;
  }

  _rayBody(section, origin, dir, range) {
    const entry = rayBox(origin, dir, section.bounds, range);
    if (!entry) return null;
    const local = bodyLocalPoint(section, origin), direction = bodyLocalDirection(section, dir);
    const localEntry = rayBox(local, direction, section.localBounds, range);
    const candidate = walkRay(local, direction, localEntry, (x, y, z) => {
      const cell = section.lookup.get(key(x, y, z)); return aliveFalling(cell) ? cell : null;
    });
    if (!candidate) return null;
    candidate.point = bodyPoint(section, candidate.point); candidate.normal = bodyDirection(section, candidate.normal);
    return { ...candidate, section };
  }

  raycast(origin, direction, range = 80, { ignoreSection } = {}) {
    if (!validPoint(origin) || !validPoint(direction) || !Number.isFinite(range) || range <= 0) throw new TypeError('City rays need finite points and a positive finite range.');
    const length = Math.hypot(direction.x, direction.y, direction.z);
    if (length < 1e-10) throw new RangeError('City ray direction must be nonzero.');
    const dir = { x: direction.x / length, y: direction.y / length, z: direction.z / length };
    const entry = rayBox(origin, dir, this.bounds, range);
    let hit = walkRay(origin, dir, entry, (x, y, z) => this.getCell(x, y, z));
    for (const section of this.fallingSections) {
      if (section === ignoreSection) continue;
      const candidate = this._rayBody(section, origin, dir, hit?.distance ?? range);
      if (candidate && (!hit || candidate.distance < hit.distance)) {
        hit = candidate;
      }
    }
    return hit;
  }

  hammer(origin, direction, { protectTerrain = false } = {}) {
    const hit = this.raycast(origin, direction, CITY_CONFIG.hammerReach);
    if (!hit) return { hit: null, destroyed: 0 };
    const point = hit.section ? bodyPoint(hit.section, hit.cell) : cellPoint(hit.cell);
    const destroyed = this._damageSphere(point, 1.05, 3, true, { protectTerrain });
    if (destroyed) this._checkSupport({ point, direction, power: .7 }); this._commit(); this._event('hammer', { ...point, destroyed });
    return { hit, destroyed };
  }

  /** Ore is collected only by a real pickaxe cut, never by explosions, worms or already empty space. */
  pickaxe(origin, direction) {
    const hit = this.raycast(origin, direction, CITY_CONFIG.hammerReach), oreIds = [];
    const minable = cell => cell.material === 'rock' || cell.material === 'copper-ore';
    if (!hit || !minable(hit.cell)) return { hit, destroyed: 0, ore: 0, oreIds };
    const point = hit.section ? bodyPoint(hit.section, hit.cell) : cellPoint(hit.cell);
    const destroyed = this._damageSphere(point, .55, 4, false, { acceptCell: minable,
      onDestroyed: cell => { if (cell.material === 'copper-ore') oreIds.push(cell.id); } });
    if (destroyed) this._checkSupport({ point, direction, power: .3 });
    this._commit(); this._event('pickaxe', { ...point, destroyed, ore: oreIds.length });
    return { hit, destroyed, ore: oreIds.length, oreIds };
  }

  get remainingOre() { return this._oreCells.reduce((count, cell) => count + Number(cell.active || aliveFalling(cell)), 0); }

  laserSword(origin, direction) {
    const hit = this.raycast(origin, direction, CITY_LASER_SWORD.reach);
    if (!hit) return { hit: null, destroyed: 0 };
    const cut = createLaserSwordCut(hit.point, direction, S);
    const destroyed = this._damageSphere(cut.center, cut.radius, 3, true, { instant: true,
      acceptCell: (cell, at, section) => laserSwordIntersects(cut, at, cell.size, section ? bodyBasis(section) : undefined) });
    if (destroyed) this._checkSupport({ point: hit.point, direction, power: .9 });
    this._commit(); this._event('laser-sword', { ...hit.point, destroyed });
    return { hit, destroyed };
  }

  /** Damage is the peak per-voxel blast strength; omitted options retain demolition-charge strength. */
  explode(point, radius = 5.5, { damage = 10, workshopOnly = false } = {}) {
    if (!validPoint(point) || !Number.isFinite(radius) || radius <= 0 || radius > 20) throw new RangeError('City explosions need a finite position and radius from zero to twenty metres.');
    if (!Number.isFinite(damage) || damage <= 0) throw new RangeError('City blast damage must be positive and finite.');
    const acceptCell = workshopOnly ? cell => cell.feature === 'demolition-workshop' : undefined;
    const destroyed = this._damageSphere(point, radius, damage, !workshopOnly, { acceptCell });
    this.stats.explosions++; this._effect(point, radius); if (destroyed) this._checkSupport({ point, power: Math.min(7, radius * 1.1) }); this._commit();
    this._event('explosion', { ...point, radius, destroyed }); return { destroyed };
  }

  /** A bite removes only real occupied voxels, never detonates swallowed barrels, and bounds its work and particles. */
  consume(point, radius = CITY_CAVES.consumeRadius) {
    if (!validPoint(point) || !Number.isFinite(radius) || radius <= 0 || radius > CITY_CAVES.consumeMaxRadius) {
      throw new RangeError(`City bites need a finite position and radius up to ${CITY_CAVES.consumeMaxRadius} metres.`);
    }
    const destroyed = this._damageSphere(point, radius, 3, false, { instant: true,
      maxDestroyed: CITY_CAVES.consumeLimit, particleLimit: CITY_CAVES.consumeParticles });
    if (destroyed) this._checkSupport({ point, power: .3 }); this._commit(); this._event('consume', { ...point, radius, destroyed });
    return { destroyed };
  }

  _damageSphere(point, radius, power, chain, { protectTerrain = false, acceptCell, instant = false,
    maxDestroyed = Infinity, particleLimit = Infinity, onDestroyed } = {}) {
    let destroyed = 0, damaged = 0, particles = 0; const explosiveGroups = new Map();
    const damage = (cell, at, section) => {
      if (protectTerrain && cell.terrain) return;
      if (destroyed >= maxDestroyed) return;
      const distance = Math.sqrt(squaredDistance(point, at));
      if (distance > radius) return;
      if (acceptCell && !acceptCell(cell, at, section)) return;
      damaged++;
      cell.hp = instant ? 0 : Math.max(0, cell.hp - Math.max(1, Math.ceil(power * (1 - distance / (radius + .01)))));
      if (cell.hp > 0) return;
      if (chain && cell.explosiveGroup) explosiveGroups.set(cell.explosiveGroup, { ...at });
      if (cell.active) this._grid[cell.address] = 0;
      cell.active = false; cell.falling = false; destroyed++;
      if (!section || section !== this.personalCar) { this.stats.destroyed++; this._markChanged(cell); }
      if (particles++ < particleLimit) this._particle(at, cell.color, S * .65);
      onDestroyed?.(cell);
    };
    for (let x = Math.max(MIN, Math.floor((point.x - radius) / S)); x <= Math.min(MAX, Math.floor((point.x + radius) / S)) && destroyed < maxDestroyed; x++) {
      for (let y = Math.max(ANCHOR_Y, Math.floor((point.y - radius) / S)); y <= Math.min(MAX_Y, Math.floor((point.y + radius) / S)) && destroyed < maxDestroyed; y++) {
        for (let z = Math.max(MIN, Math.floor((point.z - radius) / S)); z <= Math.min(MAX, Math.floor((point.z + radius) / S)) && destroyed < maxDestroyed; z++) {
          const cell = this.getCell(x, y, z); if (cell) damage(cell, cell);
        }
      }
    }
    for (const section of this.fallingSections) {
      if (destroyed >= maxDestroyed) break;
      if (section.finished) continue;
      const dx = Math.max(section.bounds.minX - point.x, 0, point.x - section.bounds.maxX);
      const dy = Math.max(section.bounds.minY - point.y, 0, point.y - section.bounds.maxY);
      const dz = Math.max(section.bounds.minZ - point.z, 0, point.z - section.bounds.maxZ);
      const distance = Math.hypot(dx, dy, dz);
      if (distance > radius) {
        if (section.sleeping && distance <= radius + S) { section.sleeping = false; section.restTime = 0; }
        continue;
      }
      const before = destroyed, beforeDamage = damaged;
      const at = {};
      for (const cell of section.cells) {
        if (destroyed >= maxDestroyed) break;
        if (aliveFalling(cell)) damage(cell, bodyPoint(section, cell, at), section);
      }
      if (destroyed !== before) { section.revision++; this._refreshSection(section); }
      if (damaged !== beforeDamage) this._bodyImpulse(section, { point, power: power === 3 ? .7 : Math.min(7, radius * 1.1) });
      else if (section.sleeping) {
        section.sleeping = false; section.restTime = 0;
      }
    }
    for (const at of [...explosiveGroups.values()].slice(0, 8)) {
      destroyed += this._damageSphere(at, 3.2, 8, false, { protectTerrain }); this.stats.explosions++; this._effect(at, 3.2);
    }
    return destroyed;
  }

  _checkSupport(impulse) {
    const marks = this._supportMarks, queue = this._supportQueue, grid = this._grid;
    this._supportEpoch = (this._supportEpoch + 1) >>> 0;
    if (!this._supportEpoch) { marks.fill(0); this._supportEpoch = 1; }
    const stamp = this._supportEpoch; let count = 0;
    for (let z = MIN; z <= MAX; z++) for (let x = MIN; x <= MAX; x++) {
      const id = grid[key(x, ANCHOR_Y, z)];
      if (id) { marks[id] = stamp; queue[count++] = id; }
    }
    for (let at = 0; at < count; at++) {
      const address = this._addresses[queue[at]];
      for (let face = 0; face < NEIGHBORS.length; face++) {
        const id = grid[address + NEIGHBORS[face]];
        if (id && marks[id] !== stamp) { marks[id] = stamp; queue[count++] = id; }
      }
    }
    for (let firstId = 1; firstId <= this.cells.length; firstId++) {
      if (marks[firstId] === stamp || grid[this._addresses[firstId]] !== firstId) continue;
      const first = this.cells[firstId - 1];
      count = 1; queue[0] = firstId; marks[firstId] = stamp;
      for (let at = 0; at < count; at++) {
        const address = this._addresses[queue[at]];
        for (let face = 0; face < NEIGHBORS.length; face++) {
          const id = grid[address + NEIGHBORS[face]];
          if (id && marks[id] !== stamp) { marks[id] = stamp; queue[count++] = id; }
        }
      }
      const cells = Array.from(queue.subarray(0, count), id => this.cells[id - 1]);
      for (const cell of cells) {
        grid[cell.address] = 0; cell.active = false; cell.falling = true; this._markChanged(cell);
        if (!this._collapsed[cell.id]) { this._collapsed[cell.id] = 1; this.stats.collapsed++; }
      }
      const section = { id: this._nextSection++, revision: 0, cells, offset: { x: 0, y: 0, z: 0 }, vy: 0,
        lookup: new Map(cells.map(cell => [key(cell.ix, cell.iy, cell.iz), cell])) };
      this._refreshSection(section); this.fallingSections.push(section);
      if (impulse) this._bodyImpulse(section, impulse);
      this._event('collapse', { id: section.id, count: cells.length, ...cellPoint(first) });
    }
  }

  _particle(point, color, size) {
    const particle = { ...point, size, color, life: 3 + this._random() * 2,
      vx: (this._random() - .5) * 7, vy: 2 + this._random() * 5, vz: (this._random() - .5) * 7,
      rx: this._random() * 6, ry: this._random() * 6, rz: this._random() * 6 };
    if (this.debris.length < CITY_CONFIG.maxDebris) this.debris.push(particle);
    else this.debris[this._debrisCursor++ % CITY_CONFIG.maxDebris] = particle;
  }

  _effect(point, radius) {
    this.effects.push({ id: this._nextEffect++, kind: 'blast', ...point, radius, life: .65, maxLife: .65 });
    if (this.effects.length > CITY_CONFIG.maxEffects) this.effects.shift();
  }

  _event(type, payload) { this._events.push({ type, ...payload }); if (this._events.length > 200) this._events.shift(); }
  drainEvents() { return this._events.splice(0); }

  update(delta) {
    if (!Number.isFinite(delta) || delta <= 0) return;
    const dt = Math.min(.05, delta);
    for (const section of this.fallingSections) {
      if (!section.cells.some(aliveFalling)) continue;
      this._advanceBody(section, dt);
    }
    this.fallingSections = this.fallingSections.filter(section => !section.finished && section.cells.some(aliveFalling));
    for (const particle of this.debris) {
      particle.life -= dt;
      const body = { mesh: { position: particle }, vx: particle.vx, vy: particle.vy, vz: particle.vz,
        sleeping: particle.sleeping, restTime: particle.restTime };
      advanceDebrisBody(body, dt, { bounds: { x: CITY_CONFIG.halfSize - particle.size, z: CITY_CONFIG.halfSize - particle.size } });
      const floor = this.groundHeight(particle.x, particle.z, particle.y + particle.size);
      if (floor !== null) settleDebrisBody(body, floor + particle.size / 2 - particle.y, dt);
      for (const property of ['vx', 'vy', 'vz', 'sleeping', 'restTime']) particle[property] = body[property];
      if (!particle.sleeping) { particle.rx += dt * particle.vz; particle.rz += dt * particle.vx; }
    }
    this.debris = this.debris.filter(particle => particle.life > 0 && particle.y > this.bounds.minY);
    for (const effect of this.effects) effect.life -= dt;
    this.effects = this.effects.filter(effect => effect.life > 0);
    this._commit();
  }
}
