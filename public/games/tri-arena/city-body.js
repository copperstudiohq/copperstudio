/** Rigid voxel transforms shared by physics, vehicle controls and rendering. Euler order matches THREE.XYZ. */
const cache = new WeakMap();
const finite = value => Number.isFinite(value) ? value : 0;

export function bodyBasis(body) {
  const x = finite(body?.rotation?.x), y = finite(body?.rotation?.y), z = finite(body?.rotation?.z);
  const old = body && cache.get(body);
  if (old && old.x === x && old.y === y && old.z === z) return old.matrix;
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  const matrix = [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c,
    b * f - a * e * d, b * e + a * f * d, a * c];
  if (body && typeof body === 'object') cache.set(body, { x, y, z, matrix });
  return matrix;
}

function vector(point) {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z)) {
    throw new TypeError('City body transforms require a finite x, y and z vector.');
  }
}

export function bodyDirection(body, direction, out = {}) {
  vector(direction); const m = bodyBasis(body), { x, y, z } = direction;
  out.x = m[0] * x + m[1] * y + m[2] * z;
  out.y = m[3] * x + m[4] * y + m[5] * z;
  out.z = m[6] * x + m[7] * y + m[8] * z; return out;
}

export function bodyLocalDirection(body, direction, out = {}) {
  vector(direction); const m = bodyBasis(body), { x, y, z } = direction;
  out.x = m[0] * x + m[3] * y + m[6] * z;
  out.y = m[1] * x + m[4] * y + m[7] * z;
  out.z = m[2] * x + m[5] * y + m[8] * z; return out;
}

export function bodyPoint(body, point, out = {}) {
  vector(point); const p = body?.pivot ?? {}, offset = body?.offset ?? {};
  const x = point.x - finite(p.x), y = point.y - finite(p.y), z = point.z - finite(p.z), m = bodyBasis(body);
  out.x = finite(p.x) + finite(offset.x) + m[0] * x + m[1] * y + m[2] * z;
  out.y = finite(p.y) + finite(offset.y) + m[3] * x + m[4] * y + m[5] * z;
  out.z = finite(p.z) + finite(offset.z) + m[6] * x + m[7] * y + m[8] * z; return out;
}

export function bodyLocalPoint(body, point, out = {}) {
  vector(point); const p = body?.pivot ?? {}, offset = body?.offset ?? {};
  const x = point.x - finite(p.x) - finite(offset.x), y = point.y - finite(p.y) - finite(offset.y), z = point.z - finite(p.z) - finite(offset.z);
  const m = bodyBasis(body);
  out.x = finite(p.x) + m[0] * x + m[3] * y + m[6] * z;
  out.y = finite(p.y) + m[1] * x + m[4] * y + m[7] * z;
  out.z = finite(p.z) + m[2] * x + m[5] * y + m[8] * z; return out;
}

/** Rotate eight cached local AABB corners rather than rescanning every pixel each frame. */
export function bodyBounds(body, bounds = body.localBounds, out = {}) {
  out.minX = out.minY = out.minZ = Infinity; out.maxX = out.maxY = out.maxZ = -Infinity;
  const at = {};
  for (const x of [bounds.minX, bounds.maxX]) for (const y of [bounds.minY, bounds.maxY]) for (const z of [bounds.minZ, bounds.maxZ]) {
    bodyPoint(body, { x, y, z }, at);
    out.minX = Math.min(out.minX, at.x); out.maxX = Math.max(out.maxX, at.x);
    out.minY = Math.min(out.minY, at.y); out.maxY = Math.max(out.maxY, at.y);
    out.minZ = Math.min(out.minZ, at.z); out.maxZ = Math.max(out.maxZ, at.z);
  }
  return out;
}
