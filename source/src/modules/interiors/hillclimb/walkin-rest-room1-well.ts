
import type { XZ } from '../../../core/data.ts';
import { cutOf } from '../climb/sidegrade-fit.ts';
import type { Rim, Tread, Well } from '../climb/sidegrade-well.ts';
import { clamp, rCenter, rectOf, type Rect } from '../geom.ts';
import type { Exit, Plan } from '../plan.ts';

export interface Box { u0: number; u1: number; v0: number; v1: number }
export type Way4 = 0 | 1 | 2 | 3;
export const DU = [1, 0, -1, 0], DV = [0, 1, 0, -1];
export interface Leg { b: Box; d: Way4; n: number }
export interface End { reach: number; lean: number; half: number; through: boolean }

export const box = (u0: number, u1: number, v0: number, v1: number): Box => ({ u0: Math.min(u0, u1), u1: Math.max(u0, u1), v0: Math.min(v0, v1), v1: Math.max(v0, v1) });
export function past(b: Box, d: Way4, from: number, to: number, c0 = d & 1 ? b.u0 : b.v0, c1 = d & 1 ? b.u1 : b.v1): Box {
  const f = edge(b, d), s = d < 2 ? 1 : -1, a = f + s * from, z = f + s * to;
  return d & 1 ? box(c0, c1, a, z) : box(a, z, c0, c1);
}
export const edge = (b: Box, d: Way4) => (d === 0 ? b.u1 : d === 1 ? b.v1 : d === 2 ? b.u0 : b.v0);
export const across = (b: Box, d: Way4): [number, number] => (d & 1 ? [b.u0, b.u1] : [b.v0, b.v1]);
export const lengthOf = (b: Box, d: Way4) => (d & 1 ? b.v1 - b.v0 : b.u1 - b.u0);
export const widthOf = (b: Box, d: Way4) => (d & 1 ? b.u1 - b.u0 : b.v1 - b.v0);
export const areaOf = (b: Box) => Math.max(0, b.u1 - b.u0) * Math.max(0, b.v1 - b.v0);
export const meets = (a: Box, b: Box, pad = 0) => a.u0 < b.u1 + pad && b.u0 < a.u1 + pad && a.v0 < b.v1 + pad && b.v0 < a.v1 + pad;
export const holds = (b: Box, u: number, v: number) => u >= b.u0 && u <= b.u1 && v >= b.v0 && v <= b.v1;
export const beyond = (b: Box, d: Way4, k: number, c: number): [number, number] => { const a = edge(b, d) + (d < 2 ? k : -k); return d & 1 ? [c, a] : [a, c]; };

export class Frame {
  o: XZ; ax: 0 | 1; s: 1 | -1;
  constructor(exit: Exit) {
    const n = exit.door.n;
    this.o = exit.door.at; this.ax = Math.abs(n[0]) >= Math.abs(n[1]) ? 0 : 1; this.s = n[this.ax] >= 0 ? 1 : -1;
  }
  at(u: number, v: number): XZ { const p: XZ = [0, 0]; p[this.ax] = this.o[this.ax] + this.s * u; p[1 - this.ax] = this.o[1 - this.ax] + v; return p; }
  of(p: XZ): [number, number] { return [(p[this.ax] - this.o[this.ax]) * this.s, p[1 - this.ax] - this.o[1 - this.ax]]; }
  dir(d: Way4): XZ { const p: XZ = [0, 0]; p[this.ax] = this.s * DU[d] + 0; p[1 - this.ax] = DV[d]; return p; }
  rect(b: Box): Rect { return rectOf([this.at(b.u0, b.v0), this.at(b.u1, b.v1)]); }
  box(r: Rect): Box { const a = this.of([r.x0, r.z0]), b = this.of([r.x1, r.z1]); return box(a[0], b[0], a[1], b[1]); }
  lean(exit: Exit, v: number) { const n = exit.door.n, p = this.at(0, v); return (p[0] - this.o[0]) * n[1] - (p[1] - this.o[1]) * n[0]; }
}

export interface Shape { legs: Leg[]; top: [number, number]; tread: number; end: End }

const ends = new WeakMap<Well, End>();
export const endFor = (w: Well) => ends.get(w);

export const HEADROOM = 1.9;
export function headOf(plan: Plan, exit: Exit, drop: number) {
  const cut = cutOf(exit), ceil = plan.rooms[exit.door.a].h, h = Math.abs(drop);
  if (!cut) return 0;
  return drop < 0 ? Math.min(cut.y1 - drop, ceil - 0.04, Math.max(ceil - 0.44, h + 2.05)) : cut.y1 - drop;
}

export function build(plan: Plan, exit: Exit, drop: number, shape: Shape, inside: (x: number, z: number) => boolean): Well | null {
  const cut = cutOf(exit), n = shape.legs.reduce((s, l) => s + l.n, 0);
  if (!cut || !n) return null;
  const F = new Frame(exit), by = drop / n, treads: Tread[] = [], path: XZ[] = [];
  let k = 0, width = Infinity;
  for (const l of shape.legs) {
    const up = F.dir(l.d);
    if (!l.n) treads.push({ r: F.rect(l.b), y: -drop + k * by, up, flat: true });
    else {
      const m = l.n - 1, step = lengthOf(l.b, l.d) / Math.max(1, m), [c0, c1] = across(l.b, l.d), back = edge(l.b, ((l.d + 2) & 3) as Way4), s = l.d < 2 ? 1 : -1;
      width = Math.min(width, c1 - c0);
      for (let i = 0; i < m; i++) {
        const a = back + s * i * step, z = back + s * (i + 1) * step;
        treads.push({ r: F.rect(l.d & 1 ? box(c0, c1, a, z) : box(a, z, c0, c1)), y: -drop + ++k * by, up, flat: false });
      }
      k++;
    }
    path.push(rCenter(F.rect(l.b)));
  }
  const top = F.at(...shape.top), pad = shape.legs[0].b, next = shape.legs[1] ?? shape.legs[0], last = shape.legs[shape.legs.length - 1];
  path.push(top);
  const deep = pad.u1, lands = deep >= 1.15 - 1e-6;
  const lane = (next.b.v0 + next.b.v1) / 2, mid = clamp(next.d === 0 ? lane : 0, pad.v0 + 0.45, Math.max(pad.v0 + 0.45, pad.v1 - 0.45));
  const stand = lands ? F.at(next.d === 0 ? clamp(deep - 0.55, 0.75, 2.2) : clamp((next.b.u0 + next.b.u1) / 2, 0.6, deep - 0.4), mid) : top;
  path[0] = lands ? stand : rCenter(treads[0].r);
  const legs = shape.legs.filter((l) => areaOf(l.b) > 1e-6).map((l) => F.rect(l.b));
  const straight = shape.end.through && shape.legs.every((l) => l.d === 0);
  const w: Well = {
    exit, cut, room: exit.door.a, drop, rise: Math.abs(by), n, tread: shape.tread, width, head: headOf(plan, exit, drop),
    run: straight ? last.b.u1 : 0, lands, treads, legs, rims: rimsOf(treads, F, exit, last, inside),
    box: rectOf(legs.flatMap((r): XZ[] => [[r.x0, r.z0], [r.x1, r.z1]])), stand, face: F.dir(next.d), top, path,
  };
  ends.set(w, shape.end);
  return w;
}

const DIRS: XZ[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);

function rimsOf(treads: Tread[], F: Frame, exit: Exit, last: Leg, inside: (x: number, z: number) => boolean): Rim[] {
  const out: Rim[] = [], door = exit.door, up = F.dir(last.d), back = F.dir(2), head = F.rect(last.b);
  const side = (r: Rect, d: XZ) => (d[0] + d[1] > 0 ? hi(r, d[0] ? 0 : 1) : lo(r, d[0] ? 0 : 1));
  treads.forEach((t, of) => {
    for (const d of DIRS) {
      const ax = d[0] ? 0 : 1, cx = 1 - ax, at = side(t.r, d);
      let open: [number, number][] = [[lo(t.r, cx), hi(t.r, cx)]];
      for (const o of treads) {
        if (o === t || Math.abs(side(o.r, [-d[0], -d[1]]) - at) > 1e-4) continue;
        const a = lo(o.r, cx), b = hi(o.r, cx);
        open = open.flatMap(([p, q]): [number, number][] => (b <= p || a >= q ? [[p, q]] : ([[p, Math.min(q, a)], [Math.max(p, b), q]] as [number, number][]).filter(([m, n]) => n - m > 1e-3)));
      }
      const isHead = d[0] === up[0] && d[1] === up[1] && Math.abs(at - side(head, d)) < 1e-4 && of === treads.length - 1;
      const isDoor = d[0] === back[0] && d[1] === back[1] && of === 0;
      for (const [p, q] of open) {
        const P = (c: number, o = 0): XZ => (ax ? [c, at + d[1] * o] : [at + d[0] * o, c]);
        const kind = (c: number) => (isDoor && Math.abs(c - door.at[cx]) < door.w / 2 ? 2 : inside(...P(c, 0.1)) ? 0 : 1);
        const m = Math.max(1, Math.ceil((q - p) / 0.1)), w = (q - p) / m;
        for (let i = 0; i < m;) {
          const k = kind(p + (i + 0.5) * w);
          let j = i + 1;
          while (j < m && kind(p + (j + 0.5) * w) === k) j++;
          out.push({ a: P(p + i * w), b: P(p + j * w), out: d, y: t.y, of, walled: k > 0, head: isHead, door: k === 2 });
          i = j;
        }
      }
    }
  });
  return out;
}

export function join(a: Well, b: Well) {
  if (Math.abs(a.drop - b.drop) > 0.02) return;
  const trim = (w: Well, o: Well) => {
    const out: Rim[] = [];
    for (const r of w.rims) {
      const cx = r.out[0] ? 1 : 0, ax = 1 - cx, at = r.a[ax];
      let open: [number, number][] = [[Math.min(r.a[cx], r.b[cx]), Math.max(r.a[cx], r.b[cx])]];
      if (!r.head && !r.door) for (const q of o.rims) {
        if (q.out[0] !== -r.out[0] || q.out[1] !== -r.out[1] || Math.abs(q.a[ax] - at) > 0.02 || Math.abs(q.y - r.y) > 0.02) continue;
        const m = Math.min(q.a[cx], q.b[cx]), n = Math.max(q.a[cx], q.b[cx]);
        open = open.flatMap(([p, s]): [number, number][] => (n <= p || m >= s ? [[p, s]] : ([[p, Math.min(s, m)], [Math.max(p, n), s]] as [number, number][]).filter(([x, y]) => y - x > 0.02)));
      }
      for (const [p, s] of open) out.push({ ...r, a: ax ? [p, at] : [at, p], b: ax ? [s, at] : [at, s] });
    }
    return out;
  };
  const A = trim(a, b), B = trim(b, a);
  a.rims = A; b.rims = B;
}
