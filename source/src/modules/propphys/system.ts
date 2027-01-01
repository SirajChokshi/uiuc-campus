import { Quaternion, Vector3, type Object3D } from 'three';
import type { Events } from '../../core/events.ts';
import { GROUP, RAPIER, groups, type Physics, type V3 } from '../../core/physics.ts';
import type { GameEvents, Quality } from '../../core/types.ts';
import type { Vehicle } from '../vehicles/api.ts';
import type { PlacedProp, Pose, ProfileFor, Prop, PropEvent, PropHit, PropOutcome, PropProfile, PropPhysService, PropQuery, PropStats } from './api.ts';
import { describe, measure, type Breakable, type Breakables } from './bridge.ts';
import { meet, meeting, type Hull } from './contact.ts';
import { Lean } from './nport1/lean.ts';
import { again, bounceOf, clamp, decide, hopLimit, launch, leanFor, rideable, strength, type Launch } from './model.ts';
import { RISE, Resting, bulky } from './move-green/resting.ts';
import { eachCar } from './move-green/traffic.ts';
import { fallOf, isStreetLamp, shaft } from './nport1/streetlamp.ts';
import { fallbackProfile, sound, yielding } from './profiles.ts';

export const DEBRIS = 1 << 10;
const LIES = groups(DEBRIS, GROUP.ground | GROUP.static | DEBRIS), GHOST = groups(DEBRIS, 0);
const PROBE = groups(GROUP.all, GROUP.static);

export const BUDGET: Record<Quality, [awake: number, down: number]> = { low: [6, 14], medium: [10, 20], high: [14, 28], ultra: [18, 36] };
export const REST = 25, NEAR = 40, FAR = 210;
const KEPT = 0.5, KEPT_FAR = 320;
const CALM = 0.5, LONGEST = 7, FLAT = 1.42, OVERRUN = 0.42;

type Reason = GameEvents['propphys:restore']['reason'];

export interface Host {
  physics: Physics;
  events: Events;
  rng: () => number;
  quality: Quality;
  driven(): Vehicle | null;
  vehicles(): readonly Vehicle[];
  focus(): { x: number; y: number; z: number };
  seen(x: number, y: number, z: number): boolean;
  ground(x: number, z: number, near: number): number;
  goal?(): readonly [number, number] | null;
}

interface Thing extends Prop {
  key: string; id: string; kind: string; source: string; model?: string; profile: PropProfile;
  size: V3; home: Pose; pose: Pose; velocity: V3;
  down: boolean; outcome: PropOutcome; held: boolean; asleep: boolean;
  body: RAPIER.RigidBody | null; view: Object3D | null;
  mid: V3;
  yaw: number; panel: boolean; query: PropQuery;
  world: Breakable;
  col: RAPIER.Collider | null; by?: Vehicle; player: boolean;
  com: V3; r: number; top: number; idle: number; moving: number; calm: number; hitAt: number; knockAt: number;
  pv: V3; toppled: boolean; lean: number; goal: number; flat: number; turn: number; swing: number; bx: number; bz: number;
  stuck: number; pinned: number; escape: number; shattered: boolean; energy: number; floor: number; sampled: number;
}

interface Striker extends Hull { v?: Vehicle; mass: number; bike: boolean; player: boolean; speed: number; contact: number }

const poseAt = (x: number, y: number, z: number, yaw: number): Pose => ({ x, y, z, qx: 0, qy: Math.sin(yaw / 2), qz: 0, qw: Math.cos(yaw / 2) });
const copy = (a: V3, b: V3) => { a.x = b.x; a.y = b.y; a.z = b.z; return a; };
const vec = (): V3 => ({ x: 0, y: 0, z: 0 });
const upOf = (p: Pose) => 1 - 2 * (p.qx * p.qx + p.qz * p.qz);
const tearAt = (p: PropProfile) => (p.bands?.length ? (p.bands.find((b) => b.outcome !== 'bend' && b.outcome !== 'topple')?.energy ?? Infinity) : (p.snapAt ?? p.threshold * 6)) * 0.7;
const isBike = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';

const A = new Vector3(), B = new Vector3(), Q = new Quaternion(), Q2 = new Quaternion(), tv = vec();
const hullOf = (): Striker => ({ x: 0, y: 0, z: 0, fx: 0, fz: -1, hw: 0, hl: 0, top: 0, vx: 0, vz: 0, mass: 1400, bike: false, player: false, speed: 0, contact: 0.55 });
const M = meeting();

function carry(p: Pose, o: V3, out: V3) {
  A.set(o.x, o.y, o.z).applyQuaternion(Q.set(p.qx, p.qy, p.qz, p.qw));
  out.x = p.x + A.x; out.y = p.y + A.y; out.z = p.z + A.z;
  return out;
}

export class PropPhys implements PropPhysService {
  active = false;
  private host: Host;
  private ph: Physics;
  private set: Breakables | null = null;
  private known = new WeakMap<Breakable, Thing>();
  private placed = new Set<Thing>();
  private count = 0;
  private profiles: ProfileFor | null = null;
  private list: Thing[] = [];
  private guards: { x: number; z: number; r: number }[] = [];
  private keeps: { x: number; z: number; r: number }[] = [];
  private clock = 0; private sweepAt = 0; private hooked = false; private spent = 0; private ms = 0;
  private knocks = 0; private restored = 0;
  private boxes = new Map<number, RAPIER.Cuboid>();
  private main = hullOf(); private free = hullOf();
  private most: number; private crowd: number;
  private chainAt = 0;
  private resting: Resting; private other = hullOf();

  constructor(host: Host) {
    this.host = host; this.ph = host.physics; this.resting = new Resting(host.physics);
    [this.most, this.crowd] = BUDGET[host.quality] ?? BUDGET.high;
  }

  get loose(): readonly Prop[] { return this.list; }

  start(set?: Breakables | null) {
    if (!set || typeof set.knock !== 'function' || typeof set.of !== 'function') return;
    this.set = set; set.auto = false; set.meets = this.meets; this.active = true;
    (set as Breakables & { leans?: Lean['step'] }).leans = new Lean(this.ph, set, { profile: (b) => this.of(b)?.profile, push: this.lean }).step;
  }
  private hook(on: boolean) {
    if (on === this.hooked) return;
    this.hooked = on;
    if (on) { this.ph.beforeStep.add(this.before); this.ph.afterStep.add(this.after); return; }
    this.ph.beforeStep.delete(this.before); this.ph.afterStep.delete(this.after);
    this.clock += 1; this.ms = this.spent = 0;
  }

  profile(q: PropQuery): PropProfile {
    if (!this.profiles) return fallbackProfile(q);
    let p: PropProfile | null | undefined;
    try { p = this.profiles(q); } catch (e) { console.warn('propphys profile', e); }
    return p ? sound(p, q) : fallbackProfile(q);
  }
  setProfiles(fn: ProfileFor | null) {
    this.profiles = fn;
    this.known = new WeakMap();
    for (const t of this.list) this.known.set(t.world, t);
    for (const t of this.placed) this.known.set(t.world, t);
  }

  private thing(world: Breakable, key: string, q: PropQuery, x: number, y: number, z: number, yaw: number, size: V3, mid: V3, profile: PropProfile): Thing {
    const home = poseAt(x, y, z, yaw);
    const t: Thing = {
      key, id: q.id, kind: q.kind, source: q.source, model: q.model, profile, size, home, pose: { ...home }, velocity: vec(),
      down: false, outcome: 'hold', held: false, asleep: false, body: null, view: null, mid, yaw, panel: !!q.panel, query: q, world,
      col: null, player: false, com: vec(), r: 0.3, top: 1, idle: 0, moving: 0, calm: 0, hitAt: -9, knockAt: -9,
      pv: vec(), toppled: false, lean: 0, goal: 0, flat: FLAT, turn: 0, swing: 0, bx: 0, bz: 0, stuck: 0, pinned: 0, escape: 0, shattered: false, energy: 0, floor: 0, sampled: 0,
    };
    carry(home, mid, t.com);
    return t;
  }

  private of(b: Breakable | undefined): Thing | undefined {
    if (!b || !this.set) return undefined;
    let t = this.known.get(b);
    if (t) return t;
    const d = describe(this.set, b), yaw = d.yaw, e = measure(d.colliders, b.x, b.y, b.z, yaw) ?? { x: 0, z: 0, w: 0.5, h: b.post ? 2.4 : 1, d: 0.5 };
    const size = { x: e.w, y: e.h, z: e.d };
    const q: PropQuery = { source: 'world', id: b.id, kind: b.kind, model: d.model, material: b.material, mass: b.mass, post: b.post, panel: b.panel, size: d.colliders.length ? { ...size } : undefined, tags: d.tags, low: d.low, mapped: d.mapped };
    t = this.thing(b, `world:${b.key ?? b.id}`, q, b.x, b.y, b.z, yaw, size, { x: e.x, y: e.h / 2, z: e.z }, yielding(this.profile(q), q, b.mass));
    this.known.set(b, t); this.count++;
    return t;
  }

  add(source: string, p: PlacedProp) {
    const set = this.set;
    if (!set?.lend || !p.collider.isValid()) return null;
    const { x, y, z, yaw, collider } = p, size = { x: p.size.x, y: p.size.y, z: p.size.z };
    const q: PropQuery = { source, id: p.id, kind: p.kind, model: p.model, size: { ...size }, drawn: true };
    const profile = this.profile(q);
    if (profile.fixing === 'solid') return null;
    const e = measure([collider], x, y, z, yaw), mid = { x: e?.x ?? 0, y: size.y / 2, z: e?.z ?? 0 }, key = `${source}:${p.id}`;
    const material = profile.material === 'rubber' || profile.material === 'glass' ? 'plastic' : profile.material;
    const lent = set.lend({ id: p.id, kind: p.kind, material, mass: clamp(profile.mass, 25, 190), post: false, x, y, z, yaw, collider, hull: { ...mid, w: size.x, h: size.y, d: size.z }, take: () => p.take() });
    const t = this.thing(lent.prop, key, q, x, y, z, yaw, size, mid, profile);
    this.known.set(lent.prop, t); this.placed.add(t);
    return () => {
      if (!this.placed.delete(t)) return;
      if (t.down) this.back(t, 'withdrawn');
      lent.withdraw();
    };
  }

  protect(x: number, z: number, r: number) {
    const g = { x, z, r };
    this.guards.push(g);
    for (const t of [...this.list]) if (Math.hypot(t.home.x - x, t.home.z - z) < r && this.clearAt(t) && !this.inView(t)) this.back(t, 'asked');
    return () => { const i = this.guards.indexOf(g); if (i >= 0) this.guards.splice(i, 1); };
  }
  private guarded(t: Thing) {
    for (const g of this.guards) if (Math.hypot(t.home.x - g.x, t.home.z - g.z) < g.r) return true;
    return false;
  }
  keep(x: number, z: number, r: number) {
    const k = { x, z, r };
    this.keeps.push(k);
    return () => { const i = this.keeps.indexOf(k); if (i >= 0) this.keeps.splice(i, 1); };
  }
  private kept(t: Thing) {
    for (const k of this.keeps) if (Math.hypot(t.home.x - k.x, t.home.z - k.z) < k.r) return !this.guarded(t);
    return false;
  }
  private wanted(t: Thing) {
    const g = this.host.goal?.();
    return this.guarded(t) || (!!g && Math.hypot(t.home.x - g[0], t.home.z - g[1]) < 15);
  }

  near(x: number, z: number, r: number): Prop[] {
    const out = new Set<Thing>();
    for (const b of this.set?.near(x, z, r) ?? []) { const t = this.of(b); if (t) out.add(t); }
    for (const t of this.list) if (Math.hypot(t.home.x - x, t.home.z - z) <= r) out.add(t);
    return [...out];
  }

  stats(): PropStats {
    const awake = this.awake();
    return { active: this.active, tracked: this.count, down: this.list.length, awake, knocks: this.knocks, restored: this.restored, ms: this.ms, profiles: this.profiles ? 'custom' : 'builtin' };
  }


  private fill(s: Striker, v: Vehicle) {
    const b = v.body;
    if (!b || !b.isValid() || !b.isDynamic()) return false;
    const l = b.linvel(tv);
    s.vx = l.x; s.vz = l.z; s.speed = Math.hypot(l.x, l.z);
    const p = b.translation(tv);
    s.x = p.x; s.y = p.y; s.z = p.z;
    A.set(0, 0, -1).applyQuaternion(b.rotation(Q));
    const n = Math.hypot(A.x, A.z) || 1;
    s.fx = A.x / n; s.fz = A.z / n;
    s.v = v; s.bike = isBike(v); s.player = v.driver === 'player';
    s.hw = s.bike ? 0.32 : v.size.x / 2; s.hl = v.size.z / 2; s.top = v.size.y;
    s.mass = s.bike ? clamp(b.mass(), 90, 140) : Math.max(500, b.mass() || 1400);
    s.contact = s.bike ? 0.45 : 0.55;
    return true;
  }

  private box(hx: number, hz: number) {
    const i = Math.ceil(hx * 20), j = Math.ceil(hz * 10), k = i * 10000 + j;
    let c = this.boxes.get(k);
    if (!c) { if (this.boxes.size > 96) this.boxes.clear(); this.boxes.set(k, (c = new RAPIER.Cuboid(i / 20, 0.5, j / 10))); }
    return c;
  }

  private before = (dt: number) => {
    this.clock += dt;
    const t0 = performance.now(), me = this.host.driven();
    if (me && this.fill(this.main, me)) for (let i = 0; i < this.list.length; i++) this.push(this.list[i], this.main, dt);
    eachCar(this.host.vehicles(), me, this.host.focus(), this.list, this.other, this.fillOther, this.pushAll, dt);
    for (let i = 0; i < this.list.length; i++) this.step(this.list[i], dt);
    this.spent += performance.now() - t0;
  };
  private fillOther = (s: Striker, v: Vehicle) => this.fill(s, v);
  private pushAll = (s: Striker, dt: number) => { for (let i = 0; i < this.list.length; i++) this.push(this.list[i], s, dt); };
  private after = (dt: number) => {
    const t0 = performance.now();
    for (let i = 0; i < this.list.length; i++) this.settle(this.list[i], dt);
    this.spent += performance.now() - t0;
  };

  private meets = (found: readonly Breakable[], v: Vehicle) => {
    const s = this.main;
    if (!this.fill(s, v) || s.speed < 0.5) return;
    const t0 = performance.now(), dx = s.vx / s.speed, dz = s.vz / s.speed;
    for (let i = 0; i < found.length; i++) {
      const t = this.of(found[i])!;
      if (t.down || (t.com.x - s.x) * dx + (t.com.z - s.z) * dz < -this.halfAlong(t, dx, dz)) continue;
      if (i > 0) { const l = v.body!.linvel(tv), now = Math.hypot(l.x, l.z); if (now > 0.1) { s.vx = l.x; s.vz = l.z; s.speed = now; } }
      this.strikeWith(t, s, false);
    }
    if (this.hooked) this.spent += performance.now() - t0;
  };

  private lean = (b: Breakable, v: Vehicle, dx: number, dz: number, speed: number) => {
    const t = this.of(b), s = this.main;
    if (!t || t.down || !this.fill(s, v)) return;
    s.vx = dx * speed; s.vz = dz * speed; s.speed = speed;
    this.strikeWith(t, s, false);
  };

  private halfAlong(t: Thing, dx: number, dz: number) {
    const c = Math.cos(t.yaw), n = Math.sin(t.yaw), lx = dx * c - dz * n, lz = dx * n + dz * c;
    return (Math.abs(lx) * t.size.x + Math.abs(lz) * t.size.z) / 2;
  }

  strike(p: Prop, hit: { vx: number; vz: number; mass?: number; vehicle?: Vehicle }): PropOutcome {
    const t = p as Thing, sp = Math.hypot(hit.vx, hit.vz);
    if (!t?.query || !(sp > 0.01)) return 'hold';
    const s = this.free, dx = hit.vx / sp, dz = hit.vz / sp, v = hit.vehicle;
    Object.assign(s, { v, vx: hit.vx, vz: hit.vz, speed: sp, fx: dx, fz: dz, hw: v ? v.size.x / 2 : 0.9, hl: v ? v.size.z / 2 : 1, top: v?.size.y ?? 1.5,
      mass: hit.mass ?? 1400, bike: !!v && isBike(v), player: !!v && v.driver === 'player', contact: 0.55 });
    s.x = t.com.x - dx * (s.hl + 0.3); s.y = t.home.y; s.z = t.com.z - dz * (s.hl + 0.3);
    return this.strikeWith(t, s, true);
  }

  private event(t: Thing, energy: number, at: V3, dx: number, dz: number): PropEvent {
    const p = t.profile;
    return { prop: t, material: p.material, family: p.family, mass: p.mass, energy, intensity: strength(energy), pose: { ...t.pose }, velocity: { ...t.velocity },
      size: { ...t.size }, at: { x: at.x, y: at.y, z: at.z }, dir: { x: dx, y: 0, z: dz }, vehicle: t.by, player: t.player };
  }
  private emit<K extends keyof GameEvents>(k: K, e: GameEvents[K]) {
    try { this.host.events.emit(k, e); } catch (err) { console.warn(`propphys: ${k}`, err); }
  }

  private contactPoint(t: Thing, s: Striker): V3 {
    meet(s, t.com.x, t.com.z, 99, 0, M);
    return { x: M.px, y: Math.min(t.home.y + t.size.y, Math.max(t.home.y + 0.1, s.y + s.contact)), z: M.pz };
  }

  private strikeWith(t: Thing, s: Striker, asked: boolean): PropOutcome {
    if (t.down) return t.held && !t.shattered ? this.rebend(t, s) : this.repush(t, s);
    const p = t.profile, dx = s.vx / s.speed, dz = s.vz / s.speed, half = this.halfAlong(t, dx, dz);
    const d = decide(p, s.speed, s.mass, s.bike, half, t.size.y, s.contact);
    if (d.outcome !== 'hold' && !asked && this.guarded(t)) d.outcome = 'hold';
    const side = clamp(((t.com.x - s.x) * -dz + (t.com.z - s.z) * dx) / s.hw, -1, 1);
    const report = (outcome: PropOutcome) => {
      const at = this.contactPoint(t, s);
      const e: PropHit = { ...this.event(t, d.energy, at, dx, dz), vehicle: s.v, player: s.player, outcome, speed: s.speed, striker: s.mass, again: false, bike: s.bike, band: outcome === 'hold' ? undefined : d.band, absorbed: outcome === 'hold' ? 0 : d.absorbed, jolt: 0, damage: 0 };
      this.emit('propphys:hit', e);
      return at;
    };
    if (d.outcome !== 'hold' && !this.loosen(t, s, side)) d.outcome = 'hold';
    if (d.outcome === 'hold') {
      if (asked) report('hold');
      return 'hold';
    }
    t.outcome = d.outcome; t.by = s.v; t.player = s.player; t.energy = d.energy;
    t.escape = Math.abs(side) > 0.08 ? Math.sign(side) : this.host.rng() < 0.5 ? -1 : 1;
    const [hx, hz] = isStreetLamp(p) ? fallOf(this.ph, t, dx, dz, t.escape) : [dx, dz];
    if (d.outcome === 'bend') this.hinge(t, hx, hz, d.flat ? FLAT : Math.min(FLAT - 0.2, leanFor(p, d.blow)), s.speed);
    else this.throw(t, launch({ outcome: d.outcome, mass: p.mass, striker: s.mass, speed: s.speed, bounce: bounceOf(p), dx, dz, side: t.escape * Math.max(d.outcome === 'shove' ? 0 : 0.13, Math.abs(side)), high: t.size.y, half, contact: s.contact, panel: t.panel, bike: s.bike, clear: s.hw + 0.4 - Math.abs(side) * s.hw }, this.host.rng));
    const at = report(d.outcome);
    const fixed = p.fixing === 'fixed';
    if (fixed || d.fractured) this.broke(t, d.outcome, d.energy, d.outcome === 'snap' || fixed ? t.home : at, dx, dz, fixed && d.outcome !== 'bend', d.fractured);
    return d.outcome;
  }

  private broke(t: Thing, outcome: PropOutcome, energy: number, at: V3, dx: number, dz: number, severed: boolean, fractured: boolean) {
    const e = { ...this.event(t, energy, at, dx, dz), outcome, severed, fractured, gush: !!t.profile.gush && t.profile.fixing === 'fixed', shatter: false };
    this.emit('propphys:break', e);
    if (e.shatter && t.down) this.shatter(t);
  }


  private loosen(t: Thing, s: Striker, side: number) {
    const p = t.profile, set = this.set!;
    if (t.world.down || !set.knock(t.world, { vx: s.vx, vz: s.vz, vehicle: s.v, side, managed: true })) return false;
    const b = t.world.body;
    if (!b?.isValid() || !b.numColliders()) { set.restore(t.world); return false; }
    t.body = b; t.col = b.collider(0); t.view = set.viewOf?.(t.world) ?? null;
    const h = t.col.halfExtents(), o = t.col.translationWrtParent();
    if (h && o) {
      copy(t.mid, o); t.size.x = h.x * 2; t.size.y = h.y * 2; t.size.z = h.z * 2;
      const wide = Math.max(t.size.x, t.size.z), deep = Math.min(t.size.x, t.size.z);
      let cut = 1;
      if (isStreetLamp(p)) shaft(t, t.col);
      if (/umbrella|parasol/.test(t.model ?? '')) cut = 0.45;
      else if (!t.panel && !isStreetLamp(p) && t.size.y > 2 && deep > 0.25 && (p.family === 'lamp' || (t.world.post && wide < 1.2))) cut = (p.family === 'lamp' ? 0.3 : 0.22) / deep;
      if (cut < 1) {
        t.size.x = Math.max(0.15, t.size.x * cut); t.size.z = Math.max(0.15, t.size.z * cut);
        t.col.setHalfExtents({ x: t.size.x / 2, y: h.y, z: t.size.z / 2 });
        if (p.family === 'lamp') { t.mid.x = t.mid.z = 0; t.col.setTranslationWrtParent(t.mid); }
      }
    }
    t.col.setMass(clamp(p.mass, 1, 400));
    b.recomputeMassPropertiesFromColliders();
    this.room();
    t.col!.setCollisionGroups(LIES); t.col!.setFriction(p.friction ?? 0.7); t.col!.setRestitution(bounceOf(p) * 0.8);
    t.body!.setLinearDamping(0.35); t.body!.setAngularDamping(0.9);
    Object.assign(t, { down: true, held: false, asleep: false, idle: 0, moving: 0, calm: 0, hitAt: this.clock, knockAt: this.clock, toppled: false, lean: 0, goal: 0, stuck: 0, pinned: 0, escape: 0, shattered: false });
    this.read(t);
    this.list.push(t); this.knocks++;
    this.hook(true);
    return true;
  }

  private room(spare?: Thing) {
    let n = 0, pick: Thing | null = null, low = Infinity;
    for (const t of this.list) {
      if (t.asleep || t === spare) continue;
      n++;
      const flying = t.held || t.moving < 0.25 || Math.abs(t.velocity.y) > 0.8;
      const score = Math.hypot(t.velocity.x, t.velocity.z) - t.moving * 2 + (flying ? 1000 : 0);
      if (score < low) { low = score; pick = t; }
    }
    if (n >= this.most && pick && (low < 900 || n >= this.most * 1.5)) this.sleep(pick, true);
  }

  private read(t: Thing) {
    const b = t.body!;
    copy(t.pose, b.translation(tv));
    b.rotation(Q);
    t.pose.qx = Q.x; t.pose.qy = Q.y; t.pose.qz = Q.z; t.pose.qw = Q.w;
    carry(t.pose, t.mid, t.com);
    const hx = t.size.x / 2, hy = t.size.y / 2, hz = t.size.z / 2;
    const ex = B.set(hx, 0, 0).applyQuaternion(Q).y, ey = B.set(0, hy, 0).applyQuaternion(Q).y, ez = B.set(0, 0, hz).applyQuaternion(Q).y;
    t.top = Math.abs(ex) + Math.abs(ey) + Math.abs(ez);
    const big = Math.max(hx, hy, hz), small = Math.min(hx, hy, hz);
    t.r = clamp(Math.sqrt(Math.max(0.01, hx * hx + hy * hy + hz * hz - t.top * t.top)) * 0.62, small * 0.9, big);
  }

  private throw(t: Thing, l: Launch) {
    const b = t.body!;
    t.velocity.x = l.vx; t.velocity.y = l.vy; t.velocity.z = l.vz;
    b.setLinvel(t.velocity, true);
    tv.x = l.wx; tv.y = l.wy; tv.z = l.wz;
    b.setAngvel(tv, true);
    b.enableCcd(Math.hypot(l.vx, l.vz) > 8);
  }

  private wake(t: Thing) {
    t.idle = 0; t.calm = 0;
    if (!t.asleep) return;
    this.room(t);
    this.resting.drop(t);
    t.asleep = false; t.moving = 0;
    t.body!.wakeUp();
    if (!t.held) { t.body!.setLinearDamping(0.35); t.body!.setAngularDamping(0.9); }
  }

  private sleep(t: Thing, forced = false) {
    if (t.shattered || !t.body) return;
    if (forced && t.held) { t.lean = t.goal; this.pose(t, true); }
    t.velocity.x = t.velocity.y = t.velocity.z = 0;
    t.body.setLinvel(t.velocity, false); t.body.setAngvel(t.velocity, false);
    t.body.sleep();
    t.asleep = true;
    this.resting.rest(t);
    if (!t.toppled) this.landed(t);
  }

  private landed(t: Thing) {
    t.toppled = true;
    const up = clamp(upOf(t.pose), -1, 1), lean = Math.acos(up);
    if (t.outcome === 'shove' || lean < 0.35) return;
    A.set(0, 1, 0).applyQuaternion(Q.set(t.pose.qx, t.pose.qy, t.pose.qz, t.pose.qw));
    const n = Math.hypot(A.x, A.z) || 1;
    this.emit('propphys:topple', { ...this.event(t, t.profile.mass * 9.81 * Math.max(0.2, t.size.y / 2) + t.energy * 0.05, t.com, A.x / n, A.z / n), outcome: t.outcome, lean });
  }


  private hinge(t: Thing, dx: number, dz: number, goal: number, speed: number) {
    if (t.panel) {
      const nx = Math.sin(t.yaw), nz = Math.cos(t.yaw), k = nx * dx + nz * dz < 0 ? -1 : 1;
      dx = nx * k; dz = nz * k;
    }
    t.held = true; t.bx = dx; t.bz = dz; t.lean = 0;
    const L = Math.max(0.6, t.size.y), drop = this.host.ground(t.home.x + dx * L, t.home.z + dz * L, t.home.y) - t.home.y;
    const lie = t.panel ? FLAT : Math.max(FLAT, Math.PI / 2 - Math.asin(Math.min(1, (t.size.y > 3.2 ? 0.16 : 0.1) / L)));
    t.flat = lie - clamp(Math.atan2(drop, L), -0.35, 0.35);
    t.goal = goal >= FLAT - 0.05 ? t.flat : Math.min(t.flat, goal);
    const tall = t.size.y > 3.2 && !t.panel;
    t.swing = tall ? clamp(speed / Math.max(1, t.mid.y * 2.5), 0.8, 3) : clamp(speed / Math.max(0.6, t.mid.y), 2.5, 10);
    if (isStreetLamp(t.profile)) t.swing = clamp(speed / Math.max(4, t.size.y), 1.4, 2.6);
    t.col!.setCollisionGroups(GHOST);
    t.body!.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
  }
  private pose(t: Thing, now = false) {
    Q2.setFromAxisAngle(A.set(t.bz, 0, -t.bx), t.lean).multiply(Q.set(0, t.home.qy, 0, t.home.qw));
    tv.x = t.home.x; tv.y = t.home.y + 0.04 + Math.min(t.size.x, t.size.z) * 0.3 * Math.sin(t.lean); tv.z = t.home.z;
    if (now) { t.body!.setTranslation(tv, true); t.body!.setRotation(Q2, true); }
    else { t.body!.setNextKinematicTranslation(tv); t.body!.setNextKinematicRotation(Q2); }
  }

  private rebend(t: Thing, s: Striker): PropOutcome {
    const p = t.profile, blow = 0.5 * s.mass * s.speed ** 2;
    if (s.bike && !rideable(p)) return 'hold';
    const dx = s.vx / s.speed, dz = s.vz / s.speed, snap = blow >= tearAt(p);
    const out: PropOutcome = snap ? 'snap' : 'bend', energy = p.threshold * 0.5 + 0.5 * p.mass * s.speed ** 2 * 0.5;
    if (this.clock - t.hitAt < 0.6 && !snap) return 'hold';
    t.hitAt = this.clock; t.by = s.v; t.player = s.player;
    this.wake(t);
    if (snap) {
      t.held = false; t.toppled = false; t.outcome = 'snap';
      t.body!.setBodyType(RAPIER.RigidBodyType.Dynamic, true); t.col!.setCollisionGroups(LIES);
      this.throw(t, launch({ outcome: 'snap', mass: p.mass, striker: s.mass, speed: s.speed, bounce: bounceOf(p), dx, dz, side: 0, high: t.size.y, half: 0.2, contact: s.contact, panel: t.panel }, this.host.rng));
    } else { t.goal = Math.min(t.flat, Math.max(t.goal, t.lean + 0.4)); t.swing = 4; t.toppled = false; }
    this.emit('propphys:hit', { ...this.event(t, energy, t.com, dx, dz), vehicle: s.v, player: s.player, outcome: out, speed: s.speed, striker: s.mass, again: true, bike: s.bike, absorbed: p.threshold * 0.4, jolt: 0, damage: 0 });
    if (snap) this.broke(t, 'snap', energy, t.home, dx, dz, true, false);
    return out;
  }


  private repush(t: Thing, s: Striker): PropOutcome {
    if (t.shattered || !(s.speed > 0.01)) return 'hold';
    meet(s, t.com.x, t.com.z, 99, 0, M);
    M.nx = s.vx / s.speed; M.nz = s.vz / s.speed;
    return this.shove(t, s, s.speed, s.vx / s.speed, s.vz / s.speed, true);
  }

  private push(t: Thing, s: Striker, dt: number) {
    if (t.shattered) return;
    const R = s.hl + t.r + 1.5;
    if (Math.abs(t.com.x - s.x) > R || Math.abs(t.com.z - s.z) > R) return;
    if (s.bike && !rideable(t.profile) && t.profile.mass > 25) return;
    if (t.com.y - t.top > s.y + s.top || t.com.y + t.top < s.y - 0.2) return;
    if (t.held) {
      if (s.bike || s.speed < 0.3 || t.lean >= t.flat - 0.02 || t.com.y + t.top < s.y + OVERRUN) return;
      if (!meet(s, t.home.x, t.home.z, 0.35, s.speed * dt * 2 + 0.2, M) && !meet(s, t.com.x, t.com.z, t.r, s.speed * dt + 0.1, M)) return;
      if (this.clock - t.hitAt > 0.8) {
        if (0.5 * s.mass * s.speed ** 2 >= tearAt(t.profile)) { this.rebend(t, s); return; }
        if (!t.panel && (s.vx * t.bx + s.vz * t.bz) / s.speed < -0.3 && t.asleep) { t.goal = 0.15; t.turn = Math.atan2(s.vz, s.vx); t.swing = 5; this.wake(t); return; }
      }
      if (t.goal < t.lean) return;
      t.goal = t.flat; t.hitAt = Math.max(t.hitAt, this.clock - 0.5);
      if ((t.home.x - s.x) * t.bx + (t.home.z - s.z) * t.bz > -s.hl) t.swing = Math.max(t.swing, t.size.y > 3.2 && !t.panel ? s.speed / t.mid.y : Math.min(14, Math.max(4, s.speed / Math.max(0.5, t.mid.y))));
      this.wake(t);
      return;
    }
    const rise = t.com.y + t.top - s.y;
    if (rise < (s.bike ? 0.25 : OVERRUN) && !(!s.bike && rise > RISE - 0.15 && t.top * 2 >= RISE && bulky(t))) return;
    const lead = s.speed * dt + 0.03;
    if (!meet(s, t.com.x, t.com.z, t.r, lead, M)) return;
    const closing = (s.vx - t.velocity.x) * M.nx + (s.vz - t.velocity.z) * M.nz;
    if (s.speed < 0.15) return;
    if ((s.vx * M.nx + s.vz * M.nz) < -0.2) return;
    t.stuck += dt * 2;
    if (closing < 0.05 && M.depth < t.r * 0.6) return;
    this.shove(t, s, Math.max(0, closing), s.vx / s.speed, s.vz / s.speed);
  }

  private shove(t: Thing, s: Striker, closing: number, dx: number, dz: number, asked = false): PropOutcome {
    const p = t.profile, gap = this.clock - t.hitAt, fresh = gap > 0.5, began = gap > 0.2, b = t.body!;
    const nx = M.nx, nz = M.nz;
    const face = nx * dx + nz * dz, across = (t.com.x - s.x) * -dz + (t.com.z - s.z) * dx;
    if (began || !t.escape) t.escape = Math.abs(across) > 0.08 ? Math.sign(across) : this.host.rng() < 0.5 ? -1 : 1;
    const off = t.escape, out = fresh && closing > 1.2 ? again(p, closing, upOf(t.pose) > 0.85, t.r, t.top * 2) : 'shove';
    t.hitAt = this.clock;
    if (s.v) { t.by = s.v; t.player = s.player; }
    this.wake(t);
    if (out !== 'shove') {
      this.throw(t, launch({ outcome: out, mass: p.mass, striker: s.mass, speed: Math.max(closing, s.speed * 0.7), bounce: bounceOf(p), dx, dz, side: off * clamp(Math.abs(across / s.hw), 0.5, 1), high: t.top * 2, half: t.r, contact: s.contact, panel: t.panel, bike: s.bike, clear: asked ? undefined : s.hw + 0.4 - Math.abs(across) }, this.host.rng));
    } else {
      const share = s.mass / (s.mass + p.mass), front = face > 0.5 || M.depth > t.r;
      const quick = clamp((s.speed - 4) / 6, 0, 1), give = share > 0.8 ? 1 : share;
      const into = Math.max(0, s.vx * nx + s.vz * nz), now = t.velocity.x * nx + t.velocity.z * nz;
      const carry = !t.panel && t.stuck < 1 + (1 - quick) * 30;
      let vx = t.velocity.x, vz = t.velocity.z, add = 0;
      if ((front && carry) || quick < 0.5) {
        add = Math.max(0, (into * 1.04 + Math.min(2.5, M.depth * 4)) * give - now);
        vx += nx * add; vz += nz * add;
      }
      if ((front || quick > 0) && !t.panel) {
        const room = Math.max(0.2, s.hw + t.r - across * off);
        const slow = s.speed * (0.1 + 0.4 * Math.abs(across / s.hw)) + Math.max(0, t.stuck - 2.5) * 0.8;
        const want = off * clamp(slow * (1 - quick) + clamp(room / 0.2, 3, 8) * quick * (front ? 1 : 0.6) + (s.bike ? 1.2 : 0), 0, 8), lat = vx * -dz + vz * dx;
        if (lat * off < Math.abs(want)) { const k = (want - lat) * (began || quick > 0.5 ? 1 : 0.35); vx -= dz * k; vz += dx * k; }
      }
      const cap = Math.max(s.speed + 4, Math.hypot(t.velocity.x, t.velocity.z)), sp = Math.hypot(vx, vz);
      if (sp > cap) { vx *= cap / sp; vz *= cap / sp; }
      t.velocity.x = vx; t.velocity.z = vz;
      b.setLinvel(t.velocity, true);
      const w = b.angvel(tv);
      tv.y = w.y + (-clamp(across / s.hw, -1, 1) * Math.min(2, closing + s.speed * 0.3) - w.y) * 0.2;
      if (upOf(t.pose) < 0.5) { const roll = (clamp(add + s.speed * 0.2, 0, 3) / Math.max(0.2, t.top)) * 0.05; tv.x += nz * roll; tv.z -= nx * roll; }
      b.setAngvel(tv, true);
      if (M.depth > t.r + 0.5 && quick < 1 && ++t.pinned > 20) {
        t.velocity.x = -dz * off * 5; t.velocity.z = dx * off * 5; t.velocity.y = 1; b.setLinvel(t.velocity, true); t.pinned = 0;
      }
    }
    if (fresh && closing > 0.6) {
      const mu = (p.mass * s.mass) / (p.mass + s.mass), energy = 0.5 * mu * closing * closing;
      this.emit('propphys:hit', { ...this.event(t, energy, { x: t.com.x - nx * t.r, y: t.com.y, z: t.com.z - nz * t.r }, dx, dz), vehicle: s.v, player: s.player, outcome: out, speed: closing, striker: s.mass, again: true, bike: s.bike, absorbed: 0, jolt: 0, damage: 0 });
      if (p.fractureAt !== undefined && out === 'fling' && energy >= p.fractureAt && t.down) this.broke(t, out, energy, t.com, dx, dz, false, true);
    }
    return out;
  }


  private step(t: Thing, dt: number) {
    if (t.asleep || t.shattered) return;
    const b = t.body!;
    if (!b.isValid()) return;
    if (t.held) {
      const left = t.goal - t.lean;
      let w = 0;
      if (left < 0) {
        t.lean = Math.max(t.goal, t.lean - t.swing * dt);
        if (t.lean <= t.goal) { const a = t.turn; this.hinge(t, Math.cos(a), Math.sin(a), FLAT, 4); t.lean = 0.1; t.swing = 6; }
      } else if (left > 0) {
        if (t.goal >= t.flat - 0.01) { t.swing = Math.min(14, t.swing + ((1.5 * 9.81 * Math.sin(t.lean + 0.2)) / Math.max(0.8, t.size.y)) * dt); w = t.swing; }
        else w = t.swing * clamp(0.3 + left * 2, 0.3, 1);
        t.lean = Math.min(t.goal, t.lean + w * dt);
      }
      t.velocity.x = t.bx * w * t.mid.y * Math.cos(t.lean); t.velocity.z = t.bz * w * t.mid.y * Math.cos(t.lean); t.velocity.y = -w * t.mid.y * Math.sin(t.lean);
      this.pose(t);
      return;
    }
    t.stuck = Math.max(0, t.stuck - dt);
    copy(t.pv, b.linvel(tv));
    const run = Math.hypot(t.pv.x, t.pv.z);
    if (run > 1 && t.moving > 0.2 && this.clock - t.hitAt > 0.1) {
      const heavy = Math.min(1, t.profile.mass / 80), down = Math.abs(t.pv.y) < 1.5 && this.grounded(t);
      const drag = down ? 5 + 6 * heavy + run * 0.6 : t.moving > 0.25 ? run * ((t.outcome === 'fling' ? 1.2 : 2.2) + heavy) : 0;
      if (drag > 0) { const k = Math.max(0, run - drag * dt) / run; t.pv.x *= k; t.pv.z *= k; b.setLinvel(t.pv, false); }
    }
    if (t.moving > LONGEST * 0.6 && this.clock - t.hitAt > 1) { b.setLinearDamping(2 + (t.moving - LONGEST * 0.6) * 2); b.setAngularDamping(4); }
    this.chain(t);
  }

  private grounded(t: Thing) {
    if ((t.sampled -= 1) < 0) { t.sampled = 6; t.floor = this.host.ground(t.com.x, t.com.z, t.com.y); }
    return t.com.y - t.top < t.floor + 0.15;
  }

  private chain(t: Thing) {
    const v = Math.hypot(t.pv.x, t.pv.z);
    if (v < 6 || this.clock < this.chainAt || t.profile.mass < 5) return;
    this.chainAt = this.clock + 0.05;
    const dx = t.pv.x / v, dz = t.pv.z / v;
    tv.x = t.com.x + dx * (t.r + 0.3); tv.y = t.com.y; tv.z = t.com.z + dz * (t.r + 0.3);
    const c = this.ph.world.intersectionWithShape(tv, { x: 0, y: 0, z: 0, w: 1 }, this.box(0.3, 0.3), undefined, PROBE);
    const hit = c ? this.of(this.set!.of(c)) : undefined;
    if (!hit || hit.down || hit.profile.fixing !== 'loose' || hit.profile.mass > t.profile.mass * 2.5 || this.guarded(hit)) return;
    const s = Object.assign(this.free, { v: undefined, x: t.com.x, y: this.host.ground(t.com.x, t.com.z, t.com.y), z: t.com.z, fx: dx, fz: dz, hw: t.r, hl: t.r, top: 1, vx: t.pv.x, vz: t.pv.z, speed: v, mass: t.profile.mass, bike: false, player: t.player, contact: 0.5 });
    if (this.strikeWith(hit, s, false) === 'hold') return;
    hit.by = t.by;
    const k = t.profile.mass / (t.profile.mass + hit.profile.mass);
    t.pv.x *= k; t.pv.z *= k;
    t.body!.setLinvel(t.pv, true);
  }

  private settle(t: Thing, dt: number) {
    if (t.shattered) return;
    const b = t.body!;
    if (!b.isValid()) return;
    if (t.asleep) { if (!t.held && !b.isSleeping()) { this.wake(t); this.read(t); } return; }
    this.read(t);
    t.moving += dt;
    if (t.held) {
      if (t.lean === t.goal) {
        if (t.goal >= t.flat - 0.01 && !t.toppled) this.impact(t, t.swing * t.mid.y * 0.7, 0, 1, 0);
        if (!t.toppled) this.landed(t);
        this.sleep(t);
      }
      return;
    }
    copy(t.velocity, b.linvel(tv));
    const ix = t.velocity.x - t.pv.x, iy = t.velocity.y - (t.pv.y - 9.81 * dt), iz = t.velocity.z - t.pv.z, jolt = Math.hypot(ix, iy, iz);
    if (jolt > 1.6 && this.clock - t.knockAt > 0.15) {
      this.impact(t, jolt, ix / jolt, iy / jolt, iz / jolt);
      if (jolt > 4 && upOf(t.pose) < 0.8 && !t.toppled && t.outcome === 'fling') this.landed(t);
    }
    const hop = Math.max(t.pv.y, hopLimit(t.profile.mass) * (t.size.y > 1.8 ? 0.6 : 1));
    if (t.velocity.y > hop) { t.velocity.y = hop; b.setLinvel(t.velocity, false); }
    if (!t.toppled && t.outcome !== 'fling' && upOf(t.pose) < 0.3) this.landed(t);
    const w = b.angvel(tv), sp = Math.hypot(t.velocity.x, t.velocity.y, t.velocity.z) + Math.hypot(w.x, w.y, w.z) * 0.3;
    t.calm = sp < 0.25 ? t.calm + dt : 0;
    if (t.moving > 0.8 && sp < 3 && this.awake() > this.most && this.grounded(t)) { this.sleep(t); return; }
    if (t.moving > 0.3 && (t.calm > CALM || b.isSleeping() || (t.moving > LONGEST && (sp < 2 || t.moving > LONGEST + 4) && this.clock - t.hitAt > 1))) this.sleep(t);
  }

  private impact(t: Thing, speed: number, nx: number, ny: number, nz: number) {
    t.knockAt = this.clock;
    const ground = ny > 0.6, h = Math.hypot(nx, nz);
    const at = { x: t.com.x - nx * t.r, y: ground ? t.com.y - t.top : t.com.y, z: t.com.z - nz * t.r };
    const slide = ground && Math.hypot(t.velocity.x, t.velocity.z) > speed * 1.5;
    this.emit('propphys:impact', { ...this.event(t, 0.5 * t.profile.mass * speed * speed, at, h > 0.2 ? -nx / h : 0, h > 0.2 ? -nz / h : 0), speed, normal: { x: nx, y: ny, z: nz }, surface: ground ? 'ground' : 'wall', slide });
  }

  shatter(p: Prop) {
    const t = p as Thing;
    if (!t.down || t.shattered || !t.body) return;
    if (!t.view) return;
    this.resting.drop(t);
    t.shattered = true; t.asleep = true; t.toppled = true;
    if (t.view) t.view.visible = false;
    t.col!.setEnabled(false); t.body.setEnabled(false);
    t.velocity.x = t.velocity.y = t.velocity.z = 0;
  }

  private awake() { let n = 0; for (const t of this.list) if (!t.asleep) n++; return n; }


  update(dt: number) {
    this.ms = this.spent; this.spent = 0;
    if (!this.list.length) return;
    const t0 = performance.now();
    for (let i = this.list.length - 1; i >= 0; i--) {
      const t = this.list[i];
      if (!t.body!.isValid() || !t.world.down) { this.back(t, 'away'); continue; }
      t.idle += dt;
    }
    this.resting.settle();
    if (this.hooked && this.clock >= this.sweepAt) {
      this.sweepAt = this.clock + 0.25;
      this.ph.beforeStep.delete(this.before); this.ph.beforeStep.add(this.before);
      this.tidy();
      if (!this.hooked) return;
    }
    this.ms += performance.now() - t0;
  }

  private inView(t: Thing) { return this.host.seen(t.home.x, t.home.y + 1, t.home.z) || (!t.shattered && this.host.seen(t.com.x, t.com.y, t.com.z)); }

  private clearAt(t: Thing) {
    const r = Math.max(t.size.x, t.size.z) / 2, f = this.host.focus();
    if (Math.hypot(f.x - t.home.x, f.z - t.home.z) < r + 1.5) return false;
    for (const v of this.host.vehicles()) {
      const p = v.position, reach = v.size.z / 2 + r + 1 + Math.abs(v.speed) * 0.5;
      if (Math.abs(p.x - t.home.x) < reach && Math.abs(p.z - t.home.z) < reach && Math.hypot(p.x - t.home.x, p.z - t.home.z) < reach) return false;
    }
    return true;
  }

  private tidy() {
    const f = this.host.focus();
    const over = this.list.length - this.crowd;
    let keep = this.keeps.length ? Math.floor(this.crowd * KEPT) : 0;
    for (let i = this.list.length - 1, n = this.list.length; i >= 0; i--) {
      const t = this.list[i];
      if (t.com.y < t.home.y - 25 || !Number.isFinite(t.com.x)) { this.back(t, 'lost'); continue; }
      const d = Math.min(Math.hypot(t.home.x - f.x, t.home.z - f.z), Math.hypot(t.com.x - f.x, t.com.z - f.z));
      if (keep > 0 && d <= KEPT_FAR && this.kept(t)) { keep--; continue; }
      if (d > FAR) { this.back(t, 'away'); continue; }
      const crowded = i < over, soon = this.wanted(t);
      const wait = soon ? 4 : crowded ? 3 : REST, near = soon || crowded ? 15 : NEAR;
      if (i < n - this.crowd * 3 && d > 60 && this.clearAt(t)) { this.back(t, 'crowded'); continue; }
      if (t.idle < wait || d < near) continue;
      if (!this.inView(t) && this.clearAt(t)) this.back(t, crowded && t.idle < REST ? 'crowded' : 'away');
    }
  }

  restore(p: Prop) { if ((p as Thing).down) this.back(p as Thing, 'asked'); }

  private back(t: Thing, reason: Reason) {
    const i = this.list.indexOf(t);
    if (i < 0) return;
    this.list.splice(i, 1);
    this.resting.drop(t);
    const from = { ...t.pose }, e = this.event(t, 0, t.home, 0, 0);
    if (t.view && t.shattered) t.view.visible = true;
    if (t.world.down) this.set!.restore(t.world);
    t.down = false; t.body = null; t.col = null; t.held = t.asleep = t.shattered = false; t.outcome = 'hold';
    Object.assign(t.pose, t.home); t.velocity.x = t.velocity.y = t.velocity.z = 0;
    carry(t.home, t.mid, t.com);
    t.view = null; t.by = undefined;
    if (!this.list.length) this.hook(false);
    this.restored++;
    this.emit('propphys:restore', { ...e, pose: { ...t.home }, velocity: vec(), intensity: 0, from, reason });
  }
}
