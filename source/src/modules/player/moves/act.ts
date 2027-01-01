import type { Anim } from '../../characters/api.ts';
import type { PerformOptions } from '../api.ts';

const GRACE = 0.25;

export class Act {
  anim: Anim | null = null;
  face: number | undefined;
  hold = false;
  private t = 0;
  private length = 0;
  private done: ((finished: boolean) => void) | null = null;

  get playing() { return this.anim !== null; }

  begin(anim: Anim, seconds: number, o: PerformOptions = {}): Promise<boolean> {
    this.end(false);
    this.anim = anim;
    this.t = 0;
    this.length = seconds;
    this.face = o.face !== undefined && Number.isFinite(o.face) ? o.face : undefined;
    this.hold = !!o.hold;
    return new Promise((resolve) => { this.done = resolve; });
  }

  resists() {
    if (this.anim !== null && !this.hold && this.t >= GRACE) this.end(false);
    return this.anim !== null;
  }

  tick(dt: number) {
    if (this.anim === null) return false;
    this.t += dt;
    if (this.t < this.length) return false;
    this.end(true);
    return true;
  }

  end(finished = false) {
    const done = this.done;
    this.anim = null;
    this.done = null;
    this.hold = false;
    done?.(finished);
  }
}
