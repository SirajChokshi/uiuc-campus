import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { driveAway } from '../../../traffic/peaceful-chase/block.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { spare } from '../../nrace/spared.ts';
import type { PackHost } from '../../packs.ts';
import type { Who } from '../../packs/story/cast.ts';
import { attempt } from '../../packs/story/hooks.ts';
import { Person, type Crowd } from '../../packs/story/person.ts';
import { makeProp, type PropKind } from '../../packs/story/props.ts';
import { clamp } from '../../packs/story/rules.ts';
import { awayFrom, offstage } from '../../packs/story/sight.ts';
import { crowdFor, type Stage } from '../../packs/story/stage.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { enlistProp, rehome } from '../../play-real/story/index.ts';
import { stageOn } from '../../play-real/story/member.ts';
import type { Sites } from '../../sites.ts';
import { adoptCar, adoptPerson, type Adopted } from '../hooks.ts';
import { questWorld, type After, type Area, type Keep, type QuestSet, type QuestWorld, type SetOpts } from '../index.ts';
import { UNLOAD } from '../world.ts';
import { castLook, driverOf, fitsLook, seedOf } from '../persona.ts';
import { storyCast } from '../story/persona.ts';

export interface Lot {
  ctx: Ctx;
  sites: Sites;
  crowd: Crowd;
  st: Stage | null;
  here(): XZ;
  walk(a: XZ, b: XZ): Path;
}

export const lotOf = (st: Stage): Lot => ({ ctx: st.ctx, sites: st.s.sites, crowd: st.set.crowd, st, here: () => st.here, walk: (a, b) => st.walkRoute(a, b) });
export function lotFor(h: PackHost): Lot {
  const crowd = crowdFor(h.ctx, h.sites);
  return { ctx: h.ctx, sites: h.sites, crowd, st: null, here: () => h.here, walk: (a, b) => crowd.way!(a, b, 120) };
}

export const spotKey = (p: XZ) => `${Math.round(p[0])},${Math.round(p[1])}`;
export function corridor(p: Path, r: number, from = 0, to = p.length): Area {
  const a = clamp(from, 0, p.length), b = clamp(to, a, p.length), pts: XZ[] = [];
  for (let s = a; s < b; s += 20) { const q = p.sample(s).at; pts.push([Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]); }
  const e = p.sample(b).at; pts.push([Math.round(e[0] * 10) / 10, Math.round(e[1] * 10) / 10]);
  return { path: pts, r };
}

export const xz = (o: { position: { x: number; z: number } }): XZ => [o.position.x, o.position.z];


type Tick = (dt: number) => boolean | void;
const drivers = new WeakMap<Stage, Set<Tick>>();
const driven = (st: Stage | null): st is Stage => !!st && (!!st.s.plan?.script || typeof st.tick === 'function');

export function during(st: Stage, fn: Tick) {
  let all = drivers.get(st);
  if (!all) {
    const mine = (all = new Set<Tick>());
    drivers.set(st, mine);
    const run = (dt: number) => { for (const f of mine) if (attempt(() => f(dt)) === false) mine.delete(f); };
    const sc = st.s.plan?.script;
    if (sc) { const tick = sc.tick; sc.tick = (s, dt) => { tick?.(s, dt); run(dt); }; }
    else if (typeof st.tick === 'function') { const tick = st.tick.bind(st); st.tick = (dt) => { tick(dt); run(dt); }; }
  }
  all.add(fn);
  return () => { all!.delete(fn); };
}

const musters = new WeakMap<Stage, Set<Patch>>();
export function disband(st: Stage) { for (const g of musters.get(st) ?? []) g.disband(); }


const FOOT: Partial<Record<PropKind, number>> = { crate: 0.4, acorn: -0.28, cards: -0.3 };
export const footOf = (kind: PropKind, size = 1) => (FOOT[kind] ?? 0) * size;

export interface Held {
  id: string;
  move?: Tick;
  used: boolean;
  k?: Keep<any>;
}
export interface Thing extends Held { o: THREE.Object3D; kind: PropKind; y: number }
export interface Extra extends Held {
  p: Person; who: Who; home: XZ; pose: Anim; face: XZ;
  on: Stage | null;
  wait: number;
  gone: number;
  out: Adopted | null;
  n: number;
}
export interface Jam extends Held { v: Vehicle; home: XZ; yaw: number; y: number; wait: number; off: boolean; taken: boolean }
export interface Later<T> { readonly it: T | undefined; cancel(): void }

interface Look { after?: After; loose?: boolean; size?: number; lift?: number }

let serial = 0;

export class Patch {
  readonly w: QuestWorld;
  readonly set: QuestSet;
  readonly ctx: Ctx;
  lot: Lot;
  private mine = new Map<string, Held>();
  private waits = new Set<() => void>();
  private going = new Map<Held, () => boolean>();
  private sweep = 0;
  private stop?: () => void;
  private clock = 0;

  constructor(lot: Lot, o: SetOpts) {
    this.lot = lot; this.ctx = lot.ctx;
    this.w = questWorld(lot.ctx);
    this.set = this.w.take(o);
    if (lot.st) this.join(lot.st);
  }

  join(st: Stage) {
    if (this.stop) return;
    if (this.lot.crowd !== st.set.crowd) stageOn(this.lot.crowd, st);
    this.lot = lotOf(st);
    let m = musters.get(st);
    if (!m) musters.set(st, (m = new Set()));
    m.add(this);
    this.stop = during(st, (dt) => {
      for (const h of this.mine.values()) if (h.used && h.move && h.move(dt) === false) h.move = undefined;
      if (this.waits.size && (this.clock -= dt) <= 0) { this.clock = 0.25; for (const f of [...this.waits]) f(); }
      if (this.going.size && (this.sweep -= dt) <= 0) { this.sweep = 0.5; for (const [t, gone] of this.going) if (gone()) { this.going.delete(t); this.set.release(t.id, 'now'); } }
    });
    st.s.cleanup?.(() => {
      this.disband();
      this.waits.clear(); this.stop?.();
    });
  }

  get st() { return this.lot.st; }
  seen(p: XZ, r = 2) { return this.w.seen(p, r); }
  height(p: XZ, near?: number) { return this.lot.crowd.height(p, near); }
  me(): XZ { const p = this.ctx.services.player?.position; return p ? [p.x, p.z] : this.lot.here(); }

  spec<T extends Held>(id: string, k: Keep<T>, rest?: (t: T, won: boolean) => void): Keep<T> {
    const hold = (t: T) => { t.used = true; t.id = id; this.mine.set(id, t); this.going.delete(t); t.k = k; };
    return {
      ...k,
      build: () => { const t = k.build(); if (t) hold(t); return t; },
      reuse: (t) => { if (k.reuse?.(t) === false) return false; hold(t); return true; },
      rest: (t, won) => { t.used = false; this.mine.delete(t.id); rest?.(t, won); },
      idle: (t, dt) => { if (t.move && t.move(dt) === false) t.move = undefined; },
      drop: (t) => { if (this.mine.get(t.id) === t) this.mine.delete(t.id); k.drop(t); },
    };
  }

  later<T>(id: string, at: XZ, r: number, k: Keep<T>, due?: () => boolean): Later<T> {
    let it: T | undefined;
    const now = () => { this.waits.delete(check); it = this.set.keep(id, k); };
    const check = () => { if (due?.() || !this.seen(at, r)) now(); };
    if (this.set.get(id) !== undefined || !driven(this.st) || !this.seen(at, r) || due?.()) now(); else this.waits.add(check);
    return { get it() { return it; }, cancel: () => { this.waits.delete(check); } };
  }

  near(at: XZ, r: number, fn: () => void) {
    if (dist(this.me(), at) < r) { fn(); return; }
    const id = `near${++serial}`;
    let done = false;
    this.set.keep(id, { build: () => ({}), drop: () => { done = true; }, after: 'stay', idle: () => {
      if (done || this.st || !this.set.held || dist(this.me(), at) >= r) return;
      done = true; this.set.release(id, 'now'); fn();
    } });
    this.set.release(id, 'stay');
  }

  free(t: Held, after: After = 'leave') {
    if (!t.used) return;
    this.set.release(t.id, after); t.used = false; this.mine.delete(t.id);
    const k = t.k;
    if (after !== 'leave' || !k) return;
    this.going.set(t, () => {
      if (k.alive && !k.alive(t)) return true;
      const p = typeof k.at === 'function' ? k.at(t) : k.at ?? this.me();
      return !this.seen(p, k.size ?? 2);
    });
  }

  animate(h: Held, fn: Tick) {
    if (!this.ctx.scene || (h.used && !driven(this.st))) { for (let i = 0; i < 400 && fn(0.05) !== false; i++); h.move = undefined; return; }
    h.move = fn;
  }


  make(kind: PropKind, at: XZ, yaw = 0, loose = false): THREE.Object3D {
    const st = this.st, real = !!this.ctx.scene;
    const o = real || !st ? makeProp(kind) : loose || !st.prop ? st.set.add(kind) : st.prop(kind, at, yaw).o;
    o.position.set(at[0], this.height(at), at[1]); o.rotation.set(0, yaw, 0);
    this.set.root.add(o);
    if (real) {
      if (loose && o.children[0]) o.children[0].castShadow = false;
      enlistProp(this.ctx, { o }, kind, loose);
    }
    return o;
  }

  private thingSpec(id: string, kind: PropKind, at: XZ, yaw: number, o: Look) {
    const size = o.size ?? 1;
    const stand = (t: Thing) => {
      t.y = this.height(at) + (o.lift ?? 0);
      t.o.position.set(at[0], t.y, at[1]); t.o.rotation.set(0, yaw, 0); t.o.scale.setScalar(size); t.o.visible = true; t.move = undefined;
    };
    return this.spec<Thing>(id, {
      at: (t) => xz(t.o), size: 1.5, after: o.after ?? 'stay', blocks: false,
      build: () => { const t: Thing = { id, o: this.make(kind, at, yaw, !!o.loose), kind, y: 0, used: true }; stand(t); return t; },
      alive: (t) => !!t.o.parent,
      reuse: (t) => {
        const moved = dist(xz(t.o), at) > 0.3 || Math.abs(t.o.position.y - t.y) > 0.3 || Math.abs(t.o.rotation.x) + Math.abs(t.o.rotation.z) > 0.05;
        if ((moved || t.move) && !this.seen(xz(t.o)) && !this.seen(at)) { stand(t); rehome(t.o); }
        else t.o.children[0]?.scale.setScalar(1);
        return true;
      },
      drop: (t) => t.o.removeFromParent(),
    }, (t) => { t.o.children[0]?.scale.setScalar(1); });
  }

  prop(id: string, kind: PropKind, at: XZ, yaw = 0, o: Look = {}): Thing { return this.set.keep(id, this.thingSpec(id, kind, at, yaw, o)); }
  propLater(id: string, kind: PropKind, at: XZ, yaw: number, o: Look = {}, due?: () => boolean) { return this.later(id, at, 1.5, this.thingSpec(id, kind, at, yaw, o), due); }

  loose(kind: PropKind, at: XZ, size = 1): Thing { return this.prop(`loose${++serial}`, kind, at, 0, { after: 'leave', loose: true, size }); }

  aboard(t: Thing, toss: (o: THREE.Object3D, done: () => void) => void) {
    let a = 0;
    t.move = (dt) => {
      if (!t.used) { this.settle(t, { hold: true }); return; }
      if ((a += dt) < 2) return;
      this.free(t, 'now'); return false;
    };
    toss(t.o, () => { if (t.used) this.free(t, 'now'); });
  }

  settle(t: Thing, o: { to?: XZ; secs?: number; lift?: number; size?: number; hold?: boolean } = {}) {
    const q = t.o, x0 = q.position.x, y0 = q.position.y, z0 = q.position.z, k0 = q.scale.x, k1 = o.size ?? k0;
    const to = o.to ?? [x0, z0], y1 = this.height(to, y0) + footOf(t.kind, k1);
    const rx = q.rotation.x, rz = q.rotation.z, secs = o.secs ?? 0.3 + Math.min(0.5, Math.sqrt(Math.max(0, y0 - y1)) * 0.25);
    let a = 0;
    t.y = y1;
    if (!o.hold) this.free(t, 'leave');
    this.animate(t, (dt) => {
      const k = clamp((a += dt / secs), 0, 1), e = o.lift ? k : 1 - (1 - k) ** 2;
      q.position.set(x0 + (to[0] - x0) * e, y0 + (y1 - y0) * k * k + Math.sin(k * Math.PI) * (o.lift ?? 0), z0 + (to[1] - z0) * e);
      q.rotation.x = rx * (1 - k); q.rotation.z = rz * (1 - k);
      q.scale.setScalar(k0 + (k1 - k0) * k);
      return k < 1;
    });
  }


  private hook(e: Extra) {
    const st = this.st, cast = st?.set.people;
    if (!st || !cast) return;
    cast.set(e.p.who.name, e.p);
    e.on = st;
  }
  private unhook(e: Extra) {
    const cast = e.on?.set.people;
    if (cast?.get(e.p.who.name) === e.p) cast.delete(e.p.who.name);
    e.on = null;
  }
  where(e: Extra): XZ { return e.out ? xz(e.out.ped) : e.p.at ?? e.home; }

  private spawn(c: Who, at: XZ, pose: Anim, face: XZ): Person {
    const who = storyCast(this.ctx.services.characters, c);
    if (this.st) return this.st.cast(who, at, pose, face);
    const p = new Person(this.lot.crowd, who, at, kit.yawTo(at, face), pose);
    p.face(face);
    return p;
  }

  private extraSpec(id: string, who: Who, at: XZ, pose: Anim, face: XZ, cast: boolean, walkIn = false): Keep<Extra> {
    const post = (e: Extra) => {
      e.wait = -1; e.gone = 0; e.home = [at[0], at[1]]; e.pose = pose; e.face = face;
      e.p.watch = true;
      e.move = (dt) => this.tend(e, dt);
      if (cast) this.hook(e); else this.unhook(e);
    };
    return this.spec<Extra>(id, {
      at: (e) => this.where(e), size: 1, after: 'leave',
      build: () => {
        const from = walkIn && this.ctx.scene && this.seen(at, 1) ? this.wings(at) : null;
        const p = this.spawn(who, from ?? at, pose, face);
        const e: Extra = { id, p, who, home: at, pose, face, on: this.st, wait: -1, gone: 0, out: null, n: serial++, used: true };
        post(e);
        if (from) p.walk(at, 5, () => p.stand(e.pose, e.face));
        return e;
      },
      alive: (e) => !!e.out || !e.p.retired,
      reuse: (e) => {
        if (!fitsLook(e.p.look, castLook(storyCast(this.ctx.services.characters, who).look, { name: who.name }, this.ctx.services.characters))) return false;
        if (e.out) {
          const a = e.out.release();
          e.out = null;
          if (!a) return false;
          const q = xz(a);
          a.remove();
          e.p = this.spawn(who, q, pose, face); e.on = this.st;
        }
        post(e);
        const now = this.where(e), d = dist(now, at);
        if (d < 1.5) e.p.stand?.(pose, face);
        else if (!this.seen(now, 1) && !this.seen(at, 1)) { e.p.place?.(at, kit.yawTo(at, face)); e.p.stand?.(pose, face); }
        else e.p.walk?.(at, d > 12 ? 4 : 2.2, () => e.p.stand(e.pose, e.face));
        return true;
      },
      drop: (e) => {
        this.unhook(e);
        if (e.out) return;
        if (e.p.remove) e.p.remove(); else this.st?.leave?.(e.p.who);
      },
    }, (e) => { this.unhook(e); if (e.wait < 0) e.wait = 3 + (e.n % 4) * 0.8; e.move = (dt) => this.tend(e, dt); });
  }

  private wings(at: XZ): XZ | null {
    const S = this.lot.sites, q = attempt(() => offstage(this.ctx, S, at, [11, 16, 24, 34, 46]));
    if (q && !this.seen(q, 1)) return q;
    for (const r of [16, 24, 34, 48]) for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, c: XZ = [at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r];
      if (!this.seen(c, 1) && !S.blocked(c, 0.5) && !S.onRoadway(c) && S.clearLine(at, c) && !S.fenced(at, c)) return c;
    }
    return null;
  }

  private tend(e: Extra, dt: number) {
    if (e.out || e.p.retired) return false;
    if (!e.on) e.p.update?.(dt, this.me());
    if (e.wait < 0) return;
    e.wait = Math.max(0, e.wait - dt);
    if (e.wait > 0) return;
    const first = e.gone === 0;
    e.gone += Math.max(dt, 1e-3);
    if (first) {
      const a = e.p.walker as unknown as Actor | null | undefined;
      const out = a ? attempt(() => adoptPerson(this.ctx, a)) : null;
      if (out) { e.out = out; return false; }
      e.p.watch = false;
    }
    if (e.gone > 25 && e.p.dismiss?.()) return false;
    if ((first || e.p.mode === 'stand') && this.ctx.services.player?.position) e.p.walk?.(awayFrom(this.ctx, this.lot.sites, this.where(e), e.n++), 1.6);
  }

  person(id: string, who: Who, at: XZ, pose: Anim, face: XZ, cast = true): Extra {
    const e = this.set.keep(id, this.extraSpec(id, who, at, pose, face, cast));
    if (cast) this.hook(e);
    return e;
  }
  personLater(id: string, who: Who, at: XZ, pose: Anim, face: XZ, cast: boolean, due?: () => boolean) { return this.later(id, at, 1, this.extraSpec(id, who, at, pose, face, cast, true), due); }
  enlist(e: Extra) { this.hook(e); }
  linger(e: Extra) { if (e.p.mode !== 'walk') e.p.stand?.('idle'); }
  disband() { for (const h of this.mine.values()) if ('p' in h) this.unhook(h as Extra); }
  sendOff(e: Extra, wait = 2) { this.unhook(e); e.wait = wait; this.free(e, 'leave'); }


  private lives(v: Vehicle) { const all = this.ctx.services.vehicles?.all; return (!all || all.includes(v)) && v.driver !== 'player'; }

  jam(name: string, kind: VehicleKind, at: XZ, yaw: number, o: SpawnOpts, due?: () => boolean): Later<Jam | null> {
    const S = this.ctx.services, slots: Record<string, number> = (this.set.data.slots ??= {});
    const away = (j: Jam) => j.off || dist(xz(j.v), at) > 1.5;
    let id = `${name}#${slots[name] ?? 0}`;
    const old = this.set.get<Jam>(id);
    if (old && away(old) && (this.seen(xz(old.v), 3) || this.seen(at, 3))) { slots[name] = (slots[name] ?? 0) + 1; id = `${name}#${slots[name]}`; }
    const park = (j: Jam) => { j.wait = -1; j.off = false; j.move = undefined; j.v.indicator = 'hazard'; };
    const k = this.spec<Jam>(id, {
      at: (j) => xz(j.v), size: 3, after: 'leave', blocks: true,
      build: () => {
        const opts: SpawnOpts = { owner: 'activities', kinematic: true, driver: 'ai', enterable: false, ...o };
        const v = attempt(() => (S.vehicles?.spawn ? S.vehicles.spawn(kind, at[0], at[1], yaw, opts) : this.st?.s.spawn(kind, at, yaw, opts))) ?? null;
        if (!v) return null as unknown as Jam;
        spare(v);
        if (opts.driver === 'ai') driverOf(S.characters, v, { seed: seedOf(`wake:${id}`), outfit: 'casual', backpack: false });
        const j: Jam = { id, v, home: [at[0], at[1]], yaw, y: v.position.y, wait: -1, off: false, taken: false, used: true };
        park(j);
        return j;
      },
      alive: (j) => !j.taken && this.lives(j.v),
      reuse: (j) => {
        if (away(j)) { S.traffic?.release?.(j.v); j.v.setKinematic?.(true); j.v.place?.(at[0], j.y, at[1], yaw, 0); }
        park(j);
        return true;
      },
      drop: (j) => { if (!j.taken && this.lives(j.v)) { S.traffic?.release?.(j.v); S.vehicles.remove(j.v); } },
    }, (j) => {
      j.wait = 1 + (serial++ % 3) * 0.8;
      j.move = (dt) => {
        if (j.off) { if (dist(xz(j.v), this.me()) > UNLOAD) { this.set.release(j.id, 'now'); return false; } return; }
        if ((j.wait -= dt) > 0) return;
        if (!this.lives(j.v)) return false;
        j.v.indicator = null;
        if (attempt(() => adoptCar(this.ctx, j.v))) { j.taken = true; return false; }
        j.off = !!attempt(() => S.traffic?.cruise?.(j.v, false));
        if (!j.off && S.traffic?.flee) j.off = !!attempt(() => { driveAway(S.traffic!, j.v, () => j.home, { speed: 10 }); return !!S.traffic!.driver?.(j.v); });
        if (!j.off) { j.v.indicator = 'hazard'; return false; }
      };
    });
    return this.later(id, at, 3, k as Keep<Jam | null>, due);
  }
}
