import * as THREE from './assets/three.module.js';
import { bodyPoint } from './city-body.js';

export const CITY_RENDER_LIMITS = Object.freeze({ debris: 768, projectiles: 128, effects: 10, rain: 300, zombies: 40, residents: 7, worms: 3, wormSegments: 22, caveLights: 6 });
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const hash = index => { const value = Math.sin(index * 127.1 + 31.7) * 43758.5453; return value - Math.floor(value); };
const FACE_OFFSETS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const FACE_ROTATIONS = [new THREE.Matrix4().makeRotationY(Math.PI / 2), new THREE.Matrix4().makeRotationY(-Math.PI / 2),
  new THREE.Matrix4().makeRotationX(-Math.PI / 2), new THREE.Matrix4().makeRotationX(Math.PI / 2),
  new THREE.Matrix4(), new THREE.Matrix4().makeRotationY(Math.PI)];
const FACE_COUNTS = Uint8Array.from({ length: 64 }, (_, mask) => mask.toString(2).replaceAll('0', '').length);
const faceCapacity = (faces, previous = 0) => {
  const wanted = Math.max(1, faces, Math.ceil(previous * 1.25));
  const alignment = wanted < 1024 ? 16 : 1024;
  return Math.ceil(wanted / alignment) * alignment;
};
const wormProfiles = new Map();
const WORM_COLORS = { mouth: [0x25171a], throat: [0x503035], lip: [0xa76e67, 0xb77b70, 0x98625c, 0xad746a],
  band: [0xbc9785, 0xcaa18a, 0xae8878, 0xc19783], groove: [0x885754, 0x99665d, 0x8e5d58, 0xa16e63],
  body: [0xae7a70, 0xbb8679, 0xa57067, 0xb98074] };
const HUNTER_MOUTH_COLORS = { warning: [0xffab3d, 0xd45d27], chase: [0xff5538, 0xb32923], search: [0xd97b34, 0x9b4726] };
function wormProfile(head, mouth = 0, tail = false) {
  const level = Math.round(clamp(mouth, 0, 1) * 7), key = head ? `head-${level}` : tail ? 'tail' : 'body';
  if (wormProfiles.has(key)) return wormProfiles.get(key);
  const cells = [], grid = 1 / 6;
  const ring = (z, radius, depth, role = 'body', inner = radius - .21) => {
    for (let x = -6; x <= 6; x++) for (let y = -6; y <= 6; y++) {
      const distance = Math.hypot(x * grid, y * grid);
      if (distance > radius + .045 || distance < inner) continue;
      cells.push({ x: x * grid, y: y * grid, z, width: grid * 1.04, depth, role,
        shade: ((x * 3 + y * 5 + cells.length) % 4 + 4) % 4 });
    }
  };
  if (head) {
    const opening = .5 + level / 7 * .24;
    for (const z of [.3, 0, -.3, -.58]) ring(z, z < -.5 ? .96 : 1, .32);
    ring(-.85, .95, .15, 'lip', opening);
    ring(-.7, opening + .04, .2, 'throat', Math.max(0, opening - .17));
    for (let x = -5; x <= 5; x++) for (let y = -5; y <= 5; y++) if (Math.hypot(x * grid, y * grid) < opening) {
      cells.push({ x: x * grid, y: y * grid, z: -.55, width: grid * 1.04, depth: .12, role: 'mouth', shade: (x + y) % 2 });
    }
  } else {
    ring(-.32, .93, .34, 'groove'); ring(0, 1, .34); ring(.32, .93, .34, 'groove');
    if (tail) for (let x = -5; x <= 5; x++) for (let y = -5; y <= 5; y++) if (Math.hypot(x * grid, y * grid) < .88) {
      cells.push({ x: x * grid, y: y * grid, z: .43, width: grid * 1.04, depth: .15, role: 'body', shade: 2 });
    }
  }
  wormProfiles.set(key, cells); return cells;
}

/** Chunk-local GPU ownership keeps destruction updates proportional to changed city blocks. */
export class CityVoxelBatches {
  constructor(root) {
    if (!root?.add) throw new TypeError('City voxel batches require a Three.js scene or group.');
    this.root = root;
    // Shared cubes remain available for held tools and debris; city batches contain exposed quads only.
    this.geometry = new THREE.BoxGeometry(1, 1, 1);
    this.surfaceGeometry = new THREE.PlaneGeometry(1, 1);
    this.material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .88, metalness: .08,
      // Exposed quads form closed voxel boundaries. Back-face shadows avoid coplanar self-shadow bands.
      flatShading: true, shadowSide: THREE.BackSide });
    this.chunks = new Map(); this.sections = new Map();
    this.world = null; this.generation = null; this.disposed = false;
    this.matrix = new THREE.Matrix4(); this.color = new THREE.Color(); this.scale = new THREE.Vector3();
    this.facePoses = new Map(); this.colors = new Map();
    this.stats = { chunksRebuilt: 0, staticCells: 0, fallingCells: 0, staticFaces: 0, fallingFaces: 0, batches: 0 };
  }

  createBatch(cells, name, faces, previousCapacity = 0) {
    const capacity = faceCapacity(faces, previousCapacity);
    const mesh = new THREE.InstancedMesh(this.surfaceGeometry, this.material, capacity);
    mesh.name = name; mesh.count = 0; mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.matrixAutoUpdate = false;
    this.root.add(mesh);
    return { mesh, cells, capacity, revision: null, physicalCells: 0 };
  }

  measureCells(cells, world, section) {
    const masks = new Uint8Array(cells.length); let physicalCells = 0, faces = 0;
    for (let index = 0; index < cells.length; index++) {
      const cell = cells[index];
      if (section ? cell.falling !== true || !(cell.hp > 0) : cell.active !== true) continue;
      physicalCells++;
      const mask = typeof world.exposedFaces === 'function' ? world.exposedFaces(cell, section) & 63 : 63;
      masks[index] = mask; faces += FACE_COUNTS[mask];
    }
    return { masks, physicalCells, faces };
  }

  fillBatch(batch, cells, layout) {
    const mesh = batch.mesh, matrices = mesh.instanceMatrix.array;
    mesh.instanceColor ||= new THREE.InstancedBufferAttribute(new Float32Array(batch.capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const colors = mesh.instanceColor.array;
    mesh.boundingBox ||= new THREE.Box3(); mesh.boundingBox.makeEmpty();
    const min = mesh.boundingBox.min, max = mesh.boundingBox.max;
    let count = 0;
    for (let index = 0; index < cells.length; index++) {
      const mask = layout.masks[index]; if (!mask) continue;
      const cell = cells[index], size = finite(cell.size, .2), half = size / 2;
      let poses = this.facePoses.get(size);
      if (!poses) {
        this.scale.setScalar(size);
        poses = FACE_ROTATIONS.map(rotation => new Float32Array(this.matrix.copy(rotation).scale(this.scale).elements));
        this.facePoses.set(size, poses);
      }
      const hex = cell.color ?? 0xb28b6e; let rgb = this.colors.get(hex);
      if (!rgb) {
        rgb = new Float32Array(this.color.setHex(hex).toArray());
        if (this.colors.size < 4096) this.colors.set(hex, rgb);
      }
      // Conservative cell bounds are accumulated once here, avoiding two full matrix scans.
      min.x = Math.min(min.x, cell.x - half); min.y = Math.min(min.y, cell.y - half); min.z = Math.min(min.z, cell.z - half);
      max.x = Math.max(max.x, cell.x + half); max.y = Math.max(max.y, cell.y + half); max.z = Math.max(max.z, cell.z + half);
      for (let face = 0; face < 6; face++) if (mask & (1 << face)) {
        const [dx, dy, dz] = FACE_OFFSETS[face];
        const at = count * 16; matrices.set(poses[face], at);
        matrices[at + 12] = cell.x + dx * half; matrices[at + 13] = cell.y + dy * half; matrices[at + 14] = cell.z + dz * half;
        colors.set(rgb, count * 3); count++;
      }
    }
    batch.mesh.count = count; batch.mesh.visible = count > 0;
    batch.mesh.instanceMatrix.needsUpdate = true;
    if (batch.mesh.instanceColor) batch.mesh.instanceColor.needsUpdate = true;
    if (count) mesh.boundingBox.expandByScalar(1e-5); // Enclose Float32 instance rounding at chunk edges too.
    mesh.boundingSphere ||= new THREE.Sphere(); mesh.boundingBox.getBoundingSphere(mesh.boundingSphere);
    batch.cells = cells; batch.physicalCells = layout.physicalCells;
  }

  updateBatch(map, id, cells, revision, name, world, section) {
    let batch = map.get(id);
    if (batch && batch.revision === revision && batch.cells === cells && batch.revision !== null) return false;
    const layout = this.measureCells(cells, world, section);
    const previousCapacity = batch?.capacity || 0;
    if (batch && batch.capacity < layout.faces) { this.removeBatch(map, id); batch = null; }
    if (!batch) { batch = this.createBatch(cells, name, layout.faces, previousCapacity); map.set(id, batch); }
    this.fillBatch(batch, cells, layout); batch.revision = revision;
    return true;
  }

  removeBatch(map, id) {
    const batch = map.get(id); if (!batch) return;
    batch.mesh.removeFromParent(); batch.mesh.dispose(); map.delete(id);
  }

  applyBodyPose(batch, section) {
    const pivot = section.pivot, offset = section.offset, rotation = section.rotation;
    const pose = [finite(pivot?.x), finite(pivot?.y), finite(pivot?.z), finite(offset?.x), finite(offset?.y), finite(offset?.z),
      finite(rotation?.x), finite(rotation?.y), finite(rotation?.z)];
    if (batch.pose?.every((value, index) => value === pose[index])) return false;
    // Keep every original face in its authored grid; only the common body transform moves.
    batch.mesh.rotation.set(pose[6], pose[7], pose[8], 'XYZ');
    batch.mesh.position.set(-pose[0], -pose[1], -pose[2]).applyEuler(batch.mesh.rotation);
    batch.mesh.position.x += pose[0] + pose[3]; batch.mesh.position.y += pose[1] + pose[4]; batch.mesh.position.z += pose[2] + pose[5];
    batch.mesh.updateMatrix(); batch.pose = pose;
    return true;
  }

  /** Revisions belong to the simulation; drawing never consumes or clears its dirty state. */
  sync(world) {
    if (this.disposed) return false;
    if (!(world?.chunks instanceof Map)) throw new TypeError('The city renderer requires a world with voxel chunks.');
    let changed = false;
    if (this.world !== world || this.generation !== world.generation) {
      for (const id of this.chunks.keys()) this.removeBatch(this.chunks, id);
      for (const id of this.sections.keys()) this.removeBatch(this.sections, id);
      this.world = world; this.generation = world.generation; changed = true;
      this.facePoses.clear(); this.colors.clear();
    }
    this.stats.staticCells = 0; this.stats.fallingCells = 0; this.stats.staticFaces = 0; this.stats.fallingFaces = 0;
    for (const [id, chunk] of world.chunks) {
      if (this.updateBatch(this.chunks, id, chunk.cells, chunk.revision, `city-chunk-${id}`, world)) { this.stats.chunksRebuilt++; changed = true; }
      const batch = this.chunks.get(id);
      this.stats.staticCells += batch.physicalCells; this.stats.staticFaces += batch.mesh.count;
    }
    for (const id of this.chunks.keys()) if (!world.chunks.has(id)) { this.removeBatch(this.chunks, id); changed = true; }
    const sectionIds = new Set();
    for (const section of world.fallingSections || []) {
      sectionIds.add(section.id);
      if (this.updateBatch(this.sections, section.id, section.cells, section.revision, `city-falling-${section.id}`, world, section)) changed = true;
      const batch = this.sections.get(section.id);
      if (this.applyBodyPose(batch, section)) changed = true;
      this.stats.fallingCells += batch.physicalCells; this.stats.fallingFaces += batch.mesh.count;
    }
    for (const id of this.sections.keys()) if (!sectionIds.has(id)) { this.removeBatch(this.sections, id); changed = true; }
    this.stats.batches = this.chunks.size + this.sections.size;
    return changed;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const id of this.chunks.keys()) this.removeBatch(this.chunks, id);
    for (const id of this.sections.keys()) this.removeBatch(this.sections, id);
    this.geometry.dispose(); this.surfaceGeometry.dispose(); this.material.dispose(); this.world = null;
    this.facePoses.clear(); this.colors.clear();
  }
}

/** Standalone first-person city view. All visible architecture comes from destructible world cells. */
export class CityRenderer {
  constructor(canvas, { world } = {}) {
    if (!canvas?.getContext) throw new TypeError('CityRenderer requires a canvas.');
    this.canvas = canvas; this.disposed = false; this.world = world; this.time = 0;
    try { this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
    catch (error) { throw new Error('City Mode could not start WebGL. Enable browser graphics and reload.', { cause: error }); }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x9caeae);
    this.scene.fog = new THREE.Fog(0x9caeae, 52, 124);
    this.camera = new THREE.PerspectiveCamera(72, 1, .045, 150); this.camera.rotation.order = 'YXZ';
    this.skyLight = new THREE.HemisphereLight(0xd8f0ff, 0x64513c, 2.4); this.scene.add(this.skyLight);
    const sun = new THREE.DirectionalLight(0xffe6bf, 3.2); sun.position.set(-24, 48, 26);
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -49, right: 49, top: 49, bottom: -49, near: 1, far: 125 });
    sun.shadow.bias = -.00035; sun.shadow.normalBias = .035; this.sun = sun; this.scene.add(sun);
    this.fillLight = new THREE.DirectionalLight(0xb7dbe8, .65); this.scene.add(this.fillLight);
    this.voxels = new CityVoxelBatches(this.scene);
    this.matrix = new THREE.Matrix4(); this.object = new THREE.Object3D(); this.color = new THREE.Color();
    this.materials = new Set(); this.geometries = new Set();
    this.debris = this.instances(CITY_RENDER_LIMITS.debris, this.material(0xffffff, { roughness: .9 }));
    this.rockets = this.instances(CITY_RENDER_LIMITS.projectiles, this.material(0xffe2a2, { emissive: 0xff841f, emissiveIntensity: 1.5 }));
    this.charges = this.instances(CITY_RENDER_LIMITS.projectiles, this.material(0xd68d43));
    this.zombies = this.instances(CITY_RENDER_LIMITS.zombies * 24, this.material(0xffffff, { roughness: .95 }));
    this.zombiePose = new THREE.Matrix4();
    this.residentMesh = this.instances(CITY_RENDER_LIMITS.residents * 26, this.material(0xffffff, { roughness: .9 }));
    this.residentPose = new THREE.Matrix4();
    this.earthworms = this.instances(CITY_RENDER_LIMITS.worms * CITY_RENDER_LIMITS.wormSegments * 240, this.material(0xffffff, { roughness: .96 }));
    this.wormPose = new THREE.Matrix4();
    this.effects = this.createEffects(); this.rain = this.createRain();
    this.caveLights = Array.from({ length: CITY_RENDER_LIMITS.caveLights }, () => {
      const light = new THREE.PointLight(0xffc28c, 0, 13, 2); this.scene.add(light); return light;
    });
    this.headlamp = new THREE.SpotLight(0xffefd1, 0, 26, .65, .75, 2);
    this.scene.add(this.headlamp, this.headlamp.target);
    this.surfaceSky = new THREE.Color(0x9caeae); this.caveSky = new THREE.Color(0x131b20);
    this.toolScene = new THREE.Scene(); this.toolScene.add(new THREE.HemisphereLight(0xe4f6ff, 0x76513b, 3));
    const toolLight = new THREE.DirectionalLight(0xffe4bc, 2.3); toolLight.position.set(-2, 4, 1); this.toolScene.add(toolLight);
    this.toolCamera = new THREE.PerspectiveCamera(64, 1, .025, 5);
    this.toolRoot = new THREE.Group(); this.toolScene.add(this.toolRoot); this.tools = this.createTools();
    this.swordLight = new THREE.PointLight(0x49efff, 0, 2, 2);
    this.swordLight.position.set(.13, -.02, -.75); this.toolScene.add(this.swordLight);
    this.jobMarker = this.createJobMarker();
    if (canvas.style) canvas.style.imageRendering = 'pixelated';
    const bounds = canvas.getBoundingClientRect?.();
    this.resize(Math.max(1, finite(bounds?.width, canvas.width || 1100)), Math.max(1, finite(bounds?.height, canvas.height || 800)));
    if (world) this.voxels.sync(world);
  }

  material(color, options = {}) {
    const material = new THREE.MeshStandardMaterial({ color, roughness: .8, metalness: .05, flatShading: true, ...options });
    this.materials.add(material); return material;
  }
  instances(capacity, material) {
    const mesh = new THREE.InstancedMesh(this.voxels.geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; mesh.frustumCulled = false;
    this.scene.add(mesh); return mesh;
  }
  block(parent, material, position, size) {
    const mesh = new THREE.Mesh(this.voxels.geometry, material); mesh.position.set(...position); mesh.scale.set(...size); parent.add(mesh); return mesh;
  }

  /** One reusable waypoint uses the shared city cube and no extra lights or physical occupancy. */
  createJobMarker() {
    const marker = new THREE.Group(); marker.name = 'city-job-waypoint'; marker.visible = false; this.scene.add(marker);
    const copper = this.material(0xe4a76d, { emissive: 0x9b542b, emissiveIntensity: .7 });
    const mint = this.material(0xa9ffe0, { emissive: 0x5cddad, emissiveIntensity: 1.8, toneMapped: false });
    const beam = this.material(0x8cffe0, { emissive: 0x5cddad, emissiveIntensity: 1,
      transparent: true, opacity: .18, depthWrite: false, toneMapped: false });
    for (const side of [-1, 1]) {
      this.block(marker, mint, [side * .8, .06, 0], [.12, .12, 1.72]);
      this.block(marker, mint, [0, .06, side * .8], [1.48, .12, .12]);
    }
    this.block(marker, beam, [0, 1.35, 0], [.22, 2.6, .22]);
    this.jobMarkerIcon = new THREE.Group(); marker.add(this.jobMarkerIcon);
    this.jobIcons = Object.fromEntries(['parcel', 'scrap', 'survey', 'mine'].map(id => {
      const icon = new THREE.Group(); icon.name = `city-job-${id}`; this.jobMarkerIcon.add(icon); return [id, icon];
    }));
    this.block(this.jobIcons.parcel, copper, [0, 0, 0], [.62, .5, .5]);
    this.block(this.jobIcons.parcel, mint, [0, .005, 0], [.1, .53, .53]);
    this.block(this.jobIcons.parcel, mint, [0, .005, 0], [.65, .1, .53]);
    for (let index = 0; index < 3; index++) {
      const part = this.block(this.jobIcons.scrap, index === 1 ? mint : copper,
        [index * .22 - .22, (index % 2) * .15 - .06, 0], [.22, .42, .24]);
      part.rotation.z = (index - 1) * .5;
    }
    this.block(this.jobIcons.survey, mint, [0, 0, 0], [.12, .72, .12]);
    this.block(this.jobIcons.survey, mint, [0, 0, 0], [.72, .12, .12]);
    this.block(this.jobIcons.survey, copper, [0, 0, 0], [.25, .25, .25]);
    this.block(this.jobIcons.mine, copper, [0, -.05, 0], [.56, .42, .5]);
    for (const [x, y, z] of [[-.19, .23, .05], [.12, .23, -.1], [.24, .04, .23]]) {
      this.block(this.jobIcons.mine, mint, [x, y, z], [.19, .22, .19]);
    }
    return marker;
  }

  updateJobMarker(target, driving = false) {
    const point = target?.point;
    this.jobMarker.visible = !driving && Boolean(point && Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z));
    if (!this.jobMarker.visible) return;
    this.jobMarker.position.set(point.x, point.y + .04, point.z);
    this.jobMarkerIcon.position.y = 1.7 + Math.sin(this.time * 3) * .1;
    this.jobMarkerIcon.rotation.y = this.time * .7;
    const kind = target.kind === 'mine' ? 'mine' : target.kind === 'scrap' || target.kind === 'cleanup' ? 'scrap'
      : target.kind === 'survey' || target.kind === 'inspect' || target.kind === 'compass' ? 'survey' : 'parcel';
    for (const name in this.jobIcons) this.jobIcons[name].visible = name === kind;
  }

  createTools() {
    const palette = { dark: this.material(0x293d3d), steel: this.material(0x8fa29f, { metalness: .7, roughness: .45 }),
      edge: this.material(0xc3cebf, { metalness: .75, roughness: .35 }), wood: this.material(0xb28a5c),
      copper: this.material(0xc9834f, { metalness: .7, roughness: .5 }),
      glove: this.material(0x906343), green: this.material(0x748e68), orange: this.material(0xca743c),
      signal: this.material(0xa4ecce, { emissive: 0x42c8b7, emissiveIntensity: .7 }),
      laser: this.material(0xe4ffff, { emissive: 0x49efff, emissiveIntensity: 3.2, toneMapped: false, metalness: 0, roughness: .2 }),
      halo: new THREE.MeshBasicMaterial({ color: 0x43eaff, transparent: true, opacity: .14, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false }) };
    this.materials.add(palette.halo);
    for (const [name, material] of Object.entries(palette)) material.name = `city-tool-${name}`;
    const { dark, steel, edge, wood, copper, glove, green, orange, signal, laser, halo } = palette;
    const tools = Object.fromEntries(['hammer', 'rocket', 'charge', 'sword', 'pickaxe'].map(id => {
      const group = new THREE.Group(); group.name = `city-held-${id}`; this.toolRoot.add(group); return [id, group];
    }));
    const parts = new Map(Object.keys(tools).map(id => [id, new Map()]));
    const add = (tool, name, material, position, size, rotation = [0, 0, 0]) => {
      const byMaterial = parts.get(tool);
      if (!byMaterial.has(material)) byMaterial.set(material, []);
      byMaterial.get(material).push({ name, position, size, rotation });
    };
    add('hammer', 'wooden-shaft', wood, [0, -.045, 0], [.054, .69, .054]);
    add('hammer', 'head-core', steel, [0, .34, 0], [.25, .145, .145]);
    add('hammer', 'head-collar', dark, [0, .34, 0], [.085, .165, .16]);
    add('hammer', 'shaft-ferrule', steel, [0, .235, 0], [.079, .13, .079]);
    add('hammer', 'top-wedge', edge, [0, .43, 0], [.034, .025, .035]);
    for (const side of [-1, 1]) {
      add('hammer', 'beveled-shoulder', steel, [side * .137, .34, 0], [.045, .12, .12]);
      add('hammer', 'striking-cap', edge, [side * .17, .34, 0], [.035, .158, .158]);
      add('hammer', 'striking-face', steel, [side * .195, .34, 0], [.015, .13, .13]);
      for (const z of [-.079, .079]) add('hammer', 'head-rivet', edge, [side * .078, .34, z], [.025, .026, .014]);
    }
    add('hammer', 'grip', glove, [0, -.26, 0], [.074, .29, .074]);
    for (let rib = 0; rib < 8; rib++) add('hammer', 'grip-rib', dark, [0, -.38 + rib * .036, 0], [.086, .013, .086]);
    add('hammer', 'butt-cap', steel, [0, -.422, 0], [.087, .035, .087]);

    add('pickaxe', 'wooden-shaft', wood, [0, -.015, 0], [.065, .76, .065]);
    add('pickaxe', 'forged-eye', copper, [0, .35, 0], [.125, .17, .14]);
    add('pickaxe', 'shaft-ferrule', steel, [0, .23, 0], [.088, .12, .088]);
    add('pickaxe', 'grip', glove, [0, -.26, 0], [.08, .28, .08]);
    for (let rib = 0; rib < 8; rib++) add('pickaxe', 'grip-rib', dark, [0, -.375 + rib * .034, 0], [.09, .013, .09]);
    add('pickaxe', 'butt-cap', copper, [0, -.414, 0], [.095, .035, .095]);
    for (const side of [-1, 1]) for (let step = 0; step < 5; step++) {
      const taper = 1 - step * .14;
      add('pickaxe', step === 4 ? 'hardened-point' : 'tapered-forged-head', step < 2 ? copper : steel,
        [side * (.1 + step * .065), .35 - step * step * .007, 0], [.085, .13 * taper, .13 * taper], [0, 0, -side * step * .11]);
    }

    add('rocket', 'launcher-body', green, [0, .025, -.08], [.23, .235, .86]);
    add('rocket', 'top-rail', dark, [0, .16, -.09], [.135, .035, .66]);
    add('rocket', 'muzzle-lip', steel, [0, .025, -.515], [.275, .275, .045]);
    add('rocket', 'muzzle-opening', dark, [0, .025, -.542], [.205, .205, .015]);
    add('rocket', 'rear-cap', steel, [0, .025, .365], [.28, .28, .075]);
    for (const z of [-.34, .23]) for (const side of [-1, 1]) {
      add('rocket', 'barrel-band-side', steel, [side * .127, .025, z], [.025, .25, .045]);
      add('rocket', 'barrel-band-cross', steel, [0, .025 + side * .127, z], [.23, .025, .045]);
      add('rocket', 'band-fastener', edge, [side * .145, .07, z], [.015, .035, .024]);
    }
    for (const side of [-1, 1]) {
      add('rocket', 'side-panel', green, [side * .126, .025, -.08], [.025, .11, .38]);
      add('rocket', 'rear-sight-ear', dark, [side * .053, .24, .1], [.022, .105, .055]);
    }
    add('rocket', 'rear-sight-bridge', edge, [0, .295, .1], [.125, .02, .055]);
    add('rocket', 'front-sight', dark, [0, .23, -.33], [.024, .12, .025]);
    add('rocket', 'pistol-grip', glove, [0, -.18, .16], [.08, .235, .105]);
    for (let rib = 0; rib < 4; rib++) add('rocket', 'pistol-grip-rib', dark, [0, -.1 - rib * .045, .16], [.089, .012, .112]);
    add('rocket', 'trigger', steel, [0, -.135, .045], [.022, .07, .018], [-.3, 0, 0]);
    add('rocket', 'trigger-guard-front', dark, [0, -.16, -.015], [.035, .115, .025]);
    add('rocket', 'trigger-guard-bottom', dark, [0, -.215, .047], [.035, .025, .145]);

    add('charge', 'remote-case', orange, [0, .015, 0], [.225, .31, .14]);
    add('charge', 'remote-face', dark, [0, .025, .077], [.195, .265, .018]);
    add('charge', 'screen-bezel', steel, [0, .075, .09], [.145, .082, .016]);
    add('charge', 'status-display', signal, [0, .075, .101], [.115, .05, .01]);
    add('charge', 'detonator-button', orange, [0, .19, 0], [.047, .035, .047]);
    for (const side of [-1, 1]) for (const y of [-.13, .16]) add('charge', 'case-bumper', dark, [side * .096, y, 0], [.035, .035, .16]);
    for (const x of [-.052, 0, .052]) for (const y of [-.015, -.068]) add('charge', 'keypad-button', orange, [x, y, .096], [.028, .023, .017]);
    add('charge', 'wire-socket', steel, [.075, .185, -.01], [.045, .035, .045]);
    add('charge', 'wire-upright', dark, [.075, .255, -.01], [.021, .12, .021]);
    add('charge', 'wire-bend', dark, [.104, .32, -.01], [.075, .021, .021], [0, 0, .22]);
    add('charge', 'wire-tip', orange, [.144, .296, -.01], [.021, .065, .021]);

    add('sword', 'hilt-core', steel, [0, -.125, 0], [.065, .35, .065]);
    add('sword', 'pommel', steel, [0, -.315, 0], [.095, .045, .095]);
    for (let rib = 0; rib < 9; rib++) add('sword', 'grip-rib', dark, [0, -.275 + rib * .032, 0], [.082, .014, .082]);
    add('sword', 'guard', steel, [0, .065, 0], [.25, .035, .105]);
    for (const side of [-1, 1]) {
      add('sword', 'guard-tip', dark, [side * .119, .085, 0], [.025, .055, .115]);
      add('sword', 'emitter-prong', steel, [side * .045, .135, 0], [.025, .105, .08]);
    }
    add('sword', 'emitter-collar', dark, [0, .107, 0], [.11, .055, .105]);
    add('sword', 'power-indicator', laser, [0, -.05, .047], [.025, .06, .012]);
    add('sword', 'laser-blade', laser, [0, .51, 0], [.034, .72, .028]);
    add('sword', 'laser-tip', laser, [0, .88, 0], [.022, .02, .02]);
    add('sword', 'blade-halo', halo, [0, .51, 0], [.085, .765, .075]);

    this.toolBatches = new Set(); const pose = new THREE.Object3D();
    for (const [id, group] of Object.entries(tools)) {
      add(id, 'gloved-hand', glove, [0, -.29, .045], [.14, .15, .14]);
      for (let finger = 0; finger < 4; finger++) add(id, 'glove-knuckle', glove, [-.051 + finger * .034, -.267, .119], [.028, .067, .024]);
      add(id, 'sleeve-cuff', dark, [.012, -.385, .1], [.17, .065, .18]);
      add(id, 'sleeve', green, [.015, -.5, .13], [.18, .2, .2]);
      for (const [material, records] of parts.get(id)) {
        const mesh = new THREE.InstancedMesh(this.voxels.geometry, material, records.length);
        mesh.name = `${group.name}-${material.name}`; mesh.userData.partNames = records.map(record => record.name);
        records.forEach((record, index) => {
          pose.position.set(...record.position); pose.scale.set(...record.size); pose.rotation.set(...record.rotation); pose.updateMatrix();
          mesh.setMatrixAt(index, pose.matrix);
        });
        mesh.instanceMatrix.needsUpdate = true; group.add(mesh); this.toolBatches.add(mesh);
      }
    }
    return tools;
  }

  createEffects() {
    const geometry = new THREE.IcosahedronGeometry(1, 1); this.geometries.add(geometry);
    const effects = Array.from({ length: CITY_RENDER_LIMITS.effects }, () => {
      const coreMaterial = new THREE.MeshBasicMaterial({ color: 0xffd697, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const dustMaterial = new THREE.MeshBasicMaterial({ color: 0xaf9074, transparent: true, depthWrite: false });
      this.materials.add(coreMaterial); this.materials.add(dustMaterial);
      const core = new THREE.Mesh(geometry, coreMaterial), dust = new THREE.Mesh(geometry, dustMaterial);
      core.visible = dust.visible = false; this.scene.add(core, dust); return { core, dust };
    });
    this.flash = new THREE.PointLight(0xffae5d, 0, 25, 2); this.scene.add(this.flash);
    return effects;
  }

  createRain() {
    const positions = new Float32Array(CITY_RENDER_LIMITS.rain * 6), geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.LineBasicMaterial({ color: 0xd8ecea, transparent: true, opacity: .21, depthWrite: false });
    this.geometries.add(geometry); this.materials.add(material);
    const rain = new THREE.LineSegments(geometry, material); rain.frustumCulled = false; this.scene.add(rain); return rain;
  }

  resize(width, height, dpr = 1) {
    if (![width, height, dpr].every(Number.isFinite) || width <= 0 || height <= 0 || dpr <= 0) {
      throw new RangeError('City renderer dimensions and pixel ratio must be positive finite numbers.');
    }
    const ratio = Math.min(dpr, 1.35, 1600 / width, 1050 / height);
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(width, height, false);
    this.camera.aspect = this.toolCamera.aspect = width / height;
    this.camera.updateProjectionMatrix(); this.toolCamera.updateProjectionMatrix();
  }

  updateInstances(mesh, entries, { debris = false, size = .2 } = {}) {
    const count = Math.min(mesh.instanceMatrix.count, entries.length);
    for (let index = 0; index < count; index++) {
      const entry = entries[entries.length - count + index], scale = finite(entry.size, size);
      this.object.position.set(entry.x, entry.y, entry.z);
      this.object.rotation.set(finite(entry.rx), finite(entry.ry), finite(entry.rz));
      this.object.scale.setScalar(debris && entry.life < .35 ? scale * Math.max(.05, entry.life / .35) : scale);
      this.object.updateMatrix(); mesh.setMatrixAt(index, this.object.matrix);
      if (debris) mesh.setColorAt(index, this.color.setHex(entry.color ?? 0xb28b6e));
    }
    mesh.count = count; mesh.visible = count > 0; mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  updateEffects(entries) {
    const visible = entries.filter(effect => effect.kind === 'blast' && effect.life > 0).slice(-CITY_RENDER_LIMITS.effects);
    this.flash.intensity = 0;
    this.effects.forEach(({ core, dust }, index) => {
      const effect = visible[index]; core.visible = dust.visible = Boolean(effect);
      if (!effect) return;
      const remaining = clamp(effect.life / Math.max(.01, finite(effect.maxLife, 1)), 0, 1), age = 1 - remaining;
      core.position.set(effect.x, effect.y, effect.z); dust.position.copy(core.position);
      core.scale.setScalar(Math.max(.05, effect.radius * (.2 + age * .65)));
      core.material.opacity = Math.max(0, 1 - age * 3) * .85;
      dust.scale.set(effect.radius * (.35 + age), effect.radius * (.3 + age * .7), effect.radius * (.35 + age));
      dust.material.opacity = remaining * .18;
      if (remaining > .7) { this.flash.position.copy(core.position); this.flash.intensity = Math.max(this.flash.intensity, 35 * remaining); }
    });
  }

  /** One bounded cube batch animates the whole horde; dead actors leave no retained visual body. */
  updateZombies(entries = []) {
    let count = 0, actors = 0;
    const part = (x, y, z, width, height, depth, color, angle = 0) => {
      this.object.position.set(x, y, z); this.object.scale.set(width, height, depth);
      this.object.rotation.set(angle, 0, 0); this.object.updateMatrix();
      this.matrix.multiplyMatrices(this.zombiePose, this.object.matrix);
      this.zombies.setMatrixAt(count, this.matrix); this.zombies.setColorAt(count, this.color.setHex(color)); count++;
    };
    for (const enemy of entries) {
      if (actors >= CITY_RENDER_LIMITS.zombies) break;
      if (enemy.active === false || !(enemy.hp > 0)) continue;
      if (![enemy.x, enemy.y, enemy.z].every(Number.isFinite)) throw new TypeError('City zombies require finite world positions.');
      const phase = finite(enemy.phase, this.time * 5), walk = Math.sin(phase), attack = clamp(finite(enemy.attack), 0, 1);
      const bob = Math.abs(walk) * .015;
      this.zombiePose.makeRotationY(finite(enemy.yaw)).setPosition(enemy.x, enemy.y, enemy.z);
      part(0, 1.075 + bob, 0, .43, .47, .27, 0x426c68);
      part(0, .82 + bob, .005, .4, .11, .26, 0x354e49);
      part(-.11, 1.12 + bob, -.145, .09, .16, .025, 0x8e9b64);
      part(0, 1.375 + bob, 0, .17, .13, .18, 0x76985b);
      part(0, 1.61 + bob, 0, .35, .37, .31, 0x81a565);
      part(0, 1.443 + bob, -.005, .29, .085, .32, 0x6d8d51);
      part(0, 1.775 + bob, 0, .37, .065, .32, 0x4a6b45);
      for (const side of [-1, 1]) part(side * .081, 1.65 + bob, -.164, .065, .06, .018, 0xd7d99b);
      part(0, 1.52 + bob, -.167, .15, .043, .02, 0x334539);
      for (const side of [-1, 1]) {
        const arm = .12 + side * walk * .24 + attack * 1.25, forearm = arm + .15;
        const shoulderY = 1.265 + bob, elbowY = shoulderY - Math.cos(arm) * .29, elbowZ = -Math.sin(arm) * .29;
        part(side * .285, shoulderY - Math.cos(arm) * .145, -Math.sin(arm) * .145, .145, .29, .17, 0x426c68, arm);
        part(side * .285, elbowY - Math.cos(forearm) * .135, elbowZ - Math.sin(forearm) * .135, .12, .27, .14, 0x789957, forearm);
        part(side * .285, elbowY - Math.cos(forearm) * .31, elbowZ - Math.sin(forearm) * .31, .135, .13, .15, 0x8aab69, forearm);
        const leg = side * walk * .43, kneeY = .82 - Math.cos(leg) * .34, kneeZ = -Math.sin(leg) * .34;
        part(side * .115, .82 - Math.cos(leg) * .17, -Math.sin(leg) * .17, .16, .34, .19, 0x605d4b, leg);
        part(side * .115, kneeY - Math.cos(leg) * .16, kneeZ - Math.sin(leg) * .16, .15, .32, .18, 0x494c41, leg);
        part(side * .115, kneeY - Math.cos(leg) * .32 - .07, kneeZ - Math.sin(leg) * .32 - .04, .18, .12, .27, 0x2d3e37, leg);
      }
      actors++;
    }
    this.zombies.count = count; this.zombies.visible = count > 0; this.zombies.userData.actors = actors;
    this.zombies.instanceMatrix.needsUpdate = true;
    if (this.zombies.instanceColor) this.zombies.instanceColor.needsUpdate = true;
  }

  /** Human computer users have distinct seated, angry, lifting and celebratory silhouettes. */
  updateResidents(entries = []) {
    let count = 0, actors = 0;
    const part = (x, y, z, width, height, depth, color, angle = 0) => {
      this.object.position.set(x, y, z); this.object.scale.set(width, height, depth);
      this.object.rotation.set(angle, 0, 0, 'XYZ'); this.object.updateMatrix();
      this.matrix.multiplyMatrices(this.residentPose, this.object.matrix);
      this.residentMesh.setMatrixAt(count, this.matrix); this.residentMesh.setColorAt(count, this.color.setHex(color)); count++;
    };
    for (const resident of entries) {
      if (actors >= CITY_RENDER_LIMITS.residents) break;
      if (resident.active === false || !(resident.hp > 0)) continue;
      if (![resident.x, resident.y, resident.z].every(Number.isFinite)) throw new TypeError('City residents require finite world positions.');
      const state = resident.state, seated = state === 'seated', dancing = state === 'dance';
      const phase = finite(resident.phase) + this.time * (dancing ? 6 : 0), wave = Math.sin(phase);
      const bob = dancing ? Math.abs(wave) * .1 : seated ? 0 : Math.abs(wave) * .012;
      const lean = state === 'throw' ? -.24 : state === 'dodge' ? -.14 : 0;
      const roll = dancing ? wave * .16 : state === 'dodge' ? .26 : 0;
      this.object.position.set(resident.x, resident.y + bob, resident.z);
      this.object.rotation.set(lean, finite(resident.yaw), roll, 'YXZ'); this.object.scale.setScalar(1); this.object.updateMatrix();
      this.residentPose.copy(this.object.matrix);
      const tone = Math.abs(Math.floor(finite(resident.id, actors))) % 3;
      const skin = [0xe1b18b, 0xc28b64, 0x976849][tone], shirt = [0x537b95, 0x9a625d, 0xb69b62][tone];
      const hip = seated ? .66 : .82, torso = seated ? .96 : 1.075, shoulder = seated ? 1.15 : 1.265;
      const head = seated ? 1.465 : 1.61;
      part(0, torso, 0, .42, .47, .27, shirt);
      part(0, hip, .005, .39, .13, .26, 0x35485b);
      part(-.1, torso + .07, -.144, .075, .13, .02, 0xd5cfb5);
      part(0, head - .235, 0, .17, .13, .18, skin);
      part(0, head, 0, .34, .34, .3, skin);
      part(0, head + .15, .005, .36, .105, .32, tone === 2 ? 0x292c2e : 0x514035);
      part(0, head - .015, -.169, .055, .075, .055, skin);
      for (const side of [-1, 1]) part(side * .075, head + .035, -.156, .07, .036, .015, 0xe9e5d7);
      for (const side of [-1, 1]) part(side * .075, head + .035, -.168, .025, .031, .016, 0x2d3539);
      part(0, head - .09, -.157, .11, .025, .015, state === 'angry' ? 0x6a3831 : 0x8e5e48);
      for (const side of [-1, 1]) {
        const arm = seated ? 1.05 + Math.sin(this.time * 9 + side) * .025 : state === 'lift' ? 2.95
          : state === 'angry' ? 2.05 : state === 'throw' ? 1.4 : dancing ? 2.2 + side * wave * .7 : side * wave * .3;
        const forearm = seated ? 1.4 : state === 'angry' ? 2.6 : arm + .12;
        const elbowY = shoulder - Math.cos(arm) * .29, elbowZ = -Math.sin(arm) * .29;
        part(side * .28, shoulder - Math.cos(arm) * .145, -Math.sin(arm) * .145, .14, .29, .17, shirt, arm);
        part(side * .28, elbowY - Math.cos(forearm) * .135, elbowZ - Math.sin(forearm) * .135, .12, .27, .14, skin, forearm);
        part(side * .28, elbowY - Math.cos(forearm) * .31, elbowZ - Math.sin(forearm) * .31, .135, .13, .15, skin, forearm);
        const thigh = seated ? Math.PI / 2 : side * wave * (dancing ? .55 : .4), shin = seated ? 0 : thigh, lower = seated ? .52 : .32;
        const kneeY = hip - Math.cos(thigh) * .34, kneeZ = -Math.sin(thigh) * .34;
        part(side * .115, hip - Math.cos(thigh) * .17, -Math.sin(thigh) * .17, .16, .34, .19, 0x40546a, thigh);
        part(side * .115, kneeY - Math.cos(shin) * lower / 2, kneeZ - Math.sin(shin) * lower / 2, .15, lower, .18, 0x35485b, shin);
        part(side * .115, kneeY - Math.cos(shin) * lower - .07, kneeZ - Math.sin(shin) * lower - .04, .18, .12, .27, 0x303535, shin);
      }
      actors++;
    }
    this.residentMesh.count = count; this.residentMesh.visible = count > 0; this.residentMesh.userData.actors = actors;
    this.residentMesh.instanceMatrix.needsUpdate = true;
    if (this.residentMesh.instanceColor) this.residentMesh.instanceColor.needsUpdate = true;
  }

  /** Ribbed biological shells use visible blocks at every independently bending section pose. */
  updateEarthworms(entries = []) {
    let count = 0, actors = 0;
    for (const worm of entries) {
      if (actors >= CITY_RENDER_LIMITS.worms) break;
      if (worm.active === false || !(worm.hp > 0)) continue;
      const segments = (worm.segments || []).slice(0, CITY_RENDER_LIMITS.wormSegments);
      for (let index = 0; index < segments.length; index++) {
        const segment = segments[index];
        if (![segment.x, segment.y, segment.z, segment.radius].every(Number.isFinite) || segment.radius <= 0) {
          throw new TypeError('City earthworms require finite segment poses and positive radii.');
        }
        const head = index === 0, band = index >= 6 && index <= 8;
        const radius = segment.radius * (.985 + Math.sin(finite(worm.phase) - index * .65) * .015);
        this.object.position.set(segment.x, segment.y, segment.z); this.object.scale.setScalar(1);
        this.object.rotation.set(finite(segment.pitch), finite(segment.yaw), 0, 'YXZ'); this.object.updateMatrix(); this.wormPose.copy(this.object.matrix);
        const profile = wormProfile(head, worm.mouth, index === segments.length - 1);
        const alarm = head && worm.hostile ? HUNTER_MOUTH_COLORS[worm.alertState] : null;
        const pulse = Math.sin(this.time * 10 + finite(worm.phase)) >= 0 ? 0 : 1;
        for (const cell of profile) {
          const axial = head ? radius : 1;
          this.object.position.set(cell.x * radius, cell.y * radius, cell.z * axial);
          this.object.scale.set(cell.width * radius, cell.width * radius, cell.depth * axial);
          this.object.rotation.set(0, 0, 0, 'XYZ'); this.object.updateMatrix(); this.matrix.multiplyMatrices(this.wormPose, this.object.matrix);
          const palette = cell.role === 'mouth' || cell.role === 'throat' || cell.role === 'lip' ? WORM_COLORS[cell.role]
            : band ? WORM_COLORS.band : WORM_COLORS[cell.role];
          const color = alarm && (cell.role === 'mouth' || cell.role === 'throat' || cell.role === 'lip')
            ? alarm[pulse] : palette[Math.abs(cell.shade) % palette.length];
          this.earthworms.setMatrixAt(count, this.matrix); this.earthworms.setColorAt(count, this.color.setHex(color)); count++;
        }
      }
      actors++;
    }
    this.earthworms.count = count; this.earthworms.visible = count > 0; this.earthworms.userData.actors = actors;
    this.earthworms.instanceMatrix.needsUpdate = true;
    if (this.earthworms.instanceColor) this.earthworms.instanceColor.needsUpdate = true;
  }

  updateCaveLighting(world) {
    if (this.caveLightWorld !== world || this.caveLightGeneration !== world.generation) {
      const cave = world.caves;
      const positions = [...(cave?.entrances || []).map(at => ({ x: at.x, y: at.y + .8, z: at.z })),
        ...(cave?.lights || (cave?.chambers || []).map(at => ({ x: at.x, y: at.y + 2.6, z: at.z })))];
      this.caveLights.forEach((light, index) => {
        const at = positions[index]; light.intensity = at ? 9 : 0;
        if (at) light.position.set(at.x, at.y, at.z);
      });
      this.caveLightWorld = world; this.caveLightGeneration = world.generation;
    }
    const depth = world.caves ? clamp((-.5 - this.camera.position.y) / 2.5, 0, 1) : 0;
    this.skyLight.intensity = 2.4 + (.14 - 2.4) * depth;
    this.sun.intensity = 3.2 + (.06 - 3.2) * depth; this.fillLight.intensity = .65 + (.04 - .65) * depth;
    this.scene.background.lerpColors(this.surfaceSky, this.caveSky, depth); this.scene.fog.color.copy(this.scene.background);
    this.scene.fog.near = 52 + (5 - 52) * depth; this.scene.fog.far = 124 + (32 - 124) * depth;
    this.headlamp.intensity = 65 * depth; this.headlamp.position.copy(this.camera.position);
    const aim = this.camera.getWorldDirection(new THREE.Vector3());
    this.headlamp.target.position.copy(this.camera.position).addScaledVector(aim, 10);
    this.rain.visible = depth < .05;
  }

  /** The controller's ray and the camera use the same yaw-zero, negative-Z convention. */
  getDirection() { return this.camera.getWorldDirection(new THREE.Vector3()); }

  updateHeldTool(player, driving = false) {
    this.toolRoot.visible = !driving && Boolean(this.tools[player.tool]);
    for (const [id, tool] of Object.entries(this.tools)) tool.visible = !driving && id === player.tool;
    const action = clamp(finite(player.action), 0, 1), bob = finite(player.speed) > .05 ? Math.sin(this.time * 10) * .014 : 0;
    const sword = player.tool === 'sword', energy = Math.sin(action * Math.PI);
    if (sword) {
      const progress = 1 - action;
      const arc = !action ? .35 : progress < .62 ? -1.05 + clamp((progress - .03) / .58, 0, 1) * 2.15
        : 1.1 + (.35 - 1.1) * clamp((progress - .62) / .38, 0, 1);
      this.toolRoot.position.set(.29 - energy * .26, -.4 + bob + energy * .06, -.84 - energy * .08);
      this.toolRoot.rotation.set(-.12, -.16 + energy * .2, arc);
    } else if (player.tool === 'pickaxe') {
      this.toolRoot.position.set(.38 - energy * .08, -.34 + bob + energy * .05, -.74 - energy * .18);
      this.toolRoot.rotation.set(-.15 - energy * 1.35, -.14, -.24 - energy * .16);
    } else {
      this.toolRoot.position.set(.4, -.35 + bob, -.72 + (player.tool === 'rocket' ? action * .16 : 0));
      this.toolRoot.rotation.set(player.tool === 'hammer' ? -.2 - energy * 1.3 : -.08, -.12, -.18 + action * .16);
    }
    if (this.swordLight) this.swordLight.intensity = sword && !driving ? 1.5 + energy * .7 : 0;
  }

  updateCamera(state, delta = 0) {
    const player = state.player, section = state.driving?.section, world = state.world || this.world;
    if (!section) {
      this.drivingCameraId = null;
      this.camera.position.set(player.x, player.y + 1.65, player.z);
      this.camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
      return;
    }
    const pivot = section.pivot || { x: 0, y: 0, z: 0 };
    const focus = bodyPoint(section, { x: pivot.x, y: pivot.y + 1, z: pivot.z });
    const distance = 6.3 + Math.min(.8, Math.abs(finite(state.driving.speed)) * .025);
    const elevation = clamp(.35 - player.pitch, .12, 1.1), horizontal = Math.cos(elevation) * distance;
    this.chaseTarget ||= new THREE.Vector3(); this.chaseDesired ||= new THREE.Vector3(); this.chaseRay ||= new THREE.Vector3();
    this.chaseTarget.set(focus.x, focus.y, focus.z);
    this.chaseDesired.set(focus.x + Math.sin(player.yaw) * horizontal, focus.y + Math.sin(elevation) * distance,
      focus.z + Math.cos(player.yaw) * horizontal);
    if (this.drivingCameraId !== section.id || this.cameraGeneration !== world?.generation) this.camera.position.copy(this.chaseDesired);
    else this.camera.position.lerp(this.chaseDesired, 1 - Math.exp(-10 * clamp(finite(delta), 0, .05)));
    this.drivingCameraId = section.id; this.cameraGeneration = world?.generation;
    this.chaseRay.copy(this.camera.position).sub(this.chaseTarget);
    const range = this.chaseRay.length();
    if (range > .001 && typeof world?.raycast === 'function') {
      this.chaseRay.divideScalar(range);
      const hit = world.raycast(focus, this.chaseRay, range, { ignoreSection: section });
      if (hit && hit.distance < range) this.camera.position.copy(this.chaseTarget).addScaledVector(this.chaseRay, Math.max(.2, hit.distance - .3));
    }
    this.camera.lookAt(this.chaseTarget);
  }

  render(state, delta = 0) {
    if (this.disposed) return;
    const player = state?.player;
    if (!player || ![player.x, player.y, player.z, player.yaw, player.pitch].every(Number.isFinite)) {
      throw new TypeError('CityRenderer requires a finite first-person player pose.');
    }
    this.time = finite(state.time, this.time + clamp(finite(delta), 0, .05));
    const world = state.world || this.world, changed = this.voxels.sync(world); this.world = world;
    this.renderer.shadowMap.needsUpdate ||= changed;
    this.updateCamera(state, delta);
    this.updateCaveLighting(world);
    this.updateInstances(this.debris, world.debris || [], { debris: true });
    this.updateInstances(this.rockets, state.rockets || []); this.updateInstances(this.charges, state.charges || [], { size: .28 });
    this.updateEffects(world.effects || []);
    this.updateZombies(state.zombies || []);
    this.updateResidents(state.residents || []);
    this.updateEarthworms(state.worms || []);
    this.updateJobMarker(state.jobTarget, Boolean(state.driving));
    const positions = this.rain.geometry.attributes.position.array;
    for (let index = 0; index < CITY_RENDER_LIMITS.rain; index++) {
      const x = player.x + (hash(index + 1) - .5) * 90, z = player.z + (hash(index + 801) - .5) * 90;
      const y = 2 + ((hash(index + 1701) * 44 - this.time * 17) % 44 + 44) % 44, at = index * 6;
      positions.set([x, y, z, x - .12, y - .85, z + .035], at);
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
    this.updateHeldTool(player, Boolean(state.driving));
    this.renderer.autoClear = true; this.renderer.render(this.scene, this.camera);
    if (this.toolRoot.visible) { this.renderer.autoClear = false; this.renderer.clearDepth(); this.renderer.render(this.toolScene, this.toolCamera); }
    this.renderer.autoClear = true;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const mesh of [this.debris, this.rockets, this.charges, this.zombies, this.residentMesh, this.earthworms]) mesh.dispose();
    for (const mesh of this.toolBatches) mesh.dispose();
    this.voxels.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.sun.shadow.dispose();
    this.headlamp.shadow.dispose();
    this.renderer.dispose(); this.scene.clear(); this.toolScene.clear();
  }
}
