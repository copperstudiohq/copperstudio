import { wormSkin } from './worm-cosmetics.js';

export const MINI_WORM_LIMIT = 10;
export const MINI_WORM_PIXEL_SIZE = 4;
export const MINI_WORM_COLUMNS = 15;
export const MINI_WORM_ROWS = 6;
export const MINI_WORM_SEGMENTS = 5;

const LEASH = 350, SEEK_RADIUS = 180, RETARGET_SECONDS = .3, ATTACK_SECONDS = .22;
const SECTION_SPACING = 12, PATH_LIMIT = 100;
const STANDOFF = 8, CUT_RADIUS = MINI_WORM_PIXEL_SIZE / 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const occupied = cell => cell && cell.solid !== false && cell.active !== false && cell.hp !== 0 && Number.isFinite(cell.x) && Number.isFinite(cell.y);

function profileSolid(form, { segmentIndex, localCol, row }) {
  const head = segmentIndex === 0, tail = segmentIndex === MINI_WORM_SEGMENTS - 1;
  if (form === 'earthworm') {
    if (segmentIndex === 1) return true; // Wider pale clitellum around the four-pixel body.
    if (head && localCol === 2 || tail && localCol === 0) return row === 2 || row === 3;
    return row >= 1 && row <= 4;
  }
  if (form === 'grub') {
    if (head && localCol === 2) return row === 1 || row === 4; // Open mandibles, not a painted mouth.
    if (tail && localCol === 0) return row === 2 || row === 3;
    return localCol === 1 || row >= 1 && row <= 4;
  }
  if (form === 'centipede') {
    if (head && localCol === 2) return row === 1 || row === 4;
    if (head && localCol === 0) return row >= 1 && row <= 4;
    return localCol === 1 || localCol === 2 && row >= 1 && row <= 4 || row === 2 || row === 3;
  }
  if (form === 'conveyor') {
    if (head && localCol === 2) return true; // Full-height vertical crusher bar.
    return row === 1 || row === 4 || localCol !== 0 && (row === 2 || row === 3);
  }
  if (head) return localCol === 0 || localCol === 1 && row >= 1 && row <= 4 || localCol === 2 && (row === 2 || row === 3);
  return localCol !== 0 || row >= 1 && row <= 4;
}

function pixelStyle(form, cell) {
  const { col, row, segmentIndex, localCol } = cell, head = segmentIndex === 0;
  let material = row === 0 ? 'edge' : row >= 4 ? 'shadow' : 'body';
  const style = { part: 'body', solid: profileSolid(form, cell) };
  if (form === 'earthworm') {
    material = row === 0 || row === 5 ? 'edge' : col % 3 === 0 ? 'joint' : row > 2 ? 'shadow' : 'body';
    if (segmentIndex === 1) { material = row === 0 || row === 5 ? 'edge' : 'steel'; style.part = 'clitellum'; }
    if (head && localCol === 2 && [2, 3].includes(row)) { material = 'core'; style.part = 'mouth'; style.drill = true; }
  } else if (form === 'grub') {
    if (row === 0 || row === 5) material = 'edge';
    else if (localCol === 0) material = 'joint';
    if (head && localCol === 1 && row === 1) { material = 'core'; style.part = 'eye'; }
    if (head && localCol === 2 && [1, 4].includes(row)) { material = 'steel'; style.part = 'mouth'; style.drill = true; }
  } else if (form === 'centipede') {
    material = localCol === 0 ? 'shadow' : 'body';
    if (row === 0 || row === 5) {
      material = col % 2 ? 'edge' : 'joint'; style.part = 'leg'; style.motion = 'leg'; style.phase = col * .8;
      if (head) { style.part = 'antenna'; delete style.motion; delete style.phase; }
    }
    if (head && localCol === 1 && [1, 4].includes(row)) { material = 'core'; style.part = 'eye'; }
    if (head && localCol === 2 && [1, 4].includes(row)) { material = 'steel'; style.part = 'mouth'; style.drill = true; }
  } else if (form === 'conveyor') {
    if (row === 1 || row === 4) { material = 'shadow'; style.part = 'tread'; style.motion = 'belt'; }
    else if ([2, 3].includes(row) && localCol === 1) { material = 'steel'; style.part = 'roller'; }
    else if (localCol === 0) material = 'joint';
    if (head && localCol === 1 && row === 2) { material = 'core'; style.part = 'eye'; }
    if (head && localCol === 2) {
      material = row % 2 ? 'steel' : 'edge'; style.part = 'crusher'; style.drill = true; style.motion = 'crusher';
    }
  } else {
    if (localCol === 0) { material = 'joint'; style.part = 'joint'; }
    else if (localCol === 1 && [1, 4].includes(row)) material = 'steel';
    if (head && localCol === 0 && row === 1) { material = 'core'; style.part = 'eye'; }
    if (head && localCol >= 1 && style.solid) {
      material = row % 2 ? 'steel' : 'edge'; style.part = 'drill'; style.drill = true; style.motion = 'drill';
    }
  }
  return { material, ...style };
}

/** Changing a skin changes detail roles, never cell identity, missing pixels, or body poses. */
export function setMiniWormSkin(mini, skin) {
  if (!Array.isArray(mini?.cells)) throw new TypeError('A mini worm skin requires a real pixel body.');
  const palette = wormSkin(skin);
  for (const cell of mini.cells) {
    delete cell.motion; delete cell.phase; delete cell.drill;
    Object.assign(cell, pixelStyle(palette.form, cell)); cell.color = palette[cell.material];
  }
  mini.skin = palette.id; mini.profileSkin = palette.id;
  return mini;
}

/** Five articulated sections have a 15 by 6 grid; solid slots form each skin's real outline. */
export function createMiniWorm({ id, index = 0, x = 0, y = 0, angle = 0, skin, hat = 'none', trail = 'none', trailSymbol = '✦' } = {}) {
  if (![x, y, angle].every(Number.isFinite)) throw new TypeError('Mini worm coordinates and angle must be finite numbers.');
  index = Number.isFinite(index) ? clamp(Math.floor(index), 0, MINI_WORM_LIMIT - 1) : 0;
  const cells = [], segments = [], c = Math.cos(angle), s = Math.sin(angle);
  for (let segmentIndex = 0; segmentIndex < MINI_WORM_SEGMENTS; segmentIndex++) {
    const section = { x: x - segmentIndex * SECTION_SPACING * c, y: y - segmentIndex * SECTION_SPACING * s, angle, cells: [] };
    for (let row = 0; row < MINI_WORM_ROWS; row++) for (let localCol = 0; localCol < 3; localCol++) {
      const localX = (localCol - 1) * MINI_WORM_PIXEL_SIZE, col = 12 - segmentIndex * 3 + localCol;
      const cell = { col, row, segmentIndex, localCol, ix: col, iy: row, localX,
        x: -segmentIndex * SECTION_SPACING + localX, y: (row - 2.5) * MINI_WORM_PIXEL_SIZE,
        size: MINI_WORM_PIXEL_SIZE, active: true, hp: 1, maxHp: 1 };
      cells.push(cell); section.cells.push(cell);
    }
    segments.push(section);
  }
  const initialLength = MINI_WORM_SEGMENTS * SECTION_SPACING + 4;
  const mini = { id: id ?? `mini-${index + 1}`, type: 'mini-worm', index, x, y, angle, facing: c < 0 ? -1 : 1, scale: 1,
    skin, hat, trail, trailSymbol, cells, segments, speed: 0, status: 'follow', pathDistance: 0,
    path: [{ x: x - initialLength * c, y: y - initialLength * s, distance: -initialLength }, { x, y, distance: 0 }],
    targetId: null, targetKind: null, targetCellIndex: -1, retargetIn: 0, attackCooldown: 0 };
  return setMiniWormSkin(mini, skin);
}

function updateBody(mini, moved) {
  const path = mini.path;
  if (!Array.isArray(path) || !Array.isArray(mini.segments)) return;
  if (moved > 1e-8) {
    mini.pathDistance += moved;
    const point = { x: mini.x, y: mini.y, distance: mini.pathDistance }, last = path.at(-1), previous = path.at(-2);
    // Keep at least one world pixel between history anchors, retaining the current head every frame.
    if (previous && last.distance - previous.distance < 1) path[path.length - 1] = point;
    else path.push(point);
    if (path.length > PATH_LIMIT) path.splice(0, path.length - PATH_LIMIT);
  }
  Object.assign(mini.segments[0], { x: mini.x, y: mini.y, angle: mini.angle });
  for (let index = 1; index < mini.segments.length; index++) {
    const wanted = mini.pathDistance - index * SECTION_SPACING;
    let newer = path.at(-1), older = path[0];
    for (let at = path.length - 2; at >= 0; at--) {
      older = path[at];
      if (older.distance <= wanted) break;
      newer = older;
    }
    const span = newer.distance - older.distance, fraction = span > 0 ? (wanted - older.distance) / span : 0;
    Object.assign(mini.segments[index], { x: older.x + (newer.x - older.x) * fraction,
      y: older.y + (newer.y - older.y) * fraction, angle: Math.atan2(newer.y - older.y, newer.x - older.x) });
  }
}

/** Enemy/scenery profiles use facing when present, otherwise their actual rotation. */
function cellPoint(actor, cell) {
  if (Number.isFinite(actor.facing)) return { x: actor.x + cell.x * actor.facing, y: actor.y + cell.y };
  const c = Math.cos(actor.angle || 0), s = Math.sin(actor.angle || 0);
  return { x: actor.x + cell.x * c - cell.y * s, y: actor.y + cell.x * s + cell.y * c };
}

/** Use a real head cutter's front edge, with the same local-Y reflection as the renderer. */
function closestCutter(mini, targetPoint) {
  const head = mini.segments?.[0];
  if (!head) return null;
  const c = Math.cos(head.angle), s = Math.sin(head.angle), facing = mini.facing === -1 ? -1 : 1;
  let best = null, nearest = Infinity;
  for (const cell of head.cells) {
    if (!occupied(cell) || !cell.drill) continue;
    const x = cell.localX + cell.size / 2, y = cell.y * facing;
    const point = { x: head.x + x * c - y * s, y: head.y + x * s + y * c }, gap = distance(point, targetPoint);
    if (gap < nearest) { best = { cell, point, localY: y }; nearest = gap; }
  }
  return best;
}

function validActor(actor, kind) {
  if (!actor || actor.dead || !Number.isFinite(actor.x) || !Number.isFinite(actor.y) || !Array.isArray(actor.cells)) return false;
  if (kind === 'food') return actor.type === 'tree' || actor.type === 'rock';
  return !actor.friendly && !actor.playerControlled && !['player', 'ally'].includes(actor.team) && actor.type !== 'mini-worm';
}

function clearTarget(mini) {
  mini.targetId = null; mini.targetKind = null; mini.targetCellIndex = -1;
}

function currentTarget(state, mini) {
  if (mini.targetId == null) return null;
  const kind = mini.targetKind, actors = kind === 'enemy' ? state.enemies : state.scenery;
  const actor = actors?.find(candidate => candidate.id === mini.targetId);
  const cell = actor?.cells?.[mini.targetCellIndex];
  if (!validActor(actor, kind) || !occupied(cell)) return null;
  return { actor, cell, point: cellPoint(actor, cell), kind };
}

/** Scan full cell profiles only on retarget, rather than for every mini every frame. */
function findTarget(state, mini) {
  for (const [kind, actors] of [['enemy', state.enemies], ['food', state.scenery]]) {
    let best = null, nearest = SEEK_RADIUS;
    for (const actor of actors || []) {
      if (!validActor(actor, kind)) continue;
      if (distance(actor, mini) > SEEK_RADIUS + (actor.radius || 0)) continue;
      for (let index = 0; index < actor.cells.length; index++) {
        const cell = actor.cells[index];
        if (!occupied(cell)) continue;
        const point = cellPoint(actor, cell), gap = distance(mini, point);
        if (gap >= nearest || distance(state.player, point) > LEASH - 25) continue;
        nearest = gap; best = { actor, cell, point, kind, index };
      }
    }
    if (best) return best;
  }
  return null;
}

function followPoint(player, index) {
  const angle = Number.isFinite(player.angle) ? player.angle : 0, c = Math.cos(angle), s = Math.sin(angle);
  const rank = Math.floor(index / 2), behind = 65 + rank * 60, side = (index % 2 ? 1 : -1) * (35 + rank * 2);
  return { x: player.x - c * behind - s * side, y: player.y - s * behind + c * side };
}

function moveMini(mini, point, speed, stop, dt, terrain) {
  const gap = distance(mini, point), desired = Math.atan2(point.y - mini.y, point.x - mini.x);
  const turn = Math.atan2(Math.sin(desired - mini.angle), Math.cos(desired - mini.angle));
  mini.angle += clamp(turn, -9 * dt, 9 * dt);
  mini.angle = Math.atan2(Math.sin(mini.angle), Math.cos(mini.angle));
  const step = Math.min(Math.max(0, gap - stop), speed * dt), oldX = mini.x, oldY = mini.y;
  // Turn in place before moving toward a target behind the mini.
  const alignment = Math.max(0, Math.cos(desired - mini.angle));
  const width = Number.isFinite(terrain?.width) ? terrain.width : 2400;
  const height = Number.isFinite(terrain?.height) ? terrain.height : 1800;
  mini.x = clamp(mini.x + Math.cos(mini.angle) * step * alignment, 16, Math.max(16, width - 16));
  mini.y = clamp(mini.y + Math.sin(mini.angle) * step * alignment, 16, Math.max(16, height - 16));
  const moved = Math.hypot(mini.x - oldX, mini.y - oldY);
  mini.speed = moved / dt;
  // Rendering reflects local Y to keep eyes and hats upright; the nose stays on local +X.
  const facingCos = Math.cos(mini.angle);
  if (facingCos > .08) mini.facing = 1;
  else if (facingCos < -.08) mini.facing = -1;
  updateBody(mini, moved);
}

/** Helpers share the game's real cut/food/armor path and never change health directly. */
export function updateMiniWorms(game, dt) {
  const state = game?.state, player = state?.player;
  if (state?.mode !== 'playing' || !player || !Number.isFinite(player.x) || !Number.isFinite(player.y)
    || !Array.isArray(state.companions) || typeof game.cutAt !== 'function' || !Number.isFinite(dt) || dt <= 0) return;
  dt = Math.min(dt, .05);
  for (let index = 0; index < Math.min(MINI_WORM_LIMIT, state.companions.length); index++) {
    const mini = state.companions[index];
    if (!mini || !Number.isFinite(mini.x) || !Number.isFinite(mini.y)) continue;
    if (!Number.isFinite(mini.angle)) mini.angle = 0;
    if (mini.profileSkin !== mini.skin) setMiniWormSkin(mini, mini.skin);
    mini.attackCooldown = Math.max(0, (mini.attackCooldown || 0) - dt);
    mini.retargetIn = Math.max(0, (mini.retargetIn || 0) - dt);
    const returning = distance(mini, player) > LEASH;
    let target = returning ? null : currentTarget(state, mini);
    if (target && distance(target.point, player) > LEASH - 25) target = null;
    if (!target || mini.retargetIn === 0) {
      target = returning ? null : findTarget(state, mini);
      mini.retargetIn = RETARGET_SECONDS + index * .007;
      if (target) {
        mini.targetId = target.actor.id; mini.targetKind = target.kind; mini.targetCellIndex = target.index;
      } else clearTarget(mini);
    }
    mini.status = returning ? 'return' : target ? (target.kind === 'enemy' ? 'fight' : 'eat') : 'follow';
    const playerGap = distance(mini, player);
    const cutter = target ? closestCutter(mini, target.point) : null;
    // Aim the selected jaw/tooth at the target, rather than attacking through an empty mouth center.
    const point = target ? { x: target.point.x + Math.sin(mini.angle) * (cutter?.localY || 0),
      y: target.point.y - Math.cos(mini.angle) * (cutter?.localY || 0) } : followPoint(player, mini.index ?? index);
    const speed = returning || playerGap > 220 ? 440 : target ? 185 : Math.min(330, 100 + distance(mini, point) * 1.2 + (player.speed || 0) * .35);
    moveMini(mini, point, speed, target ? STANDOFF : 10, dt, state.terrain);
    if (!target || mini.attackCooldown > 0) continue;
    const contact = closestCutter(mini, target.point);
    if (!contact || distance(contact.point, target.point) > CUT_RADIUS + (target.cell.size || 6) * .45) continue;
    const hits = game.cutAt(target.actor, contact.point.x, contact.point.y, CUT_RADIUS, 1, { consume: true });
    mini.attackCooldown = hits ? ATTACK_SECONDS : .06;
    if (!hits || !occupied(target.cell) || target.actor.dead) mini.retargetIn = 0;
  }
}
