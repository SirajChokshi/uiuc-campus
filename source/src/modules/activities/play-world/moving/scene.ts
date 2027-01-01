import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { covered } from '../../../../core/warmup.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import { wanderOff } from '../../../pedestrians/people-pop/onward.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { clamp } from '../../packs/jobs/rules.ts';
import { Figure, type Shift } from '../../packs/jobs/shift.ts';
import { enrolled, forget, held, roster, safe } from '../../play-real/jobs/enrol.ts';
import type { Casting } from '../../play-real/jobs/patrol.ts';
import { leftProp, shiftPerson } from '../../play-real/jobs/shift.ts';
import type { Sites } from '../../sites.ts';
import { questWorld, type After, type Keep, type QuestSet, type QuestWorld } from '../index.ts';
import { Sight } from './sight.ts';
import { fitsLook, stampLook } from '../persona.ts';

const SPAN = 130;
const NEAR = 340;
export const DUE = 140, OPENING = 200;
const PREFIX = 'moving@';

export const spotKey = (p: XZ) => `${Math.round(p[0])},${Math.round(p[1])}`;
const xz = (o: THREE.Object3D): XZ => [o.position.x, o.position.z];
let serial = 0;

interface Motion { t: number; len: number; step: (k: number) => void; done?: () => void }
type Pose = { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 };

export interface Thing {
  id: string; set: QuestSet; o: THREE.Object3D;
    at: XZ;
  r: number; tall: number;
    what: string;
  shown: boolean; gone: boolean;
    leaves: boolean;
    left: boolean;
    due: number;
  round: number; claimed: boolean;
  pose: Pose[];
  move?: Motion;
}

export interface Hand {
  id: string; set: QuestSet; f: Figure | null;
  at: XZ; yaw: number; look: Appearance; anim: Anim; or?: Anim; cast?: Casting;
  shown: boolean; gone: boolean; off: boolean; away: number;
  due: number; round: number; claimed: boolean; tried?: boolean;
    came?: (f: Figure) => void;
}

export interface ThingOpts { what: string; id?: string; r?: number; tall?: number; due?: number; round?: number; leaves?: boolean }
export interface HandOpts { id?: string; anim?: Anim; or?: Anim; cast?: Casting; due?: number; round?: number }

interface Stock { at: XZ; layout: string; things: Map<string, Thing>; hands: Map<string, Hand> }
interface Place extends Stock { set: QuestSet }

export interface Owner { make(p: XZ, yaw: number, look: Appearance, anim: Anim, or?: Anim): Figure | null; cast(look: Appearance, c: Casting): void }

const poses = (o: THREE.Object3D): Pose[] => o.children.map((c) => ({ p: c.position.clone(), q: c.quaternion.clone(), s: c.scale.clone() }));
const stockOf = (s: QuestSet) => (s.key.startsWith(PREFIX) ? (s.data.stock as Stock | undefined) : undefined);

function advance(t: Thing, dt: number) {
  const m = t.move;
  if (!m) return;
  if ((m.t += dt) >= 0) m.step(clamp(m.t / m.len));
  if (m.t >= m.len) { t.move = undefined; m.done?.(); }
}
function vanish(h: Hand) {
  h.gone = true; h.came = undefined;
  const f = h.f; h.f = null;
  if (f) { forget(f.ch); f.ch.object.removeFromParent(); f.ch.dispose(); }
}

function keepThing(stock: Stock, t: Thing): Keep<Thing> {
  return {
    build: () => t, at: (q) => q.at, size: t.r,
    get after(): After { return t.leaves ? 'leave' : 'stay'; },
    get blocks() { return t.leaves; },
    alive: (q) => !q.gone,
    idle: (q, dt) => { if (q.move) advance(q, dt); },
    drop: (q) => { q.gone = true; q.move = undefined; q.o.removeFromParent(); if (stock.things.get(q.id) === q) stock.things.delete(q.id); },
  };
}
function keepHand(stock: Stock, h: Hand, ctx: Ctx, again = false): Keep<Hand> {
  return {
    build: () => h, at: (q) => q.f?.p ?? q.at, size: 1, after: 'leave',
    alive: (q) => !q.gone,
    reuse: () => again,
    idle: (q, dt) => {
      const f = q.f;
      if (!f) return;
      if (!f.carried && f.ch.object.parent !== q.set.root) q.set.root.add(f.ch.object);
      const p = ctx.services.player.position;
      if (f.moving || Math.hypot(f.p[0] - p.x, f.p[1] - p.z) < 120) f.tick(dt);
      else if ((q.away += dt) > 0.5) { f.tick(q.away); q.away = 0; }
    },
    drop: (q) => { vanish(q); if (stock.hands.get(q.id) === q) stock.hands.delete(q.id); },
  };
}

export class Scenery {
  readonly w: QuestWorld; readonly sight: Sight;
  private sh: Shift<unknown>; private own: Owner; private ctx: Ctx; private sites: Sites;
  private centres: { key: string; at: XZ; ids: string[] }[] = [];
  private places = new Map<string, Place>();
  things: Thing[] = []; hands: Hand[] = [];
  private byObj = new Map<THREE.Object3D, Thing>(); private byFig = new Map<Figure, Hand>();
  private looks = 0; private clock = 0; private age = 0; private n = 0; private over = false;
  reused = 0;
  round = 0;

  constructor(sh: Shift<unknown>, own: Owner) {
    this.sh = sh; this.own = own; this.ctx = sh.s.ctx; this.sites = sh.s.sites;
    this.w = questWorld(this.ctx); this.sight = new Sight(this.ctx, this.w, this.sites);
    if (!covered()) this.sight.soon = { at: sh.here, yaw: sh.ride.yaw };
  }


  private centre(p: XZ) {
    let c = this.centres.find((q) => dist(q.at, p) < SPAN);
    if (c) return c;
    for (const s of this.w.sets) { const k = stockOf(s); if (k && dist(k.at, p) < SPAN) { c = { key: s.key, at: k.at, ids: [] }; break; } }
    c ??= { key: `${PREFIX}${spotKey(p)}`, at: [p[0], p[1]], ids: [] };
    this.centres.push(c);
    return c;
  }
  expect(p: XZ, id: string) { this.centre(p).ids.push(id); }

  private place(p: XZ): Place {
    const c = this.centre(p), had = this.places.get(c.key);
    if (had) return had;
    const old = this.w.find(c.key), was = old && stockOf(old);
    const layout = c.ids.length ? [...c.ids].sort().join('|') : was?.layout ?? 'loose';
    const carried: Thing[] = [];
    if (old && was && was.layout !== layout) for (const t of [...was.things.values()]) if (t.left && !t.leaves && !t.gone && !t.move) {
      carried.push({ ...t, id: `left${++serial}` });
      t.o = new THREE.Object3D(); t.gone = true; was.things.delete(t.id);
    }
    const set = this.w.take({ key: c.key, area: { at: c.at, r: 30 }, layout });
    const stock: Stock = (set.data.stock ??= { at: c.at, layout, things: new Map(), hands: new Map() });
    const pl: Place = { ...stock, set };
    this.places.set(c.key, pl);
    for (const t of carried) { t.set = set; t.round = -1; t.claimed = true; set.root.add(t.o); this.hold(pl, t); }
    for (const t of [...stock.things.values()]) if (!this.byObj.has(t.o) && t.left && !t.leaves && set.get(t.id) === t) {
      t.claimed = false; t.round = -1; this.hold(pl, t);
    }
    return pl;
  }


  private hold(pl: Place, t: Thing) {
    pl.set.keep(t.id, keepThing(pl, t));
    pl.things.set(t.id, t);
    this.things.push(t); this.byObj.set(t.o, t);
    return t;
  }
  private free(pl: Place, id: string) { return pl.set.get(id) ? `${id}#${++serial}` : id; }

  thing(make: () => THREE.Object3D, at: XZ, yaw: number, k: number, o: ThingOpts): Thing {
    const pl = this.place(at), id = o.id ?? `${o.what}@${spotKey(at)}`;
    const fresh = { at: [at[0], at[1]] as XZ, r: o.r ?? 1.5, tall: o.tall ?? 2, leaves: !!o.leaves, left: false, due: o.due ?? DUE, round: o.round ?? 0, claimed: false };
    const old = pl.set.get<Thing>(id);
    if (old && old.what === o.what && !old.move && !(this.byObj.has(old.o) && old.claimed)) {
      const here = xz(old.o), hit = this.ctx.services.real?.find(old.o);
      const moved = dist(here, at) > 0.5 || (!!hit && 'down' in hit && hit.down);
      if (!moved || (!this.sight.seen(here, old.r, old.tall) && !this.sight.seen(at, old.r, old.tall))) {
        Object.assign(old, fresh);
        if (!this.byObj.has(old.o)) this.hold(pl, old);
        if (hit) safe(() => hit.remove());
        this.stand(old.o, at, yaw, k);
        old.o.children.forEach((c, i) => { const q = old.pose[i]; if (q) { c.position.copy(q.p); c.quaternion.copy(q.q); c.scale.copy(q.s); } });
        this.reused++;
        return old;
      }
    }
    const obj = make();
    this.stand(obj, at, yaw, k);
    const t = this.hold(pl, { ...fresh, id: this.free(pl, id), set: pl.set, o: obj, what: o.what, shown: false, gone: false, pose: poses(obj) });
    this.tryShow(t);
    return t;
  }

  private stand(o: THREE.Object3D, at: XZ, yaw: number, k: number) {
    const g = this.sh.s.ground(at);
    o.position.set(g.x, g.y, g.z); o.rotation.set(0, yaw, 0); o.scale.setScalar(k);
  }
  private forced(q: { due: number; at: XZ; round: number }) {
    if (!q.due || q.round > this.round) return false;
    const d = dist(this.sh.here, q.at);
    return d < q.due || (this.age === 0 && d < OPENING);
  }
  private tryShow(t: Thing) { if (!t.shown && !t.gone && (this.forced(t) || !this.sight.seen(t.at, t.r, t.tall))) this.show(t); }
  show(t: Thing) { if (!t.shown && !t.gone) { t.shown = true; t.set.root.add(t.o); } }

  of(o: THREE.Object3D | undefined) { return o && this.byObj.get(o); }
  claimThing(what: string, at: XZ, i: number) {
    const t = this.things.find((q) => !q.claimed && !q.gone && !q.left && q.round === i && q.what === what && dist(q.at, at) < 0.5);
    if (t) t.claimed = true;
    return t;
  }

  lift(o: THREE.Object3D) {
    const t = this.byObj.get(o);
    if (t) this.dropThing(t); else o.removeFromParent();
  }
  private dropThing(t: Thing) { this.byObj.delete(t.o); t.set.release(t.id, 'now'); }

  leave(o: THREE.Object3D, at: XZ = xz(o), how: { id?: string; what?: string; leaves?: boolean; r?: number } = {}): Thing | undefined {
    const had = this.byObj.get(o), leaves = how.leaves ?? this.sites.onRoadway(at);
    if (had && !had.shown) { this.dropThing(had); return undefined; }
    if (had) { had.at = [at[0], at[1]]; had.leaves = leaves; had.left = had.claimed = true; return had; }
    const pl = this.place(at);
    pl.set.root.add(o);
    return this.hold(pl, { id: this.free(pl, how.id ?? `left${++serial}`), set: pl.set, o, at: [at[0], at[1]], r: how.r ?? 1.5, tall: 2, what: how.what ?? '',
      shown: true, gone: false, leaves, left: true, due: 0, round: -1, claimed: true, pose: poses(o) });
  }
  settle(t: Thing | undefined) { if (t && !t.gone && roster(this.ctx)) leftProp(this.sh, t.o); }

  animate(t: Thing, len: number, step: (k: number) => void, done?: () => void, delay = 0) { t.move = { t: -delay, len, step, done }; step(0); }

  taken(p: XZ, r = 1.5) {
    for (const s of this.w.sets) {
      const k = stockOf(s);
      if (k && dist(k.at, p) < SPAN + 20) for (const t of k.things.values()) if (!t.gone && !t.leaves && dist(t.at, p) < r) return true;
    }
    return false;
  }

  stow(v: Vehicle, bed: THREE.Object3D, loads: THREE.Object3D[]) {
    if (!loads.length) return;
    const pl = this.place(this.sh.here), box = new THREE.Group(), S = this.ctx.services;
    box.name = 'jobs-bed'; box.position.copy(bed.position); box.quaternion.copy(bed.quaternion);
    v.object.add(box);
    for (const o of loads) box.add(o);
    pl.set.keep(`bed${++serial}`, { build: () => box, at: () => [v.position.x, v.position.z], size: 3, after: 'leave', alive: () => S.vehicles.all.includes(v), reuse: () => false, drop: (b) => b.removeFromParent() });
  }


  hand(at: XZ, yaw: number, asked: Appearance, o: HandOpts = {}): Hand {
    const look = stampLook(asked, { name: o.cast?.name, role: 'helper' }, this.ctx.services.characters);
    const pl = this.place(at), id = o.id ?? `who@${spotKey(at)}`, old = pl.set.get<Hand>(id);
    const fresh = { at: [at[0], at[1]] as XZ, yaw, look, anim: o.anim ?? 'idle', or: o.or, cast: o.cast, due: o.due ?? DUE, round: o.round ?? 0, claimed: false, off: false, away: 0, came: undefined, tried: false };
    const f0 = old && !this.hands.includes(old) ? old.f : null;
    if (old && f0 && !f0.carried && !f0.each && f0.lift <= 0.05 && !held(f0.ch) && !enrolled(f0.ch)?.released && fitsLook(f0.ch, look) && fitsLook(old.look, look)) {
      const walk = dist(f0.p, at) < 35 && this.sites.clearLine(f0.p, at) && !this.sites.fenced(f0.p, at);
      if (walk || (!this.sight.seen(f0.p, 1) && !this.sight.seen(at, 1))) {
        Object.assign(old, fresh);
        pl.set.keep(id, keepHand(pl, old, this.ctx, true));
        const ch = f0.ch, from: XZ = walk ? [f0.p[0], f0.p[1]] : at;
        if (o.cast) this.own.cast(look, o.cast);
        enrolled(ch)?.banish?.(); forget(ch);
        this.sh.root.add(ch.object);
        const f = (old.f = new Figure(this.sh.stage, ch, from, walk ? f0.yaw : yaw, this.gesture(old)));
        this.sh.stage.figs.add(f); shiftPerson(this.sh, f, look);
        this.hands.push(old); this.reused++;
        this.arrive(old, f);
        return old;
      }
    }
    const h: Hand = { ...fresh, id: this.free(pl, id), set: pl.set, f: null, shown: false, gone: false };
    pl.set.keep(h.id, keepHand(pl, h, this.ctx));
    pl.hands.set(h.id, h);
    this.hands.push(h);
    return h;
  }
  private gesture(h: Hand): Anim { return h.or && !this.ctx.services.characters?.clipInfo?.(h.anim) ? h.or : h.anim; }

  private arrive(h: Hand, f: Figure) {
    this.byFig.set(f, h);
    f.watch(this.sh.ride);
    const to = h.at, d = dist(f.p, to), face: XZ = [to[0] - Math.sin(h.yaw) * 5, to[1] - Math.cos(h.yaw) * 5];
    if (d > 0.6) f.walk(() => to, d > 14 ? 3 : 1.8, () => f.face(face), this.gesture(h));
    const came = h.came; h.came = undefined; came?.(f);
  }
  when(h: Hand, fn: (f: Figure) => void) { h.claimed = true; if (h.shown && h.f) fn(h.f); else h.came = fn; }

  private body(h: Hand, from: XZ) {
    h.look = stampLook(h.look, { name: h.cast?.name, role: 'helper' }, this.ctx.services.characters);
    if (h.cast) this.own.cast(h.look, h.cast);
    h.f = this.own.make(from, h.yaw, h.look, h.anim, h.or);
    if (h.f) this.byFig.set(h.f, h); else this.drop(h);
    return h.f;
  }
  private enter(h: Hand, from?: XZ) {
    let f = h.f;
    if (f) { this.sh.root.add(f.ch.object); if (from) { f.p = [from[0], from[1]]; f.place(); } }
    else f = this.body(h, from ?? h.at);
    if (f) { h.shown = true; this.arrive(h, f); }
    return f;
  }
  private tryEnter(h: Hand) {
    if (h.shown || h.gone) return false;
    const d = dist(this.sh.here, h.at);
    if (d > NEAR) return false;
    if (!this.sight.seen(h.at, 1)) { this.enter(h); return true; }
    if (h.round > this.round) return false;
    if (this.age > 0 && d < h.due + 50 && !h.tried && this.looks-- > 0) {
      h.tried = true;
      const wings = this.sight.wings(h.at, 23);
      if (wings) { this.enter(h, wings); return true; }
    }
    if (!this.forced(h)) return false;
    this.enter(h);
    return true;
  }

  figure(h: Hand): Figure | null {
    h.claimed = true;
    if (h.f || h.gone) return h.f;
    if (this.tryEnter(h)) return h.f;
    const f = this.body(h, h.at);
    f?.ch.object.removeFromParent();
    return f;
  }
  now(h: Hand | undefined) { return !h || h.gone ? null : h.shown ? h.f : this.enter(h); }

  claimHand(at: XZ, i: number) { return this.hands.find((q) => !q.claimed && !q.gone && !q.off && q.round === i && dist(q.at, at) < 0.5); }
  handOf(f: Figure | null | undefined) { return f ? this.byFig.get(f) : undefined; }

  dismiss(h: Hand | undefined, bye: Anim = 'wave', wait = 2.5) {
    if (!h || h.gone || h.off) return;
    const f = h.f, ride = this.sh.ride;
    if (!h.shown || !f) { this.drop(h); return; }
    h.off = true; h.away = 0; h.claimed = true;
    if (!f.callOff()) return;
    f.play(bye, 'wave'); f.face(this.sh.here);
    f.after(wait, () => { f.watch(null); f.play('idle'); wanderOff(f, this.sites, ride.position, 1.4, () => f.around(ride), this.n++); });
  }
  private drop(h: Hand) {
    if (h.gone) return;
    if (h.f) { this.sh.stage.figs.delete(h.f); this.byFig.delete(h.f); }
    h.set.release(h.id, 'now');
    if (!h.gone) vanish(h);
  }

  close(i: number) {
    for (const h of this.hands) if (h.round === i && !h.claimed) this.dismiss(h, 'idle', 1);
    for (const t of this.things) if (t.round === i && !t.claimed && !t.gone) this.settle(this.leave(t.o, t.at, { leaves: t.leaves || this.sites.onRoadway(t.at) }));
  }


  open() { for (const h of this.hands) if (dist(this.sh.here, h.at) < 280) this.tryEnter(h); }

  tick(dt: number) {
    if (this.over) return;
    this.age += dt;
    if (this.age > 1.5) this.sight.soon = undefined;
    for (const t of this.things) if (t.move) advance(t, dt);
    for (const h of this.hands) if (h.off) h.away += dt;
    if ((this.clock -= dt) > 0) return;
    this.clock = 0.2;
    const me = this.sh.here;
    for (const t of this.things) {
      if (t.gone) continue;
      if (!t.shown) {
        this.tryShow(t);
        if (!t.shown && !t.due && t.round === this.round && dist(me, t.at) < 80) this.dropThing(t);
      }
      else if (t.left && t.leaves && !t.move && !this.sight.seen(t.at, t.r, t.tall)) this.dropThing(t);
    }
    let made = 0;
    this.looks = 1;
    for (const h of this.hands) {
      if (h.gone) continue;
      if (!h.shown) { if (made < 2 && this.tryEnter(h)) made++; continue; }
      const f = h.f!;
      if (!this.sh.stage.figs.has(f)) { h.f = null; this.byFig.delete(f); this.drop(h); continue; }
      if (h.off && !f.carried && h.away > 8 && dist(f.p, me) > 25 && !held(f.ch) && !this.sight.seen(f.p, 1)) this.drop(h);
    }
    if (this.things.some((t) => t.gone)) this.things = this.things.filter((t) => !t.gone);
    if (this.hands.some((h) => h.gone)) this.hands = this.hands.filter((h) => !h.gone);
  }

  ending() {
    for (const h of this.hands) {
      if (h.gone) continue;
      h.came = undefined;
      if (!h.shown) this.drop(h);
      else if (h.f && !this.sh.stage.figs.has(h.f)) { h.f = null; this.drop(h); }
    }
  }

  end() {
    if (this.over) return;
    this.ending();
    this.over = true; this.sight.soon = undefined;
    for (const t of this.things) {
      if (t.gone || t.left) continue;
      this.settle(this.leave(t.o, t.at, { leaves: t.leaves || this.sites.onRoadway(t.at) }));
    }
    for (const h of this.hands) {
      const f = h.f;
      if (h.gone || !f) continue;
      h.away = 0; h.off = true;
      this.sh.stage.figs.delete(f);
      const root = h.set.root;
      if (f.ch.object.parent === this.sh.root) root.add(f.ch.object);
      if (enrolled(f.ch)?.alive) safe(() => this.ctx.services.real?.person(f.ch, {
        role: 'extra', touchable: () => !f.carried && !f.each && f.lift <= 0.05 && f.ch.object.parent === root,
        seize: () => {}, resume: (at, yaw) => f.handBack([at.x, at.z], yaw),
      }));
    }
  }
}
