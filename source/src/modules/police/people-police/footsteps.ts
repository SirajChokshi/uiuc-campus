import type { Point } from '../footcops/mesh.ts';
import { earshot } from '../nstairs/rules.ts';

interface Ear { position: Point; down: boolean }

const ECHO = 0.8;
const MARGIN = 1.5;

export class Footsteps {
  private pace = 0;
  private left = 0;

  hear(speed: number, dt: number) {
    if (speed >= this.pace || (this.left -= dt) <= 0) { this.pace = speed; this.left = ECHO; }
  }

  carries(squad: readonly Ear[], p: Point, level: number) {
    const ear = earshot(this.pace, level);
    return ear > 0 && squad.some((r) => !r.down && Math.abs(r.position.y - p.y) < 2.5 && Math.hypot(r.position.x - p.x, r.position.z - p.z) < ear + MARGIN);
  }
}
