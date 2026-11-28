import * as THREE from './assets/three.module.js';
import { addGolemJoint, animateGolemMagic } from './golem-magic.js';
import { GROUND_SUPPORT_PROFILES, registerGroundSupports, supportId } from './ground-support.js';
import { GIANT_HOUND_LAYOUT, giantHoundRampPose, giantHoundStrikeAmount } from './giant-hound-layout.js';
import { addHoundSawRing, houndSupportGait } from './hound-saw-rig.js';

export const GIANT_COPPER_HOUND_TYPE = 'giant-copper-hound';
const STRIDE = 3.1, STANCE = .76, PAW_HEIGHT = .18;
const cube = new THREE.BoxGeometry(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
const colors = { copper: 0xbc7446, edge: 0xe6a46b, shadow: 0x78462f, patina: 0x397b74,
  dark: 0x172b2d, steel: 0xb9cdca, blue: 0x147bff, cyan: 0x7ddaff };
const materials = Object.fromEntries(Object.entries(colors).map(([name, color]) => [name,
  new THREE.MeshStandardMaterial({ color, roughness: .46, metalness: .76, flatShading: true }),
]));
materials.cyan.emissive.set(0x218dd0); materials.cyan.emissiveIntensity = .65;
const target = new THREE.Vector3(), direction = new THREE.Vector3(), bend = new THREE.Vector3();
const knee = new THREE.Vector3(), hock = new THREE.Vector3(), origin = new THREE.Vector3();
const sample = new THREE.Vector3(), inverse = new THREE.Matrix4(), rotation = new THREE.Quaternion();
const smooth = value => { const t = THREE.MathUtils.clamp(value, 0, 1); return t * t * (3 - 2 * t); };
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

function joint(parent, name, position = [0, 0, 0]) {
  const part = new THREE.Group(); part.name = name; part.position.set(...position); parent.add(part); return part;
}

function box(parent, name, color, position, size, anatomy = 'body', extra = {}) {
  const part = new THREE.Mesh(cube, materials[color]); part.name = name;
  part.position.set(...position); part.scale.set(...size); part.castShadow = part.receiveShadow = true;
  part.userData = { severable: true, anatomicalPart: anatomy, cutHits: 20,
    critical: anatomy === 'core' || anatomy === 'eye', ...extra };
  if (anatomy === 'core' || anatomy === 'eye') Object.assign(part.userData, { surfaceDetail: true, detailPriority: 95 });
  parent.add(part); return part;
}

function segment(mesh, from, to, width, depth = width) {
  direction.subVectors(to, from); mesh.position.copy(from).add(to).multiplyScalar(.5);
  mesh.scale.set(width, Math.max(.01, direction.length()), depth);
  mesh.quaternion.setFromUnitVectors(up, direction.normalize());
}

/** Three visible bones produce a bent knee and a separate backward hock above the toes. */
function poseLeg(leg, worldFoot, heading) {
  const d = leg.userData;
  inverse.copy(leg.matrixWorld).invert(); target.copy(worldFoot).applyMatrix4(inverse);
  hock.copy(target); hock.y += .75; hock.z -= d.front > 0 ? .12 : .43;
  const reach = Math.max(.01, Math.min(2.83, hock.length()));
  direction.copy(hock).normalize(); hock.copy(direction).multiplyScalar(reach);
  const along = (1.5 ** 2 - 1.35 ** 2 + reach ** 2) / (2 * reach);
  bend.set(d.side * .64, -.1, d.front > 0 ? -.72 : .72);
  bend.addScaledVector(direction, -bend.dot(direction)).normalize();
  knee.copy(direction).multiplyScalar(along).addScaledVector(bend, Math.sqrt(Math.max(.001, 1.5 ** 2 - along ** 2)));
  d.knee.position.copy(knee); d.hock.position.copy(hock); d.foot.position.copy(target);
  segment(d.upper, origin, knee, d.front > 0 ? .5 : .58, .55);
  segment(d.lower, knee, hock, .36, .4); segment(d.pastern, hock, target, .26, .3);
  leg.getWorldQuaternion(rotation).invert(); d.foot.quaternion.copy(rotation).multiply(heading);
}

function createLeg(root, armor, front, side, index) {
  const leg = joint(root, `giant-hound-leg-${index}`);
  const hip = box(leg, 'giant-hound-blue-hip', 'dark', [0, 0, 0], [.58, .58, .58], 'arm', { rigParent: armor.uuid });
  const upper = box(leg, 'giant-hound-upper-leg', 'copper', [0, 0, 0], [1, 1, 1], 'arm', { rigParent: hip.uuid });
  const knee = joint(leg, 'giant-hound-knee');
  const kneeCap = box(knee, 'giant-hound-blue-knee', 'dark', [0, 0, 0], [.55, .44, .55], 'arm', { rigParent: upper.uuid });
  const lower = box(leg, 'giant-hound-lower-leg', 'edge', [0, 0, 0], [1, 1, 1], 'arm', { rigParent: kneeCap.uuid });
  const hock = joint(leg, 'giant-hound-hock');
  const hockCap = box(hock, 'giant-hound-blue-hock', 'dark', [0, 0, 0], [.42, .35, .44], 'arm', { rigParent: lower.uuid });
  const pastern = box(leg, 'giant-hound-pastern', 'shadow', [0, 0, 0], [1, 1, 1], 'arm', { rigParent: hockCap.uuid });
  const foot = joint(leg, 'giant-hound-toed-paw');
  const boot = box(foot, 'giant-hound-terminal-paw', 'dark', [0, 0, .12], [1.04, .36, 1.25], 'leg', { rigParent: pastern.uuid });
  for (const toe of [-1, 0, 1]) box(foot, 'giant-hound-steel-toe', 'steel', [toe * .25, -.035, .7],
    [.18, .2, .3], 'arm', { rigParent: boot.uuid });
  const hipPosition = new THREE.Vector3(side * (front > 0 ? 1.18 : 1.02), front > 0 ? 3.15 : 2.95, front > 0 ? 1.25 : -1.5);
  leg.userData = { side, front, supportId: supportId(index), hipPosition, hip, upper, knee, kneeCap, lower,
    hock, hockCap, pastern, foot, boot, gaitOffset: [0, .5, .75, .25][index],
    gait: { initialized: false, mode: 'stance', lap: 0, anchor: new THREE.Vector3(), from: new THREE.Vector3(),
      to: new THREE.Vector3(), current: new THREE.Vector3(), heading: new THREE.Quaternion(), swingAt: 0, settleAt: 0 } };
  return leg;
}

/** A giant armored quadruped with a drill for its entire head; no rider or scaled small-hound rig. */
export function createGiantCopperHound() {
  const root = new THREE.Group(); root.name = GIANT_COPPER_HOUND_TYPE;
  root.scale.setScalar(GIANT_HOUND_LAYOUT.scale);
  const body = joint(root, 'giant-hound-armored-body');
  const panel = (spec, color) => box(body, spec.id, color,
    [spec.center.x, spec.center.y, spec.center.z], [spec.size.x, spec.size.y, spec.size.z], 'body', { structuralId: spec.id });
  const torso = panel(GIANT_HOUND_LAYOUT.floor, 'shadow');
  const roof = panel(GIANT_HOUND_LAYOUT.roof, 'steel');
  const walls = GIANT_HOUND_LAYOUT.walls.map(spec => panel(spec, /wall-(left|right)$/.test(spec.id) ? 'steel' : 'copper'));
  const shoulders = box(body, 'giant-hound-massive-shoulders', 'edge', [0, 4.7, 1.2], [3.1, .3, 1.04]);
  const haunches = box(body, 'giant-hound-armored-haunches', 'shadow', [0, 4.7, -1.65], [2.6, .3, .95]);
  box(body, 'giant-hound-high-spine-armor', 'steel', [0, 4.83, -.25], [.65, .2, 3.6]);
  box(body, 'giant-hound-tucked-belly', 'shadow', [0, 2.4, -.3], [1.55, .18, 3.1], 'arm');
  box(body, 'giant-hound-rear-door-lintel', 'edge', [0, 4.55, -2.16], [1.28, .2, .2]);
  const hatch = box(body, 'giant-hound-open-maintenance-hatch', 'edge', [1.5, 4.05, -.2], [.13, 1.15, 1.9], 'body',
    { structuralId: 'giant-hound-wall-right' });
  hatch.rotation.z = -.65;
  for (const side of [-1, 1]) {
    for (const y of [2.82, 4.4]) box(body, 'giant-hound-exposed-chassis-rail', 'dark', [side * 1.23, y, -.3], [.15, .16, 3.75]);
    for (const z of [-1.65, 1.2]) {
      box(body, 'giant-hound-square-hinge-pod', 'copper', [side * 1.42, 3.55, z], [.66, 1.05, 1.08]);
      box(body, 'giant-hound-square-hinge-hub', 'dark', [side * 1.8, 3.55, z], [.15, .44, .44]);
    }
    for (const z of [-1.35, -.5, .35, 1.2]) box(body, 'giant-hound-flank-rivet', 'steel', [side * 1.23, 4.42, z], [.12, .12, .12]);
  }
  box(body, 'giant-hound-interior-core-casing', 'dark', [0, 3.35, 1.4], [.68, .67, .12]);
  const core = box(body, 'giant-hound-critical-blue-core', 'cyan', [0, 3.35, 1.29], [.28, .3, .12], 'core');
  const gears = [];
  for (let index = 0; index < 3; index++) {
    const gear = joint(body, 'giant-hound-interior-toothed-gear', [index === 2 ? -.82 : .82, 3.62, -.65 + index * .72]);
    const hub = box(gear, 'giant-hound-gear-hub', 'steel', [0, 0, 0], [.2, .3, .3], 'arm',
      { rigParent: torso.uuid, surfaceDetail: true, detailPriority: 10 });
    box(gear, 'giant-hound-gear-cross', 'copper', [0, 0, 0], [.16, .75, .4], 'arm', { rigParent: hub.uuid });
    box(gear, 'giant-hound-gear-cross', 'copper', [0, 0, 0], [.16, .4, .75], 'arm', { rigParent: hub.uuid });
    for (let tooth = 0; tooth < 8; tooth++) {
      const angle = tooth / 8 * Math.PI * 2;
      box(gear, 'giant-hound-gear-tooth', index % 2 ? 'steel' : 'edge', [0, Math.cos(angle) * .43, Math.sin(angle) * .43],
        [.18, .18, .2], 'arm').rotation.x = -angle;
    }
    gear.userData.direction = index % 2 ? -1 : 1; gears.push(gear);
  }
  const shaft = joint(body, 'giant-hound-interior-drive-shaft', [-.78, 3.62, .25]);
  const shaftMesh = box(shaft, 'giant-hound-mechanical-transmission-shaft', 'steel', [0, 0, 0], [.16, .16, 2.2], 'arm', { rigParent: torso.uuid });
  box(shaft, 'giant-hound-drive-shaft-copper-key', 'edge', [.13, 0, 0], [.14, .13, 1.7], 'arm', { rigParent: shaftMesh.uuid });
  for (const side of [-1, 1]) for (let cable = 0; cable < 3; cable++) {
    const x = side * (.86 - cable * .075), y = 2.88 + cable * .085;
    box(body, 'giant-hound-interior-cable-loom', cable === 1 ? 'cyan' : 'dark', [x, y, -.15], [.055, .055, 2.9], 'arm');
    box(body, 'giant-hound-cable-rise', cable === 1 ? 'cyan' : 'copper', [x, 3.15, 1.22], [.055, .6, .055], 'arm');
  }
  const ramp = joint(body, 'giant-hound-rear-access-ramp');
  const rampPlank = box(ramp, 'giant-hound-access-ramp-plank', 'shadow', [0, 0, 0], [GIANT_HOUND_LAYOUT.access.width, .12, 1], 'body',
    { structuralId: GIANT_HOUND_LAYOUT.access.id, rigParent: torso.uuid });
  const neck = box(body, 'giant-hound-blue-neck', 'blue', [0, 3.6, 1.7], [.65, .55, .6], 'head', { rigParent: shoulders.uuid });
  const head = joint(body, 'giant-hound-drill-head-mount', [0, 3.9, 1.65]);
  const collar = box(head, 'giant-hound-armored-collar', 'shadow', [0, 0, -.13], [2.75, 1.95, .36], 'head', { rigParent: neck.uuid });
  const eyes = joint(head, 'giant-hound-long-blue-eyes');
  for (const side of [-1, 1]) {
    box(head, 'giant-hound-collar-side-armor', 'copper', [side * 1.43, .05, -.2], [.25, 1.75, .95], 'head', { rigParent: collar.uuid });
    box(eyes, 'giant-hound-long-blue-eye', 'cyan', [side * 1.575, .28, -.13], [.08, .16, .83], 'eye', { rigParent: collar.uuid });
    box(head, 'giant-hound-collar-brow', 'edge', [side * 1.44, .52, -.13], [.3, .15, .95], 'head', { rigParent: collar.uuid });
  }
  const drill = joint(head, 'giant-hound-spinning-drill-head', [0, 0, .35]);
  const stem = box(drill, 'giant-hound-drill-coupling', 'dark', [0, 0, -.02], [.65, .65, .55], 'arm',
    { weaponId: 'drill', rigParent: collar.uuid });
  const rings = [];
  for (let index = 0; index < 6; index++) {
    const width = 2.24 - index * .34, z = .22 + index * .32;
    const ring = box(drill, 'giant-hound-stepped-drill-ring', index % 2 ? 'copper' : 'edge', [0, 0, z],
      [width, width, .42], 'arm', { weaponId: 'drill', rigParent: (rings.at(-1) || stem).uuid });
    rings.push(ring);
    for (const opposite of [0, Math.PI]) {
      const angle = index * .8 + opposite;
      box(drill, 'giant-hound-spiral-steel-cutter', 'steel', [Math.cos(angle) * width * .46, Math.sin(angle) * width * .46, z + .06],
        [.2, .2, .44], 'arm', { weaponId: 'drill', rigParent: ring.uuid }).rotation.z = angle;
    }
  }
  const saw = addHoundSawRing(drill, box, 'giant-hound', { radius: 1.42, width: .24, depth: .2, coupling: rings[0], z: .3 });
  const tip = box(drill, 'giant-hound-steel-drill-tip', 'steel', [0, 0, 2.08], [.22, .22, .3], 'arm',
    { weaponId: 'drill', rigParent: rings.at(-1).uuid });
  const drillTip = joint(drill, 'giant-hound-drill-contact-tip', [0, 0, 2.23]);
  const tail = joint(body, 'giant-hound-segmented-tail', [-.95, 3.35, -2]);
  let previous = haunches;
  for (let index = 0; index < 4; index++) previous = box(tail, 'giant-hound-tapered-tail-plate', index === 3 ? 'patina' : 'dark',
    [0, index * .55, -.35 - index * .24], [.28 - index * .04, .46, .3], 'arm', { rigParent: previous.uuid });
  box(tail, 'giant-hound-raised-tail-beacon', 'cyan', [0, 1.95, -1.07], [.17, .17, .17], 'arm', { rigParent: previous.uuid });
  const legs = [];
  for (const front of [-1, 1]) for (const side of [-1, 1]) legs.push(createLeg(root, front > 0 ? shoulders : haunches, front, side, legs.length));
  root.userData = { type: GIANT_COPPER_HOUND_TYPE, giantCopperHound: true, boss: true, explicitRigParents: true,
    voxelSize: .15, voxelBudget: 20000, defaultScale: GIANT_HOUND_LAYOUT.scale,
    body, torso, roof, walls, hatch, gears, shaft, ramp, rampPlank, shoulders, haunches, core, head, eye: eyes, eyes: [eyes], neck,
    drill, rings, saw, drillTip, tip, tail, legs, limbs: [...legs, tail],
    action: { phase: 'chase', attackName: '', from: 0, value: 0, since: 0, last: null, movement: 0, spin: 0 },
    gait: { lastPosition: new THREE.Vector3(), posed: false } };
  animateGiantCopperHound(root, 0);
  for (const leg of legs) {
    const d = leg.userData;
    addGolemJoint(root, d.hip, [d.front > 0 ? shoulders : haunches, d.upper]);
    addGolemJoint(root, d.kneeCap, [d.upper, d.lower]);
    addGolemJoint(root, d.hockCap, [d.lower, d.pastern]);
    addGolemJoint(root, d.foot, [d.pastern, d.boot], { name: 'giant-hound-blue-ankle-magic', size: [.3, .2, .35], offset: [0, .2, -.1] });
  }
  addGolemJoint(root, neck, [shoulders, collar]);
  registerGroundSupports(root, legs.map(leg => ({ limb: leg, terminal: leg.userData.foot })));
  // The factory's rest pose is for voxel assembly. First placement owns fresh world contacts.
  for (const leg of legs) leg.userData.gait.initialized = false;
  root.userData.gait.posed = false; root.userData.action.last = null;
  return root;
}

/** Resolve the floor in world space; flat arenas inherit their actor origin height. */
function floorAt(root, motion, x, z) {
  const fallback = root.matrixWorld.elements[13];
  return typeof motion.groundHeightAt === 'function' ? finite(motion.groundHeightAt(x, z), fallback) : fallback;
}

function nominalFoot(root, leg, forward, motion, out) {
  const d = leg.userData;
  out.set(d.side * 1.58, 0, d.hipPosition.z + .1 + forward).applyMatrix4(root.matrixWorld);
  out.y = floorAt(root, motion, out.x, out.z) + PAW_HEIGHT * root.scale.y;
  return out;
}

function advanceFoot(root, leg, cycle, moving, clock, reset, motion, support) {
  const d = leg.userData, gait = d.gait, phase = cycle + support.offset(leg);
  const lap = Math.floor(phase), t = phase - lap, swinging = moving && t >= support.stance;
  const yaw = Math.atan2(root.matrixWorld.elements[8], root.matrixWorld.elements[10]);
  if (!gait.initialized || reset || Math.abs(lap - gait.lap) > 1) {
    nominalFoot(root, leg, moving ? support.stride * (support.stance / 2 - Math.min(t, support.stance)) : 0, motion, gait.anchor);
    gait.current.copy(gait.anchor); gait.mode = 'stance'; gait.initialized = true;
    gait.heading.setFromAxisAngle(up, yaw);
  }
  if (swinging) {
    if (gait.mode !== 'swing') {
      gait.from.copy(gait.current);
      nominalFoot(root, leg, support.stride * (support.stance / 2 + 1 - t), motion, gait.to);
      gait.swingAt = (t - support.stance) / (1 - support.stance); gait.mode = 'swing';
    }
    const progress = (t - support.stance) / (1 - support.stance);
    const amount = smooth((progress - gait.swingAt) / Math.max(.001, 1 - gait.swingAt));
    gait.current.copy(gait.from).lerp(gait.to, amount);
    gait.current.y += Math.sin(amount * Math.PI) * .56 * support.lift;
    gait.heading.setFromAxisAngle(up, yaw);
  } else if (gait.mode === 'swing' && moving) {
    gait.anchor.copy(gait.to); gait.current.copy(gait.anchor); gait.mode = 'stance';
  } else if (!moving && gait.mode === 'swing') {
    gait.from.copy(gait.current); gait.anchor.copy(gait.current);
    gait.anchor.y = floorAt(root, motion, gait.anchor.x, gait.anchor.z) + PAW_HEIGHT * root.scale.y;
    gait.settleAt = clock; gait.mode = 'settling';
  } else if (gait.mode === 'settling') {
    gait.current.copy(gait.from).lerp(gait.anchor, smooth((clock - gait.settleAt) / .18));
    if (clock - gait.settleAt >= .18) gait.mode = 'stance';
  } else {
    gait.current.copy(gait.anchor);
  }
  gait.lap = lap;
  return gait.current;
}

/** Root transforms belong to the caller; stance contacts remain fixed as the chassis walks and turns. */
export function animateGiantCopperHound(root, time, speed = 0, phase = 'chase', motion = {}) {
  const d = root.userData, a = d.action, clock = finite(time), actualSpeed = Math.abs(finite(speed));
  const dt = a.last === null ? 0 : Math.max(0, Math.min(.2, clock - a.last));
  const modelScale = root.scale.y, maxDrop = GROUND_SUPPORT_PROFILES[d.type].maxDrop / modelScale;
  const worldDrop = THREE.MathUtils.clamp(finite(motion.bodyDrop), 0, GROUND_SUPPORT_PROFILES[d.type].maxDrop);
  const bodyDrop = worldDrop / modelScale;
  const intact = !motion.weaponState?.drill || motion.weaponState.drill.remaining > 0;
  const effectivePhase = intact ? phase : 'chase';
  if (effectivePhase !== a.phase || motion.attackName !== a.attackName) {
    a.from = a.value; a.phase = effectivePhase; a.attackName = motion.attackName; a.since = clock;
  }
  const attackTarget = effectivePhase === 'windup' ? -.38 : effectivePhase === 'strike' ? 1 : 0;
  a.value = THREE.MathUtils.lerp(a.from, attackTarget, smooth((clock - a.since) / (effectivePhase === 'strike' ? .19 : .3)));
  if (effectivePhase === 'strike' && Number.isFinite(motion.phaseTime)) {
    a.value = giantHoundStrikeAmount({ phase: 'strike', phaseTime: motion.phaseTime, attackName: motion.attackName });
  }
  const walking = actualSpeed > .03 && bodyDrop < maxDrop;
  const movement = walking ? Math.min(1, actualSpeed / 3.2) : 0;
  a.movement += (movement - a.movement) * (1 - Math.exp(-14 * dt));
  if (a.last === null) a.movement = movement;
  if (a.movement < .0001) a.movement = 0;
  const support = houndSupportGait(d.legs, motion, STRIDE, STANCE);
  d.supportGait = support.count;
  const distance = Math.max(0, finite(motion.distance, clock * actualSpeed)) / modelScale, cycle = support.stride ? distance / support.stride : 0;
  const wave = Math.sin(cycle * Math.PI * 2) * a.movement, dropFactor = 1 - bodyDrop / maxDrop;
  const attack = a.value * dropFactor;
  d.body.position.set(0, -bodyDrop, 0); d.body.rotation.set(0, 0, 0);
  d.head.position.set(0, GIANT_HOUND_LAYOUT.head.baseY - Math.max(0, attack) * GIANT_HOUND_LAYOUT.head.attackDrop,
    GIANT_HOUND_LAYOUT.head.baseZ + Math.max(0, attack) * GIANT_HOUND_LAYOUT.head.attackAdvance);
  d.head.rotation.set(Math.max(0, attack) * .5 + Math.min(0, attack) * .35,
    motion.attackName === 'drill-sweep' ? Math.sin(Math.max(0, attack) * Math.PI) * .22 : 0, 0);
  target.copy(d.head.position); target.z -= .3;
  segment(d.neck, sample.set(0, 3.4, 1.45), target, .6, .65);
  d.tail.rotation.set(-wave * .025, wave * .16, 0);
  if (intact && (walking || effectivePhase !== 'chase')) a.spin += dt * (effectivePhase === 'strike' ? 23 : effectivePhase === 'windup' ? 15 : 7);
  d.drill.rotation.z = a.spin;
  for (const gear of d.gears) gear.rotation.x = a.spin * .38 * gear.userData.direction;
  d.shaft.rotation.z = a.spin * .55;
  for (const leg of d.legs) {
    leg.position.copy(leg.userData.hipPosition).applyQuaternion(d.body.quaternion).add(d.body.position);
    leg.quaternion.copy(d.body.quaternion);
  }
  root.updateMatrixWorld(true);
  const rampPose = giantHoundRampPose({ x: root.matrixWorld.elements[12], z: root.matrixWorld.elements[14],
    elevation: root.matrixWorld.elements[13], angle: Math.atan2(root.matrixWorld.elements[8], root.matrixWorld.elements[10]), bodyDrop: worldDrop }, motion.groundHeightAt);
  d.ramp.position.set(0, rampPose.centerY, rampPose.centerZ); d.ramp.rotation.x = rampPose.rotationX;
  d.rampPlank.scale.z = rampPose.length;
  sample.setFromMatrixPosition(root.matrixWorld);
  const reset = d.gait.posed && sample.distanceTo(d.gait.lastPosition) > 4.5 * modelScale;
  d.gait.lastPosition.copy(sample); d.gait.posed = true;
  for (const leg of d.legs) {
    const foot = advanceFoot(root, leg, cycle, walking && support.supported(leg), clock, reset, motion, support);
    poseLeg(leg, foot, leg.userData.gait.heading);
  }
  animateGolemMagic(root, clock, motion.partState);
  a.last = clock;
}
