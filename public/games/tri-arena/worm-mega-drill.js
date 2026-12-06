import { createSegmentedWorm, updateSegmentedWorm, updateEnemyWormDamage } from './worm-enemies.js';

const CELL = 6, ROOM_COLUMNS = 18, LEADING_ROOM_CENTER = 32.5, CENTER_ROW = -10;

/** Articulate the authored five-room machine, retaining its actual drills, factories and cuttable interior. */
export function createMegaDrillWorm(entry, profileCells, x, y, options = {}) {
  if (entry?.id !== 'copper-mega-drill' || !Array.isArray(profileCells) || !profileCells.length) {
    throw new TypeError('The Mega Drill worm requires its boss definition and occupied machine profile.');
  }
  const segments = Array.from({ length: 5 }, (_, index) => ({ index, head: index === 0, active: true, detached: false,
    room: 4 - index, x: 0, y: 0, angle: 0, cells: [], radius: 0 }));
  for (const cell of profileCells) {
    const index = Math.max(0, Math.min(4, 4 - Math.floor((cell.ix + 48) / ROOM_COLUMNS)));
    const segment = segments[index];
    cell.localX = (cell.ix - (LEADING_ROOM_CENTER - index * ROOM_COLUMNS)) * CELL;
    cell.localY = (cell.iy - CENTER_ROW) * CELL;
    cell.size = CELL; cell.segmentIndex = index;
    segment.cells.push(cell);
    segment.radius = Math.max(segment.radius, Math.hypot(cell.localX, cell.localY) + CELL * Math.SQRT1_2);
  }
  if (segments.some(segment => !segment.cells.length)
    || profileCells.filter(cell => cell.critical).length !== 1
    || !segments[0].cells.some(cell => cell.critical)) {
    throw new TypeError('The Mega Drill requires five occupied rooms and one core in its leading room.');
  }
  const actor = createSegmentedWorm({ ...entry, cellSize: CELL, segmentSpacing: ROOM_COLUMNS * CELL }, segments, x, y, options);
  return Object.assign(actor, { boss: true, segmentedBoss: true, contactWeaponId: 'drill', excavationRadius: 72,
    excavationOffset: 120, footHalfWidth: 0 });
}

/** Factory scheduling remains in worm-bosses; shared worm motion owns real head-drill contacts and burrowing. */
export function updateMegaDrillWorm(game, actor, dt) {
  if (actor?.type !== 'copper-mega-drill' || !actor.segmentedBoss) throw new TypeError('Mega Drill movement requires an articulated worm boss.');
  updateSegmentedWorm(game, actor, dt);
}

/** Called after real cuts: only an entirely severed room sheds the rooms behind it. */
export function refreshMegaDrillDamage(actor) {
  if (actor?.type !== 'copper-mega-drill' || !actor.segmentedBoss) throw new TypeError('Mega Drill damage requires an articulated worm boss.');
  return updateEnemyWormDamage(actor);
}
