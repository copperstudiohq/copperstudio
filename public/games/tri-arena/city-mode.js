import { CityWorld, CITY_CONFIG } from './city-world.js';
import { CityRenderer } from './city-renderer.js';
import { CityZombies } from './city-zombies.js';
import { CityResidents } from './city-residents.js';
import { CITY_LASER_SWORD } from './city-laser-sword.js';
import { CityEarthworms, CITY_EARTHWORM_CONFIG } from './city-earthworm.js';
import { CityCareer, CITY_JOBS, CITY_SHOP_ITEMS, CITY_MINING_CONTRACT } from './city-career.js';
import { createCityVehicle, createCityVehicles, nearestCityVehicle, cityVehicleCondition, enterCityVehicle, advanceCityVehicle,
  syncCityDriver, exitCityVehicle } from './city-vehicles.js';
import { CITY_GARAGE, CITY_GEAR_SHOP, atCityCounter } from './city-garages.js';
import { CITY_DEMOLITION, atCityDemolitionSite } from './city-construction.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const TOOLS = ['hammer', 'rocket', 'charge', 'sword'];
const TOOL_BUTTONS = [...TOOLS, 'pickaxe'];
const CAREER_LOCATIONS = Object.freeze({ shop: CITY_GEAR_SHOP, garage: CITY_GARAGE });
const CAREER_TITLES = Object.freeze({ career: 'Jobs', shop: 'Roadside Gear Shop', garage: 'South Plaza Garage' });
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const ROCKET_BLAST_RADIUS = 3;
const CAREER_SAVE_KEY = 'rainArena.cityCareer.v1';
const eye = player => ({ x: player.x, y: player.y + 1.65, z: player.z });
const text = (node, value) => { if (node.textContent !== value) node.textContent = value; };
const freshPlayer = (world, tool = 'none') => ({ ...world.spawn, yaw: -.75, pitch: -.12, vy: 0, onGround: false, flying: false, tool, action: 0, speed: 0 });
const COLLISION_SPACING = Math.min(.2, CITY_CONFIG.cellSize);
const MAX_MOVEMENT_STEP = Math.min(.1, CITY_CONFIG.cellSize / 2);
function collisionOffsets(min, max) {
  const steps = Math.ceil((max - min) / COLLISION_SPACING);
  return Object.freeze(Array.from({ length: steps + 1 }, (_, index) => min + (max - min) * index / steps));
}
const BODY_OFFSETS = collisionOffsets(-.27, .27), BODY_HEIGHTS = collisionOffsets(.06, 1.64);

export function cityDirection({ yaw, pitch }) {
  return { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
}

function bodyBlocked(world, x, y, z) {
  // Include both body edges with gaps no larger than the smallest physical voxel.
  for (const dx of BODY_OFFSETS) for (const dz of BODY_OFFSETS) for (const dy of BODY_HEIGHTS) {
    if (world.isSolid(x + dx, y + dy, z + dz)) return true;
  }
  return false;
}

function footSupport(world, x, z, fromY) {
  let support = null;
  for (const dx of BODY_OFFSETS) for (const dz of BODY_OFFSETS) {
    const height = world.groundHeight(x + dx, z + dz, fromY);
    if (height !== null && (support === null || height > support)) support = height;
  }
  return support;
}

function moveCityPlayerStep(player, input, world, delta) {
  const dt = clamp(Number.isFinite(delta) ? delta : 0, 0, .05);
  if (!dt) return;
  let forward = input.forward || 0, strafe = input.strafe || 0;
  const magnitude = Math.max(1, Math.hypot(forward, strafe)); forward /= magnitude; strafe /= magnitude;
  const speed = input.sprint ? 8 : 4.5;
  const dx = (-Math.sin(player.yaw) * forward + Math.cos(player.yaw) * strafe) * speed * dt;
  const dz = (-Math.cos(player.yaw) * forward - Math.sin(player.yaw) * strafe) * speed * dt;
  player.speed = Math.hypot(dx, dz) / dt;
  const bounds = world.bounds;
  const moveAxis = (axis, amount) => {
    if (amount === 0) return;
    const next = { x: player.x, y: player.y, z: player.z }; next[axis] += amount;
    if (!bodyBlocked(world, next.x, next.y, next.z)) player[axis] = next[axis];
    else if (player.onGround && !bodyBlocked(world, next.x, next.y + .85, next.z)) {
      const floor = footSupport(world, next.x, next.z, next.y + .86);
      if (floor !== null && floor > player.y && floor - player.y <= .86) { player[axis] = next[axis]; player.y = floor; }
    }
  };
  moveAxis('x', dx); moveAxis('z', dz);
  if (input.jump && player.onGround) { player.vy = 7; player.onGround = false; }
  const nextY = player.y + player.vy * dt - .5 * CITY_CONFIG.gravity * dt * dt;
  player.vy -= CITY_CONFIG.gravity * dt;
  const floor = footSupport(world, player.x, player.z, player.y + .04);
  if (player.vy <= 0 && floor !== null && nextY <= floor) { player.y = floor; player.vy = 0; player.onGround = true; }
  else if (player.vy > 0 && bodyBlocked(world, player.x, nextY, player.z)) { player.vy = 0; player.onGround = false; }
  else { player.y = nextY; player.onGround = false; }
  if (player.y < bounds.minY) Object.assign(player, world.spawn, { vy: 0, onGround: false });
  player.x = clamp(player.x, bounds.minX + .35, bounds.maxX - .35);
  player.z = clamp(player.z, bounds.minZ + .35, bounds.maxZ - .35);
}

/** Sweep short physical steps through the same occupied voxels that tools remove. */
export function moveCityPlayer(player, input, world, delta) {
  player.flying = false;
  const dt = clamp(Number.isFinite(delta) ? delta : 0, 0, .05);
  if (!dt) return;
  const speed = input.sprint ? 8 : 4.5;
  const horizontal = Math.min(1, Math.hypot(input.forward || 0, input.strafe || 0)) * speed * dt;
  const verticalSpeed = Math.max(Math.abs(Number.isFinite(player.vy) ? player.vy : 0), input.jump && player.onGround ? 7 : 0);
  const vertical = (verticalSpeed + CITY_CONFIG.gravity * dt) * dt;
  const steps = Math.max(1, Math.ceil(Math.max(horizontal, vertical) / MAX_MOVEMENT_STEP));
  const stepInput = { ...input };
  for (let index = 0; index < steps; index++) {
    // A held jump starts on the frame's initial contact, not again after a mid-frame landing.
    stepInput.jump = index === 0 && input.jump;
    moveCityPlayerStep(player, stepInput, world, dt / steps);
  }
}

/** Owns the sandbox lifecycle; injectable rendering and frame scheduling allow real controller tests. */
export function bootCityMode({ document: doc = globalThis.document, window: win = globalThis.window,
  rendererFactory = (canvas, options) => new CityRenderer(canvas, options), worldFactory = () => new CityWorld(),
  requestFrame = callback => globalThis.requestAnimationFrame(callback), cancelFrame = id => globalThis.cancelAnimationFrame(id) } = {}) {
  if (!doc || !win) throw new Error('City Destruction requires a browser document and window.');
  const get = name => { const node = doc.getElementById(`city-${name}`); if (!node) throw new Error(`City Destruction is missing #city-${name}.`); return node; };
  const ui = Object.fromEntries(['canvas', 'overlay', 'ready', 'paused', 'reset-dialog', 'error', 'error-message', 'header-actions',
    'hud', 'reticle', 'look-hint', 'play-controls', 'start', 'pause', 'resume', 'reset', 'reset-confirm', 'reset-cancel', 'reload',
    'percent', 'progress', 'blocks', 'time', 'explosions', 'status', 'tool-hint', 'detonate', 'charge-count',
    'tool-hammer', 'tool-rocket', 'tool-charge', 'tool-sword', 'tool-pickaxe', 'joystick', 'joystick-stick', 'jump', 'sprint', 'use',
    'drive', 'drive-hint', 'drive-speed', 'movement-hint', 'mode-sandbox', 'mode-zombies', 'mode-description',
    'spawn-zombies', 'spawn-worm', 'worm-count', 'health', 'zombie-count', 'survival-controls', 'overrun', 'retry',
    'career-open', 'career', 'career-close', 'career-message', 'career-wallet', 'money', 'job-name', 'job-objective',
    'job-distance', 'interact', 'empty-hands', 'job-cancel', 'worm-warning', 'overrun-title', 'car-color', 'car-paint',
    'career-title', 'career-jobs', 'career-shop', 'career-garage', 'shop-open', 'shop-hint', 'garage-open', 'garage-hint',
    'spawn-car', ...CITY_JOBS.map(job => `job-${job.id}`),
    ...CITY_SHOP_ITEMS.flatMap(item => [`buy-${item.id}`, `shop-status-${item.id}`])].map(name => [name, get(name)]));
  const world = worldFactory(), renderer = rendererFactory(ui.canvas, { world });
  const enemies = new CityZombies(world);
  let savedCareer = null, saveWarningShown = false;
  try { const saved = win.localStorage?.getItem(CAREER_SAVE_KEY); if (saved) savedCareer = JSON.parse(saved); }
  catch (error) { console.warn('[rain-arena:city] Career save could not be read; starting empty-handed.', error); }
  const career = new CityCareer(savedCareer);
  const firstOwnedTool = () => TOOLS.find(tool => career.has(tool)) || 'none';
  const miningActive = () => career.active?.jobId === 'mining';
  const demolitionWork = () => career.active?.jobId === 'demolition' && career.active.step === 0;
  const canUseTool = tool => (tool === 'pickaxe' && miningActive()) || (tool === 'charge' && demolitionWork()) || career.has(tool);
  const initialTool = () => miningActive() ? 'pickaxe' : demolitionWork() ? 'charge' : firstOwnedTool();
  let previousMiningTool = firstOwnedTool();
  let demolitionRemoved = 0, demolitionRevision = -1;
  const state = { world, player: freshPlayer(world, initialTool()), career, jobTarget: career.target, rockets: [], charges: [], time: 0, mode: 'ready',
    vehicles: createCityVehicles(world), personalVehicle: null, driving: null, health: 100,
    rules: new URLSearchParams(win.location?.search || '').get('mode') === 'zombies' ? 'zombies' : 'sandbox', zombies: enemies.zombies };
  const residents = new CityResidents(world); residents.reset(state.vehicles); state.residents = residents.residents;
  const canEnterVehicle = car => car === state.personalVehicle ? career.has('car') : career.has('driving');
  const nearbyVehicle = () => nearestCityVehicle(state.vehicles, state.player, canEnterVehicle);
  const earthworms = new CityEarthworms(world); state.worms = earthworms.worms;
  const keys = new Set(), listeners = [], held = { use: new Set(), jump: new Set(), sprint: new Set() };
  const stick = { x: 0, z: 0, id: null };
  let frameId, previous = null, disposed = false, cooldown = 0, feedback = '', feedbackLife = 0, drag = null, nextId = 1, wasLocked = false, survivalStarted = false;
  function listen(target, type, callback, options) { target.addEventListener(type, callback, options); listeners.push(() => target.removeEventListener(type, callback, options)); }
  function syncHeldButtons() {
    ui.use.setAttribute('aria-pressed', String(held.use.size > 0));
    ui.sprint.setAttribute('aria-pressed', String(held.sprint.size > 0));
  }
  function clearInput() { keys.clear(); for (const pointers of Object.values(held)) pointers.clear(); syncHeldButtons(); stick.x = stick.z = 0; stick.id = null; drag = null; ui['joystick-stick'].style.transform = ''; }
  function unlock() { if (doc.pointerLockElement === ui.canvas) doc.exitPointerLock?.(); }
  function capture() {
    try { const result = ui.canvas.requestPointerLock?.(); result?.catch?.(() => {}); }
    catch { /* Drag and arrow-key look remain available when pointer lock is unsupported. */ }
  }
  function say(message) { feedback = message; feedbackLife = 2.4; }
  function saveCareer() {
    try { win.localStorage?.setItem(CAREER_SAVE_KEY, JSON.stringify(career.snapshot())); }
    catch (error) {
      if (!saveWarningShown) console.warn('[rain-arena:city] Career progress could not be saved in this browser.', error);
      saveWarningShown = true;
    }
  }
  function sync() {
    const playing = state.mode === 'playing'; doc.body.dataset.state = state.mode;
    doc.body.dataset.driving = String(Boolean(state.driving));
    ui.overlay.hidden = playing; ui.ready.hidden = state.mode !== 'ready'; ui.paused.hidden = state.mode !== 'paused';
    ui['reset-dialog'].hidden = state.mode !== 'reset'; ui.error.hidden = state.mode !== 'error';
    ui.overrun.hidden = state.mode !== 'overrun';
    const careerTitle = CAREER_TITLES[state.mode];
    ui.career.hidden = !careerTitle;
    ui['career-jobs'].hidden = state.mode !== 'career';
    ui['career-shop'].hidden = state.mode !== 'shop';
    ui['career-garage'].hidden = state.mode !== 'garage';
    if (careerTitle) {
      text(ui['career-title'], careerTitle);
      ui.career.dataset.view = state.mode;
    }
    for (const rule of ['sandbox', 'zombies']) ui[`mode-${rule}`].setAttribute('aria-pressed', String(state.rules === rule));
    text(ui['mode-description'], state.rules === 'zombies' ? 'Earn money for equipment while surviving. Five zombies arrive at the start; Z adds more.' : 'Start empty-handed. Work city jobs to buy tools, car keys and an earthworm lure.');
    ui['survival-controls'].hidden = state.rules !== 'zombies';
    ui.hud.hidden = ui['header-actions'].hidden = ['ready', 'error'].includes(state.mode);
    ui['play-controls'].hidden = ui['look-hint'].hidden = !playing; ui.reticle.hidden = !playing || Boolean(state.driving);
    ui['tool-pickaxe'].hidden = !miningActive(); doc.body.dataset.mining = String(miningActive());
    for (const tool of TOOL_BUTTONS) {
      ui[`tool-${tool}`].setAttribute('aria-pressed', String(state.player.tool === tool)); ui[`tool-${tool}`].disabled = Boolean(state.driving) || !canUseTool(tool);
      ui[`tool-${tool}`].setAttribute('title', canUseTool(tool) ? `Equip ${tool}` : 'Buy this tool at the Roadside Gear Shop');
    }
    text(ui.use, state.driving ? 'BRAKE' : state.player.tool === 'none' ? 'EMPTY HANDS' : 'USE TOOL'); text(ui.jump, state.driving ? 'BRAKE' : 'JUMP');
    ui.use.disabled = !state.driving && state.player.tool === 'none';
    ui['empty-hands'].hidden = state.player.tool !== 'none' || Boolean(state.driving);
    ui.use.setAttribute('aria-label', state.driving ? 'Hold to brake the car' : 'Hold to use the selected tool');
    ui.jump.setAttribute('aria-label', state.driving ? 'Hold to brake the car' : 'Jump');
    text(ui['movement-hint'], state.driving ? 'W/S ACCELERATE / REVERSE · A/D STEER · SPACE BRAKE · E EXIT'
      : 'WASD MOVE · SPACE JUMP · SHIFT SPRINT · E INTERACT · J JOBS');
    ui['look-hint'].textContent = doc.pointerLockElement === ui.canvas ? 'MOUSE TO LOOK · CLICK TO USE TOOL · ESC PAUSE' : 'DRAG OR ARROW KEYS TO LOOK · CLICK TO USE TOOL';
  }
  function updateHud() {
    const atShop = atCityCounter(state.player, CITY_GEAR_SHOP);
    const atGarage = atCityCounter(state.player, CITY_GARAGE);
    const percent = Math.min(100, world.stats.destroyed / Math.max(1, world.stats.total) * 100);
    text(ui.percent, `${percent.toFixed(1)}%`); if (ui.progress.value !== percent) ui.progress.value = percent;
    text(ui.blocks, `${world.stats.destroyed.toLocaleString()} VOXEL${world.stats.destroyed === 1 ? '' : 'S'} REMOVED`);
    text(ui.time, `${Math.floor(state.time / 60).toString().padStart(2, '0')}:${Math.floor(state.time % 60).toString().padStart(2, '0')}`);
    text(ui.explosions, String(world.stats.explosions).padStart(2, '0'));
    text(ui['charge-count'], String(state.charges.length)); ui.detonate.disabled = state.charges.length === 0 || !canUseTool('charge');
    text(ui.status, feedbackLife > 0 ? feedback : state.driving ? cityVehicleCondition(state.driving).driveable ? 'DRIVING · E TO EXIT · SPACE TO BRAKE' : 'CAR WRECKED · E TO EXIT'
      : career.canInteract(state.player) ? 'PRESS E TO WORK AT THE JOB MARKER.'
      : atShop ? 'PRESS E TO ENTER THE ROADSIDE GEAR SHOP.' : atGarage ? 'PRESS E TO OPEN THE SOUTH PLAZA GARAGE.'
      : state.player.tool === 'none' ? 'EMPTY HANDED · PRESS J TO FIND A JOB.'
      : state.player.y < -.5 ? 'UNDERGROUND CAVES · FOLLOW THE LIT STAIRS BACK TO THE CITY.' : 'PRESS J FOR JOBS. CAVE STAIRS ARE BESIDE THE PARK.');
    text(ui['tool-hint'], state.player.tool === 'pickaxe' ? 'BORROWED PICKAXE · CLICK STONE OR COPPER ORE TO MINE'
      : state.player.tool === 'charge' && demolitionWork() && !career.has('charge') ? 'JOB CHARGES · CLICK THE OLD WORKSHOP · G TO DETONATE'
      : state.player.tool === 'none' ? 'EARN MONEY WITH JOBS AND VISIT THE GEAR SHOP' : state.player.tool === 'sword' ? 'LASER SWORD · GET CLOSE · CLICK TO SLICE' : state.player.tool === 'hammer' ? 'GET CLOSE · CLICK TO SWING' : state.player.tool === 'rocket' ? 'CLICK TO LAUNCH · UNLIMITED ROCKETS' : 'CLICK A SURFACE TO PLACE · G / RIGHT-CLICK TO DETONATE');
    const nearby = state.driving ? null : nearbyVehicle();
    ui.drive.disabled = !state.driving && !nearby;
    text(ui.drive, state.driving ? 'EXIT CAR · E' : 'DRIVE CAR · E');
    text(ui['drive-hint'], state.driving ? cityVehicleCondition(state.driving).driveable ? 'W/S ACCELERATE · A/D STEER · SPACE BRAKE' : 'THIS CAR IS WRECKED. PRESS E TO LEAVE.'
      : nearby ? 'CAR IN REACH. PRESS E TO DRIVE.' : career.has('driving') ? 'WALK NEAR A CAR TO DRIVE IT.'
        : career.has('car') ? 'WALK NEAR YOUR PERSONAL CAR TO DRIVE IT.' : 'CAR KEYS AT THE GEAR SHOP. PERSONAL CAR AT THE GARAGE.');
    ui['shop-open'].disabled = !atShop;
    ui['garage-open'].disabled = !atGarage;
    text(ui['shop-hint'], atShop ? 'E TO SHOP' : locationGuide(CITY_GEAR_SHOP.accessX, 0, CITY_GEAR_SHOP.accessZ));
    text(ui['garage-hint'], atGarage ? 'E TO OPEN' : locationGuide(CITY_GARAGE.accessX, 0, CITY_GARAGE.accessZ));
    ui['spawn-car'].disabled = state.mode !== 'garage' || !career.has('car') || !atGarage;
    ui['car-paint'].hidden = !career.has('car');
    ui['car-color'].disabled = !career.has('car');
    ui['drive-speed'].hidden = !state.driving;
    text(ui['drive-speed'], `${Math.round(Math.abs(state.driving?.speed || 0) * 3.6)} KM/H`);
    text(ui.health, String(Math.ceil(state.health))); text(ui['zombie-count'], String(enemies.alive));
    ui['spawn-zombies'].disabled = state.mode !== 'playing' || enemies.alive >= 40;
    text(ui['worm-count'], String(earthworms.neutralAlive));
    ui['spawn-worm'].disabled = state.mode !== 'playing' || !career.has('worm') || earthworms.neutralAlive >= CITY_EARTHWORM_CONFIG.limit;
    const hunter = earthworms.worms.find(worm => worm.hostile && worm.active && worm.hp > 0);
    ui['worm-warning'].hidden = !miningActive() || state.player.y >= -3 || !hunter;
    text(ui['worm-warning'], hunter?.alertState === 'warning' ? 'THE EARTHWORM SEES YOU. GET BEHIND ROCK NOW!'
      : hunter?.alertState === 'chase' ? 'EARTHWORM CHASING! SPRINT AND HIDE BEFORE IT EATS YOU.'
        : hunter?.alertState === 'search' ? 'THE EARTHWORM IS SEARCHING. STAY OUT OF SIGHT.' : 'HUNGRY EARTHWORM NEARBY. USE ROCK WALLS AS COVER.');
    ui['worm-warning'].dataset.alert = hunter?.alertState || 'patrol';
    text(ui.money, `$${career.money}`); text(ui['career-wallet'], `$${career.money}`);
    const target = career.target; state.jobTarget = target;
    text(ui['job-name'], target?.jobName || 'NO ACTIVE JOB');
    const objective = demolitionWork() ? `${target.label} · ${Math.floor(demolitionRemoved * 100)}% / 80%` : target?.label;
    text(ui['job-objective'], target ? `${target.index + 1}/${target.total} · ${objective}` : 'Press J to choose a paying job.');
    let guidance = '';
    if (target) {
      guidance = career.canInteract(state.player) && !state.driving ? 'E TO WORK' : locationGuide(target.point.x, target.point.y, target.point.z);
    }
    text(ui['job-distance'], guidance);
    ui.interact.disabled = state.mode !== 'playing' || Boolean(state.driving) || !career.canInteract(state.player);
    for (const job of CITY_JOBS) ui[`job-${job.id}`].disabled = Boolean(career.active);
    ui['job-cancel'].disabled = !career.active;
    for (const item of CITY_SHOP_ITEMS) {
      const owned = career.has(item.id);
      ui[`buy-${item.id}`].disabled = owned || career.money < item.price;
      text(ui[`shop-status-${item.id}`], owned ? 'OWNED' : career.money < item.price ? `Need $${item.price - career.money} more` : 'READY TO BUY');
    }
  }
  function locationGuide(x, y, z) {
    const dx = x - state.player.x, dy = y - state.player.y, dz = z - state.player.z;
    const angle = Math.atan2(-dx, -dz) - state.player.yaw;
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    const bearing = Math.abs(turn) < .6 ? 'AHEAD' : Math.abs(turn) > 2.3 ? 'BEHIND' : turn > 0 ? 'LEFT' : 'RIGHT';
    return `${Math.ceil(Math.hypot(dx, dy, dz))} m · ${dy < -3 ? 'BELOW · ' : dy > 3 ? 'ABOVE · ' : ''}${bearing}`;
  }
  function openCareer(view = 'career') {
    if (!['playing', 'paused'].includes(state.mode)) return false;
    const counter = CAREER_LOCATIONS[view];
    if (counter && (state.driving || !atCityCounter(state.player, counter))) return false;
    state.mode = view; clearInput(); unlock(); sync(); updateHud();
    if (view === 'garage') ui['car-color'].value = career.carColor;
    text(ui['career-message'], view === 'garage' ? 'Buy your personal car, choose its paint, and spawn it in the bay.'
      : view === 'shop' ? 'Buy equipment with your job earnings.'
      : career.active ? 'Finish your marked job to collect the pay, or cancel it below.' : 'Choose a job, follow the marker and press E to work.');
    ui['career-close'].focus(); return true;
  }
  function closeCareer() { if (!CAREER_TITLES[state.mode]) return false; start(); return true; }
  function acceptJob(id) {
    if (state.mode !== 'career') return false;
    if (id === 'mining' && world.remainingOre < CITY_MINING_CONTRACT.requiredOre) {
      text(ui['career-message'], 'NOT ENOUGH ORE REMAINS. REBUILD THE CITY WITH R TO RESTORE THE VEINS.'); return false;
    }
    if (id === 'demolition' && world.demolitionRemaining < world.demolitionTotal * .9) {
      text(ui['career-message'], 'THE WORKSHOP IS ALREADY DAMAGED. REBUILD THE CITY WITH R TO TAKE THIS JOB AGAIN.');
      return false;
    }
    const result = career.acceptJob(id); text(ui['career-message'], result.message);
    if (result.ok) {
      if (id === 'mining') { previousMiningTool = state.player.tool; state.player.tool = 'pickaxe'; earthworms.stopMiningHunter(); state.worms = earthworms.worms; }
      if (id === 'demolition') {
        demolitionRemoved = 1 - world.demolitionRemaining / world.demolitionTotal;
        demolitionRevision = world.revision;
        state.player.tool = 'charge';
      }
      saveCareer(); say(result.message); closeCareer();
    }
    updateHud(); return result.ok;
  }
  function buyItem(id) {
    const view = id === 'car' ? 'garage' : 'shop';
    if (state.mode !== view || state.driving || !atCityCounter(state.player, CAREER_LOCATIONS[view])) return false;
    const result = career.buy(id); text(ui['career-message'], result.message);
    if (result.ok) {
      if (TOOLS.includes(id)) state.player.tool = id;
      saveCareer(); sync();
    }
    updateHud(); return result.ok;
  }
  function paintCar() {
    if (state.mode !== 'garage' || !atCityCounter(state.player, CITY_GARAGE) || !career.paintCar(ui['car-color'].value)) return;
    world.repaintPersonalCar(Number.parseInt(career.carColor.slice(1), 16));
    text(ui['career-message'], 'Personal car paint saved.');
    saveCareer();
  }
  function spawnPersonalCar() {
    if (!['playing', 'garage'].includes(state.mode) || state.driving) return false;
    if (!career.has('car') || !atCityCounter(state.player, CITY_GARAGE)) {
      say(career.has('car') ? 'WALK TO THE SOUTH PLAZA GARAGE TO SPAWN YOUR CAR.' : 'BUY A PERSONAL CAR AT THE SOUTH PLAZA GARAGE.');
      return false;
    }
    const section = world.dispatchPersonalCar(CITY_GARAGE, Number.parseInt(career.carColor.slice(1), 16), state.player);
    if (!section) {
      const message = 'THE GARAGE BAY IS BLOCKED. CLEAR THE BAY AND TRY AGAIN.';
      if (state.mode === 'garage') text(ui['career-message'], message);
      else say(message);
      return false;
    }
    state.vehicles = state.vehicles.filter(car => car !== state.personalVehicle);
    state.personalVehicle = createCityVehicle(section.propId, section.cells, section);
    state.vehicles.push(state.personalVehicle);
    say('PERSONAL CAR READY. WALK UP AND PRESS E TO DRIVE.');
    if (state.mode === 'garage') closeCareer();
    updateHud();
    return true;
  }
  function workJob() {
    if (state.mode !== 'playing' || state.driving) return false;
    const wasMining = miningActive();
    const result = career.interact(state.player); say(result.message);
    if (result.ok) { if (wasMining && result.completed) returnPickaxe(); saveCareer(); }
    updateHud(); return result.ok;
  }
  function returnPickaxe() {
    if (state.player.tool === 'pickaxe') state.player.tool = career.has(previousMiningTool) ? previousMiningTool : firstOwnedTool();
    held.use.clear(); syncHeldButtons(); earthworms.stopMiningHunter(); state.worms = earthworms.worms; sync();
  }
  function clearJobCharges() {
    state.charges = state.charges.filter(charge => !charge.borrowed);
    if (state.player.tool === 'charge' && !career.has('charge')) state.player.tool = firstOwnedTool();
    held.use.clear(); syncHeldButtons(); sync();
  }
  function updateDemolitionJob() {
    if (!demolitionWork() || demolitionRevision === world.revision) return;
    demolitionRevision = world.revision;
    demolitionRemoved = 1 - world.demolitionRemaining / world.demolitionTotal;
    if (!career.recordDemolition(demolitionRemoved)) return;
    clearJobCharges();
    saveCareer(); say('WORKSHOP CLEARED. CHECK IN AT THE CONSTRUCTION OFFICE FOR $150.');
  }
  function chooseRules(rule) {
    if (state.mode !== 'ready' || !['sandbox', 'zombies'].includes(rule)) return;
    state.rules = rule; state.player.flying = false; sync(); updateHud();
  }
  function spawnZombies() {
    if (state.mode !== 'playing' || state.rules !== 'zombies') return 0;
    const count = enemies.spawn(state.player); state.zombies = enemies.zombies;
    say(count ? `${count} ZOMBIES SPAWNED. THEY CAN BREAK THROUGH WALLS.` : 'THE HORDE IS FULL OR THERE IS NO CLEAR GROUND.'); updateHud(); return count;
  }
  function spawnEarthworm() {
    if (state.mode !== 'playing') return null;
    if (!career.has('worm')) { say('BUY AN EARTHWORM LURE AT THE ROADSIDE GEAR SHOP.'); updateHud(); return null; }
    const worm = earthworms.spawn(state.player); state.worms = earthworms.worms;
    say(worm ? 'GIANT EARTHWORM SPAWNED. IT EATS BUILDINGS AND GROUND.' : 'TWO EARTHWORMS ARE ALREADY ACTIVE, OR THERE IS NO SAFE SPAWN SPACE.');
    updateHud(); return worm;
  }
  function start() {
    clearInput(); state.mode = 'playing'; previous = null;
    if (state.rules === 'zombies' && !survivalStarted) { survivalStarted = true; spawnZombies(); }
    sync(); updateHud(); ui.canvas.focus(); capture(); return state;
  }
  function pause() { if (state.mode !== 'playing') return; state.mode = 'paused'; clearInput(); unlock(); sync(); ui.resume.focus(); }
  function resume() { if (state.mode !== 'paused') return; start(); }
  function reset() {
    world.reset(); state.player = freshPlayer(world, initialTool()); state.rockets.length = state.charges.length = 0;
    demolitionRemoved = 0; demolitionRevision = -1;
    state.vehicles = createCityVehicles(world); state.personalVehicle = null; state.driving = null; enemies.reset(); state.zombies = enemies.zombies;
    residents.reset(state.vehicles); state.residents = residents.residents;
    earthworms.reset(); state.worms = earthworms.worms;
    state.health = 100; state.deathCause = null; survivalStarted = false;
    state.time = cooldown = 0; nextId = 1; doc.body.dataset.looked = 'false'; say('CITY REBUILT. START AGAIN.'); start();
  }
  function askReset() { if (!['playing', 'paused'].includes(state.mode)) return; state.mode = 'reset'; clearInput(); unlock(); sync(); ui['reset-confirm'].focus(); }
  function setTool(tool) { if (!TOOL_BUTTONS.includes(tool) || state.driving) return; if (!canUseTool(tool)) { say(tool === 'pickaxe' ? 'TAKE THE MINING JOB TO BORROW A PICKAXE · J.' : 'BUY THIS TOOL AT THE ROADSIDE GEAR SHOP.'); updateHud(); return; } state.player.tool = tool; held.use.clear(); syncHeldButtons(); sync(); updateHud(); ui.canvas.focus(); }
  function toggleDriving() {
    if (state.mode !== 'playing') return false;
    if (state.driving) {
      if (!exitCityVehicle(world, state.driving, state.player)) { say('NO SAFE EXIT HERE. MOVE TO AN OPEN SPACE.'); updateHud(); return false; }
      state.driving = null; say('BACK ON FOOT.');
    } else {
      if (!career.has('driving') && !career.has('car')) { say('CAR KEYS AT THE GEAR SHOP. PERSONAL CAR AT THE GARAGE.'); updateHud(); return false; }
      const car = nearbyVehicle();
      if (!car || !enterCityVehicle(world, car, state.player)) { say('GET CLOSE TO AN INTACT CAR.'); updateHud(); return false; }
      state.driving = car; say('W/S ACCELERATE · A/D STEER · SPACE BRAKE · E EXIT');
    }
    clearInput(); sync(); updateHud(); ui.canvas.focus(); return true;
  }
  function useTool() {
    if (state.mode !== 'playing' || state.driving || cooldown > 0) return false;
    if (!TOOL_BUTTONS.includes(state.player.tool) || !canUseTool(state.player.tool)) { say('EMPTY HANDS · DO A JOB AND BUY A TOOL · J.'); updateHud(); return false; }
    const origin = eye(state.player), direction = cityDirection(state.player); state.player.action = 1;
    if (state.player.tool === 'pickaxe') {
      const mined = world.pickaxe(origin, direction); cooldown = .36;
      if (mined.ore > 0) {
        const progress = career.recordMining(mined.ore); if (progress.ok) saveCareer(); say(progress.message);
      } else say(mined.destroyed ? `MINED ${mined.destroyed} STONE BLOCKS.` : mined.hit && ['rock', 'copper-ore'].includes(mined.hit.cell.material)
        ? 'STONE CRACKED. SWING AGAIN.' : 'THE PICKAXE BREAKS STONE AND COPPER ORE. GET CLOSER AND AIM AT THE VEIN.');
    } else if (state.player.tool === 'hammer' || state.player.tool === 'sword') {
      const slicing = state.player.tool === 'sword', reach = slicing ? CITY_LASER_SWORD.reach : CITY_CONFIG.hammerReach;
      const strike = { damage: slicing ? 6 : 3, reach }; cooldown = slicing ? .32 : .28;
      const zombie = state.rules === 'zombies' ? enemies.raycast(origin, direction, reach) : null;
      const resident = residents.raycast(origin, direction, reach);
      const worm = earthworms.raycast(origin, direction, reach);
      if (worm && (!zombie || worm.distance <= zombie.distance) && (!resident || worm.distance <= resident.distance)
        && earthworms.hammer(origin, direction, strike)) { say(slicing ? 'LASER BLADE CUT THE EARTHWORM.' : 'HIT GIANT EARTHWORM.'); updateHud(); return true; }
      if (zombie && (!resident || zombie.distance < resident.distance) && enemies.hammer(origin, direction, strike)) { say(slicing ? 'SLICED ZOMBIE.' : 'HIT ZOMBIE.'); updateHud(); return true; }
      if (residents.hammer(origin, direction, strike)) { say(slicing ? 'LASER BLADE HIT.' : 'THE RESIDENT IS ANGRY.'); updateHud(); return true; }
      const result = slicing ? world.laserSword(origin, direction) : world.hammer(origin, direction);
      if (result.destroyed && result.hit) residents.noticeDamage(result.hit.point, 1.05);
      say(result.hit ? result.destroyed ? `${slicing ? 'SLICED' : 'SMASHED'} ${result.destroyed} BLOCK${result.destroyed === 1 ? '' : 'S'}.` : 'HARD MATERIAL · HIT IT AGAIN.' : 'GET CLOSER OR AIM AT A BLOCK.');
    } else if (state.player.tool === 'rocket') {
      if (state.rockets.length >= 24) return false;
      state.rockets.push({ id: nextId++, ...origin, direction, life: 4, size: .2 }); cooldown = .65; say('ROCKET AWAY.');
    } else {
      const hit = world.raycast(origin, direction, 6);
      if (!hit) { say('GET WITHIN SIX METRES OF A SURFACE.'); cooldown = .2; return false; }
      const borrowed = !career.has('charge');
      if (borrowed && hit.cell.feature !== 'demolition-workshop' && !atCityDemolitionSite(hit.point)) {
        say('JOB CHARGES CAN ONLY BE PLACED ON THE OLD WORKSHOP.'); cooldown = .2; return false;
      }
      if (state.charges.length >= 24) { say('DETONATE YOUR CHARGES BEFORE PLACING MORE.'); return false; }
      state.charges.push({ id: nextId++, x: hit.point.x + hit.normal.x * .15, y: hit.point.y + hit.normal.y * .15, z: hit.point.z + hit.normal.z * .15, size: .28, borrowed });
      cooldown = .3; say('CHARGE PLACED · PRESS G TO DETONATE.');
    }
    updateHud(); return true;
  }
  function detonate() {
    if (state.mode !== 'playing' || state.driving || !canUseTool('charge') || !state.charges.length) return false;
    const charges = state.charges.splice(0); for (const charge of charges) {
      if (charge.borrowed) { world.explode(charge, 5.8, { workshopOnly: true }); continue; }
      const result = world.explode(charge, 5.8); enemies.explode(charge, 5.8); residents.explode(charge, 5.8);
      earthworms.explode(charge, 5.8);
      if (result.destroyed) residents.noticeDamage(charge, 5.8);
    }
    say(`${charges.length} CHARGE${charges.length === 1 ? '' : 'S'} DETONATED.`);
    updateDemolitionJob(); updateHud(); return true;
  }
  function step(delta) {
    const dt = clamp(Number.isFinite(delta) ? delta : 0, 0, .05);
    if (state.mode === 'playing' && dt > 0) {
      state.time += dt; cooldown = Math.max(0, cooldown - dt); feedbackLife = Math.max(0, feedbackLife - dt);
      state.player.action = Math.max(0, state.player.action - dt * 3);
      state.player.yaw += ((keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0)) * dt * 1.5;
      state.player.pitch = clamp(state.player.pitch + ((keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0)) * dt * 1.2, -1.5, 1.5);
      state.player.flying = false;
      const input = { forward: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) - stick.z,
        strafe: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + stick.x,
        sprint: keys.has('ShiftLeft') || keys.has('ShiftRight') || held.sprint.size > 0,
        jump: keys.has('Space') || held.jump.size > 0 };
      if (state.driving) advanceCityVehicle(world, state.driving, { throttle: input.forward, steer: input.strafe,
        brake: input.jump || held.use.size > 0 || held.sprint.size > 0 }, dt);
      else moveCityPlayer(state.player, input, world, dt);
      if (miningActive() && state.player.y < -3) earthworms.ensureMiningHunter(state.player);
      if (held.use.size > 0) useTool();
      state.rockets = state.rockets.filter(rocket => {
        rocket.life -= dt; const distance = 38 * dt;
        const hit = [enemies.raycast(rocket, rocket.direction, distance), residents.raycast(rocket, rocket.direction, distance),
          earthworms.raycast(rocket, rocket.direction, distance), world.raycast(rocket, rocket.direction, distance)].filter(Boolean).sort((a, b) => a.distance - b.distance)[0];
        if (hit) {
          const result = world.explode(hit.point, ROCKET_BLAST_RADIUS, { damage: 5 });
          enemies.explode(hit.point, ROCKET_BLAST_RADIUS, { damage: 3 }); residents.explode(hit.point, ROCKET_BLAST_RADIUS, { damage: 3 });
          earthworms.explode(hit.point, ROCKET_BLAST_RADIUS, { damage: 15 });
          if (result.destroyed) residents.noticeDamage(hit.point, ROCKET_BLAST_RADIUS);
          say('DIRECT HIT.'); return false;
        }
        rocket.x += rocket.direction.x * distance; rocket.y += rocket.direction.y * distance; rocket.z += rocket.direction.z * distance;
        return rocket.life > 0;
      });
      world.update(dt); if (state.driving) syncCityDriver(state.driving, state.player); world.drainEvents();
      const feeding = earthworms.update(dt, state.player); state.worms = earthworms.worms;
      state.health = Math.max(0, state.health - feeding.damage);
      if (feeding.events.some(event => event.type === 'eaten')) state.deathCause = 'earthworm';
      for (const bite of feeding.bites) if (bite.destroyed > 0) residents.noticeDamage(bite.point, bite.radius);
      const reaction = residents.update(dt, { player: state.player, vehicles: state.vehicles, rockets: state.rockets, driving: state.driving });
      state.health = Math.max(0, state.health - reaction.damage);
      for (const event of reaction.events) {
        if (event.type === 'angry') say('YOU BROKE THEIR HOUSE. THE RESIDENT IS ANGRY!');
        else if (event.type === 'throw') say('LOOK OUT! THE RESIDENT THREW A CAR!');
        else if (event.type === 'dance') say('MISSED! THE RESIDENT DODGED YOUR ROCKET AND IS DANCING.');
        else if (event.type === 'car-hit') say('HIT BY A THROWN CAR · 30 DAMAGE');
      }
      if (state.rules === 'zombies') {
        enemies.health = state.health;
        enemies.update(dt, state.player, { driving: state.driving }); state.health = enemies.health;
      }
      updateDemolitionJob();
      if (state.health <= 0) {
        if (miningActive()) { career.cancelJob(); returnPickaxe(); saveCareer(); }
        if (demolitionWork()) { career.cancelJob(); clearJobCharges(); saveCareer(); }
        text(ui['overrun-title'], state.deathCause === 'earthworm' ? 'EATEN BY THE EARTHWORM.' : 'YOU WERE KNOCKED OUT.');
        state.mode = 'overrun'; clearInput(); unlock(); sync(); ui.retry.focus();
      }
    }
    renderer.render(state, dt); updateHud(); return state;
  }
  function fail(error) {
    console.error('[rain-arena:city] City Destruction stopped:', error);
    state.mode = 'error'; clearInput(); unlock(); ui['error-message'].textContent = error.message || 'The city could not continue. Reload to try again.'; sync();
  }
  function frame(now) {
    if (disposed) return;
    try { step(previous === null ? 0 : (now - previous) / 1000); previous = now; frameId = requestFrame(frame); }
    catch (error) { fail(error); }
  }
  function resize() { renderer.resize(Math.max(1, win.innerWidth), Math.max(1, win.innerHeight), Math.min(win.devicePixelRatio || 1, 1.35)); }
  listen(ui.start, 'click', start); listen(ui.pause, 'click', pause); listen(ui.resume, 'click', resume);
  listen(ui.reset, 'click', askReset); listen(ui['reset-confirm'], 'click', reset);
  listen(ui['reset-cancel'], 'click', () => { state.mode = 'paused'; resume(); });
  listen(ui.reload, 'click', () => win.location.reload());
  listen(ui['career-open'], 'click', () => openCareer());
  listen(ui['career-close'], 'click', closeCareer);
  listen(ui['shop-open'], 'click', () => openCareer('shop'));
  listen(ui['garage-open'], 'click', () => openCareer('garage'));
  listen(ui.interact, 'click', () => { workJob(); ui.canvas.focus(); });
  listen(ui['job-cancel'], 'click', () => {
    if (state.mode !== 'career') return;
    const wasMining = miningActive(), wasDemolishing = demolitionWork();
    career.cancelJob();
    if (wasMining) returnPickaxe();
    if (wasDemolishing) clearJobCharges();
    saveCareer(); text(ui['career-message'], 'JOB CANCELLED. CHOOSE ANOTHER JOB.'); updateHud();
  });
  for (const job of CITY_JOBS) listen(ui[`job-${job.id}`], 'click', () => acceptJob(job.id));
  for (const item of CITY_SHOP_ITEMS) listen(ui[`buy-${item.id}`], 'click', () => buyItem(item.id));
  listen(ui['car-color'], 'change', paintCar);
  listen(ui['spawn-car'], 'click', spawnPersonalCar);
  for (const rule of ['sandbox', 'zombies']) listen(ui[`mode-${rule}`], 'click', () => chooseRules(rule));
  listen(ui['spawn-zombies'], 'click', () => { spawnZombies(); ui.canvas.focus(); }); listen(ui.retry, 'click', reset);
  listen(ui['spawn-worm'], 'click', () => { spawnEarthworm(); ui.canvas.focus(); });
  listen(ui.drive, 'click', toggleDriving);
  listen(ui.detonate, 'click', () => { detonate(); ui.canvas.focus(); });
  for (const tool of TOOL_BUTTONS) listen(ui[`tool-${tool}`], 'click', () => setTool(tool));
  listen(win, 'keydown', event => {
    if (event.metaKey || event.altKey || event.ctrlKey && !['ControlLeft', 'ControlRight'].includes(event.code) || event.target?.closest?.('input,select,textarea')) return;
    if (event.code === 'Escape' || event.code === 'KeyP') {
      event.preventDefault(); if (!event.repeat) { if (CAREER_TITLES[state.mode]) closeCareer(); else if (state.mode === 'playing') pause(); else if (state.mode === 'paused') resume(); else if (state.mode === 'reset') { state.mode = 'paused'; sync(); } } return;
    }
    if (!event.repeat && event.code === 'KeyJ') { event.preventDefault(); if (state.mode === 'career') closeCareer(); else openCareer(); return; }
    if (state.mode !== 'playing') return;
    if (!event.repeat && event.code === 'KeyE') {
      event.preventDefault();
      if (state.driving) toggleDriving();
      else if (career.canInteract(state.player)) workJob();
      else if (atCityCounter(state.player, CITY_GEAR_SHOP)) openCareer('shop');
      else if (atCityCounter(state.player, CITY_GARAGE)) openCareer('garage');
      else toggleDriving();
      return;
    }
    if (MOVE_KEYS.has(event.code)) { event.preventDefault(); keys.add(event.code); if (event.code.startsWith('Arrow')) doc.body.dataset.looked = 'true'; }
    else if (!event.repeat && ['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(event.code)) { event.preventDefault(); setTool(TOOLS[Number(event.code.at(-1)) - 1]); }
    else if (!event.repeat && event.code === 'Digit5') { event.preventDefault(); setTool('pickaxe'); }
    else if (!event.repeat && event.code === 'KeyG') { event.preventDefault(); detonate(); }
    else if (!event.repeat && event.code === 'KeyR') { event.preventDefault(); askReset(); }
    else if (!event.repeat && event.code === 'KeyZ') { event.preventDefault(); spawnZombies(); }
    else if (!event.repeat && event.code === 'KeyB') { event.preventDefault(); spawnEarthworm(); }
    else if (!event.repeat && event.code === 'KeyH') { event.preventDefault(); spawnPersonalCar(); }
  });
  listen(win, 'keyup', event => keys.delete(event.code));
  listen(ui.canvas, 'contextmenu', event => { event.preventDefault(); detonate(); });
  listen(ui.canvas, 'pointerdown', event => {
    if (state.mode !== 'playing' || event.button !== 0) return;
    ui.canvas.focus();
    // Pointer lock already routes mouse input here; Chrome rejects pointer capture while locked.
    if (doc.pointerLockElement === ui.canvas) { held.use.add(event.pointerId); useTool(); return; }
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
    try { ui.canvas.setPointerCapture?.(event.pointerId); }
    catch { /* Window listeners still support clicking and dragging if capture is rejected. */ }
  });
  listen(win, 'pointermove', event => {
    if (state.mode !== 'playing') return;
    if (stick.id === event.pointerId) { updateStick(event); return; }
    const locked = doc.pointerLockElement === ui.canvas;
    if (!locked && (!drag || drag.id !== event.pointerId)) return;
    const dx = locked ? event.movementX || 0 : event.clientX - drag.x, dy = locked ? event.movementY || 0 : event.clientY - drag.y;
    state.player.yaw -= dx * .003; state.player.pitch = clamp(state.player.pitch - dy * .003, -1.5, 1.5);
    if (dx || dy) doc.body.dataset.looked = 'true';
    if (drag) { drag.distance += Math.hypot(dx, dy); drag.x = event.clientX; drag.y = event.clientY; }
  });
  function releasePointer(event, cancelled = false) {
    if (!cancelled && drag?.id === event.pointerId && drag.distance < 6 && doc.pointerLockElement !== ui.canvas) useTool();
    if (drag?.id === event.pointerId) drag = null;
    if (stick.id === event.pointerId) { stick.id = null; stick.x = stick.z = 0; ui['joystick-stick'].style.transform = ''; }
    for (const pointers of Object.values(held)) pointers.delete(event.pointerId);
    syncHeldButtons();
  }
  listen(win, 'pointerup', event => releasePointer(event));
  listen(win, 'pointercancel', event => releasePointer(event, true));
  function updateStick(event) {
    const rect = ui.joystick.getBoundingClientRect(), radius = Math.max(1, rect.width * .35);
    let x = (event.clientX - rect.left - rect.width / 2) / radius, z = (event.clientY - rect.top - rect.height / 2) / radius;
    const length = Math.max(1, Math.hypot(x, z)); x /= length; z /= length; stick.x = x; stick.z = z;
    ui['joystick-stick'].style.transform = `translate(${x * radius}px, ${z * radius}px)`;
  }
  listen(ui.joystick, 'pointerdown', event => { if (state.mode !== 'playing') return; event.preventDefault(); stick.id = event.pointerId; ui.joystick.setPointerCapture?.(event.pointerId); updateStick(event); });
  for (const [name, field] of [['use', 'use'], ['jump', 'jump'], ['sprint', 'sprint']]) listen(ui[name], 'pointerdown', event => {
    if (state.mode !== 'playing') return; event.preventDefault(); held[field].add(event.pointerId); syncHeldButtons(); ui[name].setPointerCapture?.(event.pointerId); if (field === 'use') useTool();
  });
  for (const name of ['canvas', 'use', 'jump', 'sprint', 'joystick']) listen(ui[name], 'lostpointercapture', event => releasePointer(event, true));
  listen(doc, 'pointerlockchange', () => { const locked = doc.pointerLockElement === ui.canvas; if (wasLocked && !locked) pause(); wasLocked = locked; sync(); });
  listen(win, 'blur', pause); listen(doc, 'visibilitychange', () => { if (doc.hidden) pause(); });
  listen(win, 'resize', resize);
  function destroy() { if (disposed) return; disposed = true; cancelFrame(frameId); clearInput(); unlock(); for (const remove of listeners) remove(); renderer.dispose(); }
  listen(win, 'pagehide', destroy);
  resize(); sync(); updateHud(); renderer.render(state, 0); frameId = requestFrame(frame);
  return { world, renderer, state, enemies, residents, earthworms, career, start, pause, resume, reset, step, useTool, detonate, toggleDriving, spawnZombies, spawnEarthworm, openCareer, closeCareer, acceptJob, buyItem, workJob, destroy };
}

function autoBoot() {
  try { bootCityMode(); }
  catch (error) {
    console.error('[rain-arena:city] Could not load City Destruction:', error);
    const ready = document.getElementById('city-ready'), panel = document.getElementById('city-error'), message = document.getElementById('city-error-message');
    if (ready) ready.hidden = true; if (panel) panel.hidden = false;
    if (message) message.textContent = error.message;
    document.getElementById('city-reload')?.addEventListener('click', () => location.reload());
  }
}
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoBoot, { once: true });
  else autoBoot();
}
