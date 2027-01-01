
export interface Gate { x: number; z: number; nx: number; nz: number; half: number; main?: boolean }
export interface Mover { x: number; z: number; ux: number; uz: number; speed: number; lx: number; lz: number }

export const FACING = 16;
const WARN = 5, NEAR = 16, FAR = 30;
export const OPENS = 3.4;
const SETS_OFF = 4.3;

export const reach = (speed: number) => Math.min(FAR, Math.max(NEAR, speed * WARN + OPENS));

function read(m: Mover, g: Gate) {
  const dx = g.x - m.x, dz = g.z - m.z, d = Math.hypot(dx, dz) || 1e-3;
  return { dx, dz, d, front: -(dx * g.nx + dz * g.nz), side: dz * g.nx - dx * g.nz, look: (dx * m.lx + dz * m.lz) / d };
}

export function gazed(m: Mover, g: Gate, far = FACING): number {
  const { d, front, look } = read(m, g);
  if (d > far || front < 0.3 || front < d * 0.55) return Infinity;
  const least = d < 4 ? 0.75 : d < 10 ? 0.9 : 0.93;
  if (look < least) return Infinity;
  return d * 0.4 + Math.acos(Math.min(1, look)) * 20 - (g.main ? 1 : 0);
}

export function steered(m: Mover, g: Gate, far = reach(m.speed)): number {
  const { dx, dz, d, front, side, look } = read(m, g);
  if (d > far || front < -1) return Infinity;
  const into = -(m.ux * g.nx + m.uz * g.nz), ahead = dx * m.ux + dz * m.uz;
  if (ahead <= 0 || into < (d < 6 ? 0.42 : d < 16 ? 0.52 : 0.62)) return Infinity;
  const run = Math.max(0, front) / into, miss = Math.abs(side - (m.uz * g.nx - m.ux * g.nz) * run);
  const room = g.half + 0.8 + run * (look > 0.95 ? 0.2 : 0.13);
  if (miss > room) return Infinity;
  return run + miss * 2.5 - (g.main ? 0.8 : 0) - Math.max(0, look - 0.9) * 8;
}

export function meant(m: Mover, g: Gate): boolean {
  const { dx, dz, d, front, look } = read(m, g);
  if (front < -1.5) return false;
  if (d < 5) return true;
  if (m.speed < 0.8) return look > 0.5;
  const ahead = (dx * m.ux + dz * m.uz) / d, off = Math.abs(dx * m.uz - dz * m.ux);
  return ahead > 0.5 && off < 3 + d * 0.3;
}

export const arrival = (d: number, speed: number) => Math.max(0, d - 1.8) / (speed < 0.8 ? SETS_OFF : Math.max(2.5, speed));

export class Pick<T> {
  private next: T | null = null;
  private held = 0;
  away = 0;
  step(dt: number, best: T | null, hold: number): T | null {
    if (best === null) { this.next = null; this.held = 0; return null; }
    if (best !== this.next) { this.next = best; this.held = 0; }
    this.held += dt;
    return this.held >= hold ? best : null;
  }
  clear() { this.next = null; this.held = 0; }
}
