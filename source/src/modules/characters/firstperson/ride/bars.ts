import type { Part } from '../drive/rim.ts';

export interface Bar { x: number; y: number; z: number; radius: number }

const STRIDE = 19, STEER = 3, SECTION = 8;
const USUAL: Bar = { x: -0.985, y: 0, z: -0.17, radius: 0.017 };

const known = new WeakMap<object, Bar>();

export function barOf(parts: readonly Part[] | undefined, gx: number, gy: number, gz: number): Bar {
  if (!parts?.length) return USUAL;
  let b = known.get(parts);
  if (!b) known.set(parts, (b = measure(parts, gx, gy, gz) ?? USUAL));
  return b;
}

function least(m: number[]) {
  const tr = m[0] + m[3] + m[5];
  let x = 0.8, y = 0.3, z = 0.6;
  for (let k = 0; k < 40; k++) {
    const a = (tr - m[0]) * x - m[1] * y - m[2] * z, b = -m[1] * x + (tr - m[3]) * y - m[4] * z, c = -m[2] * x - m[4] * y + (tr - m[5]) * z, l = Math.hypot(a, b, c) || 1;
    x = a / l; y = b / l; z = c / l;
  }
  return [x, y, z];
}

function measure(parts: readonly Part[], gx: number, gy: number, gz: number): Bar | null {
  const P: number[] = [];
  for (const q of parts) {
    const a = q.geo?.attributes?.position, v = a?.array;
    if (q.glass || !v || a!.data?.stride !== STRIDE) continue;
    for (let i = 0; i + STRIDE <= v.length; i += STRIDE) {
      if (Math.round(v[i + 18]) % SECTION !== STEER) continue;
      const x = v[i] - gx, y = v[i + 1] - gy, z = v[i + 2] - gz;
      if (x * x + y * y + z * z < 0.07 * 0.07) P.push(x, y, z, v[i + 3], v[i + 4], v[i + 5]);
    }
  }
  const near = gather(P, null, 0.024, 0.024);
  if (near.n < 8) return null;
  let d = least(near.m), radius = 0;
  for (const reach of [0.03, 0.027, 0.027]) {
    const { m, rs, n } = gather(P, d, reach, 0.045);
    if (n < 8) return null;
    d = least(m);
    const along = d[0] * (m[0] * d[0] + m[1] * d[1] + m[2] * d[2]) + d[1] * (m[1] * d[0] + m[3] * d[1] + m[4] * d[2]) + d[2] * (m[2] * d[0] + m[4] * d[1] + m[5] * d[2]);
    if (along / n > 0.15) return null;
    rs.sort((p, q) => p - q); radius = rs[n >> 1];
  }
  const s = d[0] + d[2] > 0 ? -1 : 1, x = d[0] * s, y = d[1] * s, z = d[2] * s;
  if (Math.abs(y) > 0.45 || z > 0.15 || x > 0.2) return null;
  return { x, y, z, radius: Math.min(0.021, Math.max(0.014, radius)) };
}

function gather(P: number[], d: number[] | null, reach: number, half: number) {
  const m = [0, 0, 0, 0, 0, 0], rs: number[] = [];
  for (let i = 0; i < P.length; i += 6) {
    const x = P[i], y = P[i + 1], z = P[i + 2], a = P[i + 3], b = P[i + 4], c = P[i + 5];
    const t = d ? x * d[0] + y * d[1] + z * d[2] : 0, r = Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t));
    if (Math.abs(t) > half || r > reach || r < 0.006) continue;
    if (d && Math.abs(a * d[0] + b * d[1] + c * d[2]) > 0.6) continue;
    m[0] += a * a; m[1] += a * b; m[2] += a * c; m[3] += b * b; m[4] += b * c; m[5] += c * c; rs.push(r);
  }
  return { m, rs, n: rs.length };
}
