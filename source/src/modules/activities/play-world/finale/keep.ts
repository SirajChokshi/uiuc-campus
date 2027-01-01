import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { dist, type Path } from '../../graph.ts';
import { who as cast, type Who } from '../../packs/story/cast.ts';
import { attempt, type Actor as Walker } from '../../packs/story/hooks.ts';
import type { Crowd, Person } from '../../packs/story/person.ts';
import { makeProp, type PropKind } from '../../packs/story/props.ts';
import { clamp } from '../../packs/story/rules.ts';
import { awayFrom } from '../../packs/story/sight.ts';
import type { Stage } from '../../packs/story/stage.ts';
import { offPavement, spare } from '../../play-fix/finale/parting.ts';
import { enlistProp, rehome } from '../../play-real/story/index.ts';
import { kit } from '../../plan.ts';
import { questWorld, type After, type Keep, type QuestSet, type QuestWorld } from '../index.ts';
import { castLook, fitsLook } from '../persona.ts';
import { storyCast } from '../story/persona.ts';

const xz = (o: THREE.Object3D): XZ => [o.position.x, o.position.z];
const me = (ctx: Ctx): XZ => { const p = ctx.services.player?.position; return p ? [p.x, p.z] : [0, 0]; };

export const noticed = (st: Stage, p: XZ, r = 2) => questWorld(st.ctx).seen(p, r) || st.sees(p);

interface Ending { fns: (() => void)[]; over: boolean }
const endings = new WeakMap<Stage, Ending>();

export function beforeEnd(st: Stage, fn: () => void) {
  let e = endings.get(st);
  if (!e) {
    const mine: Ending = (e = { fns: [], over: false });
    endings.set(st, mine);
    const run = () => {
      if (mine.over) return;
      mine.over = true;
      for (const f of mine.fns.splice(0).reverse()) attempt(f);
    };
    const sc = st.s.plan?.script;
    if (sc) { const end = sc.end; sc.end = (s, won) => { run(); end?.call(sc, s, won); }; }
    st.s.cleanup(run);
  }
  e.fns.push(fn);
}

interface Inner { actor: Walker | null; gone: boolean; order: number; w: Crowd }
interface Body { p: Person; st: Stage | null; home: XZ; pose: Anim; face?: XZ; watch: boolean; t: number; n: number }

function unhook(b: Body) {
  const set = b.st?.set;
  if (set) {
    if (set.people.get(b.p.who.name) === b.p) set.people.delete(b.p.who.name);
    set.leaving.delete(b.p);
  }
  b.st = null;
}

function wander(ctx: Ctx, b: Body) {
  const p = b.p, sites = (p as unknown as Inner).w.sites;
  p.watch = false;
  const n = p.who.pick + b.n++;
  spare(p);
  attempt(() => p.walk(offPavement(sites, p.at, me(ctx), n) ?? awayFrom(ctx, sites, p.at, n), 1.6));
}

function handOver(w: QuestWorld, b: Body) {
  const p = b.p, i = p as unknown as Inner, a = i.actor;
  if (!a || a.state === 'removed') return false;
  spare(p);
  p.stand('idle');
  i.actor = null; i.gone = true; i.order++;
  w.letGo(a as unknown as Actor);
  return true;
}

function settle(b: Body) { b.p.watch = b.watch; b.p.stand(b.pose, b.face); }

function recall(w: QuestWorld, b: Body, at: XZ, pose: Anim, face: XZ | undefined, watch: boolean) {
  const p = b.p;
  b.home = at; b.pose = pose; b.face = face; b.watch = watch;
  p.halt(false);
  if (dist(p.at, at) < 1.2) { settle(b); return true; }
  if (!w.seen(p.at, 1) && !w.seen(at, 1)) { p.place(at, kit.yawTo(at, face ?? at)); settle(b); return true; }
  p.watch = watch;
  p.walk(at, dist(p.at, at) > 12 ? 4 : 2, () => settle(b));
  return true;
}

export function person(set: QuestSet, st: Stage, id: string, c: Who, at: XZ, pose: Anim = 'idle', face?: XZ, after: After = 'leave'): Person {
  const ctx = st.ctx, w = questWorld(ctx), who = storyCast(ctx.services.characters, cast(c)), watch = pose !== 'sit_ground';
  const b = set.keep<Body>(`p:${id}`, {
    after, size: 1, at: (q) => q.p.at,
    build: () => {
      const p = st.s.elapsed > 1 && st.sees(at) ? st.enter(who, at, pose, face) : st.cast(who, at, pose, face);
      return { p, st, home: at, pose, face, watch, t: 0, n: 0 };
    },
    alive: (q) => !q.p.retired,
    reuse: (q) => fitsLook(q.p.look, castLook(who.look, { name: who.name }, ctx.services.characters)) && recall(w, q, at, pose, face, watch),
    rest: (q) => {
      unhook(q);
      if (after !== 'stay') { q.t = 0; wander(ctx, q); return; }
      if (q.p.mode !== 'stand' || dist(q.p.at, q.home) > 3) { q.p.walk(q.home, 1.8, () => settle(q)); return; }
      settle(q);
    },
    idle: (q, dt) => {
      const here = me(ctx);
      q.p.update(dt, here);
      if (after === 'stay' || (q.t += dt) < 2) return;
      q.t = 0;
      if (q.p.mode === 'stand') wander(ctx, q);
    },
    drop: (q) => { unhook(q); q.p.remove(); },
  });
  b.st = st;
  (b.p as unknown as Inner).w = st.set.crowd;
  st.set.people.set(who.name, b.p);
  return b.p;
}

export function repose(set: QuestSet, id: string, pose: Anim, face?: XZ) {
  const b = set.get<Body>(`p:${id}`);
  if (b) { b.pose = pose; b.face = face; }
}

export function holdPeople(set: QuestSet, st: Stage) {
  beforeEnd(st, () => {
    for (const id of (set.data.people as string[] | undefined) ?? []) { const b = set.get<Body>(`p:${id}`); if (b?.st === st) unhook(b); }
  });
}
export function guest(set: QuestSet, st: Stage, id: string, c: Who, at: XZ, pose: Anim, face?: XZ, after: After = 'stay') {
  const ids: string[] = (set.data.people ??= []);
  if (!ids.includes(id)) ids.push(id);
  return person(set, st, id, c, at, pose, face, after);
}

type Motion = (dt: number) => boolean;
interface Thing {
  id: string; kind: string; o: THREE.Object3D; home: XZ; yaw: number; size: number;
  pickup: boolean;
  taken: boolean;
  move: Motion | null;
  real: { o: THREE.Object3D; go?: unknown; from?: unknown };
  reset?: () => void;
  rest?: () => void;
}
interface Opts<T> { size?: number; pickup?: boolean; reset?: (o: T) => void; rest?: (o: T) => void; up?: number }

const FLAT: Partial<Record<string, { turn: number; drop: number; squash: number }>> = {
  flyer: { turn: 0.5, drop: 0.45, squash: 1 },
  cards: { turn: 0, drop: 0.3, squash: 0.08 },
};

function upright(t: Thing, y: number) {
  const o = t.o, m = o.children[0];
  o.position.set(t.home[0], y, t.home[1]); o.rotation.set(0, t.yaw, 0); o.scale.setScalar(t.size); o.visible = true;
  if (m && t.kind in SHAPED) { m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); }
  t.reset?.();
}
const SHAPED: Record<string, 1> = { flyer: 1, cards: 1, box: 1, bag: 1 };

const ease = (k: number) => 1 - (1 - k) ** 2;
function over(secs: number, f: (k: number) => void, then?: () => void): Motion {
  let t = 0;
  return (dt) => { const k = clamp((t += dt) / secs, 0, 1); f(k); if (k < 1) return true; then?.(); return false; };
}

const things = new WeakMap<object, { t: Thing; lot: Lot }>();

export interface Placed { o: THREE.Object3D; from(a: XZ): void; grow(): void; remove(to?: () => XZ): void }

interface Asked { from: XZ; d: number; yaw: number; at: XZ }

export class Lot {
  readonly set: QuestSet;
  readonly st: Stage;
  private w: QuestWorld;
  private all: Thing[] = [];
  private folk: string[] = [];
  private asked: Asked[];
  private n = 0;
  private open = true;
  private laying = true;
  private clock = 0;

  constructor(st: Stage, who: string, variant: string, spot: XZ) {
    this.st = st; this.w = questWorld(st.ctx);
    this.set = this.w.take({ key: `finale:${who}`, area: { at: spot, r: 30 }, layout: `${variant}@${Math.round(spot[0])},${Math.round(spot[1])}` });
    this.set.data.things ??= new Map<string, Thing>();
    this.asked = this.set.data.asked ??= [];
    st.set.movers.add((dt) => { if (!this.open) return false; this.tick(dt); });
    beforeEnd(st, () => this.close());
  }

  private get known() { return this.set.data.things as Map<string, Thing>; }
  private y(p: XZ) { return this.st.set.crowd.height(p); }

  ground(from: XZ, d: number, yaw: number, find: () => XZ): XZ {
    if (!this.laying) return find();
    const q = this.asked[this.n];
    if (q && dist(q.from, from) < 0.5 && Math.abs(q.d - d) < 0.01 && Math.abs(q.yaw - yaw) < 0.01) { this.n++; return q.at; }
    this.asked.length = this.n;
    const at = find();
    this.asked[this.n++] = { from: [from[0], from[1]], d, yaw, at };
    return at;
  }

  laid() {
    this.laying = false;
    for (const t of [...this.known.values()]) {
      if (this.all.includes(t)) continue;
      this.known.delete(t.id);
      if (this.set.get(t.id) !== t) continue;
      this.set.keep(t.id, { ...this.keep(() => t), after: 'leave' });
      this.set.release(t.id, 'leave');
    }
  }

  private keep(build: () => Thing): Keep<Thing> {
    return {
      at: (q) => xz(q.o), size: 1, after: 'stay', build,
      alive: (q) => !!q.o.parent,
      drop: (q) => { q.real.go = true; q.o.removeFromParent(); if (this.known.get(q.id) === q) this.known.delete(q.id); },
      idle: (q, dt) => { if (q.move && !q.move(dt)) q.move = null; },
    };
  }

  thing<T extends THREE.Object3D>(kind: string, at: XZ, yaw: number, make: () => T, o: Opts<T> = {}): T {
    let old: Thing | undefined;
    for (const q of this.known.values()) if (q.kind === kind && !q.taken && !this.all.includes(q) && dist(q.home, at) < (old ? dist(old.home, at) : 6) && this.set.get(q.id) === q) old = q;
    const id = old?.id ?? `${kind}${this.set.data.made = (this.set.data.made ?? 0) + 1}`;
    const y = this.y(at) + (o.up ?? 0);
    const fresh = (): Thing => {
      const obj = make();
      const t: Thing = { id, kind, o: obj, home: at, yaw, size: o.size ?? 1, pickup: !!o.pickup, taken: false, move: null, real: { o: obj } };
      obj.position.set(at[0], y, at[1]); obj.rotation.y = yaw; obj.scale.setScalar(t.size);
      this.set.root.add(obj);
      if (!o.pickup && !o.reset) enlistProp(this.st.ctx, t.real, kind);
      return t;
    };
    const t = this.set.keep<Thing>(id, {
      ...this.keep(fresh),
      reuse: (q) => {
        q.home = at; q.yaw = yaw; q.size = o.size ?? 1; q.move = null; q.pickup = !!o.pickup; q.real.from = undefined;
        const m = q.o.children[0];
        if (m && kind in SHAPED) m.scale.setScalar(1);
        upright(q, y);
        if (!q.pickup && !q.reset) rehome(q.o);
        return true;
      },
    });
    t.reset = o.reset && (() => o.reset!(t.o as T));
    t.rest = o.rest && (() => o.rest!(t.o as T));
    this.known.set(id, t);
    this.all.push(t);
    things.set(t.o, { t, lot: this });
    return t.o as T;
  }

  prop(kind: PropKind, at: XZ, yaw = 0, spin = false): Placed {
    const o = this.thing(kind, at, yaw, () => makeProp(kind), { pickup: spin });
    const t = things.get(o)!.t;
    const p: Placed = {
      o,
      from: (a) => {
        const to = t.home, y0 = this.y(a), y1 = this.y(to);
        t.real.from = a;
        o.position.set(a[0], y0, a[1]);
        t.move = over(2.2, (k) => {
          const e = ease(k);
          o.position.set(a[0] + (to[0] - a[0]) * e, y0 + (y1 - y0) * e + Math.sin(k * Math.PI) * 1.8, a[1] + (to[1] - a[1]) * e);
        }, () => { t.real.from = undefined; });
      },
      grow: () => {},
      remove: (to) => { if (to) this.take(t, to); else this.leave(t); },
    };
    things.set(p, { t, lot: this });
    return p;
  }

  extra(who: Who, at: XZ, pose: Anim = 'idle', face?: XZ): Person {
    this.folk.push(who.name);
    return person(this.set, this.st, who.name, who, at, pose, face);
  }

  private tick(dt: number) {
    this.clock += dt;
    for (const t of this.all) {
      if (t.move && !t.move(dt)) t.move = null;
      if (t.pickup && !t.taken && t.o.visible) {
        t.o.rotation.y += dt * 1.8;
        t.o.children[0].position.y = Math.sin(this.clock * 2.5 + t.home[0]) * 0.08;
      }
    }
  }

  take(t: Thing, to: () => XZ) {
    if (t.taken) return;
    t.taken = true; t.real.go = true; t.real.from = undefined;
    this.known.delete(t.id);
    const o = t.o, x = o.position.x, y = o.position.y, z = o.position.z, s = o.scale.x;
    const gone = () => { o.removeFromParent(); };
    if (!o.visible || !this.open) { gone(); return; }
    t.move = over(0.3, (k) => {
      const q = to(), e = k * k;
      o.position.set(x + (q[0] - x) * e, y + Math.sin(k * Math.PI) * 0.5 + k * 0.8, z + (q[1] - z) * e);
      o.scale.setScalar(Math.max(0.01, s * (1 - e)));
    }, gone);
  }

  leave(t: Thing) {
    if (t.taken || !t.pickup) return;
    t.pickup = false;
    const o = t.o, m = o.children[0];
    if (!o.visible) { t.taken = true; this.known.delete(t.id); o.removeFromParent(); return; }
    const to: XZ = t.real.from ? t.home : xz(o);
    t.real.from = undefined; t.home = to; t.yaw = o.rotation.y;
    const x = o.position.x, y = o.position.y, z = o.position.z, g = this.y(to), bob = m.position.y, k0 = m.scale.x, f = FLAT[t.kind];
    t.move = over(0.6, (k) => {
      const e = k * k;
      o.position.set(x + (to[0] - x) * e, y + (g - y) * e, z + (to[1] - z) * e);
      m.position.y = bob * (1 - e);
      if (!f) return;
      if (f.squash < 1) { m.scale.y = k0 * (1 + (f.squash - 1) * e); m.position.y = bob * (1 - e) + 0.01 * e; return; }
      const a = f.turn * e, h = f.drop * k0;
      m.rotation.x = a;
      m.position.set(0, bob * (1 - e) + h - h * Math.cos(a) - (h - 0.03) * e, -h * Math.sin(a));
    });
  }

  tip(t: Thing) {
    const m = t.o.children[0];
    if (!m) return;
    t.move = over(0.7, (k) => {
      const shake = k < 0.5 ? Math.sin(k * 50) * 0.18 * (1 - k * 2) : 0, f = clamp((k - 0.4) / 0.6, 0, 1), e = f * f;
      m.rotation.set(e * Math.PI / 2, shake, shake * 0.5);
      m.position.set(0, Math.sin(Math.min(1, k * 2) * Math.PI) * 0.12 + e * 0.225, -e * 0.2);
    });
  }

  shift(t: Thing, at: XZ, up = 0) { t.home = at; t.o.position.set(at[0], this.y(at) + up, at[1]); t.yaw = t.o.rotation.y; }

  close(final = false) {
    if (!this.open) return;
    this.open = false;
    for (const t of this.all) {
      if (t.taken) { t.move = null; t.o.removeFromParent(); continue; }
      t.rest?.(); t.rest = undefined;
      if (t.pickup) this.leave(t);
      if (!t.o.parent) { this.known.delete(t.id); continue; }
      if (t.o.parent !== this.set.root) { t.move = null; t.o.removeFromParent(); this.known.delete(t.id); }
    }
    for (const id of this.folk) {
      const b = this.set.get<Body>(`p:${id}`);
      if (b?.st !== this.st) continue;
      unhook(b);
      if (final) handOver(this.w, b);
    }
    this.set.done();
  }
}

export const lotOf = (c: { data: Record<string, any> }) => c.data.lot as Lot | undefined;

export function stand<T extends THREE.Object3D>(c: { data: Record<string, any> }, kind: string, at: XZ, yaw: number, make: () => T, o: Opts<T> = {}): T {
  const lot = lotOf(c);
  if (lot) return lot.thing(kind, at, yaw, make, { reset: () => {}, ...o });
  const m = make(); m.position.x = at[0]; m.position.z = at[1]; m.rotation.y = yaw; m.scale.setScalar(o.size ?? 1);
  return m;
}
export function shift(o: THREE.Object3D, at: XZ, y: number, up = 0) {
  const k = things.get(o);
  if (k) k.lot.shift(k.t, at, up); else o.position.set(at[0], y + up, at[1]);
}
export function takeAway(o: THREE.Object3D, to: () => XZ) { const k = things.get(o); if (k) k.lot.take(k.t, to); else o.removeFromParent(); }
export function putDown(o: THREE.Object3D, at: XZ, size = 1) {
  const k = things.get(o);
  if (!k) { o.removeFromParent(); return; }
  k.lot.set.root.add(o); o.rotation.set(0, k.t.yaw, 0); o.scale.setScalar(size); k.t.size = size;
  k.lot.shift(k.t, at);
}
export const claim = (o: THREE.Object3D) => { const k = things.get(o); if (k) { k.t.taken = true; k.t.move = null; } };
export function rummage(p: Placed) { const k = things.get(p); k?.lot.tip(k.t); }

export function clearCourse(st: Stage, route: Path): () => void {
  const path: XZ[] = [];
  for (let m = 0; m <= route.length; m += 30) path.push(route.sample(m).at);
  if (path.length < 2) return () => {};
  const set = questWorld(st.ctx).take({ key: 'finale:course', area: { path: [], r: 0 } });
  set.clear({ traffic: 0, stay: false }, { path, r: 28 });
  return () => set.done();
}
