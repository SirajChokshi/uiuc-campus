import { led, posted } from '../../../../pedestrians/play-real/post.ts';
import type { Person } from '../../api.ts';
import { innerOf, type Puppet } from '../puppet.ts';

type XZ = { x: number; z: number };
export interface Spot extends XZ { yaw: number }
interface Who { p: Person; u: Puppet }
interface Debt<T> { o: T; home: Spot; order: unknown; fell: boolean; at: XZ | null; t: number }

const gap = (a: XZ, b: XZ) => Math.hypot(a.x - b.x, a.z - b.z);
const ROOM = 0.8;

export const leaping = (player: object) => (player as { jumped?: boolean }).jumped === true;

export function blocked(q: XZ, home: XZ, me: XZ) {
  const dx = home.x - q.x, dz = home.z - q.z, l = dx * dx + dz * dz;
  if (l < 0.06) return false;
  const k = Math.max(0, Math.min(1, ((me.x - q.x) * dx + (me.z - q.z) * dz) / l));
  return k > 0 && Math.hypot(q.x + dx * k - me.x, q.z + dz * k - me.z) < ROOM;
}

export class Way {
  private best = Infinity;
  private t = 0;
  reset() { this.best = Infinity; this.t = 0; }
  stopped(q: XZ, home: XZ, me: XZ, dt: number) {
    const d = gap(q, home), m = gap(q, me);
    if (m < ROOM && blocked(q, home, me)) return true;
    if (d < this.best - 0.05) { this.best = d; this.t = 0; return false; }
    return (this.t += dt) > 0.6;
  }
}

export class Owed<T extends Who> {
  private all = new Map<Person, Debt<T>>();

  home(p: Person): Spot | null { return this.all.get(p)?.home ?? null; }
  forget(p: Person) { this.all.delete(p); }

  owe(o: T, home: Spot | null, fell: boolean, me: XZ) {
    const p = o.p, a = innerOf(p);
    this.all.delete(p);
    if (!home || (a && (posted(a) || led(a)))) return;
    if (!fell && !blocked(p.position, home, me)) return;
    this.all.set(p, { o, home, order: a?.order, fell, at: fell ? null : { x: p.position.x, z: p.position.z }, t: 0 });
  }

  update(dt: number, me: XZ, go: (o: T, home: Spot, fell: boolean) => boolean) {
    if (!this.all.size) return;
    for (const d of this.all.values()) {
      const { p, u } = d.o, a = innerOf(p), q = p.position;
      if (u.held) continue;
      d.t += dt;
      const moved = d.at && gap(q, d.at) > 0.4;
      if (!p.alive || p.released || p.seized || moved || d.t > 60 || (a && (a.order !== d.order || a.loan || led(a))) || (!a && u.out())) { this.all.delete(p); continue; }
      if (u.out() || (d.fell && d.t < 0.3)) continue;
      if (!d.at) d.at = { x: q.x, z: q.z };
      if (!d.fell && (blocked(q, d.home, me) || gap(me, d.home) < ROOM + 0.3)) continue;
      if (go(d.o, d.home, d.fell) && this.all.get(p) === d) this.all.delete(p);
    }
  }
}
