import { outside, union } from '../carve.ts';
import { onArc } from '../curve.ts';
import { MeshBuf, pt2 } from '../mesh.ts';
import type { Door, Model, Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import { MODE, TRIM, type Win } from '../style.ts';
import { basementOn } from './basement.ts';
import { fitStoop } from './clearance.ts';


interface Rect { s0: number; s1: number; y0: number; y1: number }
interface Pane extends Rect { side: number; below: number; above: number }
interface Face { skin: Rect[]; panes: Pane[]; blocks: Rect[] }

type Lay = (model: Model, mi: number, w: Wall, m: MeshBuf) => void;
let lay: Lay | undefined;
export function lendLampWalls(l: Lay) { lay = l; }

const HALF = 0.1, TALL = 0.36;
const JAMB: Partial<Record<Door['kind'], number>> = { surround: 0.45, arch: 0.5, portico: 0.3, recess: 0.35, vestibule: 0.5 };
const jambOf = (o: Door) => JAMB[o.kind] ?? (o.leaf === 'open' ? 0.2 : 0.12);
const paired = (o: Door) => o.kind === 'surround' || o.kind === 'arch' || o.kind === 'portico';

const over = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > 1e-3;
const meets = (a: Rect, b: Rect) => over(a.s0, a.s1, b.s0, b.s1) && over(a.y0, a.y1, b.y0, b.y1);
const holds = (r: Rect, s: number, y: number) => s >= r.s0 - 1e-3 && s <= r.s1 + 1e-3 && y >= r.y0 - 1e-3 && y <= r.y1 + 1e-3;
const isRun = (w: Win) => (w.mode === MODE.ribbon || w.mode === MODE.curtain) && w.lift !== -2;

function panesOf(out: Pane[], near: Rect, w: Win, bw: number, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number) {
  if (!(bw > 0.05) || !(w.floorH > 0.1) || !over(s0, s1, near.s0, near.s1) || !over(y0, y1, near.y0, near.y1)) return;
  const run = isRun(w), half = run ? bw / 2 : Math.min(w.w, bw) / 2, fh = w.floorH, t = w.trimBits;
  const side = run ? 0 : t & TRIM.shutters ? 0.11 + Math.max(0, Math.min(half * 0.9, 0.5, bw / 2 - half - 0.15)) : t & TRIM.surround ? 0.15 : 0.06;
  const below = t & TRIM.sill ? 0.15 : 0.06, above = t & (TRIM.lintel | TRIM.keystone) ? 0.28 : 0.08;
  for (let k = Math.floor((u0 + Math.max(0, near.s0 - s0)) / bw + 1e-3); k * bw < u0 + Math.min(s1, near.s1) - s0 - 1e-3; k++) {
    const mid = s0 + (k + 0.5) * bw - u0, a = Math.max(s0, mid - half), b = Math.min(s1, mid + half);
    if (b - a < 0.05) continue;
    for (let r = Math.floor((v0 + Math.max(0, near.y0 - y0)) / fh + 1e-3); r * fh < v0 + Math.min(y1, near.y1) - y0 - 1e-3; r++) {
      const lo = y0 - v0 + r * fh + w.sill, p = Math.max(y0, lo), q = Math.min(y1, lo + w.h);
      if (q - p > 0.05 && over(p, q, near.y0, near.y1)) out.push({ s0: a, s1: b, y0: p, y1: q, side, below, above });
    }
  }
}

class Probe extends MeshBuf {
  into!: Face; near!: Rect; e!: Edge; wins = new Map<number, Win>();
  constructor() { super(64); }
  override face() {}
  override faceTo() {}
  override box() {}
  override relief() {}
  private take(style: number, bw: number, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number) {
    this.into.skin.push({ s0, s1, y0, y1 });
    const w = style ? this.wins.get(style) : undefined;
    if (w) panesOf(this.into.panes, this.near, w, bw, s0, s1, y0, y1, u0, v0);
  }
  override wall(e: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, o = 0, y1b = y1, y0b = y0) {
    const N = this.near;
    if (e !== this.e || o || !over(s0, s1, N.s0, N.s1) || !over(y0, y1, N.y0, N.y1)) return;
    if (this.cuts?.e !== e) { this.take(this.style, this.bay, s0, s1, y0, y1, u0, v0); return; }
    this.nv = this.ni = 0;
    super.wall(e, s0, s1, y0, y1, u0, v0, o, y1b, y0b);
    const f = this.f, along = (k: number) => (f[k] - e.a[0]) * e.tx + (f[k + 2] - e.a[1]) * e.tz;
    for (let i = 0; i < this.nv * 10; i += 40) this.take(f[i + 9], f[i + 8], along(i), along(i + 20), f[i + 1], f[i + 21], f[i + 6], f[i + 7]);
  }
}
let probe: Probe | undefined;

const wallOf = (o: Door) => o.wall.arc?.wall ?? o.wall;

function read(model: Model, o: Door, y: number): Face {
  const d = model.detail![o.mass], w = wallOf(o), seat = o.seat ?? 0, reach = o.w / 2 + 3.5;
  const near: Rect = { s0: o.s - reach, s1: o.s + reach, y0: y - 1, y1: y + TALL + 1 };
  const F: Face = { skin: [], panes: [], blocks: [] };
  if (!seat) {
    fitStoop(model, o);
    const p = (probe ??= new Probe()), was = [...d.ids], B = basementOn(w);
    p.into = F; p.near = near; p.e = w.e; p.wins.clear();
    let n = 0;
    const id = (x: Win | undefined, had: number) => { if (!had || !x || x.mode === MODE.none) return 0; p.wins.set(++n, x); return n; };
    const kept = B && { was: B.was, ids: B.stretches.map((t) => [t.id, t.up?.id ?? 0]) };
    try {
      let mine = 0;
      for (const [st, [a, b, c]] of was) {
        const ids: [number, number, number] = [id(st.win, a), id(st.ground?.win, b), id(st.top?.win, c)];
        d.ids.set(st, ids);
        if (B && st === w.style) mine = ids[[a, b, c].indexOf(B.was)] ?? 0;
      }
      if (B) { B.was = mine; for (const t of B.stretches) { t.id = id(t.low, t.id); if (t.up) t.up.id = id(t.up.win, t.up.id); } }
      lay!(model, o.mass, w, p);
    } finally {
      p.cuts = null;
      for (const [st, ids] of was) d.ids.set(st, ids);
      if (B && kept) { B.was = kept.was; B.stretches.forEach((t, i) => { t.id = kept.ids[i][0]; if (t.up) t.up.id = kept.ids[i][1]; }); }
    }
  }
  const fit = w.fit;
  if (fit) {
    fit.panels.forEach((P, i) => {
      const deep = Math.abs(P.depth) > 0.01;
      if (!meets(P, near) || (deep ? Math.abs(P.depth - seat) > 0.02 : seat || !P.win)) return;
      const top = P.loft?.from ?? P.y1, later = deep ? (P.holes ?? []) : fit.panels.slice(i + 1).filter((k) => Math.abs(k.depth) > 0.01 || k.win);
      F.skin.push({ s0: P.s0, s1: P.s1, y0: P.y0, y1: top });
      if (!P.win || !P.id) return;
      const found: Pane[] = [];
      panesOf(found, near, P.win, P.bw, P.a, P.a + P.n * P.bw, P.base, Math.min(top, P.base + P.rows * P.win.floorH), 0, 0);
      for (const k of found) {
        const mid = (k.y0 + k.y1) / 2, gone = union(later.filter((h) => h.y0 < mid && h.y1 > mid).map((h): [number, number] => [h.s0, h.s1]));
        for (const [a, b] of outside(k.s0, k.s1, gone)) F.panes.push({ ...k, s0: a, s1: b });
      }
    });
    for (const b of fit.bows) F.blocks.push(b);
    for (const b of fit.balconies) F.blocks.push({ s0: b.s0, s1: b.s1, y0: b.y - 0.1, y1: b.y + b.h });
    for (const k of fit.shades) F.blocks.push({ s0: k.s0, s1: k.s1, y0: k.y, y1: k.y + k.fascia + (k.kind === 'awning' ? Math.min(0.9, k.depth * 0.42) : 0) });
  }
  for (const k of model.doors!) if (k !== o && k.mass === o.mass && wallOf(k) === w) {
    const half = k.w / 2 + jambOf(k), foot = k.ground + k.rise;
    F.blocks.push({ s0: k.s - half, s1: k.s + half, y0: foot - 1, y1: foot + k.h + 0.3 });
  }
  return F;
}

function solid(F: Face, s: number, y: number, air: number) {
  const r: Rect = { s0: s - HALF, s1: s + HALF, y0: y, y1: y + TALL }, edge = HALF + 0.08 * air;
  for (const u of [s - edge, s + edge]) for (const v of [y + 0.02, y + TALL - 0.02]) if (!F.skin.some((k) => holds(k, u, v))) return false;
  if (F.blocks.some((k) => meets(r, k))) return false;
  return !F.panes.some((k) => over(r.s0, r.s1, k.s0 - k.side * air, k.s1 + k.side * air) && over(r.y0, r.y1, k.y0 - k.below * air, k.y1 + k.above * air));
}

function hugs(o: Door, s: number) {
  const A = o.wall.arc;
  if (!A) return true;
  const [x, z] = onArc(A, s), [u, v] = pt2(o.wall.e, s);
  return Math.hypot(x - u, z - v) < 0.12;
}

const faces = new WeakMap<Door, Face>();

export function lampSpot(model: Model, o: Door, s: number, y: number): number | undefined {
  if (!lay) return s;
  let F = faces.get(o);
  if (!F) faces.set(o, (F = read(model, o, y)));
  if (solid(F, s, y, 0)) return s;
  const dir = s < o.s ? -1 : 1, off = Math.abs(s - o.s), least = o.w / 2 + jambOf(o) + HALF + 0.06;
  const tries = [0, -0.1, 0.1, -0.2, 0.2, -0.3, 0.3, 0.4, 0.5, 0.6, 0.8, 1];
  for (const k of paired(o) ? [dir] : [dir, -dir]) for (const t of tries) {
    const gap = off + t, at = o.s + k * gap;
    if (gap >= least && hugs(o, at) && solid(F, at, y, 1)) return at;
  }
  return undefined;
}
