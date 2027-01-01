import type { Anim } from '../api.ts';

const RATE = 12, GO = 0.38, STOP = 0.24, SURE = 0.8, LEAST = 0.32;
const PATIENCE = 0.4;
const gait = (a: Anim) => a === 'walk' || a === 'run' || a === 'sprint';

export class Steady {
  anim: Anim = 'idle';
  speed = 0;
  asked: Anim = 'idle';
  raw = 0;
  private mean = 0;
  private going = false;
  private on = false;
  private scale = 1;
  private waited = 0;
  shown: Anim = 'idle';

  ask(anim: Anim, speed: number, scale: number, was: boolean) {
    this.anim = this.asked = anim; this.speed = this.raw = speed; this.scale = scale;
    if (!gait(anim) && anim !== 'idle') { this.on = false; return this; }
    if (!this.on) { this.on = true; this.going = was; this.mean = was ? Math.max(speed, GO * scale) : speed * 0.5; }
    return this.choose();
  }

  drop() { this.on = false; }

  update(dt: number) {
    if (!this.on || dt <= 0) return false;
    this.mean += (this.raw - this.mean) * (1 - Math.exp(-RATE * dt));
    this.waited = !this.going && gait(this.asked) && this.raw / this.scale > 0.3 ? this.waited + dt : 0;
    const was = this.anim;
    return this.choose().anim !== was;
  }

  private choose() {
    const walks = gait(this.asked), v = this.raw / this.scale, m = this.mean / this.scale;
    this.going = this.going ? m > STOP || v > SURE : walks && (m > GO || v > SURE || this.waited > PATIENCE);
    this.anim = this.going ? (walks ? this.asked : 'walk') : walks ? 'idle' : this.asked;
    this.speed = this.going ? Math.max(this.raw, LEAST * this.scale) : this.raw;
    return this;
  }
}

const kept = new WeakMap<object, Steady>();
export const steadyOf = (who: object) => kept.get(who);
export function steady(who: object) { let s = kept.get(who); if (!s) kept.set(who, (s = new Steady())); return s; }

interface Body { anim: Anim; speed: number; scale: number; moving: boolean; play(anim: Anim, speed?: number): void }
export function steadied(b: Body, anim: Anim, free: boolean): Anim {
  if (!free) { steadyOf(b)?.drop(); return anim; }
  const s = steady(b).ask(anim, b.speed, b.scale, b.moving);
  b.speed = s.speed; s.shown = s.anim;
  return s.anim;
}
export function keepSteady(b: Body, dt: number, free: boolean) {
  const s = steadyOf(b);
  if (!s || !free) return;
  if (s.shown !== b.anim) { s.drop(); return; }
  if (s.update(dt)) b.play(s.asked, s.raw);
}
