import * as THREE from './assets/three.module.js';
import { createPlayer, createCreature, animateModel } from './models.js';
import { mergeStaticMeshes } from './static-batches.js';

const DURATIONS = Object.freeze({ capture: 16, escape: 28, ending: 8 });
const ORIGINS = Object.freeze({ capture: 1600, escape: 3200, ending: 4800 });
const MINE = Object.freeze({ x: 440, z: 80, floor: -120, halfWidth: 13, halfDepth: 14 });
const clamp = value => Math.max(0, Math.min(1, value));
const progress = (time, start, end) => clamp((time - start) / (end - start));
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
const lerp = (a, b, amount) => a + (b - a) * amount;

/** Own only the stage assets; player/robot/drone factories keep their shared assets. */
function createStage(kind) {
  const group = new THREE.Group(); group.name = `story-${kind}-stage`;
  group.position.x = ORIGINS[kind];
  const scenery = new THREE.Group(); scenery.name = 'story-static-scenery'; group.add(scenery);
  // The template cube also serves moving bars/props, so batching must not retire it.
  const geometry = new THREE.BoxGeometry(1, 1, 1), geometries = new Set();
  const materials = new Map(), actors = [];
  const palette = { copper: 0xb96e43, edge: 0xe6a46b, darkCopper: 0x72432e, patina: 0x397b74,
    rock: 0x667882, darkRock: 0x344754, earth: 0x748774, dark: 0x13212a, timber: 0x614634,
    cloud: 0xddeaf0, cyan: 0x7ddaff, amber: 0xffc56a, red: 0xff463e, dust: 0xb7a28a };
  function material(name) {
    if (!materials.has(name)) {
      const glow = ['cyan', 'amber', 'red'].includes(name);
      materials.set(name, new THREE.MeshStandardMaterial({ color: palette[name], flatShading: true,
        roughness: .77, metalness: ['copper', 'edge', 'darkCopper', 'patina'].includes(name) ? .65 : .05,
        emissive: glow ? palette[name] : 0, emissiveIntensity: glow ? .8 : 0 }));
    }
    return materials.get(name);
  }
  function box(parent, name, color, position, size) {
    const mesh = new THREE.Mesh(geometry, material(color)); mesh.name = name;
    mesh.position.set(...position); mesh.scale.set(...size); parent.add(mesh);
    return mesh;
  }
  function actor(type, name) {
    const model = type === 'player' ? createPlayer() : createCreature(type);
    model.name = name; actors.push(model); group.add(model);
    model.traverse(part => { if (part.isMesh) { part.castShadow = false; part.receiveShadow = false; } });
    return model;
  }
  const sky = new THREE.HemisphereLight(0xe8f7ff, 0x4c3532, 2.8); sky.name = 'story-sky';
  const sun = new THREE.DirectionalLight(0xffdab4, 3); sun.name = 'story-sun'; sun.position.set(-30, 70, 35);
  const mineLight = new THREE.PointLight(0xffc58a, 50, 32, 2); mineLight.name = 'story-mine-lamp-fill';
  mineLight.position.set(MINE.x - 3, MINE.floor + 9, MINE.z + 4);
  group.add(sky, sun, sun.target, mineLight); sun.target.position.set(100, 0, 0);
  let disposed = false;
  return { group, scenery, actors, actor, box, material,
    setDaylight(amount) {
      sky.intensity = lerp(.72, 2.8, amount);
      sun.intensity = lerp(.14, 3, amount);
    },
    batch() {
      group.updateMatrixWorld(true);
      return mergeStaticMeshes(scenery, { ownedGeometries: geometries });
    },
    dispose() {
      if (disposed) return;
      disposed = true; group.removeFromParent();
      for (const actor of actors) {
        actor.userData.disposeVisuals?.();
        actor.traverse(part => { if (part.isInstancedMesh) part.dispose(); });
      }
      geometry.dispose();
      for (const owned of geometries) owned.dispose();
      for (const owned of materials.values()) owned.dispose();
      group.clear();
    },
    get disposed() { return disposed; },
  };
}

/** An empty copper amphitheatre, recognizable both at its gate and from the air. */
function buildColosseum(stage, centerZ = 0) {
  const { box, scenery } = stage;
  box(scenery, 'story-copper-arena-floor', 'copper', [0, -.35, centerZ], [66, .6, 58]);
  for (let index = 0; index < 40; index++) {
    const angle = index / 40 * Math.PI * 2, x = Math.cos(angle) * 29, z = centerZ + Math.sin(angle) * 25;
    // Leave a real south gate instead of placing the player through a solid wall.
    if (Math.sin(angle) < -.96) continue;
    const pier = box(scenery, 'story-colosseum-copper-pier', 'copper', [x, 4.4, z], [1.4, 8.8, 2]);
    pier.rotation.y = -angle;
    const lintel = box(scenery, 'story-colosseum-copper-arch', 'edge', [x, 8.8, z], [1.6, .9, 5.1]);
    lintel.rotation.y = -angle;
    for (let tier = 0; tier < 3; tier++) {
      const seat = box(scenery, 'story-colosseum-seating', tier % 2 ? 'darkCopper' : 'copper',
        [Math.cos(angle) * (31 + tier * 1.8), 1.4 + tier * 1.25, centerZ + Math.sin(angle) * (27 + tier * 1.8)], [2.1, 1, 5.8]);
      seat.rotation.y = -angle;
    }
  }
  for (const side of [-1, 1]) {
    box(scenery, 'story-gate-copper-pillar', 'darkCopper', [side * 3.6, 4.5, centerZ - 25], [1.5, 9, 3]);
    box(scenery, 'story-gate-glowing-lamp', 'amber', [side * 3.6, 5.6, centerZ - 26.7], [.55, .8, .25]);
  }
  box(scenery, 'story-gate-copper-lintel', 'edge', [0, 8.7, centerZ - 25], [8.5, 1, 3]);
}

function buildMine(stage, mine = MINE) {
  const { box, scenery } = stage, { x, z, floor, halfWidth: w, halfDepth: d } = mine;
  box(scenery, 'story-mine-landing-floor', 'rock', [x, floor - .5, z], [w * 2 + 4, 1, d * 2 + 4]);
  for (const side of [-1, 1]) {
    box(scenery, 'story-mine-deep-shaft-wall', 'darkRock', [x + side * (w + 1), floor / 2, z], [2, -floor, d * 2 + 4]);
    box(scenery, 'story-mine-deep-shaft-wall', 'rock', [x, floor / 2, z + side * (d + 1)], [w * 2, -floor, 2]);
  }
  for (let level = 0; level < 12; level++) {
    const y = -3 - level * 10;
    for (const side of [-1, 1]) {
      box(scenery, 'story-mine-copper-strata', level % 2 ? 'copper' : 'patina', [x + side * (w - .1), y, z], [.25, 1.5, d * 2]);
      box(scenery, 'story-mine-depth-brace', 'timber', [x + side * (w - .5), y, z], [.8, .9, d * 2]);
      box(scenery, 'story-mine-depth-lamp', 'amber', [x + side * (w - 1), y + 1, z - 5], [.25, .7, .35]);
    }
  }
  // A working tunnel mouth and mine rails are visible when the player lands.
  box(scenery, 'story-mine-tunnel-darkness', 'dark', [x, floor + 4, z - d + .15], [8, 8, .3]);
  for (const side of [-1, 1]) {
    box(scenery, 'story-mine-tunnel-post', 'timber', [x + side * 4.3, floor + 4, z - d + .6], [.7, 8, .8]);
    box(scenery, 'story-mine-rail', 'edge', [x + side * .65, floor + .13, z - 5], [.13, .17, 16]);
  }
  box(scenery, 'story-mine-tunnel-crossbeam', 'timber', [x, floor + 8.2, z - d + .6], [9.3, .8, .8]);
  for (let index = 0; index < 10; index++) box(scenery, 'story-mine-rail-sleeper', 'timber',
    [x, floor + .03, z - 12 + index * 1.6], [2.1, .15, .28]);
}

function resetHero(hero, time, speed = 0, distance = time * speed) {
  const d = hero.userData;
  hero.rotation.set(0, 0, 0); d.body.rotation.set(0, 0, 0); d.head.rotation.set(0, 0, 0);
  d.sword.rotation.set(0, 0, 0);
  for (const limb of d.limbs) limb.rotation.set(0, 0, 0);
  animateModel(hero, time, speed, 'chase', { distance });
  d.rightArm.rotation.x = -.55;
}

function walkRobot(robot, time, speed, distance) {
  const d = robot.userData;
  // Combat easing is history-dependent; a cinematic may seek directly to any beat.
  d.swordPose.lastClock = null; d.swordPose.phase = 'chase'; d.swordPose.started = 0; d.swordPose.recoil = 0;
  for (const leg of d.legs) Object.assign(leg.userData.gait, { walking: false, forward: 0, stoppedAt: 0, stoppedLift: 0, stoppedRoll: 0 });
  d.leftArm.rotation.set(0, 0, 0); d.rightArm.rotation.set(0, 0, 0);
  animateModel(robot, time, speed, 'chase', { distance });
}

function captureStage(stage) {
  const { box, scenery, group } = stage;
  buildColosseum(stage, 38);
  box(scenery, 'story-capture-road', 'darkRock', [0, -.45, -3], [13, .6, 33]);
  for (const side of [-1, 1]) {
    box(scenery, 'story-capture-corridor-wall', 'darkCopper', [side * 6.2, 2.2, -2], [1, 4.4, 31]);
    for (let index = 0; index < 6; index++) box(scenery, 'story-capture-road-stone', 'rock', [side * 4.5, .1, -14 + index * 4.5], [1.5, .3, 2]);
  }
  const gate = new THREE.Group(); gate.name = 'story-capture-closing-copper-bars'; gate.position.z = 13; group.add(gate);
  for (let index = 0; index < 11; index++) box(gate, 'story-capture-copper-prison-bar', 'edge', [-2.8 + index * .56, 3.8, 0], [.17, 7.6, .22]);
  for (const y of [1.7, 5.8]) box(gate, 'story-capture-copper-prison-crossbar', 'copper', [0, y, 0], [6.3, .25, .3]);
  const hero = stage.actor('player', 'story-captured-human'); hero.scale.setScalar(1.12); hero.userData.sword.visible = false;
  const guards = [-1, 1].map(side => ({ side, model: stage.actor('copper-robot', `story-captor-${side < 0 ? 'left' : 'right'}`) }));
  const restraints = new THREE.Group(); restraints.name = 'story-human-copper-restraints'; hero.add(restraints);
  for (const side of [-1, 1]) box(restraints, 'story-copper-wrist-cuff', 'edge', [side * .67, 1.05, -.4], [.28, .2, .3]);
  box(restraints, 'story-copper-restraint-chain', 'darkCopper', [0, 1.06, -.4], [1.34, .08, .08]);
  stage.batch();
  return time => {
    const escorted = smooth(progress(time, 4, 12)), z = lerp(-8, 22, escorted);
    const restrained = time >= 3.2, walking = time >= 4 && time < 12;
    resetHero(hero, time, walking ? 3.8 : 0, escorted * 30);
    hero.position.set(0, 0, z); restraints.visible = restrained;
    hero.userData.head.rotation.y = restrained ? Math.sin(time * 1.2) * .2 : Math.sin(time * 2) * .45;
    if (restrained) {
      hero.userData.leftArm.rotation.set(.6, 0, -.22);
      hero.userData.rightArm.rotation.set(.6, 0, .22);
      hero.userData.body.rotation.x = .13;
    }
    for (const { side, model } of guards) {
      const approach = smooth(progress(time, .5, 3.6));
      model.position.set(side * lerp(4.3, 1.08, approach), 0, z + lerp(-4.5, -.2, approach));
      model.rotation.y = lerp(-side * .55, 0, approach);
      walkRobot(model, time, time < 3.6 ? 2.4 : walking ? 3.8 : 0, time < 3.6 ? time * 2.4 : escorted * 30);
      if (restrained) {
        const arm = side < 0 ? model.userData.rightArm : model.userData.leftArm;
        arm.rotation.z = side < 0 ? .65 : -.65;
      }
    }
    gate.position.y = lerp(8.1, 0, smooth(progress(time, 11.6, 13.5)));
    if (time < 4) return { position: { x: 5.7, y: 3.3, z: z + 7.5 }, target: { x: 0, y: 1.4, z }, shotId: 'robots-capture' };
    if (time < 12) return { position: { x: 2.4, y: 3.4, z: z - 6.8 }, target: { x: 0, y: 2.4, z: z + 5 }, shotId: 'forced-through-gate' };
    const reveal = smooth(progress(time, 12, 16));
    return { position: { x: lerp(6, 13, reveal), y: lerp(4, 12, reveal), z: lerp(29, 41, reveal) },
      target: { x: 0, y: 2.2, z: lerp(19, 24, reveal) }, fov: 56, shotId: 'colosseum-prison' };
  };
}

function escapeStage(stage) {
  const { box, scenery, group } = stage;
  buildColosseum(stage);
  // Travel is spatial: the arena recedes, distinct ridges pass below, then an open shaft appears.
  box(scenery, 'story-far-country', 'earth', [175, -2.2, 35], [420, 3, 190]);
  box(scenery, 'story-mine-surface-west', 'rock', [401, -.6, MINE.z], [52, 1, 100]);
  box(scenery, 'story-mine-surface-east', 'rock', [483, -.6, MINE.z], [60, 1, 100]);
  for (const side of [-1, 1]) box(scenery, 'story-mine-surface-open-rim', 'rock', [MINE.x, -.6, MINE.z + side * 33], [26, 1, 38]);
  for (let index = 0; index < 22; index++) {
    const x = 52 + index * 15, z = (index % 2 ? -1 : 1) * (30 + index % 4 * 8) + 35;
    const hill = box(scenery, 'story-distant-ridge', index % 3 ? 'earth' : 'rock', [x, 3 + index % 4, z], [15 + index % 5 * 2, 8 + index % 4 * 3, 20]);
    hill.rotation.z = (index % 3 - 1) * .12;
  }
  for (let index = 0; index < 9; index++) {
    const cloud = box(scenery, 'story-flight-cloud', 'cloud', [85 + index * 38, 45 + index % 3 * 12, 15 + index % 2 * 100], [27, 3 + index % 2 * 2, 13]);
    cloud.rotation.y = index * .7;
  }
  buildMine(stage);
  const hero = stage.actor('player', 'story-escaping-human'); hero.scale.setScalar(1.12); hero.userData.sword.visible = false;
  const drone = stage.actor('copper-repair-drone', 'story-escape-drone'); drone.scale.setScalar(2.2);
  box(drone, 'story-drone-grab-handle', 'edge', [0, -.28, 0], [.65, .09, .13]);
  for (const side of [-1, 1]) box(drone, 'story-drone-handle-strut', 'darkCopper', [side * .3, -.1, 0], [.09, .3, .12]);
  const panicLamp = box(drone.userData.body, 'story-drone-red-panic-eye', 'red', [0, .3, .41], [.26, .2, .08]);
  const sparks = Array.from({ length: 8 }, (_, index) => box(drone, `story-drone-panic-spark-${index}`, 'amber', [0, 0, 0], [.045, .045, .12]));
  const dust = Array.from({ length: 12 }, (_, index) => box(group, `story-mine-landing-debris-${index}`, 'dust', [0, 0, 0], [.15, .15, .15]));
  stage.batch();
  return time => {
    resetHero(hero, time, time < 2.2 ? 4 : 0, Math.min(time, 2.2) * 4);
    animateModel(drone, time, 0);
    hero.rotation.set(0, 0, 0); drone.rotation.set(0, 0, 0);
    const lift = smooth(progress(time, 4, 8)), travel = smooth(progress(time, 8, 15)), panic = progress(time, 15, 18);
    let x = lerp(0, 15, lift) + lerp(0, MINE.x - 15, travel), z = lerp(-8, MINE.z, travel);
    let y = lerp(.8, 34, lift) + 31 * travel;
    if (time < 4) {
      const grab = progress(time, 2.2, 4);
      hero.position.set(0, .8 * smooth(grab) + Math.sin(grab * Math.PI) * .7, lerp(-16.8, -8, smooth(progress(time, 0, 2.2))));
      drone.position.set(0, 4.17 + Math.sin(time * 2) * .08 * (1 - grab), -8);
      if (time >= 2.2) {
        hero.userData.leftArm.rotation.x = -Math.PI * smooth(grab);
        hero.userData.rightArm.rotation.x = -Math.PI * smooth(grab);
      }
    } else {
      if (time >= 15 && time < 18) { x += Math.sin(time * 17) * panic * .7; z += Math.cos(time * 13) * panic * .6; }
      hero.position.set(x, y, z); drone.position.set(x, y + 3.37, z);
      hero.rotation.y = time < 8 ? 0 : Math.PI / 2;
      hero.userData.leftArm.rotation.x = -Math.PI; hero.userData.rightArm.rotation.x = -Math.PI;
      hero.userData.leftLeg.rotation.x = Math.sin(time * 3) * .2;
      hero.userData.rightLeg.rotation.x = -Math.sin(time * 3) * .2;
      drone.rotation.set(-.08, hero.rotation.y, time < 15 ? -.12 * Math.sin(travel * Math.PI) : Math.sin(time * 22) * .38 * panic);
      if (time >= 15) {
        drone.rotation.x = Math.sin(time * 19) * .3 * panic;
        hero.rotation.z = Math.sin(time * 17) * .2 * panic;
        hero.userData.leftLeg.rotation.x = Math.sin(time * 14) * .5;
        hero.userData.rightLeg.rotation.x = -Math.sin(time * 14) * .5;
      }
    }
    const falling = time >= 18 && time < 25, fall = progress(time, 18, 25), landing = smooth(progress(time, 25, 27.2));
    if (time >= 18) {
      x = MINE.x; z = MINE.z; y = lerp(65, MINE.floor, fall * fall);
      hero.position.set(x, y, z);
      const settle = 1 - smooth(progress(time, 24.3, 25));
      hero.rotation.set(Math.sin(fall * 9) * .8 * settle, Math.PI / 2 + fall * 7 * settle, fall * 8 * settle);
      hero.userData.leftArm.rotation.set(-1.7, 0, -.8 * settle);
      hero.userData.rightArm.rotation.set(-1.1, 0, .9 * settle);
      hero.userData.leftLeg.rotation.x = Math.sin(time * 9) * .7 * settle;
      hero.userData.rightLeg.rotation.x = -Math.sin(time * 9) * .7 * settle;
      if (!falling) {
        hero.rotation.set(0, Math.PI, 0); hero.userData.body.position.y = -.6 * (1 - landing);
        hero.userData.body.rotation.x = .8 * (1 - landing); hero.userData.leftArm.rotation.x = -.3;
        hero.userData.rightArm.rotation.x = lerp(-1.2, -.55, landing); hero.userData.sword.visible = true;
      } else hero.userData.sword.visible = false;
      drone.position.set(MINE.x + (time - 18) * 13, 68 + (time - 18) * 5, MINE.z + (time - 18) * 8);
      drone.rotation.set(.2, Math.PI / 2, Math.sin(time * 22) * .4);
    } else hero.userData.sword.visible = false;
    panicLamp.visible = time >= 15 && Math.sin(time * 28) > -.25;
    drone.userData.eye.visible = time < 15;
    for (let index = 0; index < sparks.length; index++) {
      const spark = sparks[index], age = ((time * 3 + index / 8) % 1 + 1) % 1, angle = index * 2.399;
      spark.visible = time >= 15 && time < 19;
      spark.position.set(Math.cos(angle) * age * 1.7, .1 - age * 1.2, Math.sin(angle) * age * 1.7);
      spark.rotation.set(angle, time * 5, angle); spark.scale.setScalar(.07 * (1 - age) + .01);
    }
    for (let index = 0; index < dust.length; index++) {
      const part = dust[index], age = time - 25, angle = index * 2.399, speed = 1 + index % 3 * .6;
      part.visible = age >= 0 && age < 1.8;
      part.position.set(MINE.x + Math.cos(angle) * age * speed, MINE.floor + .2 + Math.max(0, age * 2.1 - age * age * 1.8), MINE.z + Math.sin(angle) * age * speed);
      part.rotation.set(age * 4, angle, age * 3);
      part.scale.setScalar(Math.max(.02, .22 * (1 - age / 1.8)));
    }
    // Daylight fades with physical depth; seeking back out restores it exactly.
    stage.setDaylight(time < 18 ? 1 : 1 - smooth(progress(-y, -10, 28)));
    if (time < 4) return { position: { x: 7.8, y: 4.8, z: .5 },
      target: { x: 0, y: 3.2, z: (hero.position.z + drone.position.z) / 2 }, fov: 52, shotId: 'grab-drone' };
    if (time < 8) return { position: { x: x + 10, y: y + 5.5, z: z + 13 }, target: { x, y: y + 2, z }, fov: 55, shotId: 'drone-lift' };
    if (time < 15) return { position: { x: x - 14, y: y + 6, z: z + 17 }, target: { x: x + 5, y: y + 1.6, z }, fov: 57, shotId: 'far-flight' };
    if (time < 18) return { position: { x: x + 7, y: y + 4.5, z: z + 8 }, target: { x, y: y + 2.6, z },
      fov: 52, roll: Math.sin(time * 13) * .025 * panic, shotId: 'drone-panic' };
    if (falling) return { position: { x: x + 7, y: y + 5, z: z + 9 }, target: { x, y: y + .7, z },
      fov: 63, roll: Math.sin(fall * 10) * .055, shotId: 'deep-mine-fall', underground: y < 6 };
    return { position: { x: x + 5.5, y: y + 3.5, z: z + 8 }, target: { x, y: y + 1.3, z: z - 1.5 },
      fov: 52, shotId: 'mine-landing', underground: true };
  };
}

function endingStage(stage) {
  const { box, scenery } = stage;
  box(scenery, 'story-ending-mine-floor', 'rock', [0, -.5, 0], [50, 1, 65]);
  for (const side of [-1, 1]) {
    box(scenery, 'story-ending-mine-wall', 'darkRock', [side * 7, 5, -7], [5, 10, 45]);
    for (let index = 0; index < 5; index++) {
      box(scenery, 'story-ending-tunnel-timber', 'timber', [side * 4.3, 3.5, -23 + index * 8], [.65, 7, .7]);
      box(scenery, 'story-ending-tunnel-lamp', 'amber', [side * 3.9, 4, -23 + index * 8], [.25, .6, .4]);
    }
  }
  for (let index = 0; index < 5; index++) box(scenery, 'story-ending-tunnel-roof-beam', 'timber', [0, 7, -23 + index * 8], [9, .7, .7]);
  box(scenery, 'story-ending-surface-path', 'earth', [0, -.1, 23], [48, .4, 20]);
  const hero = stage.actor('player', 'story-victorious-human'); hero.scale.setScalar(1.12);
  stage.batch();
  return time => {
    const walk = smooth(progress(time, 0, 5.5)), z = lerp(-9, 15, walk);
    resetHero(hero, time, time < 5.5 ? 4 : 0, walk * 24); hero.position.set(0, 0, z);
    const salute = smooth(progress(time, 5.5, 7));
    hero.userData.rightArm.rotation.x = lerp(-.55, -2.65, salute);
    // Counter the shoulder at the wrist so the raised sword points into the sky.
    hero.userData.sword.rotation.x = 2.65 * salute;
    hero.userData.head.rotation.y = .16 * salute;
    return { position: { x: lerp(5, 10, walk), y: lerp(3, 6, walk), z: z + lerp(7, 13, walk) },
      target: { x: 0, y: 1.8, z }, fov: 52, shotId: time < 4 ? 'leave-the-mine' : 'free-at-last' };
  };
}

/**
 * Isolated, seekable story scenes. Elapsed/duration are supplied by simulation;
 * returned camera coordinates already include the remote stage's world offset.
 * @param {'capture'|'escape'|'ending'} kind
 */
export function createStoryCinematic(kind) {
  if (!Object.hasOwn(DURATIONS, kind)) throw new RangeError(`Unknown story cinematic: ${String(kind)}`);
  const stage = createStage(kind);
  const animate = (kind === 'capture' ? captureStage : kind === 'escape' ? escapeStage : endingStage)(stage);
  let lastPose = null;
  return { group: stage.group,
    update(elapsed = 0, duration = DURATIONS[kind]) {
      if (stage.disposed) return lastPose;
      const seconds = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
      const length = Number.isFinite(duration) && duration > 0 ? duration : DURATIONS[kind];
      const time = Math.min(DURATIONS[kind], seconds / length * DURATIONS[kind]);
      const pose = animate(time), underground = pose.underground === true;
      const result = { fov: 49, far: 1000, fogDensity: underground ? .009 : .0014,
        background: underground ? 0x172532 : 0x98bacb, fogColor: underground ? 0x263944 : 0x9ab6c5,
        roll: 0, ...pose };
      result.position.x += ORIGINS[kind]; result.target.x += ORIGINS[kind];
      stage.group.updateMatrixWorld(true); lastPose = result;
      return result;
    },
    dispose: stage.dispose,
  };
}
