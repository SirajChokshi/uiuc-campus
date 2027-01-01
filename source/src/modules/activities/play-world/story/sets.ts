import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { driveAway } from '../../../traffic/peaceful-chase/block.ts';
import type { SpawnOpts, Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { attempt } from '../../packs/story/hooks.ts';
import type { Person } from '../../packs/story/person.ts';
import { makeProp, type PropKind } from '../../packs/story/props.ts';
import { enlistProp, rehome } from '../../play-real/story/index.ts';
import { middle } from '../area.ts';
import { adoptCar, type Adopted } from '../hooks.ts';
import type { After, QuestSet, QuestWorld } from '../index.ts';
import { Kerb } from './kerb.ts';
import { kept } from './lanes.ts';
import { driverOf, seedOf } from '../persona.ts';

const REACH = 70, RADIUS = 40;
const LAYOUT = 'story-1';

export const pos = (v: { position: { x: number; z: number } }): XZ => [v.position.x, v.position.z];

export interface Prop { o: THREE.Object3D; spin: boolean; t: number; from?: XZ; to?: XZ; grow?: number;   carried?: boolean; go?: { t: number; to?: () => XZ; x: number; y: number; z: number } }
export interface Kept { id: string; set: QuestSet; kind: PropKind; home: XZ; y: number; yaw: number; p: Prop; kids: number; pickup: boolean; used: boolean; freed?: boolean;   after?: After }
export interface Ride { id: string; set: QuestSet; v: Vehicle; tag: string; driven: boolean; used: boolean; off: boolean; t: number; after?: After; moved?: boolean;   waits?: boolean; kerb?: Kerb }
export interface Walker { id: string; set: QuestSet; p: Person; out: Adopted | null; wait: number; n: number; going: boolean; back: boolean }

interface Book { bits: string[]; props: Kept[]; cars: Ride[]; walkers: Walker[]; n: number; memo: Record<string, unknown>;   late?: XZ }
export const bookOf = (s: QuestSet): Book => (s.data.story ??= { bits: [], props: [], cars: [], walkers: [], n: 0, memo: {} });

const prefix = (chapter: string) => `story:${chapter}@`;
export const setsOf = (w: QuestWorld, chapter: string) => w.sets.filter((s) => s.key.startsWith(prefix(chapter)));
export const isStorySet = (s: QuestSet) => s.key.startsWith('story:');

function nearest(w: QuestWorld, chapter: string, at: XZ, late = false) {
  let best: QuestSet | undefined, low = REACH;
  for (const s of setsOf(w, chapter)) {
    const off = (s.data.story as Book | undefined)?.late;
    if (off && !late) continue;
    const d = dist(off ?? middle(s.area), at);
    if (d < low) { low = d; best = s; }
  }
  return best;
}

export function setAt(w: QuestWorld, chapter: string, at: XZ): QuestSet {
  const best = nearest(w, chapter, at);
  if (best) return retake(w, best);
  const c: XZ = [Math.round(at[0] / 10) * 10, Math.round(at[1] / 10) * 10];
  return w.take({ key: `${prefix(chapter)}${c[0]},${c[1]}`, area: { at: c, r: RADIUS }, layout: LAYOUT });
}
export const retake = (w: QuestWorld, s: QuestSet) => (s.held ? s : w.take({ key: s.key, area: s.area, layout: LAYOUT }));

let lates = 0;
export function lateAt(w: QuestWorld, chapter: string, at: XZ): QuestSet {
  const best = nearest(w, chapter, at, true);
  if (best) return best;
  const n = ++lates, s = w.take({ key: `${prefix(chapter)}late${n}`, area: { at: [-1e6 - (n % 1000) * 10, 1e6], r: 1 }, layout: LAYOUT, indoor: false });
  bookOf(s).late = [at[0], at[1]];
  s.done(false);
  return s;
}

const SIZE: Partial<Record<PropKind, number>> = { banner: 2.5, arch: 6, boxes: 1, muffins: 1 };
const forget = <T>(list: T[], x: T) => { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1); };

function reset(k: Kept, y: number) {
  const o = k.p.o;
  for (const c of o.children.slice(k.kids)) c.removeFromParent();
  o.position.set(k.home[0], y, k.home[1]); o.rotation.set(0, k.yaw, 0); o.scale.setScalar(1); o.visible = true;
  const b = o.children[0];
  b.position.set(0, 0, 0); b.rotation.set(0, 0, 0); b.scale.setScalar(1); b.visible = true;
  k.p.from = k.p.to = k.p.go = k.p.grow = undefined; k.p.carried = false;
  k.p.spin = k.pickup; k.p.t = k.home[0];
}

function keepProp(k: Kept, y: number) {
  const book = bookOf(k.set);
  return k.set.keep<Kept>(k.id, {
    build: () => k,
    at: (q) => pos(q.p.o), size: SIZE[k.kind] ?? 1,
    get after() { return k.after ?? (k.pickup ? 'leave' : 'stay'); },
    alive: (q) => !!q.p.o.parent,
    rest: (q) => {
      q.used = false;
      const o = q.p.o;
      if (q.p.go || !o.visible) { o.removeFromParent(); return; }
      if ((q.p.from && q.p.to) || q.p.carried) { const t = q.p.to ?? q.home; o.position.set(t[0], y, t[1]); q.p.from = q.p.to = undefined; q.p.carried = false; }
      o.scale.setScalar(1);
      q.p.spin = false;
      q.set.root.add(o);
    },
    drop: (q) => { if (!q.freed) q.p.o.removeFromParent(); forget(book.props, q); },
  });
}

export function leftAt(w: QuestWorld, chapter: string, kind: PropKind, at: XZ, pickup = false) {
  let old: Kept | undefined, low = 4;
  for (const s of setsOf(w, chapter)) for (const k of bookOf(s).props) {
    if (k.used || k.kind !== kind || k.pickup !== pickup || s.get(k.id) !== k) continue;
    const d = dist(k.home, at);
    if (d < low) { low = d; old = k; }
  }
  return old;
}

export function standProp(ctx: Ctx, w: QuestWorld, chapter: string, kind: PropKind, at: XZ, yaw: number, y: number, pickup = false, into?: THREE.Object3D): { k: Kept; again: boolean } {
  const old = leftAt(w, chapter, kind, at, pickup);
  if (old) {
    retake(w, old.set);
    old.home = [at[0], at[1]]; old.y = y; old.yaw = yaw;
    keepProp(old, y); reset(old, y);
    old.used = true; old.after = undefined;
    if (into) into.add(old.p.o);
    rehome(old.p.o);
    return { k: old, again: true };
  }
  const set = setAt(w, chapter, at), book = bookOf(set), o = makeProp(kind);
  o.position.set(at[0], y, at[1]); o.rotation.y = yaw;
  (into ?? set.root).add(o);
  const k: Kept = { id: `${kind}${++book.n}`, set, kind, home: [at[0], at[1]], y, yaw, p: { o, spin: pickup, t: at[0] }, kids: o.children.length, pickup, used: true };
  keepProp(k, y);
  book.props.push(k);
  enlistProp(ctx, k.p, kind);
  return { k, again: false };
}


export function restProp(k: Kept, after?: After) {
  if (!k.used) return;
  k.used = false; k.after = after;
  if (!k.set.held) { k.set.release(k.id, after); return; }
  const o = k.p.o;
  if (k.p.go || !o.visible) { dropProp(k); return; }
  if (k.p.to || k.p.carried) { const t = k.p.to ?? k.home; o.position.set(t[0], k.y, t[1]); }
  k.p.carried = false; k.p.from = k.p.to = undefined; k.p.spin = false;
  o.scale.setScalar(1);
  k.set.root.add(o);
}
export function dropProp(k: Kept) { k.used = false; if (k.set.get(k.id) === k) k.set.release(k.id, 'now'); k.p.o.removeFromParent(); }

export function freeProp(k: Kept) { k.freed = true; k.used = false; k.set.release(k.id, 'now'); }


const strip = (v: Vehicle) => { for (const o of [...(v.object?.children ?? [])]) if (o.name === 'story-load' || o.name === 'story-trim') o.removeFromParent(); };
const lives = (ctx: Ctx, v: Vehicle) => !!ctx.services.vehicles?.all.includes(v) && v.owner === 'activities';

function halt(ctx: Ctx, v: Vehicle) {
  attempt(() => ctx.services.traffic?.release(v));
  if (v.kinematic) v.place(v.position.x, v.position.y, v.position.z, v.yaw, 0); else v.control?.(0, 0, 1);
}

export function driveOff(ctx: Ctx, r: Ride) {
  const v = r.v, T = ctx.services.traffic;
  halt(ctx, v);
  v.indicator = null; v.unoccupied = false; v.driver = 'ai';
  driverOf(ctx.services.characters, v, { seed: seedOf(`story:${v.id}`), outfit: 'casual', backpack: false });
  r.t = 0;
  if (attempt(() => adoptCar(ctx, v))) { r.off = true; return true; }
  r.off = !!attempt(() => T?.cruise?.(v));
  if (!r.off && T?.flee) {
    const m = ctx.services.player.position, from: XZ = [m.x, m.z];
    r.off = !!attempt(() => { return driveAway(T, v, () => from, { speed: 13 }); });
  }
  if (!r.off) v.indicator = 'hazard';
  return r.off;
}

function keepCar(ctx: Ctx, r: Ride, build: () => Ride | null, reuse?: (r: Ride) => boolean) {
  const book = bookOf(r.set), S = ctx.services;
  return r.set.keep<Ride | null>(r.id, {
    build, size: 3, at: (q) => pos(q!.v),
    get after() { return r.after ?? (r.driven ? 'leave' : 'stay'); }, blocks: false,
    alive: (q) => { if (q && lives(ctx, q.v)) return true; q?.kerb?.lift(); return false; },
    reuse: (q) => { q?.kerb?.lift(); return reuse?.(q!) ?? false; },
    idle: r.driven ? undefined : (q, dt) => { const c = q!; if (!c.used && lives(ctx, c.v) && !(c.kerb ??= new Kerb(ctx)).tend(c.v, dt)) dropCar(c); },
    rest: (q) => {
      const c = q!, v = c.v;
      c.used = false; c.t = 0;
      if (v.driver === 'player') return;
      if (c.driven && !v.unoccupied && !c.waits) { if (!c.off) driveOff(ctx, c); return; }
      halt(ctx, v);
      v.indicator = null;
    },
    drop: (q) => {
      const c = q!;
      c.kerb?.lift();
      forget(book.cars, c);
      if (c.moved) return;
      if (!lives(ctx, c.v) || c.v.driver === 'player') return;
      attempt(() => S.traffic?.release(c.v));
      S.vehicles.remove(c.v);
    },
  });
}

export function takeCar(ctx: Ctx, w: QuestWorld, chapter: string, tag: string, kind: Vehicle['kind'], at: XZ, yaw: number, o: SpawnOpts, y: number, o2: { slack?: number; force?: boolean; spot?: (old?: Vehicle) => XZ } = {}): Ride | null {
  const S = ctx.services, driven = o.driver === 'ai';
  for (const s of setsOf(w, chapter)) for (const r of [...bookOf(s).cars]) {
    if (r.used || r.tag !== tag || r.driven !== driven || s.get(r.id) !== r) continue;
    const v = r.v, here = pos(v), d = dist(here, at);
    if (v.driver === 'player') continue;
    const stay = r.waits ? d < 3 : !driven && d < (o2.slack ?? 14);
    if (!stay && !o2.force && (w.seen(here, 3) || w.seen(at, 3))) {
      retake(w, s);
      continue;
    }
    retake(w, s);
    const again = (q: Ride) => {
      halt(ctx, v); strip(v);
      q.off = q.waits = false; q.t = 0;
      attempt(() => S.vehicles.repair?.(v));
      v.indicator = null; v.unoccupied = false;
      if (driven) { v.setKinematic(true); v.driver = 'ai'; }
      if (!stay || (!driven && d > 0.5 && (o2.force || !w.seen(here, 3)))) { const p = o2.spot?.(v) ?? at; v.place(p[0], y, p[1], yaw, 0); }
      return true;
    };
    const got = keepCar(ctx, r, () => null, () => true);
    if (got) again(got);
    if (got) { got.used = true; got.after = undefined; return got; }
  }
  const set = setAt(w, chapter, at), book = bookOf(set), p = o2.spot?.() ?? at;
  const r = { id: `car${++book.n}`, set, tag, driven, used: true, off: false, t: 0 } as Ride;
  const made = keepCar(ctx, r, () => {
    const v = attempt(() => S.vehicles?.spawn(kind, p[0], p[1], yaw, { owner: 'activities', ...o }));
    if (!v) return null;
    r.v = v;
    return r;
  });
  if (made) { book.cars.push(made); kept.add(made.v); }
  return made;
}

export function restCar(ctx: Ctx, r: Ride, after?: After) {
  if (!r.used) return;
  r.used = false; r.after = after; r.t = 0;
  const v = r.v;
  if (v.driver === 'player' || !lives(ctx, v)) return;
  if (r.driven && !v.unoccupied && !r.waits) { if (!r.off) driveOff(ctx, r); return; }
  halt(ctx, v);
  v.indicator = null;
}
export function rehomeCar(ctx: Ctx, w: QuestWorld, chapter: string, r: Ride) {
  const at = pos(r.v);
  if (dist(middle(r.set.area), at) < REACH) return r;
  const set = setAt(w, chapter, at), book = bookOf(set), moved: Ride = { ...r, id: `car${++book.n}`, set, kerb: undefined };
  forget(bookOf(r.set).cars, r);
  r.moved = true;
  r.set.release(r.id, 'now');
  keepCar(ctx, moved, () => moved);
  book.cars.push(moved);
  return moved;
}
export function dropCar(r: Ride) { r.used = false; r.set.release(r.id, 'now'); }
export function tendCars(w: QuestWorld, chapter: string, me: XZ) {
  for (const s of setsOf(w, chapter)) for (const r of [...bookOf(s).cars]) if (!r.used && r.driven && !r.waits && dist(pos(r.v), me) > 140 && !w.seen(pos(r.v), 3)) dropCar(r);
}
