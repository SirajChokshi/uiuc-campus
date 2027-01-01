import { partAllowed } from '../../peaceful-story/gate.ts';
import { mayAdopt, relend } from '../../peaceful-story/car.ts';
import { calmProgress, gentle, guardStage } from '../../peaceful-story/stage.ts';
import { friendly } from '../../peaceful-story/words.ts';
import { storyKeys } from '../../keys-story/words.ts';
import { StoryWorld } from '../../play-world/story/run.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import { roleGender, type Anim } from '../../../characters/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { onwardOf } from '../../../pedestrians/people-pop/onward.ts';
import { awaiting, callOff, hopIn } from '../../nfollow/hopin.ts';
import { footpaths } from '../../footpath.ts';
import { watchStoryStage } from '../../companions/story.ts';
import { dist, type Path } from '../../graph.ts';
import { linger } from '../../nstory/flow.ts';
import type { Session } from '../../packs.ts';
import { kit } from '../../plan.ts';
import type { Stop } from './atlas.ts';
import { castAs, recastActor, roleOn, stamp } from '../../play-story/people.ts';
import { CHIP_CAR, GERALD, dress, parseLine, who as cast, type Line, type Who, type WhoId } from './cast.ts';
import { perform } from '../../nfollow/acting.ts';
import { Driver, Follower, pos } from './driver.ts';
import { Escort } from './escort.ts';
import { attempt, drifting, mover } from './hooks.ts';
import { overall, type Mark } from './pacing.ts';
import { Person, type Crowd } from './person.ts';
import { makeProp, type PropKind } from './props.ts';
import { clamp, lineTime, toPath } from './rules.ts';
import { awayFrom, inSight, offstage } from './sight.ts';
import { enlistProp, stageCrew } from '../../play-real/story/index.ts';

export type Char = WhoId | Who;
export interface Ride {   owner?: Char; name: string; kind: VehicleKind; color: string; room?: SpawnOpts['room'] }

export function crowdFor(ctx: Ctx, sites: Session['sites']): Crowd {
  return {
    ctx, sites,
    way: (a, b, direct) => footpaths(ctx, sites).path(a, b, direct),
    trail: (at, b) => footpaths(ctx, sites).trail(at, b, 60),
    route: (a, b) => {
      let r: XZ[] = [];
      try { r = ctx.services.world?.route(a, b, 'walk') ?? []; } catch { r = []; }
      return r.length > 1 ? r : sites.graph('walk').route(a, b)?.points.map((q) => q.at) ?? [];
    },
    height: (p, near) => { const y = ctx.services.world?.groundY(p[0], p[1], near) ?? NaN; return Number.isFinite(y) ? y : ctx.geo.height(p[0], p[1]); },
  };
}

interface Prop { o: THREE.Object3D; spin: boolean; t: number; from?: XZ; to?: XZ; carried?: boolean;   grow?: number; go?: { t: number; to?: () => XZ; x: number; y: number; z: number } }
const back = (k: number) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;

export class Scenery {
  readonly root = new THREE.Group();
  people = new Map<string, Person>();
  props: Prop[] = [];
  leaving = new Set<Person>();
  movers = new Set<(dt: number) => boolean | void>();
  readonly crowd: Crowd;
  private named = false;
  world: StoryWorld | null = null;

  constructor(crowd: Crowd) {
    this.crowd = crowd;
    this.root.name = 'story-set';
  }
  prop(kind: PropKind, at: XZ, yaw = 0, spin = false) {
    let o: THREE.Object3D, p: Prop;
    if (this.world) {
      if (!this.root.parent) { this.named = true; this.crowd.ctx.scene.add(this.root); }
      const got = this.world.prop(kind, at, yaw, spin);
      p = got.p; o = p.o;
      if (!this.props.includes(p)) { this.props.push(p); if (!got.again) this.world.arrive(p); }
    } else {
    o = makeProp(kind);
    o.position.set(at[0], this.crowd.height(at), at[1]); o.rotation.y = yaw;
    if (!this.named) { this.named = true; this.crowd.ctx.scene.add(this.root); }
    this.root.add(o);
    p = { o, spin, t: at[0] };
    this.props.push(p); enlistProp(this.crowd.ctx, p, kind);
    }
    return {
      o,
      from: (a: XZ) => { p.carried = false; p.from = a; p.to = at; p.t = 0; o.position.set(a[0], this.crowd.height(a), a[1]); },
      grow: () => { if (this.world) return; p.grow = 0; o.scale.setScalar(0.01); },
      remove: (to?: () => XZ) => { if (this.world?.remove(o, !!to)) { this.props = this.props.filter((q) => q !== p); return; } if (!p.go) { p.grow = undefined; p.go = { t: 0, to, x: o.position.x, y: o.position.y, z: o.position.z }; } },
    };
  }
  add(kind: PropKind) {
    if (!this.named) { this.named = true; this.crowd.ctx.scene.add(this.root); }
    const o = makeProp(kind); o.children[0].castShadow = false; this.root.add(o); enlistProp(this.crowd.ctx, { o }, kind, true);
    return o;
  }
  leave(p: Person, final = false) {
    if (this.people.get(p.who.name) === p) this.people.delete(p.who.name);
    if (final && this.world) { this.world.part(p, p.who.pick); return; }
    if (final && p.dismiss()) { this.leaving.add(p); return; }
    if (p.seat || !(this.world ? this.world.seen(p.at, 1) : inSight(this.crowd.ctx, p.at))) { p.remove(); return; }
    p.watch = false;
    p.walk(awayFrom(this.crowd.ctx, this.crowd.sites, p.at, this.leaving.size), 1.8);
    this.leaving.add(p);
  }
  get busy() { return this.people.size > 0 || this.leaving.size > 0 || this.props.length > 0; }
  tidy() {
    const ctx = this.crowd.ctx;
    for (const [k, p] of this.people) if (!inSight(ctx, p.at)) { p.remove(); this.people.delete(k); }
    if (this.world) { this.props = this.props.filter((p) => p.o.parent === this.root); }
    for (const p of [...this.props]) if (!inSight(ctx, [p.o.position.x, p.o.position.z], 150, 0.25)) { p.o.removeFromParent(); this.props = this.props.filter((q) => q !== p); }
  }
  update(dt: number, player: XZ) {
    for (const p of this.people.values()) p.update(dt, player);
    for (const p of this.leaving) {
      if (p.retired) { if (p.away) this.leaving.delete(p); continue; }
      p.update(dt, player); if (!(this.world ? this.world.seen(p.at, 1) : inSight(this.crowd.ctx, p.at))) { p.remove(); this.leaving.delete(p); }
      else onwardOf(p).tick(dt, p.mode !== 'stand', p.at, (_t, n) => awayFrom(this.crowd.ctx, this.crowd.sites, p.at, n), (to) => p.walk(to, 1.8));
    }
    for (const m of this.movers) if (m(dt) === false) this.movers.delete(m);
    for (const p of this.props) {
      p.t += dt;
      if (p.go) {
        const g = p.go, k = clamp((g.t += dt) / (g.to ? 0.3 : 0.4), 0, 1);
        if (g.to) { const q = g.to(), e = k * k; p.o.position.set(g.x + (q[0] - g.x) * e, g.y + Math.sin(k * Math.PI) * 0.5 + k * 0.8, g.z + (q[1] - g.z) * e); }
        p.o.scale.setScalar(Math.max(0.01, 1 - k * k));
        if (k >= 1) { p.o.removeFromParent(); this.props = this.props.filter((q) => q !== p); }
        continue;
      }
      if (p.grow !== undefined) { const k = clamp((p.grow += dt) / 0.45, 0, 1); p.o.scale.setScalar(Math.max(0.01, back(k))); if (k >= 1) p.grow = undefined; }
      if (p.from && p.to) {
        const k = clamp(p.t / 2.2, 0, 1), e = 1 - (1 - k) ** 2, x = p.from[0] + (p.to[0] - p.from[0]) * e, z = p.from[1] + (p.to[1] - p.from[1]) * e;
        p.o.position.set(x, this.crowd.height([x, z]) + Math.sin(k * Math.PI) * 1.8 + Math.sin(p.t * 9) * 0.15 * (1 - k), z);
        if (k >= 1) p.from = p.to = undefined;
      }
      if (p.spin) { const ease = p.from ? clamp(p.t / 2.2, 0, 1) : 1; p.o.rotation.y += dt * 1.8 * (1 + 3 * (1 - ease)); p.o.children[0].position.y = Math.sin(p.t * 2.5) * 0.08 * ease; }
    }
  }
  clear() {
    for (const p of this.people.values()) p.remove();
    for (const p of this.leaving) p.remove();
    this.people.clear(); this.leaving.clear(); this.movers.clear();
    this.root.removeFromParent(); this.root.clear(); this.props = [];
  }
}

export interface Goal {
  mode: 'talk' | 'walk' | 'use' | 'exit' | 'enter' | 'drive' | 'convoy' | 'lead' | 'wait' | 'choose' | 'sweep';
  at: XZ;
  with?: () => XZ;
  gap?: number;
  race?: boolean;
  lane?: number;
  owed?: XZ;
  honk?: boolean;
  cap?: number;
  path?: Path;
}

function roofOf(v: Vehicle, z: number) {
  v.object.updateMatrixWorld(true);
  const from = v.object.localToWorld(new THREE.Vector3(0, v.size.y + 2, z));
  const hit = attempt(() => new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0), 0, v.size.y + 2).intersectObject(v.object, true)[0]);
  const y = hit ? v.object.worldToLocal(hit.point.clone()).y : v.size.y * 0.94;
  return clamp(y, v.size.y * 0.7, v.size.y);
}

const CARLIKE = (k: VehicleKind) => /sedan|hatchback|suv|pickup|van|sports|taxi/.test(k);

export class Stage {
  static { watchStoryStage(Stage.prototype, Scenery.prototype); }
  handed = false;
  readonly s: Session;
  readonly set: Scenery;
  readonly world: StoryWorld | null;
  readonly ctx: Ctx;
  car: Vehicle | null = null;
  carName = GERALD.name;
  goal: Goal = { mode: 'wait', at: [0, 0] };
  drivers: Driver[] = [];
  followers: Follower[] = [];
  prev: XZ;
  private last: XZ;
  private queue: [string, string][] = [];
  private filler = false;
  private left = 0;
  private full = 0;
  speaker = '';
  private bursts: XZ[] = [];
  private timers: { t: number; fn: () => void }[] = [];
  private banter: Partial<Record<'crash' | 'fast' | 'drift' | 'horn', Line[]>> = {};
  private banterAt = 6;
  private ticket: (() => void) | null = null;
  onCrash?: (force: number) => void;
  marks: Mark[] = [];
  clock: { par: number; from: number; gift: number; expect: number } | null = null;

  constructor(s: Session) {
    this.s = s; this.ctx = s.ctx; this.prev = this.last = s.here;
    this.set = new Scenery(crowdFor(s.ctx, s.sites));
    this.world = this.set.world = StoryWorld.of(this);
    s.data.story = this; stageCrew(this); guardStage(this);
    s.cleanup(() => {
      this.quiet();
      this.cut(0.9);
      attempt(() => this.P.focusCamera?.(null));
      for (const f of this.followers) f.stop();
      this.world?.end(this.handed);
      if (!this.handed) this.set.clear();
    });
    s.on('vehicle:crash', (e) => {
      if (!this.car || (e.vehicle !== this.car && e.other !== this.car) || s.car !== this.car) return;
      this.onCrash?.(e.force);
      if (e.force > 4) this.react('crash');
    });
    s.on('vehicle:horn', (e) => { if (e.vehicle === this.car) this.react('horn'); });
    s.on('player:teleport', (e) => { this.prev = this.last = [e.x, e.z]; });
  }

  get here() { return this.s.here; }
  get P() { return this.ctx.services.player; }
  get onFoot() { return this.P.mode === 'foot' && !this.s.indoors; }
  get driving() { return !!this.car && this.s.car === this.car; }
  d(p: XZ) { return dist(this.s.here, p); }
  rate(v: number, w = 1) { this.marks.push({ v, w }); this.s.score = overall(this.marks); }

  say(lines: Line | Line[] | undefined, now = false) {
    if (!lines || !lines.length) return;
    const l = (Array.isArray(lines) ? lines : [lines]).filter(Boolean).map(parseLine);
    if (now) { this.queue = []; this.left = linger(this.full, this.left); }
    this.filler = false;
    this.queue.push(...l);
  }
  carry(lines: Line[] = []) {
    if (this.filler) { this.say(lines, true); return; }
    if (this.queue.length > 2) this.queue = this.queue.slice(-2);
    this.say(lines);
  }
  chat(lines: Line[]) { this.say(lines, true); this.filler = true; }
  get busy() { return this.queue.length > 0 || this.left > 0; }
  get lineLeft() { return this.left; }
  next() { this.left = 0; if (!this.queue.length) this.quiet(); }
  quiet() { this.queue = []; this.left = 0; this.speaker = ''; this.s.hud.subtitle('', ''); }
  private talk(dt: number) {
    this.left -= dt;
    if (this.left > 0) return;
    const l = this.queue.shift();
    if (!l) { this.speaker = ''; return; }
    l[1] = friendly(l[1]);
    this.left = this.full = lineTime(l[1]); this.speaker = l[0];
    this.s.hud.subtitle(l[0], l[1], this.left + (this.queue.length ? 0.3 : 0.6));
    const p = this.set.people.get(l[0]);
    if (!perform(this, l[0], l[1], this.left) && p?.visible && p.mode === 'stand') p.gesture('talk', this.left);
    if (/text/i.test(l[0])) this.sound('message', 0.6);
  }
  reactWith(b: Stage['banter']) { this.banter = { ...b }; for (const k of Object.keys(this.banter) as (keyof Stage['banter'])[]) this.banter[k] = [...this.banter[k]!]; }
  react(k: keyof Stage['banter']) {
    const l = this.banter[k];
    if (!l?.length || this.s.elapsed < this.banterAt || this.queue.length || (this.left > 1 && k !== 'crash' && k !== 'horn')) return;
    const i = l.findIndex((q) => this.set.people.get(parseLine(q)[0])?.seat);
    if (i < 0) return;
    this.banterAt = this.s.elapsed + 7;
    this.chat(l.splice(i, 1));
  }

  sound(n: string, volume = 1, at?: XZ, pitch?: number) { this.ctx.services.audio?.play(n, { volume, ...(at ? { at: this.s.ground(at, 1) } : {}), ...(pitch ? { pitch } : {}) }); }
  feel(k: number) { this.ctx.input.rumble?.(k, 80 + k * 220); }
  grant(secs: number) { if (this.s.time !== undefined) { if (this.clock) this.clock.gift += secs; this.s.time += secs; this.s.data.given = (this.s.data.given || 0) + secs; } }
  key(text: string) { text = friendly(text); if (this.ctx.input.controls) return storyKeys(text, this.ctx.input); return this.ctx.input.usingPad ? text.replace('(F)', '(Y)') : text.replace('(Y)', '(F)'); }
  sees(p: XZ, far?: number) { return inSight(this.ctx, p, far); }
  burst(at: XZ, confetti = 0) {
    this.bursts.push([at[0], at[1]]);
    if (confetti) this.ctx.services.fx?.burst('confetti', this.s.ground(at, 1.6), { count: confetti });
  }
  after(t: number, fn: () => void) { this.timers.push({ t, fn }); }
  recall(k: string) { return this.s.eco.num(`story.${k}`); }
  remember(k: string, v: number) { this.s.eco.set(`story.${k}`, v); }
  emote(anim: Anim, secs: number, toward?: XZ) { anim = gentle(anim); attempt(() => mover(this.ctx).perform?.(anim, secs, toward ? { face: kit.yawTo(this.here, toward) } : undefined)); }

  private framed = false;
  frame(at: XZ | (() => XZ) | null, seconds = 3, distance?: number) {
    const P = mover(this.ctx);
    if (!P.focusCamera) return;
    if (!at) { if (this.framed) attempt(() => P.focusCamera!(null)); this.framed = false; return; }
    const v = this.P.velocity;
    if (!this.P.vehicle && Math.hypot(v.x, v.z) > 5) return;
    this.framed = true;
    attempt(() => P.focusCamera!(typeof at === 'function' ? () => this.s.ground(at(), 1.3) : this.s.ground(at, 1.3), { seconds, distance }));
  }

  private shot: { from: V3; at: () => V3; fov: number; move?: (dt: number) => void } | null = null;
  shoot(v: { from: V3; at: () => V3; fov: number }, blend = 0.8, move?: (dt: number) => void) {
    const P = mover(this.ctx);
    if (!P.cameraShot) return false;
    this.shot = { ...v, move };
    attempt(() => P.cameraShot!(() => ({ from: v.from, at: v.at(), fov: v.fov }), { blend, collide: true, smooth: 0.25 }));
    return true;
  }
  cut(blend = 0.7) { if (!this.shot) return; this.shot = null; attempt(() => mover(this.ctx).cameraShot?.(null, { blend })); }
  accent(k: number) { attempt(() => mover(this.ctx).cameraAccent?.({ fov: 2.5 * k, push: 0.2 * k, seconds: 0.45 })); }

  cast(c: Char, at: XZ, pose: Anim = 'idle', face?: XZ): Person {
    const w = cast(c);
    let p = this.set.people.get(w.name);
    const yaw = kit.yawTo(at, face ?? this.here);
    for (const q of this.set.leaving) if (q.who.name === w.name) { this.set.leaving.delete(q); q.watch = true; p = q; this.set.people.set(w.name, q); }
    const back = !p && this.world ? this.world.recall(w.name, at) : null;
    if (back) { p = back; this.set.people.set(w.name, p); }
    if (p && roleGender(roleOn(w.look, w.role))) {
      stamp(p.look, { name: w.name, role: roleOn(w.look, w.role), gender: p.look.gender }, this.ctx.services.characters);
      recastActor(p.rig.actor, p.look, w.name);
    }
    if (!p) { p = new Person(this.set.crowd, w, at, yaw, pose); this.set.people.set(w.name, p); }
    else if ((this.s.elapsed > 0 || (back && !this.world!.hidden)) && dist(p.at, at) > 1 && ((p.visible && this.sees(p.at)) || this.sees(at))) {
      if (p.seat) p.alight(this.door(p.seat.car, at), yaw);
      this.send(p, at, pose, face ?? this.here);
      return p;
    } else { p.alight(at, yaw); if (dist(p.at, at) > 1) p.place(at, yaw); p.stand(pose); }
    if (face) p.face(face);
    return p;
  }
  get(c: Char) { return this.set.people.get(cast(c).name); }
  need(c: Char, near: XZ) { return this.get(c) ?? this.enter(c, near); }
  exit(c: Char) { const w = cast(c); this.boarding.delete(w.name); this.set.people.get(w.name)?.remove(); this.set.people.delete(w.name); }
  leave(c: Char) { const p = this.get(c); if (p) { this.boarding.delete(p.who.name); this.set.leave(p); } }
  prop(kind: PropKind, at: XZ, yaw = 0, spin = false) {
    const p = this.set.prop(kind, at, yaw, spin);
    if (!this.world && this.s.elapsed > 0.5 && this.sees(at, 150)) p.grow();
    return p;
  }
  send(p: Person, at: XZ, pose: Anim = 'idle', face?: XZ, pace = 6, exact = false) {
    const look = face ?? this.here;
    if (dist(p.at, at) < (exact ? 0.6 : 1.2)) { p.stand(pose, look); return; }
    if (dist(p.at, at) > 40 && !this.sees(p.at)) {
      const q = this.sees(at) ? offstage(this.ctx, this.s.sites, at, [10, 16, 24]) : at;
      if (q) { p.place(q, kit.yawTo(q, q === at ? look : at)); if (q === at) { p.stand(pose, look); return; } }
    }
    p.walk(at, pace, () => p.stand(pose, look), exact);
  }
  enter(c: Char, at: XZ, pose: Anim = 'idle', face?: XZ): Person {
    const known = this.get(c) ?? [...this.set.leaving].find((q) => q.who.name === cast(c).name);
    const q = !known && this.sees(at) ? (this.world ? this.world.wings(at) : offstage(this.ctx, this.s.sites, at)) ?? awayFrom(this.ctx, this.s.sites, at) : null;
    const p = this.cast(c, q ?? at, pose, face);
    if (q) p.walk(at, 5.5, () => p.stand(pose, face ?? this.here));
    return p;
  }
  load(kind: PropKind | null, v: Vehicle | null | undefined = this.car) {
    if (!v?.object) return;
    const ease = this.s.elapsed > 0.5 && this.sees(pos(v));
    for (const o of v.object.children.filter((q) => q.name === 'story-load')) {
      o.name = '';
      if (this.world) { this.world.unload(o, v); continue; }
      if (!ease) { o.removeFromParent(); continue; }
      const k0 = o.scale.x; let t = 0;
      this.set.movers.add((dt) => { o.scale.setScalar(Math.max(0.01, k0 * (1 - (t += dt / 0.35)))); if (t < 1) return; o.removeFromParent(); return false; });
      this.s.cleanup(() => o.removeFromParent());
    }
    if (!kind) return;
    const bed = v.kind === 'pickup', z = v.size.z * (bed ? 0.3 : 0.08), size = bed ? 1.1 : 0.8;
    const o = this.mount(kind, v, 'story-load', 0, z, size);
    if (this.world) { this.world.load(o, v); return; }
    if (ease) { let t = 0; o.scale.setScalar(0.01); this.set.movers.add((dt) => { const k = clamp(t += dt / 0.45, 0, 1); o.scale.setScalar(Math.max(0.01, size * back(k))); return k < 1; }); }
  }
  mount(kind: PropKind, v: Vehicle, name: string, x: number, z: number, size = 0.8) {
    const o = makeProp(kind);
    o.name = name;
    o.scale.setScalar(size);
    o.position.set(x, v.kind === 'pickup' ? v.size.y * 0.5 : roofOf(v, z) - 0.03, z);
    v.object.add(o);
    if (!this.world?.owns(v)) this.s.cleanup(() => o.removeFromParent());
    return o;
  }

  follow(c: Char | Person, i = 0, goal?: () => XZ, alone = i === 0) {
    const p = c instanceof Person ? c : this.get(c);
    if (!p?.visible) return p;
    if (p.escort && p.escort.rank === i) { p.escort.goal = goal; return p; }
    p.accompany(new Escort(this.ctx, this.s.sites, (a, b) => { const s = this.s.sites; return toPath(dist(a, b) < 120 && s.clearLine(a, b) && !s.fenced(a, b) ? [a, b] : [a, ...this.set.crowd.route(a, b), b], 2); }, i, p.at, this.here, goal, alone));
    return p;
  }
  beside(p: XZ, i = 0, r = 2.4, from = this.here): XZ { return this.s.sites.nearby(p, r, r + 1.5, kit.yawTo(p, from) + 1.6 + i * 2.1); }

  door(v: Vehicle, toward: XZ, i = 0): XZ {
    const [fx, fz] = yawForward(v.yaw), c = pos(v), side = (toward[0] - c[0]) * -fz + (toward[1] - c[1]) * fx >= 0 ? 1 : -1;
    const o = (v.size.x / 2 + 0.9) * side, b = -i * 1.1;
    const q: XZ = [c[0] - fz * o + fx * b, c[1] + fx * o + fz * b];
    return this.s.sites.blocked(q) ? [c[0] + fz * o, c[1] - fx * o] : q;
  }
  private boarding = new Map<string, { p: Person; t: number; show: boolean; late: number }>();
  seat(c: Char) {
    const v = this.car;
    if (!v) return;
    const known = this.get(c), p = known ?? this.cast(c, this.door(v, this.here));
    this.boarding.delete(p.who.name);
    if (p.seat?.car === v) return;
    const n = [...this.set.people.values()].filter((q) => q.seat?.car === v).length;
    p.board(v, Math.min(2, n), !!known && this.s.elapsed > 1);
    this.sound('car_door', 0.7, pos(v));
  }
  board(c: Char, show = false) {
    const v = this.car, p = this.get(c);
    if (!v) return;
    if (!p || !p.visible || (dist(p.at, pos(v)) > 40 && !this.sees(p.at))) { if (!p?.seat) this.seat(c); return; }
    if (this.boarding.has(p.who.name) || (!show && hopIn(this, v, p))) return;
    const b = { p, t: 0, show, late: 5 + Math.max(0, dist(p.at, pos(v)) - 8) / 5 };
    this.boarding.set(p.who.name, b);
    if (show) {
      const [fx, fz] = yawForward(v.yaw), o = pos(v), kerb = this.door(v, [o[0] - fz * 4, o[1] + fx * 4]);
      const climb = () => {
        const n = Math.min(2, [...this.set.people.values()].filter((q) => q.seat?.car === v || q.climbing === v).length);
        if (!p.climbIn(v, n, (ok) => { if (!ok && this.boarding.get(p.who.name) === b) this.seat(c); })) p.walk(toPath([p.at, ...this.wayTo(p, v, n * 0.5)], 2), 6, () => this.seat(c));
      };
      const d = dist(p.at, kerb);
      if (d > 9) p.walk([kerb[0] + ((p.at[0] - kerb[0]) / d) * 4, kerb[1] + ((p.at[1] - kerb[1]) / d) * 4], 7, climb); else climb();
      return;
    }
    p.walk(dist(p.at, pos(v)) < 25 ? toPath([p.at, ...this.wayTo(p, v, this.boarding.size * 0.5)], 2) : this.door(v, p.at), 6, () => this.seat(c));
  }
  private wayTo(p: Person, v: Vehicle, i = 0): XZ[] { const way = p.wayIn(v); return way && !this.s.sites.blocked(way[way.length - 1]) ? way : [this.door(v, p.at, i)]; }
  private usher(dt: number) {
    const v = this.car;
    if (!v || !this.boarding.size) return;
    if (this.driving && dt > 0 && [...this.boarding.values()].some((b) => !b.show && b.t < 1.4 && dist(b.p.at, pos(v)) < 12)) this.brake(v, dt);
    for (const b of this.boarding.values()) {
      const p = b.p, d = dist(p.at, pos(v));
      b.t += dt;
      if (b.show) {
        if (p.seat) { this.boarding.delete(p.who.name); if (p.inDoorway) { this.sound('car_door_open', 0.6, pos(v)); this.after(0.9, () => this.sound('car_door', 0.7, pos(v))); } else this.sound('car_door', 0.7, pos(v)); }
        else if (b.t > b.late) this.seat(p.who);
        else if (!p.climbing && p.mode !== 'walk') this.seat(p.who);
        continue;
      }
      if (d < v.size.z / 2 + 0.6 || (!this.sees(p.at) && (b.t > 1.5 || d > 12)) || b.t > 8 && d < 10) this.seat(p.who);
      else if (Math.abs(v.speed) > 6) { if (p.mode === 'walk') p.stand('idle'); }
      else if (p.mode !== 'walk') p.walk(d < 40 ? toPath([p.at, ...this.wayTo(p, v)], 2) : this.door(v, p.at), 8, () => this.seat(p.who));
    }
  }
  get awaiting() { return awaiting(this); }
  get passengers() { return [...this.set.people.values()].filter((q) => q.seat); }
  unload() {
    for (const b of this.boarding.values()) b.p.stand('idle');
    this.boarding.clear(); callOff(this);
    const people = this.passengers;
    people.forEach((p, i) => {
      const v = p.seat?.car;
      if (!v) return;
      const me = this.here, [fx, fz] = yawForward(v.yaw), c = pos(v);
      const own = p.wayOut, at = own && !this.s.sites.blocked(own) && dist(own, me) > 0.9 ? own : this.door(v, [c[0] - fz * 3, c[1] + fx * 3], i);
      p.alight(at, kit.yawTo(at, me));
      this.sound('car_door', 0.6, at);
    });
  }

  spawn(r: Ride, at: XZ, yaw: number, o: SpawnOpts = {}) {
    if (this.world) return this.world.car(r, at, yaw, o);
    const [fx, fz] = yawForward(yaw), vs = this.ctx.services.vehicles;
    if (this.s.elapsed < 0.5 || !this.sees(at, 200)) this.ctx.services.traffic?.clear?.(at[0], at[1], 12);
    const q = [0, 7, -7, 13, -13].map((k): XZ => [at[0] + fx * k, at[1] + fz * k]).find((k) => !vs?.near(k[0], k[1], 4.5).length) ?? at;
    return this.s.spawn(r.kind, q, yaw, { color: r.color, driver: 'none', room: r.room, ...o });
  }
  lend(at: Stop, r: Ride = GERALD) {
    if (this.car && this.ctx.services.vehicles.all.includes(this.car) && this.car !== this.P.vehicle) this.drop();
    this.carName = r.name;
    this.car = this.spawn(r, at.lane, at.yaw);
    if (this.car) { this.car.indicator = 'hazard'; this.protect(this.car); }
    if (this.car && r === GERALD && this.recall('fund') === 1) this.mount('pennant', this.car, 'story-trim', 0.5, this.car.size.z * 0.2, 0.8);
    this.ticket?.();
    const c = this.car;
    if (c) this.ticket = this.s.marker({ id: 'story-car', at: () => pos(c), kind: 'car', label: r.name });
    return c;
  }
  private protect(v: Vehicle) {
    const vs = this.ctx.services.vehicles;
    if (!attempt(() => (vs.setDamageRules?.(v, { floor: 60 }), true))) return;
    this.s.cleanup(() => attempt(() => { if (vs.all.includes(v)) vs.setDamageRules?.(v, null); }));
  }
  private drop() { for (const p of this.passengers) this.exit(p.who); if (this.car) this.scrap(this.car); this.car = null; }
  private scrap(v: Vehicle, now = false) { if (this.world) this.world.free(v, now); else this.ctx.services.vehicles.remove(v); }
  adoptCar() {
    const v = this.s.car;
    if (v && v !== this.car && CARLIKE(v.kind) && (!this.car || !this.ctx.services.vehicles.all.includes(this.car)) && mayAdopt(v)) { this.car = v; this.carName = 'your car'; this.ticket?.(); }
    else if (!partAllowed('drive:adopt-car') && (!this.car || !this.ctx.services.vehicles.all.includes(this.car))) relend(this);
  }
  private seatOwner(r: Ride, v: Vehicle) {
    const o = r.owner ?? (r === CHIP_CAR ? 'chip' : undefined), C = this.ctx.services.characters;
    if (o) C?.setDriver?.(v, this.get(o)?.look ?? dress(cast(o), C));
    else if (r !== GERALD) C?.setDriver?.(v, castAs({ seed: v.id * 7919, outfit: 'casual', backpack: false }, { role: 'driver' }));
  }
  driver(r: Ride, path: Path, s = 0): Driver | null {
    const c = path.sample(s), yaw = Math.atan2(-c.dx, -c.dz);
    if (!this.world && (this.s.elapsed < 0.5 || !this.sees(c.at, 200))) this.ctx.services.traffic?.clear?.(c.at[0], c.at[1], 25);
    const v = this.world ? this.world.car(r, c.at, yaw, { driver: 'ai', kinematic: true, enterable: false }, true) : this.s.spawn(r.kind, c.at, yaw, { color: r.color, driver: 'ai', kinematic: true, enterable: false });
    if (!v) return null;
    this.seatOwner(r, v);
    const d = new Driver(this.ctx, v, path, s);
    this.drivers.push(d);
    return d;
  }
  shadow(r: Ride, at: Stop): Follower | null {
    const v = this.spawn(r, at.lane, at.yaw, { driver: 'ai', kinematic: true, enterable: false });
    if (!v) return null;
    this.seatOwner(r, v);
    const f = new Follower(this.ctx, this.s.sites, v, () => this.s.here);
    this.followers.push(f);
    return f;
  }
  parkFollowers(gone = false) { for (const f of this.followers) { f.stop(); if (gone) this.scrap(f.car); } this.followers = []; }
  dismiss(d: Driver) { d.park(); this.drivers = this.drivers.filter((q) => q !== d); this.scrap(d.car); if (this.s.data.leader === d) this.s.data.leader = undefined; }

  route(a: XZ, b: XZ): Path {
    let r: XZ[] = [];
    try { r = this.ctx.services.world?.route(a, b, 'drive') ?? []; } catch { r = []; }
    if (r.length < 2) r = this.s.sites.graph('legal').route(a, b)?.points.map((q) => q.at) ?? [];
    if (r.length > 1 && dist(r[r.length - 1], b) > 3) r = [...r, b];
    return toPath(r.length > 1 ? r : [a, b]);
  }
  walkRoute(a: XZ, b: XZ): Path { if (this.set.crowd.way) return this.set.crowd.way(a, b, 120); const s = this.s.sites; return dist(a, b) < 120 && s.clearLine(a, b) && !s.fenced(a, b) ? toPath([a, b], 2) : toPath([a, ...this.set.crowd.route(a, b), b], 2); }

  brake(v: Vehicle, dt: number) {
    const b = v.body;
    if (b?.isValid() && b.isDynamic() && Math.abs(v.speed) > 0.5) {
      const u = b.linvel(), sp = Math.hypot(u.x, u.z), k = Math.max(0, sp - 12 * dt) / (sp || 1);
      b.setLinvel({ x: u.x * k, y: u.y, z: u.z * k }, true);
    } else this.s.hold(v);
  }

  tick(dt: number) {
    this.prev = this.last; this.last = this.s.here;
    this.talk(dt);
    calmProgress(this);
    this.world?.tick(dt);
    if (this.timers.length) for (const t of [...this.timers]) if ((t.t -= dt) <= 0) { this.timers.splice(this.timers.indexOf(t), 1); t.fn(); }
    if (this.car) {
      if (!this.ctx.services.vehicles.all.includes(this.car)) { this.boarding.clear(); for (const p of this.passengers) this.exit(p.who); this.car = null; this.ticket?.(); }
      else if (this.car.health < 60) this.car.health = 60;
    }
    if (this.driving) {
      if (this.car!.speed > 24) this.react('fast');
      else if (drifting(this.car!) > 0.6) this.react('drift');
    }
    this.usher(dt);
    this.shot?.move?.(dt);
    for (const d of this.drivers) {
      d.update(dt);
      if (d.leaving && this.d(d.at) > 120 && !this.sees(d.at, 320)) {
        this.drivers = this.drivers.filter((q) => q !== d); d.park();
        this.scrap(d.car, true);
      }
    }
    for (const f of this.followers) f.update(dt);
    this.set.update(dt, this.here);
  }
  draw(fx: Markers) {
    for (const b of this.bursts) fx.burst(b[0], this.set.crowd.height(b), b[1], this.s.color);
    this.bursts.length = 0;
  }
}
