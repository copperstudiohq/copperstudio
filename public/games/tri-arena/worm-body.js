/** Shared physical pixels for the playable worm. Rendering, contacts and repair use this same grid. */
import { wormSkin } from './worm-cosmetics.js';

export const WORM_MAX_SEGMENTS = 100;
const SIZE = 5.6, GRID = 6;
export const wormBodyScale = player => Number.isFinite(player?.scale) && player.scale > 0 ? player.scale : 1;
export const wormBodyFacing = player => player?.facing === -1 || player?.facing === 1 ? player.facing
  : Number.isFinite(player?.angle) && Math.cos(player.angle) < 0 ? -1 : 1;
const boundsCache = new WeakMap();

function copperProfile(head) {
  const cells = [];
  for (let row = -2; row <= 2; row++) for (let col = -2; col <= 2; col++) {
    if (Math.abs(row) + Math.abs(col) > 3) continue;
    const material = col === 0 && row === 0 || head && col === 1 && row === -1 ? 'core'
      : col === -1 && row === -1 ? 'joint'
        : row === -2 || col === 2 ? 'edge' : row > 0 ? 'shadow' : 'body';
    cells.push({ x: col * GRID, y: row * GRID, size: SIZE, material, active: true });
  }
  for (const row of [-1, 0, 1]) cells.push({ x: -18, y: row * GRID, size: SIZE, material: 'joint', active: true });
  if (head) for (let col = 0; col < 4; col++) for (let row = -(3 - col); row <= 3 - col; row++) {
    cells.push({ x: 18 + col * GRID, y: row * GRID, size: SIZE,
      material: col % 2 ? 'edge' : 'steel', active: true, drill: true, motion: 'drill', phase: col + row });
  }
  return cells;
}

function formProfile(form, head, variant) {
  if (form === 'drill') return copperProfile(head);
  const cells = new Map();
  const put = (col, row, material = 'body', extra = {}) => cells.set(`${col},${row}`,
    { x: col * GRID, y: row * GRID, size: SIZE, material, active: true, ...extra });
  const bite = (col, row, material = 'steel', motion = 'jaw') => put(col, row, material, { drill: true, motion });
  if (form === 'earthworm') {
    const band = variant === 1, height = band ? 3 : 2;
    for (let col = -2; col <= 2; col++) for (let row = -height; row <= height; row++) {
      if (Math.abs(row) === height && Math.abs(col) === 2) continue;
      const material = Math.abs(row) === height ? 'edge' : band ? 'steel'
        : col === -1 ? 'joint' : row > 0 ? 'shadow' : 'body';
      put(col, row, material);
    }
    if (head) for (let col = 3; col <= 6; col++) {
      const halfHeight = col === 6 ? 1 : 2;
      for (let row = -halfHeight; row <= halfHeight; row++) {
        const material = col === 6 && row === 0 ? 'core' : Math.abs(row) === halfHeight ? 'edge' : 'body';
        bite(col, row, material, 'nose');
      }
    }
    return [...cells.values()];
  }
  if (form === 'conveyor') {
    for (let col = -3; col <= 2; col++) for (let row = -1; row <= 1; row++) {
      put(col, row, row ? 'shadow' : col === -3 || col === 2 ? 'steel' : 'body', row ? { motion: 'belt' } : {});
    }
    put(-2, 2, 'steel'); put(1, 2, 'steel'); put(0, 0, 'core'); put(-3, 0, 'joint');
    if (head) {
      for (const row of [-2, 2]) for (let col = 3; col <= 5; col++) bite(col, row, 'edge', 'crusher');
      for (let row = -2; row <= 2; row++) bite(6, row, row % 2 ? 'edge' : 'steel', 'crusher');
      for (const row of [-1, 1]) bite(5, row, 'joint', 'crusher');
    }
    return [...cells.values()];
  }
  if (form === 'grub') {
    for (let col = -2; col <= 2; col++) for (let row = -3; row <= 3; row++) {
      if ((col / 2.5) ** 2 + (row / 3.1) ** 2 > 1) continue;
      put(col, row, row < -1 ? 'edge' : row > 0 ? 'shadow' : 'body');
    }
    put(-1, 3, 'joint'); put(1, 3, 'joint');
    if (head) {
      for (const side of [-1, 1]) {
        bite(3, side * 2, 'body'); bite(4, side * 2, 'edge');
        bite(5, side, 'steel'); bite(6, side, 'steel');
      }
    }
  } else if (form === 'centipede') {
    for (let col = -3; col <= 2; col++) for (let row = -2; row <= 2; row++) {
      if (Math.abs(row) === 2 && (col < -2 || col > 1)) continue;
      put(col, row, Math.abs(row) === 2 ? 'edge' : 'body');
    }
    const legs = [
      { points: [[-3, 2], [-3, 3], [-4, 3]], phase: Math.PI, material: 'shadow' },
      { points: [[0, 2], [1, 3], [1, 4]], phase: 0, material: 'edge' },
      { points: [[3, 2], [3, 3], [4, 3]], phase: Math.PI * 2 / 3, material: 'shadow' },
      { points: [[-1, 2], [-2, 3], [-2, 4]], phase: Math.PI / 2, material: 'joint' },
    ];
    for (const leg of legs) for (const [col, row] of leg.points) for (const side of [-1, 1]) {
      put(col, row * side, leg.material, { motion: 'leg', phase: variant * .85 + leg.phase });
    }
    if (head) {
      // Both antennae and both pincers are physical pixels, not decorative overlays.
      for (const side of [-1, 1]) for (const [col, row] of [[2, 3], [3, 4], [4, 5]]) {
        put(col, row * side, 'edge', { part: 'antenna' });
      }
      for (const side of [-1, 1]) {
        bite(3, side, 'body'); bite(4, side * 2, 'edge');
        bite(5, side * 2, 'edge'); bite(6, side, 'steel');
      }
      put(1, 1, 'core');
    }
  }
  if (head) put(1, -1, 'core');
  return [...cells.values()];
}

const profiles = new Map();
function template({ head = false, skin = 'copper', index = 0 } = {}) {
  const form = wormSkin(skin).form;
  const phase = form === 'centipede' && Number.isFinite(index) ? Math.abs(Math.floor(index)) % 8
    : form === 'earthworm' && [3, 4].includes(index) ? 1 : 0;
  const key = `${form}:${Boolean(head)}:${phase}`;
  let cells = profiles.get(key);
  if (!cells) {
    cells = Object.freeze(formProfile(form, Boolean(head), phase).map(cell => Object.freeze(cell)));
    profiles.set(key, cells);
  }
  return cells;
}

/** Create independent occupancy, including a real cuttable drill on the first segment. */
export function createWormSegment(x, y, angle = 0, options = {}) {
  if (![x, y, angle].every(Number.isFinite)) throw new TypeError('A worm segment requires finite position and angle.');
  return { x, y, angle, cells: template(options).map(cell => ({ ...cell })) };
}

/** Legacy previews read immutable defaults; drawing must never silently add or restore pixels. */
export function wormSegmentCells(segment, options = {}) {
  return Array.isArray(segment?.cells) ? segment.cells : template(options);
}

function segmentsOf(player) {
  if (!player || !Array.isArray(player.segments)) throw new TypeError('Worm body contacts require player segments.');
  return player.segments;
}

/** Fixed local voxel positions, shared by drawing, contacts and hit debris. */
export function wormCellOffset(_player, cell) {
  return { x: cell.x, y: cell.y };
}

/** Center of a real pixel, using the same segment rotation and growth scale as the renderer. */
export function wormCellPoint(player, segment, cell) {
  if (![segment?.x, segment?.y, cell?.x, cell?.y].every(Number.isFinite)) {
    throw new TypeError('A worm pixel requires a finite segment and local coordinate.');
  }
  const angle = Number.isFinite(segment.angle) ? segment.angle : 0, scale = wormBodyScale(player);
  const cos = Math.cos(angle), sin = Math.sin(angle), offset = wormCellOffset(player, cell), facing = wormBodyFacing(player);
  return { x: segment.x + (offset.x * cos - offset.y * facing * sin) * scale,
    y: segment.y + (offset.x * sin + offset.y * facing * cos) * scale };
}

function radiusOf(cells) {
  let radius = boundsCache.get(cells);
  if (radius !== undefined) return radius;
  radius = cells.reduce((max, cell) => Math.max(max, Math.hypot(cell.x, cell.y) + cell.size * Math.SQRT1_2), 0);
  boundsCache.set(cells, radius); return radius;
}

/** Conservative local-space radius of the original voxel anatomy. */
export function wormSegmentRadius(segment, options = {}) {
  return radiusOf(wormSegmentCells(segment, options));
}

/** Exact circle-versus-rotated-pixel contact. Missing pixels, including a drilled hole, do not collide. */
export function wormBodyContact(player, x, y, radius = 0) {
  const segments = segmentsOf(player);
  if (![x, y, radius].every(Number.isFinite)) throw new TypeError('Worm body contact requires finite coordinates and radius.');
  if (radius < 0) throw new RangeError('Worm contact radius must be nonnegative.');
  const scale = wormBodyScale(player), facing = wormBodyFacing(player);
  let closest = null, best = Infinity;
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index], cells = wormSegmentCells(segment, { head: index === 0, skin: player.skin, index });
    if (Math.hypot(segment.x - x, segment.y - y) > radiusOf(cells) * scale + radius) continue;
    const angle = Number.isFinite(segment.angle) ? segment.angle : 0, cos = Math.cos(angle), sin = Math.sin(angle);
    const dx = (x - segment.x) / scale, dy = (y - segment.y) / scale;
    const localX = dx * cos + dy * sin, localY = (-dx * sin + dy * cos) * facing;
    for (const cell of cells) {
      if (cell.active === false) continue;
      const half = cell.size / 2, offset = wormCellOffset(player, cell);
      const nearX = Math.max(offset.x - half, Math.min(offset.x + half, localX));
      const nearY = Math.max(offset.y - half, Math.min(offset.y + half, localY));
      const distance = Math.hypot(localX - nearX, localY - nearY) * scale;
      if (distance > radius + 1e-8 || distance >= best) continue;
      best = distance;
      closest = { segment, index, cell, point: { x: segment.x + (nearX * cos - nearY * facing * sin) * scale,
        y: segment.y + (nearX * sin + nearY * facing * cos) * scale }, distance };
    }
  }
  return closest;
}

/** Chip a small local injury around a confirmed hit; health and death remain simulation responsibilities. */
export function damageWormVoxels(player, x, y, damage) {
  segmentsOf(player);
  if (![x, y, damage].every(Number.isFinite)) throw new TypeError('Worm voxel damage requires finite hit coordinates and damage.');
  if (damage <= 0) return { removed: [], count: 0, segmentIndex: null };
  const scale = wormBodyScale(player), contact = wormBodyContact(player, x, y, .01 * scale);
  if (!contact) return { removed: [], count: 0, segmentIndex: null };
  const segment = contact.segment;
  // Damage can migrate an old saved body, but passive rendering cannot mutate it.
  if (!Array.isArray(segment.cells)) segment.cells = createWormSegment(segment.x, segment.y, segment.angle,
    { head: contact.index === 0, skin: player.skin, index: contact.index }).cells;
  const angle = Number.isFinite(segment.angle) ? segment.angle : 0, cos = Math.cos(angle), sin = Math.sin(angle);
  const dx = (contact.point.x - segment.x) / scale, dy = (contact.point.y - segment.y) / scale;
  const localX = dx * cos + dy * sin, localY = (-dx * sin + dy * cos) * wormBodyFacing(player);
  const patch = Math.min(12, 4 + Math.min(40, damage) * .18);
  const removed = [];
  for (const cell of segment.cells) {
    if (cell.active === false) continue;
    const struck = cell.x === contact.cell.x && cell.y === contact.cell.y;
    const offset = wormCellOffset(player, cell);
    if (!struck && Math.hypot(offset.x - localX, offset.y - localY) > patch) continue;
    const point = wormCellPoint(player, segment, cell);
    cell.active = false;
    removed.push({ ...point, size: cell.size * scale, material: cell.material, colorRole: cell.material,
      angle, segmentIndex: contact.index });
  }
  return { removed, count: removed.length, segmentIndex: contact.index, point: { ...contact.point } };
}

/** Restore missing original pixels, never duplicate cells or change the player's health. */
export function repairWormVoxels(player, count) {
  const segments = segmentsOf(player);
  if (count !== Infinity && (!Number.isFinite(count) || count < 0)) throw new RangeError('Worm repair count must be nonnegative or Infinity for a full repair.');
  let restored = 0;
  const budget = Math.floor(count);
  for (const segment of segments) for (const cell of segment.cells || []) {
    if (restored >= budget) return restored;
    if (cell.active === false) { cell.active = true; restored++; }
  }
  return restored;
}

/** One surviving drill pixel remains functional; a completely severed drill cannot attack. */
export function wormDrillAvailable(player) {
  const head = segmentsOf(player)[0];
  return Boolean(head && wormSegmentCells(head, { head: true, skin: player.skin, index: 0 }).some(cell => cell.active !== false && cell.drill));
}
