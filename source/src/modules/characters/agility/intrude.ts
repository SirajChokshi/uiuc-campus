import { Quaternion } from 'three/webgpu';
import type { Animator } from '../motion.ts';
import { WORLD } from '../motionfx/controls.ts';
import { HIPS, NB, SPINE, thigh, type Rig } from '../rig.ts';

const BREAKS_IN = /^(roll|punch|kick|guard|block|dodge|shove|wobble|stagger|stumble|flinch|hit|react_|knock|melee_)/;

export function breaksIn(a: Animator) {
  const n = a.cur.clip.name;
  return BREAKS_IN.test(n) ? n : BREAKS_IN.test(a.shown) ? a.shown : '';
}

const LEGS = thigh(0);
const apart = (a: Quaternion, b: Quaternion) => 1 - Math.min(1, Math.abs(a.dot(b)));

export class Between {
  private was = Array.from({ length: NB - LEGS + 1 }, () => new Quaternion());
  private kept = false;
  private bone = (i: number) => (i ? LEGS + i - 1 : HIPS);

  keep(R: Rig) { for (let i = 0; i < this.was.length; i++) this.was[i].copy(R.local[this.bone(i)]); this.kept = true; }
  forget() { this.kept = false; }

  taken(R: Rig) {
    if (!this.kept) return false;
    this.kept = false;
    for (let i = 0; i < this.was.length; i++) if (apart(this.was[i], R.local[this.bone(i)]) > 2e-4) return true;
    return false;
  }
}

export class Clock {
  private at = -1;
  step(dt: number) {
    if (!WORLD.alive) return dt;
    WORLD.refresh();
    const gone = WORLD.time - this.at, known = this.at >= 0;
    this.at = WORLD.time;
    return known && gone > 0 && dt > gone * 1.5 && dt <= 0.5 ? gone : dt;
  }
  reset() { if (WORLD.alive) { WORLD.refresh(); this.at = WORLD.time; } }
}
