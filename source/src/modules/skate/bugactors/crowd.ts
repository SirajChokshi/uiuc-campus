import type { Ped } from '../../pedestrians/api.ts';

declare module '../../../core/types.ts' {
  interface GameEvents {
    'skate:collide': { ped: Ped; speed: number; dx: number; dz: number; glance: boolean };
  }
}

const REACH = 0.8;
const SQUARE = 0.5, SQUARE_SEATED = 0.35;
const BRUSH = 0.72;
export const BAIL_FROM = 4;
const AGAIN = 1.2;

export interface Meeting { avoid: number; hit: number }

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export class Meetings {
  readonly out: Meeting = { avoid: 0, hit: 0 };
  private met = new Map<Ped, number>();
  private clock = 0;
  private tell: (ped: Ped, speed: number, dx: number, dz: number, glance: boolean) => void;

  constructor(tell: (ped: Ped, speed: number, dx: number, dz: number, glance: boolean) => void) { this.tell = tell; }

  look(people: readonly Ped[], x: number, y: number, z: number, dx: number, dz: number, speed: number, slip: boolean, air = false, dt = 1 / 60) {
    const c = this.out, reach = 1.5 + speed * 0.7, near = REACH + speed * dt;
    c.avoid = c.hit = 0;
    this.clock += dt;
    if (this.met.size) for (const [p, until] of this.met) if (until < this.clock) this.met.delete(p);
    let struck: Ped | null = null, first = Infinity, brushed: Ped | null = null;
    for (const p of people) {
      const up = y - p.position.y;
      if (p.state === 'down' || p.state === 'hit' || Math.abs(up) > 1.5) continue;
      const rx = p.position.x - x, rz = p.position.z - z, ahead = rx * dx + rz * dz, left = rx * dz - rz * dx, off = Math.abs(left);
      if (ahead < -0.1 || ahead > reach) continue;
      const solid = !slip && p.state !== 'dodge' && p.state !== 'npc', again = solid && this.met.has(p);
      const seated = p.state === 'sit';
      if (solid && (!again || speed > BAIL_FROM) && ahead > 0 && ahead < near && off < (seated ? SQUARE_SEATED : SQUARE) && (!air || (speed > BAIL_FROM && up < 1.2 && !seated))) {
        if (ahead < first) { first = ahead; struck = p; }
        continue;
      }
      if (solid && !again && !air && !seated && ahead < 0.45 && off < BRUSH && speed > 2.5) brushed = p;
      if (off < 1.1 && ahead > 0) c.avoid += (left > 0 ? -1 : 1) * (1 - ahead / reach) * (1.1 - off) * 1.1;
    }
    c.avoid = clamp(c.avoid, -0.8, 0.8);
    const who = struck ?? brushed;
    if (who) {
      this.met.set(who, this.clock + AGAIN);
      if (struck) c.hit = 1;
      this.tell(who, speed, dx, dz, !struck);
    }
    return c;
  }
}
