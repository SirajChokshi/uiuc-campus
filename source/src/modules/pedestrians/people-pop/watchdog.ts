import type { Anim } from '../../characters/api.ts';
import { isGait } from './settle.ts';

const ROOM = 1, EASE = 4.5, REPLAN = 9, GIVE_UP = 16;
const STALE = 0.5;

export type Remedy = '' | 'replan' | 'ease' | 'giveUp';

interface Body { position: { x: number; z: number }; anim: Anim; speed: number }

export class Watchdog {
  private x = NaN; private z = NaN;
  private t = 0;
  private stage = 0;
  private stale = 0;
  used = 0;

  watch(dt: number, b: Body, wants: boolean): Remedy {
    const p = b.position;
    if (isGait(b.anim) && b.speed < 0.1) {
      if ((this.stale += dt) > STALE) { b.anim = 'idle'; this.stale = 0; }
    } else this.stale = 0;
    if (!wants || !(Math.hypot(p.x - this.x, p.z - this.z) < ROOM)) {
      this.x = p.x; this.z = p.z; this.t = this.stage = 0;
      return '';
    }
    this.t += dt;
    const due = this.t > GIVE_UP ? 3 : this.t > REPLAN ? 2 : this.t > EASE ? 1 : 0;
    if (due <= this.stage) return '';
    this.stage = due; this.used++;
    if (due === 3) this.t = this.stage = 0;
    return due === 1 ? 'ease' : due === 2 ? 'replan' : 'giveUp';
  }
}
