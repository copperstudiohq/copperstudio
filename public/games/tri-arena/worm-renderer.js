import { WORM_WORLD, wormTerrainHeightAt } from './worm-simulation.js';
import { terrainCellColor, terrainSupportY } from './worm-terrain.js';
import { wormSkin } from './worm-cosmetics.js';
import { wormBodyScale, wormSegmentCells, wormCellOffset, wormSegmentRadius, wormBodyFacing } from './worm-body.js';
import { wormHat, wormTrail, normalizeWormCustomization } from './worm-accessories.js';
import { createMiniWorm } from './worm-companions.js';

const TAU = Math.PI * 2;
const CELL = WORM_WORLD.cell;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const hash = (x, y, seed = 0) => {
  const value = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return value - Math.floor(value);
};
const COLORS = Object.freeze({
  void: '#131e23', ground: '#352e2b', dark: '#112b2b', steel: '#a1b2ad', copper: '#b87748',
  bright: '#e4ab72', shadow: '#68442e', patina: '#4a8072', cyan: '#85f1e1', red: '#ff7865',
});
const HAT_PIXELS = Object.freeze({
  helmet: ['...ccc...', '..cbbbc..', '.cbbbbbc.', '.cbdddbc.', 'ccbbbbccc'],
  'top-hat': ['..ddddd..', '..dbbbd..', '..dbbbd..', '..ccccc..', 'ddddddddd'],
  crown: ['.c..c..c.', '.cc.cccc.', '.ccccccc.', '..ccbcc..'],
  wizard: ['....a....', '....aa...', '...abaa..', '...aaaa..', '..aabaaa.', '.aaaaaaaa', 'ccccccccc'],
  miner: ['...ccc...', '..cbbbc..', '.cbbabbc.', '.cbbabbc.', 'ccccccccc'],
});
const HAT_COLORS = Object.freeze({
  helmet: { b: '#b87748', c: '#e4ab72', d: '#56777b' },
  'top-hat': { b: '#263941', c: '#d48756', d: '#14282f' },
  crown: { b: '#76e0e2', c: '#f4cc5d' },
  wizard: { a: '#7965b3', b: '#eddb91', c: '#b09be3' },
  miner: { a: '#e9ffcf', b: '#d8a846', c: '#f0d275' },
});
const TRAIL_PIXELS = Object.freeze({
  sparks: ['..a..', '..b..', 'ababa', '..b..', '..a..'],
  hearts: ['.a.a.', 'aaaaa', 'aaaaa', '.aaa.', '..a..'],
  stars: ['..a..', '.aaa.', 'aaaaa', '.aaa.', '.a.a.'],
  bubbles: ['.aaa.', 'ab..a', 'a...a', 'a...a', '.aaa.'],
  leaves: ['...aa', '..aaa', '.aaba', 'aaba.', 'aa...'],
  rainbow: ['aa...', '.bb..', '..cc.', '...dd', '....e'],
});
const TRAIL_COLORS = Object.freeze({
  sparks: { a: '#e9a953', b: '#fff0b0' }, hearts: { a: '#f28da5' },
  stars: { a: '#f9d56d' }, bubbles: { a: '#9bdeda', b: '#e6fff6' },
  leaves: { a: '#8acb87', b: '#d9e3a2' },
  rainbow: { a: '#f28c87', b: '#efc16b', c: '#91d88b', d: '#7ccddc', e: '#be9fdf' },
});

function pixelGlyph(ctx, rows, colors, pixel, bottom = null) {
  const left = -rows[0].length * pixel / 2;
  const top = bottom === null ? -rows.length * pixel / 2 : bottom - rows.length * pixel;
  for (let row = 0; row < rows.length; row++) for (let col = 0; col < rows[row].length; col++) {
    const color = colors[rows[row][col]];
    if (!color) continue;
    ctx.fillStyle = color; ctx.fillRect(left + col * pixel, top + row * pixel, pixel, pixel);
  }
}

/** Side-on voxel rendering. Occupied terrain cells are the only visible foreground earth. */
export class WormRenderer {
  constructor(canvas) {
    if (!canvas || typeof canvas.getContext !== 'function') throw new TypeError('WormRenderer requires a canvas.');
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Worm Mode could not create a 2D canvas. Please enable browser graphics.');
    this.canvas = canvas;
    this.context = context;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.camera = { x: WORM_WORLD.width / 2, y: WORM_WORLD.height / 2, zoom: 1 };
    this.cameraReady = false;
    this.rainTime = 0;
    this.destroyed = false;
    this.stats = { cellsDrawn: 0, entitiesDrawn: 0, debrisDrawn: 0, terrainTiles: 0, hatsDrawn: 0, trailsDrawn: 0, companionsDrawn: 0, miniCellsDrawn: 0 };
    this.terrain = null;
    this.terrainColors = null;
    this.actorBounds = new WeakMap();
    this.previewCustomization = null;
    this.customizationPreviewRect = null;
    const bounds = canvas.getBoundingClientRect?.();
    this.resize(Math.max(1, finite(bounds?.width, canvas.width || 1)), Math.max(1, finite(bounds?.height, canvas.height || 1)));
  }

  /** Keep the backing store bounded while leaving the simulation resolution unchanged. */
  resize(cssWidth, cssHeight, dpr = 1) {
    if (![cssWidth, cssHeight, dpr].every(Number.isFinite) || cssWidth <= 0 || cssHeight <= 0 || dpr <= 0) {
      throw new RangeError('WormRenderer dimensions and pixel ratio must be positive finite numbers.');
    }
    this.width = cssWidth;
    this.height = cssHeight;
    this.dpr = clamp(dpr, 1, 2);
    this.canvas.width = Math.max(1, Math.round(cssWidth * this.dpr));
    this.canvas.height = Math.max(1, Math.round(cssHeight * this.dpr));
    this.context.imageSmoothingEnabled = false;
    this.camera.zoom = clamp(Math.min(cssWidth / 1100, cssHeight / 800), .52, 1.2);
    this.cameraReady = false;
  }

  updateCamera(player, delta, mode) {
    const camera = this.camera;
    const halfX = this.width / camera.zoom / 2, halfY = this.height / camera.zoom / 2;
    const margin = 26;
    const targetX = halfX * 2 >= WORM_WORLD.width ? WORM_WORLD.width / 2
      : clamp(player.x, halfX - margin, WORM_WORLD.width - halfX + margin);
    const surface = wormTerrainHeightAt(player.x);
    // Near a breach, show the sky and earth together instead of centring on empty sky.
    const surfaceView = surface + halfY * .2;
    const followY = player.y >= surface - 250 && player.y <= surface + 260 ? surfaceView : player.y;
    const targetY = halfY * 2 >= WORM_WORLD.height ? WORM_WORLD.height / 2
      : clamp(followY, halfY - margin, WORM_WORLD.height - halfY + margin);
    if (!this.cameraReady) { camera.x = targetX; camera.y = targetY; this.cameraReady = true; }
    else if (mode === 'playing' || mode === 'ready') {
      const amount = 1 - Math.exp(-10 * delta);
      camera.x += (targetX - camera.x) * amount;
      camera.y += (targetY - camera.y) * amount;
    }
  }

  screenToWorld(clientX, clientY) {
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) throw new TypeError('Worm steering requires finite pointer coordinates.');
    const rect = this.canvas.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return { x: this.camera.x, y: this.camera.y };
    return {
      x: this.camera.x + ((clientX - rect.left) * this.width / rect.width - this.width / 2) / this.camera.zoom,
      y: this.camera.y + ((clientY - rect.top) * this.height / rect.height - this.height / 2) / this.camera.zoom,
    };
  }

  /** The responsive UI supplies its preview slot in canvas-relative CSS coordinates. */
  setCustomizationPreviewRect(rect) {
    if (rect === null || rect === undefined) { this.customizationPreviewRect = null; return; }
    if (![rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0) {
      throw new RangeError('The customization preview needs a finite rectangle with positive dimensions.');
    }
    this.customizationPreviewRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  }

  visible(x, y, radius = 40) {
    return Math.abs(x - this.camera.x) <= this.width / this.camera.zoom / 2 + radius
      && Math.abs(y - this.camera.y) <= this.height / this.camera.zoom / 2 + radius;
  }

  drawGround(terrain = this.terrain) {
    const ctx = this.context;
    const surface = WORM_WORLD.surfaceY;
    ctx.fillStyle = '#56777b'; ctx.fillRect(0, 0, WORM_WORLD.width, surface);
    ctx.fillStyle = '#647f7e'; ctx.fillRect(0, surface - 460, WORM_WORLD.width, 460);
    // Distant stepped copper hills are a backdrop, clearly behind the destructible front layer.
    const first = Math.floor((this.camera.x - this.width / this.camera.zoom / 2) / 32) - 2;
    const last = Math.ceil((this.camera.x + this.width / this.camera.zoom / 2) / 32) + 2;
    for (let col = first; col <= last; col++) {
      const x = col * 32;
      const height = 90 + Math.sin(x / 155) * 56 + Math.sin(x / 73) * 19;
      ctx.fillStyle = '#506c66'; ctx.fillRect(x, surface - height - 42, 33, height + 42);
      const closer = 44 + Math.sin((x + 90) / 120) * 30;
      ctx.fillStyle = '#4b6257'; ctx.fillRect(x, surface - closer, 33, closer);
    }
    // This backdrop is exposed cave space, never foreground soil or a covering mask.
    ctx.fillStyle = '#151d20'; ctx.fillRect(0, surface, WORM_WORLD.width, WORM_WORLD.height - surface);
    for (let y = surface + 54; y < WORM_WORLD.height; y += 120) {
      ctx.fillStyle = '#1b2526'; ctx.fillRect(0, y, WORM_WORLD.width, 36);
    }
    if (terrain?.cells && terrain.cols > 0 && terrain.rows > 0) {
      const tile = terrain.cellSize;
      const left = Math.max(0, Math.floor((this.camera.x - this.width / this.camera.zoom / 2) / tile) - 1);
      const right = Math.min(terrain.cols - 1, Math.ceil((this.camera.x + this.width / this.camera.zoom / 2) / tile) + 1);
      const top = Math.max(0, Math.floor((this.camera.y - this.height / this.camera.zoom / 2) / tile) - 1);
      const bottom = Math.min(terrain.rows - 1, Math.ceil((this.camera.y + this.height / this.camera.zoom / 2) / tile) + 1);
      if (this.terrainColors?.terrain !== terrain) {
        this.terrainColors = { terrain, cells: new Array(terrain.cols * terrain.rows) };
      }
      const colors = this.terrainColors.cells;
      for (let row = top; row <= bottom; row++) for (let col = left; col <= right; col++) {
        const index = row * terrain.cols + col;
        if (!terrain.cells[index]) continue;
        const x = col * tile, y = row * tile;
        ctx.fillStyle = colors[index] ??= terrainCellColor(x + tile / 2, y + tile / 2, terrain.surfaceY);
        ctx.fillRect(x, y, tile, tile);
        this.stats.terrainTiles++;
        // The original grass rim disappears with its supporting terrain pixel.
        if (row === 0 || !terrain.cells[index - terrain.cols]) {
          ctx.fillStyle = y === terrain.surfaceY ? (hash(col, row) > .5 ? '#75a17c' : '#638d6d') : '#6b5140';
          ctx.fillRect(x, y, tile, y === terrain.surfaceY ? 4 : 2);
        }
        if (col > 0 && !terrain.cells[index - 1]) {
          ctx.fillStyle = '#806048'; ctx.fillRect(x, y + 2, 2, tile - 2);
        }
      }
    }
    ctx.fillStyle = '#172327'; ctx.fillRect(0, WORM_WORLD.height - 12, WORM_WORLD.width, 12);
  }

  drawShadow(x, y, radius, alpha = .25) {
    const ctx = this.context;
    ctx.fillStyle = `rgba(2,15,16,${alpha})`;
    ctx.beginPath(); ctx.ellipse(x + 2, y + 2, radius, Math.max(3, radius * .13), 0, 0, TAU); ctx.fill();
  }

  /** Only surviving simulation cells are geometry; animation never fills cut holes. */
  drawCells(actor, time) {
    const bounds = this.cellBounds(actor);
    if (!this.visible(actor.x, actor.y, Math.max(finite(actor.radius, 20), bounds.radius) + 8)) return;
    // Enemy worm pixels already follow their segment poses in world-space offsets.
    const facing = actor.enemyWorm === true ? 1 : actor.facing === -1 ? -1 : 1;
    const ctx = this.context, flying = actor.type === 'bomber' || actor.hover > 0;
    const floor = this.terrain ? terrainSupportY(this.terrain, actor.x, actor.y) : wormTerrainHeightAt(actor.x);
    if (this.visible(actor.x, floor, Math.min(100, finite(actor.radius, 20)))) {
      this.drawShadow(actor.x, flying ? floor : actor.y, Math.max(14, Math.min(100, finite(actor.radius, 20))), flying ? .12 : .28);
    }
    ctx.save(); ctx.translate(actor.x, actor.y); ctx.scale(facing, 1);
    if (flying && actor.cells?.some(cell => cell.active !== false && cell.hp > 0 && cell.part === 'weapon')) {
      ctx.fillStyle = time % .1 < .05 ? COLORS.cyan : '#4eb5bd';
      ctx.fillRect(-28 - (Math.floor(time * 15) % 2) * 4, -8, 9, 4);
    }
    for (const cell of actor.cells || []) {
      if (cell.active === false || !(cell.hp > 0)) continue;
      const size = finite(cell.size, CELL), half = size / 2;
      if (!this.visible(actor.x + cell.x * facing, actor.y + cell.y, size)) continue;
      const color = typeof cell.color === 'string' ? cell.color : COLORS.copper;
      ctx.fillStyle = color;
      ctx.fillRect(cell.x - half, cell.y - half, size, size);
      if (actor.flash > 0 && cell.part !== 'core') {
        ctx.fillStyle = '#ffe4b84d'; ctx.fillRect(cell.x - half, cell.y - half, size, size);
      }
      // One narrow glint leaves each real pixel distinct at both phone and desktop sizes.
      if (size >= 5) {
        ctx.fillStyle = '#fff3cd1b'; ctx.fillRect(cell.x - half, cell.y - half, size, .8);
        ctx.fillStyle = '#041b232c'; ctx.fillRect(cell.x - half, cell.y + half - .7, size, .7);
      }
      if (cell.maxHp > 1 && cell.hp < cell.maxHp) {
        ctx.fillStyle = '#331f20b3'; ctx.fillRect(cell.x - half, cell.y - .8, size, 1.6);
      }
      this.stats.cellsDrawn++;
    }
    ctx.restore();
    this.stats.entitiesDrawn++;
    if (actor.maxHp > 0 && actor.hp > 0 && (actor.boss || actor.hp < actor.maxHp && ['tank', 'bomber'].includes(actor.type))) {
      const width = Math.min(220, Math.max(30, finite(actor.radius, 24) * 1.4)), y = actor.y + bounds.top - 14;
      ctx.fillStyle = '#071a21'; ctx.fillRect(actor.x - width / 2, y, width, 4);
      ctx.fillStyle = actor.boss ? COLORS.cyan : COLORS.red;
      ctx.fillRect(actor.x - width / 2, y, width * clamp(actor.hp / actor.maxHp, 0, 1), 4);
      if (actor.boss) {
        ctx.fillStyle = '#e9c89b'; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center';
        ctx.fillText(actor.name || 'COPPER BOSS', actor.x, y - 7);
      }
    }
  }

  /** Rigid profiles can cache bounds; bending enemy worms change offsets without replacing their cells. */
  cellBounds(actor) {
    let bounds = this.actorBounds.get(actor);
    if (actor.enemyWorm !== true && bounds?.cells === actor.cells) return bounds;
    let left = 0, right = 0, top = 0, bottom = 0;
    for (const cell of actor.cells || []) {
      const half = finite(cell.size, CELL) / 2;
      left = Math.min(left, cell.x - half); right = Math.max(right, cell.x + half);
      top = Math.min(top, cell.y - half); bottom = Math.max(bottom, cell.y + half);
    }
    bounds = { cells: actor.cells, left, right, top, bottom, radius: Math.max(Math.abs(left), Math.abs(right), Math.abs(top), Math.abs(bottom)) };
    this.actorBounds.set(actor, bounds); return bounds;
  }

  /** Draw only the same surviving pixels used by physical contacts. */
  drawWorm(player, time, { cull = true } = {}) {
    const ctx = this.context, segments = player.segments || [], bodyScale = wormBodyScale(player), facing = wormBodyFacing(player);
    const skin = wormSkin(player.skin);
    const spin = Math.floor(time * (player.boosting ? 24 : 12));
    for (let index = segments.length - 1; index >= 0; index--) {
      const segment = segments[index];
      const shape = { head: index === 0, skin: player.skin, index };
      if (cull && !this.visible(segment.x, segment.y, wormSegmentRadius(segment, shape) * bodyScale)) continue;
      const cells = wormSegmentCells(segment, shape);
      ctx.save(); ctx.translate(segment.x, segment.y); ctx.rotate(finite(segment.angle, player.angle));
      ctx.scale(bodyScale, bodyScale * facing);
      for (const cell of cells) {
        if (cell.active === false) continue;
        const half = cell.size / 2, offset = wormCellOffset(player, cell);
        const cycle = (((cell.phase || 0) + spin) % 3 + 3) % 3;
        const rotatingDrill = cell.motion === 'drill' || cell.drill && skin.form === 'drill';
        const role = rotatingDrill ? ['steel', 'edge', 'body'][cycle]
          : cell.motion === 'belt' ? ['shadow', 'steel', 'edge'][cycle] : cell.material;
        ctx.fillStyle = skin[role] || skin.body;
        ctx.fillRect(offset.x - half, offset.y - half, cell.size, cell.size);
        // Pixel glints and injury flashes stay inside occupied bounds, leaving holes transparent.
        ctx.fillStyle = '#fff1d426'; ctx.fillRect(offset.x - half, offset.y - half, cell.size, .65);
        if (player.invulnerable > 0 || player.flash > 0) {
          ctx.fillStyle = '#f2e2bb44'; ctx.fillRect(offset.x - half, offset.y - half, cell.size, cell.size);
        }
      }
      ctx.restore();
    }
    const head = segments[0];
    if (head && wormHat(player.hat).id !== 'none' && (!cull || this.visible(head.x, head.y, 90 * bodyScale))) {
      const cells = wormSegmentCells(head, { head: true, skin: player.skin, index: 0 });
      const top = cells.reduce((edge, cell) => Math.min(edge, cell.y - cell.size / 2), Infinity);
      ctx.save(); ctx.translate(head.x, head.y); ctx.rotate(finite(head.angle, player.angle));
      ctx.scale(bodyScale, bodyScale * facing);
      this.drawHat(player.hat, (Number.isFinite(top) ? top : -18) - .25);
      ctx.restore();
    }
  }

  /** Hats sit above the full canonical anatomy, so they cannot conceal a missing body pixel. */
  drawHat(id, bottom, pixel = 4) {
    const hat = wormHat(id).id;
    if (!HAT_PIXELS[hat]) return;
    pixelGlyph(this.context, HAT_PIXELS[hat], HAT_COLORS[hat], pixel, bottom);
    this.stats.hatsDrawn++;
  }

  drawTrail(particle, { cull = true } = {}) {
    const kind = wormTrail(particle.kind).id;
    if (kind === 'none' || !Number.isFinite(particle.x) || !Number.isFinite(particle.y)
      || cull && !this.visible(particle.x, particle.y, 40)) return;
    const life = Math.max(.01, finite(particle.life, 1.6));
    const remaining = clamp(1 - finite(particle.age) / life, 0, 1);
    if (remaining <= 0) return;
    const ctx = this.context, size = clamp(finite(particle.size, 6), 2, 16);
    ctx.save(); ctx.translate(particle.x, particle.y); ctx.rotate(finite(particle.angle));
    ctx.globalAlpha *= remaining;
    if (kind === 'custom') {
      ctx.fillStyle = '#e5c6ee'; ctx.font = `${Math.round(size * 2.4)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(normalizeWormCustomization({ trailSymbol: particle.symbol }).trailSymbol, 0, 0, size * 4);
    } else pixelGlyph(ctx, TRAIL_PIXELS[kind], TRAIL_COLORS[kind], size / 3);
    ctx.restore(); this.stats.trailsDrawn++;
  }

  /** Draw the occupied companion profile at its five independently bending section poses. */
  drawMini(mini, inheritedSkin = 'copper', { cull = true } = {}) {
    if (!Number.isFinite(mini.x) || !Number.isFinite(mini.y)) return;
    const ctx = this.context, skin = wormSkin(mini.skin === 'inherit' || !mini.skin ? inheritedSkin : mini.skin);
    const segmented = Array.isArray(mini.segments) && mini.segments.length > 0;
    const sections = segmented ? mini.segments : [mini];
    let visible = false;
    for (let index = sections.length - 1; index >= 0; index--) {
      const section = sections[index];
      if (!Number.isFinite(section.x) || !Number.isFinite(section.y)
        || cull && !this.visible(section.x, section.y, index === 0 ? 50 : 18)) continue;
      visible = true;
      ctx.save(); ctx.translate(section.x, section.y); ctx.rotate(finite(section.angle, finite(mini.angle)));
      ctx.scale(1, wormBodyFacing(mini));
      let top = Infinity;
      for (const cell of section.cells || []) {
        if (cell.solid === false) continue;
        top = Math.min(top, cell.y - cell.size / 2);
        if (cell.active === false || cell.hp === 0) continue;
        const x = segmented ? finite(cell.localX, cell.x) : cell.x, half = cell.size / 2;
        ctx.fillStyle = skin[cell.material] || skin.body;
        ctx.fillRect(x - half, cell.y - half, cell.size, cell.size);
        // Details remain within their living pixel, leaving every damaged square transparent.
        ctx.fillStyle = '#fff1d42b'; ctx.fillRect(x - half, cell.y - half, cell.size, .5);
        ctx.fillStyle = '#09212935'; ctx.fillRect(x - half, cell.y + half - .4, cell.size, .4);
        this.stats.miniCellsDrawn++;
      }
      if (index === 0) this.drawHat(mini.hat, (Number.isFinite(top) ? top : -12) - .25, 2);
      ctx.restore();
    }
    if (visible) this.stats.companionsDrawn++;
  }

  drawCustomizationPreview(state) {
    if (!['ready', 'paused', 'dead'].includes(state.mode)) return;
    const mode = this.previewCustomization || (state.previewMini ? 'mini' : null);
    if (!['worm', 'mini'].includes(mode)) return;
    const ctx = this.context, rect = this.customizationPreviewRect || {
      left: this.width * .76 - 110, top: this.height * .52 - 75, width: 220, height: 150,
    };
    // A scrolled-away responsive slot must not leave a floating preview over other controls.
    if (rect.left + rect.width <= 0 || rect.top + rect.height <= 0 || rect.left >= this.width || rect.top >= this.height) return;
    const customization = normalizeWormCustomization(state.customization);
    ctx.save();
    ctx.fillStyle = '#10282fea'; ctx.fillRect(rect.left, rect.top, rect.width, rect.height);
    ctx.strokeStyle = '#7b9d985e'; ctx.lineWidth = 1; ctx.strokeRect(rect.left + .5, rect.top + .5, rect.width - 1, rect.height - 1);
    ctx.fillStyle = '#e7d8b8'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(mode === 'mini' ? 'LITTLE WORM PREVIEW' : 'WORM PREVIEW', rect.left + rect.width / 2, rect.top + 23);
    ctx.translate(rect.left + rect.width / 2, rect.top + rect.height * .61);
    const zoom = mode === 'mini' ? Math.min(3, (rect.width - 32) / 125, (rect.height - 45) / 50)
      : Math.min(1.7, (rect.width - 24) / 190, (rect.height - 45) / 100);
    ctx.scale(Math.max(.2, zoom), Math.max(.2, zoom));
    if (mode === 'mini') ctx.translate(20, 0);
    const choice = mode === 'mini' ? customization.mini : customization;
    for (let index = 0; index < 3; index++) this.drawTrail({
      x: (mode === 'mini' ? -39 : -62) - index * 19, y: 0,
      kind: choice.trail, symbol: choice.trailSymbol, age: .2 + index * .25, life: 1.6,
      size: mode === 'mini' ? 3 : choice.trail === 'custom' ? 4 : 5, angle: 0,
    }, { cull: false });
    if (mode === 'mini') {
      const mini = createMiniWorm({ id: 'preview', x: 31, y: 0, angle: 0, ...choice,
        skin: choice.skin === 'inherit' ? state.player.skin : choice.skin });
      this.drawMini(mini, state.player.skin, { cull: false });
    } else {
      const player = { ...state.player, hat: customization.hat, scale: 1, facing: 1, angle: 0, invulnerable: 0, flash: 0,
        segments: (state.player.segments || []).slice(0, 4).map((segment, index) => ({ ...segment, x: 30 - index * 24, y: 0, angle: 0 })) };
      this.drawWorm(player, finite(state.time), { cull: false });
    }
    ctx.restore();
  }

  drawProjectile(bolt, time) {
    if (!this.visible(bolt.x, bolt.y, 100)) return;
    const ctx = this.context, bomb = bolt.kind === 'bomb';
    if (bomb && bolt.arming > 0) {
      const radius = Math.max(25, finite(bolt.blastRadius, finite(bolt.radius, 52)));
      const pulse = .65 + Math.sin(time * 18) * .2;
      const ground = finite(bolt.y, wormTerrainHeightAt(bolt.x));
      // The marked impact can be on an excavated floor as well as the original surface.
      ctx.fillStyle = '#f5644f29'; ctx.fillRect(bolt.x - radius, ground - 8, radius * 2, 8);
      ctx.strokeStyle = `rgba(255,133,102,${pulse})`; ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 5]); ctx.strokeRect(bolt.x - radius, ground - 8, radius * 2, 8); ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(bolt.x - radius, ground - 20); ctx.lineTo(bolt.x - radius, ground + 2);
      ctx.moveTo(bolt.x + radius, ground - 20); ctx.lineTo(bolt.x + radius, ground + 2); ctx.stroke();
      ctx.fillStyle = '#ffd0b0'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
      ctx.fillText(`BOMB ${Math.ceil(bolt.arming)}`, bolt.x, ground - 25);
      ctx.fillStyle = '#09242c'; ctx.fillRect(bolt.x - 4, ground - Math.min(180, 26 + bolt.arming * 56), 8, 13);
      return;
    }
    const angle = Math.atan2(finite(bolt.vy), finite(bolt.vx));
    ctx.save(); ctx.translate(bolt.x, bolt.y); ctx.rotate(angle);
    ctx.fillStyle = bolt.kind === 'shell' ? '#ffbb71' : '#ff8562';
    ctx.fillRect(-6, -2, bolt.kind === 'shell' ? 13 : 8, bolt.kind === 'shell' ? 5 : 3);
    ctx.fillStyle = '#fff0c2'; ctx.fillRect(2, -1, 4, 2); ctx.restore();
  }

  drawDebris(piece) {
    const height = Math.max(0, finite(piece.z));
    if (!this.visible(piece.x, piece.y, 35 + height)) return;
    const ctx = this.context, size = finite(piece.size, CELL);
    if (height > 3) {
      ctx.fillStyle = '#031b2038'; ctx.fillRect(piece.x - size / 2 + 4, piece.y + 5, size, size * .5);
    }
    ctx.save(); ctx.globalAlpha = clamp(finite(piece.life, 1), 0, 1);
    ctx.translate(piece.x, piece.y - height); ctx.rotate(finite(piece.angle));
    ctx.fillStyle = piece.color || COLORS.copper; ctx.fillRect(-size / 2, -size / 2, size, size); ctx.restore();
    this.stats.debrisDrawn++;
  }

  drawEffect(effect) {
    if (!this.visible(effect.x, effect.y, finite(effect.radius, 12) + 16)) return;
    const ctx = this.context, remaining = clamp(effect.life / Math.max(.01, finite(effect.maxLife, .4)), 0, 1);
    ctx.save(); ctx.globalAlpha = remaining;
    if (effect.kind === 'boss-warning') {
      const radius = Math.max(24, finite(effect.radius, 50));
      ctx.globalAlpha = .7 + Math.sin(remaining * 28) * .2;
      ctx.fillStyle = '#ed6e4b29'; ctx.fillRect(effect.x - radius, effect.y - 10, radius * 2, 10);
      ctx.strokeStyle = '#ffb080'; ctx.lineWidth = 3;
      ctx.setLineDash([9, 5]); ctx.strokeRect(effect.x - radius, effect.y - 10, radius * 2, 10); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(effect.x - radius, effect.y - 25); ctx.lineTo(effect.x - radius, effect.y + 3);
      ctx.moveTo(effect.x + radius, effect.y - 25); ctx.lineTo(effect.x + radius, effect.y + 3); ctx.stroke();
      ctx.fillStyle = '#ffe1be'; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center';
      ctx.fillText('DODGE', effect.x, effect.y - 28);
    } else if (effect.kind === 'eat') {
      const y = effect.y - 38 - (1 - remaining) * 28;
      ctx.fillStyle = '#99efbd';
      ctx.fillRect(effect.x - 6, y - 2, 12, 4);
      ctx.fillRect(effect.x - 2, y - 6, 4, 12);
      if (effect.amount >= 1) {
        ctx.font = 'bold 14px monospace'; ctx.textAlign = 'left';
        ctx.fillText(`+${Math.round(effect.amount)}`, effect.x + 10, y + 4);
      }
    } else if (effect.kind === 'blast') {
      const radius = Math.max(6, effect.radius * (1 - remaining * .7));
      ctx.fillStyle = '#ffb35c4d'; ctx.strokeStyle = '#ffd498'; ctx.lineWidth = 3 * remaining;
      const ground = this.terrain ? terrainSupportY(this.terrain, effect.x, effect.y) : wormTerrainHeightAt(effect.x);
      const surfaceBlast = Math.abs(effect.y - ground) < 12;
      const centerY = surfaceBlast ? ground : effect.y;
      ctx.beginPath();
      if (surfaceBlast) ctx.moveTo(effect.x - radius, centerY);
      ctx.arc(effect.x, centerY, radius, surfaceBlast ? Math.PI : 0, TAU);
      if (surfaceBlast) ctx.lineTo(effect.x + radius, centerY);
      ctx.fill(); ctx.stroke();
      for (let index = 0; index < 8; index++) {
        const angle = surfaceBlast ? Math.PI + index / 7 * Math.PI : index / 8 * TAU;
        ctx.fillStyle = index % 2 ? '#f3ae68' : '#ffe8b8';
        ctx.fillRect(effect.x + Math.cos(angle) * radius - 4, centerY + Math.sin(angle) * radius - 4, 8, 8);
      }
    } else {
      ctx.fillStyle = effect.kind === 'repair' ? COLORS.cyan : '#fff1c3';
      ctx.fillRect(effect.x - 3, effect.y - 3, 6, 6);
    }
    ctx.restore();
  }

  drawRain() {
    const ctx = this.context;
    const skyHeight = clamp((WORM_WORLD.surfaceY - this.camera.y) * this.camera.zoom + this.height / 2, 0, this.height);
    if (skyHeight <= 0) return;
    ctx.strokeStyle = '#afd4cc20'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let index = 0; index < 100; index++) {
      const x = (hash(index, 1) * this.width + this.rainTime * 55) % (this.width + 20) - 10;
      const y = (hash(index, 2) * skyHeight + this.rainTime * 380) % (skyHeight + 20) - 20;
      ctx.moveTo(x, y); ctx.lineTo(x - 4, Math.min(skyHeight, y + 13));
    }
    ctx.stroke();
  }

  render(state, delta = 0) {
    if (this.destroyed) return;
    if (!state?.player || !Number.isFinite(state.player.x) || !Number.isFinite(state.player.y)) {
      throw new TypeError('WormRenderer needs a state with a finite player position.');
    }
    const dt = clamp(finite(delta), 0, .05);
    this.rainTime += dt;
    this.updateCamera(state.player, dt, state.mode);
    this.terrain = state.terrain ?? null;
    this.stats = { cellsDrawn: 0, entitiesDrawn: 0, debrisDrawn: 0, terrainTiles: 0, hatsDrawn: 0, trailsDrawn: 0, companionsDrawn: 0, miniCellsDrawn: 0 };
    const ctx = this.context;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = COLORS.void; ctx.fillRect(0, 0, this.width, this.height);
    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);
    this.drawGround(this.terrain);
    const time = finite(state.time);
    for (const actor of state.scenery || []) this.drawCells(actor, time);
    for (const piece of state.debris || []) this.drawDebris(piece);
    for (const particle of (state.trails || []).slice(-384)) this.drawTrail(particle);
    for (const actor of state.enemies || []) if (actor.type !== 'bomber' && !(actor.hover > 0)) this.drawCells(actor, time);
    this.drawWorm(state.player, time);
    for (const mini of state.companions || []) this.drawMini(mini, state.player.skin);
    for (const actor of state.enemies || []) if (actor.type === 'bomber' || actor.hover > 0) this.drawCells(actor, time);
    for (const bolt of state.projectiles || []) this.drawProjectile(bolt, time);
    for (const effect of state.effects || []) this.drawEffect(effect);
    ctx.restore();
    this.drawRain();
    this.drawCustomizationPreview(state);
  }

  destroy() {
    this.destroyed = true;
    this.terrain = this.terrainColors = null;
    this.actorBounds = new WeakMap();
    this.canvas.width = this.canvas.height = 1;
  }
}
