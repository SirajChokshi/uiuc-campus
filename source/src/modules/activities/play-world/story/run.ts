import { storyStepAllowed } from '../../peaceful-story/gate.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim } from '../../../characters/api.ts';
import type { SpawnOpts, Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { who as castOf } from '../../packs/story/cast.ts';
import { anim, attempt } from '../../packs/story/hooks.ts';
import type { Person } from '../../packs/story/person.ts';
import type { PropKind } from '../../packs/story/props.ts';
import { clamp } from '../../packs/story/rules.ts';
import type { Char, Ride as Kind, Stage } from '../../packs/story/stage.ts';
import type { Step } from '../../plan.ts';
import { offered } from '../hooks.ts';
import type { Area, Clearing, QuestWorld } from '../index.ts';
import { recall, stroll, wings } from './cast.ts';
import { aheadOf, merge, type Ahead, type CarAhead, type PropAhead } from './plan.ts';
import { notesFor, rehearsable } from './rehearse.ts';
import { clearFor, layerOf } from './lanes.ts';
import { bookOf, dropCar, dropProp, driveOff, freeProp, lateAt, leftAt, tendCars, pos, rehomeCar, restCar, restProp, retake, setAt, setsOf, standProp, takeCar, type Kept, type Prop, type Ride } from './sets.ts';
import { storyCast, storyDriver } from './persona.ts';

const NEAR = 420;
const WALK = 45;

const tagOf = (r: Kind) => `${r.kind}:${r.color}`;
export const corridor = (path: Path, r = 14, from = 0, to = path.length): Area => {
  const pts: XZ[] = [];
  for (let s = from; s < to; s += 20) pts.push(path.sample(s).at);
  pts.push(path.sample(to).at);
  return pts.length > 1 ? { path: pts, r } : { at: pts[0], r };
};

interface Due { i: number; at: XZ; who?: string;   stands?(): boolean;   early?: boolean; go(): void }

export class StoryWorld {
  readonly w: QuestWorld;
  readonly chapter: string;
  private st: Stage;
  private ctx: Ctx;
  private props = new Map<THREE.Object3D, Kept>();
  private early: Kept[] = [];
  private cars = new Map<Vehicle, Ride>();
  private waiting: { c: CarAhead; r: Ride }[] = [];
  private due: Due[] = [];
  private steps: Step[] = [];
  private now = -1;
  private poll = 0;
  private offs = new Set<() => void>();
  private opened = new Set<Path>();
  private share = 0.4;
  covered = false;
  private arrived: boolean;
  private unloaded: { at: THREE.Vector3; t: number } | null = null;
  private clock = 0;
  private over = false;
  private loose = 0;
  readonly laid = new Map<unknown, { clear(): void }>();

  static of(st: Stage) { const w = layerOf(st.ctx); return w && st.s.activity ? new StoryWorld(st, w) : null; }

  private constructor(st: Stage, w: QuestWorld) {
    this.st = st; this.w = w; this.ctx = st.ctx; this.chapter = st.s.activity.id;
    this.arrived = !!st.s.plan?.from;
    for (const s of setsOf(w, this.chapter)) {
      retake(w, s);
      for (const id of bookOf(s).bits.splice(0)) s.release(id, 'now');
    }
  }

  private get fresh() { return this.st.s.elapsed < 0.5; }
  get hidden() { return this.covered || this.arrived; }
  seen(p: XZ, r = 2) { return !this.hidden && this.w.seen(p, r); }
  memo<T>(at: XZ, key: string, make: () => T): T { const m = bookOf(setAt(this.w, this.chapter, at)).memo; return (m[key] ??= make()) as T; }


  prop(kind: PropKind, at: XZ, yaw: number, spin: boolean): { p: Prop; again: boolean } {
    const root = this.st.set.root;
    const e = this.early.find((k) => k.kind === kind && k.pickup === spin && dist(k.home, at) < 6);
    if (e) { this.early.splice(this.early.indexOf(e), 1); return { p: e.p, again: true }; }
    const { k, again } = standProp(this.ctx, this.w, this.chapter, kind, at, yaw, this.st.set.crowd.height(at), spin, root);
    this.props.set(k.p.o, k);
    return { p: k.p, again };
  }
  standing(kind: PropKind, at: XZ, r = 8) { return this.early.find((k) => k.kind === kind && !k.pickup && dist(k.home, at) < r)?.p.o; }

  arrive(p: Prop) {
    if (this.fresh || p.spin || !this.seen(pos(p.o))) return;
    const o = p.o, to = o.position.clone(), at = pos(o);
    let from: THREE.Vector3 | null = null;
    if (this.unloaded && this.clock - this.unloaded.t < 2 && dist([this.unloaded.at.x, this.unloaded.at.z], at) < 30) from = this.unloaded.at.clone();
    if (!from) {
      const near = [...this.st.set.people.values()].filter((q) => q.visible && dist(q.at, at) < 8).sort((a, b) => dist(a.at, at) - dist(b.at, at))[0];
      if (near) from = new THREE.Vector3(near.at[0], near.y + 0.9, near.at[1]);
      else if (this.st.d(at) < 8) from = new THREE.Vector3(this.st.here[0], this.st.P.position.y + 0.9, this.st.here[1]);
    }
    if (!from) return;
    const a = from, secs = clamp(0.35 + a.distanceTo(to) / 30, 0.4, 0.9);
    let t = 0;
    const k = this.props.get(o);
    p.carried = true;
    const step = (dt: number) => {
      if (!p.carried || !o.parent || (k && !k.used)) return false;
      const u = clamp((t += dt / secs), 0, 1), e = u * u * (3 - 2 * u);
      o.position.lerpVectors(a, to, e); o.position.y += Math.sin(u * Math.PI) * 0.8;
      if (u < 1) return true;
      o.position.copy(to); p.carried = false;
      return false;
    };
    step(0);
    this.st.set.movers.add(step);
  }

  remove(o: THREE.Object3D, taken: boolean) {
    const k = this.props.get(o);
    if (!k) return false;
    if (taken) return false;
    this.props.delete(o);
    if (this.hidden || !o.visible) dropProp(k); else restProp(k);
    return true;
  }


  unload(o: THREE.Object3D, v: Vehicle) {
    const at = o.getWorldPosition(new THREE.Vector3());
    this.unloaded = { at, t: this.clock };
    if (this.fresh || !this.seen(pos(v), 3)) { o.removeFromParent(); return; }
    const size = o.scale.x, root = this.st.set.root;
    if (!root.parent) this.ctx.scene.add(root);
    root.attach(o);
    const me = this.st.here, c = pos(v), d = dist(me, c) || 1;
    const to = d < 12 && !this.st.P.vehicle ? new THREE.Vector3(me[0], this.st.P.position.y + 1, me[1]) : new THREE.Vector3(c[0] + ((me[0] - c[0]) / d) * 1.5, v.position.y + 0.8, c[1] + ((me[1] - c[1]) / d) * 1.5);
    this.fly(o, at, () => to, 0.4, size, size * 0.3, () => o.removeFromParent());
  }
  load(o: THREE.Object3D, v: Vehicle) {
    if (this.fresh || !this.seen(pos(v), 3)) return;
    const home = o.position.clone(), size = o.scale.x;
    const src = this.unloaded && this.clock - this.unloaded.t < 1 && this.unloaded.at.distanceTo(v.position) < 40 ? this.unloaded.at.clone() : null;
    v.object.updateMatrixWorld(true);
    const from = src ? v.object.worldToLocal(src) : new THREE.Vector3(v.size.x / 2 + 0.6, 0.8, home.z);
    let t = 0;
    const step = (dt: number) => {
      if (o.parent !== v.object) return false;
      const u = clamp((t += dt / 0.45), 0, 1);
      o.position.lerpVectors(from, home, u); o.position.y += Math.sin(u * Math.PI) * 0.7;
      o.scale.setScalar(size);
      if (u < 1) return true;
      o.position.copy(home);
      return false;
    };
    step(0);
    this.st.set.movers.add(step);
  }
  private fly(o: THREE.Object3D, a: THREE.Vector3, to: () => THREE.Vector3, secs: number, s0: number, s1: number, end: () => void) {
    let t = 0;
    this.st.set.movers.add((dt) => {
      const u = clamp((t += dt / secs), 0, 1);
      o.position.lerpVectors(a, to(), u); o.position.y += Math.sin(u * Math.PI) * 0.6;
      o.scale.setScalar(s0 + (s1 - s0) * u * u);
      if (u < 1) return true;
      end(); return false;
    });
  }


  litter(o: THREE.Object3D, floor?: number, lift = 0, flat = false) {
    const at = pos(o);
    if (!o.parent || !o.visible || this.hidden || this.st.d(at) > 300) { o.removeFromParent(); return; }
    const set = (this.over ? lateAt : setAt)(this.w, this.chapter, at), y = (floor ?? this.st.set.crowd.height(at, o.position.y)) + lift, id = `bit${++bookOf(set).n}`;
    set.root.add(o);
    o.rotation.set(flat ? -Math.PI / 2 : 0, o.rotation.y, 0);
    if (o.position.y < y) o.position.y = y;
    let vy = 0;
    const fall = (dt: number) => { if (o.position.y > y) { vy -= 14 * dt; o.position.y = Math.max(y, o.position.y + vy * dt); } return o.position.y > y && !!o.parent; };
    bookOf(set).bits.push(id);
    set.keep(id, { build: () => o, at, size: 1.5, after: 'leave', idle: (_q, dt) => { fall(dt); }, drop: (q) => q.removeFromParent() });
    if (this.over) { set.release(id); return; }
    this.st.set.movers.add(fall);
    this.bits.push({ at, go: () => set.release(id, 'now') });
  }
  private bits: { at: XZ; go(): void }[] = [];


  recall(name: string, at: XZ): Person | null {
    const p = recall(this.w, this.st.set.crowd, name);
    if (!p) return null;
    if (dist(p.at, at) > WALK) p.place(at);
    return p;
  }
  wings(at: XZ) { return wings(this.ctx, this.st.s.sites, at); }


  car(r: Kind, at: XZ, yaw: number, o: SpawnOpts, exact = false): Vehicle | null {
    const driven = o.driver === 'ai';
    const i = this.waiting.findIndex((q) => tagOf(q.c.ride) === tagOf(r) && !!q.c.driven === driven && dist(q.c.at, at) < 40);
    if (i >= 0) {
      const { r: got } = this.waiting.splice(i, 1)[0];
      if (this.ctx.services.vehicles.all.includes(got.v)) {
        if (dist(pos(got.v), at) > 3 && !this.seen(pos(got.v), 3) && !this.seen(at, 3)) got.v.place(at[0], this.st.set.crowd.height(at), at[1], yaw, 0);
        return got.v;
      }
    }
    return this.make(r, at, yaw, o, exact)?.v ?? null;
  }
  private make(r: Kind, at: XZ, yaw: number, o: SpawnOpts, exact: boolean) {
    const vs = this.ctx.services.vehicles, [fx, fz] = yawForward(yaw), driven = o.driver === 'ai';
    const off = this.clear({ traffic: 0, parked: true, buses: false, stay: false }, { at, r: driven ? 22 : 12 });
    this.st.after(20, off);
    const spot = (old?: Vehicle): XZ => exact ? at
      : [0, 7, -7, 13, -13, 20, -20].map((k): XZ => [at[0] + fx * k, at[1] + fz * k]).find((k) => !vs?.near(k[0], k[1], 4.5).some((v) => v !== old)) ?? at;
    const got = takeCar(this.ctx, this.w, this.chapter, tagOf(r), r.kind, at, yaw, { color: r.color, driver: 'none', room: r.room, ...o }, this.st.set.crowd.height(at), { force: this.hidden, spot, slack: this.hidden ? 0 : 14 });
    if (got) this.cars.set(got.v, got);
    if (got && driven) storyDriver(this.ctx.services.characters, got.v, r, r.owner ? this.st.get(r.owner)?.look : undefined);
    return got;
  }

  free(v: Vehicle, now = false) {
    const r = this.cars.get(v);
    if (!r) { this.ctx.services.vehicles.remove(v); return; }
    this.cars.delete(v);
    if (now || this.hidden || this.fresh || !this.seen(pos(v), 3)) { dropCar(r); return; }
    if (r.driven && !v.unoccupied) driveOff(this.ctx, r);
    restCar(this.ctx, r, 'leave');
  }
  owns(v: Vehicle) { return this.cars.has(v); }


  clear(c: Clearing, area: Area) {
    const off = clearFor(this.ctx, c, area), end = () => { if (this.offs.delete(end)) off(); };
    this.offs.add(end);
    return end;
  }
  open(path: Path, share = 0, from = 0, to = path.length) {
    if (this.opened.has(path)) return;
    this.opened.add(path);
    const traffic = share <= 0 || !offered(this.ctx).traffic ? 0 : share;
    const off = this.clear({ traffic, buses: true, stay: false }, corridor(path, 16, from, to));
    this.st.s.cleanupStep?.(() => { off(); this.opened.delete(path); });
  }
  quiet(path: Path, share: number): undefined { this.open(path, share); return undefined; }
  calm(path: Path) {
    if (!offered(this.ctx).traffic || this.share >= 1 || this.opened.has(path)) return;
    this.opened.add(path);
    const off = this.clear({ traffic: this.share, stay: false }, corridor(path, 20));
    this.st.s.cleanupStep?.(() => { off(); this.opened.delete(path); });
  }
  room(at: XZ, r: number) { setAt(this.w, this.chapter, at).clear({ people: 0 }, { at, r }); }


  plan(steps: Step[], share = 0.4) {
    this.steps = steps; this.share = share;
    const used = new Set<string>(this.st.set.people.keys());
    const name = (c: Char) => castOf(c).name;
    let from: XZ | undefined;
    const foreseen: PropAhead[] = [];
    steps.forEach((step, i) => {
      let a: Ahead | undefined = aheadOf(step);
      if (!a || !storyStepAllowed(step.text, this.chapter)) return;
      if (rehearsable(this.chapter) && i > 0) {
        const more = a.learn ? undefined : notesFor(a.enter, this.st, step.at), learn = a.learn, learnt = learn && attempt(() => learn(this.st));
        if (more) a = merge(a, more);
        const fresh = (learnt ?? []).filter((q) => !foreseen.some((o) => o.kind === q.kind && dist(o.at, q.at) < 15));
        if (fresh.length) a = merge(a, { props: fresh });
      }
      foreseen.push(...(a.props ?? []));
      if (a.boards) from = step.at;
      for (const q of a.props ?? []) this.due.push({ i, at: q.at, stands: () => !!leftAt(this.w, this.chapter, q.kind, q.at, !!q.pickup), go: () => {
        for (const k of this.props.values()) if (k.kind === q.kind && k.pickup === !!q.pickup && dist(k.home, q.at) < 6) return;
        const { k } = standProp(this.ctx, this.w, this.chapter, q.kind, q.at, q.yaw ?? 0, this.st.set.crowd.height(q.at), !!q.pickup, this.root());
        if (q.size) k.p.o.children[0].scale.setScalar(q.size);
        this.props.set(k.p.o, k); this.early.push(k); this.st.set.props.push(k.p);
      } });
      for (const c of a.cast ?? []) {
        const n = name(c.who);
        if (used.has(n)) continue;
        used.add(n);
        const at = typeof c.at === 'function' ? c.at(this.st) : c.at;
        this.due.push({ i, at, who: n, go: () => {
          if (this.st.get(c.who) || [...this.st.set.leaving].some((p) => p.who.name === n)) return;
          this.st.cast(storyCast(this.ctx.services.characters, c.who), at, c.pose ?? 'idle', c.face);
        } });
      }
      for (const c of a.uses ?? []) used.add(name(c));
      const car = a.car;
      if (car) this.due.push({ i, at: car.at, go: () => {
        if (this.st.s.data.leader || this.st.s.data.rival || this.st.followers.length) return;
        const r = this.make(car.ride, car.at, car.yaw, { driver: 'ai', kinematic: true, enterable: false }, true);
        if (r) { r.v.indicator = 'hazard'; this.waiting.push({ c: car, r }); }
      } });
      if (a.set && a.at) this.due.push({ i, at: a.at, go: () => a.set!(this.st) });
      const d = a.drive, start = d?.from ?? from;
      if (d) from = d.to;
      if (d && start && (d.lay || d.open)) this.due.push({ i, at: start, early: true, go: () => {
        const path = d.path ?? this.st.route(start, d.to);
        if (d.open) this.soon.set(i, this.clear({ traffic: 0, buses: true, stay: false }, corridor(path, 16)));
        d.lay?.(this.st, path);
      } });
    });
  }
  private soon = new Map<number, () => void>();
  private root() { const r = this.st.set.root; if (!r.parent) this.ctx.scene.add(r); return r; }

  enter(step: Step) {
    this.opening = this.now < 0;
    this.now = this.steps.indexOf(step);
    for (const [i, off] of this.soon) if (i <= this.now) { this.st.s.cleanupStep(off); this.soon.delete(i); }
    this.look(true);
    this.opening = false;
  }
  private opening = false;

  private look(all = false) {
    if (!this.due.length) return;
    let n = 0;
    for (const d of [...this.due]) {
      if (d.i < this.now || (d.early && d.i === this.now)) { this.due.splice(this.due.indexOf(d), 1); continue; }
      const far = this.st.d(d.at);
      if (far > NEAR) continue;
      if (d.i > this.now && !this.fresh && !this.opening && far < 200 && this.seen(d.at, 3) && !d.stands?.()) continue;
      if (d.i === this.now && d.who && this.seen(d.at, 1) && !this.fresh) { this.due.splice(this.due.indexOf(d), 1); continue; }
      this.due.splice(this.due.indexOf(d), 1);
      attempt(() => d.go());
      if (!all && ++n > 6) break;
    }
  }

  tick(dt: number) {
    this.clock += dt; this.arrived = false;
    if ((this.poll -= dt) > 0) return;
    this.poll = 0.4; this.look();
    tendCars(this.w, this.chapter, this.st.here);
    if (this.bits.length) this.bits = this.bits.filter((b) => { if (this.w.seen(b.at, 1.5)) return true; b.go(); return false; });
  }


  end(won: boolean) {
    if (this.over) return;
    this.over = true;
    for (const off of [...this.offs]) off();
    for (const l of this.laid.values()) attempt(() => l.clear());
    this.laid.clear();
    const st = this.st, set = st.set;
    for (const d of st.drivers) attempt(() => { const moving = d.leaving || d.want > 0; d.park(); if (moving) d.car.unoccupied = false; });
    for (const f of st.followers) attempt(() => f.stop());
    for (const k of this.props.values()) {
      const o = k.p.o;
      if (!o.parent) { dropProp(k); continue; }
      if (k.kind === 'pennant' && !o.children[0]?.visible) { if (won) freeProp(k); else dropProp(k); continue; }
      if (k.p.go) { dropProp(k); continue; }
      restProp(k);
    }
    this.props.clear();
    for (const r of this.cars.values()) restCar(this.ctx, rehomeCar(this.ctx, this.w, this.chapter, r));
    this.cars.clear();
    if (won) return;
    const dead = st.P.dead || this.ctx.state.health <= 0;
    let n = 0;
    for (const p of [...set.people.values(), ...set.leaving]) {
      if (dead) { p.remove(); continue; }
      if (p.seat && p.seat.car !== st.P.vehicle && p.seat.car !== st.car) { p.remove(); continue; }
      if (!p.seat && st.d(p.at) < 30) { p.stand('idle', st.here); p.gesture(anim(this.ctx, n % 2 ? 'shrug' : 'shake_head', 'idle') as Anim, 1.5); }
      stroll(this.ctx, this.w, this.chapter, st.s.sites, p, 1 + (n % 4) * 0.4, n++);
    }
    set.people.clear(); set.leaving.clear();
  }
  part(p: Person, n = 0) { stroll(this.ctx, this.w, this.chapter, this.st.s.sites, p, 0.8 + (n % 4) * 0.4, n, !this.st.s.live); }
}
