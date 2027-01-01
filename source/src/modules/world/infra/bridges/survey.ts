import type { XZ } from '../../../../core/data.ts';
import { underBridge } from '../../creek/index.ts';
import type { Cls, Edge } from '../../graph.ts';
import { CURB_H, CURB_W, PATH_Y, ROAD_Y, sideW, type Street } from '../../layout.ts';
import type { Model } from '../../model.ts';
import { watersOf, type Body } from '../../realism/water-site.ts';
import type { Terrain } from '../../terrain.ts';
import { clamp, hashStr, inRing, lerp } from '../../util.ts';
import type { InfraPlan } from '../plan.ts';
import { Axis } from './geo.ts';
import { knownOf, type Guard, type Known, type Style } from './known.ts';

export const HEADROOM = 4.2, WALKROOM = 2.4;
export const isHeavy = (b: Pick<Bridge, 'cls' | 'high' | 'style'>) => b.cls === 'rail' || (b.cls === 'drive' && b.high >= 1.3 && b.style !== 'arch' && b.style !== 'masonry' && b.style !== 'flat');

export interface Under {
  st: Street; e: Edge;
  s: number; half: number;
  skew: number;
  dir: number;
  room: number;
  lane0: number; lane1: number;
}

export interface Support { s: number; skew: number; kind: 'pier' | 'wall' }

export interface EndPlan {
  k: 0 | 1;
  fill?: Street;
  toe: [number, number];
  through: boolean;
  s: number;
  rise: number;
  open: boolean;
  drain?: number;
  seat?: { reach: number; flank: number; run?: [number, number]; at: [number, number]; flare: [number, number]; cap: number };
}

export interface Side {
  d: number;
  w: number;
  h: number;
  out: number;
  runs: [number, number][];
  guard: Guard;
  mate?: string;
}

export interface Solid { a: XZ; b: XZ; t: number; y0: number; y1: number }
export interface Wing { end: EndPlan; d: number; a: XZ; b: XZ; top0: number; top1: number; g0: number; g1: number;   face: number; }
export interface Lamp { s: number; o: number; y: number; mount: 'wall' | 'soffit'; d: number }
export interface Placard { s: number; o: number; y: number; d: number; text: string; cell: number }

export interface Bank {
  walled: boolean;
  stoned: boolean;
  proud: number;
  level: (x: number, z: number) => number;
  wet: (x: number, z: number) => boolean;
}

export interface Bridge {
  id: string; st: Street; cls: Cls; A: Axis; len: number;
  mates: { st: Street; o: number }[];
  style: Style; known: Known; ramp: boolean;
  paint: number; rail: number; wear: number; seed: number;
  sides: [Side, Side];
  top: number;
  depth: number;
  under: Under[];
  over: boolean;
  supports: Support[];
  ends: [EndPlan, EndPlan];
  high: number;
  water: [number, number] | null;
  bank: Bank | null;
  lamps: Lamp[]; placards: Placard[];
  solids: Solid[];
  paving: [number, number, number, number][];
  wings: Wing[];
  deck: (s: number) => number;
  ground: (s: number, o?: number) => number;
  t: Terrain;
}

const isBridge = (st: Street) => !!st.prof && !st.terraced && !st.boardwalk && !st.e.hidden && (st.e.cls !== 'rail' || st.e.bridge);
const TMP = { s: 0, d: 0, off: 0 };

export class Below {
  M: Model; own: Set<Street>; deck: number;
  constructor(M: Model, own: Set<Street>, deck: number) { this.M = M; this.own = own; this.deck = deck; }
  private low(st: Street, s: number, x: number, z: number) {
    if (this.own.has(st)) return false;
    return !st.prof || this.M.L.deck(st, s) < this.deck - 1.5 || (!st.e.bridge && this.M.L.deck(st, s) - this.M.t.at(x, z) < 0.8);
  }
  hit(x: number, z: number, road = 0, path = 0): number {
    const L = this.M.L;
    let r = 0;
    for (const j of L.jGrid.at(x, z)) if ((j.y === undefined || j.y < this.deck - 1.5) && inRing(j.ring, x, z)) return 2;
    if (road > 0) for (const j of L.jGrid.at(x, z)) if (j.y === undefined && (inRing(j.ring, x + road, z) || inRing(j.ring, x - road, z) || inRing(j.ring, x, z + road) || inRing(j.ring, x, z - road))) return 2;
    const cs = L.cover.near(x, z, Math.max(road, path, 0.01));
    for (let i = 0; i < cs.length; i++) {
      const st = cs[i].st, e = st.e, h = e.line.probe(cs[i].k, x, z, TMP), d = h.d, s = h.s, o = h.off;
      if (d > e.hw + 5 || !this.low(st, s, x, z)) continue;
      if (e.cls === 'drive') {
        if (s < st.end[0].trim - 0.5 || s > e.line.len - st.end[1].trim + 0.5) continue;
        if (d < e.hw + road) return 2;
        const sd = st.side[o > 0 ? 1 : 0];
        if (sd.curb && d < e.hw + Math.max(sideW(sd), CURB_W) + path) r = 1;
      } else if (d < (e.cls === 'rail' ? 2.2 : e.hw) + path) r = 1;
    }
    if (!r) { const b = L.band(x, z); if (b && this.low(b.st, b.s, x, z)) r = 1; }
    return r;
  }
  ok(x: number, z: number, r = 0.3) { return !this.hit(x, z, r + 0.45, r + 0.2) && !this.M.F.inBuilding(x, z, r); }
}

function lanes(st: Street): [number, number] {
  const e = st.e;
  if (e.cls !== 'drive') return [-e.hw, e.hw];
  const w = (n: number) => (n ? st.center + n * st.laneW : st.center);
  let a = st.mid - w(st.nB), b = st.mid + w(st.nF);
  if (e.oneway || !(b - a > 2)) { const half = Math.min(e.hw, Math.max(1.5, (Math.max(1, e.lanes) * st.laneW) / 2)); a = st.mid - half; b = st.mid + half; }
  return [clamp(a, -e.hw + 0.2, e.hw), clamp(b, -e.hw, e.hw - 0.2)];
}

const PAINTS = [0x3b3f42, 0x4d4038, 0x3c4744, 0x5a5d5e, 0x463832];

export function survey(p: InfraPlan): Bridge[] {
  const M = p.M, L = M.L, all = L.streets.filter(isBridge), taken = new Set<Street>(), out: Bridge[] = [];
  const order = [...all].sort((a, b) => (a.e.tags.service ? 1 : 0) - (b.e.tags.service ? 1 : 0) || a.e.i - b.e.i);
  for (const st of order) {
    if (taken.has(st)) continue;
    const e = st.e, A = new Axis(e.line);
    if (A.len < 0.5) continue;
    const [x, z, dx, dz] = A.at(A.len / 2);
    if (p.claimed(x, z) && e.cls === 'walk') continue;
    const mates: Bridge['mates'] = [];
    if (e.cls === 'rail' && A.straight) for (const h of M.g.near(x, z, 8, (q) => q !== e && q.cls === 'rail' && q.bridge && !q.hidden)) {
      const q = L.streets[h.e.i];
      if (!q.prof || taken.has(q) || Math.abs(h.dx * dx + h.dz * dz) < 0.97 || Math.abs(q.e.line.len - A.len) > 4 || Math.abs(L.deck(q, h.s) - L.deck(st, A.len / 2)) > 0.4) continue;
      if (A.so(q.e.a.x, q.e.a.z)[0] > 3 && A.so(q.e.b.x, q.e.b.z)[0] > 3) continue;
      mates.push({ st: q, o: A.so(h.x, h.z)[1] }); taken.add(q);
    }
    taken.add(st);
    out.push(plan1(p, st, A, mates));
  }
  neighbours(out);
  return out;
}

function pick(st: Street, k: Known, high: number, over: boolean, len: number, room: number, seed: number, open: boolean): Style {
  if (k.style) return k.style;
  const e = st.e, tag = `${e.tags['bridge:structure'] ?? ''} ${e.tags.material ?? ''} ${e.tags.bridge ?? ''}`;
  if (/arch/.test(tag)) return /stone|masonry/.test(tag) ? 'masonry' : 'arch';
  const r = (seed % 100) / 100;
  if (e.cls === 'rail') {
    if (!over) return high < 2.5 ? 'beams' : 'girder';
    if (room - HEADROOM < 0.75 && len > 12) return 'through';
    return r < 0.35 ? 'girder' : r < 0.6 ? 'slab' : r < 0.8 ? 'through' : 'precast';
  }
  if (e.cls === 'drive') {
    if (high < 1.3) return 'flat';
    return over ? (r < 0.5 ? 'girder' : 'precast') : len > 14 ? (r < 0.6 ? 'precast' : 'girder') : 'slab';
  }
  if (open) return 'dock';
  if (st.s.key === 'wood' || /wood|timber/.test(tag) || e.kind === 'path') return 'timber';
  if (/truss/.test(tag)) return 'truss';
  if (/steel|metal/.test(tag)) return 'stringer';
  if (e.tags.footway === 'sidewalk') return 'flat';
  if (len >= 10 && len <= 40 && r < 0.55) return 'truss';
  return r < 0.8 ? 'stringer' : 'flat';
}

function guardOf(st: Street, style: Style, k: Known, high: number, seed: number): Guard {
  if (k.guard) return k.guard;
  const e = st.e;
  if (e.cls === 'rail') return 'pipe';
  if (style === 'dock') return 'none';
  if (style === 'masonry') return 'stone';
  if (e.cls === 'drive') {
    if (!e.bridge) return 'jersey';
    if (style === 'arch') return 'baluster';
    if (st.minor) return 'beam';
    if (high > 1.3 && (style === 'girder' || style === 'precast')) return seed % 3 ? 'jersey' : 'parapet';
    return seed % 2 ? 'picket' : 'parapet';
  }
  if (style === 'timber') return 'wood';
  if (style === 'arch') return 'parapet';
  if (style === 'stringer') return seed % 2 ? 'picket' : 'rails';
  return seed % 3 ? 'picket' : 'rails';
}

function plan1(p: InfraPlan, st: Street, A: Axis, mates: Bridge['mates']): Bridge {
  const sunk = underBridge(p.M, st);
  const M = p.M, L = M.L, t = sunk ?? M.t, e = st.e, len = A.len, known = knownOf(e.road.id) ?? {};
  const seed = hashStr(e.road.id.split('#')[0]), cls = e.cls;
  const deck = (s: number) => L.deck(st, s);
  const ground = (s: number, o = 0) => { const q = A.xz(s, o); return t.at(q[0], q[1]); };
  const under: Under[] = [];
  const own = new Set([st, ...mates.map((m) => m.st)]);

  const ends = [0, 1].map((k) => {
    const n = k ? e.b : e.a, s = k ? len : 0, others = n.edges.filter((q) => q !== e && !q.hidden);
    const f = others.map((q) => L.streets[q.i]).find((q) => !q.e.bridge && q.prof);
    const fill = f && L.deck(f, f.e.a === n ? 0 : f.e.line.len) - t.at(n.x, n.z) > 0.4 ? f : undefined;
    const same = fill ? (fill.e.a === n) === (k === 1) : true;
    let toe: [number, number] = [0, 0];
    if (fill && cls === 'rail') {
      const fs = fill.e.a === n ? 0 : fill.e.line.len, g = same ? 1 : -1;
      const most = (d: number) => Math.max(...[0, 2, 4].map((a) => L.toe(fill!, clamp(fs ? fs - a : a, 0, fill!.e.line.len), d)));
      toe = [most(-g), most(g)];
    }
    return { k: k as 0 | 1, fill, toe, through: others.some((q) => q.bridge), s, rise: Math.max(0, deck(s) - (sunk ? M.t.at(...A.xz(s)) : ground(s))), open: !others.length } as EndPlan;
  }) as [EndPlan, EndPlan];

  const w = [0, 1].map((si) => (cls === 'rail' ? 2 : e.hw + sideW(st.side[si])));
  const top = cls === 'rail' ? -0.03 : -0.02;
  const edgeH = (si: number) => (cls === 'drive' ? ROAD_Y + (st.side[si].curb ? CURB_H : 0) : cls === 'rail' ? 0 : PATH_Y);

  const mid = deck(len / 2), below = new Below(M, own, mid);
  const reachW = [w[0], w[1]];
  if (cls === 'rail') {
    for (const si of [0, 1]) {
      const d = si ? 1 : -1;
      let core = 2.7;
      for (const m of mates) core = Math.max(core, m.o * d + 2.7);
      const real = known.reach ? Math.max(known.reach[si], Math.min(4.2, (known.reach[0] + known.reach[1]) / 2)) : core;
      reachW[si] = Math.max(core, Math.min(real, core + (mates.length ? 0.5 : 1.5)));
    }
  }
  if (e.bridge) for (const c of L.under(e)) {
    const q = L.streets[c.e.i], [cs] = c.e.line.project(c.x, c.z);
    if (own.has(q) || deck(c.s) - L.y(q, cs, c.x, c.z) < 1.2) continue;
    const [, , ux, uz] = c.e.line.at(cs), [, , dx, dz] = A.at(c.s);
    const along = ux * dx + uz * dz, across = -ux * dz + uz * dx;
    if (Math.abs(across) < 0.4) continue;
    const [l0, l1] = lanes(q);
    let room = Infinity;
    for (let u = -reachW[0]; u <= reachW[1] + 0.01; u += (reachW[0] + reachW[1]) / 10) for (let i = 0; i <= 8; i++) {
      const v = lerp(l0 + 0.4, l1 - 0.4, i / 8), s = c.s + (along / across) * u + v / Math.abs(across) * (across > 0 ? -1 : 1);
      const [x, z] = A.xz(s, u), g = q.prof ? L.y(q, c.e.line.project(x, z)[0], x, z) : t.at(x, z);
      room = Math.min(room, deck(s) - g - (c.e.cls === 'drive' ? ROAD_Y : PATH_Y));
    }
    if (under.some((o) => o.e === c.e && Math.abs(o.s - c.s) < 3)) continue;
    under.push({ st: q, e: c.e, s: c.s, half: c.e.hw / Math.abs(across), skew: clamp(along / across, -0.8, 0.8), dir: across > 0 ? 1 : -1, room, lane0: l0, lane1: l1 });
  }
  under.sort((a, b) => a.s - b.s);

  let high = 0, w0 = Infinity, w1 = -Infinity;
  const N = clamp(Math.ceil(len / 1.5), 4, 60), [cx, cz] = A.at(len / 2);
  const waters = cls !== 'rail' && watersOf(M).near(cx, cz, len / 2 + 6).length ? watersOf(M) : null;
  let body: Body | undefined;
  for (let i = 0; i <= N; i++) {
    const s = (len * i) / N, [x, z] = A.xz(s);
    high = Math.max(high, deck(s) - t.at(x, z));
    const wb = waters?.at(x, z);
    if (wb || (!waters && M.zones.at(x, z)?.water)) { body ??= wb; w0 = Math.min(w0, s); w1 = Math.max(w1, s); }
  }
  if (waters && body) {
    const wet = (s: number) => waters.wet(...A.xz(s)), find = (dry: number, damp: number) => { for (let i = 0; i < 6; i++) { const m = (dry + damp) / 2; if (wet(m)) damp = m; else dry = m; } return damp; };
    if (w0 > 0) w0 = find(Math.max(0, w0 - len / N), w0);
    if (w1 < len) w1 = find(Math.min(len, w1 + len / N), w1);
  }
  const wb = body, bank: Bank | null = waters && wb ? { walled: wb.edge === 'concrete' || wb.edge === 'sheet', stoned: wb.edge === 'stone', proud: wb.edge === 'sheet' ? 0.45 : wb.edge === 'concrete' ? 0.3 : wb.edge === 'stone' ? 0.4 : 0.17, level: (x, z) => waters.surface(wb, x, z), wet: (x, z) => waters.wet(x, z) } : null;
  if (bank && sunk) Object.assign(bank, { proud: 0, level: (x: number, z: number) => sunk.at(x, z), wet: (x: number, z: number) => sunk.at(x, z) < M.t.at(x, z) - 0.2 });
  const roads = under.filter((u) => u.e.cls !== 'walk' && u.room > 3);
  const room = Math.min(...roads.map((u) => u.room), Infinity), over = roads.length > 0;
  let style = pick(st, known, high, over, len, room, seed, (ends[0].open || ends[1].open) && w0 < w1 && len > 8);
  if (style === 'truss' && (st.gaps?.length || !A.straight)) style = 'stringer';
  const guard = guardOf(st, style, known, high, seed);

  const supports: Support[] = [];
  const width = reachW[0] + reachW[1];
  let depth: number;
  const want = cls === 'rail' ? clamp(0.55 + len / 40, 0.8, 1.5) : cls === 'drive' ? clamp(0.5 + len / 45, 0.7, 1.3) : clamp(0.25 + len / 80, 0.3, 0.6);
  const stroll = Math.min(...under.filter((u) => u.e.cls === 'walk').map((u) => u.room)) - WALKROOM - 0.06;
  if (over) depth = clamp(Math.min(room - HEADROOM - 0.05, stroll), 0.55, want);
  else if (under.length) depth = clamp(Math.min(...under.map((u) => u.room)) - WALKROOM - 0.06, Math.min(0.2, want), cls === 'walk' ? want : 0.6);
  else depth = Math.min(known.mains ? 0.3 : want, Math.max(cls === 'walk' ? 0.25 : 0.4, high * 0.55));
  if (style === 'through') depth = Math.min(depth, 0.75);

  const clearRow = (s: number, skew: number, r: number) => {
    if (bank?.walled) for (const o of [-w[0], w[1]]) if (bank.wet(...A.xz(s + skew * o - 1.2, o)) !== bank.wet(...A.xz(s + skew * o + 1.2, o))) return false;
    for (let o = -reachW[0] + 0.3; o <= reachW[1] - 0.25; o += Math.min(1.5, width / 4)) for (const ds of [-0.35, 0.35]) {
      const [x, z] = A.xz(s + skew * o + ds, o);
      if (!below.ok(x, z, r)) return false;
    }
    const [x, z] = A.xz(s + skew * (reachW[1] - 0.3), reachW[1] - 0.3);
    return below.ok(x, z, r);
  };
  const spacious = (s: number) => deck(s) - ground(s) - depth;

  if (e.bridge) {
    for (const en of ends) {
      if (en.through || !en.fill || en.rise < 0.8) continue;
      const g = en.k ? -1 : 1, s0 = en.k ? len : 0;
      let adv = 0.13;
      if (cls === 'drive') for (let a = 0.9; a > 0.1; a -= 0.2) if (clearRow(s0 + g * a, 0, 0.1)) { adv = a; break; }
      en.s = s0 + g * adv;
    }
    const span = cls === 'walk' ? (style === 'timber' || style === 'dock' ? 4.5 : 14) : cls === 'rail' ? (style === 'precast' || style === 'slab' ? 13 : 17) : 24;
    const r = cls === 'walk' ? 0.2 : 0.35, minH = cls === 'walk' ? 0.3 : over ? 2 : 0.6;
    if (style !== 'truss' || len > 40) {
      const lo = ends[0].s, hi = ends[1].s;
      const marks: number[] = [];
      for (let i = 0; i + 1 < under.length; i++) {
        const a = under[i], b = under[i + 1];
        if (a.e.cls === 'walk' && b.e.cls === 'walk') continue;
        const g0 = a.s + a.half, g1 = b.s - b.half;
        if (g1 - g0 < 1.2 || g1 - g0 > span * 0.8) continue;
        if (cls !== 'walk' && a.e.cls !== b.e.cls && g1 - g0 < 2.2) continue;
        const c = (g0 + g1) / 2, sk = (a.skew + b.skew) / 2;
        for (const ds of [0, -0.3, 0.3, -0.6, 0.6]) if (c + ds - lo > 3 && hi - c - ds > 3 && clearRow(c + ds, sk, 0.2) && spacious(c) > 1) { supports.push({ s: c + ds, skew: sk, kind: g1 - g0 < 2 ? 'wall' : 'pier' }); break; }
      }
      marks.push(lo, ...supports.map((q) => q.s), hi);
      marks.sort((a, b) => a - b);
      for (let i = 0; i + 1 < marks.length; i++) {
        const g = marks[i + 1] - marks[i];
        if (g < span * 1.45) continue;
        const n = Math.max(1, Math.round(g / span) - 1);
        for (let j = 1; j <= n; j++) {
          const c0 = marks[i] + (g * j) / (n + 1);
          const near = under.reduce<Under | null>((m, u) => (!m || Math.abs(u.s - c0) < Math.abs(m.s - c0) ? u : m), null);
          const sk = near ? near.skew : 0;
          let best: number | null = null;
          for (let d = 0; d <= g / (n + 1) / 2.2 && best === null; d += 0.75) for (const sg of d ? [1, -1] : [1]) {
            const c = c0 + d * sg;
            if (spacious(c) > minH && c - lo > 3 && hi - c > 3 && !supports.some((q) => Math.abs(q.s - c) < span * 0.45) && clearRow(c, sk, r) && (cls === 'walk' || clearRow(c, sk, r + 0.6))) { best = c; break; }
          }
          if (best !== null) supports.push({ s: best, skew: sk, kind: 'pier' });
        }
      }
      supports.sort((a, b) => a.s - b.s);
      if (!over && supports.length && cls !== 'walk') depth = Math.min(depth, Math.max(0.6, 0.35 + len / (supports.length + 1) / 30));
    }
  }

  const sides = [0, 1].map((si) => ({ d: si ? 1 : -1, w: w[si], h: edgeH(si), out: cls === 'rail' ? reachW[si] : w[si] + (cls === 'drive' ? 0.4 : 0.22), runs: e.bridge ? openRuns(st, si ? 1 : -1, len) : [], guard })) as [Side, Side];
  const wear = style === 'precast' ? 0.35 : 0.5 + ((seed >> 8) % 30) / 100;
  return {
    id: `${e.i}`, st, cls, A, len, mates, style, known, ramp: !e.bridge, seed, sides, top, depth, under, over, supports, ends, high,
    water: w0 < w1 ? [w0, w1] : null, bank, lamps: [], placards: [], solids: [], paving: [], wings: [], deck, ground, t, wear,
    paint: known.paint ?? PAINTS[(seed >> 4) % PAINTS.length],
    rail: known.rail ?? [0x2a2c2d, 0x3a3d3b, 0x2f3a33, 0x4a3a30][(seed >> 12) % 4],
  };
}

function openRuns(st: Street, d: number, len: number): [number, number][] {
  let runs: [number, number][] = [[0, len]];
  for (const [a, b, side] of st.gaps ?? []) if (side === d) runs = runs.flatMap(([p, q]): [number, number][] => (b <= p || a >= q ? [[p, q]] : ([[p, a], [b, q]] as [number, number][]).filter((r) => r[1] - r[0] > 0.6)));
  return runs;
}

function neighbours(all: Bridge[]) {
  for (const b of all) {
    if (b.ramp || b.len < 4) continue;
    for (const sd of b.sides) for (const o of all) {
      if (o === b || o.ramp || o.len < 6 || (o.cls === 'rail') !== (b.cls === 'rail')) continue;
      const [x, z, dx, dz] = b.A.at(b.len / 2), [ox, oz, ex, ez] = o.A.at(o.len / 2);
      if (Math.hypot(x - ox, z - oz) > (b.len + o.len) / 2 + 10 || Math.abs(dx * ex + dz * ez) < 0.95) continue;
      const [s, off] = o.A.so(x, z);
      const [, boff] = b.A.so(...(o.A.xz(s)));
      if (Math.sign(boff) !== sd.d) continue;
      const os = o.sides[off > 0 ? 1 : 0], gap = Math.abs(boff) - sd.w - os.w;
      if (gap < -0.2 || gap > 0.9) continue;
      sd.mate = o.id;
      if (sd.guard !== 'none' && sd.guard !== 'wood') sd.guard = 'rails';
      sd.out = sd.w + Math.max(0.05, gap / 2);
    }
  }
}
