import type { Anim } from '../api.ts';
import type { Animator } from '../motion.ts';

const TAIL = 0.1;

export class Owed {
  dt = 0;
  anim: Anim | null = null;
  speed = 0;

  ask(a: Animator, anim: Anim, speed: number) {
    if (this.anim !== null && this.anim !== anim) this.pay(a);
    this.anim = anim; this.speed = speed;
  }

  pay(a: Animator) {
    if (this.anim !== null) { a.play(this.anim, this.speed); this.anim = null; }
    const dt = this.dt;
    if (dt <= 0) return;
    this.dt = 0;
    if (dt <= TAIL) { a.update(dt); return; }
    if (dt > 2 * TAIL) a.update(dt - 2 * TAIL);
    a.update(Math.min(TAIL, dt - TAIL)); a.update(TAIL);
  }
}
