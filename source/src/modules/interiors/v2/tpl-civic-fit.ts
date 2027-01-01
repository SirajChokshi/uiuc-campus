import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { anchors, inward, itemRect, stairRect, type Item, type Npc } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { Ways } from '../gen/trades-ways.ts';
import { clamp, inPoly, inRect, inset, overlaps, rCenter, rd, rw, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import { HALF, type Cut, type Door, type Plan, type PRoom, type Wall } from '../plan.ts';
import type { Floor } from './pass.ts';

export interface Piece { id: string; kind: string; key: string; w: number; h: number; d: number; y: number; top: number; seat: boolean; solid: boolean; parts?: Item['parts'];   tint?: number }

export class Stock {
  f: Floor; seed: number;
  private memo = new Map<string, Piece | null>();
  constructor(f: Floor) { this.f = f; this.seed = Math.floor(makeRng(5, `civic-tpl:${f.b.id}`)() * 997); }
  get(kind: string, ...ids: string[]): Piece | null {
    const k = `${kind}:${ids.join()}`;
    let p = this.memo.get(k);
    if (p !== undefined) return p;
    p = null;
    for (const id of ids) {
      const m = this.f.exact(`furn_${id}`, kind);
      if (!m) continue;
      const [w, h, d] = m.def.size, x = (m as { e?: { extra?: Record<string, unknown> } }).e?.extra;
      const anchor = (x?.anchors as Record<string, { position?: number[] }> | undefined)?.anchor_surface?.position?.[1];
      const seat = !!m.def.seat;
      p = { id: `furn_${id}`, kind, key: m.key, w, h, d, y: m.def.y ?? 0, top: Number(x?.surface_height_m) || anchor || h, seat, solid: !m.def.ghost && !m.def.hang && h > 0.3, parts: m.def.parts };
      break;
    }
    this.memo.set(k, p);
    return p;
  }
}

interface Part { p: Piece; x: number; z: number; t: number; y?: number; opt?: boolean; k?: number }
export class Group {
  parts: Part[] = [];
  fore = 0.5;
  staff: [number, number, number][] = [];
  add(p: Piece | null, x: number, z: number, t = 0, o: { y?: number; opt?: boolean; k?: number } = {}) {
    if (p) this.parts.push({ p, x, z, t: ((t % 4) + 4) % 4, ...o });
    return this;
  }
  on(p: Piece | null, x: number, z: number, y: number, t = 0) { return this.add(p, x, z, t, { y, opt: true }); }
  get box(): Rect {
    const b = { x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 };
    for (const q of this.parts) {
      if (q.opt || q.y !== undefined || q.p.h < 0.1) continue;
      const hw = (q.t % 2 ? q.p.d : q.p.w) / 2, hd = (q.t % 2 ? q.p.w : q.p.d) / 2;
      b.x0 = Math.min(b.x0, q.x - hw); b.x1 = Math.max(b.x1, q.x + hw); b.z0 = Math.min(b.z0, q.z - hd); b.z1 = Math.max(b.z1, q.z + hd);
    }
    return b;
  }
  get empty() { return !this.parts.some((q) => !q.opt); }
}

export const solo = (p: Piece | null, fore = 0.5) => { const g = new Group(); g.fore = fore; return p ? g.add(p, 0, p.d / 2) : g; };
export function row(list: (Piece | null)[], gap = 0.1, fore = 0.5) {
  const l = list.filter((p): p is Piece => !!p), g = new Group(), total = l.reduce((s, p) => s + p.w, 0) + gap * Math.max(0, l.length - 1);
  g.fore = fore;
  let x = -total / 2;
  for (const p of l) { g.add(p, x + p.w / 2, p.d / 2); x += p.w + gap; }
  return g;
}

export interface Side { w: Wall; sg: number; n: XZ; off: number; len: number; cuts: Cut[];   faces: number; outer: boolean }
export interface Spot { at: XZ; n: XZ; side?: Side; t: number; items: Item[]; g: Group }
export interface Mark { side: Side; t0: number; t1: number; y0: number; y1: number }

const around = ([x, z]: XZ, s: number): Rect => ({ x0: x - s, z0: z - s, x1: x + s, z1: z + s });
export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const onSide = (s: Side, t: number, k = 0): XZ => [s.w.a[0] + s.w.dx * t + s.n[0] * (s.off + k), s.w.a[1] + s.w.dz * t + s.n[1] * (s.off + k)];
const along = (s: Side, p: XZ) => (p[0] - s.w.a[0]) * s.w.dx + (p[1] - s.w.a[1]) * s.w.dz;
const outOf = (s: Side, p: XZ) => (p[0] - s.w.a[0]) * s.n[0] + (p[1] - s.w.a[1]) * s.n[1] - s.off;
const shift = (at: XZ, n: XZ, x: number, z: number): XZ => [at[0] + n[1] * x + n[0] * z, at[1] - n[0] * x + n[1] * z];
const turned = (n: XZ, t: number): XZ => (t === 0 ? n : t === 1 ? [n[1], -n[0]] : t === 2 ? [-n[0], -n[1]] : [-n[1], n[0]]);
const span = (at: XZ, n: XZ, b: Rect): Rect => {
  const p = shift(at, n, b.x0, b.z0), q = shift(at, n, b.x1, b.z1);
  return { x0: Math.min(p[0], q[0]), z0: Math.min(p[1], q[1]), x1: Math.max(p[0], q[0]), z1: Math.max(p[1], q[1]) };
};

function joined(list: Side[]): Side[] {
  const out: Side[] = [], used = new Set<Side>();
  for (const s of list) {
    if (used.has(s)) continue;
    const line = list.filter((q) => !used.has(q) && q.outer === s.outer && q.n[0] * s.n[0] + q.n[1] * s.n[1] > 0.999 && Math.abs(outOf(s, q.w.a) + s.off) < 0.05)
      .map((q) => { const a = along(s, q.w.a), b = along(s, q.w.b); return { q, a, lo: Math.min(a, b), hi: Math.max(a, b), dir: b > a ? 1 : -1 }; })
      .sort((p, q) => p.lo - q.lo);
    let run = [line[0]];
    const close = () => {
      if (run.length === 1) { out.push(run[0].q); return; }
      const lo = run[0].lo, len = Math.max(...run.map((p) => p.hi)) - lo, { dx, dz } = s.w;
      const a: XZ = [s.w.a[0] + dx * lo, s.w.a[1] + dz * lo], b: XZ = [a[0] + dx * len, a[1] + dz * len];
      const cuts = run.flatMap((p) => p.q.cuts.map((c) => { const u = p.a + p.dir * c.t0 - lo, v = p.a + p.dir * c.t1 - lo; return { ...c, t0: Math.min(u, v), t1: Math.max(u, v) }; }));
      out.push({ ...s, w: { ...s.w, a, b, len, cuts }, len, cuts });
    };
    for (const p of line) used.add(p.q);
    for (const p of line.slice(1)) {
      if (p.lo <= Math.max(...run.map((q) => q.hi)) + 0.3) run.push(p);
      else { close(); run = [p]; }
    }
    close();
  }
  return out;
}

export interface Aim {
  near?: XZ; away?: XZ;
  face?: number;
  at?: number;
  sides?: Side[];
  gap?: number;
  air?: number;
  glass?: boolean;
}

export class Fit {
  f: Floor; plan: Plan; r: PRoom; S: Stock; R: () => number;
  items: Item[] = []; npcs: Npc[] = [];
  sides: Side[] = []; door?: Door; entry: XZ; into: XZ; mid: XZ;
  private taken: Rect[] = []; private fores: Rect[] = []; private hard: Rect[] = []; private hung: Mark[] = [];
  private ways: Ways; private square: boolean;

  constructor(S: Stock, r: PRoom, door?: Door, tight = false) {
    const f = S.f, plan = f.plan;
    this.f = f; this.S = S; this.plan = plan; this.r = r;
    this.R = makeRng(11, `civic-tpl:${f.b.id}:${plan.floor.level}:${r.src.id}`);
    const rank = (d: Door) => {
      if (d.kind === 'exit') return 100 + d.w;
      const o = plan.rooms[d.a === r.i ? d.b : d.a];
      return (o && isCirculation(o.kind) ? 50 : o && /bank|counter|lounge/.test(o.kind) ? 30 : 10) + d.w;
    };
    this.door = door ?? r.doors.reduce<Door | undefined>((m, d) => (!m || rank(d) > rank(m) ? d : m), undefined);
    this.mid = rCenter(r.inner);
    const n = this.door ? inward(this.door, r.i) : ([0, 1] as XZ);
    this.into = Math.abs(n[0]) > Math.abs(n[1]) ? [Math.sign(n[0]), 0] : [0, Math.sign(n[1]) || 1];
    this.entry = this.door?.at ?? [this.mid[0], r.inner.z0];
    this.square = Math.abs(r.area - rw(r.box) * rd(r.box)) < 0.5;
    const raw: Side[] = [];
    for (const w of new Set(r.walls)) {
      const sg = w.left === r.i ? 1 : -1, nn: XZ = [-w.dz * sg, w.dx * sg], outer = w.left < 0 || w.right < 0;
      raw.push({ w, sg, n: nn, off: outer ? 0 : HALF, len: w.len, cuts: w.cuts, faces: -(nn[0] * this.into[0] + nn[1] * this.into[1]), outer });
    }
    this.sides = joined(raw).filter((s) => s.len >= 0.7);
    const ways = anchors(plan, r, f.keep), small = tight || r.area < 30;
    for (const p of ways) this.hard.push(around(p, tight ? 0.3 : small ? 0.4 : 0.55));
    for (const d of r.doors) if (d.kind !== 'window') this.hard.push(approach(d, r.i, d.gap + (tight ? 0.8 : small ? 1.05 : 1.5), tight ? 0.2 : small ? 0.1 : 0, tight ? 1.4 : 2.6));
    for (const e of plan.exits) {
      if (e.door.a === r.i) this.hard.push(around(e.spot, 0.8));
      if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) { this.hard.push(around(e.land, 1)); ways.push(e.land); }
    }
    for (const l of plan.links) if (l.room === r.i) this.hard.push(around(l.spot, 1.1), around(l.at, 1.2));
    for (const s of f.stairs) if (s.link.room === r.i) this.hard.push(stairRect(s, 0.5));
    this.ways = new Ways(plan, r, ways, small ? 0.32 : 0.42);
  }

  get D() { return this.into[0] ? rw(this.r.inner) : rd(this.r.inner); }
  get W() { return this.into[0] ? rd(this.r.inner) : rw(this.r.inner); }
  pt(a: number, b: number): XZ { return shift(this.mid, this.into, a * this.W, (b - 0.5) * this.D); }
  get back(): XZ { return turned(this.into, 2); }
  dir(t: number): XZ { return turned(this.into, t); }

  private inside(q: Rect) {
    const b = this.r.box;
    if (q.x0 < b.x0 - 0.01 || q.z0 < b.z0 - 0.01 || q.x1 > b.x1 + 0.01 || q.z1 > b.z1 + 0.01) return false;
    if (this.square) return true;
    const P = this.r.poly, e = 0.03, mx = (q.x0 + q.x1) / 2, mz = (q.z0 + q.z1) / 2;
    return inPoly(P, q.x0 + e, q.z0 + e) && inPoly(P, q.x1 - e, q.z0 + e) && inPoly(P, q.x0 + e, q.z1 - e) && inPoly(P, q.x1 - e, q.z1 - e)
      && inPoly(P, mx, q.z0 + e) && inPoly(P, mx, q.z1 - e) && inPoly(P, q.x0 + e, mz) && inPoly(P, q.x1 - e, mz);
  }
  private free(q: Rect, air = 0) {
    const wide = air ? inset(q, -air) : q;
    return !this.taken.some((t) => overlaps(t, wide)) && !this.hard.some((t) => overlaps(t, q)) && !this.fores.some((t) => overlaps(t, inset(q, 0.1)));
  }
  private item(p: Piece, [x, z]: XZ, n: XZ, y = 0, k = 1): Item {
    return { kind: p.kind, src: p.id, x, z, y, yaw: yawFromDir(n[0], n[1]), w: p.w * k, h: p.h * (p.h < 0.1 ? 1 : k), d: p.d * k, solid: p.solid && y === 0, tint: p.tint ?? 0, room: this.r.i, seat: p.seat || undefined, model: p.key || undefined, parts: p.parts };
  }
  private hides(q: Rect, top: number) {
    if (top < 1.3) return false;
    for (const s of this.sides) {
      if (!s.outer) continue;
      const c = rCenter(q), o = outOf(s, c), half = (Math.abs(s.n[0]) * rw(q) + Math.abs(s.n[1]) * rd(q)) / 2;
      if (o - half > 0.7 || o < -0.5) continue;
      const t = along(s, c), hw = (Math.abs(s.n[1]) * rw(q) + Math.abs(s.n[0]) * rd(q)) / 2;
      if (s.cuts.some((k) => k.kind === 'window' && top > k.y0 + 0.4 && Math.min(k.t1, t + hw) - Math.max(k.t0, t - hw) > 0.15)) return true;
    }
    return false;
  }

  private try(g: Group, b: Rect, at: XZ, n: XZ, air: number, glass: boolean, side?: Side, t = 0): Spot | null {
    const q = span(at, n, b);
    if (!this.free(q, air) || !this.inside(q)) return null;
    const fore = g.fore > 0 ? span(at, n, { x0: b.x0 + 0.1, x1: b.x1 - 0.1, z0: b.z1, z1: b.z1 + g.fore }) : null;
    if (fore && (!this.inside(fore) || this.taken.some((o) => overlaps(o, fore)))) return null;
    const items: Item[] = [], solid: Rect[] = [], extra: Rect[] = [];
    for (const part of g.parts) {
      const p = part.p, pos = shift(at, n, part.x, part.z), it = this.item(p, pos, turned(n, part.t), part.y ?? 0, part.k);
      const r = itemRect(it);
      if (part.y !== undefined) {
        if (it.y + it.h > this.r.h - 0.05) continue;
        if (part.y < 1.2 && !items.some((i) => i.y === 0 && inRect(itemRect(i), pos[0], pos[1]))) continue;
        if (part.y > 1.2 && this.hides(r, 9)) continue;
      } else if (p.h < 0.1) {
        if (!this.inside(r)) {
          const to = [0.4, -0.4, 0.8, -0.8, 1.2, -1.2].map((dx) => shift(at, n, part.x + dx, part.z)).find(([x, z]) => this.inside(itemRect({ ...it, x, z })));
          if (!to) continue;
          [it.x, it.z] = to;
        }
      }
      else {
        const bad = (part.opt && (!this.free(r) || !this.inside(r))) || it.h > this.r.h - 0.1 || (!glass && !p.seat && p.kind !== 'plant' && p.kind !== 'lamp' && this.hides(r, p.h));
        if (bad) { if (part.opt) continue; return null; }
        if (it.solid) solid.push(r);
        if (part.opt) extra.push(r);
      }
      items.push(it);
    }
    if (solid.length && !this.ways.allows(solid)) return null;
    this.ways.stand(solid);
    this.items.push(...items);
    this.taken.push(q, ...extra);
    if (fore) this.fores.push(fore);
    for (const [x, z, tt] of g.staff) { const [px, pz] = shift(at, n, x, z), d = turned(n, tt); this.npcs.push({ x: px, z: pz, yaw: yawFromDir(d[0], d[1]), role: 'staff', room: this.r.i }); }
    return { at, n, side, t, items, g };
  }

  wall(groups: Group | Group[], aim: Aim = {}): Spot | null {
    for (const g of Array.isArray(groups) ? groups : [groups]) {
      if (g.empty) continue;
      const b = g.box, gap = aim.gap ?? 0.04, cands: { s: Side; t: number; at: XZ; c: number }[] = [];
      for (const s of aim.sides ?? this.sides) {
        if (Math.min(Math.abs(s.n[0]), Math.abs(s.n[1])) > 0.02) continue;
        const sgn = s.n[1] * s.w.dx - s.n[0] * s.w.dz > 0 ? 1 : -1;
        const lo = 0.12 + (sgn > 0 ? -b.x0 : b.x1), hi = s.len - 0.12 - (sgn > 0 ? b.x1 : -b.x0);
        if (hi < lo) continue;
        const want = clamp(s.len * (aim.at ?? 0.5), lo, hi), step = Math.max(0.25, (hi - lo) / 24);
        const ts = [want, lo, hi];
        for (let t = lo + step; t < hi; t += step) ts.push(t);
        for (const t of ts) {
          const at = onSide(s, t, gap - b.z0);
          let c = Math.abs(t - want) * 0.15 - Math.min(s.len, 8) * 0.1;
          if (aim.face !== undefined) c += Math.abs(s.faces - aim.face) * 3;
          if (aim.near) c += dist(at, aim.near);
          if (aim.away) c -= dist(at, aim.away);
          cands.push({ s, t, at, c });
        }
      }
      cands.sort((p, q) => p.c - q.c);
      for (const c of cands) { const got = this.try(g, b, c.at, c.s.n, aim.air ?? 0.05, !!aim.glass, c.s, c.t); if (got) return got; }
    }
    return null;
  }

  floor(groups: Group | Group[], near: XZ, n: XZ = this.back, o: { air?: number; reach?: number; turn?: boolean; rim?: number } = {}): Spot | null {
    const reach = o.reach ?? 3, step = this.r.area > 200 ? 0.8 : 0.4, spots: [number, number, number][] = [];
    for (let x = -reach; x <= reach + 0.01; x += step) for (let z = -reach; z <= reach + 0.01; z += step) spots.push([near[0] + x, near[1] + z, Math.hypot(x, z)]);
    spots.sort((p, q) => p[2] - q[2]);
    for (const g of Array.isArray(groups) ? groups : [groups]) {
      if (g.empty) continue;
      const b = g.box;
      for (const d of o.turn === false ? [n] : [n, turned(n, 1)]) for (const [x, z] of spots) {
        const at: XZ = [x, z];
        if (!this.inside(inset(span(at, d, b), -(o.rim ?? 0.5)))) continue;
        const got = this.try(g, b, at, d, o.air ?? 0.8, false);
        if (got) return got;
      }
    }
    return null;
  }

  put(g: Group, at: XZ, n: XZ, air = 0.2): Spot | null { return g.empty ? null : this.try(g, g.box, at, n, air, false); }

  avoid(list: Item[]) {
    for (const i of list) {
      if (i.y > 1 || i.h < 0.1) continue;
      const q = itemRect(i);
      this.taken.push(inset(q, -0.7));
      if (i.solid) this.ways.stand([q]);
    }
  }
  reserve(s: Spot, x0: number, z0: number, x1: number, z1: number) { this.fores.push(span(s.at, s.n, { x0, z0, x1, z1 })); }
  pos(s: Spot, x: number, z: number): XZ { return shift(s.at, s.n, x, z); }

  behind(s: Spot, most = 3): { side: Side; t: number } | null {
    if (s.side) return { side: s.side, t: s.t };
    let best: { side: Side; t: number } | null = null, d = most;
    for (const q of this.sides) {
      if (q.n[0] * s.n[0] + q.n[1] * s.n[1] < 0.9) continue;
      const o = outOf(q, s.at), t = along(q, s.at);
      if (o > -0.1 && o < d && t > 0 && t < q.len) { d = o; best = { side: q, t }; }
    }
    return best;
  }

  patch(w: number, y0: number, y1: number, aim: Aim = {}, over = false): Mark | null {
    if (y1 > this.r.h - 0.08) return null;
    let best: Mark | null = null, cost = Infinity;
    for (const s of aim.sides ?? this.sides) {
      const lo = w / 2 + 0.25, hi = s.len - lo;
      if (hi < lo) continue;
      const want = clamp(aim.near ? along(s, aim.near) : s.len * (aim.at ?? 0.5), lo, hi);
      for (let k = 0; k <= Math.min(s.len, aim.near ? 3 : 12); k += 0.3) {
        let found = false;
        for (const t of k ? [want + k, want - k] : [want]) {
          if (t < lo || t > hi) continue;
          const m: Mark = { side: s, t0: t - w / 2, t1: t + w / 2, y0, y1 };
          if (s.cuts.some((c) => c.t0 < m.t1 + 0.2 && c.t1 > m.t0 - 0.2)) continue;
          if (this.hung.some((h) => h.side.w === s.w && h.t0 < m.t1 + 0.3 && h.t1 > m.t0 - 0.3 && h.y0 < y1 + 0.1 && h.y1 > y0 - 0.1)) continue;
          const c = onSide(s, t, 0.2);
          if (this.plan.links.some((l) => dist(l.at, c) < 2 + w / 2)) continue;
          if (!over && this.items.some((i) => {
            if (i.y + i.h < y0 - 0.05 || i.y > y1) return false;
            const o = outOf(s, [i.x, i.z]), q = itemRect(i), half = (Math.abs(s.n[0]) * rw(q) + Math.abs(s.n[1]) * rd(q)) / 2;
            if (o - half > 0.5 || o < -0.3) return false;
            const u = along(s, [i.x, i.z]), hw = (Math.abs(s.n[1]) * rw(q) + Math.abs(s.n[0]) * rd(q)) / 2;
            return u - hw < m.t1 + 0.1 && u + hw > m.t0 - 0.1;
          })) continue;
          let v = k * 0.5 - Math.min(s.len, 8) * 0.2;
          if (aim.face !== undefined) v += Math.abs(s.faces - aim.face) * 3;
          if (aim.near) v += dist(c, aim.near) * 2;
          if (v < cost) { cost = v; best = m; }
          found = true;
          break;
        }
        if (found) break;
      }
    }
    if (best) this.hung.push(best);
    return best;
  }
  hang(p: Piece | null, aim: Aim = {}, y = 1.6, k = 1): Item | null {
    if (!p) return null;
    const h = p.h * k, y0 = Math.min(y - h / 2, this.r.h - h - 0.15), m = this.patch(p.w * k, y0, y0 + h, aim);
    if (!m) return null;
    const it = this.item(p, onSide(m.side, (m.t0 + m.t1) / 2, p.d / 2 + 0.05), m.side.n, y0, k);
    it.solid = false;
    this.items.push(it);
    return it;
  }
  hold(m: Mark) { this.hung.push(m); }
  count(kind: string) { return this.items.filter((i) => i.kind === kind).length; }
  seats() { return this.items.reduce((s, i) => s + (i.seat ? Math.max(1, Math.round(i.w / 0.7)) : 0), 0); }
  sit(n: number, kinds: RegExp) {
    const l = this.items.filter((i) => i.seat && kinds.test(i.kind) && !this.plan.exits.some((e) => dist(e.land ?? e.spot, [i.x, i.z]) < 2.5));
    for (let i = 0; i < n && l.length; i++) {
      const [s] = l.splice(Math.floor(this.R() * l.length), 1);
      this.npcs.push({ x: s.x, z: s.z, yaw: s.yaw, role: 'sit', room: this.r.i });
    }
  }
}
