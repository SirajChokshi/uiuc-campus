

import type * as THREE from 'three/webgpu';
import type { Pacer } from '../../../core/hillclimb/walkin-street-hooks.ts';
import { lentBy, street } from '../../../core/hillclimb/walkin-street.ts';
import { outlook } from '../../../core/outlook.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroLevel } from '../hero-spec.ts';
import { answerFor } from './walkin-street-lend.ts';
import { FarRows } from './walkin-street-rows.ts';
import { Cone, Held, inSight, opens, REACH, type Open, type Reach } from './walkin-street-view.ts';

export const STEP = 0.13, REDRAW = 0.06, CHOOSE = 0.4, STRIDE = 0.12;
const FEEDERS = 120, SLOW = 0.4;
const EASY = 1 / 15, COAST = 50;
const COAST_FAR = 90;
const STROLL = 35;
const CLOSE = 20;
const NEARBY = 40;
const TURNS = 6, STILL = 16, UNSEEN = 20;

interface V3 { x: number; y: number; z: number }
export interface Car { position: V3; size: V3; yaw: number; speed: number; driver: string; owner: string; kinematic?: boolean; alive?: boolean; sheltered?: boolean; indoor?: boolean; object: { visible: boolean; children: { type: string }[] }; }
export interface Walker { id: number; position: V3; velocity: V3; state: string; speed: number; alive: boolean; sheltered?: boolean; npc: unknown; view: unknown; dist: number; acc: number; ground: number; coast: boolean; coastX: number; coastZ: number; coasted: number; group?: { members: Walker[] } | null; passage?: { veiled?: boolean } | null }
interface Handle { full: unknown; crowd: number | null }
interface Doors { watched(x: number, y: number, z: number, margin?: number): boolean }
interface Sim { classChange?: { doors?: Doors }; agents: Walker[]; focus: V3; wanted: number; update(dt: number, ...a: unknown[]): void; tick(a: Walker, dt: number): void }
interface Crowd { t: number; shown(a: Walker, s: Sim): boolean; assign(s: Sim, ...a: unknown[]): void }
interface Preset { lod: number[]; riders: number }
interface Fleet { all: Car[]; view: { q: Preset; draw(cars: Car[], mine: Car | null, dt: number): void; pixels?: { sweep(now: number): void; now: number } | null } }

export interface Other { pace(name: string, dt: number, late: boolean): number; draw(run: () => void): void; draws(v: object): boolean; shows(a: object): boolean; walks(a: object): number; bodies(a: object): boolean; watch(all: readonly object[]): void; tick(dt: number, calm: boolean): void; readonly coarse: boolean }
export const otherLife = () => (outlook as { life?: Other | null }).life ?? null;

export type Seen = Open;

const carries = (v: Car) => { const k = v.object.children; for (let i = 0; i < k.length; i++) if (k[i].type !== 'Object3D') return true; return false; };
const standing = (s: string) => s === 'idle' || s === 'sit' || s === 'chat' || s === 'phone';
const calmOwner = (o: string) => o === 'vehicles' || o === 'traffic' || o === 'transit' || o === 'police';
interface Pick<T> { t: T; score: number }
const byScore = (a: Pick<unknown>, b: Pick<unknown>) => a.score - b.score;

export function calm(S: { player?: { vehicle?: unknown }; police?: { level: number }; transit?: { riding?: unknown }; activities?: { active?: unknown }; vehicles?: { all: readonly Car[] } }) {
  if (S.player?.vehicle || S.police?.level || S.transit?.riding || S.activities?.active) return false;
  for (const v of S.vehicles?.all ?? []) if (v.driver === 'none' ? Math.abs(v.speed) > 0.5 : v.driver === 'player' || !v.kinematic || !calmOwner(v.owner)) return false;
  return true;
}

export class Glimpse implements Pacer {
  readonly reach: Reach;
  readonly cars = new Set<Car>();
  readonly people = new Set<Walker>();
  private bodied = new Set<Walker>();
  share = 0;
  asleep = false;
  distant = 0;
  on = false;
  clutter = false;
  level: HeroLevel | null = null;
  seen: Seen = { sees: () => true };
  private ctx: Ctx;
  private fleet: Fleet | null;
  private sim: Sim | null;
  private crowd: Crowd | null;
  private undo: (() => void)[] = [];
  private owed = 0; private since = 0; private wait = 0;
  private quiet = true;
  private rolling = true; private stale = true;
  private list: Car[] = [];
  private moved: { v: Car; x: number; z: number }[] = [];
  private hidden = new Set<Car>();
  private readonly cone = new Cone();
  private rows: FarRows | null = null;
  private give: ((again?: boolean) => void) | null = null;
  private close = false;
  private crossing: Walker[] = [];
  private walkers: Pick<Walker>[] = [];
  private lean: Preset | null = null;
  private lookX = 0; private lookZ = 0;
  private other: Other | null = null;
  private lifted: Walker[] = [];

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    this.reach = REACH[ctx.config?.quality] ?? REACH.high;
    const f = ctx.services.vehicles as unknown as Fleet | undefined;
    this.fleet = f?.view && typeof f.view.draw === 'function' && Array.isArray(f.all) ? f : null;
    const c = lentBy<{ sim: Sim; view: Crowd }>(ctx, 'people');
    this.sim = c?.sim ?? null; this.crowd = c?.view ?? null;
  }

  easy = false;
  private owedEasy = 0;

  private get mine() { return this.on && outlook.thin; }

  attach() {
    if (this.undo.length) return;
    const live = { on: true };
    this.undo.push(() => { live.on = false; });
    const wrap = <T extends object, K extends keyof T>(o: T, k: K, make: (f: T[K]) => T[K]) => {
      const own = Object.hasOwn(o, k), f = o[k] as unknown as (...a: unknown[]) => unknown, w = make(f as T[K]) as unknown as (...a: unknown[]) => unknown;
      const h = function (this: unknown, ...a: unknown[]) { return (live.on ? w : f).apply(this, a); };
      o[k] = h as T[K];
      this.undo.push(() => { if (o[k] !== (h as unknown)) return; if (own) o[k] = f as T[K]; else delete o[k]; });
    };
    const F = this.fleet, S = this.sim, C = this.crowd;
    if (F) {
      const V = F.view, q = V.q;
      this.lean = { ...q, lod: [0, q.lod[1] * 0.5, q.lod[2]], riders: 0 };
      wrap(V, 'draw', (draw) => (cars, mine, dt) => {
        if (this.easy && !outlook.thin && !mine && this.owedEasy > 0) return this.glide(cars, this.owedEasy, () => draw.call(V, cars, mine, dt));
        if (!this.mine || mine || outlook.parked || !this.quiet) return draw.call(V, cars, mine, dt);
        this.drawCars(cars, (l) => { V.q = this.share > 0.5 ? q : this.lean!; try { draw.call(V, l, mine, dt); } finally { V.q = q; } });
      });
      const px = V.pixels;
      if (px && typeof px.sweep === 'function') wrap(px, 'sweep', (sweep) => (now) => { if (now - px.now > 2) this.rest(px, now); sweep.call(px, now); });
    }
    if (S && C) {
      this.rows = FarRows.of(C);
      this.rows?.attach(wrap, () => outlook.thin, () => this.mine);
      const D = S.classChange?.doors;
      if (D && typeof D.watched === 'function') wrap(D, 'watched', (watched) => (x, y, z, margin = 0) => watched.call(D, x, y, z, margin) || this.watches(x, y, z, margin));
      wrap(S, 'update', (update) => (dt, ...a) => {
        const o = (!this.on || this.asleep) && outlook.thin ? otherLife() : null;
        if (o) (outlook as { life?: Other | null }).life = null;
        try { update.call(S, dt, ...a); } finally { if (o) (outlook as { life?: Other | null }).life = o; }
        if (this.mine && !this.asleep && !S.wanted && dt > 0) { this.walk(S, dt); this.rows?.walk(dt); }
      });
      wrap(C, 'shown', (shown) => (a, s) => {
          if (a.npc || !outlook.thin) return shown.call(C, a, s);
          if (!this.on || a.passage?.veiled) return false;
          return this.shows(a);
        });
      wrap(C, 'assign', (assign) => (s, ...a) => {
        if (!this.mine || this.share > 0.5) return assign.call(C, s, ...a);
        for (const p of s.agents) if (this.shows(p) && !this.bodies(p)) { p.position.y += 50; this.lifted.push(p); }
        try { assign.call(C, s, ...a); } finally { for (const p of this.lifted) p.position.y -= 50; this.lifted.length = 0; }
      });
    }
  }

  private rest(px: object, now: number) {
    const idle = (px as { idle?: Set<{ wanted: number }> }).idle;
    if (idle instanceof Set) for (const l of idle) l.wanted = Math.max(l.wanted, now - 3 - Math.random() * 2);
  }

  detach() {
    this.lighten(false);
    this.stop();
    for (const u of this.undo.reverse()) u();
    this.undo = [];
  }

  private shows(a: Walker) { return this.people.has(a) || (!this.known.has(a) && this.admit(a)); }
  private bodies(a: Walker) { return this.bodied.has(a); }
  private draws(v: Car) { return this.cars.has(v); }
  private known = new Set<Walker>();
  private heldCars = new Held<Car>();
  private heldPeople = new Held<Walker>();
  private came = new Set<object>();

  private admit(a: Walker) {
    this.known.add(a);
    if (!a.alive || a.sheltered || !this.level) return false;
    const p = a.position;
    if (!this.rows?.had(a) && !inSight(this.cone, this.seen, p.x, p.y, p.z, 0.5, 1.8, this.reach.people, true)) return false;
    this.people.add(a); this.heldPeople.add(a);
    return true;
  }

  start(share: number) {
    this.on = true; this.asleep = false; this.share = 0; this.wait = CHOOSE; this.owed = 0; this.since = REDRAW;
    this.follow();
    if (share > 0) {
      for (const v of this.fleet?.all ?? []) this.cars.add(v);
      for (const a of this.sim?.agents ?? []) this.people.add(a);
      this.rows?.fill(true);
    } else this.rows?.fill(false);
    this.choose();
    if (this.crowd) this.crowd.t = 0;
  }

  stop() {
    if (this.crowd) this.crowd.t = 0;
    if (!this.on) return;
    this.on = false; this.asleep = false; this.share = 0; this.distant = 0; street.far = 0;
    for (const v of this.hidden) this.reveal(v);
    this.heldCars.clear(); this.heldPeople.clear(); this.fed.clear(); this.came.clear(); this.behind.clear();
    this.hidden.clear(); this.cars.clear(); this.people.clear(); this.known.clear(); this.bodied.clear();
    this.crossing = []; this.list = [];
    this.release();
  }

  sleep(on: boolean) {
    if (this.asleep === on) return;
    this.asleep = on;
    if (!on) { this.wait = CHOOSE; this.stale = true; this.choose(); }
  }

  private watches(x: number, y: number, z: number, margin: number) {
    if (!this.mine || this.asleep) return false;
    const C = this.cone, dx = x - C.x, dz = z - C.z;
    return dx * dx + dz * dz < this.reach.people ** 2 && C.holds(dx, dz, 1 + margin) && (!this.seen.sure || opens(this.seen, x, y, z, 2 + margin, 1.8));
  }

  soon() { this.wait = 0; }

  private release() { this.give?.(outlook.thin && otherLife() === this.other); this.give = null; this.other = null; }

  private follow() {
    const o = otherLife();
    if (o === this.other) return;
    this.release();
    this.other = o;
    if (o) this.give = answerFor(o, {
      draws: (v) => outlook.parked || !this.quiet || this.cars.has(v as Car),
      shows: (a) => this.shows(a as Walker),
      walks: (a) => (this.asleep ? 0 : this.people.has(a as Walker) ? (this.behind.has(a as Walker) ? UNSEEN : standing((a as Walker).state) ? STILL : TURNS) : this.fed.has(a as Walker) ? UNSEEN : 0),
      bodies: (a) => this.share > 0.5 || this.bodied.has(a as Walker),
      coarse: false,
    });
  }

  tick(dt: number, share: number) {
    if (!this.on) return;
    const was = this.share;
    this.share = share;
    if (otherLife() !== this.other) { this.follow(); this.wait = 0; }
    this.wait -= dt;
    if (this.asleep) { if (this.wait <= 0) { this.wait = CHOOSE; this.quiet = calm(this.ctx.services as never); } return; }
    if (this.wait <= 0 || (this.wait < CHOOSE - 0.1 && this.cone.stale(this.ctx.camera as THREE.PerspectiveCamera))) { this.wait = CHOOSE; this.choose(); }
    if ((was > 0.5) !== (share > 0.5)) { this.stale = true; if (this.crowd) this.crowd.t = 0; }
  }

  keeps(root: string) {
    return root.startsWith('vehicles') ? this.on && !!this.fleet : this.clutter;
  }

  pace(name: string, dt: number, late: boolean, run: (dt: number) => void) {
    if (!outlook.thin) {
      if (!this.easy || name !== 'traffic' || late) return false;
      street.far = COAST * COAST; street.stroll = STROLL;
      this.owedEasy += dt;
      if (this.owedEasy >= EASY - 2e-3) { const d = Math.min(this.owedEasy, 0.1); this.owedEasy = 0; run(d); }
      return true;
    }
    street.stroll = this.easy ? STROLL : 0;
    if (name === 'streetlife') { if (this.clutter) run(dt); return true; }
    if (!this.on) {
      if (!otherLife()) return false;
      if (!calm(this.ctx.services as never) || outlook.parked) return false;
      outlook.still = true;
      return true;
    }
    if (!this.quiet || outlook.parked) { run(dt); return true; }
    if (this.asleep) { if (!this.other) return false; outlook.still = true; return true; }
    if (name === 'traffic') {
      if (late) { run(dt); return true; }
      street.far = COAST_FAR * COAST_FAR;
      this.owed += dt;
      if (this.owed >= STEP - 1e-3) { const d = Math.min(this.owed, 0.2); this.owed = 0; run(d); }
      return true;
    }
    if (!late) return true;
    this.since += dt;
    const due = this.rolling || this.stale ? REDRAW : 1;
    if (this.close || this.since >= due - 1e-3 || this.turned()) { const d = this.since; this.since = 0; this.stale = false; run(d); }
    return true;
  }

  private turned() {
    const e = this.ctx.camera.matrixWorld.elements;
    return e[8] * this.lookX + e[10] * this.lookZ < 0.97;
  }

  private drawCars(all: Car[], draw: (l: Car[]) => void) {
    const e = this.ctx.camera.matrixWorld.elements;
    this.lookX = e[8]; this.lookZ = e[10];
    const L = this.list, lead = Math.min(this.owed, STEP);
    L.length = 0; this.rolling = this.close = false;
    for (const v of all) {
      if (this.draws(v)) {
        L.push(v);
        if (Math.abs(v.speed) > 0.05) { this.rolling = true; if (!this.close && Math.abs(v.position.x - e[12]) + Math.abs(v.position.z - e[14]) < NEARBY) this.close = true; }
        if (this.hidden.delete(v)) this.reveal(v);
        if (lead > 0 && v.owner === 'traffic' && v.kinematic && v.speed > 0) {
          const p = v.position, d = v.speed * lead;
          this.moved.push({ v, x: p.x, z: p.z });
          p.x -= Math.sin(v.yaw) * d; p.z -= Math.cos(v.yaw) * d;
        }
      } else if (!this.hidden.has(v) && v.object.visible && carries(v)) { v.object.visible = false; this.hidden.add(v); }
    }
    try { draw(L); } finally {
      for (const m of this.moved) { m.v.position.x = m.x; m.v.position.z = m.z; }
      this.moved.length = 0;
    }
  }

  lighten(on: boolean) {
    const was = this.easy;
    this.easy = on && calm(this.ctx.services as never);
    if (was && !this.easy) { this.owedEasy = 0; street.stroll = 0; if (!this.on) street.far = 0; }
  }

  private glide(all: Car[], lead: number, draw: () => void) {
    for (const v of all) {
      if (v.owner !== 'traffic' || !v.kinematic || !(v.speed > 0)) continue;
      const p = v.position, d = v.speed * lead;
      this.moved.push({ v, x: p.x, z: p.z });
      p.x -= Math.sin(v.yaw) * d; p.z -= Math.cos(v.yaw) * d;
    }
    try { draw(); } finally {
      for (const m of this.moved) { m.v.position.x = m.x; m.v.position.z = m.z; }
      this.moved.length = 0;
    }
  }

  private reveal(v: Car) { if (!v.sheltered) v.object.visible = true; }

  private walk(S: Sim, dt: number) {
    if (this.other) return;
    const f = S.focus;
    for (const a of this.people) this.stride(S, a, f, dt, this.behind.has(a) ? SLOW : STRIDE);
    for (const a of this.crossing) if (!this.people.has(a)) this.stride(S, a, f, dt, a.state === 'cross' ? STRIDE * 2 : SLOW);
  }

  private stride(S: Sim, a: Walker, f: V3, dt: number, every = STRIDE) {
    if (!a.alive) return;
    const p = a.position;
    a.dist = Math.hypot(p.x - f.x, p.z - f.z);
    a.acc += dt;
    if (a.acc < (standing(a.state) ? STRIDE * 3 : every) * (0.8 + (a.id % 5) * 0.1)) {
      if (a.coast) { p.x += a.coastX * dt; p.z += a.coastZ * dt; a.coasted += dt; p.y += (a.ground - p.y) * Math.min(1, dt * 10); }
      return;
    }
    const step = Math.min(a.acc, 0.6); a.acc = 0;
    if (a.coasted > 0) { p.x -= a.coastX * a.coasted; p.z -= a.coastZ * a.coasted; a.coasted = 0; }
    a.coast = false;
    S.tick(a, step);
    if (a.alive && (a.state === 'walk' || a.state === 'cross') && a.speed > 0.05) {
      const l = Math.hypot(a.velocity.x, a.velocity.z) || 1;
      a.coast = true; a.coastX = (a.velocity.x / l) * a.speed; a.coastZ = (a.velocity.z / l) * a.speed;
    }
  }

  choose() {
    const c = this.ctx, cam = c.camera as THREE.PerspectiveCamera, l = this.level, S = this.seen, C = this.cone, K = this.reach;
    this.quiet = calm(c.services as never);
    if (!l) return;
    C.aim(cam);
    const cars = this.fleet?.all ?? [], agents = this.sim?.agents ?? [];

    const before = new Set(this.cars);
    this.cars.clear();
    for (const v of cars) {
      if (v.sheltered || v.indoor) { this.heldCars.drop(v); continue; }
      const p = v.position, r = v.size.z / 2 + 0.5, was = before.has(v), ahead = v.driver !== 'none' ? v.speed * CHOOSE * 1.5 : 0;
      if (this.heldCars.keep(v, inSight(C, S, p.x, p.y, p.z, r, v.size.y, K.cars, was) || (ahead > 0.5 && inSight(C, S, p.x - Math.sin(v.yaw) * ahead, p.y, p.z - Math.cos(v.yaw) * ahead, r, v.size.y, K.cars, false)))) this.cars.add(v);
    }
    if (before.size !== this.cars.size) this.stale = true; else for (const v of this.cars) if (!before.has(v)) { this.stale = true; break; }

    if (this.rows) this.distant = this.rows.choose((x, y, z, was) => inSight(C, S, x, y, z, 0.5, 1.8, K.people, was), this.came);

    const W = this.walkers; W.length = 0;
    this.crossing = []; this.fed.clear(); this.known.clear(); this.behind.clear();
    const next = new Set<Walker>();
    for (const a of agents) {
      this.known.add(a);
      if (!a.alive || a.sheltered) { this.heldPeople.drop(a); continue; }
      const p = a.position, d = Math.hypot(p.x - C.x, p.z - C.z), was = this.people.has(a) || this.came.has(a);
      if (this.came.has(a)) this.heldPeople.add(a);
      if (!this.heldPeople.keep(a, inSight(C, S, p.x, p.y, p.z, 0.5, 1.8, K.people, was))) { this.feed(a, d); continue; }
      next.add(a);
      if (S.sure && !opens(S, p.x, p.y, p.z, 3, 1.8)) { this.behind.add(a); continue; }
      if ((a.view as Handle | null)?.full && d < CLOSE + (this.bodied.has(a) ? 4 : 0)) W.push({ t: a, score: d - (this.bodied.has(a) ? 10 : 0) });
    }
    let changed = next.size !== this.people.size;
    if (!changed) for (const a of next) if (!this.people.has(a)) { changed = true; break; }
    this.people.clear(); for (const a of next) this.people.add(a);
    this.heldPeople.prune((a) => next.has(a)); this.heldCars.prune((v) => this.cars.has(v));
    W.sort(byScore);
    const keep = new Set<Walker>();
    for (let i = 0; i < W.length && i < K.bodies; i++) keep.add(W[i].t);
    if (keep.size !== this.bodied.size) changed = true;
    this.bodied = keep;
    W.length = 0;
    if (changed && this.crowd) this.crowd.t = 0;
  }

  private fed = new Set<Walker>();
  private behind = new Set<Walker>();
  private feed(a: Walker, d: number) {
    if (a.state === 'cross' ? d < 120 : (a.state === 'walk' || a.state === 'wait') && d < this.reach.people && this.crossing.length < FEEDERS) { this.crossing.push(a); this.fed.add(a); }
  }

}
