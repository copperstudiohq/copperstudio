/** Metre-scale energy blade. A swing cuts a narrow diagonal plane at the first aimed surface. */
export const CITY_LASER_SWORD = Object.freeze({ reach: 4.8, slashLength: 2.2, width: .1, penetration: .4 });
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const finitePoint = point => point && ['x', 'y', 'z'].every(axis => Number.isFinite(point[axis]));

export function createLaserSwordCut(point, direction, cellSize = .2) {
  if (!finitePoint(point) || !finitePoint(direction) || !Number.isFinite(cellSize) || cellSize <= 0) {
    throw new TypeError('Laser sword cuts need finite points and a positive voxel size.');
  }
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (length < 1e-10) throw new RangeError('Laser sword direction must be nonzero.');
  const forward = { x: direction.x / length, y: direction.y / length, z: direction.z / length };
  const horizontal = Math.hypot(forward.x, forward.z);
  const right = horizontal > 1e-8 ? { x: -forward.z / horizontal, y: 0, z: forward.x / horizontal } : { x: 1, y: 0, z: 0 };
  const up = cross(right, forward), diagonal = Math.SQRT1_2;
  const tangent = { x: (right.x - up.x) * diagonal, y: (right.y - up.y) * diagonal, z: (right.z - up.z) * diagonal };
  const normal = cross(forward, tangent), front = .04;
  const center = { x: point.x + forward.x * (CITY_LASER_SWORD.penetration - front) / 2,
    y: point.y + forward.y * (CITY_LASER_SWORD.penetration - front) / 2,
    z: point.z + forward.z * (CITY_LASER_SWORD.penetration - front) / 2 };
  const axes = [tangent, normal, forward];
  const extents = [CITY_LASER_SWORD.slashLength / 2, CITY_LASER_SWORD.width / 2, (CITY_LASER_SWORD.penetration + front) / 2];
  return { center, axes, extents, radius: Math.hypot(...extents) + cellSize * Math.sqrt(3) / 2 };
}

/** OBB/OBB separating axes keep the actual blade thin even when a voxel belongs to rotated rubble. */
export function laserSwordIntersects(cut, point, size, basis = IDENTITY) {
  const offset = { x: point.x - cut.center.x, y: point.y - cut.center.y, z: point.z - cut.center.z }, half = size / 2;
  const cubeAxes = [{ x: basis[0], y: basis[3], z: basis[6] }, { x: basis[1], y: basis[4], z: basis[7] }, { x: basis[2], y: basis[5], z: basis[8] }];
  const separated = axis => {
    if (dot(axis, axis) < 1e-14) return false;
    const blade = cut.extents.reduce((sum, extent, index) => sum + extent * Math.abs(dot(axis, cut.axes[index])), 0);
    const voxel = half * cubeAxes.reduce((sum, cubeAxis) => sum + Math.abs(dot(axis, cubeAxis)), 0);
    return Math.abs(dot(offset, axis)) > blade + voxel + 1e-8;
  };
  for (const axis of cut.axes) if (separated(axis)) return false;
  for (const axis of cubeAxes) if (separated(axis)) return false;
  for (const bladeAxis of cut.axes) for (const cubeAxis of cubeAxes) if (separated(cross(bladeAxis, cubeAxis))) return false;
  return true;
}
