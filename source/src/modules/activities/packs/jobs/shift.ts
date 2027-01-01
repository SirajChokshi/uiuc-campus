import * as THREE from 'three/webgpu';
import { watchShifts } from '../../companions/jobs.ts';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import { nameFor, type Anim, type Appearance, type Character } from '../../../characters/api.ts';
import type { CueName } from '../../../feedback/api.ts';
import type { FxEmitter, FxEmitterOpts, FxKind, FxOpts } from '../../../fx/api.ts';
import type { ScoreMood, SoundHandle } from '../../../audio/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import { wanderOff } from '../../../pedestrians/people-pop/onward.ts';
import { letOut, sendOff } from '../../nstory/winddown.ts';
import { forget, held } from '../../play-real/jobs/enrol.ts';
import { figureHeld, leftProp, openShift, shiftPerson, shiftProp } from '../../play-real/jobs/shift.ts';
import type { Session, StepScript } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import { live, useToken } from '../../keys-jobs/caps.ts';
import { BAD, GOOD, Panel, WARN } from './panel.ts';
import { fits, keep, seedFor } from './people.ts';
import { prop } from './props.ts';
import { at, local, type Rng, type Roads, type Stop } from './roads.ts';
import { handOver, stageOf } from '../../play-world/fire/leftovers.ts';
import { keepCalls, keepsStreak, promptAllowed, shiftAllowed, shiftMood, shiftSound } from '../../peaceful-missions/jobs/shift.ts';
import { Career, Combo, clamp, Deck, ease, lineSeconds, MAX_LEVEL, levelRate, rankOf, toward, Trigger } from './rules.ts';

export const NAMES = ['Avery', 'Bea', 'Cyrus', 'Dina', 'Eli', 'Farah', 'Gus', 'Hana', 'Ivo', 'June', 'Kofi', 'Lucia', 'Milo', 'Noor', 'Otis', 'Paloma', 'Quinn', 'Rosa', 'Sami', 'Tess', 'Umar', 'Vera', 'Wes', 'Yuki', 'Zane'];
function namedIn(plan: unknown, look: Appearance, depth = 0): { name: string } | undefined {
  if (!plan || typeof plan !== 'object' || depth > 6) return undefined;
  const p = plan as { name?: unknown; who?: { name?: unknown }; look?: Appearance };
  if (p.look === look) return typeof p.name === 'string' ? p as { name: string } : typeof p.who?.name === 'string' ? p.who as { name: string } : undefined;
  if (!Array.isArray(p) && Object.getPrototypeOf(p) !== Object.prototype) return undefined;
  for (const v of Object.values(p)) {
    const n = v && typeof v === 'object' ? namedIn(v, look, depth + 1) : undefined;
    if (n) return n;
  }
  return undefined;
}
export const shuffled = <T>(a: readonly T[], rng: Rng) => { const o = [...a]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };

export interface Setup<T> { level: number; start: Stop; rng: Rng; roads: Roads; pay: number; plan: T; room?: SpawnOpts['room'] }

type V3 = { x: number; y: number; z: number };
const probe = new THREE.Vector3();

export function inView(ctx: Ctx, p: XZ, far = 260) {
  const c = ctx.camera, d = Math.hypot(p[0] - c.position.x, p[1] - c.position.z);
  if (d > far) return false;
  if (d < 12) return true;
  probe.set(p[0] - c.position.x, 0, p[1] - c.position.z).normalize();
  const q = c.quaternion, fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y)), l = Math.hypot(fx, fz) || 1;
  return (probe.x * fx + probe.z * fz) / l > 0.45;
}

const gesture = (ctx: Ctx, want: Anim, or: Anim): Anim => (ctx.services.characters?.clipInfo?.(want) ? want : or);

export class Figure {
  ch: Character; p: XZ; yaw: number; goal?: () => XZ; speed = 1.6; arrive?: () => void; anim: Anim; then: Anim = 'idle';
    lift = 0;
    carried = false;
    each?: (dt: number) => void;
  private via: XZ[] = []; private pace = 0; private faceYaw?: number; private walked = 0; private patience = 6; private stage: Stage;
  private later: { t: number; fn: () => void }[] = [];
  private duck?: { from: XZ; to: XZ; t: number; out: boolean; done?: () => void };
  constructor(stage: Stage, ch: Character, p: XZ, yaw: number, anim: Anim) {
    this.stage = stage; this.ch = ch; this.p = [...p]; this.yaw = yaw; this.anim = anim;
    ch.play(anim); this.place();
  }
  get moving() { return !!this.goal || !!this.duck || !!this.each; }
  get head(): V3 { const o = this.ch.object.position; return { x: o.x, y: o.y + 1.4, z: o.z }; }
  place() { const g = this.stage.ground(this.p); this.ch.object.position.set(g.x, g.y + this.lift, g.z); this.ch.object.rotation.y = this.yaw; }
  play(a: Anim, or?: Anim) { if (or) a = gesture(this.stage.ctx, a, or); this.anim = a; if (!held(this.ch)) this.ch.play(a); }
  handBack(p: XZ, yaw: number) { this.p = p; this.yaw = yaw; this.pace = 0; this.via = []; if (this.goal) { this.walked = 0; this.patience = Math.max(this.patience, dist(p, this.goal()) / this.speed + 3); } this.place(); this.ch.play(this.anim, this.goal ? this.speed : undefined); }
  act(a: Anim, seconds?: number) { if (held(this.ch)) return false; return (this.ch.oneShot?.(a, seconds ? { seconds } : undefined) ?? 0) > 0; }
  face(q: XZ) { this.faceYaw = yawFromDir(q[0] - this.p[0], q[1] - this.p[1]); }
  watch(v: Vehicle | null) { this.ch.lookAt?.(v && (() => ({ x: v.position.x, y: v.position.y + 1.2, z: v.position.z }))); }
  after(t: number, fn: () => void) { this.later.push({ t, fn }); }
  callOff() {
    this.later = []; this.arrive = undefined;
    if (!this.duck) return true;
    const out = this.duck.out; this.duck.done = out ? undefined : () => this.stage.unfig(this);
    return out;
  }
  walk(goal: () => XZ, speed: number, arrive?: () => void, then: Anim = 'idle') {
    this.goal = goal; this.speed = clamp(speed, 0.8, 4.6); this.arrive = arrive; this.then = then; this.walked = 0; this.faceYaw = undefined; this.via = [];
    this.patience = Math.max(5, dist(this.p, goal()) / this.speed + 3);
    this.anim = this.speed > 2.6 ? 'run' : 'walk';
    if (!held(this.ch)) this.ch.play(this.anim, this.speed);
  }
  around(v: Vehicle) {
    if (!this.goal) return;
    const c = at(v.position), hw = v.size.x / 2 + 0.35, hl = v.size.z / 2 + 0.35, s = Math.sin(v.yaw), co = Math.cos(v.yaw);
    const frame = (q: XZ): XZ => [(q[0] - c[0]) * co - (q[1] - c[1]) * s, -((q[0] - c[0]) * s + (q[1] - c[1]) * co)];
    const a = frame(this.p), b = frame(this.goal()), inside = (m: number) => { const x = a[0] + (b[0] - a[0]) * m, z = a[1] + (b[1] - a[1]) * m; return Math.abs(x) < hw && Math.abs(z) < hl; };
    if (![0.2, 0.35, 0.5, 0.65, 0.8].some(inside)) return;
    const end = (Math.abs(a[1]) > hl ? Math.sign(a[1]) : Math.abs(b[1]) > hl ? Math.sign(b[1]) : a[1] + b[1] >= 0 ? 1 : -1) || 1, sa = Math.sign(a[0]) || 1, sb = Math.sign(b[0]) || 1;
    if (Math.abs(a[1]) <= hl) this.via.push(local(c, v.yaw, end * (hl + 0.3), sa * (hw + 0.2)));
    if (Math.abs(b[1]) <= hl) this.via.push(local(c, v.yaw, end * (hl + 0.3), sb * (hw + 0.2)));
    this.patience += 4;
  }
  enter(v: Vehicle, done: () => void) {
    this.goal = undefined; this.faceYaw = undefined;
    this.sound('car_door_open');
    swing(v, this.p, true);
    this.duck = { from: this.p, to: inward(v, this.p), t: 0, out: false, done };
    this.anim = 'walk'; this.ch.play('walk', 1.4);
  }
  leave(v: Vehicle, done?: () => void) {
    this.duck = { from: inward(v, this.p), to: this.p, t: 0, out: true, done };
    this.sound('car_door_open');
    swing(v, this.p, false);
    this.p = this.duck.from; this.lift = 0.45; this.place();
    this.ch.play('walk', 1.4);
  }
  private sound(n: string) { this.stage.ctx.services.audio?.play(n, { volume: 0.7, at: this.ch.object.position }); }

  tick(dt: number) {
    if (figureHeld(this)) return;
    if (this.later.length) for (const q of [...this.later]) if ((q.t -= dt) <= 0) { this.later.splice(this.later.indexOf(q), 1); q.fn(); }
    this.each?.(dt);
    if (!this.ch.object.parent) return;
    const k = this.duck;
    if (k) {
      k.t += dt / 0.4;
      const u = ease(k.t);
      this.p = [k.from[0] + (k.to[0] - k.from[0]) * u, k.from[1] + (k.to[1] - k.from[1]) * u];
      this.lift = 0.45 * (k.out ? 1 - u : u);
      this.yaw += wrapAngle(yawFromDir(k.to[0] - k.from[0], k.to[1] - k.from[1]) - this.yaw) * Math.min(1, dt * 12);
      this.place(); this.ch.update(dt);
      if (k.t >= 1) { this.duck = undefined; this.lift = 0; this.pace = 0; this.play('idle'); if (k.out) { this.sound('car_door'); this.place(); } k.done?.(); }
      return;
    }
    if (this.goal) {
      const end = this.goal();
      if (this.via.length && dist(this.p, this.via[0]) < 0.5) this.via.shift();
      const g = this.via[0] ?? end, d = dist(this.p, g);
      this.pace = toward(this.pace, this.via.length ? this.speed : Math.min(this.speed, 1 + d * 2.2), (this.pace < this.speed ? 7 : 12) * dt);
      const step = this.pace * dt;
      this.walked += dt;
      if ((!this.via.length && d <= step + 0.25) || this.walked > this.patience) {
        this.goal = undefined; this.via = []; this.pace = 0; this.play(this.then);
        const f = this.arrive; this.arrive = undefined; f?.();
        if (f && !this.ch.object.parent) return;
      } else {
        this.yaw += wrapAngle(yawFromDir(g[0] - this.p[0], g[1] - this.p[1]) - this.yaw) * Math.min(1, dt * 9);
        this.p = [this.p[0] + ((g[0] - this.p[0]) / d) * step, this.p[1] + ((g[1] - this.p[1]) / d) * step]; this.place();
      }
    } else if (this.faceYaw !== undefined && !this.carried) {
      const turn = wrapAngle(this.faceYaw - this.yaw);
      this.yaw += clamp(turn * Math.min(1, dt * 6), -6 * dt, 6 * dt); this.ch.object.rotation.y = this.yaw;
      if (Math.abs(turn) < 0.02) this.faceYaw = undefined;
    }
    this.ch.update(dt);
  }
}

function swing(v: Vehicle, p: XZ, entering: boolean) {
  const d = v.doorFor?.({ world: p });
  if (!d || Math.abs((p[0] - v.position.x) * Math.sin(v.yaw) + (p[1] - v.position.z) * Math.cos(v.yaw) - d.center.z) > d.length / 2 + 0.8) return;
  v.doors?.use(d.seat, { entering, seconds: 0.7, sound: false });
}

function inward(v: Vehicle, p: XZ): XZ {
  const c = at(v.position), s = Math.sin(v.yaw), co = Math.cos(v.yaw), r = (p[0] - c[0]) * co - (p[1] - c[1]) * s, f = -((p[0] - c[0]) * s + (p[1] - c[1]) * co);
  const hw = v.size.x / 2 - 0.55, hl = v.size.z / 2 - 0.6;
  return local(c, v.yaw, clamp(f, -hl, hl), clamp(r, -hw, hw));
}

interface Motion { t: number; len: number; step: (k: number) => void; done?: () => void }

export class Stage {
  ctx: Ctx; host: Session; root = new THREE.Group();
  figs = new Set<Figure>(); cars = new Set<Vehicle>();
    idle?: (dt: number) => void;
  private motions: Motion[] = []; private age = 0;
  constructor(s: Session) { this.ctx = s.ctx; this.host = s; this.root.name = 'jobs'; s.ctx.scene.add(this.root); }
  ground(p: XZ, dy = 0) { return this.host.ground(p, dy); }
  animate(len: number, step: (k: number) => void, done?: () => void, delay = 0) { const m = { t: -delay, len, step, done }; step(0); this.motions.push(m); }
  tick(dt: number) {
    const me = at(this.ctx.services.player.position);
    for (const f of this.figs) if (f.moving || dist(f.p, me) < 120) f.tick(dt);
    if (!this.motions.length) return;
    const list = this.motions;
    this.motions = [];
    for (const m of list) {
      if ((m.t += dt) >= 0) m.step(clamp(m.t / m.len));
      if (m.t < m.len) this.motions.push(m); else m.done?.();
    }
  }
  unfig(f: Figure) { if (this.figs.delete(f)) { forget(f.ch); f.ch.object.removeFromParent(); f.ch.dispose(); } }
  uncar(v: Vehicle) {
    if (!this.cars.delete(v)) return;
    const S = this.ctx.services;
    if (!S.vehicles.all.includes(v) || v === S.player.vehicle) return;
    S.traffic?.release(v); S.vehicles.remove(v);
  }
  clear() { for (const f of [...this.figs]) this.unfig(f); for (const v of [...this.cars]) this.uncar(v); this.motions = []; this.idle = undefined; this.root.removeFromParent(); }

  rest(dt: number) {
    this.age += dt; this.idle?.(dt); this.tick(dt);
    if ((this.sweep -= dt) > 0) return true;
    this.sweep = 0.5;
    const me = at(this.ctx.services.player.position), inside = !!this.ctx.services.interiors?.inside;
    const gone = (p: XZ) => { const d = dist(p, me); return inside || d > 240 || (d > (this.age > 40 ? 15 : 45) && !inView(this.ctx, p)); };
    for (const f of [...this.figs]) {
      if (!f.carried && gone(f.p)) this.unfig(f);
    }
    for (const v of [...this.cars]) {
      if (!gone(at(v.position))) continue;
      for (const f of [...this.figs]) if (f.carried && dist(at(v.position), f.p) < 5) this.unfig(f);
      this.uncar(v);
    }
    const people = new Set([...this.figs].map((f) => f.ch.object));
    for (const o of [...this.root.children]) if (!people.has(o) && gone(at(o.position))) o.removeFromParent();
    if (this.figs.size || this.cars.size || this.root.children.length) return true;
    this.clear(); return false;
  }
  private sweep = 2;
}
let leftover: Stage | null = null;
export function tendLeftovers(dt: number, busy: boolean) {
  if (!leftover) return;
  if (busy) clearLeftovers(); else if (!leftover.rest(dt)) leftover = null;
}
export function clearLeftovers() { if (leftover && handOver(leftover)) leftover = null; leftover?.clear(); leftover = null; }

export interface Outcome { id: string; success: boolean; level: number; ride: Vehicle | null }

interface Action {
  label: () => string; ready: () => boolean; run: () => void;
    soon?: () => boolean;
    refusal?: () => string;
  buffer?: number;
}
interface Loop { h: SoundHandle; now: number; want: number; rate: number; ending: boolean }
export interface Fader { set(v: number, rate?: number): void; move(p: V3): void; end(rate?: number): void }
interface Mark { x: number; y: number; z: number; r: number; c: string; icon: Icon; thread: boolean; k: number; on: boolean; form: 'beacon' | 'icon' | 'cue' }

const chatter = rngFrom('jobs-chatter'), spoken = new Map<readonly unknown[], Deck<unknown>>();
export function line<X>(list: readonly X[]): X { let d = spoken.get(list); if (!d) spoken.set(list, (d = new Deck<unknown>(list, chatter))); return d.next() as X; }

export abstract class Shift<T> {
  static { watchShifts(Shift.prototype, Stage.prototype); }
  s: Session; c: Setup<T>; L: T; level: number; rng: Rng; ride: Vehicle;
  panel: Panel; combo = new Combo(); stage: Stage; root: THREE.Group;
  target?: XZ; hidden = false;
    dt = 1 / 60;
  private lingering: { p: () => XZ; clear: () => void }[] = [];
  private away = 0; private asked = false; private holding = 0; private lastSaid = new Map<string, number>();
  private extra = 0; private warping = false; private drawn: number;
  private act?: Action; private trigger = new Trigger(); private used = -1; private refusedAt = -9;
  private loops: Loop[] = []; private timers: { t: number; fn: () => void }[] = [];
  private talkUntil = 0; private reply?: { t: number; who: string; text: string };
  private marks = new Map<unknown, Mark>();
  private mood = ''; private sweeps = 0;
  verb = 'vehicle';
    afoot = false;

  constructor(s: Session, c: Setup<T>, ride: Vehicle) {
    this.s = s; this.c = c; this.L = c.plan; this.level = c.level; this.rng = c.rng; this.ride = ride; this.drawn = s.ctx.time;
    clearLeftovers();
    const career = new Career(s.eco, s.activity.id), vs = s.ctx.services.vehicles;
    this.panel = new Panel(s.ctx, `Level ${c.level} · ${rankOf(c.level)}${career.streak ? ` · Streak ${career.streak}` : ''}`, s.color);
    this.stage = new Stage(s); this.root = this.stage.root; openShift(this);
    s.cleanup(() => { this.panel.remove(); for (const l of this.loops) l.h.stop(); this.loops = []; if (leftover !== this.stage) this.stage.clear(); });
    const siren = ride.siren;
    s.cleanup(() => { if (!siren) this.ride.siren = false; vs.setDamageRules?.(ride, null); });
    vs.setDamageRules?.(ride, { floor: 55, scale: 0.5 });
    if (!s.car) void this.board();
    s.on('vehicle:crash', (e) => { if (e.vehicle === this.ride && this.s.car === this.ride) this.crashed(e.force, e.other); else if (e.other === this.ride && this.s.car === this.ride) this.crashed(e.force, e.vehicle); });
  }

  private async board() {
    this.warping = true;
    const S = this.S;
    try {
      await this.s.hud.fade(1, 0.25);
      if (S.interiors?.inside) await S.interiors.exit();
      if (!this.s.live) return;
      await this.s.teleport(at(this.ride.position), this.ride.yaw);
      if (this.s.live) S.vehicles.enter(this.ride);
    } catch (e) { console.warn('[activities] jobs boarding', e); }
    finally { void this.s.hud.fade(0, 0.4); }
    if (this.s.live) { this.warping = false; }
  }

  abstract start(): void;
  abstract tick(dt: number): void;
  abstract paint(fx: Markers): void;
  crashed(_force: number, _other?: Vehicle) {}
  parkedOff(_dt: number) {}
  lineup() {}
  rest(_dt: number) {}
  settle(_dt: number) {}
  giveUp() { let n = 0; letOut(this); for (const f of [...this.stage.figs]) sendOff(this, f, n++); }

  get S() { return this.s.ctx.services; }
  get here(): XZ { return at(this.ride.position); }
  get driving() { return this.s.car === this.ride; }
  get low() { return this.s.ctx.config.quality === 'low'; }
  get time(): number { return this.s.time ?? 0; }
  get novice() { return this.level === 1 && !this.s.retried; }
  sound(name: string, volume = 1, where?: V3, pitch?: number) { this.S.audio?.play(shiftSound(name), { volume, at: where, pitch: pitch ?? 0.96 + Math.random() * 0.08 }); }
  feel(strength: number, ms = 120) { this.s.ctx.input.rumble?.(strength, ms); }
  touch(cue: CueName, strength: number, ms = 120) {
    const f = this.S.feedback;
    if (f?.cue) f.cue(cue, { strength, only: ['rumble'] }); else this.feel(strength, ms);
  }
  accent(fov: number, seconds = 0.45) { this.S.player.cameraAccent?.({ fov, seconds, strength: 0.6 }); }
  glance(target: V3 | (() => V3), seconds = 1.4, distance?: number) { this.S.player.focusCamera?.(target, { seconds, distance }); }
  music(v: number, mood?: ScoreMood) { const key = `${v.toFixed(1)}${mood}`; if (key !== this.mood) { this.mood = key; this.S.audio?.setIntensity?.(v, shiftMood(mood)); } }
  later(t: number, fn: () => void) { this.timers.push({ t, fn }); }
  any<X>(list: readonly X[]): X { return line(list); }
  say(who: string, text: string) { this.s.hush(); this.talkUntil = 0; this.reply = undefined; this.also(who, text); }
  also(who: string, text: string) { this.talkUntil = Math.max(this.s.ctx.time, this.talkUntil) + lineSeconds(text); this.s.say(who, text); }
  get silence() { return this.s.ctx.time - this.talkUntil; }
  chat(who: string, text: string | readonly string[], rest = 0.5) {
    if (this.silence < rest || this.closing || this.reply) return false;
    if (this.silence < 0) { this.s.hush(); this.talkUntil = 0; }
    this.also(who, typeof text === 'string' ? text : this.any(text)); return true;
  }
  get replying() { return !!this.reply; }
  retort(t: number, who: string, text: string) { this.reply = { t, who, text }; }
  get useKey() { return live() ? useToken() : this.s.ctx.input.usingPad ? 'X' : 'E'; }
  remark(key: string, who: string, text: string | readonly string[], every = 12) {
    if (this.s.elapsed - (this.lastSaid.get(key) ?? -99) < every) return false;
    this.lastSaid.set(key, this.s.elapsed); this.say(who, typeof text === 'string' ? text : this.any(text)); return true;
  }
  goal(text: string, to?: XZ) { this.s.step.text = text; this.target = to; this.hidden = !to; }
  addTime(sec: number) { this.s.time = (this.s.time ?? 0) + sec; }
  pop(p: XZ, c = this.s.color) { const g = this.s.ground(p); this.bursts.push({ g, c }); }
  private bursts: { g: V3; c: string }[] = [];
  burst(kind: FxKind, where: V3, o: FxOpts) { this.S.fx?.burst(kind, where, o); }
  award(amount: number, what: string, color = WARN, note = '') {
    const v = Math.max(1, Math.round(amount));
    this.extra += v; this.s.bonus = this.extra;
    this.panel.callout(what, color, note ? `+$${v} · ${note}` : `+$${v}`); this.sound('coins', 0.7); this.touch('money', 0.6);
  }
  cheerUp(text: string, note = '') { this.panel.callout(text, GOOD, note); this.touch('checkpoint', 0.5); }
  alarm(text: string, note = '', sound = 'timer_tick') { this.panel.callout(text, BAD, note); this.panel.flash(BAD); this.sound(sound, 0.8); this.touch('warn', 0.9, 220); }
  task(clean: boolean, label: string) {
    const n = this.combo.hit(clean);
    if (clean) this.accent(3);
    if (n) this.award(this.c.pay * 0.04 * Math.min(n, 5), `${label} ×${n}`);
    else if (clean) this.cheerUp(label);
    return clean;
  }

  private overshoot = false;
  parked(p: XZ, r: number, dt: number, speed = 4) {
    const inside = dist(this.here, p) < r, fast = Math.abs(this.ride.speed) >= speed;
    if (inside && fast) this.overshoot = true;
    this.holding = inside && !fast ? this.holding + dt : 0;
    if (this.holding < 0.3) return false;
    this.holding = 0; return true;
  }
  still(dt: number) {
    const b = this.ride.body;
    if (Math.abs(this.ride.speed) < 0.6 || !b?.isValid() || !b.isDynamic()) { this.s.hold(this.ride); return; }
    const v = b.linvel(), sp = Math.hypot(v.x, v.z) || 1, k = Math.max(0, sp - 10 * dt) / sp;
    b.setLinvel({ x: v.x * k, y: Math.min(0, v.y), z: v.z * k }, true);
  }

  action(a: Action) {
    this.act = a;
    this.s.prompt({ label: a.label, at: null, enabled: () => this.driving && !this.closing && a.ready() && promptAllowed(this.s, a.label()), run: () => { this.used = this.s.ctx.time; a.run(); } });
  }
  refuse(why: string) {
    if (this.s.ctx.time - this.refusedAt < 0.8) return;
    this.refusedAt = this.s.ctx.time;
    this.panel.refuse(why); this.sound('error', 0.5); this.touch('refuse', 0.5, 80);
  }
  private listen(dt: number) {
    const a = this.act;
    if (!a) return;
    const used = this.used === this.s.ctx.time, pressed = !used && this.s.ctx.input.pressed('interact') && !this.s.ctx.interactions.active.some((p) => p.action === 'interact');
    if (used) { this.trigger = new Trigger(); return; }
    if (!promptAllowed(this.s, a.label())) return;
    const ready = a.ready(), why = ready ? '' : a.refusal?.() ?? '';
    const r = this.trigger.tick(dt, pressed, ready, !ready && !!a.soon?.(), why, a.buffer);
    if (r === 'run') a.run(); else if (r === 'refuse') this.refuse(why);
  }

  put(name: string, p: XZ, yaw = 0) {
    const m = prop(name, !this.low), g = this.s.ground(p);
    m.position.set(g.x, g.y, g.z); m.rotation.y = yaw; this.root.add(m); shiftProp(this, m, name);
    return m;
  }
  attach(o: THREE.Object3D, x: number, y: number, z: number) { o.position.set(x, y, z); this.ride.object.add(o); this.s.cleanup(() => o.removeFromParent()); return o; }
  car(kind: VehicleKind, p: XZ, yaw: number, o: SpawnOpts = {}): Vehicle | null {
    const vs = this.S.vehicles;
    if (!this.s.live || !vs) return null;
    try {
      const v = vs.spawn(kind, p[0], p[1], yaw, { owner: 'activities', enterable: false, ...o });
      if (v) this.stage.cars.add(v);
      return v ?? null;
    } catch (e) { console.warn('[activities] spawn', e); return null; }
  }

  person(p: XZ, yaw: number, look: Appearance, anim: Anim = 'idle', or?: Anim): Figure | null {
    const chars = this.S.characters;
    if (!chars) return null;
    const named = namedIn(this.L, look);
    if (look.seed === undefined && !look.identity && !look.model && !Object.isFrozen(look)) look.seed = seedFor(`${p[0]}:${p[1]}`);
    const who = keep(look, look.occupation ?? 'bystander', named?.name, chars);
    if (named && !Object.isFrozen(named) && !fits(named.name, who.gender)) named.name = nameFor(who.gender, who.seed ?? 0, named.name, NAMES);
    look = who;
    const ch = chars.create(look);
    this.root.add(ch.object);
    const f = new Figure(this.stage, ch, p, yaw, or ? gesture(this.s.ctx, anim, or) : anim);
    this.stage.figs.add(f); shiftPerson(this, f, look);
    return f;
  }
  drop(f: Figure | null | undefined) { if (f) this.stage.unfig(f); }
  linger(p: XZ | (() => XZ), clear: () => void) { this.lingering.push({ p: typeof p === 'function' ? p : () => p, clear }); }
  leaveCar(v: Vehicle) { this.linger(() => at(v.position), () => { this.stage.uncar(v); for (const f of [...this.stage.figs]) if (f.carried && dist(f.p, at(v.position)) < 5) this.drop(f); }); }
  leaveProp(o: THREE.Object3D) { this.root.attach(o); leftProp(this, o); this.linger(at(o.position), () => o.removeFromParent()); }
  dismiss(f: Figure | null | undefined, bye: Anim = 'wave', wait = 2.5) {
    if (!f) return;
    f.play(bye, 'wave'); f.face(this.here);
    f.after(wait, () => {
      f.watch(null); f.play('idle');
      wanderOff(f, this.s.sites, this.ride.position, 1.4, () => f.around(this.ride));
    });
    this.linger(() => f.p, () => this.drop(f));
  }
  door(p: XZ, back = 0): XZ {
    const v = this.ride, rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw), side = (p[0] - v.position.x) * rx + (p[1] - v.position.z) * rz >= 0 ? 1 : -1;
    return local(this.here, v.yaw, -back, side * (v.size.x / 2 + 0.5));
  }
  seatDoor(p: XZ, back = 0): XZ { const s = this.ride.cabin?.pick('companion'), d = s && this.ride.cabin!.doorAt(s); return d && !this.s.sites.blocked([d.x, d.z]) ? [d.x, d.z] : this.door(p, back); }
  takeIn(f: Figure, goal: XZ, speed: number, done: () => void) {
    f.walk(() => goal, speed, () => f.enter(this.ride, () => { this.drop(f); done(); }));
    f.around(this.ride);
  }

  emit(kind: FxKind, src: V3 | (() => V3 | null), o: FxEmitterOpts): FxEmitter | undefined {
    const e = this.S.fx?.emit(kind, src, o);
    if (e) this.s.cleanup(() => e.stop());
    return e;
  }
  loop(name: string, volume: number, where?: V3, pitch?: number, rate = 1.5): Fader | undefined {
    const h = this.S.audio?.loop(name, { volume: 0, at: where });
    if (!h) return undefined;
    if (pitch) h.setPitch(pitch);
    const l: Loop = { h, now: 0, want: volume, rate, ending: false };
    this.loops.push(l);
    return { set: (v, r) => { l.want = v; l.rate = r ?? rate; }, move: (p) => h.setPosition(p), end: (r) => { if (!l.ending) { l.ending = true; l.want = 0; l.rate = r ?? rate; } } };
  }

  private beat = 0; private close?: () => void;
  closing = false; holdEnd = false;
  finish(note: string, finale: [string, string], score: number, share = 1, beat = 0) {
    const s = this.s;
    this.close = () => {
      const career = new Career(s.eco, s.activity.id);
      s.plan.reward = Math.round(this.c.pay * share);
      const r = career.clear(this.level, s.plan.reward);
      s.bonus = this.extra + r.streakPay + r.milestone;
      const parts = [r.mastered ? 'Mastered!' : r.promoted ? `Level ${this.level} cleared` : `Level ${this.level}`, note];
      if (r.streak > 1) parts.push(`Streak ${r.streak} +$${r.streakPay}`);
      if (r.milestone) parts.push(`${rankOf(Math.min(MAX_LEVEL, this.level + 1))} bonus +$${r.milestone}`);
      s.note = parts.filter(Boolean).join(' · ');
      s.plan.finale = finale; s.score = clamp(score);
      if (r.milestone) s.eco.grant({ name: 'Seasoned pro', seconds: 600, health: 2, stamina: 4 });
      s.hush();
      s.win();
    };
    this.feel(0.45, 300); this.accent(-3, 1.2);
    if (beat <= 0) { this.close(); return; }
    this.beat = beat; this.closing = true; this.hidden = true; this.panel.say('');
    if (s.time !== undefined && s.time < beat + 1) s.time = beat + 1;
  }

  retire(won = true) {
    for (const o of [...this.root.children]) if (o.name === 'jobs-pointer' || o.name === 'jobs-stream') o.removeFromParent();
    leftover = this.stage;
    if (!won) { this.s.say = () => {}; this.giveUp(); }
    this.stage.idle = (dt) => this.rest(dt);
  }

  frame(dt: number) {
    this.panel.tick(dt);
    for (const l of this.loops) if (l.now !== l.want) { l.now = toward(l.now, l.want, l.rate * dt); l.h.setVolume(l.now); }
    if (this.loops.some((l) => l.ending && l.now <= 0)) this.loops = this.loops.filter((l) => { if (l.ending && l.now <= 0) { l.h.stop(); return false; } return true; });
    if (this.timers.length) for (const q of this.timers.filter((t) => (t.t -= dt) <= 0)) { this.timers.splice(this.timers.indexOf(q), 1); q.fn(); if (!this.s.live) return; }
    if (this.warping) return;
    const me = this.s.here;
    if (!this.S.vehicles.all.includes(this.ride)) { this.s.fail(`Your ${this.verb} is gone`); return; }
    this.stage.tick(dt);
    if (this.closing) {
      if (this.holdEnd && this.driving) this.still(dt);
      this.rest(dt);
      if ((this.beat -= dt) <= 0) this.close?.();
      return;
    }
    if (this.lingering.length && (this.sweeps -= dt) <= 0) {
      this.sweeps = 0.4;
      this.lingering = this.lingering.filter((q) => { const p = q.p(), d = dist(p, me); if (d < 220 && (d < 60 || inView(this.s.ctx, p))) return true; q.clear(); return false; });
    }
    const car = this.s.car;
    if (car !== this.ride && !this.afoot) {
      this.away += dt;
      const left = Math.ceil(30 - this.away);
      this.s.step.at = this.here; this.asked = true;
      this.panel.say(`Get back in your ${this.verb} (F) · ${left}s`);
      if (left <= 0) this.s.fail(`You left your ${this.verb} behind`); else this.parkedOff(dt);
      return;
    }
    this.away = 0; this.asked = false;
    this.overshoot = false;
    if (this.reply && (this.reply.t -= dt) <= 0) this.say(this.reply.who, this.reply.text);
    this.listen(dt);
    if (!this.s.live || this.closing) return;
    this.tick(dt);
    if (!this.s.live) return;
    if (this.target) this.s.step.at = this.target;
    this.panel.warn(this.overshoot ? 'Brake to a stop in the ring' : '');
  }

  beacon(key: unknown, p: XZ, r: number, c: string, icon: Icon, thread = true) {
    this.pin('beacon', key, p[0], 0, p[1], r, c, icon, thread);
  }
  icon(key: unknown, where: V3, size: number, icon: Icon) { this.pin('icon', key, where.x, where.y, where.z, size, '', icon, false); }
  cue(key: unknown, p: XZ, c = this.s.color, icon: Icon = this.s.icon) { this.pin('cue', key, p[0], 0, p[1], 0, c, icon, false); }
  private pin(form: Mark['form'], key: unknown, x: number, y: number, z: number, r: number, c: string, icon: Icon, thread: boolean) {
    let m = this.marks.get(key);
    if (!m) this.marks.set(key, (m = { form, x, y, z, r, c, icon, thread, k: 0, on: true }));
    m.form = form; m.x = x; m.y = y; m.z = z; m.r = r; m.c = c; m.icon = icon; m.thread = thread; m.on = true;
  }
  draw(fx: Markers) {
    const now = this.s.ctx.time;
    this.dt = clamp(now - this.drawn, 0, 0.1); this.drawn = now;
    for (const { g, c } of this.bursts) fx.burst(g.x, g.y, g.z, c);
    this.bursts.length = 0;
    if (this.asked) this.cue('asked', this.here);
    this.paint(fx);
    for (const [key, m] of this.marks) {
      if (!m.on && m.k <= 0) { this.marks.delete(key); continue; }
      m.k = toward(m.k, m.on ? 1 : 0, this.dt * (m.on ? 2.5 : 3.5));
      m.on = false;
      const e = ease(m.k);
      if (e <= 0.01) continue;
      switch (m.form) {
        case 'beacon': fx.beacon(m.x, m.z, m.r * (0.4 + 0.6 * e), m.c, m.icon, m.thread); break;
        case 'icon': fx.icon(m.icon, m.x, m.y, m.z, m.r * e); break;
        case 'cue': fx.cue(m.x, m.z, m.c, m.icon); break;
        default: { const never: never = m.form; void never; }
      }
    }
  }
  get unguided() { return this.hidden && !this.asked; }
}

export function shiftPlan<T>(c: Setup<T>, o: { kind: VehicleKind; color?: string; text: string; first: XZ; time: number; timeout: string; traffic?: number; crowd?: number; lineup?: boolean; make: (s: Session, c: Setup<T>, v: Vehicle) => Shift<T>; done?: (o: Outcome) => void }): Plan {
  const step: StepScript = {
    tick: (s, dt) => { const sh = s.data.shift as Shift<T> | undefined; if (sh && !shiftAllowed(s)) { s.fail('Nothing to do here right now'); return; } sh?.frame(dt); if (s.live) sh?.settle(dt); },
    hide: () => !!current?.unguided,
    draw: (s, fx) => (s.data.shift as Shift<T> | undefined)?.draw(fx),
  };
  let current: Shift<T> | undefined;
  return {
    reward: c.pay, ...(o.lineup ? { from: c.start.lane } : {}), vehicle: { kind: o.kind, at: c.start.lane, yaw: c.start.yaw, seat: true, color: o.color, room: c.room },
    steps: [{ type: 'custom', text: o.text, at: o.first, radius: 10, time: o.time, script: step }],
    script: {
      ...stageOf(c),
      police: false, traffic: o.traffic ?? 0.5, ...(o.crowd !== undefined ? { crowd: o.crowd } : {}), ...(o.lineup ? { countdown: 3 } : {}), timeout: o.timeout,
      begin(s) {
        if (!shiftAllowed(s) || !keepCalls(s, c.plan)) { s.fail('Nothing to do here right now'); return; }
        if (!s.ride) { s.fail('No vehicle could reach you here'); return; }
        current = s.data.shift = o.make(s, c, s.ride);
        current.start();
      },
      tick(s, dt) { if (s.elapsed <= 0) { current?.lineup(); current?.stage.tick(dt); } },
      end(s, success) {
        if (current) { if (!success && !keepsStreak(s)) new Career(s.eco, s.activity.id).lose(); current.retire(success); }
        if (!keepsStreak(s)) o.done?.({ id: s.activity.id, success, level: c.level, ride: current?.ride ?? null });
        current = undefined;
      },
    },
  };
}

export const wageFor = (seconds: number, level: number) => kit.wage(seconds, levelRate(level));
