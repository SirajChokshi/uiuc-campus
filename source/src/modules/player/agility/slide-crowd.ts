import type { V3 } from '../../../core/physics.ts';

interface Person { readonly position: V3; readonly state: string; readonly velocity?: V3 }

export interface Meeting { who: Person; turn: number; keep: number; halt: boolean }

export class Crowd {
  private met = new Set<Person>();
  private side = 1;
  since = 9;
  private out: Meeting = { who: null!, turn: 0, keep: 1, halt: false };

  private due = 0;

  reset() { this.met.clear(); this.since = 9; this.due = 0; }

  meet(f: V3, dx: number, dz: number, speed: number, people: readonly Person[], dt: number): Meeting | null {
    this.since += dt;
    if (this.due > 0) return (this.due -= dt) > 0 ? null : this.out;
    const reach = 0.82 + Math.min(speed, 8) * 0.03 - speed * dt;
    for (const p of people) {
      if (p.state === 'down' || this.met.has(p) || Math.abs(p.position.y - f.y) > 1.2) continue;
      const x = p.position.x - f.x, z = p.position.z - f.z, d = Math.hypot(x, z);
      if (d > reach || d < 1e-3) continue;
      const ahead = x * dx + z * dz, left = x * dz - z * dx;
      if (ahead <= 0 || Math.abs(left) > 0.55) continue;
      if (speed - ((p.velocity?.x ?? 0) * dx + (p.velocity?.z ?? 0) * dz) < 1.5) continue;
      this.met.add(p); this.since = 0;
      const o = this.out, off = Math.abs(left);
      this.side = off < 0.04 ? -this.side : left > 0 ? -1 : 1;
      o.who = p;
      o.halt = off < 0.22 || speed < 4.5;
      o.turn = this.side * Math.max(0.25, Math.asin(Math.min(1, 0.62 / Math.max(d, 0.62))) - Math.asin(off / d));
      o.keep = 0.7 + 0.2 * (off / 0.55);
      this.due = 0.03;
      return null;
    }
    return null;
  }
}
