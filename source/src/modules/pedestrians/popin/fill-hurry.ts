
interface P { x: number; y: number; z: number }
interface Solid { translation(): P; projectPoint(p: P, solid: boolean): { point: P } | null }

const SLACK = 6;
const AROUND = 20;

export class Hurry<C extends Solid = Solid> {
  known = 0;
  private on = false;
  private gaps: number[] | null = null;
  private skipped: number[] = [];
  private until = 0;
  private back: (dx: number, dz: number) => boolean = () => false;
  private enough = () => false;
  private read = 0;
  paused = false;

  arm(behind: (dx: number, dz: number) => boolean) {
    this.on = true; this.back = behind; this.known = 0; this.paused = false; this.gaps = null; this.skipped = []; this.until = 0;
  }
  reach(d: number, enough = () => false) { this.until = d; this.enough = enough; this.paused = false; this.read = 0; }
  release() { this.on = false; this.gaps = null; this.paused = false; this.known = Infinity; this.skipped = []; }

  begin(found: C[], x: number, y: number, z: number, wide: (c: C) => boolean) {
    if (!this.on) return false;
    this.on = false;
    const at = { x, y: y + 1, z }, gap = new Map<C, number>();
    for (const c of found) {
      const big = wide(c), p = (big && c.projectPoint(at, true)?.point) || c.translation(), dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d > AROUND && this.back(dx / d, dz / d)) { gap.set(c, 1e6 + d); this.skipped.push(p.x, p.z, big ? 30 : 10); }
      else gap.set(c, d);
    }
    found.sort((a, b) => gap.get(a)! - gap.get(b)!);
    this.gaps = found.map((c) => gap.get(c)!);
    return true;
  }
  pause(i: number) {
    const g = this.gaps;
    if (!g) return false;
    if (g[i] < this.until + SLACK && g[i] < 1e6 && !(this.read++ && this.enough())) return false;
    this.known = g[i] >= 1e6 ? Infinity : Math.max(0, g[i] - SLACK);
    return (this.paused = true);
  }
  clear(x: number, z: number) {
    const s = this.skipped;
    for (let i = 0; i < s.length; i += 3) if ((s[i] - x) ** 2 + (s[i + 1] - z) ** 2 < s[i + 2] ** 2) return false;
    return true;
  }
}
