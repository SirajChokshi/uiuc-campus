import { mayAnswer } from '../audio/peaceful-audio/events.ts';
import { underfoot } from '../../core/paved-floors.ts';
import { BINDINGS } from '../../core/input.ts';
import type { Ctx, GameEvents } from '../../core/types.ts';
import type { Vehicle } from '../vehicles/api.ts';
import { calledOff, onceSeated, watchIgnition } from '../vehicles/nsound/ignition.ts';
import type { CueChannel, CueName } from './api.ts';
import { cheers } from '../fx/nhome/festive.ts';
import { MEDALS } from './cues.ts';
import type { AutoOpts, Director } from './director.ts';
import { RANK } from './haptics.ts';
import { wasLost } from './nhome/outcome.ts';
import { FIRMNESS, Passes, groundOf, ramp, textureOf, type Ground, type Mover, type Texture } from './sense.ts';

const FEEL: readonly CueChannel[] = ['rumble'];
const LEAN: readonly CueChannel[] = ['rumble', 'camera'];
const VIEW: readonly CueChannel[] = ['camera'];
const NONE: readonly CueChannel[] = [];
const WEAR: Record<string, number> = { ok: 0, damaged: 1, critical: 2, wrecked: 3, flooded: 3 };
const QUIET: readonly CueChannel[] = ['sound'];
const STAGED = /story|basketball|field_goals|disc|drumline/;
const isTwo = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';

interface Later {
  'skate:combo': { points: number; count: number };
  'skate:mount': object;
  'player:traverse': { kind: string; height: number };
  'player:knocked': object;
  'police:cited': { fine: number };
  'melee:hit': object;
  'vehicle:scrape': { phase: string };
  'world:prop-broken': { vehicle?: Vehicle; prop?: { mass?: number }; speed?: number };
  'activity:stranded': { stranded: boolean };
  'activity:failed': { cause: string };
  'activity:abandon': object;
}

export class Hooks {
  private ctx: Ctx;
  private d: Director;
  private faults = 0;
  private keyed = -9;
  private hushUntil = 0;
  private endedAt = -9;
  private cause = '';
  private wear = new WeakMap<Vehicle, number>();
  private boarded = -9;
  private wanted: number;
  private health: number;
  private beat = 0;
  private beats = 0;
  private left = -1;
  private stamina: number;
  private winded = false;
  private buffs = 0;
  private slow = 0;
  private searching = false;
  private car: Vehicle | null = null;
  private boosting = false;
  private boosted = -9;
  private eased = -9;
  private gear = 0;
  private shifted = -9;
  private ground: Ground = 'smooth';
  private sense = 0;
  private tex: Texture = { level: 0, every: 0.2, ms: 60 };
  private passes = new Passes();
  private me: Mover = { id: 0, x: 0, z: 0, vx: 0, vz: 0, hw: 0.35, hl: 0.35 };
  private other: Mover = { id: 0, x: 0, z: 0, vx: 0, vz: 0, hw: 1, hl: 2 };
  private pace = 0;
  private px = 0;
  private pz = 0;
  private scuffed = -9;

  constructor(ctx: Ctx, d: Director) {
    this.ctx = ctx; this.d = d;
    this.wanted = ctx.services.police?.level ?? 0;
    this.health = ctx.state.health; this.stamina = ctx.state.stamina;
    this.bind();
  }

  get errors() { return this.faults; }
  guard(f: () => void) {
    try { f(); } catch (e) { if (this.faults++ < 3) console.warn('[feedback]', e); }
  }
  private on<K extends keyof GameEvents>(k: K, f: (e: GameEvents[K]) => void) {
    this.ctx.events.on(k, (e) => this.guard(() => { if (!e) return; this.muted = !mayAnswer(k, e); try { f(e); } finally { this.muted = false; } }));
  }
  private later<K extends keyof Later>(k: K, f: (e: Later[K]) => void) { this.on(k as keyof GameEvents, f as never); }

  private get S() { return this.ctx.services; }
  private get P() { return this.ctx.services.player; }
  private get now() { return this.ctx.time; }
  private get hushed() { return this.now < this.hushUntil || !!this.P?.dead; }
  private mine(v?: Vehicle | null) { return !!v && (v === this.P.vehicle || v === this.car); }
  private muted = false;
  private cue(name: CueName, o: AutoOpts = {}) { const c = o.skip || o.only ? o : { ...o, only: FEEL }; this.d.cue(name, this.muted ? { ...c, sound: false } : c, true); }
  private shaken(a: number) { if (!this.d.haptics.sees) this.d.haptics.yieldTo(Math.min(1, a * 1.3), 100 + a * 300); }
  private get chased() { return typeof (this.S.police as { startChase?: unknown } | undefined)?.startChase === 'function'; }

  private bind() {
    const { ctx, d } = this;

    this.on('activity:start', () => { this.cause = ''; this.cue('start'); });
    this.later('activity:stranded', (e) => { if (e.stranded && !this.hushed) this.cue('warn', { strength: 0.4 }); });
    this.later('activity:failed', (e) => { this.cause = e.cause ?? 'fail'; });
    this.later('activity:abandon', () => { this.cause = 'quit'; });
    this.on('activity:checkpoint', (e) => {
      if (e.index + 1 >= e.total) return;
      const fast = !!this.P.vehicle && Math.abs(this.P.vehicle.speed) > 8;
      this.cue(e.activity?.kind === 'delivery' ? 'pickup' : 'checkpoint', { only: fast ? LEAN : FEEL, strength: 0.35 + 0.35 * ramp(0, 1, (e.index + 1) / Math.max(1, e.total)) });
    });
    this.on('activity:collected', (e) => this.cue('collect', { strength: e.found === e.total ? 0.9 : e.found % 10 === 0 ? 0.7 : 0.4 }));
    this.on('activity:discovered', (e) => {
      const milestone = e.total > 0 && (e.found === e.total || e.found % 10 === 0);
      if (this.S.activities?.active && !milestone) return this.cue('discover', { strength: 0.15 });
      this.cue('discover', milestone ? { strength: 0.7, skip: QUIET } : { strength: 0.35 });
    });
    this.on('activity:tip', (e) => this.cue('pickup', { strength: 0.25 + 0.07 * (e.stars || 0) }));
    this.on('activity:end', (e) => {
      this.endedAt = this.now; this.left = -1;
      const cause = this.cause; this.cause = '';
      const skip: CueChannel[] = STAGED.test(e.activity?.kind ?? '') || this.now < 1 ? ['sound', 'gesture'] : ['sound'];
      if (e.success) {
        const m = e.medal && Object.hasOwn(MEDALS, e.medal) ? MEDALS[e.medal] : null;
        const gesture = cheers(e.activity?.kind) ? undefined : 'nod';
        if (m) this.cue('medal', { skip: [...skip, 'fx'], gesture, pattern: m.rumble, strength: m.strength });
        else this.cue('success', { skip: [...skip, 'fx'], gesture });
        return;
      }
      this.cue('fail', { skip, when: () => {
        if (this.hushed || this.S.activities?.active) return false;
        if (cause) return cause !== 'quit' && cause !== 'died' && cause !== 'busted';
        const A = this.S.activities;
        return wasLost(ctx.events, e) ?? (!A || A.retryable === undefined || !!A.retryable || this.lastLeft <= 0.5);
      } });
    });
    this.on('activity:levelup', () => {
      const masked = this.now - this.endedAt < 1;
      if (masked) this.cue('level_up', { only: ['sound', 'rumble'], delay: 2.4, strength: 0.6, apart: true, when: () => !this.hushed });
      else this.cue('level_up', { skip: QUIET });
    });
    this.on('money:change', (e) => {
      if (!e.delta || /fine/i.test(e.reason ?? '')) return;
      this.cue(e.delta > 0 ? 'money' : 'spend', { strength: 0.25 + 0.6 * ramp(5, 250, Math.abs(e.delta)) });
    });
    this.on('shop:purchase', () => this.cue('pickup', { strength: 0.4 }));

    this.on('player:land', (e) => {
      const v = e.speed || 0;
      const soft = FIRMNESS[groundOf(e.surface)];
      if (v > 9) {
        if (d.haptics.sees) this.cue('land', { pattern: [[0, (0.3 + 0.35 * ramp(9, 16, v)) * (0.6 + 0.4 * soft), 130]] });
        else this.shaken(0.3);
        return;
      }
      if (v < 4) return;
      this.cue('land', { strength: 0.6 * ramp(3, 11, v), pattern: [[0, 0.3 * soft, 70 + v * 4]] });
    });
    this.on('player:damaged', (e) => { this.shaken(Math.min(0.8, Math.max(0.15, (e.amount || 0) / 40))); this.beats = 0; });
    this.on('ped:hit', (e) => { if (e.byPlayer) { this.shaken(0.25); this.d.holdGesture(); } });
    this.on('player:attack', () => this.d.holdGesture());
    this.later('player:knocked', () => this.d.holdGesture());
    this.later('melee:hit', () => { this.shaken(0.3); this.d.holdGesture(); });

    const down = () => { d.reset(); this.hushUntil = this.now + 8; };
    this.on('player:died', down);
    this.on('police:busted', down);
    this.on('player:respawn', () => { this.hushUntil = this.now + 2; this.health = ctx.state.health; });
    this.on('home:respawn', () => { this.hushUntil = this.now + 2; });
    this.on('home:sleep', () => { this.hushUntil = this.now + 2; });
    this.on('player:teleport', () => { this.passes.reset(this.now); this.pace = 0; });
    this.on('game:pause', (e) => { if (e.paused) d.haptics.stop(); });
    this.on('transit:board', () => this.cue('enter', { strength: 0.3 }));
    this.on('transit:alight', () => { if (!this.hushed) this.cue('exit', { strength: 0.3 }); });
    this.later('skate:combo', (e) => { if (e.count > 1) this.cue('combo', { strength: ramp(200, 4000, e.points) }); });
    this.later('skate:mount', () => this.cue('enter', { strength: 0.3 }));
    this.later('player:traverse', (e) => this.cue('bump', { strength: 0.2 + 0.4 * ramp(0.5, 1.8, e.height || 1) }));

    this.on('police:level', (e) => this.setWanted(e.level));
    this.on('police:search', (e) => {
      const again = !e.searching && this.searching && (this.S.police?.level ?? this.wanted) > 0;
      this.searching = !!e.searching;
      if (again && !this.chased) d.after(0.1, () => { if (this.wanted > 0 && d.since('alert') > 2) this.cue('alert', { strength: 0.25 }); });
    });
    this.on('police:escaped', (e) => { this.wanted = 0; this.searching = false; if (!this.hushed) this.cue('escape', { only: this.chased ? VIEW : LEAN, strength: 0.4 + 0.12 * (e.level || 1) }); });
    this.later('police:cited', () => this.cue('refuse'));

    watchIgnition(ctx);
    this.on('vehicle:enter', (e) => {
      const v = e.vehicle;
      if (!v) return;
      this.boarded = this.now;
      if (e.stolen) { this.shaken(0.15); return; }
      const two = isTwo(v) || !!this.S.vehicles?.ride;
      if (!two && onceSeated(ctx, e, () => this.cue('enter', { strength: 0.5, when: () => this.P.vehicle === v && !this.hushed }))) return;
      this.cue('enter', { delay: two ? 0 : 0.5, strength: two ? 0.3 : 0.5, when: () => this.keyedRecently && this.P.vehicle === v });
    });
    this.on('vehicle:exit', (e) => !calledOff(ctx, e.vehicle) && this.cue('exit', { strength: 0.4, delay: 0.05, when: () => this.keyedRecently && !this.hushed }));
    this.on('vehicle:bailout', () => this.shaken(0.5));
    this.on('vehicle:locked', () => this.cue('refuse'));
    this.on('vehicle:crash', (e) => {
      const f = Math.abs(e.force) || 5, a = Math.min(1, Math.max(0.1, f / 20));
      if (this.mine(e.vehicle) || this.mine(e.other)) {
        this.shaken(a);
        this.passes.touched((this.mine(e.vehicle) ? e.other : e.vehicle)?.id, this.now);
        if (f > 10 && this.P.mode === 'drive') {
          const wait = (100 + a * 300) / 1000 + 0.02;
          this.cue('impact', { delay: wait, strength: 0.5, apart: true, tail: true, pattern: [[0, 0.35 * a + 0.1, 140], [0.15, 0.18 * a + 0.06, 160]], when: () => !this.P.dead });
        }
        return;
      }
      if (f < 8 || !Number.isFinite(e.x)) return;
      const p = this.P.position, far = Math.hypot(e.x - p.x, e.z - p.z);
      if (far < 18) this.cue('bump', { strength: 0.5 * (1 - far / 18) * ramp(6, 20, f), pattern: [[0, 0.3, 120]] });
    });
    this.later('vehicle:scrape', (e) => { if (e.phase === 'hold') d.haptics.expectGrit(); });
    this.later('world:prop-broken', (e) => {
      if (e.vehicle && e.vehicle === this.P.vehicle) this.cue('bump', { strength: 0.2 + 0.5 * ramp(3, 22, e.speed ?? 10) + 0.3 * ramp(25, 190, e.prop?.mass ?? 80) });
    });
    this.on('vehicle:land', (e) => {
      if (!this.mine(e.vehicle) || isTwo(e.vehicle) || !(e.force > 1.5) || !(e.airTime > 0.25)) return;
      const a = 0.08 + Math.min(1, e.force / 7) * 0.22;
      this.shaken(a);
      if (e.force > 7.5) this.cue('land', { delay: 0.08, tail: true, strength: ramp(7, 14, e.force), pattern: [[0, 0.6, 200]] });
    });
    this.on('vehicle:fall', (e) => { if (!e.up) this.shaken(0.6); });
    this.on('vehicle:hop', () => this.cue('tick', { strength: 0.3 }));
    this.on('vehicle:weave', (e) => this.cue('near_miss', { strength: 0.2 + Math.min(0.4, (e.chain || 1) * 0.05), pattern: [[0, 0.2, 60]] }));
    this.on('vehicle:condition', (e) => {
      const v = e.vehicle;
      if (!v) return;
      const wear = WEAR[e.condition] ?? 0, was = this.wear.get(v) ?? 0;
      this.wear.set(v, wear);
      if (v !== this.P.vehicle || isTwo(v) || wear <= was || wear > 2) return;
      const bad = wear === 2, at = this.now, chime = !!this.S.audio && !this.S.audio.has('dash_chime');
      this.cue('warn', {
        delay: 1.1, strength: bad ? 0.7 : 0.4, ...(chime ? { only: ['sound', 'rumble'], sound: 'bus_chime', pitch: bad ? 0.8 : 1 } : {}),
        when: () => this.P.vehicle === v && Math.abs(at - this.boarded) > 0.2,
      });
    });
    this.on('vehicle:repaired', (e) => { if (e.vehicle && e.vehicle === this.P.vehicle) this.cue('heal'); });
  }

  private get keyedRecently() { return this.now - this.keyed < 2.5; }
  private lastLeft = Infinity;

  private setWanted(level: number) {
    if (!Number.isFinite(level) || level === this.wanted) return;
    if (level > this.wanted && !this.hushed) this.cue('alert', { only: this.chased ? (this.wanted ? NONE : VIEW) : this.wanted ? FEEL : LEAN, strength: (this.wanted ? 0.2 : 0.4) + level * 0.1, delay: 0.5 });
    this.wanted = level;
  }

  input() {
    const i = this.ctx.input, opened = i.blocked && !this.blocked;
    this.blocked = i.blocked;
    if (i.blocked && !opened) return;
    const hit = (a: 'interact' | 'vehicle') => (opened ? BINDINGS[a].some((c) => i.keyPressed?.(c)) : i.pressed(a));
    const f = hit('vehicle'), e = hit('interact');
    if (f) this.keyed = this.now;
    if ((!e && !f) || this.hushed) return;
    const key = e ? 'interact' : this.P.mode === 'foot' && this.S.interiors?.inside ? 'vehicle' : '';
    if (!key) return;
    const list = this.ctx.interactions.active;
    for (let n = 0; n < list.length; n++) if (list[n].action === key) { this.cue('interact'); break; }
  }
  private blocked = false;

  update(dt: number) {
    const { ctx } = this, P = this.P, st = ctx.state;
    if (P.dead || st.health <= 0) { this.health = st.health; return; }
    if (this.S.police) this.setWanted(this.S.police.level);
    this.body(dt);
    const v = P.mode === 'drive' ? P.vehicle : null;
    if (v !== this.car) { this.car = v; this.boosting = false; this.gear = v?.gear ?? 0; this.sense = 0; this.shifted = this.now; this.passes.reset(this.now, 1.5); }
    if (v) this.drive(v, dt);
    else if (P.mode === 'foot') this.walk(dt);
    if ((this.slow -= dt) <= 0) { this.slow = 0.2; this.watch(); }
  }

  private body(dt: number) {
    const hp = this.ctx.state.health;
    if (hp - this.health > 10 && this.health > 0 && !this.hushed) {
      const calm = !this.P.vehicle && this.P.mode === 'foot';
      this.cue('heal', { strength: 0.2 + 0.5 * ramp(10, 60, hp - this.health), only: calm ? ['rumble', 'fx'] : FEEL });
    }
    this.health = hp;
    if (hp < 25) {
      if ((this.beat -= dt) <= 0) {
        this.beat = 0.7 + hp / 40;
        const fade = this.beats < 6 ? 1 : this.beats < 10 ? 0.6 : 0;
        if (fade && !this.hushed && this.d.haptics.free()) {
          this.beats++;
          this.cue('heartbeat', { strength: (1 - hp / 25) * fade, pattern: [[0, 0.22 * fade + 0.05, 70], [0.2, 0.12 * fade + 0.04, 60]] });
        }
      }
    } else this.beats = 0;

    const o = this.S.activities?.objective;
    const t = typeof o?.timeLeft === 'number' ? o.timeLeft : Infinity;
    if (o) this.lastLeft = t;
    else if (this.now - this.endedAt > 0.2) this.lastLeft = Infinity;
    const left = t === Infinity ? -1 : Math.ceil(t);
    if (left !== this.left) {
      if (this.left > left && this.left - left <= 2) {
        if (left === 10) this.cue('warn', { strength: 0.45 });
        else if (left > 0 && left <= 3) this.cue('warn', { strength: 0.9 - left * 0.2, pattern: [[0, 0.24, 50]] });
      }
      this.left = left;
    }
  }

  private watch() {
    const s = this.ctx.state.stamina;
    if (s <= 0.5 && this.stamina > 0.5 && !this.winded) { this.winded = true; this.cue('tick', { pattern: [[0, 0.16, 90], [0.16, 0.1, 120]] }); }
    else if (s >= 30) this.winded = false;
    this.stamina = s;
    const n = this.S.activities?.effects?.length ?? 0;
    if (n > this.buffs && !this.hushed && this.now > 2) this.cue('heal', { only: this.P.vehicle ? FEEL : ['rumble', 'fx'], strength: 0.35 });
    this.buffs = n;
  }

  private walk(dt: number) {
    const P = this.P, v = P.velocity;
    if (!v) return;
    const sp = Math.hypot(v.x, v.z);
    if (P.grounded === false || dt <= 0) { this.pace = 0; return; }
    this.pace = Math.max(sp, this.pace - dt * 4);
    if (sp >= this.pace - 0.01) { this.px = v.x / (sp || 1); this.pz = v.z / (sp || 1); }
    else if (this.pace > 5.2 && v.x * this.px + v.z * this.pz < this.pace * 0.5 && this.now - this.scuffed > 1) {
      this.scuffed = this.now;
      this.S.fx?.accent?.('scuff', P.position, { strength: ramp(5, 8, this.pace), dir: { x: this.px, y: 0, z: this.pz } });
      this.pace = sp;
    }
    if (!this.S.interiors?.inside) this.passing(null, v.x, v.z, sp);
  }

  private drive(v: Vehicle, dt: number) {
    const h = v.kinematic ? undefined : v.handling, i = this.ctx.input;
    const r = this.S.vehicles?.ride, ride = r && r.vehicle === v ? r : null, two = !!ride || isTwo(v);
    const sp = Math.abs(v.speed || 0);
    if (ride?.fallen) return;

    const boost = !two && v.health > 0 && (h ? h.boosting : i.held('sprint') && i.held('forward') && !i.held('jump'));
    if (boost && !this.boosting && (this.now - this.boosted > 6 || this.now - this.eased > 4)) {
      this.boosted = this.now;
      const electric = !!v.object?.userData?.electric;
      if (electric) this.cue('boost', { pattern: [[0, 0.12, 80], [0.08, 0.2, 100], [0.18, 0.26, 120], [0.3, 0.14, 140]] });
      else this.cue('boost', { delay: 0.14, apart: true, tail: true, pattern: [[0, 0.24, 110], [0.11, 0.16, 120], [0.23, 0.09, 140]] });
    }
    if (boost) this.eased = this.now;
    this.boosting = boost;

    const g = v.gear ?? 0;
    if (g !== this.gear) {
      if (!two && g > this.gear && this.gear >= 1 && (v.throttle ?? 0) > 0.8 && this.now - this.shifted > 0.8) {
        this.shifted = this.now;
        this.d.haptics.play([[0, 0.1, 40]], 1, RANK.surface + 0.5, 'shift');
      }
      this.gear = g;
    }

    const vel = this.P.velocity, air = h?.airborne || ride?.hopping;
    if ((this.sense -= dt) <= 0) {
      this.sense = 0.15;
      const W = this.S.world, p = v.position;
      this.ground = W && Math.abs(W.groundY(p.x, p.z, p.y) - p.y) < 1.5 ? groundOf(underfoot(this.ctx.services, W.surfaceAt(p.x, p.z, p.y), p.x, p.y, p.z)) : 'smooth';
    }
    if (!air && vel) {
      const slide = ride ? ride.skid : Math.max(h?.drift ?? 0, (v.slip ?? 0) * 0.8, (h?.wheelspin ?? 0) * 0.6);
      const t = textureOf(this.ground, sp, two, this.tex), H = this.d.haptics;
      if (slide > 0.35 && sp > 2.5) H.bed(0.06 + 0.12 * ramp(0.35, 1, slide), 0.16, 110, 'slide');
      else if (t.level > 0) H.bed(t.level, t.every, t.ms, this.ground);
    }
    if (vel && sp > (two ? 5 : 11)) this.passing(v, vel.x, vel.z, sp);
  }

  private passing(self: Vehicle | null, vx: number, vz: number, sp: number) {
    const all = this.S.vehicles?.all;
    if (!all) return;
    const p = this.P.position, me = this.me, o = this.other, two = !!self && isTwo(self);
    me.x = p.x; me.z = p.z; me.vx = vx; me.vz = vz;
    me.hw = self ? self.size.x / 2 : 0.35; me.hl = self ? self.size.z / 2 : 0.35;
    for (let n = 0; n < all.length; n++) {
      const c = all[n];
      if (c === self) continue;
      const dx = c.position.x - p.x, dz = c.position.z - p.z;
      if (dx > 16 || dx < -16 || dz > 16 || dz < -16 || c.size.x < 1.2 || Math.abs(c.position.y - p.y) > 3) continue;
      const cs = c.speed || 0;
      if (!self && Math.abs(cs) < 10) continue;
      o.id = c.id; o.x = c.position.x; o.z = c.position.z; o.vx = -Math.sin(c.yaw) * cs; o.vz = -Math.cos(c.yaw) * cs;
      o.hw = c.size.x / 2; o.hl = c.size.z / 2;
      const k = this.passes.check(me, sp, o, this.now, self ? 1.6 : 1.2);
      if (k > 0) this.cue('near_miss', self && !two ? { only: LEAN, strength: k, dir: { x: -dx, y: 0, z: -dz } } : { strength: k * 0.6 });
    }
  }
}
