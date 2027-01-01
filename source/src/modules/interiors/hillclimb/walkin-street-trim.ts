
import type { Car, Walker } from './walkin-street-life.ts';

export interface Through { readonly ready: boolean; readonly turn: number; shows(x: number, y: number, z: number, r: number, h?: number): boolean }

export const PLAIN = 2, TRIM = 3.5;
const CARS = 220, PEOPLE = 120, BEAMS = 60;
const LINGER = 1, AGAIN = 0.3;

interface Seen { at: number; last: number; turn: number }

export class Trim {
  on = false;
  far = false;
  through: Through | null = null;
  readonly list: Car[] = [];
  private picked = new Set<object>();
  private clock = 0;
  private seen = new WeakMap<object, Seen>();
  private x = 0; private y = 0; private z = 0; private fx = 0; private fz = 0;

  step(dt: number, cam: ArrayLike<number>, d: number, plain: boolean, leaving = false) {
    this.clock += dt;
    this.x = cam[12]; this.y = cam[13]; this.z = cam[14];
    const m = Math.hypot(cam[8], cam[10]) || 1;
    this.fx = -cam[8] / m; this.fz = -cam[10] / m;
    const was = this.on;
    this.on = !plain && !!this.through?.ready && (leaving ? d > (was ? TRIM : TRIM + 1) : d > PLAIN);
    return was !== this.on;
  }

  private may(o: object, x: number, y: number, z: number, r: number, h: number) {
    const T = this.through!;
    let s = this.seen.get(o);
    if (!s) this.seen.set(o, (s = { at: -1, last: -Infinity, turn: -1 }));
    if (s.turn !== T.turn || this.clock - s.at > AGAIN) {
      s.at = this.clock; s.turn = T.turn;
      if (T.shows(x, y, z, r, h)) s.last = this.clock;
    }
    return this.clock - s.last < LINGER;
  }

  pick(all: Car[]): Car[] {
    const L = this.list;
    L.length = 0; this.picked.clear();
    for (let i = 0; i < all.length; i++) {
      const v = all[i], p = v.position, dx = p.x - this.x, dz = p.z - this.z, d2 = dx * dx + dz * dz;
      if (d2 > CARS * CARS && !this.far) continue;
      const r = v.size.z / 2 + 1.5 + Math.abs(v.speed) * AGAIN;
      if (dx * this.fx + dz * this.fz < -(r + 8)) { if (d2 < BEAMS * BEAMS && v.driver !== 'none') L.push(v); continue; }
      if (d2 < 100 || this.may(v, p.x, p.y, p.z, r, v.size.y + 0.5)) { L.push(v); this.picked.add(v); }
    }
    return L;
  }

  has(v: object | undefined) { return v ? this.picked.has(v) : this.picked.size > 0; }

  shows(a: Walker, up = 0) {
    const p = a.position, dx = p.x - this.x, dz = p.z - this.z, d2 = dx * dx + dz * dz, y = up && p.y - this.y > up / 2 ? p.y - up : p.y;
    return d2 < 64 || ((this.far || d2 < PEOPLE * PEOPLE) && this.may(a, p.x, y, p.z, 1.5, 2.2));
  }

  near(p: { x: number; y: number; z: number }, r = 4) { return !this.on || this.through!.shows(p.x, p.y - 1, p.z, r, 4); }

  sift(out: { x: number; y: number; z: number }[], from: number) {
    let w = from;
    for (let i = from; i < out.length; i++) {
      const b = out[i], dx = b.x - this.x, dz = b.z - this.z, d2 = dx * dx + dz * dz;
      if (d2 < 64 || ((this.far || d2 < PEOPLE * PEOPLE) && this.may(b, b.x, b.y, b.z, 2, 2.2))) out[w++] = b;
    }
    out.length = w;
  }

  clear() { this.on = this.far = false; this.through = null; this.list.length = 0; this.picked.clear(); this.seen = new WeakMap(); }
}
