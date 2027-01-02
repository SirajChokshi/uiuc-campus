import { gaitFor, type Baked } from '../../anims.ts';
import type { PlayerSet } from './clips.ts';

export class PlayerStride {
  readonly set: PlayerSet;
  private cycle = 0;
  private scale = 0;
  private ladders: Baked[][] = [];
  private rest = 0;

  constructor(set: PlayerSet, seed: number) { this.set = set; this.rest = seed; }

  ladder(scale: number): Baked[] | null {
    if (!this.set.ladders.length) return null;
    if (Math.abs(scale - this.scale) > 1e-3) {
      this.scale = scale;
      const k = Math.min(1.2, Math.max(0.85, scale));
      this.ladders = this.set.ladders.map((L) => L.map((b) => (gaitFor(b.clip.speed!).run ? b : { ...b, clip: { ...b.clip, speed: b.clip.speed! / k } })));
    }
    return this.ladders[this.cycle % this.ladders.length];
  }

  advance(by: number) { const n = this.ladders.length || 1; this.cycle = (((this.cycle + by) % n) + n) % n; }

  begin(idle: Baked) {
    this.rest = (this.rest + 0.618) % 1;
    const at = CALM[Math.floor(this.rest * CALM.length)];
    return at * idle.clip.dur;
  }
}

const CALM = [0, 0.41, 0.55, 0.75];
