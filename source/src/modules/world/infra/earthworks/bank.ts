import { waterY, type Zone } from '../../areas.ts';
import type { Edge, GNode } from '../../graph.ts';
import type { Street } from '../../layout.ts';
import type { Model } from '../../model.ts';
import { L as Layer } from '../../surfaces.ts';
import { carryWalls } from '../../terrainfix/rail/seams-bridges.ts';
import { sweptHold } from '../../terrainfix/rail/swept-fill.ts';
import { Grid, clamp, hashStr, lerp, smooth } from '../../util.ts';
import type { InfraPlan } from '../plan.ts';
import type { Abut, Bed } from './meet.ts';
import { CREST, KEEP, REACH } from './shared.ts';

export interface Near { bed(st: Street): Bed; walls: Map<Street, Map<GNode, (nx: number, nz: number) => Abut>>; built(e: Edge, n: GNode): boolean }

export type Hold = 'grass' | 'riprap' | 'slab' | 'wall';
export const soft = (h: Hold) => h === 'grass' || h === 'riprap';

export interface Station {
  s: number; x: number; z: number;
  nx: number; nz: number;
  top: number;
  toe: number; low: number;
  foot: number; gy: number;
  gap: number;
  mid: number; saddle: number; join: number; theirs: number; theirToe: number; theirLow: number;
  hold: Hold;
  room: number;
  ditch: number; trail: number;
  yard: number;
  free: number;
  off: number;
}

export interface Scar { kind: 'gully' | 'path' | 'spill' | 'slip'; s0: number; s1: number; t0: number; t1: number; w: number; depth: number }

export interface Run { i0: number; i1: number; hold: Hold; plain: boolean }

export class Bank {
  M: Model; st: Street; d: number; key: number;
  S: Station[] = [];
  runs: Run[] = [];
  scars: Scar[] = [];
  culverts: number[] = [];
  s0: number; s1: number;
  abuts: [boolean, boolean];
  open: [boolean, boolean];
  private at = 0;

  bed: Bed;
  walls: [Abut | undefined, Abut | undefined] = [undefined, undefined];
  met: [boolean, boolean];
  private bare: [number, number] = [-1, -1];

  constructor(M: Model, st: Street, d: number, s0: number, s1: number, fills: Fills, near: Near) {
    this.M = M; this.st = st; this.d = d; this.s0 = s0; this.s1 = s1; this.bed = near.bed(st); this.fills = fills;
    this.key = hashStr(`${st.e.road.id}:${Math.round(st.e.a.x)}:${Math.round(st.e.a.z)}:${d}`) & 0xffff;
    const e = st.e, ends = [0, 1].map((k) => {
      const here = Math.abs(k ? s1 - e.line.len : s0) < 0.05, n = k ? e.b : e.a;
      const next = here && n.edges.some((q) => q !== e && q.cls === 'rail' && !q.hidden && M.L.streets[q.i].prof);
      const [, , dx, dz] = e.line.at(k ? s1 : s0);
      if (here) this.walls[k] = near.walls.get(st)?.get(n)?.(-dz * d, dx * d);
      const dist = here ? toBridge(M, e, n) : Infinity, met = dist < Infinity && near.built(e, n);
      return { bridge: here && n.edges.some((q) => q.bridge), open: !next, near: dist, met };
    });
    this.abuts = [ends[0].bridge, ends[1].bridge]; this.open = [ends[0].open, ends[1].open]; this.met = [ends[0].met, ends[1].met];
    const cuts = [s0, s1];
    for (const k of [0, 1]) {
      if (ends[k].met) continue;
      const left = (this.bare[k] = KEEP - ends[k].near);
      if (left > 0.3 && left < s1 - s0 - 0.3) cuts.push(k ? s1 - left : s0 + left);
    }
    cuts.sort((a, b) => a - b);
    const ss = [s0];
    for (let c = 1; c < cuts.length; c++) { const n = Math.max(1, Math.ceil((cuts[c] - cuts[c - 1]) / 3)); for (let i = 1; i <= n; i++) ss.push(lerp(cuts[c - 1], cuts[c], i / n)); }
    for (const s of ss) {
      const q = this.station(s, fills);
      q.free = smooth(KEEP, KEEP + 7, Math.min(ends[0].near + s - s0, ends[1].near + s1 - s));
      this.follow(q);
      this.refine(q);
      this.S.push(q);
    }
    this.classify();
  }

  private station(s: number, fills: Fills): Station {
    const { M } = this, L = M.L, st = this.st, e = st.e, [x, z, dx, dz] = e.line.at(s), nx = -dz * this.d, nz = dx * this.d;
    const deck = L.deck(st, s), up = deck - M.t.at(x, z), toe = L.toe(st, s, this.d, CREST), gy = M.t.at(x + nx * toe, z + nz * toe), top = deck + 0.03, low = gy - 0.3;
    const q: Station = { s, x, z, nx, nz, top, toe, low, foot: toe, gy, gap: 0, mid: toe, saddle: gy, join: 0, theirs: 0, theirToe: 0, theirLow: 0, hold: 'grass', room: 8, ditch: 0, trail: 0, yard: 0, free: 1, off: REACH };
    if (up < 0.25) return q;
    let best = Infinity, other: Street | null = null, os = 0, od = 0;
    for (const f of fills.at(x, z)) {
      if (f.st === st) continue;
      const h = f.st.e.line.probe(f.k, x, z), hs = h.s, off = Math.abs(h.off);
      if (h.d - off > 0.05 || off < 0.5 || off >= best || off > 24) continue;
      const [ox, oz, ex, ez] = f.st.e.line.at(hs);
      if ((ox - x) * nx + (oz - z) * nz < 0 || Math.abs(ex * dx + ez * dz) < 0.9) continue;
      if (!f.st.vis?.some(([a, b]) => hs > a - 0.5 && hs < b + 0.5)) continue;
      best = off; other = f.st; os = hs; od = (x - ox) * -ez + (z - oz) * ex > 0 ? 1 : -1;
    }
    if (other) {
      const tt = L.toe(other, os, od, CREST), ty = L.deck(other, os) + 0.03, tl = M.t.at(x + nx * (best - tt), z + nz * (best - tt)) - 0.3;
      const w = 1 - smooth(toe + tt - 1.5, toe + tt + 1.5, best);
      if (w > 0 && (deck - gy > 0.3 || ty - gy > 0.3)) {
        q.gap = best; q.join = w; q.theirs = ty; q.theirToe = tt; q.theirLow = tl;
        q.mid = best / 2;
        const g = M.t.at(x + nx * q.mid, z + nz * q.mid), union = Math.max(g, plane(top, toe, low, q.mid), plane(ty, tt, tl, best - q.mid));
        const ridge = Math.min(top, ty);
        q.saddle = Math.max(union, lerp(union, Math.max(union, ridge), 0.6 * (1 - smooth(5, 14, best))));
      }
    }
    return q;
  }

  private kept(a: Station, b: Station) { return b.s - this.s0 <= this.bare[0] + 0.5 || this.s1 - a.s <= this.bare[1] + 0.5; }
  private follow(q: Station) {
    if (!this.walls[0] && !this.walls[1]) { q.off = REACH; return; }
    const k = !this.walls[1] || (this.walls[0] && q.s - this.s0 < this.s1 - q.s) ? 0 : 1;
    q.off = Math.min(REACH, k ? this.s1 - q.s : q.s - this.s0);
  }
  wallNear(s: number) { return this.walls[!this.walls[1] || (this.walls[0] && s - this.s0 < this.s1 - s) ? 0 : 1]; }
  private refine(q: Station) {
    const l = this.S[this.S.length - 1];
    if (!l || q.s - l.s < 2 || Math.abs(q.toe - l.toe) < 1.5) return;
    const m = this.station((l.s + q.s) / 2, this.fills);
    m.free = (l.free + q.free) / 2; this.follow(m);
    this.refine(m); this.S.push(m); this.refine(q);
  }
  private fills: Fills;

  rise(i: number) { const q = this.S[i]; return q.top - q.gy; }

  private classify() {
    const { S, M } = this, n = S.length, L = M.L;
    const want: Hold[] = S.map((q) => {
      const h = Math.max(0, q.top - 0.03 - M.t.at(q.x, q.z)), run = toeOf(this, q) - CREST, full = 0.4 + h * 1.4;
      if (q.join > 0.3 || h < 0.8) return 'grass';
      if (h + 0.35 > run * 1.5 + 0.3) return 'wall';
      const fx = q.x + q.nx * q.toe, fz = q.z + q.nz * q.toe;
      if (h > 1.2 && L.band(fx, fz)?.key === 'sidewalk') return 'wall';
      if (h > 1.2 && run < full * 0.8) return 'riprap';
      return 'grass';
    });
    for (const k of [0, 1]) {
      if (!this.abuts[k]) continue;
      const pick = ((this.key >>> 3) + k * 2) % 5;
      if (pick > 2) continue;
      const kind: Hold = pick === 0 ? 'slab' : 'riprap', len = KEEP + 10 + ((this.key >>> (k + 5)) % 7);
      const ok = (q: Station, i: number) => (k ? this.s1 - q.s : q.s - this.s0) < len && want[i] !== 'wall' && q.join === 0 && this.rise(i) > 1.2;
      if (S.filter((q, i) => ok(q, i) && q.free > 0).length < 3) continue;
      S.forEach((q, i) => { if (ok(q, i)) want[i] = kind; });
    }
    for (let pass = 0; pass < 8; pass++) {
      const g: { a: number; b: number; h: Hold }[] = [];
      want.forEach((h, i) => { const l = g[g.length - 1]; if (l && l.h === h) l.b = i; else g.push({ a: i, b: i, h }); });
      const len = (c?: { a: number; b: number }) => (c ? S[c.b].s - S[c.a].s + 3 : -1);
      if (g.length < 2) break;
      const held = (c: { a: number; b: number; h: Hold }) => c.h === 'wall' && S.slice(c.a, c.b + 1).some((q) => toeOf(this, q) - CREST < 1.1 && q.top - q.gy > 1.5);
      const c = g.filter((c) => len(c) < 10 && !held(c)).sort((x, y) => len(x) - len(y))[0];
      if (!c) break;
      const k = g.indexOf(c), to = len(g[k - 1]) >= len(g[k + 1]) ? g[k - 1].h : g[k + 1].h;
      for (let i = c.a; i <= c.b; i++) want[i] = to;
    }
    carryWalls(S, want);
    S.forEach((q, i) => { q.hold = want[i]; });

    for (let i = 0; i < n; i++) {
      const q = S[i];
      let sum = 0, w = 0;
      for (let k = -2; k <= 2; k++) { const o = S[clamp(i + k, 0, n - 1)]; if (o.hold !== q.hold) continue; const f = 3 - Math.abs(k); sum += o.toe * f; w += f; }
      const give = q.hold === 'grass' ? Math.min(0.45, (q.toe - CREST) * 0.15) : 0.45, t = lerp(q.toe, clamp(sum / w, q.toe - give, q.toe + give), ease(this, q));
      const r = Math.max(0.05, t - CREST), drop = q.top - q.low;
      q.foot = CREST + r * (drop > 0.35 ? clamp((drop - 0.3) / drop, 0.3, 1) : 1);
      if (q.hold === 'wall') q.foot = Math.max(CREST + 0.3, t);
      if (q.hold === 'slab') q.foot = CREST + r * clamp((drop - 0.3) / Math.max(drop, 0.35), 0.3, 1);
      const W = q.off < REACH ? this.wallNear(q.s) : undefined;
      if (W && q.join < 0.3) {
        const f = hold(q.off);
        if (q.hold === 'wall') {
          if (W.o0 > CREST && W.o1 - W.o0 < 2.5) q.foot = lerp(q.foot, (W.winged ? W.o1 : W.o0) - 0.05, f);
        } else if (W.winged) {
          const to = Math.max(W.o0 + 0.8, W.o1 + 0.5), o = lerp(q.foot, to, f);
          q.foot = !(W.sweep && q.off < 4) && o > q.toe + 0.3 && M.L.onRoad(q.x + q.nx * (o + 0.3), q.z + q.nz * (o + 0.3), 0.2) && q.off > 0.5 ? q.foot : o;
        }
      }
      q.gy = M.t.at(q.x + q.nx * q.foot, q.z + q.nz * q.foot);
    }
    const cell = (i: number): [Hold, boolean] => {
      const a = S[i], b = S[i + 1], plain = a.free === 0 && b.free === 0 && this.kept(a, b);
      if (plain) { const r = lerp(a.toe - CREST, b.toe - CREST, 0.5), h = lerp(a.top - a.low, b.top - b.low, 0.5); return [h > r * 1.5 + 0.3 ? 'wall' : 'grass', true]; }
      return [a.free < b.free ? b.hold : a.hold, false];
    };
    for (let i = 0; i < n - 1; i++) {
      const [hold, plain] = cell(i), l = this.runs[this.runs.length - 1];
      if (l && l.hold === hold && l.plain === plain) l.i1 = i + 1; else this.runs.push({ i0: i, i1: i + 1, hold, plain });
    }
  }

  survey(p: InfraPlan) {
    const { S, M } = this;
    for (let i = 0; i < S.length; i++) {
      const q = S[i];
      if (q.join > 0) { q.room = 0; continue; }
      q.yard = M.zones.at(q.x + q.nx * (q.foot + 0.5), q.z + q.nz * (q.foot + 0.5))?.s.layer === Layer.gravel ? 1 : 0;
      if (q.top - q.gy < 0.2) {
        q.room = clearAt(p, q.x + q.nx * (q.foot + 2), q.z + q.nz * (q.foot + 2), this.st.e) ? 2 : 0;
        continue;
      }
      let room = 0;
      for (const r of [1, 2, 3.5, 5, 7]) {
        const x = q.x + q.nx * (q.foot + r), z = q.z + q.nz * (q.foot + r);
        if (!clearAt(p, x, z, this.st.e) || M.zones.at(x + q.nx * 3, z + q.nz * 3)?.water) break;
        room = r;
      }
      q.room = room;
      if (q.free > 0.99 && q.hold === 'grass' && room >= 3.5 && q.top - q.gy > 1.0) {
        const out = M.t.at(q.x + q.nx * (q.foot + 12), q.z + q.nz * (q.foot + 12)) - q.gy;
        if (out > -0.8 && q.top - q.gy > 1.2) q.ditch = 1;
      }
    }
    const D = S.map((q) => q.ditch);
    for (let i = 0; i < S.length;) {
      if (!D[i]) { i++; continue; }
      let j = i; while (j + 1 < S.length && D[j + 1]) j++;
      if (S[j].s - S[i].s < 21) for (let k = i; k <= j; k++) S[k].ditch = 0;
      else for (let k = i; k <= j; k++) { const m = Math.min(S[k].s - S[i].s, S[j].s - S[k].s); S[k].ditch = m === 0 ? 0 : smooth(0, 7, m); }
      i = j + 1;
    }
  }

  cellAt(s: number) {
    const S = this.S, n = S.length - 2;
    let i = clamp(this.at, 0, n);
    if (s < S[i].s || s > S[i + 1].s) { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S[m].s <= s) lo = m; else hi = m - 1; } i = lo; }
    return (this.at = i);
  }
  sect(s: number, out: Station): Station {
    const i = this.cellAt(s), a = this.S[i], b = this.S[i + 1], t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1);
    const e = this.st.e, [x, z, dx, dz] = e.line.at(s);
    out.s = s; out.x = x; out.z = z; out.nx = -dz * this.d; out.nz = dx * this.d;
    out.top = this.M.L.deck(this.st, s) + 0.03;
    for (const k of LERPED) out[k] = a[k] + (b[k] - a[k]) * t;
    if (a.join === 0 || b.join === 0) {
      const o = a.join ? a : b;
      if (o.join) { out.gap = o.gap; out.mid = o.mid; out.saddle = o.saddle; out.theirs = o.theirs; out.theirToe = o.theirToe; out.theirLow = o.theirLow; }
    }
    out.hold = t < 0.5 ? a.hold : b.hold;
    this.follow(out);
    out.gy = this.M.t.at(x + out.nx * out.foot, z + out.nz * out.foot);
    return out;
  }
  run(i: number) { return this.runs.find((r) => i >= r.i0 && i < r.i1) ?? this.runs[this.runs.length - 1]; }
}
const LERPED = ['toe', 'low', 'foot', 'gy', 'gap', 'mid', 'saddle', 'join', 'theirs', 'theirToe', 'theirLow', 'room', 'ditch', 'trail', 'yard', 'free'] as const;

export const hold = (off: number) => 1 - smooth(0.6, REACH, off);
export const ease = (B: Bank, q: Station) => (B.met[q.s - B.s0 < B.s1 - q.s ? 0 : 1] ? 1 - 0.7 * hold(q.off) : q.free);
export function banked(B: Bank, q: Station, o: number, y: number, g: number, under = 0.28) {
  const w = B.wallNear(q.s);
  if (!w) return y;
  if (!w.winged) {
    return lerp(y, Math.min(w.top(o) - 0.08, y), o < w.o0 ? hold(q.off) : 0);
  }
  const want = o <= w.o1 ? Math.max(g, w.top(o) - under) : lerp(w.top(w.o1) - under, g, clamp((o - w.o1) / 0.5, 0, 1));
  const at = w.back(o);
  const f = w.sweep ? sweptHold(q.off, o, q.foot) : hold(Math.max(0, q.off - Math.max(0, at - 0.3)));
  return lerp(y, want, f);
}
const toeOf = (B: Bank, q: Station) => {
  if (q.off > 4) return q.toe;
  const w = B.wallNear(q.s);
  return w?.winged && w.o1 - w.o0 > 2 ? Math.max(q.toe, w.o1 - 0.3) : q.toe;
};

export const plane = (top: number, toe: number, low: number, o: number) => (o <= CREST ? top : o >= toe ? -Infinity : lerp(top, low, (o - CREST) / (toe - CREST)));

export function softZone(z: Zone | undefined) { return !z || (!z.water && !z.hard && !z.patch && /grass|park|wood|other/.test(z.a.kind) && (z.a.kind !== 'other' || z.s.key !== 'concrete')); }

export function clearAt(p: InfraPlan, x: number, z: number, self?: Edge) {
  const M = p.M, L = M.L;
  if (x < M.t.x0 || x > M.t.x1 || z < M.t.z0 || z > M.t.z1) return false;
  if (L.onRoad(x, z, 1) || L.band(x, z) || M.F.inBuilding(x, z, 1) || p.claimed(x, z)) return false;
  if (!softZone(M.zones.at(x, z))) return false;
  const cs = L.cover.at(x, z);
  for (let i = 0; i < cs.length; i++) {
    const e = cs[i].st.e;
    if (e === self || e.hidden || e.cls === 'drive') continue;
    if (e.line.probe(cs[i].k, x, z).d < e.hw + 0.8) return false;
  }
  return true;
}

export function mouth(h: number, run: number) {
  const R = clamp(h * 0.2, 0.32, 0.6), H = 2 * R + 0.5;
  return { R, H, W: 2 * R + 1.4, back: Math.min(run * 0.4, (H * 0.55 / Math.max(0.5, h)) * run) };
}

export const levelAt = (M: Model, x: number, z: number) => { const q = M.zones.at(x, z); return q ? (q.water ? waterY(q, M.t, x, z) : M.t.at(x, z) + q.lift) : M.t.at(x, z); };

export type Fills = Grid<{ st: Street; k: number }>;
export function fillsOf(list: Street[]): Fills {
  const g: Fills = new Grid(32);
  for (const st of list) { const p = st.e.line.p; for (let k = 0; k < p.length - 1; k++) g.add({ st, k }, Math.min(p[k][0], p[k + 1][0]) - 24, Math.min(p[k][1], p[k + 1][1]) - 24, Math.max(p[k][0], p[k + 1][0]) + 24, Math.max(p[k][1], p[k + 1][1]) + 24); }
  return g;
}

export function bridgeFrom(M: Model, seen: Edge, n: GNode, acc = 0): Edge | undefined {
  const b = n.edges.find((e) => e !== seen && e.bridge);
  if (b) return b;
  for (const e of n.edges) if (e !== seen && e.cls === 'rail' && !e.hidden && M.L.streets[e.i].prof && e.line.len > 0.01 && acc + e.line.len < KEEP + 17) { const f = bridgeFrom(M, e, e.a === n ? e.b : e.a, acc + e.line.len); if (f) return f; }
  return undefined;
}

export function toBridge(M: Model, seen: Edge, n: GNode, acc = 0): number {
  let best = Infinity;
  if (n.edges.some((e) => e !== seen && e.bridge)) return acc;
  for (const e of n.edges) if (e !== seen && e.cls === 'rail' && !e.hidden && M.L.streets[e.i].prof && e.line.len > 0.01 && acc + e.line.len < KEEP + 17) best = Math.min(best, toBridge(M, e, e.a === n ? e.b : e.a, acc + e.line.len));
  return best;
}
