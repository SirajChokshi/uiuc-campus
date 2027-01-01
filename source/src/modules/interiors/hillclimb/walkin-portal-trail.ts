


const BACK = 0.08;
const BESIDE = 1, DEEP = 6;
const PASSAGE = 0.1;
const OUT = 0.5, KEEP = 0.2;

interface Hole { s0: number; s1: number; y0: number; y1: number; front: number; back: number; cut: number }

export class Trail {
  private left = false;
  private held = false;

  reset() { this.left = this.held = false; }

  get on() { return this.left; }

  crossed(inside: boolean, led = false) { this.left = !inside; this.held = !inside && !led; }

  inside(D: Hole, a: number, s: number, y: number, look: number, inner: boolean, was: boolean, passage = true): boolean {
    if (!this.left) return false;
    const beside = Math.max(D.s0 - s, s - D.s1, 0), had = this.held;
    this.held = false;
    if (beside > BESIDE || y < -1 || y > D.y1 + 1) return false;
    if (inner) return a > D.back - DEEP && (was || a < D.back - BACK);
    if (!passage || D.front - D.back < PASSAGE || beside > 0.6 || !(had || was)) return false;
    return (this.held = a < D.front + Math.max(0, D.cut) && look > (had && was ? KEEP : OUT));
  }
}
