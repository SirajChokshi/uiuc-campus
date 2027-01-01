import type { V3 } from '../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import type {} from '../api.ts';
import type {} from '../wipeout/api.ts';
import type { SlideEnd } from './api.ts';
import { FLOORS, clamp, groundAt, knockOf, stuffAhead, type Cue, type Ground, type Stuff } from './feel-ground.ts';
import { Hum, Scrape, Stir, Voices } from './feel-voice.ts';

type Ev = GameEvents['player:slide'];

export const PATIENCE = 0.75, LONGEST = 8;
const LEAP = 0.35;
const FULL = 8;

export const paceOf = (speed: number) => clamp(speed / FULL);

export function scrapeAt(g: Ground, speed: number) {
  const f = FLOORS[g], k = paceOf(speed), on = clamp((speed - 0.4) / 2);
  return { name: f.loop, level: on * f.gain * (0.35 + 0.75 * k), pitch: f.tone * (0.82 + 0.3 * k) };
}

export function dropCues(g: Ground, k: number, landed = false): Cue[] {
  const f = FLOORS[g];
  if (g === 'water') return [['splash', 0.6 + k * 0.4, 0.9]];
  const out: Cue[] = [];
  if (!landed) out.push(f.give >= 0.35 ? ['touchdown_soft', 0.7 + k * 0.5, 0.95] : ['touchdown_hard', 0.3 + k * 0.3, 1.05]);
  out.push(['impact_soft', (0.35 + k * 0.35) * (1 - f.give * 0.5), 0.85]);
  if (g === 'wood') out.push(['plank_knock', 0.8 + k * 0.5, 0.85]);
  else if (g === 'metal') out.push(['impact_metal', 0.2 + k * 0.2, 0.8]);
  out.push([f.scuff, 0.8 + k * 0.6, g === 'tile' ? 1.15 : g === 'wood' ? 0.85 : 0.9, 0.04]);
  if (!landed) out.push(['body_rustle', 0.9 + k * 0.4, 1, 0.02]);
  return out;
}

export function grainCue(g: Ground, k: number, i: number): Cue {
  const f = FLOORS[g];
  if (i % 3 === 2) return ['stride_cloth', 1 + k, 0.9];
  if (i % 3 === 1 && i > 1 && g !== 'wet' && g !== 'water') return [f.scuff, 0.35 + k * 0.5, g === 'tile' ? 1.1 : 0.85];
  return [f.grain, (g === 'tile' || g === 'wood' || g === 'metal' ? 0.5 : 0.7) + k * 0.8, g === 'wet' ? 1 : 0.85];
}

export function endCues(end: SlideEnd, g: Ground, k: number, stuff: Stuff = 'wall'): Cue[] {
  const f = FLOORS[g];
  switch (end) {
    case 'run': return [['melee_dodge', 0.7 + k * 0.4, 1], ['palm_plant', 0.6, 1.05, 0.06]];
    case 'stop': return [[f.scuff, 0.5, 0.75], ['cloth', 1.1, 0.9, 0.08], ['palm_plant', 0.8, 0.95, 0.15]];
    case 'jump': return [['melee_swish', 0.9, 0.85], ['palm_plant', 0.8, 1.1]];
    case 'bonk':
      if (stuff === 'hedge' || stuff === 'soft') return [knockOf(stuff, 0.3 + k * 0.5), ['impact_soft', 0.3 + k * 0.3, 0.9]];
      return [['melee_body', 0.45 + k * 0.45, 0.95], knockOf(stuff, 0.3 + k * 0.5), ['melee_weight', k > 0.4 ? 0.2 + k * 0.35 : 0, 1.1], ['stride_rattle', 1.3, 1, 0.05]];
    case 'air': return [['stride_cloth', 1.4, 1]];
    case 'cut': return [];
    default: { const never: never = end; void never; return []; }
  }
}

export class SlideFeel {
  private ctx: Ctx;
  readonly voices: Voices; readonly scrape: Scrape; readonly stir: Stir; readonly hum: Hum;
  private rng: () => number;
  on = false;
  ground: Ground = 'paving';
  private speed = 0; private shown = 0; private peak = 0;
  private dx = 0; private dz = -1;
  private at = { x: 0, y: 0, z: 0 };
  private quiet = 0; private age = 0; private beat = 0; private i = 0;
  private dropped = -9; private landed = -9; private jumped = -9; private leap = 0;
  private follow: () => V3 | null;

  constructor(ctx: Ctx, follow: () => V3 | null = () => null) {
    this.ctx = ctx; this.follow = follow;
    this.voices = new Voices(ctx, 'slide-feel'); this.scrape = new Scrape(ctx); this.stir = new Stir(ctx); this.hum = new Hum(ctx);
    this.rng = ctx.rng('slide-beat');
    const E = ctx.events, cut = () => { this.dropped = -9; this.cut(); };
    E.on('player:slide', (e) => this.hear(e));
    E.on('player:land', () => { this.landed = ctx.time; });
    E.on('player:jump', () => { this.jumped = ctx.time; this.leap = 0; });
    E.on('player:teleport', cut); E.on('player:died', cut); E.on('player:mode', cut);
    E.on('player:knocked', cut);
    E.on('player:damaged', (e) => { if (e?.amount > 0) { const a = Math.min(0.8, Math.max(0.15, e.amount / 40)); this.hum.hold(Math.min(1, a * 1.3), 100 + a * 300); } });
    E.on('player:wipeout', (e) => { if (e.phase === 'start') this.reset(); });
    E.on('game:pause', (e) => { if (e?.paused) this.scrape.stop(); });
  }

  private hear(e: Ev) {
    if (!e || e.handled) return;
    if (e.phase === 'end') {
      if (!this.on && this.ctx.time !== this.dropped) return;
      this.dropped = -9;
      e.handled = true;
      this.take(e);
      this.end(e.end ?? 'cut');
      return;
    }
    if (e.phase === 'hold' && !this.on) return;
    if (e.phase !== 'start' && e.phase !== 'hold') return;
    e.handled = true;
    this.take(e);
    if (e.phase === 'start') this.start();
  }

  private take(e: Ev) {
    this.quiet = 0;
    if (Number.isFinite(e.x + e.y + e.z)) { this.at.x = e.x; this.at.y = e.y; this.at.z = e.z; }
    if (Number.isFinite(e.dx + e.dz) && Math.hypot(e.dx, e.dz) > 0.1) { this.dx = e.dx; this.dz = e.dz; }
    if (e.surface || e.phase === 'start') this.ground = groundAt(this.ctx, e.surface, this.at);
    if (e.phase !== 'end') { this.speed = Number.isFinite(e.speed) ? Math.max(0, e.speed) : 0; this.peak = Math.max(e.phase === 'start' ? 0 : this.peak, this.speed); }
    else if (e.speed > 0) this.speed = e.speed;
  }

  private start() {
    this.cut();
    this.on = true; this.age = 0; this.i = 0; this.beat = 0.12; this.shown = this.speed;
    const k = paceOf(this.speed);
    this.voices.play(dropCues(this.ground, k, this.ctx.time - this.landed < 0.2));
    this.stir.kick(this.ground, this.at, 0.4 + k * 0.6, this.dx * this.speed, this.dz * this.speed, true);
    this.hum.pulse(0.15 + k * 0.15, 110);
    this.drive(0);
  }

  private drive(dt: number) {
    this.shown += (this.speed - this.shown) * (1 - Math.exp(-dt * 8));
    const s = scrapeAt(this.ground, this.shown);
    this.scrape.set(s.name, s.level, s.pitch, dt);
  }

  frame(dt: number) {
    this.voices.tick(dt);
    if (this.leap > 0 && (this.leap -= dt) <= 0) this.voices.play([['jump', 1.1, 1]]);
    if (!this.on) return;
    this.quiet += dt; this.age += dt;
    if (this.quiet > PATIENCE || this.age > LONGEST) { this.cut(); return; }
    const p = this.follow();
    if (p && Math.abs(p.x - this.at.x) + Math.abs(p.z - this.at.z) < 5) { this.at.x = p.x; this.at.y = p.y; this.at.z = p.z; }
    this.drive(dt);
    if ((this.beat -= dt) > 0) return;
    const k = paceOf(this.shown);
    this.beat = 0.2 - k * 0.07 + this.rng() * 0.04;
    if (this.shown < 1.2) return;
    this.voices.play([grainCue(this.ground, k, this.i++)], 2);
    this.stir.kick(this.ground, this.at, k, this.dx * this.shown, this.dz * this.shown);
    this.hum.hum((0.04 + k * 0.1) * FLOORS[this.ground].rough, 140);
  }

  private end(end: SlideEnd) {
    this.on = false;
    this.scrape.stop(); this.voices.clear();
    if (end === 'cut') return;
    const k = paceOf(end === 'bonk' ? Math.max(this.speed, this.peak * 0.8) : this.speed), a = this.at;
    const stuff = end === 'bonk' ? stuffAhead(this.ctx, { x: a.x, y: a.y + 0.4, z: a.z }, this.dx, this.dz, 1.8) : 'wall';
    this.voices.play(endCues(end, this.ground, k, stuff));
    if (end === 'jump' && this.ctx.time - this.jumped > 0.2) this.leap = LEAP;
    const v = Math.max(this.speed, 3);
    if (end === 'bonk') { this.hum.pulse((0.3 + k * 0.3) * (stuff === 'hedge' || stuff === 'soft' ? 0.5 : 1), 160); this.stir.kick(this.ground, a, k, -this.dx * 2, -this.dz * 2, true); }
    else if (end === 'jump' || end === 'run') { this.hum.pulse(end === 'jump' ? 0.18 : 0.1, 70); this.stir.kick(this.ground, a, 0.3 + k * 0.5, -this.dx * v * 0.4, -this.dz * v * 0.4, end === 'jump'); }
  }

  reset() { const was = this.on; this.cut(); if (was) this.dropped = this.ctx.time; }

  cut() { this.on = false; this.leap = 0; this.scrape.stop(); this.voices.clear(); }
}
