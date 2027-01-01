
export interface Gate { x: number; z: number; nx: number; nz: number }
export interface Mover { x: number; z: number; vx: number; vz: number; lx: number; lz: number }

export const FACING = 6, AT = 3;
const INTO = 0.55;
export const HOLD = 0.25, LINGER = 0.6;

export function bound(m: Mover, g: Gate, far: number, still: number, was = false): number {
  const dx = g.x - m.x, dz = g.z - m.z, d = Math.hypot(dx, dz) || 1e-3, speed = Math.hypot(m.vx, m.vz);
  const front = -(dx * g.nx + dz * g.nz), side = Math.abs(dz * g.nx - dx * g.nz);
  if (front < -1.5 || d > far + (was ? 6 : 0)) return Infinity;
  const look = (dx * m.lx + dz * m.lz) / d;
  if (speed < 0.8) {
    if (was) return d;
    if (d < AT && still >= LINGER / 2) return d;
    return d < FACING && still >= LINGER && look > 0.6 ? d : Infinity;
  }
  const vx = m.vx / speed, vz = m.vz / speed, into = -(vx * g.nx + vz * g.nz), ahead = dx * vx + dz * vz;
  if (was) return ahead > -2 || d < AT ? d : Infinity;
  if (ahead <= 0 || into < INTO) return Infinity;
  const run = Math.max(0, front) / into, hx = m.x + vx * run - g.x, hz = m.z + vz * run - g.z, miss = Math.abs(hz * g.nx - hx * g.nz);
  if (miss > 1.5 + run * 0.15) return Infinity;
  return run + miss * 2 + side * 0.1;
}

export class Choice<T> {
  now: T | null = null;
  private next: T | null = null; private held = 0; private off = 0;
  still = 0;

  step(dt: number, speed: number, best: T | null, keeps: boolean, same: (a: T, b: T) => boolean = (a, b) => a === b): T | null {
    this.still = speed < 0.8 ? this.still + dt : 0;
    if (this.now !== null) {
      this.off = keeps ? 0 : this.off + dt;
      if (this.off > 1.5) this.now = null;
    }
    if (best === null || (this.now !== null && same(best, this.now))) { this.next = null; this.held = 0; return this.now; }
    if (this.next === null || !same(best, this.next)) { this.next = best; this.held = 0; }
    this.held += dt;
    if (this.held >= (this.now === null ? HOLD : HOLD * 2)) this.set(best);
    return this.now;
  }
  set(t: T | null) { this.now = t; this.next = null; this.held = this.off = 0; }
}
