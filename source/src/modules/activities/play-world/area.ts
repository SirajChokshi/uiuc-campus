import type { XZ } from '../../../core/data.ts';
import type { Area } from './api.ts';

type P = readonly [number, number];

function toSeg(x: number, z: number, a: P, b: P) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  const t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

export function gap(a: Area, p: P) {
  if ('at' in a) return Math.max(0, Math.hypot(p[0] - a.at[0], p[1] - a.at[1]) - a.r);
  let d = Infinity;
  const q = a.path;
  if (q.length === 1) d = Math.hypot(p[0] - q[0][0], p[1] - q[0][1]);
  for (let i = 1; i < q.length; i++) d = Math.min(d, toSeg(p[0], p[1], q[i - 1], q[i]));
  return Math.max(0, d - a.r);
}

export const inside = (a: Area, p: P, pad = 0) => gap(a, p) <= pad;

export function middle(a: Area): XZ {
  const p = 'at' in a ? a.at : a.path[a.path.length >> 1] ?? [0, 0];
  return [p[0], p[1]];
}

export function along(a: Area, step = 30): XZ[] {
  if ('at' in a) return [[a.at[0], a.at[1]]];
  const out: XZ[] = [], q = a.path;
  if (!q.length) return out;
  out.push([q[0][0], q[0][1]]);
  for (let i = 1; i < q.length; i++) {
    const l = out[out.length - 1], d = Math.hypot(q[i][0] - l[0], q[i][1] - l[1]);
    if (d < step && i < q.length - 1) continue;
    const n = Math.max(1, Math.ceil(d / step));
    for (let k = 1; k <= n; k++) out.push([l[0] + ((q[i][0] - l[0]) * k) / n, l[1] + ((q[i][1] - l[1]) * k) / n]);
  }
  return out;
}

export const overlap = (a: Area, b: Area) => along(b, Math.max(5, a.r)).some((p) => gap(a, p) < b.r) || along(a, Math.max(5, b.r)).some((p) => gap(b, p) < a.r);
