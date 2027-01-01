import type { Gender, ModelInfo } from '../../../characters/api.ts';
import { actorOf, castAs, recastActor } from '../../play-story/people.ts';
import { ticked } from '../../keys-story/words.ts';
import { Vector3, type Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../../core/geo.ts';
import { GROUP, type V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import { watchErrands } from '../../companions/errands.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { FxKind, FxOpts } from '../../../fx/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { errandLook } from './look.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import type { GaugePanel, PackHost, Session } from '../../packs.ts';
import { keepWalking } from '../../../pedestrians/people-pop/onward.ts';
import { letGo } from '../../nfollow/letgo.ts';
import { errandFollow, errandFree, errandHeld, errandLinger, errandPerson, errandProp, errandWalk } from '../../play-real/jobs/errands.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { bind, useSurveyor, type Bound } from '../../play-world/errands/venues.ts';
import { rngFrom } from '../../sites.ts';
import { ahead, footway, toPath } from './places.ts';
import { Props } from './props.ts';
import { Bag } from './rules.ts';

const pos = (v: V3): XZ => [v.x, v.z];
const SOLID = GROUP.static | GROUP.prop;
const probe = new Vector3();

export function inView(ctx: Ctx, p: V3) {
  const c = ctx.camera.position, d = Math.hypot(p.x - c.x, p.z - c.z);
  if (d > 85) return false;
  if (d < 8) return true;
  probe.set(p.x, p.y + 1, p.z).project(ctx.camera);
  return probe.z < 1 && Math.abs(probe.x) < 1.15 && Math.abs(probe.y) < 1.3;
}

let leaving: { a: Actor; t: number; hold: number }[] = [];
export function updateLeaving(dt: number, h: PackHost) {
  if (!leaving.length) return;
  leaving = leaving.filter((l) => {
    const at = pos(l.a.position);
    if (!h.active && errandLinger(l)) return true;
    if (h.active || ((l.t += dt) > 4 && !inView(h.ctx, l.a.position))) { l.a.remove(); return false; }
    if (l.hold === Infinity) keepWalking(l.a, dt, h.here, 1.5, h.sites);
    else if (l.t > l.hold) {
      l.hold = Infinity;
      void l.a.walkTo(h.sites.nearby(at, 25, 45, kit.yawTo(h.here, at) + (l.t % 2) - 1), { speed: 1.5 });
    }
    return true;
  });
}

const PAD = { vehicle: 'Y', horn: 'LS', back: 'LT' } as const;
const KEY = { vehicle: 'F', horn: 'H', back: 'S' } as const;
const bag = new Bag(rngFrom('errands-chatter'));
export const quipOf = (list: readonly string[]) => bag.draw(list);

export class Person {
  private st: Stage;
  name: string;
  actor: Actor | null;
  private off?: () => void;
  private heading: number;
  readonly live = { x: 0, y: 0, z: 0 };
  rest: Anim;
  private patrol?: { ends: [XZ, XZ]; i: number; speed: number; wait: number };
  gone = false;
  hold: 'none' | 'follow' | 'walk' = 'none';
  private then?: () => void;

  constructor(st: Stage, name: string, at: XZ, yaw: number, look: Appearance, anim: Anim, named: boolean, had?: Actor) {
    this.st = st; this.name = name; this.heading = yaw; this.rest = anim;
    const peds = st.s.ctx.services.pedestrians, worn = castAs(look, { name, role: look.role || 'student' }, st.s.ctx.services.characters), opts = { ...actorOf(worn, look.role), anim, greet: false, invulnerable: true, indoor: false, ...(named ? { name } : {}) };
    let a: Actor | null = had ?? null;
    recastActor(a, worn, named ? name : undefined);
    if (!a) try { a = peds?.spawnActor?.(at, yaw, opts) ?? null; } catch (e) { console.warn('[errands] actor', e); }
    this.actor = a;
    if (a) { a.play(anim); this.sync(); }
    else {
      Object.assign(this.live, st.s.ground(at));
      try { this.off = peds?.spawnNpc(this.live, yaw, opts); } catch { this.off = undefined; }
    }
  }
  private sync() { const b = this.actor?.position; if (b) { this.live.x = b.x; this.live.y = b.y; this.live.z = b.z; } }
  get body(): V3 { return this.live; }
  get at(): XZ { return [this.live.x, this.live.z]; }
  get yaw() { return this.actor?.yaw ?? this.heading; }
  get gap() { return dist(this.at, this.st.here); }

  face(p: XZ = this.st.here) { this.heading = kit.yawTo(this.at, p); this.actor?.face(p); }
  idle(anim: Anim) { this.rest = anim; this.actor?.play(anim); }
  act(anim: Anim, secs?: number) { this.actor?.play(anim, secs); }
  say(t: string) { this.actor?.say(t); }
  walk(to: XZ, speed = 1.6, then?: () => void, within?: number) {
    this.patrol = undefined;
    if (!this.actor) { then?.(); return; }
    errandWalk(this, to, speed, within);
    this.hold = 'walk'; this.then = then;
    void this.actor.walkTo(to, { speed, within });
  }
  pace(a: XZ, b: XZ, speed = 1.3) {
    if (!this.actor) return;
    [a, b] = this.st.world?.lane(this) ?? [a, b];
    errandFree(this);
    const i = dist(this.at, a) < dist(this.at, b) ? 1 : 0;
    this.patrol = { ends: [a, b], i, speed, wait: 0.5 }; this.hold = 'walk'; this.then = undefined;
    void this.actor.walkTo(this.patrol.ends[i], { speed, within: 0.6 });
  }
  follow(speed: number, gap = 1.5) {
    errandFollow(this, speed, gap);
    this.patrol = undefined; this.then = undefined; this.hold = 'follow'; this.rest = 'idle';
    const P = this.st.s.ctx.services.player;
    this.actor?.follow(() => P.position, { speed, gap, catchUp: false });
  }
  stop() { this.patrol = undefined; this.then = undefined; this.hold = 'none'; this.actor?.stop(); this.actor?.play(this.rest); }

  tick(dt: number) {
    const a = this.actor;
    if (this.gone || !a || errandHeld(this)) return;
    this.sync();
    const still = a.state === 'idle';
    const p = this.patrol;
    if (p) { if (still && (p.wait -= dt) <= 0) { p.i = 1 - p.i; p.wait = 0.5; void a.walkTo(p.ends[p.i], { speed: p.speed, within: 0.6 }); } }
    else if (this.hold === 'walk' && still) { this.hold = 'none'; a.play(this.rest); const f = this.then; this.then = undefined; f?.(); }
  }
  leave(linger: boolean, lost = false) {
    if (this.gone) return;
    this.gone = true; this.off?.();
    const a = this.actor;
    let hold = 0;
    if (!a) return;
    if (this.st.world) { this.st.world.leave(this); return; }
    if (linger && this.gap < 80) { a.stop(); a.face(this.st.here); a.play('wave'); leaving.push({ a, t: 0, hold: 3 + this.st.rng() * 2 }); }
    else if (lost && (hold = letGo(this.st.s.ctx, a, this.st.here, this.hold === 'none' ? this.rest : 'idle', inView(this.st.s.ctx, a.position), this.st.rng()))) leaving.push({ a, t: 0, hold });
    else a.remove();
  }
}

export interface Aim { mode: 'go' | 'use' | 'wait'; at: XZ; sprint?: boolean; ride?: boolean }

interface Flight { o: Object3D; from: V3; to: () => V3; t: number; len: number; arc: number; keep: boolean; size: number; then?: () => void }
interface Offer { label: () => string; where?: () => V3; radius: number; run: () => void; open: () => boolean; mounted: boolean; why?: () => string }

export const ease = (k: number) => k * k * (3 - 2 * k);

export abstract class Stage {
  s: Session;
  props: Props;
  people: Person[] = [];
  rng: () => number;
  aim: Aim = { mode: 'wait', at: [0, 0] };
  phase = '';
  private timers: { t: number; fn: () => void }[] = [];
  private flights: Flight[] = [];
  private grows: { o: Object3D; t: number; size: number; out: boolean }[] = [];
  private said = new Map<string, number>();
  private talkUntil = 0;
  private offers: Offer[] = [];
  private live?: Offer;
  private buffered = 0;
  private refused = -9;
  private warned = false;
  private used = new Set<string>();
  world?: Bound;

  constructor(s: Session) { this.s = s; this.props = new Props(s.ctx.config.quality); this.rng = s.ctx.rng(`errands.${s.activity.id}`); }

  abstract begin(): void;
  abstract update(dt: number): void;
  abstract view(fx: Markers): void;

  get P() { return this.s.ctx.services.player; }
  get here() { return this.s.here; }
  get sites() { return this.s.sites; }
  get speed() { const v = this.P.velocity; return Math.hypot(v.x, v.z); }
  get onFoot() { return this.P.mode === 'foot' && !this.s.indoors; }
  get riding() { const v = this.s.car; return !!v && (v.kind === 'bike' || v.kind === 'scooter'); }
  key(k: keyof typeof KEY) { return ticked(this.s.ctx.input, k, this.s.ctx.input.usingPad ? PAD[k] : KEY[k], k === 'vehicle' ? undefined : 'drive'); }

  start() {
    this.s.data.errand = this;
    this.s.ctx.scene.add(this.props.root);
    this.world = bind(this);
    this.s.cleanup(() => { for (const p of this.people) p.leave(false); this.world?.end(false); this.props.dispose(); this.P.character?.lookAt?.(null); });
    this.s.prompt({ label: () => this.live?.label() ?? '', at: null, enabled: () => !!(this.live = this.best()), run: () => { this.buffered = 0; this.live?.run(); } });
    this.begin();
    this.world?.begun?.();
    if (!this.world) for (const c of this.props.root.children) if (c.visible && inView(this.s.ctx, c.position)) this.appear(c);
  }
  private best() {
    let top: Offer | undefined, low = Infinity;
    for (const o of this.offers) {
      if (!o.open() || this.ready(o)) continue;
      const d = o.where ? dist(pos(o.where()), this.here) : 0;
      if (o.where && d > o.radius) continue;
      if (d >= low) continue;
      if (o.where && !(this.s.ctx.interactions.reachesSpot?.(this.P.position, o.where().x, o.where().z, o.radius, o) ?? true)) continue;
      low = d; top = o;
    }
    return top;
  }
  private ready(o: Offer) {
    if (this.onFoot) return '';
    if (o.mounted && this.riding) return Math.abs(this.s.car!.speed) < 6 && !this.s.ctx.services.vehicles.ride?.fallen ? '' : `Slow down to hand over (${this.key('back')})`;
    return this.s.car ? `Get off to do that (${this.key('vehicle')})` : 'Busy';
  }
  blocked() {
    for (const o of this.offers) {
      if (o.where && dist(pos(o.where()), this.here) > o.radius + 6) continue;
      const why = o.open() ? this.ready(o) : o.why?.() ?? '';
      if (why && why !== 'Busy') return why;
    }
    return '';
  }

  tick(dt: number) {
    if (dt <= 0) return;
    for (const p of this.people) p.tick(dt);
    const input = this.s.ctx.input;
    this.buffered -= dt;
    if (input.pressed('interact') && !input.blocked) {
      const taken = this.s.ctx.interactions.active.some((q) => q.action === 'interact');
      if (!taken && !this.live) {
        if (this.onFoot) this.buffered = 0.25;
        const why = this.onFoot || this.s.car ? this.blocked() : '';
        if (why && this.s.ctx.time - this.refused > 2.5 && this.nearOffer()) { this.refused = this.s.ctx.time; this.refuse(why); }
      }
    } else if (this.buffered > 0) {
      const o = this.best();
      if (o) { this.buffered = 0; o.run(); if (!this.s.live) return; }
    }
    this.live = undefined;
    for (const t of this.timers.slice()) if ((t.t -= dt) <= 0) { this.timers.splice(this.timers.indexOf(t), 1); t.fn(); if (!this.s.live) return; }
    for (const f of this.flights.slice()) {
      const b = f.to(), k = (f.t = Math.min(1, f.t + dt / f.len)), e = ease(k);
      f.o.position.set(f.from.x + (b.x - f.from.x) * e, f.from.y + (b.y - f.from.y) * e + Math.sin(k * Math.PI) * f.arc, f.from.z + (b.z - f.from.z) * e);
      if (!f.keep) f.o.scale.setScalar(f.size * Math.max(0.01, ease(Math.min(1, k * 4, (1 - k) * 4))));
      if (k < 1) continue;
      this.flights.splice(this.flights.indexOf(f), 1);
      if (!f.keep) f.o.removeFromParent();
      f.then?.();
    }
    for (const g of this.grows.slice()) {
      const k = (g.t = Math.min(1, g.t + dt / 0.35));
      g.o.scale.setScalar(g.size * Math.max(0.01, ease(g.out ? 1 - k : k)));
      if (k < 1) continue;
      this.grows.splice(this.grows.indexOf(g), 1);
      if (g.out) g.o.removeFromParent();
    }
    const left = this.s.time;
    if (left !== undefined && left < 20 && !this.warned) { this.warned = true; this.sound('notify', 0.9); this.rumble(0.3, 200); }
    if (left === undefined || left > 25) this.warned = false;
    this.update(dt);
  }
  private nearOffer() { return this.offers.some((o) => (o.where ? dist(pos(o.where()), this.here) <= o.radius + 1 : !!o.why?.())); }
  end(won: boolean) { if (this.world) { this.world.end(won); for (const p of this.people) if (p.actor) p.gone = true; else p.leave(false); return; } for (const p of this.people) p.leave(won, !won); }

  after(t: number, fn: () => void) { this.timers.push({ t, fn }); }

  cast(seed: number, given?: Gender, role: 'young' | 'grown' = 'young', name?: string, part?: string): Appearance {
    return errandLook(this.s.ctx.services.characters, this.used, seed, given, role, name, part, this.dressed ? (m, gender) => this.dressed(seed, gender, role, m ? [m] : []) : undefined);
  }

  private dressed(seed: number, sex: Gender, role: 'young' | 'grown', picked: ModelInfo[]): Appearance {
    const list = picked.slice()
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    const plainJob = role === 'grown' ? list.filter((m) => m.occupation !== 'casual') : list, pool = plainJob.length ? plainJob : list;
    const m = pool[seed % Math.max(1, pool.length)];
    if (!m) return { seed, outfit: role === 'young' ? 'student' : 'casual', backpack: role === 'young' };
    this.used.add(m.id);
    return { seed, outfit: m.outfit, model: m.id, backpack: m.backpack };
  }

  person(name: string, at: XZ, look: Appearance, anim: Anim = 'idle', facing: XZ = this.here, named = true) {
    look = castAs(look, { name, role: look.role || 'student' }, this.s.ctx.services.characters);
    const c = this.world?.cast(name, at, kit.yawTo(at, facing), look, anim, named, !this.people.length);
    const p = new Person(this, name, at, kit.yawTo(at, facing), look, anim, named, c?.a);
    if (c) { this.people.push(p); this.world!.enrol(p, () => errandPerson(this, p, castAs(c.m.look, { name, role: look.role, gender: look.gender }, this.s.ctx.services.characters), named)); if (c.walk) p.walk(c.walk, 3, () => p.face(facing)); return p; }
    this.people.push(p); errandPerson(this, p, look, named);
    return p;
  }
  greeter(name: string, look: Appearance, anim: Anim = 'wave') {
    const met = this.world?.meet(), spot = met ?? this.beside(this.here, 8, this.P.cameraYaw + 0.25);
    if (!met) this.world?.fetch(spot);
    const p = this.person(name, spot, look, anim);
    if (met) p.face();
    this.P.focusCamera?.({ x: p.body.x, y: p.body.y + 1.2, z: p.body.z }, { seconds: 1.2 });
    return p;
  }
  attend(p: Person) { if (p.hold === 'none' && p.gap > 14 && this.s.elapsed > 1.5 && this.onFoot) p.follow(4, 2); }

   
  clear(a: XZ, b: XZ) {
    const d = dist(a, b);
    if (d < 0.3) return true;
    if (this.sites.fenced(a, b) || !this.sites.clearLine(a, b)) return false;
    const A = this.s.ground(a).y, B = this.s.ground(b).y;
    if (Math.abs(A - B) > 0.6 + d * 0.15) return false;
    const dir = { x: (b[0] - a[0]) / d, y: 0, z: (b[1] - a[1]) / d }, y = Math.max(A, B);
    return [0.6, 1.4].every((h) => !this.s.ctx.physics.raycast({ x: a[0], y: y + h, z: a[1] }, dir, d, SOLID));
  }
  standable(q: XZ, level?: number) {
    if (this.sites.blocked(q, 0.7) || this.sites.onRoadway(q)) return false;
    const g = this.s.ground(q), hit = this.s.ctx.physics.raycast({ x: g.x, y: g.y + 2.5, z: g.z }, { x: 0, y: -1, z: 0 }, 3.5, GROUP.ground | SOLID);
    const y = hit?.point.y ?? g.y;
    return y - g.y < 0.35 && (level === undefined || Math.abs(y - level) < 1.2);
  }
  beside(p: XZ, d: number, yaw: number): XZ {
    const level = this.s.ground(p).y;
    for (const k of [1, 0.7, 1.3]) for (let i = 0; i < 16; i++) {
      const q = ahead(p, yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.4, d * k);
      if (this.standable(q, level) && this.clear(p, q)) return q;
    }
    return this.onWay(p);
  }
  onWay(p: XZ, r = 25): XZ {
    const near = dist(p, this.here) < 80;
    for (const h of this.sites.geo.roadsNear(p[0], p[1], r, footway).slice(0, 5)) {
      const q: XZ = [h.x, h.z];
      if (near ? this.standable(q) : !this.sites.blocked(q, 0.8) && !this.sites.onRoadway(q)) return q;
    }
    return p;
  }
  route(a: XZ, b: XZ, streets = false): Path {
    if (!streets && dist(a, b) < 80 && this.clear(a, b)) return toPath([a, b]);
    let pts: XZ[] = [];
    try { pts = this.s.ctx.services.world?.route(a, b, 'walk') ?? []; } catch { pts = []; }
    if (pts.length < 2) pts = this.sites.graph('walk').route(a, b)?.points.map((q) => q.at) ?? [];
    return toPath([a, ...pts.filter((q, i) => i || dist(q, a) > 0.5), b]);
  }

  place<T extends Object3D>(o: T, at: XZ, yaw = 0, dy = 0): T { const kept = this.world?.prop(o, at, yaw); if (kept) return kept as T; const g = this.s.ground(at, dy); o.position.set(g.x, g.y, g.z); o.rotation.y = yaw; errandProp(this, o); return o; }
  lend(...a: Parameters<Session['spawn']>) { return this.world ? this.world.ride(a[0], a[1], a[2], a[3] ?? {}) : this.s.spawn(...a); }
  appear(o: Object3D) { this.grows.push({ o, t: 0, size: o.scale.x, out: false }); o.scale.setScalar(0.01); return o; }
  vanish(o: Object3D) { const g = this.grows.find((q) => q.o === o); if (g) this.grows.splice(this.grows.indexOf(g), 1); this.grows.push({ o, t: 0, size: g?.size ?? o.scale.x, out: true }); }
  hands(p?: Person, low = false): V3 {
    const b = p ? p.body : this.P.position, [fx, fz] = yawForward(p ? p.yaw : this.P.yaw);
    return { x: b.x + fx * 0.4, y: b.y + (low ? 0.5 : 1), z: b.z + fz * 0.4 };
  }
  fly(o: Object3D, from: V3, to: () => V3, len = 0.45, arc = 0.25, keep = false, then?: () => void) {
    o.position.set(from.x, from.y, from.z);
    this.flights.push({ o, from, to, t: 0, len, arc, keep, size: o.scale.x, then });
    if (!keep) o.scale.setScalar(0.01);
  }
  pass(o: Object3D, p: Person, take = false, seated = false) {
    if (!seated) { p.face(); p.act(take ? 'handoff' : 'receive'); }
    if (this.onFoot) {
      this.P.character?.oneShot?.(take ? 'receive' : 'handoff', { seconds: 0.9, upper: true });
      this.P.character?.lookAt?.({ x: p.body.x, y: p.body.y + 1.6, z: p.body.z });
      this.after(1.2, () => this.P.character?.lookAt?.(null));
    }
    const ride = !!this.s.car;
    this.fly(o, this.hands(take ? p : undefined), () => this.hands(take ? undefined : p, seated), ride ? 0.55 : 0.45, ride ? 0.5 : 0.18, false, () => this.sound('pickup', 0.7, undefined, 0.95 + this.rng() * 0.1));
    this.sound('cloth', 0.9);
    this.rumble(0.25, 90);
  }
  offer(label: string | (() => string), p: Person | (() => V3) | null, radius: number, run: () => void, open: () => boolean = () => true, o: { mounted?: boolean; why?: () => string } = {}) {
    this.offers.push({ label: typeof label === 'string' ? () => label : label, where: p instanceof Person ? () => p.body : p ?? undefined, radius, run, open, mounted: !!o.mounted, why: o.why });
  }

   
  cheerAt(p: Person, count = 14) { this.fx('confetti', { x: p.body.x, y: p.body.y + 2.1, z: p.body.z }, { count }); }
  fx(k: FxKind, at: V3, o?: FxOpts) { this.s.ctx.services.fx?.burst(k, at, o); }
  sound(name: string, volume = 1, at?: V3, pitch?: number) { this.s.ctx.services.audio?.play(name, { volume, at, pitch }); }
  rumble(k: number, ms = 120) { this.s.ctx.input.rumble?.(k, ms); }
  refuse(why: string) { this.sound('error', 0.5); this.rumble(0.15, 60); this.s.hud.toast(why, 2); }
  tell(who: string, text: string, now = false) {
    const t = this.s.ctx.time;
    if (now) { this.s.hush(); this.talkUntil = 0; }
    this.talkUntil = Math.max(t, this.talkUntil) + Math.min(7, 2.8 + text.length / 18);
    this.s.say(who, text);
  }
  quip(key: string, who: string, text: string | readonly string[], every = 1e9) {
    const t = this.s.ctx.time;
    if (t < this.talkUntil || t - (this.said.get(key) ?? -1e9) < every) return false;
    this.said.set(key, t); this.tell(who, typeof text === 'string' ? text : quipOf(text));
    return true;
  }
  get silence() { return this.s.ctx.time - this.talkUntil; }
  gauges(title: string, ...names: string[]): GaugePanel { return (this.s.gauges = { title, gauges: names.map((name) => ({ name, value: 1 })), aside: '', line: '', note: '' }); }
  settle(score: number, reward: number, note: string, tip?: number) { this.s.score = score; this.s.bonus = Math.round(tip ?? reward * 0.4 * score); this.s.note = note; }
  point(fx: Markers, at: XZ, c = this.s.color, icon: Icon = this.s.icon) {
    if (dist(at, this.here) > 60) fx.beacon(at[0], at[1], 2.2, c, icon, !this.sites.inVista(at)); else fx.cue(at[0], at[1], c, icon);
  }
  go(at: XZ, sprint = false, ride = false, near = 0) { this.aim = { mode: near && dist(at, this.here) < near ? 'use' : 'go', at, sprint, ride }; }
  hold() { this.aim = { mode: 'wait', at: this.here }; }
}

export const turn = (a: number, b: number, k: number) => a + Math.max(-k, Math.min(k, wrapAngle(b - a)));
export const heading = yawFromDir;

export interface Beat<T> { text: string; at: XZ; time?: number; quiet?: boolean; enter?(r: T): void; tick(r: T, dt: number): boolean | void; hide?(r: T): boolean }

export function staged<T extends Stage>(make: (s: Session) => T, beats: Beat<T>[], rest: Omit<Plan, 'steps'>): Plan {
  let r: T | undefined;
  const steps: Step[] = beats.map((b) => ({
    type: 'custom', text: b.text, at: b.at, radius: 4, time: b.time, quiet: b.quiet,
    script: { enter: () => b.enter?.(r!), tick: (_s, dt) => b.tick(r!, dt), draw: () => {}, hide: () => !!(r && b.hide?.(r)) },
  }));
  return { ...rest, steps, script: { police: false, holdsTravel: true, ...rest.script, begin: (s) => { r = make(s); r.start(); }, tick: (_s, dt) => r?.tick(dt), draw: (_s, fx) => r?.view(fx), end: (_s, won) => r?.end(won) } };
}

useSurveyor((s) => Object.assign(Object.create(Stage.prototype) as Stage, { s, used: new Set() }));

watchErrands(Stage.prototype, Person.prototype);
