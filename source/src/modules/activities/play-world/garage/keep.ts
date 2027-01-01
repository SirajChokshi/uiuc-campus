import { shield } from '../../peaceful-missions/jobs/people.ts';
import type { Person } from '../../play-real/api.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { driveAway } from '../../../traffic/peaceful-chase/block.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Actor, DismissOptions } from '../../../pedestrians/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { spare } from '../../nrace/spared.ts';
import { looseOf } from '../../play-real/traffic/loose.ts';
import { isCarRoad } from '../../sites.ts';
import { adoptCar, adoptPerson, type Adopted } from '../hooks.ts';
import { questWorld, type Keep, type QuestSet } from '../index.ts';
import { gap } from '../area.ts';
import { reachOf } from '../sight.ts';
import { driverOf, fitsRole, seedOf, suitsName } from '../persona.ts';
import type { Stamped } from '../../persona.ts';

export const xz = (o: { position: { x: number; z: number } }): XZ => [o.position.x, o.position.z];
export const spotKey = (p: XZ) => `${Math.round(p[0])},${Math.round(p[1])}`;
const me = (ctx: Ctx): XZ => { const p = ctx.services.player?.position; return p ? [p.x, p.z] : [0, 0]; };
const ground = (ctx: Ctx, p: XZ, near?: number) => ctx.services.world?.groundY?.(p[0], p[1], near) ?? ctx.geo?.height(p[0], p[1]) ?? 0;

export const AHEAD = 260;

export function due(ctx: Ctx, p: XZ, must = 90, r = 3) {
  const d = dist(me(ctx), p);
  return d < AHEAD && (d < must || !questWorld(ctx).seen(p, r));
}

const strayed = (ctx: Ctx, set: QuestSet, p: XZ) => gap(set.area, p) > 100 && dist(p, me(ctx)) < reachOf(ctx).far;
const cut = (ctx: Ctx, set: QuestSet, p: XZ, going: boolean) => strayed(ctx, set, p) && (!going || questWorld(ctx).seen(p, 3));


const resting = new WeakSet<Vehicle>();
export const isResting = (v: Vehicle) => resting.has(v);

export function inLane(ctx: Ctx, p: XZ, yaw: number) {
  const hits = ctx.geo?.roadsNear?.(p[0], p[1], 14, isCarRoad) ?? [];
  for (const h of hits) {
    const r = h.road, half = r.width / 2;
    if (h.dist > half + 0.5) continue;
    if (r.kind === 'service') continue;
    const along = Math.abs(-Math.sin(yaw) * h.dx - Math.cos(yaw) * h.dz);
    if (along < 0.85 || r.width < 8 || half - h.dist > 2.1) return true;
  }
  return false;
}

export function driveOff(ctx: Ctx, v: Vehicle) {
  const T = ctx.services.traffic;
  if (!T) return false;
  try {
    looseOf(v)?.settle();
    if (T.info?.(v) || T.driver?.(v)) return true;
    T.release(v);
    v.indicator = null; v.unoccupied = false; v.driver = 'ai';
    driverOf(ctx.services.characters, v, { seed: seedOf(`garage:${v.id}`), outfit: 'casual', backpack: false });
    if (adoptCar(ctx, v)) return true;
    if (T.cruise?.(v)) return true;
    if (T.flee) { driveAway(T, v, () => me(ctx), { speed: 12 }); return !T.driver || !!T.driver(v); }
  } catch (e) { console.warn('[garage] drive off', e); }
  return false;
}

export interface CarOpts {
  make?: () => Vehicle | null;
  fate?: 'stay' | 'go' | 'away' | 'park' | 'auto';
  lock?: string;
  slack?: number;
  grace?: number;
  rest?: (v: Vehicle, won: boolean) => void;
  ahead?: boolean;
  reuse?: (v: Vehicle) => void;
}

interface Kept { v: Vehicle; id: string; set: QuestSet; home: XZ; yaw: number; o: CarOpts; gone: boolean; going: boolean; t: number; open: boolean }
const cars = new WeakMap<Vehicle, Kept>();
let serial = 0;

const lives = (ctx: Ctx, k: Kept) => !k.gone && !!ctx.services.vehicles?.all.includes(k.v) && k.v.owner === 'activities';
const driven = (ctx: Ctx, v: Vehicle) => v.driver === 'player' || ctx.services.player?.vehicle === v;

function still(ctx: Ctx, v: Vehicle) {
  ctx.services.traffic?.release(v);
  looseOf(v)?.settle();
  if (v.kinematic) v.setKinematic(false);
  v.control(0, 0, 1);
  v.driver = 'none'; v.unoccupied = false; v.indicator = null;
}

function mend(ctx: Ctx, v: Vehicle) {
  const S = ctx.services.vehicles;
  if (v.health < 100) { if (S.repair) S.repair(v, 100); else v.health = 100; }
  const st = S.status?.(v);
  if (st?.flipped) v.recover?.();
}

export function settleCar(v: Vehicle) { const k = cars.get(v); if (k) { k.home = xz(v); k.yaw = v.yaw; } }

function fits(ctx: Ctx, k: Kept, at: XZ, o: CarOpts) {
  if (!lives(ctx, k) || driven(ctx, k.v)) return false;
  const p = xz(k.v), w = questWorld(ctx);
  if (dist(p, at) <= (o.slack ?? 3) || dist(p, k.home) <= (o.slack ?? 3)) return true;
  return !w.seen(p, 3) && !w.seen(at, 3);
}

export function parked(ctx: Ctx, set: QuestSet, id: string): Vehicle | null {
  const k = set.get<Kept>(id);
  return k && lives(ctx, k) && !driven(ctx, k.v) && dist(xz(k.v), k.home) < 1.5 ? k.v : null;
}
export function homeOf(set: QuestSet, id: string): { at: XZ; yaw: number } | null {
  const k = set.get<Kept>(id);
  return k ? { at: k.home, yaw: k.yaw } : null;
}

export function standing(ctx: Ctx, set: QuestSet, id: string, at?: XZ, o: CarOpts = {}): Vehicle | null {
  const k = set.get<Kept>(id);
  return k && ((k.open && k.o.ahead) || fits(ctx, k, at ?? k.home, o)) ? k.v : null;
}

function carKeep(ctx: Ctx, set: QuestSet, id: string, at: XZ, yaw: number, o: CarOpts, make: () => Vehicle | null): Keep<Kept | null> {
  let self: Kept | null = null;
  const S = ctx.services;
  return {
    size: 3,
    at: (k) => xz(k!.v),
    get blocks() { return !!self?.going && !self.o.grace; },
    build: () => {
      let v: Vehicle | null = null;
      try { v = make(); } catch (e) { console.warn('[garage] spawn', e); }
      if (!v) return null;
      spare(v);
      self = { v, id, set, home: xz(v), yaw: v.yaw, o, gone: false, going: false, t: 0, open: true };
      cars.set(v, self);
      return self;
    },
    alive: (k) => !!k && lives(ctx, k) && !(k.going && !k.open && driven(ctx, k.v)),
    reuse: (k) => {
      const v = k!.v;
      if (!fits(ctx, k!, at, o)) return false;
      self = k!;
      k!.o = o; k!.going = false; k!.open = true; k!.t = 0;
      resting.delete(v);
      still(ctx, v);
      v.control(0, 0, 0);
      S.vehicles.setLocked?.(v, false);
      mend(ctx, v);
      const off = dist(xz(v), at), hidden = !questWorld(ctx).seen(at, 3) && !questWorld(ctx).seen(xz(v), 3);
      if (off > (o.slack ?? 3) || (hidden && (off > 0.5 || Math.cos(v.yaw - yaw) < 0.95))) v.place(at[0], ground(ctx, at, v.position.y) + 0.05, at[1], yaw, 0);
      k!.home = xz(v); k!.yaw = v.yaw;
      o.reuse?.(v);
      return true;
    },
    rest: (k, won) => {
      self = k!;
      const v = k!.v, q = k!.o, fate = q.fate ?? 'auto';
      k!.open = false; k!.t = 0;
      resting.add(v);
      q.rest?.(v, won);
      if (driven(ctx, v)) { k!.going = false; return; }
      S.vehicles.setDamageRules?.(v, null);
      v.tune?.(null);
      if (q.lock !== undefined) S.vehicles.setLocked?.(v, true, q.lock ? { reason: q.lock } : { hidden: true });
      const p = xz(v), roving = v.driver === 'ai' && Math.abs(v.speed) > 1;
      k!.going = fate === 'go' || fate === 'away' || (fate === 'auto' && (roving || (dist(p, k!.home) > 4 && inLane(ctx, p, v.yaw)))) || (fate === 'park' && inLane(ctx, p, v.yaw));
      if (k!.going) {
        if (fate !== 'away' && (fate === 'go' || v.driver === 'ai') && driveOff(ctx, v)) return;
      }
      still(ctx, v);
    },
    idle: (k, dt) => {
      if (!k!.going) return;
      if (k!.o.grace && (k!.t += dt) < k!.o.grace) return;
      if (k!.o.grace) { if (!questWorld(ctx).seen(xz(k!.v), 3)) { k!.gone = true; remove(ctx, k!.v); k!.set.release(k!.id, 'now'); } return; }
      if ((k!.t += dt) < 1) return;
      k!.t = 0;
      const p = xz(k!.v);
      if (dist(p, me(ctx)) > reachOf(ctx).unload - 10 || (k!.set.held && !questWorld(ctx).seen(p, 3))) { k!.gone = true; remove(ctx, k!.v); k!.set.release(k!.id, 'now'); }
    },
    drop: (k) => {
      if (!k || k.gone) return;
      k.gone = true;
      resting.delete(k.v);
      if (driven(ctx, k.v)) return;
      if (cut(ctx, k.set, xz(k.v), k.going) && ctx.services.vehicles.all.includes(k.v)) questWorld(ctx).letGo(k.v);
      else remove(ctx, k.v);
    },
  };
}

function remove(ctx: Ctx, v: Vehicle) {
  const S = ctx.services;
  resting.delete(v);
  if (!S.vehicles.all.includes(v)) return;
  S.traffic?.release(v);
  S.vehicles.remove(v);
}

function shelve(ctx: Ctx, set: QuestSet, id: string, fate: CarOpts['fate'] = 'away') {
  const k = set.get<Kept>(id);
  if (!k) return;
  k.gone = true;
  set.release(id, 'now');
  const v = k.v;
  if (driven(ctx, v)) { resting.delete(v); return; }
  const nid = `${id}~${++serial}`;
  if (fate === 'away' && v.driver === 'ai' && Math.abs(v.speed) > 1) fate = 'go';
  set.keep(nid, carKeep(ctx, set, nid, xz(v), v.yaw, { ...k.o, fate, rest: undefined, reuse: undefined, grace: undefined }, () => v));
  set.release(nid);
}

export function keepCar(ctx: Ctx, set: QuestSet, id: string, kind: VehicleKind, at: XZ, yaw: number, spawn: SpawnOpts = {}, o: CarOpts = {}): Vehicle | null {
  const old = set.get<Kept>(id);
  if (old?.open && old.o.ahead && !o.ahead) { old.o = o; ctx.services.vehicles.setLocked?.(old.v, false); return old.v; }
  if (old && !old.open && !fits(ctx, old, at, o)) shelve(ctx, set, id);
  const make = () => (o.make ? o.make() : ctx.services.vehicles?.spawn(kind, at[0], at[1], yaw, { owner: 'activities', ...spawn }) ?? null);
  const k = set.keep(id, carKeep(ctx, set, id, at, yaw, o, make));
  if (k && spawn.driver === 'ai') k.v.driver = 'ai';
  return k?.v ?? null;
}

export function moveCar(ctx: Ctx, v: Vehicle, to: QuestSet, id: string, o: CarOpts) {
  const k = cars.get(v);
  if (k && !k.gone) { k.gone = true; k.set.release(k.id, 'now'); }
  const old = to.get<Kept>(id);
  if (old) shelve(ctx, to, id);
  return to.keep(id, carKeep(ctx, to, id, xz(v), v.yaw, o, () => v))?.v ?? null;
}

export function renameCar(ctx: Ctx, v: Vehicle, id: string) {
  const k = cars.get(v);
  if (k && !k.gone && k.id !== id) moveCar(ctx, v, k.set, id, k.o);
}

export function fateOf(v: Vehicle | null | undefined, fate: CarOpts['fate'], lock?: string) {
  const k = v && cars.get(v);
  if (!k) return;
  k.o = { ...k.o, fate, ...(lock !== undefined ? { lock } : {}) };
}

export function letCarGo(v: Vehicle | null | undefined, fate?: CarOpts['fate']) {
  const k = v && cars.get(v);
  if (!k || k.gone || !k.open) return;
  if (fate) fateOf(v, fate);
  k.set.release(k.id);
}

export function scrapCar(ctx: Ctx, v: Vehicle) {
  const k = cars.get(v);
  if (k) { k.gone = true; k.set.release(k.id, 'now'); }
  remove(ctx, v);
}

export function clearCar(ctx: Ctx, set: QuestSet, id: string, fate?: CarOpts['fate']) { shelve(ctx, set, id, fate); }


export interface Farewell extends DismissOptions {   linger?: number }

interface One {
  a: Actor | null; out: Adopted | null; id: string; set: QuestSet; home: XZ; yaw: number;
  wait: number; bye: Farewell; off: boolean; stay: boolean; open: boolean; rider?: Vehicle; ahead?: boolean; o: FolkKeep;
}
const folk = new WeakMap<Actor, One>();

const here = (q: One): XZ => (q.a ? xz(q.a) : q.out ? xz(q.out.ped) : q.home);
const present = (q: One) => (q.a ? q.a.state !== 'removed' : !!q.out);

function walkOff(ctx: Ctx, q: One) {
  const a = q.a;
  if (!a || q.off) return;
  q.off = true;
  const { run, speed, to } = q.bye;
  if (!a.vehicle && !run && !to) {
    let out: Adopted | null = null;
    try { out = adoptPerson(ctx, a); } catch { out = null; }
    if (out) { q.out = out; q.a = null; return; }
  }
  if (a.dismiss) { void Promise.resolve(a.dismiss({ run, speed, to })).catch(() => false); return; }
  const p = xz(a), m = me(ctx), d = dist(p, m) || 1;
  void Promise.resolve(a.walkTo([p[0] + ((p[0] - m[0]) / d) * 40, p[1] + ((p[1] - m[1]) / d) * 40], { run, speed })).catch(() => false);
}

export interface FolkKeep {
  stay?: boolean;
  bye?: Farewell;
  anim?: Anim;
  reach?: number;
  rest?: (a: Actor) => void;
  ahead?: boolean;
  name?: string;
  look?: Stamped;
}

export function keepFolk(ctx: Ctx, set: QuestSet, id: string, at: XZ, yaw: number, make: () => Actor | null, o: FolkKeep = {}): Actor | null {
  const old = set.get<One>(id);
  const fits = (a: Actor) => suitsName(a, o.name) && (!o.look || fitsRole(a, o.look));
  if (old?.open && old.ahead && !o.ahead && (!old.a || fits(old.a))) { old.ahead = false; old.o = o; return old.a; }
  if (old && old.a && !fits(old.a)) { old.open = false; old.off = true; }
  if (old && !old.open && old.a && (old.off || old.a.vehicle || dist(xz(old.a), at) > (o.reach ?? 40))) {
    const a = old.a;
    old.a = null;
    set.release(id, 'now');
    if (a.state !== 'removed') questWorld(ctx).letGo(a);
  }
  const q = set.keep<One | null>(id, {
    after: o.stay || o.bye?.linger ? 'stay' : 'leave', blocks: false, size: 1, at: (q) => here(q!),
    build: () => {
      let a: Actor | null = null;
      try { a = make(); } catch (e) { console.warn('[garage] person', e); }
      if (!a) return null;
      const n: One = { a, out: null, id, set, home: at, yaw, wait: 0, bye: {}, off: false, stay: !!o.stay, open: true, ahead: o.ahead, o };
      folk.set(a, n);
      shield(ctx.services.real?.find(a) as Person | null);
      return n;
    },
    alive: (q) => !!q && present(q),
    reuse: (q) => {
      if (q!.out) { q!.a = q!.out.release(); q!.out = null; if (q!.a) folk.set(q!.a, q!); }
      const a = q!.a;
      if (!a || a.state === 'removed') return false;
      shield(ctx.services.real?.find(a) as Person | null);
      q!.off = false; q!.open = true; q!.bye = {}; q!.home = at; q!.yaw = yaw; q!.stay = !!o.stay; q!.rider = undefined; q!.ahead = o.ahead; q!.o = o;
      a.stop();
      const pose = () => { if (q!.open && q!.a === a) { a.face([at[0] - Math.sin(yaw) * 5, at[1] - Math.cos(yaw) * 5]); a.play(o.anim ?? 'idle'); } };
      if (dist(xz(a), at) > 1.5) {
        if (a.teleport && !questWorld(ctx).seen(xz(a), 1) && !questWorld(ctx).seen(at, 1)) { a.teleport(at, yaw); pose(); }
        else void Promise.resolve(a.walkTo(at, { within: 0.8 })).then(pose, () => {});
      } else pose();
      return true;
    },
    rest: (q) => {
      const n = q!;
      n.open = false;
      if (!n.a) return;
      if (!Object.keys(n.bye).length) n.bye = n.o.bye ?? { delay: 2 };
      n.o.rest?.(n.a);
      if (n.stay) return;
      if (!n.rider && strayed(ctx, n.set, xz(n.a))) {
        const a = n.a, { delay, run, speed, to } = n.bye;
        n.a = null;
        if (a.dismiss) void Promise.resolve(a.dismiss({ delay, run, speed, to })).catch(() => false); else questWorld(ctx).letGo(a);
        return;
      }
      if (n.rider) return;
      n.wait = (n.bye.delay ?? 0) + (n.bye.linger ?? 0);
      if (n.a.vehicle) n.wait = 0;
      else if (n.a.state === 'follow' || n.a.state === 'walk') n.a.stop();
      if (n.wait <= 0) walkOff(ctx, n);
    },
    idle: (q, dt) => {
      const n = q!;
      if (n.stay) return;
      if (n.off) {
        if ((n.set.held || n.bye.linger) && (n.wait -= dt) <= 0) {
          n.wait = 1;
          if (!questWorld(ctx).seen(here(n), 1)) { n.a?.remove(); n.out = null; n.set.release(n.id, 'now'); }
        }
        return;
      }
      if (!n.a) return;
      if (n.rider) { if (!ctx.services.vehicles?.all.includes(n.rider)) n.a.remove(); return; }
      if ((n.wait -= dt) <= 0) walkOff(ctx, n);
    },
    drop: (q) => {
      const a = q?.a;
      if (!a || a.state === 'removed') return;
      if (!q!.stay && cut(ctx, q!.set, xz(a), true)) questWorld(ctx).letGo(a); else a.remove();
    },
  });
  return q?.a ?? null;
}

export function sendOff(a: Actor, bye: Farewell = {}) {
  const q = folk.get(a);
  if (!q || q.a !== a) return false;
  if (!q.open) return true;
  q.bye = { delay: 0, ...bye };
  q.set.release(q.id, bye.linger ? 'stay' : 'leave');
  return true;
}

export function rideOff(a: Actor, v: Vehicle) {
  const q = folk.get(a);
  if (!q || q.a !== a) return false;
  q.rider = v; q.bye = { delay: 0 };
  letCarGo(v, 'go');
  q.set.release(q.id, 'leave');
  return true;
}


export interface Prop { g: THREE.Group; thing: { remove(): void; down?: boolean } | null; at: XZ; yaw: number; y: number; what: string }

export function keepProp(ctx: Ctx, set: QuestSet, id: string, ids: readonly string[], at: XZ, yaw: number, o: { what?: string; name?: string; y?: number; after?: 'stay' | 'leave'; blocks?: boolean; restore?: number } = {}): THREE.Group | null {
  const A = ctx.assets, pick = ids.find((i) => A?.get?.(i));
  if (!pick) return null;
  const what = o.what ?? 'crate';
  const enrol = (p: Prop) => { p.thing = ctx.services.real?.thing(p.g, { kind: 'scenery', what, source: 'garage', ...(o.restore ? { restore: o.restore } : {}) }) ?? null; };
  const p = set.keep<Prop>(id, {
    at, size: 1.5, after: o.after, blocks: o.blocks,
    build: () => {
      const g = new THREE.Group(), y = o.y ?? ground(ctx, at);
      g.name = o.name ?? `garage-${what}`; g.position.set(at[0], y, at[1]); g.rotation.y = yaw;
      set.root.add(g);
      const n: Prop = { g, thing: null, at, yaw, y, what };
      void Promise.resolve(A.model(pick, ctx.config?.quality === 'low' ? 1 : 0)).then((m) => {
        if (!m || !g.parent) return;
        g.add(m);
        enrol(n);
      }, () => {});
      return n;
    },
    alive: (p) => !!p.g.parent,
    reuse: (p) => !p.thing?.down || questWorld(ctx).seen(p.at, 2),
    drop: (p) => { p.thing?.remove(); p.g.removeFromParent(); },
  });
  return p.g;
}
