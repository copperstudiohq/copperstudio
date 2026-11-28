import * as THREE from './assets/three.module.js';
import { COPPER_HILLS_TRAIN } from './copper-hills-train.js';

const COLORS = { copper: 0xbc7446, edge: 0xe6a46b, shadow: 0x78462f, patina: 0x397b74,
  dark: 0x172b2d, steel: 0xa7b9b6, glass: 0x70c7d5, lamp: 0xffd794 };

/** A reusable, material-batched train and world-fixed crossing warning. No gameplay collision lives here. */
export function createCopperHillsTrainVisual() {
  const root = new THREE.Group(); root.name = 'copper-hills-train-visual';
  const trainGroup = new THREE.Group(); trainGroup.name = 'copper-hills-moving-train'; root.add(trainGroup);
  const warningGroup = new THREE.Group(); warningGroup.name = 'copper-hills-track-warning'; root.add(warningGroup);
  const geometry = new THREE.BoxGeometry(1, 1, 1), parts = [], warnings = [], posts = [];
  const materials = Object.fromEntries(Object.entries(COLORS).map(([name, color]) => [name,
    new THREE.MeshStandardMaterial({ color, metalness: name === 'dark' ? .2 : .72, roughness: .43, flatShading: true }),
  ]));
  materials.glass.emissive.set(0x246677); materials.glass.emissiveIntensity = .3;
  materials.lamp.emissive.set(0xffaf37); materials.lamp.emissiveIntensity = .8;
  const warningMaterial = new THREE.MeshBasicMaterial({ color: 0xff4c27, transparent: true,
    opacity: .55, depthWrite: false, toneMapped: false });
  const pose = new THREE.Object3D(), batches = new Map(), dynamic = [], meshes = [];
  let disposed = false;

  function part(name, color, position, size, section = -1, animation) {
    const record = { name, color, position, size, section, ...animation }; parts.push(record); return record;
  }

  function wheels(section, axles, radius) {
    const offset = COPPER_HILLS_TRAIN.sections[section].offset, y = radius + .075;
    for (const axle of axles) for (const side of [-1, 1]) {
      const pivot = [offset + axle, y, side * 1.08];
      const animation = { wheel: true, pivot, radius };
      part('train-wheel-vertical-step', 'dark', [0, 0, 0], [radius * .76, radius * 1.88, .24], section, animation);
      part('train-wheel-horizontal-step', 'dark', [0, 0, 0], [radius * 1.88, radius * .76, .24], section, animation);
      part('train-wheel-copper-hub', 'edge', [0, 0, side * .15], [.25, .25, .09], section, animation);
    }
  }

  function engine(section) {
    part('engine-chassis', 'shadow', [0, 1.02, 0], [7.65, .34, 2.75], section);
    part('engine-boiler', 'copper', [.7, 2.1, 0], [4.7, 1.58, 1.95], section);
    part('engine-boiler-upper-step', 'edge', [.55, 2.91, 0], [4.4, .22, 1.5], section);
    part('engine-boiler-lower-step', 'shadow', [.7, 1.3, 0], [4.7, .2, 1.65], section);
    part('engine-front-boiler-face', 'shadow', [3.12, 2.11, 0], [.24, 1.82, 2.18], section);
    part('engine-front-boiler-door', 'copper', [3.26, 2.11, 0], [.13, 1.32, 1.48], section);
    part('engine-front-headlamp-housing', 'dark', [3.35, 2.63, 0], [.22, .56, .6], section);
    part('engine-front-headlamp', 'lamp', [3.49, 2.63, 0], [.1, .36, .39], section);
    part('engine-cab', 'copper', [-2.55, 2.34, 0], [2.6, 2.44, 2.8], section);
    part('engine-cab-roof', 'patina', [-2.55, 3.68, 0], [2.9, .24, 3.1], section);
    for (const side of [-1, 1]) {
      part('engine-cab-window-frame', 'edge', [-2.28, 2.77, side * 1.425], [1.55, 1.12, .09], section);
      part('engine-cab-blue-window', 'glass', [-2.28, 2.77, side * 1.485], [1.3, .88, .055], section);
      part('engine-cab-window-divider', 'shadow', [-2.28, 2.77, side * 1.525], [.09, .92, .045], section);
      part('engine-cab-front-window', 'glass', [-1.215, 2.82, side * .69], [.075, .86, .65], section);
      part('engine-cab-step', 'steel', [-3.15, .78, side * 1.38], [.95, .16, .35], section);
      part('engine-side-running-board', 'edge', [.7, 1.18, side * 1.24], [4.9, .15, .46], section);
      for (const x of [-1, .1, 1.2, 2.3]) {
        part('engine-boiler-band', 'edge', [x, 2.1, side * 1.005], [.095, 1.45, .085], section);
        part('engine-rivet', 'steel', [x, 2.55, side * 1.065], [.11, .11, .065], section);
      }
      part('engine-connecting-rod', 'steel', [0, .625, side * 1.37], [5.1, .13, .11], section,
        { rod: true, radius: .55 });
      part('engine-front-buffer', 'steel', [3.93, 1.05, side * .93], [.14, .24, .37], section);
    }
    part('engine-front-buffer-beam', 'edge', [3.7, 1.05, 0], [.25, .31, 3.02], section);
    part('engine-front-pilot', 'dark', [3.75, .68, 0], [.39, .26, 2.64], section);
    part('engine-steam-dome', 'edge', [.05, 3.19, 0], [.8, .38, .78], section);
    part('engine-stack-base', 'shadow', [2.12, 3.04, 0], [.83, .22, .83], section);
    part('engine-smokestack', 'dark', [2.12, 3.59, 0], [.56, 1.02, .56], section);
    part('engine-stack-copper-lip', 'copper', [2.12, 4.12, 0], [.85, .16, .85], section);
    wheels(section, [-2.4, -.8, .8, 2.4], .55);
  }

  function carriage(section, config) {
    const x = config.offset, tender = config.kind === 'tender', length = config.length;
    part(`${config.kind}-chassis`, 'shadow', [x, .91, 0], [length - .25, .27, 2.76], section);
    part(`${config.kind}-body`, tender ? 'copper' : section % 2 ? 'copper' : 'patina',
      [x, tender ? 1.76 : 1.91, 0], [length - .35, tender ? 1.43 : 1.9, 2.8], section);
    part(`${config.kind}-top-rim`, 'edge', [x, tender ? 2.5 : 3.0, 0], [length - .1, .15, 3], section);
    for (const side of [-1, 1]) {
      const count = tender ? 3 : 6;
      for (let index = 0; index < count; index++) {
        const along = (index / (count - 1) - .5) * (length - .6);
        part(`${config.kind}-side-post`, 'copper', [x + along, tender ? 1.78 : 1.97, side * 1.45],
          [.14, tender ? 1.4 : 1.97, .12], section);
        part(`${config.kind}-rivet`, 'steel', [x + along, tender ? 2.26 : 2.7, side * 1.53], [.09, .09, .045], section);
      }
      part(`${config.kind}-side-rail`, 'edge', [x, tender ? 1.49 : 1.62, side * 1.45],
        [length - .2, .13, .13], section);
    }
    if (tender) {
      for (const along of [-1.5, -.5, .5, 1.5]) for (const side of [-1, 1]) {
        part('tender-pixel-coal-load', 'dark', [x + along, 2.58, side * .58], [.84, .24, .9], section);
      }
    } else {
      for (const end of [-1, 1]) part('freight-end-wall', 'shadow',
        [x + end * (length / 2 - .17), 1.93, 0], [.15, 2.05, 2.9], section);
    }
    wheels(section, tender ? [-1.55, 1.55] : [-2.8, -1.9, 1.9, 2.8], .43);
  }

  COPPER_HILLS_TRAIN.sections.forEach((config, index) => {
    if (config.kind === 'engine') engine(index); else carriage(index, config);
    if (index > 0) {
      const previous = COPPER_HILLS_TRAIN.sections[index - 1];
      const front = config.offset + config.length / 2, back = previous.offset - previous.length / 2;
      part('train-coupler', 'dark', [(front + back) / 2, .98, 0], [back - front + .16, .16, .24], index);
    }
  });

  function write(record, wheelAngle = 0) {
    const at = record.position;
    pose.rotation.set(0, 0, record.wheel ? wheelAngle : 0);
    if (record.wheel) {
      const cos = Math.cos(wheelAngle), sin = Math.sin(wheelAngle);
      pose.position.set(record.pivot[0] + at[0] * cos - at[1] * sin,
        record.pivot[1] + at[0] * sin + at[1] * cos, record.pivot[2] + at[2]);
    } else {
      const stroke = record.rod ? .18 : 0;
      pose.position.set(at[0] + Math.cos(wheelAngle) * stroke, at[1] + Math.sin(wheelAngle) * stroke, at[2]);
    }
    pose.scale.set(...record.size); pose.updateMatrix();
    record.mesh.setMatrixAt(record.instance, pose.matrix);
    record.mesh.boundingBox = null; record.mesh.boundingSphere = null;
  }

  for (const [color, material] of Object.entries(materials)) {
    const bucket = parts.filter(record => record.color === color);
    const mesh = new THREE.InstancedMesh(geometry, material, bucket.length);
    mesh.name = `copper-train-${color}-batch`; mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    trainGroup.add(mesh); batches.set(color, mesh); meshes.push(mesh);
    bucket.forEach((record, instance) => {
      Object.assign(record, { mesh, instance }); write(record);
      if (record.wheel || record.rod) dynamic.push(record);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  for (let x = -31; x <= 31; x += 2) for (const side of [-1, 1]) {
    warnings.push({ position: [x, .099, COPPER_HILLS_TRAIN.trackZ + side * 1.65], size: [1.15, .028, .12] });
  }
  for (let x = -30; x <= 30; x += 4) {
    warnings.push({ position: [x, .09, COPPER_HILLS_TRAIN.trackZ], size: [1.1, .025, .3] });
  }
  for (const x of [-33.2, 33.2]) for (const side of [-1, 1]) {
    posts.push({ position: [x, .76, COPPER_HILLS_TRAIN.trackZ + side * 2.15], size: [.16, 1.52, .16] });
    warnings.push({ position: [x, 1.66, COPPER_HILLS_TRAIN.trackZ + side * 2.15], size: [.3, .25, .3] });
  }
  function fixedBatch(name, records, material) {
    const mesh = new THREE.InstancedMesh(geometry, material, records.length); mesh.name = name;
    records.forEach((record, index) => {
      pose.position.set(...record.position); pose.rotation.set(0, 0, 0); pose.scale.set(...record.size); pose.updateMatrix();
      mesh.setMatrixAt(index, pose.matrix);
    });
    mesh.frustumCulled = false; warningGroup.add(mesh); meshes.push(mesh); return mesh;
  }
  fixedBatch('copper-hills-crossing-signal-posts', posts, materials.dark);
  const warningMesh = fixedBatch('copper-hills-red-warning-dashes', warnings, warningMaterial);

  Object.assign(root.userData, { trainGroup, warningGroup, parts, batches, warningMesh,
    drawCalls: meshes.length, disposed: false,
    update(trainState, time = 0) {
      if (disposed) return;
      const phase = trainState?.phase;
      root.visible = phase === 'warning' || phase === 'passing';
      warningGroup.visible = root.visible; trainGroup.visible = phase === 'passing';
      if (!root.visible) return;
      const clock = Number.isFinite(time) ? time : 0;
      warningMaterial.opacity = .38 + (.5 + .5 * Math.sin(clock * 9)) * .32;
      if (!trainGroup.visible) return;
      const distance = Number.isFinite(trainState.distance) ? trainState.distance : 0;
      trainGroup.position.set(Number.isFinite(trainState.x) ? trainState.x : 0, 0, COPPER_HILLS_TRAIN.trackZ);
      trainGroup.rotation.y = trainState.direction === -1 ? Math.PI : 0;
      const age = Number.isFinite(trainState.impactAge) ? trainState.impactAge : 1;
      const shock = Math.max(0, Math.min(1.6, trainState.impactStrength || 0)) * Math.exp(-age * 12);
      trainGroup.position.y = Math.sin(age * 48) * shock * .055;
      trainGroup.rotation.x = Math.sin(age * 38) * shock * .018;
      trainGroup.rotation.z = Math.sin(age * 44) * shock * .012;
      for (const record of dynamic) write(record, -distance / record.radius);
      for (const mesh of batches.values()) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true; root.userData.disposed = true; root.visible = false;
      for (const mesh of meshes) mesh.dispose();
      geometry.dispose(); warningMaterial.dispose();
      for (const material of Object.values(materials)) material.dispose();
      root.clear();
    },
  });
  root.userData.update(null);
  return root;
}
