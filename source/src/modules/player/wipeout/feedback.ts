import type { V3 } from '../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { Ragdoll } from '../../characters/api.ts';
import { FallFeel } from '../agility/feel-fall.ts';
import type { WipeoutCause } from './api.ts';

type Ev = GameEvents['player:wipeout'];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const scuffFor = (surface: string) => (/grass|lawn|lea|mulch|carpet|turf|moss/.test(surface) ? 'scuff_soft' : /dirt|gravel|sand|soil|mud|earth|track/.test(surface) ? 'scuff_loose' : 'scuff_hard');
const wet = (s: string) => /water/.test(s);

export class Feel {
  private ctx: Ctx;
  private cause: WipeoutCause;
  private head: Pick<Ev, 'vehicle' | 'pane' | 'speed'>;
  private voiced: boolean; private dragged: boolean;
  private sliding = false; private tick = 0; private began = 0;
  private at = { x: 0, y: 0, z: 0 };
  private surface: (p: V3) => string;
  private fall: FallFeel;

  constructor(ctx: Ctx, cause: WipeoutCause, head: Feel['head'], surface: (p: V3) => string, voiced: boolean, dragged: boolean) {
    this.ctx = ctx; this.cause = cause; this.head = head; this.surface = surface; this.voiced = voiced; this.dragged = dragged;
    this.fall = new FallFeel(ctx, cause, head.speed, head.vehicle);
  }

  say(phase: Ev['phase'], c: V3) {
    if (phase === 'rise' || phase === 'end' || phase === 'cancel') { this.stop(); this.fall.stop(phase !== 'cancel'); }
    const e: Ev = { phase, cause: this.cause, ...this.head, x: c.x, y: c.y, z: c.z, handled: false };
    this.ctx.events.emit('player:wipeout', e);
    if (e.handled) return;
    if (phase === 'start' && !this.voiced) this.fall.start();
    if (phase === 'rise') this.fall.rise();
  }

  step(r: Ragdoll, dt: number) {
    const { services } = this.ctx, h = r.hit;
    this.fall.follow(r.slide);
    this.fall.step(dt, r.velocity);
    if (h) {
      const kind = h.against === 'wall' ? 'wall' : h.against === 'car' ? 'car' : h.first ? 'land' : 'bump';
      const strength = clamp(0.15 + h.speed / 11 + this.head.speed / 40, 0.15, 1), surface = h.against === 'car' ? 'steel' : h.against === 'wall' ? 'concrete' : this.surface(h);
      const e: GameEvents['player:wipeout-impact'] = { cause: this.cause, kind, speed: h.speed, strength, first: h.first, surface, x: h.x, y: h.y, z: h.z, handled: false };
      this.ctx.events.emit('player:wipeout-impact', e);
      const ground = this.fall.groundAt(surface, h);
      if (!e.handled && !(h.first && this.voiced)) this.fall.blow(kind, strength, h.first, ground, h, r.centre);
      if ((kind === 'land' || kind === 'bump') && !wet(surface) && (h.first || this.head.speed > 4 || strength > 0.6)) this.fall.dust(ground, { x: h.x, y: Math.max(r.ground, h.y - 0.3), z: h.z }, strength, h.first, r.velocity);
      this.fall.hum.pulse(h.first || kind !== 'bump' ? 0.2 + strength * 0.6 : 0.1 + strength * 0.3, h.first ? 180 + strength * 120 : 90);
      if (h.first) {
        this.began = r.time;
        const P = services.player;
        P?.cameraAccent?.({ up: -0.1 * (0.5 + strength), nod: -0.015 * strength, seconds: 0.4, kick: true });
      }
    }
    const c = r.centre, sp = r.slide;
    this.at.x = c.x; this.at.y = Math.max(r.ground, c.y - 0.4); this.at.z = c.z;
    if (!this.sliding && sp > 2 && r.time - this.began > 0.08) { this.sliding = true; this.tick = 0; this.drag('start', r, sp); }
    else if (this.sliding && sp < 1.2) this.stop();
    else if (this.sliding && (this.tick += dt) >= 0.25) { this.tick = 0; this.drag('hold', r, sp); }
  }

  private drag(phase: 'start' | 'hold' | 'end', r: Ragdoll | null, speed: number) {
    const a = this.at, surface = this.surface(a), k = clamp(speed / 10, 0, 1);
    const e: GameEvents['player:wipeout-slide'] = { phase, cause: this.cause, speed, surface, x: a.x, y: a.y, z: a.z, handled: false };
    this.ctx.events.emit('player:wipeout-slide', e);
    const ground = this.fall.groundAt(surface, a);
    this.fall.slide(phase, speed, ground, !e.handled && !this.dragged);
    if (!r || wet(surface)) return;
    const v = r.velocity;
    if (k > 0.25) this.fall.stir.kick(ground, a, k, v.x, v.z);
    this.fall.hum.hum(0.06 + k * 0.14, 120);
  }

  stop() { if (this.sliding) { this.sliding = false; this.drag('end', null, 0); } }
}
