import type { GameEvents } from '../../../core/types.ts';
import '../../audio/api.ts';
import '../../feedback/api.ts';
import '../../fx/api.ts';
import '../../interiors/api.ts';
import '../../player/api.ts';
import type { Vehicle } from '../api.ts';
import type { Flank, HitKind, Spot3, TakedownCause, TakedownHit, TakedownPit } from './api.ts';
import { bodyOf, clamp, gapBetween, live, type Body, type Bout, type Part } from './core.ts';
import { Effects } from './feedback/effects.ts';
import { Feel } from './feedback/feel.ts';
import { Hud, TONES, type View } from './feedback/hud.ts';
import { Sounds } from './feedback/sound.ts';
import { closingSpan, Company, idleKnock, PATIENCE, searching, toldElsewhere, topsUp } from './hard-td-feel/company.ts';
import { afterAll, ends, holding, mayVoice, spins, voiced, type Moment } from './feedback/voiced.ts';
import { endCall, catchCall, escapedCall, force, hitCall, holdWord, notch, pitCall, plume, recoveredCall, scrub, steerFor, title, type Call, type Role, type Seam, seam } from './feedback/model.ts';

const SIGHT = 110, REACH = 120, VIEW = 300;

interface Pending { mute?: boolean; voiced?: boolean; kind: HitKind; by: Vehicle | null; k: number; damage: number; at: Spot3; due: number; seam: Seam; role: Role; native: number }

let faults = 0;
function guard(f: () => void) { try { f(); } catch (e) { if (faults++ < 3) console.warn('[takedown feedback]', e); } }

const drives = (v: Vehicle | null | undefined) => !!v && v.driver === 'player';

class Show {
  private b: Bout;
  private fx: Effects | null; private snd: Sounds | null; private feel: Feel; private hud: Hud | null = null;
  private off: (() => void)[] = [];
  private timers: { at: number; f: () => void }[] = [];
  private t = 0;
  private who: string;
  private other = {} as Body;
  private pending: Pending[] = [];
  private crash = { t: -9, force: 0, other: null as Vehicle | null };
  private spun: { by: Vehicle | null; flank: Flank; quality: number; t: number; told: boolean } | null = null;
  private yaw: number; private spin = 0; private slide = 0;
  private part: Role = null; private partAt = -99;
  private holdBy: Vehicle | null = null; private holdWas = 0; private peak = 0; private beat = 0; private slipping = false; private held = false; private holdAt = -9;
  private grip = {} as Seam;
  private alarm: { t: number; span: number; n: number } | null = null;
  private readyLeft = 0; private readyDir: -1 | 1 = 1; private readyAt = -9;
  private downFor = 0; private caughtAt = -9;
  private over = false;
  private co: Company; private last: Pending | null = null; private struckAt = -9; private landedAt = -9;
  private view: View = { role: 'hunter', name: '', health: 1, down: false, hold: null, pit: 0, fuse: -1 };
  private meter = { word: '', value: 0, slipping: false, done: false };

  constructor(b: Bout) {
    this.b = b;
    const ctx = b.ctx, S = ctx.services;
    this.who = title(b.opts.name, b.target);
    this.yaw = b.target.yaw;
    this.fx = typeof S.fx?.emit === 'function' ? new Effects(ctx, S.fx, b.target) : null;
    this.snd = typeof S.audio?.play === 'function' ? new Sounds(S.audio, b.target, (s, f) => this.later(s, f)) : null;
    this.feel = new Feel(ctx);

    this.on('takedown:hit', (e) => this.hit(e));
    this.on('takedown:pitwarn', (e) => this.threat(e.by, e.flank, e.seconds));
    this.on('takedown:pit', (e) => this.pit(e));
    this.on('takedown:recovered', () => this.recovered());
    this.on('takedown:holding', (e) => this.holding(e.kind, e.by));
    this.on('takedown:escaped', () => this.escaped());
    this.on('takedown:pinned', (e) => this.caught('pin', e.by));
    this.on('takedown:boxed', (e) => this.caught('box', e.by));
    this.on('takedown:disabled', (e) => this.end(e.cause, e.by));
    this.co = new Company(b, () => this.fled(), guard);
    if (this.fx) this.fx.spared = () => this.co.threw;
    const off = ctx.events.on('vehicle:crash', (e) => guard(() => this.crashed(e)));
    if (typeof off === 'function') this.off.push(off);
  }

  private on<K extends 'takedown:hit' | 'takedown:pitwarn' | 'takedown:pit' | 'takedown:recovered' | 'takedown:holding' | 'takedown:escaped' | 'takedown:pinned' | 'takedown:boxed' | 'takedown:disabled'>(k: K, f: (e: GameEvents[K]) => void) {
    const off = this.b.ctx.events.on(k, (e) => { if (!this.over && e?.takedown === this.b.handle) guard(() => f(e)); });
    if (typeof off === 'function') this.off.push(off);
  }
  private unless(k: Moment, name: keyof GameEvents, f: (snd: Sounds) => void) {
    const snd = this.snd, ctx = this.b.ctx;
    if (!snd) return;
    if (!mayVoice(ctx)) { f(snd); return; }
    const role = snd.role;
    afterAll(ctx, name, () => guard(() => { if (!voiced(ctx, this.b.handle, k, !!role)) { snd.role = role; f(snd); } }));
  }
  private later(s: number, f: () => void) { if (this.timers.length < 24) this.timers.push({ at: this.t + s, f }); }
  private get ground() { return this.fx?.ground ?? 'hard'; }


  private get eye() { const c = this.b.ctx; return c.services.player?.position ?? c.camera?.position ?? null; }
  private far() { const e = this.eye, p = this.b.target.position; return e ? Math.hypot(e.x - p.x, e.z - p.z) : 0; }
  private get seen() { return this.far() < SIGHT; }

  private roleIn(by: Vehicle | null): Role {
    const r: Role = drives(this.b.target) ? 'hunted' : drives(by) ? 'hunter' : null;
    if (r) { this.part = r; this.partAt = this.t; }
    return r;
  }
  private role(): Role {
    const b = this.b;
    if (drives(b.target)) return 'hunted';
    if (this.part === 'hunted') return b.state === 'down' ? 'hunted' : null;
    const car = b.ctx.services.vehicles?.current ?? b.ctx.services.player?.vehicle;
    if (!car || this.far() > REACH) return null;
    if (!b.opts.attackers || b.foes.some((f) => f.v === car || drives(f.v))) return 'hunter';
    return this.part === 'hunter' && this.t - this.partAt < 15 ? 'hunter' : null;
  }
  private as(r: Role) { if (this.snd) this.snd.role = r; return r; }
  private say(r: Role, c: Call) { if (r) this.screen()?.say(this, c); }
  private screen() { if (!this.hud && !this.over) { this.hud = Hud.of(this.b.ctx); this.hud?.join(this); } return this.hud; }
  private color(r: Role) { return r === 'hunted' ? TONES.bad : TONES.cool; }
  private body(v: Vehicle) { return this.b.foes.find((f) => f.v === v) ?? bodyOf(v, this.other); }


  private crashed(e: GameEvents['vehicle:crash']) {
    const t = this.b.target;
    if (e.vehicle !== t && e.other !== t) return;
    const other = (e.vehicle === t ? e.other : e.vehicle) ?? null;
    this.crash = { t: this.t, force: Math.abs(e.force) || 0, other };
    for (const p of this.pending) if (p.by === other && p.native < 0) { p.native = this.crash.force; p.due = this.t; }
  }

  private hit(e: TakedownHit) {
    const b = this.b, role = this.roleIn(e.by);
    if (!role && !this.seen) return;
    if (idleKnock(b, e.kind, e.damage)) return;
    const a = e.by ? this.body(e.by) : null;
    const s: Seam = a ? seam(b.me, a, e.kind) : { x: e.at.x, z: e.at.z, nx: b.me.fx, nz: b.me.fz, half: b.me.hw, side: 1, along: 0 };
    const recent = this.t - this.crash.t < 0.3 && this.crash.other === e.by;
    const gap = a && !recent ? gapBetween(a, b.me).gap : 0;
    const wait = recent || !a || e.kind === 'pit' ? 0 : clamp(Math.max(0, gap) / Math.max(2, e.speed) + 0.12, 0.12, PATIENCE);
    const p: Pending = { kind: e.kind, by: e.by, k: force(e.kind, e.speed, e.damage), damage: e.damage, at: e.at, due: this.t + wait, seam: s, role, native: recent ? this.crash.force : -1 };
    this.last = p; this.struckAt = this.t;
    if (this.snd && mayVoice(b.ctx)) {
      afterAll(b.ctx, 'takedown:hit', () => guard(() => { p.voiced = voiced(b.ctx, b.handle, 'hit'); if (wait <= 0) this.land(p); }));
      if (wait > 0) this.pending.push(p);
      return;
    }
    if (wait > 0) this.pending.push(p); else this.land(p);
  }

  private land(p: Pending) {
    const b = this.b, s = p.seam, native = p.native >= 0;
    this.fx?.hit(b.me, s, p.kind, p.k, native ? clamp((p.native - 1.5) / 24) : -1);
    this.as(p.role);
    this.landedAt = this.t;
    if (this.snd) this.snd.echo = p.native;
    if (!p.voiced && !p.mute) this.snd?.hit(p.kind, p.k, p.at, native, !!p.role, this.ground);
    if (!p.role) return;
    const way = p.role === 'hunted' ? 1 : -1;
    this.feel.hit(p.kind, p.k, s.nx * way, s.nz * way, native, p.role);
    if (p.kind !== 'pit') { if (b.state !== 'down' && (p.damage >= 0.01 || p.role !== 'hunted')) this.say(p.role, hitCall(p.role, p.kind, p.damage)); }
    else if (this.spun && this.t - this.spun.t < 0.3 && this.spun.told && b.state !== 'down') this.say(p.role, pitCall(p.role, this.spun.quality, p.damage));
  }
  private flush(all = false) {
    if (!this.pending.length) return;
    const due = this.pending.filter((p) => all || p.due <= this.t);
    if (!due.length) return;
    this.pending = this.pending.filter((p) => !due.includes(p));
    for (const p of due) this.land(p);
  }

  hurt(amount: number) {
    if (this.b.integrity <= 1e-6 && this.b.opts.wreckEnds !== false) return;
    if (this.last && topsUp(this.t, this.struckAt)) { this.topUp(this.last, amount); return; }
    if (amount < 0.03) return;
    const r = this.as(this.role());
    if (!r && !this.seen) return;
    const k = clamp(amount / 0.3);
    this.fx?.jolt(this.b.me, k); this.snd?.jolt(k);
    if (r) this.feel.jolt(k);
  }

  private topUp(p: Pending, amount: number) {
    if (!(amount > 0)) return;
    p.damage += amount;
    if (this.pending.includes(p) || !p.role || this.b.state === 'down') return;
    if (p.kind !== 'pit') this.hud?.amend(this, hitCall(p.role, p.kind, p.damage));
    else if (this.spun?.told) this.hud?.amend(this, pitCall(p.role, this.spun.quality, p.damage));
  }
  private fled() { this.hud?.hush(this); }

  private pit(e: TakedownPit) {
    const r = this.as(this.roleIn(e.by)), t = this.b.me, q = clamp(e.quality ?? 0.5);
    this.spun = { by: e.by, flank: e.flank, quality: q, t: this.t, told: !!r };
    this.readyLeft = 0; this.alarm = null;
    this.slide = Math.max(this.slide, 0.6);
    if (!r) return;
    const o = e.flank === 'left' ? 1 : -1;
    if (!spins(this.b.ctx, this.b.target, e.by)) this.snd?.pit(q);
    this.feel.pit(r, q, -t.fz * o, t.fx * o);
    this.say(r, pitCall(r, q));
  }

  private recovered() {
    const r = this.as(this.role());
    if (!r && !this.seen) return;
    this.fx?.launch(this.b.me, 3); this.snd?.recovered(this.ground);
    if (r) { this.feel.recovered(r); this.say(r, recoveredCall(r)); }
  }


  private holder(): Body | null {
    const b = this.b;
    if (this.holdBy) { const f = b.foes.find((x) => x.v === this.holdBy); if (f) return f; }
    let best: Body | null = null, d = 12;
    for (const f of b.foes) { const g = Math.hypot(f.x - b.me.x, f.z - b.me.z); if (g < d) { d = g; best = f; } }
    return best;
  }
  private gripOf(): Seam | null {
    const a = this.holder(), t = this.b.me;
    if (!a) return null;
    const along = Math.abs(((a.x - t.x) * t.fx + (a.z - t.z) * t.fz) / t.hl), across = Math.abs(((a.z - t.z) * t.fx - (a.x - t.x) * t.fz) / t.hw);
    return seam(t, a, along > across ? 'rear' : 'side', this.grip);
  }
  private holdRole(kind: 'pin' | 'box', by: Vehicle | null): Role {
    const r = this.roleIn(by);
    if (r || kind !== 'box') return r;
    const t = this.b.me, mine = this.b.foes.find((f) => drives(f.v) && Math.hypot(f.x - t.x, f.z - t.z) < 12);
    return mine ? this.roleIn(mine.v) : null;
  }

  private holding(kind: 'pin' | 'box', by: Vehicle | null) {
    this.holdBy = by; this.peak = this.b.hold; this.beat = notch(this.b.hold); this.held = false; this.slipping = false;
    const r = this.as(this.holdRole(kind, by));
    if (this.t - this.holdAt < 1.5 || (!r && !this.seen)) return;
    this.holdAt = this.t;
    this.unless('hold', 'takedown:holding', (s) => s.holding(kind));
    if (r) this.feel.holding(r);
  }

  private escaped() {
    const peak = this.peak, r = this.as(this.role());
    this.peak = this.beat = 0; this.held = this.slipping = false; this.holdBy = null;
    if (peak < 0.2 || (!r && !this.seen)) return;
    this.fx?.launch(this.b.me, 5); this.unless('escape', 'takedown:escaped', (s) => s.escaped(this.ground));
    if (r) { this.feel.escaped(r); this.say(r, escapedCall(r)); }
  }

  private caught(kind: 'pin' | 'box', by: Vehicle | null) {
    this.held = true; this.caughtAt = this.t; this.holdBy = by ?? this.holdBy;
    const r = this.as(this.holdRole(kind, by));
    this.rest();
    if (!r && !this.seen) return;
    this.fx?.caught(this.b.me, this.gripOf(), kind, r === 'hunted' ? TONES.bad : TONES.good);
    if (this.b.opts.holdEnds === false || !ends(this.b.ctx, this.b.handle, this.b.target, by, !!r)) this.snd?.caught(kind, by);
    if (r) { this.feel.caught(kind); if (this.b.opts.holdEnds === false) this.say(r, catchCall(r, kind)); }
  }
  private rest() { this.fx?.squeeze(null, 0); this.snd?.strain(null, 0); }

  private end(cause: TakedownCause, by: Vehicle | null) {
    for (const p of this.pending) if (p.native < 0 && (cause === 'wreck' || cause === 'pit')) p.mute = true;
    this.flush(true);
    this.timers.length = 0;
    this.rest();
    this.readyLeft = 0; this.alarm = null; this.downFor = 0;
    const r = this.as(this.roleIn(by) ?? this.role());
    if (r) this.part = r;
    if (!r && !this.seen) return;
    const hold = cause === 'pin' || cause === 'box';
    if (hold && this.t - this.caughtAt > 0.5) {
      this.fx?.caught(this.b.me, this.gripOf(), cause, r === 'hunted' ? TONES.bad : TONES.good);
      this.unless('end', 'takedown:disabled', (s) => s.caught(cause, by));
    } else if (cause === 'wreck' || cause === 'pit') this.fx?.wreck(this.b.me, r ? (r === 'hunted' ? TONES.bad : TONES.gold) : null);
    if (toldElsewhere(this.b, cause)) return;
    const again = this.t - this.landedAt < 0.1 && this.last?.kind === 'pit';
    this.unless('end', 'takedown:disabled', (s) => s.end(cause, again));
    if (r) { this.feel.end(r, cause); this.screen()?.say(this, endCall(r, cause, this.who), closingSpan(this.b)); }
  }


  tick(dt: number) {
    const b = this.b, t = b.me, down = b.state === 'down';
    this.t += dt;
    this.flush();
    if (this.timers.length) {
      const due = this.timers.filter((x) => x.at <= this.t);
      if (due.length) { this.timers = this.timers.filter((x) => x.at > this.t); for (const x of due) x.f(); }
    }
    const d = Math.atan2(Math.sin(b.target.yaw - this.yaw), Math.cos(b.target.yaw - this.yaw));
    this.yaw = b.target.yaw;
    const w = live(b.target)?.angvel?.().y ?? d / dt;
    this.spin += ((Math.abs(w) < 15 ? w : 0) - this.spin) * (1 - Math.exp(-dt * 12));
    if (down) this.downFor += dt;

    const far = this.far(), near = far < SIGHT;
    const role = this.as(down && this.part === 'hunted' ? 'hunted' : this.role());

    const kind = !down ? b.holdKind : null, h = clamp(b.hold);
    if (kind) {
      if (h > this.holdWas + 1e-5) this.slipping = false; else if (h < this.holdWas - 1e-5) this.slipping = true;
      this.peak = Math.max(this.peak, h);
      const n = notch(h), hr = this.holdRole(kind, this.holdBy), active = !this.slipping && !this.held && h < 1;
      if (n > this.beat) {
        this.beat = n;
        if (near || hr) this.fx?.press(t, this.gripOf(), kind, h, this.color(hr));
        const theirs = !!this.snd && holding(b.ctx, b.handle);
        if ((near || hr) && !theirs) { this.as(hr); this.snd?.beat(kind, n); }
        if (hr) this.feel.beat(hr, n);
      } else if (h < this.beat / 4 - 0.12) this.beat = n;
      const on = active && far < 60;
      this.fx?.squeeze(on && kind === 'pin' ? this.gripOf() : null, 0.3 + h * 0.7);
      this.snd?.strain(on && !holding(b.ctx, b.handle) ? kind : null, h);
    } else if (this.holdWas > 0 && !down) { this.rest(); this.peak = this.beat = 0; this.held = false; }
    this.holdWas = kind ? h : 0;

    const spinning = b.state === 'spinning' || (down && b.cause === 'pit' && this.downFor < 2.5);
    const want = spinning ? scrub(t, this.spin) : kind === 'pin' && !this.slipping && !this.held ? 0.08 + h * 0.12 : 0;
    this.slide += (want - this.slide) * (1 - Math.exp(-dt * (want > this.slide ? 14 : 5)));
    if (this.slide < 0.02) this.slide = 0;

    const wrecked = down && (b.cause === 'wreck' || b.cause === 'pit');
    const wear = wrecked ? Math.min(b.integrity, 0.1) : b.integrity;
    const fade = (down ? 1 - clamp((this.downFor - 8) / 6) : 1) * (role === 'hunted' ? 0.7 : 1);
    this.fx?.tick(t, dt, wear, this.slide, near ? fade : 0, near, this.t);
    if (this.snd) {
      const voiced = role === 'hunted' && b.target.health < 50;
      this.snd.hiss(far < 30 && !voiced && this.ground !== 'water' ? Math.max(plume(wear).steam, wrecked ? 0.8 : 0) * fade : 0);
    }

    this.ready(role, dt);
    this.show(role, far, dt);
  }

  private threat(by: Vehicle | null, flank: Flank, seconds: number) {
    if (this.as(this.roleIn(by)) !== 'hunted') return;
    this.alarm = { t: this.t, span: clamp(seconds || 1, 0.3, 4), n: 0 };
    this.readyDir = steerFor(flank); this.readyLeft = 0.3; this.readyAt = this.t;
    this.snd?.threat(by);
    this.feel.threat(flank === 'left' ? -1 : 1);
  }

  private ready(role: Role, dt: number) {
    const b = this.b, p = b.state === 'down' || b.state === 'spinning' ? null : b.pitReady;
    const r: Role = !p ? null : role === 'hunted' ? 'hunted' : drives(p.by) ? 'hunter' : null;
    if (p && r) {
      this.readyDir = steerFor(p.flank);
      const A = this.alarm;
      if (A && A.n < 2 && this.t - A.t >= (A.span * (A.n + 1)) / 3) { this.as(r); this.snd?.closing(++A.n); }
      if (this.readyLeft <= 0 && this.t - this.readyAt > 2.5) { this.readyAt = this.t; this.as(r); this.snd?.ready(); this.feel.ready(r); }
      this.readyLeft = 0.3;
    } else if (this.alarm && this.t - this.alarm.t > 0.05) { this.alarm = null; this.readyLeft = 0; }
    else this.readyLeft = b.state === 'spinning' || b.state === 'down' ? 0 : Math.max(0, this.readyLeft - dt);
  }

  private show(role: Role, far: number, dt: number) {
    const b = this.b, S = b.ctx.services, down = b.state === 'down', V = this.view;
    let r = role;
    if (!r && !down && far < VIEW && !drives(b.target)) {
      const car = S.vehicles?.current;
      if (car && (!b.opts.attackers || b.foes.some((f) => f.v === car))) r = 'hunter';
    }
    const kind = down ? (b.cause === 'pin' || b.cause === 'box' ? b.cause : null) : b.holdKind;
    const health = r === 'hunted' && (b.opts.showDamage !== false || b.integrity >= 1) ? null : b.integrity;
    const on = !!r && !this.co.fled && !searching(b) && (!down || this.downFor < (closingSpan(b) || 2.6)) && !S.interiors?.inside && !S.player?.dead && (health !== null || !!kind || this.readyLeft > 0);
    if (on && r) {
      V.role = r; V.name = r === 'hunted' ? 'Your car' : this.who; V.health = health !== null && down ? 0 : health; V.down = down;
      V.pit = this.readyLeft > 0 && !kind ? this.readyDir : 0;
      V.fuse = this.alarm && V.pit ? 1 - clamp((this.t - this.alarm.t) / this.alarm.span) : -1;
      if (kind) {
        const M = this.meter, done = down || this.held;
        M.word = holdWord(r, kind, this.slipping, done); M.value = done ? 1 : b.hold; M.slipping = !done && this.slipping; M.done = done;
        V.hold = M;
      } else V.hold = null;
      this.screen()?.offer(this, (r === 'hunted' ? 1000 : 0) + (kind && !down ? 200 : 0) + (down ? 100 : 0) - far, V, dt);
    } else this.hud?.withdraw(this);
    this.hud?.tick(dt);
  }

  close() {
    if (this.over) return;
    this.over = true;
    for (const off of this.off) off();
    this.co.close();
    this.off.length = this.timers.length = this.pending.length = 0;
    guard(() => this.fx?.clear());
    guard(() => this.snd?.clear());
    guard(() => this.hud?.leave(this));
    this.hud = null;
  }
}

const of = (b: Bout): Show | undefined => b.mem.feedback;

export const feedback: Part = {
  begin(b) {
    const S = b.ctx.services;
    if (b.opts.feedback === false || typeof b.ctx.events?.on !== 'function' || !(S.fx || S.audio || S.player)) return;
    guard(() => { b.mem.feedback = new Show(b); });
  },
  hurt(b, amount, c) { const s = of(b); if (s && !c) guard(() => s.hurt(amount)); },
  tick(b, dt) { const s = of(b); if (s) guard(() => s.tick(dt)); },
  end(b) { of(b)?.close(); delete b.mem.feedback; },
};
