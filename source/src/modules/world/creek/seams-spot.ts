
import type { Sink } from '../infra/types.ts';
import { clamp, lerp, smooth } from '../util.ts';
import type { Creek } from './build.ts';
import { stretchesOf } from './course.ts';
import type { Built } from './field.ts';
import { quad, surface } from './lining.ts';
import type { Run, V3 } from './run.ts';
import type { Finish, Segment, XZ } from './types.ts';

export interface AbutmentSpec {
  end: 0 | 1;
  face: [XZ, XZ];
  mouth: [XZ, XZ];
}

const RETURN = 9;
const CLEAR = 4;

export class Abutment {
  readonly spec: AbutmentSpec;
  readonly len: number;
  private o: XZ; private u: XZ; private n: XZ;
  edge?: { pts: V3[]; fin: Finish[] };

  constructor(spec: AbutmentSpec, ahead: XZ) {
    this.spec = spec;
    const [a, b] = spec.face;
    this.o = a; this.len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    this.u = [(b[0] - a[0]) / this.len, (b[1] - a[1]) / this.len];
    this.n = [-this.u[1], this.u[0]];
    if (this.off(ahead[0], ahead[1]) < 0) this.n = [this.u[1], -this.u[0]];
  }
  along(x: number, z: number) { return (x - this.o[0]) * this.u[0] + (z - this.o[1]) * this.u[1]; }
  off(x: number, z: number) { return (x - this.o[0]) * this.n[0] + (z - this.o[1]) * this.n[1]; }
  at(u: number, w = 0): XZ { return [this.o[0] + this.u[0] * u + this.n[0] * w, this.o[1] + this.u[1] * u + this.n[1] * w]; }

  held(x: number, z: number, span: [number, number] = [-Infinity, Infinity]) {
    const u = this.along(x, z);
    let h = 1;
    if (span[0] < -0.5) h = Math.min(h, smooth(0.5, RETURN, u));
    if (span[1] > this.len + 0.5) h = Math.min(h, smooth(0.5, RETURN, this.len - u));
    return h;
  }

  meet(rows: V3[][], count: number, fin: (i: number, j: number) => Finish, old: (x: number, z: number) => number, fade: (d: number) => number, cell = 2.5) {
    const W = rows[0].length, us = rows[0].map((p) => this.along(p[0], p[2])), span: [number, number] = [Math.min(...us), Math.max(...us)];
    const cols: [number, number][] = [];
    for (let j = 0; j + 1 < W; j++) {
      let wide = 0;
      for (let i = 0; i <= count; i++) wide = Math.max(wide, Math.hypot(rows[i][j + 1][0] - rows[i][j][0], rows[i][j + 1][2] - rows[i][j][2]));
      const n = Math.max(1, Math.ceil(wide / cell));
      for (let k = 0; k < n; k++) cols.push([j, k / n]);
    }
    cols.push([W - 1, 0]);
    const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    const on = (i: number, [j, t]: [number, number]): V3 => (t ? mix(rows[i][j], rows[i][j + 1], t) : [...rows[i][j]]);
    const out: V3[][] = [], from: number[] = [];
    for (let i = 0; i <= count; i++) {
      const n = i < count ? Math.max(1, Math.ceil(Math.hypot(rows[i + 1][0][0] - rows[i][0][0], rows[i + 1][0][2] - rows[i][0][2]) / (cell * 0.6))) : 1;
      for (let s = 0; s < n; s++) {
        from.push(i);
        out.push(cols.map((c) => {
          const p = s ? mix(on(i, c), on(i + 1, c), s / n) : on(i, c);
          if (i === count) return p;
          const e = on(0, c), f = fade(Math.hypot(p[0] - e[0], p[2] - e[2]));
          const keep = Math.max(f, this.held(p[0], p[2], span));
          if (keep < 1) p[1] = lerp(old(p[0], p[2]), p[1], keep);
          return p;
        }));
      }
    }
    this.edge = { pts: out[0], fin: cols.slice(0, -1).map(([j]) => fin(0, j)) };
    return { rows: out, fin: (i: number, j: number) => fin(from[i], cols[j][0]) };
  }

  foot(c: Creek, face: [XZ, XZ], bed = -Infinity): boolean {
    if (!this.edge) return false;
    const probe = this.edge.pts[this.edge.pts.length >> 2];
    if (Math.abs(c.ground(probe[0] + this.n[0] * 0.02, probe[2] + this.n[1] * 0.02) - probe[1]) > 0.5) return false;
    const [a, b] = face, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    const uOf = (p: V3) => (p[0] - a[0]) * ux + (p[2] - a[1]) * uz;
    let pts = this.edge.pts, fin = this.edge.fin;
    if (uOf(pts[0]) > uOf(pts[pts.length - 1])) { pts = pts.slice().reverse(); fin = fin.slice().reverse(); }
    const E: V3[] = [], F: Finish[] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1], s = uOf(p), t = uOf(q);
      if (t <= 0 || s >= L || t - s < 1e-3) continue;
      const cut = (u: number): V3 => { const k = clamp((u - s) / (t - s), 0, 1); return [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)]; };
      if (!E.length) E.push(cut(0));
      E.push(cut(L)); F.push(fin[i]);
    }
    if (E.length < 2) return false;
    for (const p of E) { const w = (p[0] - a[0]) * this.n[0] + (p[2] - a[1]) * this.n[1]; if (w < 0.1) { p[0] += this.n[0] * (0.1 - w); p[2] += this.n[1] * (0.1 - w); } }
    const wall = E.map((p): V3 => { const u = uOf(p); return [a[0] + ux * u - this.n[0] * 0.1, p[1], a[1] + uz * u - this.n[1] * 0.1]; });
    const lip = E.map((p): V3 => [p[0] + this.n[0] * 0.15, p[1] - 0.03, p[2] + this.n[1] * 0.15]);
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i < E.length; i++) {
      pos.push(wall[i][0], Math.max(bed, wall[i][1]), wall[i][2], E[i][0], Math.max(bed, E[i][1]), E[i][2]);
      if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i);
    }
    const rim = (p: V3): XZ => { const u = uOf(p); return [a[0] + ux * u, a[1] + uz * u]; };
    const ring: XZ[] = [rim(E[0]), rim(E[E.length - 1]), ...E.slice().reverse().map((p): XZ => [p[0], p[2]])];
    c.reshape({ ring, pos, idx, finish: null, edge: null, cutPaths: true, key: 'grass' });
    const m = E[E.length >> 1];
    c.draw(m[0], m[2], (o: Sink) => {
      const step = o.lod ? 4 : 1;
      for (let i = 0; i + 1 < E.length; i += step) {
        const j = Math.min(E.length - 1, i + step), g = surface(o, F[i], E[i][0], E[i][2]);
        for (const q of o.lod ? [[wall[i], lip[i], lip[j], wall[j]]] : [[wall[i], E[i], E[j], wall[j]], [E[i], lip[i], lip[j], E[j]]]) quad(g, q, [0, 1, 0], q.map((p) => [p[0], p[2]]));
      }
      for (const [i, s] of [[0, -1], [E.length - 1, 1]]) {
        const p = E[i], top = c.ground(p[0] + ux * s * 0.3, p[2] + uz * s * 0.3);
        if (!(top > p[1] + 0.05)) continue;
        const q = [[wall[i][0], p[1] - 0.2, wall[i][2]], [p[0], p[1] - 0.2, p[2]], [p[0], top, p[2]], [wall[i][0], top, wall[i][2]]];
        quad(surface(o, F[Math.min(i, F.length - 1)], p[0], p[2]), q, [-ux * s, 0, -uz * s], q.map((v) => [v[0] * this.n[0] + v[2] * this.n[1], v[1]]));
      }
    });
    const u0 = this.along(E[0][0], E[0][2]), u1 = this.along(E[E.length - 1][0], E[E.length - 1][2]);
    c.clearTrees([this.at(u0, -0.5), this.at(u1, -0.5), this.at(u1, CLEAR), this.at(u0, CLEAR)]);
    return true;
  }
}

export const lowest = (foot: (u: number) => number, u: number, r: number) => {
  let y = foot(u);
  for (let d = 0.5; d <= r; d += 0.5) y = Math.min(y, foot(u - d), foot(u + d));
  return y;
};

export function wallOrder(keys: string[], reg: Record<string, Segment>): string[] {
  const out = keys.slice();
  for (const k of keys) for (const A of reg[k]?.abutments ?? []) {
    const S = stretchesOf(k)[0], next = (A.end ? S?.next : S?.prev)?.key;
    const i = out.indexOf(k), j = next ? out.indexOf(next) : -1;
    if (j > i) { out.splice(i, 1); out.splice(j, 0, k); }
  }
  return out;
}

export function abutments(list: Built[]) {
  const made = new Map<Built['S'], [Abutment | undefined, Abutment | undefined]>();
  const slot = (S: Built['S']) => { let s = made.get(S); if (!s) made.set(S, (s = [undefined, undefined])); return s; };
  for (const B of list) for (const spec of B.S.index === 0 ? B.seg.abutments ?? [] : []) {
    const other = list.find((N) => N.S === (spec.end ? B.S.next : B.S.prev));
    if (!B.open[spec.end] || !other || !other.seg.build) continue;
    const q = other.secs[Math.min(other.secs.length - 1, spec.end ? 5 : Math.max(0, other.secs.length - 6))].st;
    const A = new Abutment(spec, [q.x, q.z]);
    slot(B.S)[spec.end] = A; slot(other.S)[spec.end ? 0 : 1] = A;
  }
  return (r: Run) => { const s = made.get(r.S); if (s) { r.ends[0].wall = s[0]; r.ends[1].wall = s[1]; } return r; };
}
