/** Build an open, voxel-cuttable circular saw around an existing drill coupling. */
export function addHoundSawRing(parent, box, prefix, { radius, depth, width, coupling, z = 0 }) {
  if (!(radius > 0 && depth > 0 && width > 0) || !coupling?.uuid) throw new TypeError('A hound saw needs positive dimensions and a physical coupling.');
  const rim = [], teeth = [], glow = [], spokes = [];
  const metadata = { weaponId: 'drill', rigParent: coupling.uuid };
  for (let index = 0; index < 4; index++) {
    const angle = index * Math.PI / 2;
    const part = box(parent, `${prefix}-saw-spoke`, 'dark', [Math.cos(angle) * radius * .45, Math.sin(angle) * radius * .45, z],
      [radius * .9, width * .75, depth], 'arm', metadata);
    part.rotation.z = angle; spokes.push(part);
  }
  for (let index = 0; index < 24; index++) {
    const angle = index * Math.PI / 12, x = Math.cos(angle), y = Math.sin(angle);
    const arc = box(parent, `${prefix}-saw-rim`, 'steel', [x * radius, y * radius, z],
      [width, radius * .31, depth], 'arm', metadata);
    arc.rotation.z = angle; rim.push(arc);
    const light = box(parent, `${prefix}-saw-energy-rim`, 'cyan', [x * (radius - width * .63), y * (radius - width * .63), z + depth * .53],
      [width * .42, radius * .29, depth * .38], 'arm', { ...metadata, rigParent: arc.uuid, surfaceDetail: true, detailPriority: 8 });
    light.rotation.z = angle; glow.push(light);
    if (index % 2 === 0) {
      const tooth = box(parent, `${prefix}-saw-tooth`, 'edge', [x * (radius + width * .68), y * (radius + width * .68), z],
        [width * 1.4, radius * .2, depth * 1.12], 'arm', { ...metadata, rigParent: arc.uuid });
      tooth.rotation.z = angle + .24; teeth.push(tooth);
    }
  }
  return { rim, teeth, glow, spokes, radius };
}

/** Re-time surviving legs into a slower crawl without pretending a missing foot supports weight. */
export function houndSupportGait(legs, motion = {}, stride, stance) {
  const known = legs.filter(leg => motion.structureState?.[leg.userData.supportId]?.remaining === 0);
  const requested = Number.isFinite(motion.legsLost) ? Math.max(0, Math.min(4, Math.floor(motion.legsLost))) : 0;
  const lost = Math.max(known.length, requested);
  const alive = legs.filter(leg => !known.includes(leg));
  const count = 4 - lost, ratio = [0, .4, .6, .8, 1][count];
  return { count, stride: stride * ratio, stance: count === 4 ? stance : count === 3 ? .8 : count === 2 ? .85 : .92,
    lift: count / 4, offset: leg => count === 4 ? leg.userData.gaitOffset : Math.max(0, alive.indexOf(leg)) / Math.max(1, alive.length),
    supported: leg => count > 0 && !known.includes(leg) };
}
