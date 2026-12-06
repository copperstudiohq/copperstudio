/** Cuttable copper drillworms. Segment poses are also projected onto the shared actor cell grid. */
const WORLD = Object.freeze({ width: 2400, height: 1800 });
const MAX_STEP = .05, MAX_PATH = 96, DIG_INTERVAL = .14, CONTACT_INTERVAL = .7, TAU = Math.PI * 2;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const wrap = angle => ((angle + Math.PI) % TAU + TAU) % TAU - Math.PI;
const live = cell => cell.active && cell.hp > 0;
const countdown = (value, dt) => Math.max(0, finite(value) - dt);

/** Geometry stays below 600 independently destructible pixels, including the largest fourteen-ring body. */
export const WORM_ENEMY_CATALOG = Object.freeze([
  { id: 'copper-wormling', name: 'Copper Wormling', unlockWave: 1, segments: 5, armor: 1, speed: 100, damage: 6, score: 45,
    cellSize: 4, segmentSpacing: 12, shape: 'round', drillStyle: 'stub', drillLength: 3, color: '#b67c50', edgeColor: '#edb777', drillColor: '#dce4bf' },
  { id: 'copper-drill-worm', name: 'Copper Drill Worm', unlockWave: 2, segments: 6, armor: 1, speed: 110, damage: 8, score: 65,
    cellSize: 4, segmentSpacing: 16, shape: 'barrel', drillStyle: 'spiral', drillLength: 5, color: '#ad6540', edgeColor: '#f1a86c', drillColor: '#9ab5ad' },
  { id: 'copper-needle-worm', name: 'Copper Needle Worm', unlockWave: 3, segments: 6, armor: 1, speed: 145, damage: 9, score: 80,
    cellSize: 4, segmentSpacing: 16, shape: 'needle', drillStyle: 'needle', drillLength: 7, color: '#728d84', edgeColor: '#b7d5b6', drillColor: '#ecedd3' },
  { id: 'copper-armored-worm', name: 'Copper Armored Worm', unlockWave: 4, segments: 7, armor: 3, speed: 85, damage: 12, score: 110,
    cellSize: 5, segmentSpacing: 20, shape: 'armored', drillStyle: 'auger', drillLength: 4, color: '#867262', edgeColor: '#dac3a0', drillColor: '#b6d2c4' },
  { id: 'copper-coil-worm', name: 'Copper Coil Worm', unlockWave: 6, segments: 8, armor: 2, speed: 125, damage: 13, score: 140,
    cellSize: 4, segmentSpacing: 16, shape: 'coil', drillStyle: 'fork', drillLength: 5, color: '#696e9b', edgeColor: '#b8a6e2', drillColor: '#e5c4fa' },
  { id: 'copper-saw-worm', name: 'Copper Saw Worm', unlockWave: 8, segments: 9, armor: 3, speed: 120, damage: 16, score: 180,
    cellSize: 5, segmentSpacing: 20, shape: 'saw', drillStyle: 'saw', drillLength: 5, color: '#975e47', edgeColor: '#edbc80', drillColor: '#e0cfb0' },
  { id: 'copper-lava-worm', name: 'Copper Lava Worm', unlockWave: 10, segments: 10, armor: 3, speed: 115, damage: 19, score: 220,
    cellSize: 5, segmentSpacing: 20, shape: 'lava', drillStyle: 'furnace', drillLength: 5, color: '#714339', edgeColor: '#ff9460', drillColor: '#ffe099' },
  { id: 'copper-frost-worm', name: 'Copper Frost Worm', unlockWave: 12, segments: 10, armor: 3, speed: 105, damage: 18, score: 230,
    cellSize: 5, segmentSpacing: 20, shape: 'frost', drillStyle: 'crystal', drillLength: 6, color: '#587e8c', edgeColor: '#a3e6ee', drillColor: '#e5ffff' },
  { id: 'copper-siege-worm', name: 'Copper Siege Worm', unlockWave: 16, segments: 12, armor: 4, speed: 90, damage: 23, score: 320,
    cellSize: 6, segmentSpacing: 24, shape: 'siege', drillStyle: 'ram', drillLength: 5, color: '#75645d', edgeColor: '#cda888', drillColor: '#e8d0a1' },
  { id: 'copper-titan-worm', name: 'Copper Titan Worm', unlockWave: 20, segments: 14, armor: 5, speed: 85, damage: 26, score: 420,
    cellSize: 6, segmentSpacing: 24, shape: 'titan', drillStyle: 'crown', drillLength: 6, color: '#665951', edgeColor: '#e0b07a', drillColor: '#ffe3a9' },
].map(entry => Object.freeze(entry)));
const CATALOG = new Map(WORM_ENEMY_CATALOG.map(entry => [entry.id, entry]));
export const isEnemyWorm = type => CATALOG.has(type);

function buildSegment(entry, index) {
  const cells = new Map(), head = index === 0, tail = index === entry.segments - 1;
  const put = (col, row, color = entry.color, part = 'body') => {
    const hp = entry.armor;
    cells.set(`${col},${row}`, { ix: index * 32 + col, iy: row, localX: col * entry.cellSize, localY: row * entry.cellSize,
      x: 0, y: 0, size: entry.cellSize, color, hp, maxHp: hp, active: true, part, segmentIndex: index,
      ...(part === 'weapon' ? { weaponId: 'head-drill' } : {}) });
  };
  const slim = entry.shape === 'needle', wide = ['armored', 'siege', 'titan'].includes(entry.shape);
  const halfWidth = slim ? 1 : wide ? 3 : 2, halfLength = entry.shape === 'round' ? 1 : 2;
  for (let col = -halfLength; col <= halfLength; col++) for (let row = -halfWidth; row <= halfWidth; row++) {
    if (Math.abs(col) === halfLength && Math.abs(row) === halfWidth) continue;
    if (tail && col < 0 && Math.abs(row) > Math.max(0, halfWidth + col)) continue;
    const rib = col === 0 || (entry.shape === 'coil' && (row + index) % 2 === 0);
    const seam = entry.shape === 'lava' && (col + row + index) % 3 === 0;
    put(col, row, rib || seam ? entry.edgeColor : entry.color);
  }
  if (['saw', 'frost', 'titan'].includes(entry.shape)) {
    const tooth = entry.shape === 'saw' ? index % 2 ? -1 : 1 : 0;
    put(tooth, -halfWidth - 1, entry.edgeColor); put(-tooth, halfWidth + 1, entry.edgeColor);
  }
  if (entry.shape === 'siege') { put(-1, -halfWidth, entry.edgeColor); put(1, halfWidth, entry.edgeColor); }
  if (head) {
    // Eyes occupy ordinary armored pixels: cutting one leaves a permanent hole.
    put(1, -Math.max(1, halfWidth - 1), '#ff6b5b', 'eye');
    put(1, Math.max(1, halfWidth - 1), '#ff6b5b', 'eye');
    for (let col = 1; col <= entry.drillLength; col++) {
      let radius = Math.max(0, Math.ceil(halfWidth * (1 - col / entry.drillLength)));
      if (entry.drillStyle === 'needle') radius = col < 3 ? 1 : 0;
      if (entry.drillStyle === 'saw') radius += col % 2;
      if (entry.drillStyle === 'ram') radius = col === entry.drillLength ? 1 : 2;
      for (let row = -radius; row <= radius; row++) {
        if (entry.drillStyle === 'fork' && row === 0 && col > 2) continue;
        put(halfLength + col, row, col % 2 ? entry.drillColor : entry.edgeColor, 'weapon');
      }
    }
    if (entry.drillStyle === 'crown') for (const row of [-3, 3]) {
      put(halfLength + 1, row, entry.drillColor, 'weapon'); put(halfLength + 2, row, entry.edgeColor, 'weapon');
    }
  }
  const pixels = [...cells.values()];
  return { index, head, active: true, detached: false, x: 0, y: 0, angle: 0, cells: pixels,
    radius: Math.max(...pixels.map(cell => Math.hypot(cell.localX, cell.localY))) + entry.cellSize * Math.SQRT1_2 };
}

/** Shared combat/render cells already contain world-oriented offsets; do not mirror them again. */
export function wormEnemyWorldPoint(actor, cell) { return { x: actor.x + cell.x, y: actor.y + cell.y }; }

function refreshCells(actor) {
  let radius = 0;
  for (const segment of actor.segments) {
    const c = Math.cos(segment.angle), s = Math.sin(segment.angle);
    for (const cell of segment.cells) if (live(cell)) {
      cell.x = segment.x - actor.x + cell.localX * c - cell.localY * s;
      cell.y = segment.y - actor.y + cell.localX * s + cell.localY * c;
      radius = Math.max(radius, Math.hypot(cell.x, cell.y) + cell.size * Math.SQRT1_2);
    }
  }
  actor.radius = Math.ceil(radius);
}

/** Initial placement moves inward when needed so the entire straight body starts inside the battlefield. */
export function createEnemyWorm(type, x, y, { facing = 1, id } = {}) {
  const entry = CATALOG.get(type);
  if (!entry) throw new RangeError(`Unknown Worm Mode enemy worm: ${String(type)}`);
  const segments = Array.from({ length: entry.segments }, (_, index) => buildSegment(entry, index));
  return createSegmentedWorm(entry, segments, x, y, { facing, id });
}

/** Shared articulated body for ordinary hunters and an authored machine boss. */
export function createSegmentedWorm(entry, segments, x, y, { facing = 1, id } = {}) {
  if (!entry || typeof entry.id !== 'string' || !Number.isFinite(entry.segmentSpacing) || entry.segmentSpacing <= 0
    || !Array.isArray(segments) || segments.length < 2) throw new TypeError('Segmented worms need a definition and at least two body sections.');
  if (![x, y].every(Number.isFinite)) throw new TypeError('Enemy worms require finite world coordinates.');
  if (![1, -1].includes(facing)) throw new RangeError('Enemy worm facing must be 1 or -1.');
  const type = entry.id;
  const cells = segments.flatMap(segment => segment.cells), bodyLength = (segments.length - 1) * entry.segmentSpacing;
  const bodyRadius = Math.max(...segments.slice(1).map(segment => segment.radius));
  const headRadius = segments[0].radius, spawnMargin = bodyLength + bodyRadius;
  x = clamp(x, facing === 1 ? spawnMargin : headRadius, WORLD.width - (facing === 1 ? headRadius : spawnMargin));
  y = clamp(y, Math.max(headRadius, bodyRadius), WORLD.height - Math.max(headRadius, bodyRadius));
  const wormAngle = facing === 1 ? 0 : Math.PI;
  for (const segment of segments) { segment.x = x - facing * segment.index * entry.segmentSpacing; segment.y = y; segment.angle = wormAngle; }
  const hp = cells.reduce((sum, cell) => sum + cell.hp, 0);
  const actor = { ...entry, id, type, enemyWorm: true, x, y, facing: 1, angle: 0, wormAngle, segments, cells,
    hp, maxHp: hp, bodyLength, spawnMargin, survivingSegments: segments.length, mobility: 1,
    radius: 0, vx: 0, vy: 0, dead: false, damaged: false, flash: 0, cutCooldown: 0, cooldown: 0, contactCooldown: 0,
    wormState: { pathDistance: 0, pathStep: Math.max(3, (bodyLength + entry.segmentSpacing * 2) / 80),
      path: [{ x, y, distance: 0 }, { x: x - facing * bodyLength, y, distance: -bodyLength }],
      digIn: 0, turnRate: entry.shape === 'coil' ? 3 : entry.shape === 'needle' ? 2.8 : 2.1 } };
  refreshCells(actor); return actor;
}

/** A missing whole ring severs only distal rings; bending never changes connectivity or restores a pixel. */
export function updateEnemyWormDamage(actor) {
  if (!actor?.enemyWorm || !Array.isArray(actor.segments)) throw new TypeError('Enemy worm damage requires an initialized segmented enemy.');
  const detached = [];
  let broken = false, hp = 0, count = 0;
  for (const segment of actor.segments) {
    if (!segment.cells.some(live)) broken = true;
    if (broken) for (const cell of segment.cells) if (live(cell)) { cell.active = false; cell.hp = 0; detached.push(cell); }
    segment.active = !broken;
    segment.detached = broken;
    if (segment.active) count++;
    for (const cell of segment.cells) {
      if (!live(cell)) { cell.active = false; cell.hp = 0; }
      else hp += cell.hp;
    }
  }
  actor.hp = hp; actor.survivingSegments = count;
  actor.mobility = count ? .35 + .65 * count / actor.segments.length : 0;
  actor.radius = Math.ceil(actor.cells.reduce((radius, cell) => live(cell)
    ? Math.max(radius, Math.hypot(cell.x, cell.y) + cell.size * Math.SQRT1_2) : radius, 0));
  return detached;
}

function samplePath(actor, distance) {
  let newer = { x: actor.x, y: actor.y, distance: actor.wormState.pathDistance };
  for (const older of actor.wormState.path) {
    if (older.distance > distance) { newer = older; continue; }
    const length = newer.distance - older.distance;
    const t = length > 0 ? clamp((newer.distance - distance) / length, 0, 1) : 0;
    return { x: newer.x + (older.x - newer.x) * t, y: newer.y + (older.y - newer.y) * t,
      angle: Math.atan2(newer.y - older.y, newer.x - older.x) };
  }
  return { ...newer, angle: actor.wormAngle };
}

/** Pursue the player's actual depth along a bounded, distance-sampled trail. Only surviving drill pixels attack. */
export function updateEnemyWorm(game, actor, delta) {
  if (!game?.state?.player || !isEnemyWorm(actor?.type) || !actor.wormState) throw new TypeError('Enemy worm updates require a WormGame and initialized enemy worm.');
  return updateSegmentedWorm(game, actor, delta);
}

export function updateSegmentedWorm(game, actor, delta) {
  if (!game?.state?.player || !actor?.enemyWorm || !actor.wormState) throw new TypeError('Segmented worm updates require a game and an initialized body.');
  const dt = clamp(finite(delta), 0, MAX_STEP);
  if (!dt || game.state.mode !== 'playing' || actor.dead || actor.hp <= 0) return;
  updateEnemyWormDamage(actor);
  if (actor.hp <= 0) return;
  const player = game.state.player, state = actor.wormState;
  const width = Math.max(1, finite(game.state.terrain?.width, WORLD.width));
  const height = Math.max(1, finite(game.state.terrain?.height, WORLD.height));
  const headRadius = actor.segments[0].radius, marginX = Math.min(headRadius, width / 2), marginY = Math.min(headRadius, height / 2);
  const targetX = clamp(finite(player.x, actor.x), marginX, width - marginX);
  const targetY = clamp(finite(player.y, actor.y), marginY, height - marginY);
  const dx = targetX - actor.x, dy = targetY - actor.y, distance = Math.hypot(dx, dy);
  const desired = distance > .001 ? Math.atan2(dy, dx) : actor.wormAngle;
  actor.wormAngle = wrap(actor.wormAngle + clamp(wrap(desired - actor.wormAngle), -state.turnRate * dt, state.turnRate * dt));
  const speed = actor.speed * actor.mobility * Math.min(1, distance / Math.max(12, headRadius * .65));
  const previousX = actor.x, previousY = actor.y;
  actor.x = clamp(actor.x + Math.cos(actor.wormAngle) * speed * dt, marginX, width - marginX);
  actor.y = clamp(actor.y + Math.sin(actor.wormAngle) * speed * dt, marginY, height - marginY);
  actor.vx = (actor.x - previousX) / dt; actor.vy = (actor.y - previousY) / dt;
  actor.facing = 1; actor.angle = 0;
  actor.flash = countdown(actor.flash, dt); actor.contactCooldown = countdown(actor.contactCooldown, dt);
  state.digIn = countdown(state.digIn, dt);
  state.pathDistance += Math.hypot(actor.x - previousX, actor.y - previousY);
  if (Math.hypot(actor.x - state.path[0].x, actor.y - state.path[0].y) >= state.pathStep) {
    state.path.unshift({ x: actor.x, y: actor.y, distance: state.pathDistance });
  }
  const cutoff = state.pathDistance - actor.bodyLength - actor.segmentSpacing * 2;
  while (state.path.length > 2 && state.path.at(-2).distance < cutoff) state.path.pop();
  if (state.path.length > MAX_PATH) state.path.length = MAX_PATH;
  for (const segment of actor.segments) if (segment.active) {
    const pose = segment.head ? { x: actor.x, y: actor.y, angle: actor.wormAngle }
      : samplePath(actor, state.pathDistance - segment.index * actor.segmentSpacing);
    const mx = Math.min(segment.radius, width / 2), my = Math.min(segment.radius, height / 2);
    segment.x = clamp(pose.x, mx, width - mx); segment.y = clamp(pose.y, my, height - my); segment.angle = pose.angle;
  }
  refreshCells(actor);
  const weapons = actor.segments[0].cells.filter(cell => live(cell) && cell.part === 'weapon'
    && (!actor.contactWeaponId || cell.weaponId === actor.contactWeaponId));
  if (!weapons.length) return;
  if (state.digIn === 0) {
    // One conservative head-sized excavation per cadence: no healing and no per-body terrain loop.
    const offset = clamp(finite(actor.excavationOffset, actor.cellSize * 2), 0, headRadius);
    const radius = clamp(finite(actor.excavationRadius, headRadius), actor.cellSize, headRadius);
    game.excavateGround?.(actor.x + Math.cos(actor.wormAngle) * offset,
      actor.y + Math.sin(actor.wormAngle) * offset, radius, { consume: false });
    state.digIn = DIG_INTERVAL;
  }
  if (actor.contactCooldown > 0) return;
  for (const cell of weapons) {
    const point = wormEnemyWorldPoint(actor, cell);
    if (game.playerContact?.(point.x, point.y, cell.size * .5, false)) {
      game.hurtPlayer?.(actor.damage, point.x, point.y); actor.contactCooldown = CONTACT_INTERVAL; break;
    }
  }
}
