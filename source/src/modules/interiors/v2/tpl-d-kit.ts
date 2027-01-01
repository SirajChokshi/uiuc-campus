import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Look } from '../character.ts';
import type { Item, Npc } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { inwardOf } from '../gen/spacing.ts';
import { inPoly, inset, overlaps } from '../geom.ts';
import { clearAt, sideOf, wayIn, type Side } from '../looks/site.ts';
import type { Choice } from '../match.ts';
import type { PRoom, Wall } from '../plan.ts';
import { B, Ground, PI, Q, Stock, dist, foot, group, square, type Bit, type Group, type Put, type Where } from './fill-floor.ts';
import { hold } from './kits-held.ts';
import type { Floor, Laid } from './pass.ts';
import { along, free } from './windows-wall.ts';

export { PI, Q, dist, type Group, type Put, type Where };

export interface Feature { w: Wall; t0: number; t1: number; look: Look }
export interface Made extends Laid {
  look: Look;
  warm: number; power: number;
  feature?: Feature;
  mats?: { box: [number, number, number, number]; look: Look }[];
}
export type Dress = Omit<Made, 'items' | 'npcs'>;

export type Spec = [id: string, kind: string];

export function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Kit {
  f: Floor; S: Stock;
  private memo = new Map<string, Item | null>();
  private tops = new Map<string, number>();
  constructor(f: Floor) { this.f = f; this.S = new Stock(f, [], 1e12); }
  get(...specs: (Spec | undefined)[]): Item | null {
    for (const s of specs) {
      if (!s) continue;
      const [id, kind] = s, key = `${id}|${kind}`;
      let it = this.memo.get(key);
      if (it === undefined) {
        const m = this.f.exact(`furn_${id}`, kind) as (Partial<Choice> & NonNullable<ReturnType<Floor['exact']>>) | null;
        it = null;
        if (m && !m.def.parts) {
          const [w, h, d] = m.def.size, y = m.def.y ?? 0;
          it = { kind, src: id.replace(/^(hd_var_|hd_|home_|acad_|com_|util_)/, ''), x: 0, z: 0, y, yaw: 0, w, h, d, solid: !m.def.ghost && h > 0.3 && y < 0.5 && !m.def.hang, tint: 0, room: 0, model: m.key };
          if (m.def.seat) it.seat = true;
          const x = m.e?.extra as { desk_height_m?: number; anchors?: Record<string, { position: number[] }> } | undefined;
          const top = x?.desk_height_m ?? x?.anchors?.anchor_surface?.position[1];
          if (top) this.tops.set(m.key, top);
        }
        this.memo.set(key, it);
      }
      if (it) return it;
    }
    return null;
  }
  top(it: Item) { return this.tops.get(it.model ?? '') ?? it.h; }
}

export const scaled = (it: Item | null, k: number, ky = k, kz = k): Item | null => (it ? { ...it, w: it.w * k, h: it.h * ky, d: it.d * kz } : null);
const turn = (x: number, z: number, a: number): XZ => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];

export class Lay {
  bits: Bit[] = [];
  K: Kit;
  constructor(K: Kit) { this.K = K; }
  put(it: Item | null, x = 0, z = 0, a = 0) { if (it) this.bits.push(B(it, x, z, a)); return this; }
  back(it: Item | null, x = 0) { return it ? this.put(it, x, it.d / 2, 0) : this; }
  on(host: Item | null, x: number, z: number, a: number, it: Item | null, dx = 0, dz = 0, da = 0, y?: number) {
    if (!host || !it) return this;
    const [ox, oz] = turn(dx, dz, a);
    this.bits.push(B(it, x + ox, z + oz, a + da, { y: y ?? this.K.top(host) }));
    return this;
  }
  seat(host: Item | null, x: number, z: number, a: number, chair: Item | null, dx = 0, reach = 0.25, da = 0) {
    if (!host || !chair) return this;
    const [ox, oz] = turn(dx, host.d / 2 + reach, a);
    return this.put(chair, x + ox, z + oz, a + PI + da);
  }
  hang(it: Item | null, x: number, y: number) { if (it) this.bits.push(B(it, x, it.d / 2 - 0.02, 0, { y })); return this; }
  done(): Group | null { const g = group(this.K.S, this.bits); return Number.isFinite(g.x0) ? g : null; }
}

export class Room {
  f: Floor; r: PRoom; K: Kit; G: Ground; R: () => number;
  npcs: Npc[] = [];
  door: XZ; into: XZ;
  sides: Side[];
  feature?: Feature;
  mats: NonNullable<Made['mats']> = [];
  constructor(f: Floor, r: PRoom, K: Kit, tight = 0, kept: Item[] = []) {
    this.f = f; this.r = r; this.K = K;
    this.G = new Ground(f, r, K.S, kept, [], tight);
    this.G.must = true;
    if (tight < 2) for (const d of r.doors) if (d.kind !== 'window') this.G.hold(approach(d, r.i, d.gap + 0.95, 0.12, 2.4));
    this.R = rng(hash(`${f.b.id}|${r.src.id}|${f.plan.floor.level}`));
    const d = wayIn(f.plan, r);
    this.door = d?.at ?? this.G.entry;
    this.into = d ? square(inwardOf(d, r.i)) : [0, 1];
    this.sides = r.walls.filter((w) => w.len > 0.6).map((w) => sideOf(r, w));
  }
  lay() { return new Lay(this.K); }
  pick<T>(l: T[]): T { return l[Math.floor(this.R() * l.length) % l.length]; }
  get items() { return [...this.G.items, ...this.G.added]; }
  one(it: Item | null, w: Where = {}) { return it ? this.G.wall(this.lay().back(it).done(), w) : null; }

  private clash(it: Item) {
    const q = inset(foot(it), -0.08);
    return this.items.some((o) => o.kind !== 'rug' && o.h > 0.05 && o.y < it.y + it.h - 0.02 && o.y + o.h > it.y + 0.02 && overlaps(q, foot(o)));
  }
  mount(it: Item | null, s: Side, t: number, y: number): Item | null {
    if (!it || y + it.h > this.r.h - 0.08 || t - it.w / 2 < 0.15 || t + it.w / 2 > s.len - 0.15) return null;
    if (!clearAt(s.w, t, it.w / 2 + 0.12, y - 0.1, y + it.h + 0.1)) return null;
    const [x, z] = s.at(t, it.d / 2 + 0.012), one: Item = { ...it, x, z, y, yaw: yawFromDir(s.n[0], s.n[1]), room: this.r.i, solid: false };
    if (this.clash(one)) return null;
    if (this.r.doors.some((d) => d.wall === s.w && d.kind === 'door' && dist(d.at, [x, z]) < d.w / 2 + it.w / 2 + 0.25)) return null;
    this.G.added.push(one);
    return one;
  }
  above(host: Item | undefined, it: Item | null, y: number, shift = 0) {
    if (!host || !it) return null;
    let best: { s: Side; t: number; d: number } | undefined;
    for (const s of this.sides) {
      const dx = host.x - s.w.a[0], dz = host.z - s.w.a[1], t = dx * s.w.dx + dz * s.w.dz, d = dx * s.n[0] + dz * s.n[1] - s.off;
      if (t < 0 || t > s.len || d < 0 || d > Math.max(host.w, host.d) / 2 + 0.3) continue;
      if (!best || d < best.d) best = { s, t, d };
    }
    return best ? this.mount(it, best.s, best.t + shift, y) : null;
  }
  hangAny(it: Item | null, y: number, score: (p: XZ, n: XZ) => number = () => 0, apart = 1.2, pad = 0.12) {
    if (!it) return null;
    const hung = this.items.filter((o) => o.y > 0.8 && o.d < 0.3 && o.w > 0.4), spots: { s: Side; t: number; c: number }[] = [];
    for (const s of this.sides) for (let t = it.w / 2 + 0.3; t <= s.len - it.w / 2 - 0.3; t += 0.35) {
      if (!clearAt(s.w, t, it.w / 2 + 0.12, y - 0.1, y + it.h + 0.1)) continue;
      if (pad > 0.12 && s.w.cuts.some((c) => c.t0 < t + it.w / 2 + pad && c.t1 > t - it.w / 2 - pad)) continue;
      const p = s.at(t, 0.05);
      if (hung.some((o) => dist([o.x, o.z], p) < (o.w + it.w) / 2 + apart)) continue;
      spots.push({ s, t, c: score(p, s.n) + Math.abs(t - s.len / 2) * 0.15 + this.R() * 0.3 });
    }
    spots.sort((a, b) => a.c - b.c);
    for (const q of spots.slice(0, 40)) { const m = this.mount(it, q.s, q.t, y); if (m) return m; }
    return null;
  }
  loose(it: Item | null, p: XZ, yaw: number) {
    if (!it) return null;
    const one: Item = { ...it, x: p[0], z: p[1], y: 0, yaw, room: this.r.i, solid: false }, q = foot(one);
    if (!this.G.inside(q) || this.clash(one) || this.r.doors.some((d) => dist(d.at, p) < 1.3)) return null;
    this.G.added.push(one);
    return one;
  }
  rug(it: Item | null, p: XZ, yaw: number, most = 1) {
    if (!it || !inPoly(this.r.poly, p[0], p[1])) return null;
    for (const k of [1, 0.85, 0.7]) {
      const one: Item = { ...scaled(it, k * most, 1)!, x: p[0], z: p[1], y: 0, yaw, room: this.r.i };
      if (this.G.inside(inset(foot(one), -0.15)) && !this.r.doors.some((d) => dist(d.at, p) < 1.4)) { this.G.added.push(one); return one; }
    }
    return null;
  }
  sit(chairs: Item[], n: number) {
    const l = chairs.filter((c) => c.seat).map((c) => [this.R(), c] as const).sort((a, b) => a[0] - b[0]);
    for (const [, c] of l.slice(0, n)) this.npcs.push({ x: c.x, z: c.z, yaw: c.yaw, role: 'sit', room: this.r.i });
  }
  middle(q: Feature): XZ { return sideOf(this.r, q.w).at((q.t0 + q.t1) / 2); }
  behind(host: Item) {
    let best: { s: Side; t: number; d: number } | undefined;
    const [fx, fz] = yawForward(host.yaw);
    for (const s of this.sides) {
      if (fx * s.n[0] + fz * s.n[1] < 0.9) continue;
      const dx = host.x - s.w.a[0], dz = host.z - s.w.a[1], t = along(s.w, [host.x, host.z]), d = dx * s.n[0] + dz * s.n[1] - s.off;
      if (t < 0 || t > s.len || d < 0 || d > host.d / 2 + 0.4) continue;
      if (!best || d < best.d) best = { s, t, d };
    }
    return best;
  }
  accent(look: Look, host?: Item, most = 6) {
    const at = host && this.behind(host);
    let best: Feature | undefined, top = 0;
    for (const s of at ? [at.s] : this.sides) {
      if (s.w.gap || [s.w.left, s.w.right].some((i) => this.f.plan.rooms[i]?.kind === 'reserved')) continue;
      for (const [a, b] of free(s.w, 0.08, s.len - 0.08, 0.25)) {
        if (b - a < 2.2 || (at && (at.t < a || at.t > b))) continue;
        const whole = b - a <= most * 1.5, c = at ? at.t : (a + b) / 2, half = (whole ? b - a : most) / 2, m = Math.min(b - half, Math.max(a + half, c));
        const p = s.at(m), score = Math.min(b - a, most) - (s.n[0] * this.into[0] + s.n[1] * this.into[1]) * 2 + Math.min(dist(p, this.door), 8) * 0.3;
        if (!best || score > top) { top = score; best = { w: s.w, t0: m - half, t1: m + half, look }; }
      }
    }
    this.feature = best;
    return best;
  }
  finish(d: Dress): Made {
    for (const it of this.G.added) if (it.model) { if (it.kind === 'art') it.src = it.model.split('|')[0]; else hold(this.f.plan, this.r.i, it.model); }
    return { ...d, feature: this.feature, mats: this.mats, items: this.items, npcs: this.npcs };
  }
}

export const ahead = (it: Item, d: number): XZ => { const [fx, fz] = yawForward(it.yaw); return [it.x + fx * d, it.z + fz * d]; };
