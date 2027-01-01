

import * as THREE from 'three/webgpu';
import { makeRng } from '../../../core/load.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { Appearance } from '../../characters/api.ts';
import { Audience } from '../../indoorlife/audience.ts';
import { ownerOf } from '../climb/wing-spec.ts';
import type { HeroLevel, HeroSpec, Place } from '../hero-spec.ts';

type When = 'day' | 'night';
type Wear = 'casual' | 'student' | 'athlete';

export interface AudienceSpec {
  level: number;
  seats: [x: number, y: number, z: number, yaw: number][];
  fill?: number;
  when?: When;
  outfit?: Wear;
  walkable?: boolean;
  part?: string;
  roomId?: string;
}
export type AudienceSeat = Place & { part?: string; room?: string; walkable?: boolean };
export interface AudienceGroup { level: number; seats: AudienceSeat[]; fill: number; when?: When; outfit?: Wear; part?: string; room?: string; walkable?: boolean }

declare module '../api.ts' {
  interface HeroInteriorSpec {
    audience?: AudienceSpec[];
  }
}
declare module '../hero-spec.ts' {
  interface HeroSpec { audience?: AudienceGroup[] }
}

export const AUDIENCE: Record<Quality, number> = { low: 36, medium: 72, high: 100, ultra: 100 };
const READ = 20000;
const FAR = 58;
const SAME = 0.4;
const EVERY = 0.5, JUMP = 8, STEP = 4;
const NEAR = 20;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const whenOf = (v: unknown): When | undefined => (v === 'day' || v === 'night' ? v : undefined);
const due = (w: When | undefined, night: boolean) => !w || (w === 'night') === night;

class Grid<T extends Place> {
  private m = new Map<number, T[]>();
  private k(x: number, z: number) { return (x + 50000) * 100000 + z + 50000; }
  add(p: T) { const k = this.k(Math.floor(p.at[0]), Math.floor(p.at[1])), l = this.m.get(k); if (l) l.push(p); else this.m.set(k, [p]); }
  near(p: Place, r: number) {
    const out: T[] = [], [x, z] = p.at;
    for (let i = Math.floor(x - r); i <= Math.floor(x + r); i++) for (let j = Math.floor(z - r); j <= Math.floor(z + r); j++) {
      for (const q of this.m.get(this.k(i, j)) ?? []) if (Math.abs(q.y - p.y) < 1.2 && Math.hypot(q.at[0] - x, q.at[1] - z) < r) out.push(q);
    }
    return out;
  }
}

const folk = new WeakMap<object, When>();

const walkable = new WeakSet<object>();
export const isWalkable = (q: object) => walkable.has(q);
function readWalkable(spec: HeroSpec, s: Obj) {
  const [ox, , oz] = spec.origin;
  const mark = (list: unknown, of: Place[], ok: (q: Obj) => boolean) => {
    if (!Array.isArray(list)) return;
    for (const v of list) {
      const q = obj(v);
      if (q.walkable !== true || !Array.isArray(q.at) || !ok(q)) continue;
      const x = q.at[0] + ox, z = q.at[q.at.length - 1] + oz;
      for (const p of of) if (Math.hypot(p.at[0] - x, p.at[1] - z) < 0.05 && (!fin(q.level) || p.level === q.level)) walkable.add(p);
    }
  };
  mark(s.interactions, spec.seats, (q) => q.kind === 'seat' || q.kind === 'sit');
  mark(s.furniture, spec.furniture, () => true);
}

export function readAudience(spec: HeroSpec, s: Obj, place: (v: unknown) => Place | null) {
  readWalkable(spec, s);
  if (s.audience === undefined) return;
  const warn = (why: string) => console.warn(`[interiors] ${spec.id}: audience ${why}`);
  if (!Array.isArray(s.audience)) { warn('is not a list'); return; }
  const levels = new Set(spec.levels.map((l) => l.level)), out: AudienceGroup[] = [];
  let left = READ;
  const winged = !!spec.parts?.some((k) => k.wing);
  s.audience.forEach((v, i) => {
    const g = obj(v);
    if (!fin(g.level) || !levels.has(g.level)) { warn(`[${i}] names no known level`); return; }
    if (!Array.isArray(g.seats)) { warn(`[${i}] has no seats`); return; }
    const seats: AudienceSeat[] = [], owner = winged ? ownerOf(g) : {};
    for (const q of g.seats as unknown[]) {
      if (left <= 0) break;
      if (!Array.isArray(q) || q.length < 4 || !q.slice(0, 4).every(fin)) continue;
      const p = place({ at: [q[0], q[2]], y: q[1], yaw: q[3], level: g.level });
      if (p) { seats.push({ ...p, ...owner }); left--; }
    }
    if (seats.length < g.seats.length) warn(`[${i}]: ${g.seats.length - seats.length} seats skipped`);
    if (!seats.length) return;
    const when = whenOf(g.when), outfit = g.outfit === 'casual' || g.outfit === 'student' || g.outfit === 'athlete' ? g.outfit : undefined;
    out.push({ level: g.level, seats, fill: fin(g.fill) ? Math.min(1, Math.max(0, g.fill)) : 1, ...(when && { when }), ...(outfit && { outfit }), ...owner, ...(g.walkable === true && { walkable: true }) });
  });
  if (!out.length) return;
  spec.audience = out;
  let i = 0;
  for (const v of Array.isArray(s.people) ? s.people : []) {
    if (!place(v)) continue;
    const w = whenOf(obj(v).when), p = spec.people[i++];
    if (w && p) folk.set(p, w);
  }
}

interface Sitter extends AudienceSeat { g: Group; rank: number; seed: number; look: Appearance | null; off: (() => void) | null; want: boolean }
interface Group { level: number; when?: When; outfit: Wear; list: Sitter[]; mid: [number, number]; wide: number; share: number }

export function inTurn<T extends Place>(seats: T[], rnd: () => number): T[] {
  const grid = new Grid<T>(), used = new Set<T>(), out: T[] = [];
  for (const s of seats) grid.add(s);
  const order = seats.map((s) => ({ s, k: rnd() })).sort((a, b) => a.k - b.k);
  for (const { s } of order) {
    if (used.has(s)) continue;
    let at: T | undefined = s;
    for (let n = 1 + Math.floor(rnd() * 3); at && n > 0; n--) {
      used.add(at); out.push(at);
      const c: T = at, d = (q: T) => Math.hypot(q.at[0] - c.at[0], q.at[1] - c.at[1]);
      at = grid.near(c, 1.3).filter((q) => !used.has(q)).sort((a, b) => d(a) - d(b))[0];
    }
  }
  return out;
}

export function shareOut(groups: { want: number; d: number }[], most: number): number[] {
  const out = groups.map(() => 0), order = groups.map((_, i) => i).sort((a, b) => groups[a].d - groups[b].d);
  for (let i = 0; i < order.length && most > 0;) {
    let j = i + 1;
    while (j < order.length && groups[order[j]].d < Math.max(NEAR, groups[order[i]].d) + 10) j++;
    const tier = order.slice(i, j), sum = tier.reduce((n, k) => n + groups[k].want, 0);
    if (sum <= most) { for (const k of tier) out[k] = groups[k].want; most -= sum; }
    else {
      const part = tier.map((k) => ({ k, v: (groups[k].want * most) / sum }));
      for (const p of part) { out[p.k] = Math.floor(p.v); most -= out[p.k]; }
      for (const p of part.sort((a, b) => (b.v % 1) - (a.v % 1))) { if (most <= 0) break; out[p.k]++; most--; }
    }
    i = j;
  }
  return out;
}

const held = new Map<string, number>();
const keyOf = (x: number, z: number) => `${x},${z}`;
export const yields = (p: V3) => held.size > 0 && held.has(keyOf(p.x, p.z));

export class HallAudience {
  private ctx: Ctx; private spec: HeroSpec; private most: number;
  private groups: Group[] | null = null;
  private rows: Audience | null = null;
  private open = new Set<number>();
  private on = new Set<Sitter>();
  private queue: Sitter[] = [];
  private leaving: Sitter[] = [];
  private taken: V3 | null = null;
  private fresh = true; private night = false; private hour = 12; private t = 0; private rays = 0;
  private last: V3 = { x: NaN, y: 0, z: 0 };
  private frustum = new THREE.Frustum(); private m = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 1);

  static of(ctx: Ctx, spec: HeroSpec) { return spec.audience?.length ? new HallAudience(ctx, spec) : null; }
  private constructor(ctx: Ctx, spec: HeroSpec) { this.ctx = ctx; this.spec = spec; this.most = AUDIENCE[ctx.config.quality] ?? AUDIENCE.high; }

  get shown(): AudienceSeat[] { return [...this.on].map(({ at, y, yaw, level, part, room }) => ({ at, y, yaw, level, ...(part && { part }), ...(room && { room }) })); }
  keep: ((s: AudienceSeat) => boolean) | null = null;
  private held = new Set<Sitter>();
  get sitters(): readonly AudienceSeat[] { return (this.groups ?? this.build()).flatMap((g) => g.list); }
  get seated(): readonly AudienceSeat[] { return [...this.on]; }

  private get dark() { return (this.ctx.services.env?.night ?? 0) >= 0.5; }
  private get clock() { return this.ctx.services.env?.time ?? 12; }

  private build(): Group[] {
    const { spec } = this, seed = this.ctx.config.seed ?? 1, own = new Grid<Place & { when?: When }>(), used = new Grid<Sitter>();
    for (const p of spec.people) own.add({ at: p.at, y: p.y, yaw: p.yaw, level: p.level, when: folk.get(p) });
    const both = (a?: When, b?: When) => !a || !b || a === b;
    const wear: Wear = /academic|research|dorm|library|union|student|dining/.test(spec.layout.kind) ? 'student' : 'casual';
    return spec.audience!.map((a, i) => {
      const rnd = makeRng(seed, `audience:${spec.id}:${i}`), n = Math.round(a.seats.length * a.fill);
      const g: Group = { level: a.level, when: a.when, outfit: a.outfit ?? wear, list: [], mid: [0, 0], wide: 0, share: 0 };
      for (const s of inTurn(a.seats, rnd)) {
        if (g.list.length >= n) break;
        if (own.near(s, SAME).some((p) => both(p.when, a.when)) || used.near(s, SAME).some((q) => both(q.g.when, a.when))) continue;
        const o: Sitter = { ...(a.part && { part: a.part }), ...(a.room && { room: a.room }), ...s, g, rank: g.list.length, seed: Math.floor(rnd() * 1e9), look: null, off: null, want: false };
        used.add(o); g.list.push(o);
        g.mid[0] += s.at[0]; g.mid[1] += s.at[1];
      }
      g.mid = [g.mid[0] / (g.list.length || 1), g.mid[1] / (g.list.length || 1)];
      for (const s of g.list) g.wide = Math.max(g.wide, Math.hypot(s.at[0] - g.mid[0], s.at[1] - g.mid[1]));
      return g;
    }).filter((g) => g.list.length);
  }

  arrive() { this.fresh = true; }

  settle(here: HeroLevel, seen: (l: HeroLevel) => boolean) {
    if (!this.ctx.services.pedestrians?.spawnNpc) return;
    this.groups ??= this.build();
    const open = new Set(this.spec.levels.filter((l) => l === here || seen(l)).map((l) => l.level));
    const changed = open.size !== this.open.size || [...open].some((l) => !this.open.has(l));
    const was = this.open;
    this.open = open;
    const { came, moved } = this.follow();
    const had = this.on.size;
    for (const s of this.on) if (!open.has(s.level) || !this.kept(s)) this.drop(s);
    if (this.fresh) this.choose(true); else if (changed || moved) this.choose(false, was, came, moved ? had - this.on.size : 0);
  }
  private follow(): { came?: Set<Sitter>; moved: boolean } {
    if (!this.keep) return { moved: false };
    const before = this.held, held = new Set<Sitter>(), came = new Set<Sitter>();
    for (const g of this.groups!) for (const s of g.list) if (this.keep(s)) { held.add(s); if (!before.has(s)) came.add(s); }
    const moved = came.size > 0 || held.size !== before.size;
    this.held = held;
    if (moved) {
      this.queue = this.queue.filter((s) => held.has(s));
      this.leaving = this.leaving.filter((s) => held.has(s));
    }
    return { came, moved };
  }
  private kept(s: Sitter) { return !this.keep || this.held.has(s); }

  update(dt: number, me: V3) {
    if (!this.groups || !this.open.size) return;
    const hour = this.clock, gap = Math.abs(hour - this.hour) % 24, moved = Math.min(gap, 24 - gap) > 0.5;
    this.hour = hour;
    const d = Math.hypot(me.x - this.last.x, me.y - this.last.y, me.z - this.last.z), night = this.dark;
    if (d > JUMP || (moved && night !== this.night)) { this.choose(true); return; }
    if ((this.t -= dt) <= 0) {
      this.t = EVERY;
      if (night !== this.night || d > STEP) this.choose(false); else if (this.queue.length || this.leaving.length) this.swap();
    }
  }

  sit(at: V3 | null) {
    if (!at) { if (this.taken) { this.taken = null; if (this.groups && this.open.size && !this.fresh) this.choose(false); } return; }
    this.taken = { x: at.x, y: at.y, z: at.z };
    for (const s of this.on) if (this.mine(s)) this.drop(s);
  }
  private mine(s: Place) { const t = this.taken; return !!t && Math.abs(t.y - s.y) < 1.2 && Math.hypot(t.x - s.at[0], t.z - s.at[1]) < SAME; }

  reset() {
    for (const s of this.on) this.drop(s);
    this.rows?.end(); this.rows = null;
    this.open.clear(); this.held = new Set(); this.queue = []; this.leaving = []; this.taken = null; this.fresh = true;
  }

  private choose(now: boolean, was?: Set<number>, came?: Set<Sitter>, freed = 0) {
    const me = this.ctx.services.player.position;
    if (this.keep && !came) {
      this.follow();
      for (const s of this.on) if (!this.kept(s)) this.drop(s);
    }
    this.fresh = false; this.night = this.dark; this.hour = this.clock; this.t = EVERY;
    this.last = { x: me.x, y: me.y, z: me.z };
    const dist = (s: Place) => Math.hypot(s.at[0] - me.x, s.at[1] - me.z);
    for (const g of this.groups!) for (const s of g.list) s.want = false;
    const live = this.groups!.filter((g) => this.open.has(g.level) && due(g.when, this.night)).map((g) => {
      const c = Math.hypot(g.mid[0] - me.x, g.mid[1] - me.z);
      if (c - g.wide > FAR) return { g, c, d: Infinity, list: [] as Sitter[] };
      const list = this.keep ? g.list.filter((s) => this.held.has(s) && dist(s) <= FAR) : c + g.wide <= FAR ? g.list : g.list.filter((s) => dist(s) <= FAR);
      let d = Infinity;
      for (const s of list) d = Math.min(d, dist(s));
      return { g, c, d: !now && g.share ? Math.max(0, d - 6) : d, list };
    }).filter((o) => o.list.length);
    const shares = shareOut(live.map((o) => ({ want: o.list.length, d: o.d })), this.most);
    for (const g of this.groups!) g.share = 0;
    live.forEach(({ g, c, list }, i) => {
      const n = (g.share = shares[i]);
      const pick = n < list.length && g.wide > 30 && c + g.wide > FAR * 0.75
        ? list.map((s) => ({ s, k: dist(s) * 0.5 + (s.rank / g.list.length) * 30 - (!now && s.off ? 12 : 0) })).sort((a, b) => a.k - b.k).map((o) => o.s)
        : list;
      for (let k = 0; k < n; k++) pick[k].want = true;
    });
    this.leaving = [...this.on].filter((s) => !s.want);
    this.queue = live.flatMap((o) => o.list.filter((s) => s.want && !s.off && !this.mine(s)));
    if (now) {
      for (const s of this.leaving) this.drop(s);
      for (const s of this.queue) this.come(s);
      this.leaving = []; this.queue = [];
    } else {
      if (came) {
        this.queue = this.queue.filter((s) => {
          if (was!.has(s.level) && !came.has(s)) return true;
          if (this.on.size >= this.most) {
            const o = this.leaving.pop();
            if (!o) return true;
            this.drop(o);
          }
          this.come(s); freed--;
          return false;
        });
        this.queue = this.queue.filter((s) => {
          if (freed <= 0 || this.on.size >= this.most) return true;
          this.come(s); freed--;
          return false;
        });
      } else if (was) this.queue = this.queue.filter((s) => was.has(s.level) || (this.come(s), false));
      this.swap();
    }
  }

  private swap() {
    const cam = this.ctx.camera;
    cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem);
    this.rays = 24;
    this.leaving = this.leaving.filter((s) => { if (this.sees(s)) return true; this.drop(s); return false; });
    this.queue = this.queue.filter((s) => {
      if (this.mine(s)) return false;
      if (this.on.size >= this.most || this.sees(s)) return true;
      this.come(s);
      return false;
    });
  }

  private sees(s: Place) {
    const c = this.ctx.camera.position, dx = s.at[0] - c.x, dy = s.y + 1.2 - c.y, dz = s.at[1] - c.z, l = Math.hypot(dx, dy, dz);
    if (l > FAR + 3) return false;
    if (l < 3) return true;
    this.ball.center.set(s.at[0], s.y + 0.8, s.at[1]);
    if (!this.frustum.intersectsSphere(this.ball)) return false;
    if (this.rays-- <= 0) return true;
    return !this.ctx.physics.raycast(c, { x: dx / l, y: dy / l, z: dz / l }, l - 0.6, GROUP.static);
  }

  private come(s: Sitter) {
    if (s.off || !this.kept(s)) return;
    this.rows ??= new Audience(this.ctx, 0, this.most, { anyFloor: true });
    if (!s.look) {
      const a: Appearance = { seed: s.seed, outfit: s.g.outfit, backpack: false };
      s.look = this.ctx.services.characters?.resolve?.(a, { unpacked: true }) ?? a;
    }
    s.off = this.rows.add({ role: 'seat', at: s.at, yaw: s.yaw, lift: s.y, look: s.look, anim: 'sit', acts: ['sit'], pace: 1 });
    if (!s.off) return;
    this.on.add(s);
    const k = keyOf(s.at[0], s.at[1]);
    held.set(k, (held.get(k) ?? 0) + 1);
  }

  private drop(s: Sitter) {
    if (!s.off) return;
    s.off(); s.off = null; this.on.delete(s);
    const k = keyOf(s.at[0], s.at[1]), n = (held.get(k) ?? 1) - 1;
    if (n) held.set(k, n); else held.delete(k);
  }
}
