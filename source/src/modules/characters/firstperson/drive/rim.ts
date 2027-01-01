type P3 = readonly [number, number, number];
export interface Wheel { at: P3; axis: P3; r: number }
export interface Part { glass?: boolean; geo?: { attributes?: { position?: { array?: ArrayLike<number>; data?: { stride: number } } }; index?: { array?: ArrayLike<number> } | null } }
export interface Rim extends Wheel { tube: number }

const STRIDE = 19, HELM = 6, SECTION = 8;
const BINS = 16;

export function rimOf(parts: readonly Part[] | undefined, w: Wheel, from?: string): Rim | null {
  const given: Rim = { at: w.at, axis: w.axis, r: w.r, tube: 0.017 };
  if (from) {
    const seen = from === 'own' ? rimOf(parts, w) : null;
    if (seen) given.tube = seen.tube;
    return given;
  }
  if (!parts?.length) return given;
  const pts: number[] = [];
  let read = false;
  for (const q of parts) {
    const a = q.geo?.attributes?.position, b = a?.array;
    if (q.glass || !b || a!.data?.stride !== STRIDE || b.length < STRIDE) continue;
    read = true;
    for (let i = 0; i + STRIDE <= b.length; i += STRIDE) if (Math.round(b[i + 18]) % SECTION === HELM) pts.push(b[i], b[i + 1], b[i + 2]);
  }
  if (!read) return given;
  const n = pts.length / 3;
  if (n < 24) return null;

  const l = Math.hypot(w.axis[1], w.axis[2]) || 1, ay = w.axis[1] / l, az = w.axis[2] / l;
  const [cx, cy, cz] = w.at;
  const U = new Float32Array(n), Vv = new Float32Array(n), D = new Float32Array(n);
  let u0 = Infinity, u1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3] - cx, y = pts[i * 3 + 1] - cy, z = pts[i * 3 + 2] - cz;
    U[i] = x; Vv[i] = y * az - z * ay; D[i] = y * ay + z * az;
    u0 = Math.min(u0, x); u1 = Math.max(u1, x);
  }
  const half = (u1 - u0) / 2, mu = (u0 + u1) / 2;
  if (half < 0.12 || half > 0.32) return null;
  let v0 = Infinity, v1 = -Infinity, inner = Infinity;
  const ds: number[] = [];
  for (let i = 0; i < n; i++) if (Math.abs(U[i] - mu) > half * 0.8) ds.push(D[i]);
  if (ds.length < 6) return null;
  ds.sort((p, q) => p - q);
  const md = ds[ds.length >> 1], tube = Math.min(0.022, Math.max(0.013, (ds[Math.floor(ds.length * 0.9)] - ds[Math.floor(ds.length * 0.1)]) / 2));
  let sv = 0, sn = 0;
  for (let i = 0; i < n; i++) {
    if (Math.abs(D[i] - md) > 0.06) continue;
    v0 = Math.min(v0, Vv[i]); v1 = Math.max(v1, Vv[i]);
    if (Math.abs(U[i] - mu) > half * 0.8) { sv += Vv[i]; sn++; }
  }
  const tall = (v1 - v0) / 2, mv = Math.abs(tall - half) < 0.05 ? (v0 + v1) / 2 : sv / sn;
  for (let i = 0; i < n; i++) {
    const du = Math.abs(U[i] - mu), dv = Vv[i] - mv, q = Math.hypot(du, dv);
    if (dv > du * 0.6 && dv < du * 1.6 && q > half - 0.06 && Math.abs(D[i] - md) < 0.05) inner = Math.min(inner, q);
  }
  const r = half - Math.min(0.022, Math.max(0.012, (half - inner) / 2));

  const hit = new Uint8Array(BINS);
  for (let i = 0; i < n; i++) {
    if (Math.abs(D[i] - md) > 0.07) continue;
    const du = U[i] - mu, dv = Vv[i] - mv, q = Math.hypot(du, dv);
    if (Math.abs(q - r) < 0.045) hit[Math.floor(((Math.atan2(dv, du) + Math.PI) / (2 * Math.PI)) * BINS) % BINS] = 1;
  }
  let all = 0, top = 0;
  for (let i = 0; i < BINS; i++) { all += hit[i]; if (i >= BINS / 2) top += hit[i]; }
  if (all < BINS * 0.6 || top < BINS * 0.3) return null;

  const near = Math.hypot(mu, mv, md) < 0.012, at: P3 = near ? w.at : [cx + mu, cy + mv * az + md * ay, cz - mv * ay + md * az];
  if (buried(parts, at, ay, az, r)) return null;
  return { at, axis: [0, ay, az], r: Math.abs(r - w.r) < 0.012 ? w.r : r, tube };
}

function buried(parts: readonly Part[], at: P3, ay: number, az: number, r: number) {
  const eye = [at[0], at[1] + 0.3, at[2] + 0.5], marks: number[][] = [];
  for (const a of [0.5, 1.0, 1.57, 2.14, 2.64]) { const u = Math.cos(a) * r, v = Math.sin(a) * r; marks.push([at[0] + u, at[1] + v * az, at[2] - v * ay]); }
  const blocked = marks.map(() => false);
  const lo = [at[0] - r - 0.05, at[1] - 0.05, at[2] - r - 0.05], hi = [at[0] + r + 0.05, eye[1] + 0.05, eye[2]];
  for (const q of parts) {
    const a = q.geo?.attributes?.position, b = a?.array, I = q.geo?.index?.array;
    if (q.glass || !b || !I || a!.data?.stride !== STRIDE) continue;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const A = I[t] * STRIDE, B = I[t + 1] * STRIDE, C = I[t + 2] * STRIDE;
      if (Math.max(b[A], b[B], b[C]) < lo[0] || Math.min(b[A], b[B], b[C]) > hi[0]) continue;
      if (Math.max(b[A + 1], b[B + 1], b[C + 1]) < lo[1] || Math.min(b[A + 1], b[B + 1], b[C + 1]) > hi[1]) continue;
      if (Math.max(b[A + 2], b[B + 2], b[C + 2]) < lo[2] || Math.min(b[A + 2], b[B + 2], b[C + 2]) > hi[2]) continue;
      if (Math.round(b[A + 18]) % SECTION !== 0) continue;
      for (let m = 0; m < marks.length; m++) if (!blocked[m] && crosses(eye, marks[m], b, A, B, C)) blocked[m] = true;
    }
  }
  return blocked.filter(Boolean).length >= 3;
}

function crosses(o: number[], e: number[], b: ArrayLike<number>, A: number, B: number, C: number) {
  const dx = e[0] - o[0], dy = e[1] - o[1], dz = e[2] - o[2];
  const e1x = b[B] - b[A], e1y = b[B + 1] - b[A + 1], e1z = b[B + 2] - b[A + 2], e2x = b[C] - b[A], e2y = b[C + 1] - b[A + 1], e2z = b[C + 2] - b[A + 2];
  const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return false;
  const tx = o[0] - b[A], ty = o[1] - b[A + 1], tz = o[2] - b[A + 2], u = (tx * px + ty * py + tz * pz) / det;
  if (u < 0 || u > 1) return false;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) / det;
  if (v < 0 || u + v > 1) return false;
  const t = (e2x * qx + e2y * qy + e2z * qz) / det;
  return t > 0.3 && t < 0.95;
}
