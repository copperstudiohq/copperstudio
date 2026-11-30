/** Destructible terrain that regrows after ten active seconds in the Worm battlefield. */
export const TERRAIN_RECOVERY_SECONDS = 10;
const EPSILON = 1e-7;
const MAX_CELLS = 2_000_000;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/**
 * @typedef {object} WormTerrain
 * @property {number} width
 * @property {number} height
 * @property {number} surfaceY
 * @property {number} cellSize
 * @property {number} cols
 * @property {number} rows
 * @property {Uint8Array} cells Row-major occupancy: 1 is soil, 0 is empty.
 * @property {number} version Changes once per nonempty excavation or restoration operation.
 * @property {number} removed Number of soil cells currently missing.
 * @property {number} excavated Cumulative occupied cells excavated during this run.
 * @property {number} time Active simulation time, advanced explicitly by the caller.
 * @property {Array<{index:number,at:number}>} recoveryQueue Ordered cell restoration deadlines.
 * @property {number} recoveryHead Index of the first unprocessed restoration deadline.
 */

function validateTerrain(terrain) {
  if (!terrain || !Number.isSafeInteger(terrain.cols) || !Number.isSafeInteger(terrain.rows)
    || terrain.cols < 1 || terrain.rows < 1 || !(terrain.cells instanceof Uint8Array)
    || terrain.cells.length !== terrain.cols * terrain.rows
    || !Number.isFinite(terrain.cellSize) || terrain.cellSize <= 0
    || !Number.isFinite(terrain.width) || !Number.isFinite(terrain.height)) {
    throw new TypeError('Worm terrain requires valid dimensions and a row-major Uint8Array.');
  }
}

function finitePoint(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError('Worm terrain coordinates must be finite.');
}

function validateRecovery(terrain) {
  validateTerrain(terrain);
  if (!Number.isFinite(terrain.time) || terrain.time < 0 || !Array.isArray(terrain.recoveryQueue)
    || !Number.isSafeInteger(terrain.recoveryHead) || terrain.recoveryHead < 0
    || terrain.recoveryHead > terrain.recoveryQueue.length) {
    throw new TypeError('Worm terrain recovery requires an active clock and ordered restoration queue.');
  }
}

/** Create independent soil occupancy; the outside world boundary remains a foundation. */
export function createWormTerrain({ width = 2400, height = 1800, surfaceY = 900, cellSize = 12 } = {}) {
  if (![width, height, cellSize].every(value => Number.isSafeInteger(value) && value > 0)) {
    throw new RangeError('Worm terrain width, height and cell size must be positive safe integers.');
  }
  if (width % cellSize !== 0 || height % cellSize !== 0) {
    throw new RangeError('Worm terrain dimensions must align with the cell grid.');
  }
  if (!Number.isFinite(surfaceY) || surfaceY < 0 || surfaceY > height || (surfaceY !== height && surfaceY % cellSize !== 0)) {
    throw new RangeError('Worm terrain surface must lie inside the world and align with the cell grid.');
  }
  const cols = Math.ceil(width / cellSize), rows = Math.ceil(height / cellSize);
  if (cols * rows > MAX_CELLS) throw new RangeError(`Worm terrain cannot exceed ${MAX_CELLS} cells.`);
  const cells = new Uint8Array(cols * rows);
  if (surfaceY < height) cells.fill(1, Math.ceil(surfaceY / cellSize) * cols);
  return { width, height, surfaceY, cellSize, cols, rows, cells, version: 0, removed: 0, excavated: 0,
    time: 0, recoveryQueue: [], recoveryHead: 0 };
}

/** A deterministic earth palette, shared by rendering and falling chips. */
export function terrainCellColor(x, y, surfaceY = 900) {
  finitePoint(x, y);
  if (!Number.isFinite(surfaceY)) throw new TypeError('Worm terrain surface must be finite.');
  const col = Math.floor(x / 12), row = Math.floor((y - surfaceY) / 12);
  const hash = ((Math.imul(col, 73856093) ^ Math.imul(row, 19349663)) >>> 0) % 29;
  if (row <= 0) return hash % 2 ? '#826a47' : '#756044';
  if (row > 5 && hash < 3) return hash === 0 ? '#73523a' : '#5b4532';
  return hash > 20 ? '#403632' : hash < 7 ? '#302b29' : '#352e2b';
}

/** Empty sky, actual soil occupancy, and solid side/bottom world boundaries. */
export function terrainSolidAt(terrain, x, y) {
  validateTerrain(terrain); finitePoint(x, y);
  if (y < 0) return false;
  if (x < 0 || x >= terrain.width || y >= terrain.height) return true;
  return terrain.cells[Math.floor(y / terrain.cellSize) * terrain.cols + Math.floor(x / terrain.cellSize)] === 1;
}

/**
 * Excavate only occupied cells touched by the circle. Real chips are returned
 * once, so repeat cuts neither invent material nor advance the terrain version.
 * @returns {Array<{x:number,y:number,size:number,color:string}>}
 */
export function cutWormTerrain(terrain, x, y, radius) {
  validateRecovery(terrain); finitePoint(x, y);
  if (!Number.isFinite(radius) || radius < 0) throw new RangeError('Worm terrain cut radius must be finite and nonnegative.');
  const size = terrain.cellSize;
  const firstCol = Math.max(0, Math.floor((x - radius) / size));
  const lastCol = Math.min(terrain.cols - 1, Math.floor((x + radius) / size));
  const firstRow = Math.max(0, Math.floor((y - radius) / size));
  const lastRow = Math.min(terrain.rows - 1, Math.floor((y + radius) / size));
  const removed = [];
  for (let row = firstRow; row <= lastRow; row++) for (let col = firstCol; col <= lastCol; col++) {
    const index = row * terrain.cols + col;
    if (terrain.cells[index] !== 1) continue;
    const left = col * size, top = row * size;
    const nearX = clamp(x, left, Math.min(terrain.width, left + size));
    const nearY = clamp(y, top, Math.min(terrain.height, top + size));
    if (Math.hypot(x - nearX, y - nearY) > radius) continue;
    terrain.cells[index] = 0;
    terrain.recoveryQueue.push({ index, at: terrain.time + TERRAIN_RECOVERY_SECONDS });
    const centerX = left + size / 2, centerY = top + size / 2;
    removed.push({ x: centerX, y: centerY, size, color: terrainCellColor(centerX, centerY, terrain.surfaceY) });
  }
  if (removed.length) { terrain.version++; terrain.removed += removed.length; terrain.excavated += removed.length; }
  return removed;
}

/**
 * Advance only during active play. Each removed cell retains its original
 * deadline even when the drill crosses its empty hole again. The FIFO visits
 * due cells only; ordinary frames never scan the soil grid.
 * @returns {number} Occupied soil cells restored by this step.
 */
export function advanceWormTerrain(terrain, delta) {
  validateRecovery(terrain);
  if (!Number.isFinite(delta) || delta < 0) throw new RangeError('Worm terrain recovery delta must be finite and nonnegative.');
  if (!Number.isFinite(terrain.time + delta)) throw new RangeError('Worm terrain recovery clock cannot exceed finite time.');
  if (delta === 0) return 0;
  terrain.time += delta;
  const queue = terrain.recoveryQueue;
  let restored = 0;
  while (terrain.recoveryHead < queue.length && queue[terrain.recoveryHead].at <= terrain.time + EPSILON) {
    const { index } = queue[terrain.recoveryHead++];
    if (terrain.cells[index] === 0) { terrain.cells[index] = 1; restored++; }
  }
  if (restored) { terrain.removed = Math.max(0, terrain.removed - restored); terrain.version++; }
  // Reclaim processed deadlines in bounded batches, or immediately when idle.
  if (terrain.recoveryHead === queue.length) { terrain.recoveryQueue = []; terrain.recoveryHead = 0; }
  else if (terrain.recoveryHead >= 1024 && terrain.recoveryHead * 2 >= queue.length) {
    terrain.recoveryQueue = queue.slice(terrain.recoveryHead); terrain.recoveryHead = 0;
  }
  return restored;
}

/**
 * Find support below an actor's previous foot position. Every column under the
 * footprint is considered, including both feet and narrow remaining bridges.
 * Soil above fromY is ignored: underground bodies never snap back to the rim.
 */
export function terrainSupportY(terrain, x, fromY, halfWidth = 0) {
  validateTerrain(terrain); finitePoint(x, fromY);
  if (!Number.isFinite(halfWidth) || halfWidth < 0) throw new RangeError('Worm terrain support width must be finite and nonnegative.');
  if (fromY >= terrain.height) return terrain.height;
  if (x < 0 || x >= terrain.width) return clamp(fromY, 0, terrain.height);
  const inset = Math.min(EPSILON, halfWidth);
  const firstCol = Math.max(0, Math.floor((x - halfWidth + inset) / terrain.cellSize));
  const lastCol = Math.min(terrain.cols - 1, Math.floor((x + halfWidth - inset) / terrain.cellSize));
  const firstRow = Math.max(0, Math.ceil((fromY - EPSILON) / terrain.cellSize));
  for (let row = firstRow; row < terrain.rows; row++) {
    const offset = row * terrain.cols;
    for (let col = firstCol; col <= lastCol; col++) if (terrain.cells[offset + col] === 1) return row * terrain.cellSize;
  }
  return terrain.height;
}
