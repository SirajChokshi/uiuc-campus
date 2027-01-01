import { Carving, type Plane, type Volume } from '../../dooranim/clip.ts';
import { Skin2D } from '../../dooranim/scan.ts';
import { pace, type Steps } from '../../dooranim/steps.ts';
import { MeshBuilder, solid } from '../../mesh.ts';
import type { Model, Part } from '../../model.ts';
import { mountFits } from './bits.ts';
import { backed, bufOf, clamp, idxOf, measure, readable, S, shellAt, unhinge, type Cut } from './cut.ts';

export interface Mount { x: number; lean: number; y0: number; y1: number; z0: number; z1: number }

export const mountX = (m: Mount, y: number) => m.x + m.lean * (y - m.y0);

const Q = 0.01;
const snap = (v: number, k = Q) => Math.round(v / k) * k;

export function* findMirrors(m: Model, parts: Part[], hinge: number): Steps<Mount | null> {
  const use = parts.filter(readable), sy = m.seat[1];
  const k = yield* Skin2D.of(use, 1, hinge - 0.6, hinge + 1.1, sy, Math.min(m.spec.h + 0.05, sy + 1.3), 0.3, shellAt);
  const { nz, ny, d, c } = k;
  const reach = Math.round(0.45 / c), out = new Float32Array(d.length);
  const far = (i: number, j: number) => (i < 0 || i >= nz ? -1 : d[j * nz + i]);
  let tip = -1, most = 0;
  for (let j = 4; j < ny - 2; j++) for (let i = 8; i < nz - reach; i++) {
    const v = d[j * nz + i];
    if (v < 0) continue;
    const back = Math.max(far(i + reach, j), far(i + reach + 4, j)), fore = far(i - reach, j);
    const e = v - Math.max(back, fore, 0.5);
    out[j * nz + i] = e;
    if (e > 0.08 && v + e * 0.5 > most) { most = v + e * 0.5; tip = j * nz + i; }
  }
  if (tip < 0) return null;
  const ti = tip % nz, tj = (tip - ti) / nz, top = d[tip];

  const seen = new Uint8Array(d.length), todo = [tip];
  seen[tip] = 1;
  let i0 = ti, i1 = ti, j0 = tj, j1 = tj, n = 0;
  while (todo.length) {
    const q = todo.pop()!, i = q % nz, j = (q - i) / nz;
    n++;
    if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1], [i - 2, j], [i + 2, j]]) {
      if (a < 0 || b < 0 || a >= nz || b >= ny) continue;
      const r = b * nz + a;
      if (seen[r]) continue;
      seen[r] = 1;
      if (out[r] > 0.045 && d[r] > top - 0.3 && Math.abs(a - ti) < 14 && Math.abs(b - tj) < 12) todo.push(r);
    }
  }
  const len = (i1 - i0 + 1) * c, tall = (j1 - j0 + 1) * c;
  if (n < 6 || len > 0.6 || tall > 0.55 || len < 0.05 || tall < 0.09) return null;

  const around = (ja: number, jb: number) => {
    let s = -1;
    for (let j = Math.max(0, ja); j <= Math.min(ny - 1, jb); j++) {
      const row: number[] = [];
      for (let i = i1 + 3; i < Math.min(nz, i1 + 14); i++) if (d[j * nz + i] > 0) row.push(d[j * nz + i]);
      for (let i = Math.max(0, i0 - 8); i <= i0 - 3; i++) if (d[j * nz + i] > 0) row.push(d[j * nz + i]);
      row.sort((a, b) => a - b);
      if (row.length) s = Math.max(s, row[Math.floor(row.length * 0.8)]);
    }
    return s;
  };
  const jm = (j0 + j1) >> 1;
  let under = -1;
  for (let i = i0; i <= i1; i++) for (let j = Math.max(0, j0 - 5); j <= j0 - 3; j++) under = Math.max(under, d[j * nz + i]);
  let low = Math.max(around(j0, jm), under - 0.03), high = around(jm, j1 + 2);
  if (low < 0.4) low = top - 0.2;
  if (high < 0.4) high = low - 0.04;
  high = clamp(high, low - 0.1, low);
  const y0 = snap(k.y0 + (j0 - 1) * c), y1 = snap(k.y0 + (j1 + 2) * c);
  const lean = snap(clamp((high - low) / Math.max(0.1, tall), -0.5, 0), 0.1);
  const mount: Mount = { x: Math.ceil((low + 0.02) / Q) * Q, lean, y0, y1, z0: snap(k.z0 + (i0 - 1.5) * c), z1: snap(k.z0 + (i1 + 2.5) * c) };
  if (top - mountX(mount, k.y0 + tj * c) < 0.06 || !mountFits(mount)) return null;
  yield;

  for (const p of use) {
    if (p.glass) continue;
    const b = bufOf(p.geo), I = idxOf(p.geo);
    for (let t = 0; t < I.length; t += 3) {
      const A = I[t] * S;
      if (Math.abs(b[A + 2] - (mount.z0 + mount.z1) / 2) > 1.5 || Math.abs(b[A]) < 0.4) continue;
      let inn = 0, wide = 0;
      for (let v = 0; v < 3; v++) {
        const o = I[t + v] * S, y = b[o + 1], z = b[o + 2];
        if (Math.abs(b[o]) <= mountX(mount, y)) continue;
        const gap = Math.max(mount.y0 - y, y - mount.y1, mount.z0 - z, z - mount.z1);
        if (gap <= 0) inn++; else wide = Math.max(wide, gap);
      }
      if (inn && wide > 0.12 && shellAt(b, A)) return null;
    }
  }
  return mount;
}

const STUB = solid(0x1b1b1d, 0.85, 0, 0);

function nearby(b: Float32Array, I: ArrayLike<number>, from: number, to: number, m: Mount, side: number, list: number[]) {
  for (let t = from; t < to; t += 3) {
    const A = I[t] * S;
    if (b[A] * side > 0.3 && Math.abs(b[A + 2] - m.z0) < 1.5 && shellAt(b, A)) list.push(t);
  }
}

export function* cutMirror(parts: Part[], m: Mount, side: number): Steps<Cut | null> {
  const use = parts.filter((p) => readable(p) && !p.glass && !p.skin?.alphaTest);
  const l = Math.hypot(1, m.lean);
  const planes: Plane[] = [[side / l, -m.lean / l, 0, -(m.x - m.lean * m.y0) / l], [0, 1, 0, -m.y0], [0, -1, 0, m.y1], [0, 0, 1, -m.z0], [0, 0, -1, m.z1]];
  const vol: Volume = { planes, lo: [side < 0 ? -9 : 0, m.y0, m.z0], hi: [side < 0 ? 0 : 9, m.y1, m.z1] };
  const C = new Carving(use);
  const near: number[][] = [];
  for (const p of use) {
    const b = bufOf(p.geo), I = idxOf(p.geo), list: number[] = [];
    near.push(list);
    for (let t = 0, e; t < I.length; t = e) { e = Math.min(I.length, t + 3 * pace(8000)); nearby(b, I, t, e, m, side, list); yield; }
  }
  const got = yield* C.cut(C.begin(), [vol], [], near, 0.004);
  if (!got.parts.length) return null;
  let ya = 9, yb = -9, za = 9, zb = -9;
  for (const p of got.parts) {
    const b = bufOf(p.geo);
    unhinge(b);
    for (let o = 0; o < b.length; o += S) if (Math.abs(b[o]) < mountX(m, b[o + 1]) + 0.004) {
      ya = Math.min(ya, b[o + 1]); yb = Math.max(yb, b[o + 1]); za = Math.min(za, b[o + 2]); zb = Math.max(zb, b[o + 2]);
    }
  }
  yield;
  const out = got.parts.map((p) => backed(p));
  if (yb - ya > 0.01 && zb - za > 0.01) {
    const y = (ya + yb) / 2, b = new MeshBuilder(1);
    b.box(side * mountX(m, y), y, (za + zb) / 2, 0.012, (yb - ya) * 0.85, (zb - za) * 0.85, STUB);
    out.push({ geo: b.build(), skin: null });
  }
  return measure(out, parts);
}
