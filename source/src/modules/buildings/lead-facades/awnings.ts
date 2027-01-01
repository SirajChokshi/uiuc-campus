import { MeshBuf } from '../mesh.ts';
import type { Door, Model, Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import { MODE, type Win } from '../style.ts';
import { basementOn, laysBasement } from '../fixes/basement.ts';
import { awningLayer } from '../fixes/clearance.ts';



interface Opening { s: number; y1: number }

function openingsOf(out: Opening[], w: Win, bw: number, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, upTo: number) {
  if (!(bw > 0.05) || !(w.floorH > 0.1)) return;
  for (let k = Math.floor(u0 / bw + 1e-3); k * bw < u0 + s1 - s0 - 1e-3; k++) {
    const s = s0 + (k + 0.5) * bw - u0;
    if (s < s0 || s >= s1) continue;
    for (let r = Math.floor(v0 / w.floorH + 1e-3); r * w.floorH < v0 + y1 - y0 - 1e-3; r++) {
      const hi = y0 - v0 + r * w.floorH + w.sill + w.h, probe = hi - Math.min(0.3, w.h / 2);
      if (hi <= upTo && probe >= y0 && probe < y1) out.push({ s, y1: hi });
    }
  }
}

class Probe extends MeshBuf {
  out: Opening[] = []; e!: Edge; upTo = 0; wins = new Map<number, Win>();
  constructor() { super(64); }
  override face() {}
  override faceTo() {}
  override box() {}
  override relief() {}
  override wall(e: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, o = 0, y1b = y1, y0b = y0) {
    const w = this.style ? this.wins.get(this.style) : undefined;
    if (!w || e !== this.e || o || y0 > this.upTo) return;
    if (this.cuts?.e !== e) { openingsOf(this.out, w, this.bay, s0, s1, y0, y1, u0, v0, this.upTo); return; }
    this.nv = this.ni = 0;
    super.wall(e, s0, s1, y0, y1, u0, v0, o, y1b, y0b);
    const f = this.f, along = (k: number) => (f[k] - e.a[0]) * e.tx + (f[k + 2] - e.a[1]) * e.tz;
    for (let i = 0; i < this.nv * 10; i += 40) if (f[i + 9]) openingsOf(this.out, w, f[i + 8], along(i), along(i + 20), f[i + 1], f[i + 21], f[i + 6], f[i + 7], this.upTo);
    this.nv = this.ni = 0;
  }
}
let probe: Probe | undefined;
const read = new WeakMap<Wall, Opening[]>();

function openingsOn(model: Model, w: Wall): Opening[] | undefined {
  const had = read.get(w);
  if (had) return had;
  const mi = model.detail!.findIndex((d) => d.walls.includes(w) || d.arcs?.some((A) => A.wall === w)), lay = awningLayer(model);
  if (mi < 0 || !lay || (basementOn(w) && !laysBasement(w))) return undefined;
  const d = model.detail![mi], q = model.masses[mi], st = w.style, out: Opening[] = [], p = (probe ??= new Probe()), was = [...d.ids], B = basementOn(w);
  read.set(w, out);
  p.out = out; p.e = w.e; p.wins.clear();
  p.upTo = q.y0 + (st.ground?.win.floorH ?? st.floorH) + 0.05;
  let n = 0;
  const id = (x: Win | undefined, real: number) => { if (!real || !x || x.mode === MODE.none) return 0; p.wins.set(++n, x); return n; };
  const kept = B && { was: B.was, ids: B.stretches.map((t) => [t.id, t.up?.id ?? 0]) };
  try {
    let mine = 0;
    for (const [S, [a, b, c]] of was) {
      const ids: [number, number, number] = [id(S.win, a), id(S.ground?.win, b), id(S.top?.win, c)];
      d.ids.set(S, ids);
      if (B && S === st) mine = ids[[a, b, c].indexOf(B.was)] ?? 0;
    }
    if (B) { B.was = mine; for (const t of B.stretches) { t.id = 0; if (t.up) t.up.id = id(t.up.win, t.up.id); } }
    lay(model, mi, w, p);
  } finally {
    p.cuts = null;
    for (const [S, ids] of was) d.ids.set(S, ids);
    if (B && kept) { B.was = kept.was; B.stretches.forEach((t, i) => { t.id = kept.ids[i][0]; if (t.up) t.up.id = kept.ids[i][1]; }); }
  }
  const panels = w.fit?.panels ?? [];
  panels.forEach((P, i) => {
    if (!P.win || !P.id || Math.abs(P.depth) > 0.01) return;
    const found: Opening[] = [];
    openingsOf(found, P.win, P.bw, P.a, P.a + P.n * P.bw, P.base, Math.min(P.loft?.from ?? P.y1, P.base + P.rows * P.win.floorH), 0, 0, p.upTo);
    const later = panels.slice(i + 1).filter((k) => Math.abs(k.depth) > 0.01 || k.win);
    for (const k of found) if (!later.some((h) => k.s > h.s0 && k.s < h.s1 && k.y1 - 0.3 > h.y0 && k.y1 - 0.3 < h.y1)) out.push(k);
  });
  return out;
}

export function awningSeats(model: Model, e: Edge, doors?: Door[], hw = 0): ((s: number, y: number) => Opening | undefined) | undefined {
  let w: Wall | undefined;
  for (const d of model.detail!) { w = d.walls.find((k) => k.e === e) ?? d.arcs?.find((A) => A.wall.e === e)?.wall; if (w) break; }
  const all = w && openingsOn(model, w);
  if (!all) return undefined;
  return (s, y) => all.find((k) => Math.abs(k.s - s) < 0.15 && Math.abs(k.y1 - y) < 0.6) ?? (doors?.some((o) => Math.abs(o.s - s) < hw + o.w / 2 && o.ground + o.rise + o.h > y - 2) ? { s, y1: y } : undefined);
}
