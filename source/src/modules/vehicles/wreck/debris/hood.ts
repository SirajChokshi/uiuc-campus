import type { Carving, Holes, Plane, Volume } from '../../dooranim/clip.ts';
import { pace, type Steps } from '../../dooranim/steps.ts';
import { FINISH } from '../../finish.ts';
import type { Model, Part } from '../../model.ts';
import { bay, DEEP_BAY, type Lid } from './bay.ts';
import { backed, bufOf, clamp, finishOf, fixedAt, glazedAt, idxOf, isLamp, measure, mix, S, unhinge, type Cut } from './cut.ts';

const C = 0.04, NZ = 64, NX = 30, X0 = -NX * C / 2;
const PAINT = 1, TRIM = 2, GLASS = 3, LAMP = 4;

class Top {
  h = new Float32Array(NX * NZ); k = new Uint8Array(NX * NZ);
  near: number[][] = [];
  z0: number;
  constructor(z0: number) { this.z0 = z0; }
  i(x: number) { return clamp(Math.floor((x - X0) / C), 0, NX - 1); }
  j(z: number) { return clamp(Math.floor((z - this.z0) / C), 0, NZ - 1); }
  at(x: number, z: number) { return this.h[this.j(z) * NX + this.i(x)]; }
  kind(x: number, z: number) { return this.k[this.j(z) * NX + this.i(x)]; }

  *scan(parts: Part[]): Steps {
    for (const p of parts) {
      const list: number[] = [];
      this.near.push(list);
      if (p.skin?.alphaTest) continue;
      const b = bufOf(p.geo), I = idxOf(p.geo);
      for (let t = 0, e; t < I.length; t = e) { e = Math.min(I.length, t + 3 * pace(1200)); this.some(p, b, I, t, e, list); yield; }
    }
  }
  private some(p: Part, b: Float32Array, I: ArrayLike<number>, from: number, to: number, list: number[]) {
    const z1 = this.z0 + NZ * C;
    for (let t = from; t < to; t += 3) {
      const A = I[t] * S, B = I[t + 1] * S, D = I[t + 2] * S;
      const az = b[A + 2], bz = b[B + 2], cz = b[D + 2], lo = Math.min(az, bz, cz);
      if (lo > z1 || !fixedAt(b, A)) continue;
      const ay = b[A + 1], by = b[B + 1], cy = b[D + 1];
      if (ay < 0.35 && by < 0.35 && cy < 0.35) continue;
      const f = finishOf(b[A + 12]);
      if (f === FINISH.wheel) continue;
      if (!p.glass) list.push(t);
      const kind = p.glass || glazedAt(b, A) ? GLASS : isLamp(b, A) ? LAMP : b[A + 11] > 1.5 || f === FINISH.paint ? PAINT : TRIM;
      const ax = b[A], bx = b[B], cx = b[D], det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(det) < 1e-10) continue;
      const i0 = this.i(Math.min(ax, bx, cx)), i1 = this.i(Math.max(ax, bx, cx)), j1 = this.j(Math.max(az, bz, cz));
      for (let j = this.j(lo); j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = X0 + (i + 0.5) * C - cx, z = this.z0 + (j + 0.5) * C - cz;
        const u = ((bz - cz) * x + (cx - bx) * z) / det, v = ((cz - az) * x + (ax - cx) * z) / det;
        if (u < -0.01 || v < -0.01 || u + v > 1.01) continue;
        const y = cy + u * (ay - cy) + v * (by - cy), q = j * NX + i;
        if (y > this.h[q]) { this.h[q] = y; this.k[q] = kind; }
      }
    }
  }
}

function lidOf(m: Model, T: Top): Lid | null {
  const hw = m.spec.w / 2, row = (j: number) => Math.max(T.h[j * NX + NX / 2 - 4], T.h[j * NX + NX / 2 + 3]);
  const kind = (j: number) => T.k[j * NX + NX / 2 + 3];
  let screen = -1;
  for (let j = 12; j < NZ - 8; j++) {
    const rise = (row(j + 6) - row(j)) / (6 * C);
    if (row(j) > 0.4 && rise > 0.42 && (row(j + 3) - row(j)) / (3 * C) > 0.3) { screen = j; break; }
    if (kind(j) === GLASS && kind(j + 2) === GLASS && kind(j + 4) === GLASS && rise > 0.25) { screen = j; break; }
  }
  if (screen < 0) return null;
  const level = (j: number) => Math.max(row(j), row(j - 1), row(j - 2), row(j - 3));
  const back = level(screen);
  let lead = -1;
  for (let j = 0; j < screen - 8; j++) if (row(j) > back - 0.3 && row(j) > m.head[1] - 0.05 && (row(j + 3) - row(j)) / (3 * C) < 0.9) { lead = j; break; }
  if (lead < 0) return null;
  let end = screen - 2;
  while (end > lead && row(end) < back - 0.03) end--;
  const z0 = T.z0 + lead * C + 0.07, z1 = T.z0 + Math.min(screen * C - 0.07, (end + 1) * C);
  if (z1 - z0 < 0.6 || z1 - z0 > 2) return null;
  const y0 = Math.max(T.at(0.14, z0), T.at(0.14, z0 + C) - 0.02), y1 = Math.max(T.at(0.14, z1), T.at(0.14, z1 - 2 * C));
  if (y1 - y0 > (z1 - z0) * 0.4 || y1 < y0 - 0.05) return null;

  const wide = (z: number) => {
    const mid = Math.max(T.at(0.14, z), T.at(0.22, z));
    let x = 0.3;
    while (x < hw && T.at(x + C, z) > mid - 0.09 && T.at(x + C, z) > T.at(x, z) - 0.035) x += C;
    return x;
  };
  const w1 = clamp(wide(z1 - 0.1) - 0.06, hw * 0.55, hw * 0.76);
  let w0 = Math.min(w1, wide(z0 + 0.2) - 0.08), sweep = 0.12;
  for (let j = T.j(z0); j <= T.j(z0 + 0.45); j++) for (let i = NX / 2; i < NX; i++) {
    if (T.k[j * NX + i] !== LAMP) continue;
    const x = X0 + i * C, z = T.z0 + (j + 1) * C;
    if (x > hw * 0.45) w0 = Math.min(w0, x - 0.02 + Math.max(0, 0.2 - (z - z0)) * 0.5);
    if (x < w0 + 0.05 && x > hw * 0.3) sweep = Math.max(sweep, z - z0 + 0.03);
  }
  w0 = clamp(w0, hw * 0.45, w1);
  sweep = Math.min(sweep, 0.25);

  let n = 0, paint = 0, odd = 0;
  for (let z = z0 + sweep; z < z1; z += C) for (let x = -w0; x <= w0; x += C) {
    const k = T.kind(x, z), want = mix(y0, y1, (z - z0) / (z1 - z0));
    n++;
    if (k === PAINT) paint++;
    if (k === GLASS || k === LAMP || !k || Math.abs(T.at(x, z) - want) > 0.16) odd++;
  }
  if (odd > n * 0.04 || (paint > n * 0.1 && paint < n * 0.6)) return null;
  return { z0, z1, w0, w1, sweep, y0, y1 };
}

function outline(L: Lid): [number, number][] {
  const c = L.w0 * 0.45;
  return [[-c, L.z0], [c, L.z0], [L.w0, L.z0 + L.sweep], [L.w1, L.z1], [-L.w1, L.z1], [-L.w0, L.z0 + L.sweep]];
}

function volume(L: Lid, below: number): Volume {
  const o = outline(L), planes: Plane[] = [];
  for (let i = 0; i < o.length; i++) {
    const [ax, az] = o[i], [bx, bz] = o[(i + 1) % o.length], l = Math.hypot(bx - ax, bz - az);
    const nx = -(bz - az) / l, nz = (bx - ax) / l;
    planes.push([nx, 0, nz, -(nx * ax + nz * az)]);
  }
  const s = (L.y1 - L.y0) / (L.z1 - L.z0), l = Math.hypot(1, s);
  planes.push([0, 1 / l, -s / l, -(L.y0 - below - s * L.z0) / l]);
  return { planes, lo: [-L.w1, L.y0 - below - 0.1, L.z0], hi: [L.w1, 9, L.z1] };
}

export interface Hood { cut: Cut; holes: Holes; bay: Part[]; lid: Lid }

export function* cutHood(m: Model, C0: Carving, lod: number): Steps<Hood | null> {
  if (m.spec.h > 1.85) return null;
  const T = new Top(-m.spec.l / 2 - 0.04);
  yield* T.scan(C0.parts);
  const L = lidOf(m, T);
  if (!L) return null;
  const holes = C0.begin();
  const got = yield* C0.cut(holes, [volume(L, 0.08)], [volume(L, DEEP_BAY + 0.08)], T.near, 0);
  if (!got.parts.length) return null;
  const parts: Part[] = [];
  yield;
  for (const p of got.parts) {
    const b = bufOf(p.geo);
    unhinge(b);
    for (let o = 0; o < b.length; o += S) {
      const t = (b[o + 2] - L.z0) / (L.z1 - L.z0) + b[o] * 0.08;
      b[o + 1] += 0.07 * Math.max(0, 1 - Math.abs(t - 0.45) / 0.4);
    }
    yield;
    parts.push(backed(p, 0.05));
    yield;
  }
  for (const h of holes) h.rest.seal();
  const cut = measure(parts, C0.parts);
  yield;
  return cut && { cut, holes, bay: [yield* bay(m, L, (x, z) => T.at(x, z), lod)], lid: L };
}
