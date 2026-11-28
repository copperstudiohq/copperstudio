import { ARENA_SIZE } from './arena-config.js';

export const COPPER_HILLS_SIZE = ARENA_SIZE;
export const COPPER_HILLS_GRID = Object.freeze({ cellSize: 1, columns: ARENA_SIZE.width, rows: ARENA_SIZE.depth });

const MOUNDS = [
  { x: -18, z: -15, width: 17, depth: 14, height: 4.8 },
  { x: 18, z: -15, width: 17, depth: 14, height: 4.2 },
  { x: -18, z: 15, width: 17, depth: 14, height: 4.3 },
  { x: 18, z: 15, width: 17, depth: 14, height: 4.8 },
];
const { columns, rows, cellSize } = COPPER_HILLS_GRID;
const heights = new Float32Array((columns + 1) * (rows + 1));
for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
  const x = column * cellSize - COPPER_HILLS_SIZE.halfWidth;
  const z = row * cellSize - COPPER_HILLS_SIZE.halfDepth;
  let height = 0;
  for (const mound of MOUNDS) {
    const radius = ((x - mound.x) / mound.width) ** 2 + ((z - mound.z) / mound.depth) ** 2;
    if (radius < 1) height += mound.height * (1 - radius) ** 2;
  }
  heights[row * (columns + 1) + column] = height;
}

/**
 * Exact height of the rendered one-metre triangles, shared by movement and combat.
 * The central railway and starting position stay flat; slopes never exceed .53.
 * Samples outside the arena clamp to its edge, including decorative rail supports.
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export function copperHillsHeightAt(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) throw new RangeError('Copper Hills coordinates must be finite numbers.');
  const gx = (Math.max(-COPPER_HILLS_SIZE.halfWidth, Math.min(COPPER_HILLS_SIZE.halfWidth, x)) + COPPER_HILLS_SIZE.halfWidth) / cellSize;
  const gz = (Math.max(-COPPER_HILLS_SIZE.halfDepth, Math.min(COPPER_HILLS_SIZE.halfDepth, z)) + COPPER_HILLS_SIZE.halfDepth) / cellSize;
  const column = Math.min(columns - 1, Math.floor(gx)), row = Math.min(rows - 1, Math.floor(gz));
  const tx = gx - column, tz = gz - row, index = row * (columns + 1) + column;
  const a = heights[index], b = heights[index + 1];
  const c = heights[index + columns + 1], d = heights[index + columns + 2];
  return tx + tz <= 1 ? a + (b - a) * tx + (c - a) * tz
    : d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
}

export const copperHillsHeight = copperHillsHeightAt;
