import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { covered } from '../../../core/warmup.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../vehicles/api.ts';
import { admits, arriving, AT_ONCE, setReach } from '../free-roam/arrival.ts';
import { spare, unspare } from '../nrace/spared.ts';
import type { PackHost } from '../packs.ts';
import type { Activity, Plan } from '../plan.ts';
import type { ActivityInfo } from '../api.ts';
import type { PersonOpts } from '../play-real/api.ts';
import type { After, Area, Areas, Clearing, Fixture, Keep, QuestSet, QuestWorld, SetOpts, Soon, SoonOpts, WorldStats, Zoned } from './api.ts';
import type { Breakable } from '../../world/api.ts';
import { hideFurniture, keepDown } from './ground.ts';
import { figureKeep, Held, keepableFigure, type Drawn, type FigureOpts } from './figures.ts';
import { along, gap, inside, middle, overlap } from './area.ts';
import { adoptCar, adoptPerson, clearArea, offered, type Adopted, type Cleared } from './hooks.ts';
import { fitsAgain, keepable, offerLeftovers, renew, roomFor, type Placed } from './leftovers.ts';
import { Ties } from './real.ts';
import { byDistance, indoors, inLane, inView, reachOf, type Reach } from './sight.ts';
import { castLook, driverOf, fitsLook, seedOf, suitsName } from './persona.ts';

export const LOAD = 240, UNLOAD = 290, FAR = 210;
const MOST_CARS = 10, PATIENCE = 4, ROAM = 300;
const CROWD = 60, CROWD_WIDE = 15, TRIES = 20;
const LEFT = '~left';

const safely = <T>(what: string, fn: () => T, or?: T): T => { try { return fn(); } catch (e) { console.warn(`[world] ${what}`, e); return or as T; } };
const xz = (o: { position: { x: number; z: number } }): XZ => [o.position.x, o.position.z];

interface Item { id: string; k: Keep<any>; it: any; used: boolean; leaving: boolean;   freed?: boolean }
interface Zone { c: Cleared; stay: boolean; sig: string; used: boolean }
interface Wait { at: XZ; r: number; fn: () => void; due?: () => boolean; by?: number }
interface Calm { traffic: number; crowd: number; street: boolean; buses: boolean }
const isCar = (v: any): v is Vehicle => !!v && typeof v === 'object' && 'control' in v && 'driver' in v;

class Stage implements QuestSet {
  readonly key: string;
  area: Area;
  layout: string;
  reused = false;
  held = false;
  readonly root = new THREE.Group();
  readonly data: Record<string, any> = {};
  items = new Map<string, Item>();
  zones: Zone[] = [];
  waits = new Set<Wait>();
  owner = '';
  fixed = false;
  own = false;
  rested = 0;
  room: unknown = null;
  private down?: () => void;
  private lift() { this.down?.(); this.down = undefined; }
  private spots?: XZ[];
  private w: World;

  constructor(w: World, o: SetOpts) {
    this.w = w; this.key = o.key; this.area = o.area; this.layout = o.layout ?? '';
    this.root.name = `quest:${o.key}`;
    w.ctx.scene?.add(this.root);
    if (o.indoor ?? w.indoors()) this.room = w.room();
  }
  place(a: Area) { if (a !== this.area) { this.area = a; this.spots = undefined; } }
  get along() { return (this.spots ??= along(this.area, 60)); }
  private get source() { return this.key.split(':')[0]; }
  private get joiner() { return this.fixed && !this.held ? null : this.w.activity; }

  where(i: Item): XZ { const a = i.k.at; return typeof a === 'function' ? safely(i.id, () => a(i.it), middle(this.area)) : a ?? middle(this.area); }
  size(i: Item) { return i.k.size ?? (i.k.at ? 2 : Math.min(this.area.r, 30)); }
  private lives(i: Item) { return !i.k.alive || safely(i.id, () => i.k.alive!(i.it), false); }

  get<T>(id: string) { const i = this.items.get(id); return i && this.lives(i) ? (i.it as T) : undefined; }

  keep<T>(id: string, k: Keep<T>): T {
    const old = this.items.get(id);
    if (old) {
      if (old.used && this.lives(old)) return old.it;
      if (this.lives(old) && safely(id, () => this.w.ties.rejoin(old.it, this.joiner), true) && safely(id, () => k.reuse?.(old.it) !== false, false)) {
        old.k = k; old.used = true; old.leaving = false; old.freed = false;
        return old.it;
      }
      if (isCar(old.it) && this.lives(old) && this.w.seen(this.where(old), 3)) { this.items.delete(id); this.w.letGo(old.it); this.w.dismiss(old.it); }
      else this.drop(old);
    }
    const it = k.build();
    if (it !== null && it !== undefined) {
      const i: Item = { id, k, it, used: true, leaving: false };
      this.items.set(id, i);
      if (k.idle) this.w.idles = true;
      if (k.real !== false && !isCar(it)) safely(id, () => this.w.ties.enrol(it, { real: k.real, source: this.source, activity: this.joiner }));
      if (k.after !== 'now' && this.w.counting) this.w.count('builtInView', this.where(i), this.size(i));
    }
    return it;
  }

  soon<T>(id: string, k: Keep<T> & { at: XZ } & SoonOpts): Soon<T> {
    let it: T | undefined, made = false;
    const wait: Wait = { at: k.at, r: k.size ?? 2, due: k.due, by: k.within === undefined ? undefined : this.w.now + k.within, fn: () => { if (!made) { made = true; this.waits.delete(wait); it = this.keep(id, k); } } };
    if (this.get(id) !== undefined || !this.w.seen(k.at, wait.r) || k.due?.()) wait.fn(); else this.waits.add(wait);
    return { get it() { return it; }, now: () => { wait.fn(); return it as T; } };
  }

  prop<T extends THREE.Object3D>(id: string, at: XZ, make: () => T, o: Partial<Omit<Keep<T>, 'build' | 'at'>> = {}) {
    return this.keep<T>(id, { drop: (p) => p.removeFromParent(), ...o, at, build: () => { const p = make(); if (!p.parent) this.root.add(p); return p; } });
  }

  car(id: string, kind: VehicleKind, at: XZ, yaw: number, o: SpawnOpts & { after?: After; blocks?: boolean; anywhere?: boolean } = {}) {
    const { after, blocks, anywhere, ...opts } = o, S = this.w.ctx.services;
    return this.keep<Vehicle | null>(id, {
      size: 3, after, blocks, at: (v) => xz(v!),
      build: () => safely(id, () => {
        const v = S.vehicles?.spawn(kind, at[0], at[1], yaw, { owner: 'activities', ...opts }) ?? null;
        if (v && opts.driver === 'ai') driverOf(S.characters, v, { seed: seedOf(`${id}:${v.id}`), outfit: 'casual', backpack: false });
        return v;
      }, null),
      alive: (v) => !!v && S.vehicles.all.includes(v) && v.driver !== 'player' && v.owner === (opts.owner ?? 'activities'),
      reuse: (v) => {
        if (anywhere || Math.hypot(v!.position.x - at[0], v!.position.z - at[1]) < 1.5) { S.traffic?.release(v!); return true; }
        if (this.w.seen(xz(v!), 3) || this.w.seen(at, 3)) return false;
        S.traffic?.release(v!);
        v!.place(at[0], this.w.ground(at), at[1], yaw, 0);
        return true;
      },
      rest: (v) => this.w.park(v!),
      drop: (v) => { if (v && S.vehicles.all.includes(v) && v.driver !== 'player') { S.traffic?.release(v); S.vehicles.remove(v); } },
    });
  }

  person(id: string, make: () => Actor | null, o: { after?: After; real?: PersonOpts | false; wait?: number } = {}) {
    type One = { a: Actor | null; out: Adopted | null; tie?: PersonOpts; tries: number };
    const join = (q: One) => {
      const tie = this.w.ties.of(q.a!), out = safely(id, () => adoptPerson(this.w.ctx, q.a!), null);
      if (out) { q.out = out; q.a = null; q.tie = tie; }
      return !!out;
    };
    const one = this.keep<One | null>(id, {
      after: o.after ?? 'leave', real: o.real, size: 1, at: (q) => xz(q!.a ?? q!.out!.ped),
      build: () => { const a = make(); return a ? { a, out: null, tries: 0 } : null; },
      alive: (q) => !!q && (q.a ? q.a.state !== 'removed' : !!q.out && (q.out.ped as { alive?: boolean }).alive !== false),
      reuse: (q) => {
        if (q!.out) {
          q!.a = q!.out.release(); q!.out = null;
          if (q!.a && q!.tie) this.w.ties.retie(q!.a, q!.tie, this.joiner);
        }
        if (!q!.a || (o.real && (!suitsName(q!.a, o.real.name) || (o.real.look?.gender && !fitsLook(q!.a, castLook(o.real.look, { name: o.real.name }, this.w.ctx.services.characters)))))) return false;
        q!.tries++;
        q!.a.stop();
        return true;
      },
      rest: (q) => {
        if ((o.after ?? 'leave') === 'stay' || !q!.a) return;
        const turn = ++q!.tries, over = () => q!.tries !== turn || !q!.a || q!.a.state === 'removed';
        const bye = () => {
          if (over() || join(q!)) return;
          this.w.walkOff(q!.a!);
          this.w.retry(() => over() || join(q!));
        };
        if (o.wait && o.wait > 0) this.w.after(o.wait, bye); else bye();
      },
      drop: (q) => { if (q?.a && q.a.state !== 'removed') q.a.remove(); },
    });
    return one?.a ?? null;
  }

  figure<F extends Drawn>(id: string, make: () => F | null, o: FigureOpts<F> = {}): F | null {
    const h = this.keep(id, figureKeep(this.w.ctx, this.w.sites, make, o, (p, r) => this.w.seen(p, r)));
    if (h) this.w.idles = true;
    return (h?.f as F | undefined) ?? null;
  }

  clear(c: Clearing, area: Area = this.area) {
    const sig = JSON.stringify([c, area]);
    let z = this.zones.find((q) => q.sig === sig);
    if (z) z.used = true;
    else {
      const stay = c.stay ?? (!!c.parked && c.traffic === undefined && c.people === undefined && !c.watchers);
      this.zones.push((z = { c: safely(this.key, () => clearArea(this.w.ctx, area, c, (p, r) => this.w.seen(p, r)), { off() {} }), stay, sig, used: true }));
    }
    const mine = z;
    return () => { const i = this.zones.indexOf(mine); if (i < 0) return; this.zones.splice(i, 1); safely(this.key, mine.c.off); };
  }

  hide(area: Area = this.area, which?: (b: Breakable) => boolean) {
    const sig = `hide${JSON.stringify(area)}`, had = this.zones.find((z) => z.sig === sig);
    if (had) { had.used = true; return; }
    this.zones.push({ c: safely(this.key, () => hideFurniture(this.w.ctx, area, (p, r) => this.w.seen(p, r), which), { off() {} }), stay: true, sig, used: true });
  }

  release(id: string, after?: After) { const i = this.items.get(id); if (i) { this.settle(i, false, after); i.freed = true; } }

  private settle(i: Item, won: boolean, after = i.k.after ?? 'stay') {
    i.used = false;
    if (!this.lives(i)) { this.items.delete(i.id); return; }
    if (after === 'now') { this.drop(i); return; }
    safely(i.id, () => i.k.rest?.(i.it, won));
    if (i.k.idle) this.w.idles = true;
    if (i.k.real !== false && !isCar(i.it)) safely(i.id, () => this.w.ties.rest(i.it));
    const blocks = i.k.blocks ?? (!!i.k.at && !this.room && (isCar(i.it) ? this.w.obstructs(i.it) : this.w.roadway(this.where(i))));
    if (after === 'leave' || (blocks && !this.fixed)) {
      const v = i.it;
      if (isCar(v) && this.w.ctx.services.vehicles?.all.includes(v) && safely(i.id, () => adoptCar(this.w.ctx, v), false)) { this.items.delete(i.id); return; }
      i.leaving = true;
    }
  }

  drop(i: Item) {
    if (this.items.get(i.id) === i) this.items.delete(i.id);
    if (this.w.counting && i.k.after !== 'now') this.w.count('droppedInView', this.where(i), this.size(i));
    if (!isCar(i.it)) safely(i.id, () => this.w.ties.forget(i.it));
    safely(i.id, () => i.k.drop(i.it));
  }

  hold(owner: string) { this.held = true; this.owner = owner; if (!this.room && !this.down) this.down = safely(this.key, () => keepDown(this.w.ctx, this.area), undefined); for (const i of this.items.values()) { i.used = false; i.freed = false; } for (const z of this.zones) z.used = false; }

  done(won = false) {
    if (!this.held) return;
    this.held = false; this.waits.clear(); this.rested = this.w.now;
    for (const i of [...this.items.values()]) {
      if (i.used) this.settle(i, won);
      else if (!this.fixed && !i.freed) i.leaving = true;
    }
    this.zones = this.zones.filter((z) => { const keep = z.stay && (z.used || this.fixed); if (!keep) safely(this.key, z.c.off); return keep; });
  }

  retire() { this.lift(); this.fixed = false; this.waits.clear(); for (const i of this.items.values()) i.leaving = true; for (const z of this.zones.splice(0)) safely(this.key, z.c.off); }
  unload() { this.lift(); this.waits.clear(); for (const i of [...this.items.values()]) this.drop(i); for (const z of this.zones.splice(0)) safely(this.key, z.c.off); this.root.removeFromParent(); }
  get empty() { return !this.items.size && !this.zones.length; }
}

export class World implements QuestWorld {
  readonly ctx: Ctx;
  readonly ties: Ties;
  readonly reach: Reach;
  private host: PackHost | null;
  private all = new Map<string, Stage>();
  private gone: Stage[] = [];
  private waits = new Set<Wait>();
  private fixtures = new Map<Fixture, { s: Stage | null; since: number }>();
  private run: { a: Activity; plan: Plan } | null = null;
  private calmed: Cleared[] = [];
  private roam: { at: XZ; want: Calm } | null = null;
  private zoned: Plan | null = null;
  private crowds: Cleared[] = [];
  private stray: { spots: XZ[]; share: number; extra?: Cleared; at?: XZ } | null = null;
  private clock = 0;
  private curtain = 0;
  private last: XZ | null = null;
  private fresh = true;
  private held = false;
  private tally = { builtInView: 0, droppedInView: 0 };
  private left = new Set<Vehicle>();
  private n = 0;
  private later: (() => void)[] = [];
  idles = false;
  now = 0;
  areas: Areas;

  constructor(ctx: Ctx, host: PackHost | null = null) {
    this.ctx = ctx; this.host = host;
    this.reach = reachOf(ctx); this.ties = new Ties(ctx);
    this.areas = byDistance(this.reach, () => this.me());
    if (!host) return;
    offerLeftovers(ctx, { adopt: (v, o) => this.adopt(v, o), holds: (v) => this.holds(v), makeRoom: (p) => this.makeRoom([p[0], p[1]]), seen: (p, r) => this.seen(p, r), place: (k, p, yaw, o, exact) => this.placeAmong(k, [p[0], p[1]], yaw, o, exact) });
    ctx.events?.on?.('player:teleport', () => {
      this.jumped();
      if (covered() && (this.all.size || this.fixtures.size)) safely('teleport', () => this.tend());
    });
    ctx.events?.on?.('game:ready', () => { this.jumped(); });
  }

  get sets(): readonly QuestSet[] { return [...this.all.values()]; }
  get activity(): ActivityInfo | null { return (this.run?.a as ActivityInfo | undefined) ?? null; }
  get counting() { return !!this.host; }
  count(k: 'builtInView' | 'droppedInView', p: XZ, r: number) { if (this.seen(p, r)) this.tally[k]++; }
  find(key: string) { return this.all.get(key); }
  private me(): XZ { const p = this.ctx.services.player?.position; return p ? [p.x, p.z] : [0, 0]; }
  indoors() { return indoors(this.ctx); }
  room(): unknown { const S = this.ctx.services; return S.interiors?.inside?.building?.id ?? S.homes?.current ?? 'in'; }
  ground(p: XZ) { return this.host?.ground(p).y ?? this.ctx.geo?.height(p[0], p[1]) ?? 0; }
  get sites() { return this.host?.sites; }
  letFigureGo(f: Drawn, wait?: number) {
    if (!keepableFigure(f)) return false;
    const s = this.all.get(LEFT) ?? this.open({ key: LEFT, area: { at: xz(f.ch.object), r: 1 }, indoor: false });
    const k = figureKeep(this.ctx, this.sites, () => f, { wait }, (p, r) => this.seen(p, r)), it = k.build()!;
    const id = `fig${++this.n}`;
    s.items.set(id, { id, k, it, used: false, leaving: true });
    this.idles = true;
    safely(id, () => { k.rest!(it, false); this.ties.rest(it); });
    return true;
  }
  roadway(p: XZ) { return !!this.host?.sites?.onRoadway?.(p); }
  obstructs(v: Vehicle) {
    const p = xz(v), geo = this.ctx.geo;
    if (!this.roadway(p)) return false;
    return geo?.nearestRoad ? inLane(geo.nearestRoad(p[0], p[1], 30), v.yaw ?? 0) : true;
  }
  after(s: number, fn: () => void) { const at = this.now + s, go = () => { if (this.now >= at) fn(); else this.later.push(go); }; this.later.push(go); }
  dismiss(v: Vehicle) { const s = this.all.get(LEFT); if (s) for (const i of s.items.values()) if (i.it === v) i.leaving = true; }

  seen(p: XZ, r = 2) {
    if (!this.ctx.camera?.matrixWorldInverse || this.curtain > 0 || covered()) return false;
    return inView(this.ctx, p, r, this.reach.far, this.host?.sites);
  }
  private sees(s: Stage, p: XZ, r: number) {
    if (s.room ? s.room !== (this.indoors() ? this.room() : null) : this.indoors()) return false;
    return this.seen(p, r);
  }

  unseen(p: XZ, fn: () => void, r = 2) {
    if (!this.seen(p, r)) { fn(); return () => {}; }
    const w: Wait = { at: p, r, fn };
    this.waits.add(w);
    return () => { this.waits.delete(w); };
  }

  private open(o: SetOpts) {
    let s = this.all.get(o.key);
    if (s && s.layout !== (o.layout ?? '')) { this.shelve(s); s = undefined; }
    const reused = !!s && !s.empty;
    if (!s) { s = new Stage(this, o); this.all.set(o.key, s); }
    s.place(o.area); s.reused = reused;
    return s;
  }
  private shelve(s: Stage) { this.idles = true; this.all.delete(s.key); s.held = false; s.retire(); this.gone.push(s); }

  take(o: SetOpts) {
    const s = this.open(o);
    if (!s.held) {
      for (const q of [...this.all.values()]) {
        if (q === s || q.held || q.fixed || q.key === LEFT || (q.owner && q.owner === this.run?.a.id) || !overlap(q.area, o.area)) continue;
        if ('at' in q.area && 'at' in o.area) { this.shelve(q); continue; }
        for (const i of q.items.values()) if (i.k.at ? inside(o.area, q.where(i), Math.min(q.size(i), 4)) : 'at' in q.area && inside(o.area, q.area.at, Math.min(q.area.r, 10))) i.leaving = true;
      }
      const l = this.all.get(LEFT);
      if (l) for (const i of l.items.values()) if (inside(o.area, l.where(i), l.size(i))) i.leaving = true;
      s.hold(this.run?.a.id ?? '');
      s.own = !!o.own;
    }
    return s;
  }

  vacate(area: Area) {
    for (const s of this.all.values()) if (!s.held && !s.fixed) for (const i of s.items.values()) if (inside(area, s.where(i), s.size(i))) i.leaving = true;
  }

  walkOff(a: Actor) {
    const p = xz(a), m = this.me(), d = Math.hypot(p[0] - m[0], p[1] - m[1]) || 1;
    const to: XZ = [p[0] + ((p[0] - m[0]) / d) * 40, p[1] + ((p[1] - m[1]) / d) * 40];
    void Promise.resolve(a.walkTo(this.host?.sites?.open?.(to, 10, 0.5) ?? to)).catch(() => false);
  }

  park(v: Vehicle) {
    this.ctx.services.traffic?.release(v);
    if (v.kinematic) v.setKinematic?.(false);
    v.control?.(0, 0, 1);
  }

  letGo(who: Vehicle | Actor) {
    const S = this.ctx.services;
    if ('walkTo' in who) {
      const a = who as Actor;
      if (safely('adopt', () => adoptPerson(this.ctx, a), null)) return;
      if (this.hurt(a)) { this.retry(() => a.state === 'removed' || (!this.hurt(a) && (this.letGo(a), true)), () => this.seeOff(a)); return; }
      this.seeOff(a);
      return;
    }
    this.letCarGo(who as Vehicle);
  }
  private hurt(a: Actor) { const p = this.ctx.services.real?.find(a) as { hurt?: boolean; seized?: boolean } | null | undefined; return !!p && !!(p.hurt || p.seized); }
  retry(fn: () => boolean, fail?: () => void) {
    let n = TRIES;
    const go = () => { if (fn()) return; if (--n > 0) this.later.push(go); else fail?.(); };
    this.later.push(go);
  }
  private seeOff(a: Actor) {
    {
      if (a.state === 'removed') return;
      if (a.dismiss) { void a.dismiss(); return; }
      this.walkOff(a);
      const check = () => { if (a.state === 'removed') return; if (this.seen(xz(a), 1)) this.later.push(check); else a.remove(); };
      check();
    }
  }
  private letCarGo(v: Vehicle) {
    const S = this.ctx.services;
    if (!S.vehicles?.all.includes(v) || v.driver === 'player' || this.left.has(v)) return;
    spare(v);
    const road = this.obstructs(v);
    if (road && safely('adopt', () => adoptCar(this.ctx, v), false)) return;
    this.park(v);
    this.leave(v, road);
  }

  private leave(v: Vehicle, leaving: boolean) {
    const S = this.ctx.services;
    const s = this.all.get(LEFT) ?? this.open({ key: LEFT, area: { at: xz(v), r: 1 }, indoor: false });
    const id = `car${++this.n}`;
    this.left.add(v);
    s.items.set(id, { id, it: v, used: false, leaving, k: { at: (q: Vehicle) => xz(q), size: 3, alive: (q: Vehicle) => S.vehicles.all.includes(q) && q.driver !== 'player', build: () => v, drop: (q: Vehicle) => { this.left.delete(q); if (S.vehicles.all.includes(q) && q.driver !== 'player') S.vehicles.remove(q); } } });
    const cars = [...s.items.values()].filter((i) => isCar(i.it));
    for (let k = 0; k < cars.length - MOST_CARS; k++) cars[k].leaving = true;
  }

  private adopt(v: Vehicle, o: SpawnOpts & { away?: boolean } = {}) {
    if (this.left.has(v)) return true;
    if (!keepable(this.ctx, v, o) || this.indoors() || !this.seen(xz(v), 3)) return false;
    const road = this.obstructs(v);
    if (road && safely('adopt', () => adoptCar(this.ctx, v), false)) return true;
    this.park(v);
    v.siren = false;
    this.made.set(v, o);
    this.leave(v, road || !!o.away);
    return true;
  }
  holds(v: Vehicle) {
    if (this.left.has(v)) return true;
    for (const s of this.all.values()) for (const i of s.items.values()) if (i.it === v) return true;
    return false;
  }

  makeRoom(p: XZ, r = 6) {
    const s = this.all.get(LEFT);
    if (s) for (const i of [...s.items.values()]) { if (!isCar(i.it)) continue; const q = s.where(i); if (Math.hypot(q[0] - p[0], q[1] - p[1]) < r) s.drop(i); }
  }

  private placeAmong(kind: string, at: XZ, yaw: number, o: SpawnOpts, exact: boolean): Placed | null {
    const s = this.all.get(LEFT);
    if (!s) return null;
    const r = roomFor(kind), off = (v: Vehicle) => Math.hypot(v.position.x - at[0], v.position.z - at[1]);
    const here = [...s.items.values()].filter((i) => isCar(i.it) && off(i.it) < r && i.k.alive!(i.it)).sort((a, b) => off(a.it) - off(b.it));
    if (!here.length) return null;
    const V = this.ctx.services.vehicles, turn = (v: Vehicle) => Math.abs(Math.atan2(Math.sin(v.yaw - yaw), Math.cos(v.yaw - yaw)));
    const same = here.find((i) => fitsAgain(this.ctx, i.it, this.made.get(i.it) ?? {}, kind, o) && (!exact || (off(i.it) < 1.5 && turn(i.it) < 0.3) || !this.seen(xz(i.it), 3)));
    if (same) {
      const v = same.it as Vehicle;
      s.items.delete(same.id); this.left.delete(v); unspare(v);
      renew(this.ctx, v, o);
      if (!this.seen(xz(v), 3) || (off(v) < 0.5 && turn(v) < 0.1)) v.place(at[0], o.y ?? this.ground(at), at[1], yaw, 0);
      return { v };
    }
    if (here.every((i) => !this.seen(xz(i.it), 3))) { this.makeRoom(at, r); return null; }
    if (!exact) {
      const spot = V.findSpawnSpot?.(kind as VehicleKind, at[0], at[1], { yaw, radius: 25, where: this.roadway(at) ? 'curb' : 'any' });
      if (spot && !V.near(spot.x, spot.z, r * 0.8).length) return { at: [spot.x, spot.z], yaw: spot.yaw, y: spot.y };
      for (const k of [1.3, -1.3, 2.6, -2.6]) {
        const q: XZ = [at[0] - Math.sin(yaw) * r * k, at[1] - Math.cos(yaw) * r * k];
        if (!V.near(q[0], q[1], r * 0.8).length && !this.host?.sites?.blocked?.(q, 1)) return { at: q, yaw };
      }
    }
    this.makeRoom(at, r);
    return null;
  }
  private made = new WeakMap<Vehicle, SpawnOpts>();

  fixture(f: Fixture) {
    const slot = { s: null as Stage | null, since: -1 };
    this.fixtures.set(f, slot);
    this.clock = 0;
    return () => { const s = slot.s; this.fixtures.delete(f); if (s && this.all.get(s.key) === s) { s.fixed = false; if (!s.held) this.shelve(s); } };
  }

  private jumped() { this.fresh = true; this.clock = 0; }

  chosen(a: Activity, plan: Plan, ahead: boolean) {
    this.run = { a, plan };
    for (const s of this.all.values()) if (!s.held && !s.fixed && s.owner !== a.id) for (const i of s.items.values()) {
      const at: Area = { at: s.where(i), r: s.size(i) };
      if (plan.steps.slice(0, 12).some((st) => st.at && gap(at, st.at) < 6)) i.leaving = true;
    }
    const l = this.all.get(LEFT);
    if (l && !a.id.startsWith('encounters-')) {
      const spots = [plan.from, ...(plan.course || plan.script?.meet ? [a.at] : [])].filter((q): q is XZ => !!q), ride = plan.vehicle;
      for (const i of [...l.items.values()]) {
        const q = l.where(i), near = (p: XZ) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 12;
        if (ride && near(ride.at) && i.it.kind === ride.kind) continue;
        if (spots.some(near) || (ride && near(ride.at))) { if (ahead || this.seen(q, 3)) i.leaving = true; else l.drop(i); }
        else if (plan.course || plan.script?.meet) i.leaving = true;
      }
    }
    if (plan.vehicle || plan.script) {
      const sc = plan.script, street = sc?.traffic !== undefined ? sc.traffic === 0 : a.kind === 'street_race';
      safely('calm', () => this.zone(sc?.traffic ?? (street ? 0 : plan.vehicle ? 0.5 : 1), sc?.crowd ?? (plan.course ? 0.3 : 1), street));
    }
    if (plan.script?.stage) safely(a.id, () => plan.script!.stage!(this, this.host!, ahead, plan));
  }
  arrived() { this.curtain = this.run ? 30 : 0.5; this.fresh = true; this.clock = 0; this.flush(); this.tend(); }
  began(a: Activity, plan: Plan) { this.run = { a, plan }; this.curtain = Math.min(this.curtain, 0.5); }

  calm(traffic: number, crowd: number, street: boolean) {
    const z = this.zone(traffic, crowd, street);
    return z.traffic && z.crowd && (z.buses || !street);
  }

  zone(traffic: number, crowd: number, street: boolean): Zoned {
    const r = this.run, has = offered(this.ctx);
    const got: Zoned = { traffic: has.traffic, crowd: has.peds, buses: has.buses };
    if (!r) return { traffic: false, crowd: false, buses: false };
    if (this.zoned === r.plan) return got;
    this.unzone();
    this.zoned = r.plan;
    const course = r.plan.course, path = course?.points.map((q) => q.at);
    const want: Calm = { traffic: has.traffic ? traffic : 1, crowd: has.peds ? crowd : 1, street: street && has.traffic, buses: has.buses && (!!path || street) };
    if (want.traffic === 1 && want.crowd === 1 && !want.street && !want.buses) return got;
    if (path && path.length > 1) {
      const wide = course!.points.reduce((m, q) => Math.max(m, q.width || 0), 0);
      this.quiet({ path, r: Math.min(14, Math.max(8, wide / 2 + 3)) }, want, 25, Math.min(CROWD_WIDE, Math.max(8, wide / 2 + 5)));
      return got;
    }
    const at = r.plan.vehicle?.at ?? r.plan.steps[0]?.at ?? this.me();
    this.roam = { at, want: { ...want, traffic: want.street ? 0.2 : want.traffic, crowd: 1, street: false, buses: false } };
    this.quiet({ at, r: ROAM }, this.roam.want, ROAM);
    if (want.crowd !== 1) {
      const spots: XZ[] = [];
      for (const p of [at, ...r.plan.steps.map((s) => s.at)]) if (p && spots.length < 6 && spots.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > CROWD)) spots.push([p[0], p[1]]);
      this.crowds = spots.map((p) => clearArea(this.ctx, { at: p, r: CROWD }, { people: want.crowd }, (q, k) => this.seen(q, k)));
      this.stray = { spots, share: want.crowd };
    }
    return got;
  }
  private quiet(area: Area, c: Calm, wide: number, crowd = wide) {
    const see = (p: XZ, k?: number) => this.seen(p, k), broad: Area = { ...area, r: wide };
    if (c.street) this.calmed.push(clearArea(this.ctx, area, { traffic: 'closed', buses: c.buses }, see));
    else {
      if (c.traffic !== 1) this.calmed.push(clearArea(this.ctx, broad, { traffic: c.traffic }, see));
      if (c.buses) this.calmed.push(clearArea(this.ctx, area, { buses: true }, see));
    }
    if (c.crowd !== 1) this.calmed.push(clearArea(this.ctx, { ...area, r: crowd }, { people: c.crowd }, see));
  }
  private unzone() { for (const c of [...this.calmed.splice(0), ...this.crowds.splice(0)]) safely('calm', c.off); this.roam = null; this.stray = null; this.zoned = null; }
  private follow(me: XZ) {
    const q = this.roam, k = this.stray;
    if (k && !this.indoors()) {
      const far = (p: XZ) => Math.hypot(p[0] - me[0], p[1] - me[1]) > CROWD * 1.5;
      if (k.spots.every(far) && (!k.at || far(k.at))) {
        const old = k.extra;
        k.at = me; k.extra = safely('calm', () => clearArea(this.ctx, { at: me, r: CROWD * 1.5 }, { people: k.share }, (p, r) => this.seen(p, r)));
        if (old) { old.off(); this.crowds.splice(this.crowds.indexOf(old), 1); }
        if (k.extra) this.crowds.push(k.extra);
      }
    }
    if (!q || this.indoors() || Math.hypot(q.at[0] - me[0], q.at[1] - me[1]) < ROAM * 0.5) return;
    const old = this.calmed.splice(0);
    q.at = me;
    safely('calm', () => this.quiet({ at: me, r: ROAM }, q.want, ROAM));
    for (const c of old) safely('calm', c.off);
  }

  ended(won: boolean) {
    this.curtain = Math.min(this.curtain, 0.5);
    for (const s of this.all.values()) if (s.held && !s.own) s.done(won);
    this.unzone();
    this.run = null;
  }

  private flush() {
    const go = (set: Set<Wait>) => { for (const w of [...set]) if ((w.by !== undefined && this.now >= w.by) || w.due?.() || !this.seen(w.at, w.r)) { set.delete(w); safely('wait', w.fn); } };
    if (this.waits.size) go(this.waits);
    for (const s of this.all.values()) if (s.waits.size) go(s.waits);
  }

  update(dt: number) {
    this.now += dt;
    if (this.curtain > 0) this.curtain -= dt;
    if (!this.all.size && !this.gone.length && !this.waits.size && !this.fixtures.size && !this.later.length && !this.roam) { if (this.now > 2) this.fresh = false; return; }
    if (this.idles) {
      let any = false;
      const tick = (s: Stage) => { for (const i of s.items.values()) if (i.k.idle && (!i.used || i.it instanceof Held)) { any = true; try { i.k.idle(i.it, dt); } catch (e) { console.warn(`[world] ${i.id}`, e); } } };
      for (const s of this.all.values()) tick(s);
      for (const s of this.gone) tick(s);
      this.idles = any;
    }
    if ((this.clock -= dt) > 0) return;
    this.clock = 0.5;
    this.tend();
  }

  private stage(me: XZ, now: boolean) {
    if (!this.host) return;
    let built = 0;
    const paced = !this.run && arriving(this.ctx);
    if (paced) this.held = true;
    for (const [f, slot] of this.fixtures) {
      const live = slot.s && this.all.get(slot.s.key) === slot.s ? slot.s : null;
      if (!live && this.all.get(f.key)?.held) continue;
      if (!live && gap(f.area, me) >= (this.run ? this.reach.load : setReach(this.ctx, this.reach.load, (w) => gap(f.area, w)))) { slot.since = -1; continue; }
      const want = safely(f.key, () => f.open?.(this.host!) ?? true, false);
      if (live) { if (!want && !live.held) { this.shelve(live); slot.s = null; } continue; }
      if (!want) { slot.since = -1; continue; }
      if (paced) {
        const d = gap(f.area, me), w = this.ctx.state?.waypoint;
        if (!admits(this.ctx, 'set', f.key, d, w && gap(f.area, w) < 10 ? w : middle(f.area))) continue;
        if (built && d > AT_ONCE) continue;
      } else if (!now && !this.held) {
        if (built) continue;
        if (slot.since < 0) slot.since = this.now;
        if (!this.all.has(f.key) && this.now - slot.since < (f.patience ?? PATIENCE) && this.seen(middle(f.area), Math.min(f.area.r, 30))) continue;
      }
      const q = this.open(f);
      q.fixed = true; q.hold(f.activity ?? '');
      safely(f.key, () => f.stage(q, this.host!));
      for (const z of q.zones) z.stay = true;
      q.done(false);
      slot.s = q; slot.since = -1; built++;
    }
    if (!paced && !built) this.held = false;
  }

  private tend() {
    const me = this.me(), inside = this.indoors();
    if (this.last && !inside && Math.hypot(me[0] - this.last[0], me[1] - this.last[1]) > 80) this.fresh = true;
    this.last = inside ? null : me;
    this.flush();
    for (const f of this.later.splice(0)) safely('leave', f);
    this.follow(me);
    if (this.fixtures.size && !inside) this.stage(me, this.fresh || this.curtain > 0 || covered());
    this.fresh = false;
    const room = inside ? this.room() : null;
    const resting: Stage[] = [];
    let things = 0;
    for (const s of [...this.all.values(), ...this.gone]) {
      for (const z of s.zones) if (z.c.tend) safely(s.key, z.c.tend);
      if (s.held) {
        for (const i of s.items.values()) if (i.freed && i.leaving && !this.sees(s, s.where(i), s.size(i))) s.drop(i);
        continue;
      }
      if (s.room ? s.room !== room : s.key !== LEFT && !this.near(s, me)) s.unload();
      else for (const i of [...s.items.values()]) {
        if (i.k.alive && !safely(i.id, () => i.k.alive!(i.it), false)) { s.items.delete(i.id); this.left.delete(i.it); continue; }
        if (s.key === LEFT || (typeof i.k.at === 'function' && !s.fixed)) { if (!this.areas.loaded(s.where(i), true)) { s.drop(i); continue; } }
        if (i.leaving && !this.sees(s, s.where(i), s.size(i))) s.drop(i);
      }
      if (!s.empty) { if (!s.fixed && s.key !== LEFT && this.all.get(s.key) === s) { resting.push(s); things += s.items.size; } continue; }
      s.unload();
      if (this.all.get(s.key) === s) this.all.delete(s.key);
    }
    if (this.gone.length) this.gone = this.gone.filter((s) => s.root.parent || (!this.ctx.scene && !s.empty));
    if (resting.length > this.reach.sets || things > this.reach.things) {
      resting.sort((a, b) => a.rested - b.rested);
      for (let k = 0; k < resting.length - 1 && (resting.length - k > this.reach.sets || things > this.reach.things); k++) { things -= resting[k].items.size; this.shelve(resting[k]); }
    }
  }
  private near(s: Stage, me: XZ) {
    if (this.stands(s, me)) return true;
    for (const i of s.items.values()) if (i.k.at && this.areas.loaded(s.where(i), true)) return true;
    return false;
  }
  private stands(s: Stage, me: XZ) {
    const d = gap(s.area, me);
    if (d >= this.reach.unload) return false;
    if (d === 0) return true;
    let best = s.along[0] ?? me, low = Infinity;
    for (const p of s.along) { const e = (p[0] - me[0]) ** 2 + (p[1] - me[1]) ** 2; if (e < low) { low = e; best = p; } }
    return this.areas.loaded(best, true);
  }

  stats(): WorldStats {
    let resting = 0, things = 0, cars = 0, waiting = this.waits.size + this.later.length;
    for (const s of [...this.all.values(), ...this.gone]) {
      if (!s.held) resting++;
      things += s.items.size; waiting += s.waits.size;
      for (const i of s.items.values()) if (isCar(i.it)) cars++;
    }
    return { sets: this.all.size, resting, things, cars, waiting, ...this.tally };
  }
}
