import * as THREE from './assets/three.module.js';
import { createColosseumEnemy, animateColosseumEnemy } from './colosseum-enemies.js';
import { registerGroundSupports } from './ground-support.js';

export const COPPER_HILLS_ENEMY_TYPES = Object.freeze(['copper-hill-bot', 'copper-conductor']);
const cube = new THREE.BoxGeometry(1, 1, 1);
const colors = { copper: '#bc7446', edge: '#e6a46b', shadow: '#78462f', patina: '#397b74',
  dark: '#172b2d', steel: '#c8dfdb', blue: '#78d6ff', navy: '#243c4e', coat: '#304c5f',
  cream: '#e6dcc3', leather: '#68442e' };
const materials = Object.fromEntries(Object.entries(colors).map(([name, color]) => [name,
  new THREE.MeshStandardMaterial({ color, flatShading: true,
    metalness: ['navy', 'coat', 'cream', 'leather'].includes(name) ? .02 : .72,
    roughness: ['navy', 'coat', 'cream', 'leather'].includes(name) ? .9 : .43 }),
]));
materials.blue.emissive.set('#218dd0'); materials.blue.emissiveIntensity = .55;

function block(parent, name, color, position, size, anatomy = 'body', weaponId) {
  const mesh = new THREE.Mesh(cube, materials[color]);
  mesh.name = name; mesh.position.set(...position); mesh.scale.set(...size);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData = { severable: true, anatomicalPart: anatomy,
    critical: anatomy === 'eye' || anatomy === 'core', ...(weaponId ? { weaponId } : {}) };
  if (anatomy === 'eye' || anatomy === 'core') Object.assign(mesh.userData, { surfaceDetail: true, detailPriority: 95 });
  parent.add(mesh); return mesh;
}

function reshape(mesh, name, color, position, size) {
  mesh.name = name; mesh.material = materials[color];
  mesh.position.set(...position); mesh.scale.set(...size); return mesh;
}

function group(parent, name) {
  const object = new THREE.Group(); object.name = name; parent.add(object); return object;
}

/** Keep the proven articulated hands, planted feet and physical blue joint anchors. */
function chassis(type) {
  const root = createColosseumEnemy('copper-robot'), data = root.userData;
  root.name = type;
  Object.assign(data, { type, hillsEnemy: true, colosseumEnemy: false,
    displayName: type === 'copper-conductor' ? 'Copper Conductor' : 'Copper Hill Bot' });
  const headShell = data.head.getObjectByName('copper-robot-angular-head');
  // Retain this physical anchor: the neck magic depends on the actual head shell.
  for (const child of [...data.head.children]) if (child !== headShell) child.removeFromParent();
  const tool = data.sword;
  for (const child of [...tool.children]) child.removeFromParent();
  data.headShell = headShell; data.tool = tool;
  return root;
}

function buildFreightBot(root) {
  const d = root.userData, type = d.type, body = d.body;
  reshape(body.getObjectByName('copper-robot-breastplate'), `${type}-riveted-boiler-chassis`, 'copper',
    [0, 1.66, -.02], [1.02, .42, .69]);
  block(body, `${type}-tapered-lower-chassis`, 'copper', [0, 1.28, -.02], [.72, .35, .6]);
  reshape(body.getObjectByName('copper-robot-upper-chest-rim'), `${type}-shoulder-crossbeam`, 'edge',
    [0, 1.81, -.015], [1.12, .15, .73]);
  reshape(body.getObjectByName('copper-robot-core-casing'), `${type}-core-casing`, 'dark',
    [0, 1.5, .35], [.31, .31, .09]);
  reshape(d.core, `${type}-blue-chest-core`, 'blue', [0, 1.5, .41], [.14, .15, .07]);
  reshape(d.headShell, `${type}-low-engine-head`, 'copper', [0, 2.1, -.01], [.66, .43, .58]);
  block(d.head, `${type}-sloped-brow`, 'edge', [0, 2.31, .06], [.78, .12, .61], 'head').rotation.x = -.14;
  block(d.head, `${type}-ocular-housing`, 'dark', [0, 2.13, .3], [.57, .22, .1], 'head');
  d.eye = block(d.head, `${type}-single-blue-eye`, 'blue', [0, 2.15, .37], [.2, .12, .07], 'eye');
  block(d.head, `${type}-heavy-jaw`, 'shadow', [0, 1.94, .2], [.61, .14, .35], 'head');
  for (const side of [-1, 1]) {
    block(body, `${type}-boiler-side-rail`, 'shadow', [side * .45, 1.65, .36], [.14, .41, .1]);
    for (const y of [1.49, 1.65, 1.81]) block(body, `${type}-copper-rivet`, 'edge',
      [side * .45, y, .43], [.095, .095, .055]);
    block(body, `${type}-freight-buffer`, 'patina', [side * .68, 1.79, -.04], [.42, .31, .55], 'arm');
    block(body, `${type}-front-cooling-slat`, 'dark', [side * .22, 1.28, .3], [.085, .25, .06]);
  }
  block(body, `${type}-rear-boiler-tank`, 'shadow', [0, 1.5, -.48], [.67, .64, .32]);
  block(body, `${type}-tank-top`, 'edge', [0, 1.84, -.48], [.68, .1, .34]);
  block(body, `${type}-exhaust-stack`, 'dark', [-.28, 2.02, -.48], [.15, .45, .16]);
  block(body, `${type}-exhaust-cowl`, 'copper', [-.28, 2.27, -.48], [.24, .12, .24]);
  for (const arm of [d.leftArm, d.rightArm]) {
    arm.position.x = arm.userData.side * .68;
    arm.userData.shoulder.scale.set(.43, .3, .49);
  }
  const hammer = d.tool; hammer.name = `${type}-sledgehammer`;
  const grip = block(hammer, `${type}-hammer-grip`, 'leather', [0, 0, 0], [.14, .4, .16], 'arm', 'hammer');
  const shaft = block(hammer, `${type}-hammer-shaft`, 'shadow', [0, .35, 0], [.13, 1.02, .15], 'arm', 'hammer');
  const collar = block(hammer, `${type}-hammer-collar`, 'edge', [0, .76, 0], [.23, .17, .24], 'arm', 'hammer');
  const head = block(hammer, `${type}-hammer-head`, 'copper', [0, .94, 0], [.64, .3, .34], 'arm', 'hammer');
  const faces = [-1, 1].map(side => block(hammer, `${type}-hammer-striking-face`, 'steel',
    [side * .35, .94, 0], [.09, .32, .36], 'arm', 'hammer'));
  hammer.userData = { grip, shaft, collar, head, blade: head, faces };
  d.hammer = hammer; d.weaponId = 'hammer';
}

function buildConductor(root) {
  const d = root.userData, type = d.type, body = d.body;
  reshape(body.getObjectByName('copper-robot-breastplate'), `${type}-uniform-jacket`, 'navy',
    [0, 1.49, 0], [.64, .7, .47]);
  reshape(body.getObjectByName('copper-robot-upper-chest-rim'), `${type}-uniform-shoulders`, 'coat',
    [0, 1.79, .02], [.69, .11, .48]);
  reshape(body.getObjectByName('copper-robot-core-casing'), `${type}-core-casing`, 'edge',
    [-.19, 1.53, .27], [.23, .24, .08]);
  reshape(d.core, `${type}-blue-chest-core`, 'blue', [-.19, 1.53, .33], [.1, .12, .07]);
  reshape(d.headShell, `${type}-copper-face`, 'copper', [0, 2.13, 0], [.49, .46, .45]);
  block(d.head, `${type}-recessed-eye-mask`, 'dark', [0, 2.17, .24], [.41, .18, .07], 'head');
  d.eye = group(d.head, `${type}-eyes`);
  block(d.eye, `${type}-long-blue-eye`, 'blue', [0, 2.18, .29], [.35, .085, .055], 'eye');
  block(d.head, `${type}-copper-nose`, 'edge', [0, 2.07, .27], [.09, .13, .13], 'head');
  block(d.head, `${type}-mouth-grille`, 'dark', [0, 1.99, .24], [.21, .045, .05], 'head');
  const moustache = group(d.head, `${type}-metal-moustache`);
  for (const side of [-1, 1]) {
    block(moustache, `${type}-steel-moustache-wing`, 'steel', [side * .1, 2.005, .35], [.17, .07, .08], 'head');
    block(moustache, `${type}-steel-moustache-curl`, 'steel', [side * .205, 2.025, .35], [.08, .075, .08], 'head');
    block(moustache, `${type}-steel-moustache-tip`, 'steel', [side * .235, 2.075, .35], [.055, .1, .08], 'head');
  }
  d.moustache = moustache;
  const cap = group(d.head, `${type}-peaked-cap`);
  block(cap, `${type}-cap-crown`, 'navy', [0, 2.46, -.015], [.72, .21, .61], 'head');
  block(cap, `${type}-cap-band`, 'dark', [0, 2.34, -.01], [.67, .09, .56], 'head');
  block(cap, `${type}-cap-copper-piping`, 'edge', [0, 2.39, .005], [.73, .045, .62], 'head');
  block(cap, `${type}-cap-peak`, 'navy', [0, 2.31, .27], [.72, .075, .4], 'head');
  block(cap, `${type}-railway-cap-badge`, 'edge', [0, 2.46, .31], [.19, .13, .055], 'head');
  block(cap, `${type}-badge-wing`, 'copper', [0, 2.46, .345], [.33, .055, .035], 'head');
  block(body, `${type}-cream-shirt`, 'cream', [0, 1.65, .255], [.26, .34, .06]);
  block(body, `${type}-dark-tie`, 'shadow', [0, 1.61, .3], [.065, .3, .035]);
  block(body, `${type}-tie-knot`, 'edge', [0, 1.77, .31], [.09, .075, .04]);
  for (const side of [-1, 1]) {
    const lapel = block(body, `${type}-coat-lapel`, 'coat', [side * .16, 1.65, .3], [.13, .37, .08]);
    lapel.rotation.z = side * .25;
    block(body, `${type}-cutaway-coat-tail`, 'navy', [side * .18, 1.02, -.24], [.27, .44, .13]);
    block(body, `${type}-copper-epaulette`, 'edge', [side * .42, 1.81, 0], [.22, .08, .34], 'arm');
    for (const y of [1.22, 1.4]) block(body, `${type}-uniform-button`, 'edge', [side * .12, y, .27], [.055, .055, .045]);
  }
  for (const arm of [d.leftArm, d.rightArm]) {
    arm.position.x = arm.userData.side * .49;
    arm.userData.shoulder.material = materials.navy;
    arm.userData.shoulder.scale.set(.31, .25, .36);
    arm.userData.upper.material = materials.coat;
    arm.userData.forearm.material = materials.navy;
  }
  const watch = block(body, `${type}-pocket-watch`, 'edge', [.23, 1.19, .29], [.17, .2, .08]);
  block(body, `${type}-watch-face`, 'cream', [.23, 1.19, .34], [.11, .13, .035]);
  for (let i = 0; i < 5; i++) block(body, `${type}-watch-chain-link`, 'edge',
    [.09 + i * .04, 1.34 - Math.sin(i / 4 * Math.PI) * .07, .3], [.055, .055, .04]);
  const tickets = group(d.leftArm.userData.wrist, `${type}-ticket-book`);
  tickets.position.y = .06;
  block(tickets, `${type}-ticket-book-cover`, 'leather', [0, -.04, .17], [.33, .4, .09], 'arm');
  block(tickets, `${type}-paper-tickets`, 'cream', [0, -.04, .23], [.28, .34, .045], 'arm');
  for (const y of [-.12, -.03, .06]) block(tickets, `${type}-ticket-print`, 'navy', [0, y, .26], [.2, .025, .02], 'arm');
  const whistle = group(body, `${type}-railway-whistle`);
  block(whistle, `${type}-whistle-lanyard`, 'leather', [.18, 1.8, .32], [.045, .28, .05], 'arm', 'whistle');
  const whistleBody = block(whistle, `${type}-whistle-body`, 'edge', [.18, 1.65, .37], [.13, .16, .14], 'arm', 'whistle');
  block(whistle, `${type}-whistle-mouthpiece`, 'copper', [.18, 1.76, .39], [.085, .11, .1], 'arm', 'whistle');
  const punch = d.tool; punch.name = `${type}-ticket-punch`;
  const grip = block(punch, `${type}-ticket-punch-grip`, 'dark', [0, 0, 0], [.14, .37, .16], 'arm', 'ticket-punch');
  const handle = block(punch, `${type}-ticket-punch-handle`, 'copper', [0, .32, 0], [.15, .6, .18], 'arm', 'ticket-punch');
  const head = block(punch, `${type}-ticket-punch-jaw`, 'edge', [0, .67, .025], [.35, .15, .28], 'arm', 'ticket-punch');
  block(punch, `${type}-ticket-punch-tooth`, 'steel', [.1, .56, .12], [.11, .15, .09], 'arm', 'ticket-punch');
  block(punch, `${type}-ticket-punch-paper`, 'cream', [0, .56, .17], [.32, .055, .26], 'arm', 'ticket-punch');
  punch.userData = { grip, handle, head, blade: head };
  Object.assign(d, { cap, pocketWatch: watch, tickets, whistle, whistleBody, punch, weaponId: 'ticket-punch',
    whistlePose: { lastClock: null, lift: 0 } });
}

/** Two purpose-built Copper Hills silhouettes, sharing only the established joint rig. */
export function createCopperHillsEnemy(type) {
  if (!COPPER_HILLS_ENEMY_TYPES.includes(type)) throw new TypeError(`Unknown Copper Hills enemy: ${String(type)}`);
  const root = chassis(type), data = root.userData;
  if (type === 'copper-hill-bot') buildFreightBot(root); else buildConductor(root);
  root.traverse(part => { part.name = part.name.replaceAll('copper-robot', type); });
  registerGroundSupports(root, data.legs);
  animateCopperHillsEnemy(root, 0);
  return root;
}

/** Missing equipment never powers a swing; animation cannot restore voxel occupancy. */
export function animateCopperHillsEnemy(root, time, speed = 0, phase = 'chase', motion = {}) {
  const d = root.userData;
  const attached = id => !Object.hasOwn(motion.weaponState || {}, id) || motion.weaponState[id].remaining > 0;
  const rally = d.type === 'copper-conductor' && ['whistle-rally', 'whistle-heal'].includes(motion.attackName);
  animateColosseumEnemy(root, time, speed, rally || !attached(d.weaponId) ? 'chase' : phase, motion);
  if (d.whistle) {
    // The railway whistle lifts on its lanyard toward the mouth, away from the punch arm.
    const target = rally && attached('whistle') ? phase === 'windup' ? .18 : phase === 'strike' ? .3 : 0 : 0;
    const state = d.whistlePose, clock = Number.isFinite(time) ? time : 0;
    const dt = state.lastClock === null ? 0 : Math.max(0, clock - state.lastClock);
    state.lift += (target - state.lift) * (1 - Math.exp(-16 * dt));
    if (Math.abs(target - state.lift) < .0001) state.lift = target;
    d.whistle.position.set(-state.lift * .6, state.lift, state.lift * .1);
    state.lastClock = clock;
  }
}
