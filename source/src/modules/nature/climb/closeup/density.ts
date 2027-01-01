import type * as THREE from 'three/webgpu';

export function uvDensity(g: THREE.BufferGeometry, share = 0.25) {
  const P = g.attributes.position?.array, U = g.attributes.uv?.array, I = g.index?.array;
  if (!P || !U || !I) return 0;
  const tris = Math.floor(I.length / 3), step = Math.max(1, Math.floor(tris / 1500)), n = Math.ceil(tris / step);
  const d = new Float64Array(n), w = new Float64Array(n);
  let total = 0, k = 0;
  for (let t = 0; t < tris; t += step) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, area = Math.sqrt(cx * cx + cy * cy + cz * cz);
    const uv = Math.abs((U[b * 2] - U[a * 2]) * (U[c * 2 + 1] - U[a * 2 + 1]) - (U[c * 2] - U[a * 2]) * (U[b * 2 + 1] - U[a * 2 + 1]));
    if (!(area > 1e-8 && uv > 0)) continue;
    d[k] = Math.sqrt(uv / area); w[k++] = area; total += area;
  }
  if (!total) return 0;
  const order = Uint32Array.from({ length: k }, (_, i) => i).sort((i, j) => d[i] - d[j]);
  let sum = 0;
  for (const i of order) if ((sum += w[i]) >= total * share) return d[i];
  return d[order[k - 1]];
}

export const focal = (height: number, fov: number) => height / (2 * Math.tan((fov * Math.PI) / 360));

export const resolved = (density: number, edge: number, px: number) => (density > 0 && edge > 0 ? px / (density * edge) : Infinity);

export function edgeFor(density: number, px: number, near: number, least: number, most: number) {
  if (!(density > 0)) return most;
  let e = least;
  while (e < most && density * e * near < px) e *= 2;
  return Math.min(e, most);
}
