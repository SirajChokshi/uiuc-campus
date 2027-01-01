
import type { V3 } from '../../../core/physics.ts';

export interface Solid { v: Float32Array; i: Uint32Array; boxes: readonly { c: V3; s: V3; yaw: number }[] }

const CELL = 0.25, MARGIN = 6, MOST = 14, STEP = 0.45;
const LOW = 0.6, HIGH = 1.3;

export function connects({ v, i, boxes }: Solid, a: V3, b: V3): 'open' | 'shut' | 'unsure' {
  if (Math.hypot(a.x - b.x, a.z - b.z) > MOST) return 'unsure';
  const x0 = Math.min(a.x, b.x) - MARGIN, z0 = Math.min(a.z, b.z) - MARGIN;
  const nx = Math.ceil((Math.abs(a.x - b.x) + 2 * MARGIN) / CELL) + 1, nz = Math.ceil((Math.abs(a.z - b.z) + 2 * MARGIN) / CELL) + 1;
  const y0 = Math.min(a.y, b.y) - 1, y1 = Math.max(a.y, b.y) + HIGH + 0.5;
  const B = 1, bx = Math.ceil((nx * CELL) / B) + 1, bz = Math.ceil((nz * CELL) / B) + 1, buckets: number[][] = Array.from({ length: bx * bz }, () => []);
  const X1 = x0 + nx * CELL, Z1 = z0 + nz * CELL;
  for (let k = 0; k + 2 < i.length; k += 3) {
    const p = i[k] * 3, q = i[k + 1] * 3, r = i[k + 2] * 3;
    const lx = Math.min(v[p], v[q], v[r]), hx = Math.max(v[p], v[q], v[r]);
    if (hx < x0 || lx > X1) continue;
    const lz = Math.min(v[p + 2], v[q + 2], v[r + 2]), hz = Math.max(v[p + 2], v[q + 2], v[r + 2]);
    if (hz < z0 || lz > Z1 || Math.max(v[p + 1], v[q + 1], v[r + 1]) < y0 || Math.min(v[p + 1], v[q + 1], v[r + 1]) > y1) continue;
    for (let m = Math.max(0, Math.floor((lx - x0) / B)); m <= Math.min(bx - 1, Math.floor((hx - x0) / B)); m++)
      for (let n = Math.max(0, Math.floor((lz - z0) / B)); n <= Math.min(bz - 1, Math.floor((hz - z0) / B)); n++) buckets[m * bz + n].push(k);
  }
  const near = (x: number, z: number) => buckets[Math.min(bx - 1, Math.max(0, Math.floor((x - x0) / B))) * bz + Math.min(bz - 1, Math.max(0, Math.floor((z - z0) / B)))];
  const mine = boxes.filter((o) => o.c.x > x0 - 3 && o.c.x < X1 + 3 && o.c.z > z0 - 3 && o.c.z < Z1 + 3);
  const inBox = (x: number, y: number, z: number) => mine.some((o) => {
    if (o.c.y + o.s.y / 2 < y + LOW || o.c.y - o.s.y / 2 > y + HIGH) return false;
    const c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = x - o.c.x, dz = z - o.c.z;
    return Math.abs(dx * c - dz * s) < o.s.x / 2 && Math.abs(dx * s + dz * c) < o.s.z / 2;
  });
  const floor = (x: number, z: number, y: number) => {
    let best = NaN;
    for (const k of near(x, z)) {
      const p = i[k] * 3, q = i[k + 1] * 3, r = i[k + 2] * 3;
      const ux = v[q] - v[p], uz = v[q + 2] - v[p + 2], wx = v[r] - v[p], wz = v[r + 2] - v[p + 2], det = ux * wz - wx * uz;
      if (Math.abs(det) < 1e-9) continue;
      const px = x - v[p], pz = z - v[p + 2], s = (px * wz - wx * pz) / det, t = (ux * pz - px * uz) / det;
      if (s < -1e-4 || t < -1e-4 || s + t > 1.0001) continue;
      const h = v[p + 1] + s * (v[q + 1] - v[p + 1]) + t * (v[r + 1] - v[p + 1]);
      if (Math.abs(h - y) <= STEP && !(h <= best)) best = h;
    }
    return best;
  };
  const wall = (x: number, y: number, z: number, dx: number, dz: number) => {
    const seen = near(x, z), other = near(x + dx * CELL, z + dz * CELL);
    for (let pass = 0; pass < (other === seen ? 1 : 2); pass++) for (const k of pass ? other : seen) {
      const p = i[k] * 3, q = i[k + 1] * 3, r = i[k + 2] * 3;
      const e1x = v[q] - v[p], e1y = v[q + 1] - v[p + 1], e1z = v[q + 2] - v[p + 2], e2x = v[r] - v[p], e2y = v[r + 1] - v[p + 1], e2z = v[r + 2] - v[p + 2];
      const hx = -dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y, det = e1x * hx + e1y * hy + e1z * hz;
      if (Math.abs(det) < 1e-10) continue;
      const tx = x - v[p], ty = y - v[p + 1], tz = z - v[p + 2], s = (tx * hx + ty * hy + tz * hz) / det;
      if (s < 0 || s > 1) continue;
      const cx = ty * e1z - tz * e1y, cy = tz * e1x - tx * e1z, cz = tx * e1y - ty * e1x, t = (dx * cx + dz * cz) / det;
      if (t < 0 || s + t > 1) continue;
      const d = (e2x * cx + e2y * cy + e2z * cz) / det;
      if (d >= 0 && d <= CELL) return true;
    }
    return false;
  };
  const ci = (x: number) => Math.round((x - x0) / CELL), ck = (z: number) => Math.round((z - z0) / CELL);
  const gi = ci(b.x), gk = ck(b.z), seen = new Uint8Array(nx * nz), todo: number[] = [];
  const si = ci(a.x), sk = ck(a.z);
  seen[si * nz + sk] = 1; todo.push(si, sk, a.y);
  let edge = false;
  for (let n = 0; n < todo.length; n += 3) {
    const m = todo[n], o = todo[n + 1], y = todo[n + 2];
    if (Math.abs(m - gi) + Math.abs(o - gk) <= 2 && Math.abs(y - b.y) < 1) return 'open';
    const x = x0 + m * CELL, z = z0 + o * CELL;
    for (let d = 0; d < 4; d++) {
      const di = d === 0 ? 1 : d === 1 ? -1 : 0, dk = d === 2 ? 1 : d === 3 ? -1 : 0, mi = m + di, mk = o + dk;
      if (mi < 0 || mk < 0 || mi >= nx || mk >= nz) { edge = true; continue; }
      if (seen[mi * nz + mk]) continue;
      const X = x0 + mi * CELL, Z = z0 + mk * CELL, f = floor(X, Z, y);
      if (Number.isNaN(f)) continue;
      const top = Math.max(y, f);
      if (wall(x, top + LOW, z, di, dk) || wall(x, top + HIGH, z, di, dk) || inBox(X, f, Z)) continue;
      seen[mi * nz + mk] = 1; todo.push(mi, mk, f);
    }
  }
  return edge ? 'unsure' : 'shut';
}

export function walledIn({ v, i }: Pick<Solid, 'v' | 'i'>, at: V3, to: V3): number {
  const dx = to.x - at.x, dz = to.z - at.z, len = Math.hypot(dx, dz), y = to.y + HIGH;
  if (len < 1e-3) return 0;
  let far = 0;
  for (let k = 0; k + 2 < i.length; k += 3) {
    const p = i[k] * 3, q = i[k + 1] * 3, r = i[k + 2] * 3;
    if ((v[p + 1] < y && v[q + 1] < y && v[r + 1] < y) || (v[p + 1] > y && v[q + 1] > y && v[r + 1] > y)) continue;
    const e1x = v[q] - v[p], e1y = v[q + 1] - v[p + 1], e1z = v[q + 2] - v[p + 2], e2x = v[r] - v[p], e2y = v[r + 1] - v[p + 1], e2z = v[r + 2] - v[p + 2];
    const hx = -dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y, det = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(det) < 1e-10) continue;
    const tx = at.x - v[p], ty = y - v[p + 1], tz = at.z - v[p + 2], s = (tx * hx + ty * hy + tz * hz) / det;
    if (s < 0 || s > 1) continue;
    const cx = ty * e1z - tz * e1y, cy = tz * e1x - tx * e1z, cz = tx * e1y - ty * e1x, t = (dx * cx + dz * cz) / det;
    if (t < 0 || s + t > 1) continue;
    const d = (e2x * cx + e2y * cy + e2z * cz) / det;
    if (d >= 0 && d <= 1) far = Math.max(far, d * len);
  }
  return far;
}
