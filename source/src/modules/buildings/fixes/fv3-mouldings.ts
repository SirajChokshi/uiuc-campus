import { outside, union } from '../carve.ts';
import { MeshBuf } from '../mesh.ts';
import type { Detail, Ids, Mass, Model, Run, Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import { MODE, TRIM, type Style, type Win } from '../style.ts';
import { basementOn } from './basement.ts';


type Span = [number, number];
interface Pane { s0: number; s1: number; y0: number; y1: number; win: Win }

type Lay = (model: Model, q: Mass, d: Detail, w: Wall, m: MeshBuf) => void;
let lay: Lay | undefined, probe: Probe | undefined;
export function lendMouldings(l: Lay) { lay = l; }

const SLIGHT = 0.08;
const over = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
const isRun = (w: Win) => (w.mode === MODE.ribbon || w.mode === MODE.curtain) && (w.lift ?? 0) > -1.5;
const counts = (w: Win | undefined): w is Win => !!w && w.mode !== MODE.none && w.mode !== MODE.parking && w.floorH > 0.1 && !(w.mode === MODE.curtain && (w.lift ?? 0) > -0.5);

class Probe extends MeshBuf {
  panes: Pane[] = [];
  wins = new Map<number, Win>();
  from = 0;
  constructor() { super(64); }
  override face() {}
  override faceTo() {}
  override box() {}
  override relief() {}
  private note(w: Win, bw: number, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number) {
    const fh = w.floorH, half = isRun(w) ? bw / 2 : Math.min(w.w, bw) / 2;
    for (let r = Math.floor((v0 + Math.max(0, this.from - y0)) / fh + 1e-3); r * fh < v0 + y1 - y0 - 1e-3; r++) {
      const lo = Math.max(y0, y0 - v0 + r * fh + w.sill), hi = Math.min(y1, y0 - v0 + r * fh + w.sill + w.h);
      if (hi - lo < 0.1 || hi < this.from) continue;
      for (let k = Math.floor(u0 / bw + 1e-3); k * bw < u0 + s1 - s0 - 1e-3; k++) {
        const mid = s0 + (k + 0.5) * bw - u0, a = Math.max(s0, mid - half), b = Math.min(s1, mid + half);
        if (b - a > 0.1) this.panes.push({ s0: a, s1: b, y0: lo, y1: hi, win: w });
      }
    }
  }
  override wall(e: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, o = 0, y1b = y1, y0b = y0) {
    const w = this.style ? this.wins.get(this.style) : undefined, bw = this.bay;
    if (!w || o || !(bw > 0.05) || y1 < this.from) return;
    if (this.cuts?.e !== e) { this.note(w, bw, s0, s1, y0, y1, u0, v0); return; }
    this.nv = this.ni = 0;
    super.wall(e, s0, s1, y0, y1, u0, v0, o, y1b, y0b);
    const f = this.f, along = (k: number) => (f[k] - e.a[0]) * e.tx + (f[k + 2] - e.a[1]) * e.tz;
    for (let i = 0; i < this.nv * 10; i += 40) if (f[i + 9]) this.note(w, bw, along(i), along(i + 20), f[i + 1], f[i + 21], f[i + 6], f[i + 7]);
  }
}

function reaches(q: Mass, st: Style, lo: number, hi: number) {
  const u0 = q.y0 + (st.ground?.h ?? 0), uy = u0 + st.floors * st.floorH;
  const zone = (w: Win | undefined, y0: number, H: number) => {
    if (!counts(w) || !(H > 0.1)) return false;
    const rows = Math.floor(H / w.floorH + 0.01);
    for (let r = Math.max(0, Math.floor((lo - y0) / w.floorH)); r < rows && y0 + r * w.floorH < hi; r++) {
      const b = y0 + r * w.floorH + w.sill;
      if (over(b, b + w.h, lo, hi) > SLIGHT) return true;
    }
    return false;
  };
  return zone(st.ground?.win, q.y0, st.ground?.h ?? 0) || zone(st.win, q.y0, st.ground?.h ?? 0) || zone(st.win, u0, uy - u0) || zone(st.top?.win, uy, st.top?.h ?? 0);
}

const seen = new WeakMap<Wall, { d: Detail; panes: Pane[] }>();
function panesOn(model: Model, q: Mass, d: Detail, w: Wall): Pane[] {
  const had = seen.get(w);
  if (had?.d === d) return had.panes;
  const panes: Pane[] = [];
  if (!lay) return panes;
  const p = (probe ??= new Probe()), was = [...d.ids];
  p.wins.clear(); p.panes = panes; p.from = q.y1 - 6;
  const B = basementOn(w);
  if (!B || [...d.ids.values()].some((l) => l.includes(B.was))) seen.set(w, { d, panes });
  const id = (x: Win | undefined, given: number) => { if (!counts(x) || (B && !given)) return 0; const i = B ? given : p.wins.size + 1; p.wins.set(i, x); return i; };
  try {
    for (const [st, [a, b, c]] of was) d.ids.set(st, [id(st.win, a), id(st.ground?.win, b), id(st.top?.win, c)] as Ids);
    for (const t of B?.stretches ?? []) if (t.up && counts(t.up.win)) p.wins.set(t.up.id, t.up.win);
    if (p.wins.size) lay(model, q, d, w, p);
  } finally { p.cuts = null; for (const [st, ids] of was) d.ids.set(st, ids); }
  return panes;
}

function panesAround(model: Model, q: Mass, d: Detail, walls: Wall[], lo: number, hi: number, skip: (i: number) => boolean) {
  const out: Pane[] = [], done = new Set<Wall>();
  if (![...d.ids.keys()].some((st) => reaches(q, st, lo, hi))) return out;
  walls.forEach((f, i) => {
    const w = f.arc?.wall ?? f;
    if (done.has(w) || skip(i)) return;
    done.add(w);
    const gaps = f.arc ? [] : [...(w.fit?.crests.filter((g) => g.back > 0).map((g): Span => [g.s0, g.s1]) ?? []), ...(w.fit?.crossings ?? [])];
    for (const p of panesOn(model, q, d, w)) {
      const mid = (p.s0 + p.s1) / 2;
      if (!gaps.some(([a, b]) => mid > a && mid < b)) out.push(p);
    }
  });
  return out;
}

const crownOf = (q: Mass, d: Detail) => (d.roof.slab ? d.roof.slab.y0 - 0.05 : d.roof.shape === 'flat' ? q.y1 + d.style.parapet - 0.25 : q.y1 - 0.05);

export function fitCornice(model: Model, q: Mass, d: Detail, walls: Wall[], k: number, y: number, h: number, skip: (i: number) => boolean): [number, number, number] {
  let head = -Infinity;
  for (const p of panesAround(model, q, d, walls, y - h, y, skip)) if (over(p.y0, p.y1, y - h, y) > SLIGHT) head = Math.max(head, p.y1);
  if (head === -Infinity) return [k, y, h];

  const least = Math.min(h, d.roof.eaves.length ? 0.4 : 0.25), flat = d.roof.shape === 'flat' && !d.roof.slab;
  const top = flat ? Math.min(y + 0.2, Math.max(y, head + 0.02 + least)) : y, H = Math.min(h, Math.max(least, top - head - 0.02));
  return [k * Math.sqrt(H / h), top, H];
}

export function fitStrip(model: Model, q: Mass, d: Detail, w: Wall, y: number, h: number) {
  if (!reaches(q, w.style, y - h, y)) return h;
  let head = -Infinity;
  for (const p of panesOn(model, q, d, w)) if (over(p.y0, p.y1, y - h, y) > SLIGHT) head = Math.max(head, p.y1);
  return Math.min(h, Math.max(0.15, y - head - 0.02));
}

export function fitBelt(model: Model, q: Mass, d: Detail, walls: Wall[], y: number, h: number, o: number, skip: (i: number) => boolean, band: (y: number, h: number, o: number) => void) {
  const panes = panesAround(model, q, d, walls, y - h / 2, y + h / 2, skip);
  const hit = panes.filter((p) => over(p.y0, p.y1, y - h / 2, y + h / 2) > SLIGHT);
  if (!hit.length) { band(y, h, o); return; }
  const st = d.style, flat = d.roof.shape === 'flat';
  let ceil = flat ? q.y1 + st.parapet - 0.25 : q.y1 - (d.roof.eaves.length ? 0.45 : 0.25);
  if (st.cornice > 0) { const [, top, H] = fitCornice(model, q, d, walls, st.cornice, crownOf(q, d), st.cornice * 1.5, skip); ceil = top - H - 0.08; }
  else if (d.roof.slab) ceil = d.roof.slab.y0 - 0.1;
  const floor = Math.max(q.y0 + st.plinthH + 0.3, Math.min(...hit.map((p) => p.y0)) - 1.6);
  const least = 0.14;
  let best: [number, number] | undefined, cost = Infinity;
  for (const air of [1, 0]) {
    const taken = union(panes.map((p): Span => [p.y0 - 0.02 - air * (p.win.trimBits & TRIM.sill ? 0.15 : 0.04), p.y1 + 0.02 + air * (p.win.trimBits & (TRIM.lintel | TRIM.keystone | TRIM.surround) ? 0.22 : 0.04)]));
    for (const [a, b] of outside(floor, ceil, taken)) {
      const room = b - a - 0.03;
      if (room < least) continue;
      const H = Math.min(h, room), c = Math.min(b - 0.03 - H / 2, Math.max(a + H / 2, y)), price = Math.abs(c - y) + (h - H);
      if (price < cost) { cost = price; best = [c, H]; }
    }
    if (best) break;
  }
  if (best) band(best[0], best[1], o);
}

export function fitBrackets(model: Model, q: Mass, d: Detail, w: Wall, r: Run, yy: number): { c: number; covers: (t: number) => boolean } {
  const c = w.style.cornice, top = yy - c * 0.3, foot = yy - c * 1.4 - 0.2, none = () => false;
  if (!reaches(q, w.style, foot, top)) return { c, covers: none };
  const panes = panesOn(model, q, d, w).filter((p) => over(p.s0, p.s1, r.s0, r.s1) > 0 && over(p.y0, p.y1, foot, top) > 0.2);
  if (!panes.length) return { c, covers: none };
  const k = (yy - 0.22 - Math.max(...panes.map((p) => p.y1))) / 1.4;
  if (k >= 0.2) return { c: Math.min(c, k), covers: none };
  return { c, covers: (t) => panes.some((p) => over(p.s0, p.s1, t - 0.1, t + 0.1) > 0.02) };
}
