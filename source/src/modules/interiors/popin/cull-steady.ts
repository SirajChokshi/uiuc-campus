



import type { Lod } from '../library.ts';
import type { Plan } from '../plan.ts';
import { clock, later } from '../retry.ts';

export const CHURN = 6, RECENT = 15;
export const CALM = 1;
export const ROAM = 3, STAY = 2;
const PIVOT = 1.5;
export const KEEP = 5;
export const ROOM = 1.4;
export const MARGIN = 1.6;
const HIDDEN = 0.1;

interface Note { worth: number; at: number; mb: number; gone: number }

export interface Shelf {
  fine(): readonly Lod[];
  free(l: Lod): boolean;
  weigh(list: Iterable<Lod>): number;
  allowance(): number;
  wake(): void;
}

export const worthOf = (r: number, d: number, seen: boolean) => (Math.min(r, 2) / (d + 1.5)) * (seen ? (d < 8 ? 1.5 : 1) : HIDDEN);

export class Steady {
  private notes = new WeakMap<Lod, Note>();
  private shelf: Shelf;
  private eye = [Infinity, 0, 0, 0, 0, 0];
  private moved = -Infinity;
  private spot = [Infinity, 0, 0]; private since = 0;
  private churn: number[] = [];
  private churning = -Infinity;
  private coming = new Set<Lod>();
  private spare: Lod[] | null = null;
  private held = 0;
  private stop: (() => void) | null = null;
  private guessed = [0, 0, 0, 0];

  constructor(shelf: Shelf) { this.shelf = shelf; }

  private note(l: Lod) { let n = this.notes.get(l); if (!n) this.notes.set(l, (n = { worth: 0, at: -Infinity, mb: 0, gone: -Infinity })); return n; }

  look(eye: { x: number; y: number; z: number }, fwd: { x: number; y: number; z: number }) {
    const e = this.eye;
    if (Math.hypot(eye.x - e[0], eye.y - e[1], eye.z - e[2]) < 0.3 && fwd.x * e[3] + fwd.y * e[4] + fwd.z * e[5] > 0.995) return;
    if (e[0] !== Infinity) this.moved = clock.now();
    const p = this.spot;
    const x = eye.x + fwd.x * PIVOT, z = eye.z + fwd.z * PIVOT;
    if (!(Math.hypot(x - p[0], eye.y - p[1], z - p[2]) < ROAM)) { this.spot = [x, eye.y, z]; this.since = clock.now(); }
    this.eye = [eye.x, eye.y, eye.z, fwd.x, fwd.y, fwd.z];
  }

  get armed() { return clock.now() - this.churning < RECENT * 2; }
  get on() { const t = clock.now(); return t - this.churning < RECENT * 2 && t - this.moved < CALM && t - this.since >= STAY; }

  want(l: Lod, worth: number) {
    const n = this.note(l), t = clock.now();
    if (worth < n.worth && t - n.at < KEEP) return;
    n.worth = worth; n.at = t;
  }

  stand(l: Lod, of: Lod) { this.want(l, this.note(of).worth); }

  private size(l: Lod) {
    const n = this.note(l);
    if (!n.mb && l.parts.length) { n.mb = Math.max(0.01, this.shelf.weigh([l])); const k = l.level ? 2 : 0; this.guessed[k] += n.mb; this.guessed[k + 1]++; }
    if (n.mb) return n.mb;
    const k = l.level ? 2 : 0;
    return this.guessed[k + 1] ? this.guessed[k] / this.guessed[k + 1] : this.shelf.allowance() / 30;
  }
  private value(l: Lod, t: number) {
    const n = this.note(l), age = t - n.at;
    return (n.worth / Math.cbrt(Math.max(this.size(l), 2))) * (age < KEEP ? 1 : Math.exp((KEEP - age) / 1.5));
  }

  shown() { this.spare = null; }

  admit(l: Lod) {
    const t = clock.now(), n = this.note(l);
    if (t - n.gone < RECENT) {
      n.gone = -Infinity;
      this.churn.push(t);
      while (this.churn.length && t - this.churn[0] > RECENT) this.churn.shift();
      if (this.churn.length >= CHURN) { this.churning = t; this.churn.length = 0; }
    }
    if (!this.on) return true;
    const S = this.shelf, cap = S.allowance() * ROOM;
    if (!this.spare) {
      this.held = S.weigh(S.fine());
      for (const o of this.coming) if (o.state === 'queued' || o.state === 'loading') this.held += this.size(o); else this.coming.delete(o);
      this.spare = S.fine().filter((o) => S.free(o)).sort((a, b) => this.value(a, t) - this.value(b, t));
    }
    const need = this.size(l);
    let over = this.held + need - cap;
    if (over > 0) {
      const mine = this.value(l, t);
      let k = 0;
      for (; over > 0 && k < this.spare.length && this.value(this.spare[k], t) * MARGIN < mine; k++) over -= this.size(this.spare[k]);
      if (over > 0) { this.churning = t; this.wait(); return false; }
      this.spare.splice(0, k);
    }
    this.held += need; this.coming.add(l);
    return true;
  }
  private wait() { this.stop ??= later(CALM / 2, () => { this.stop = null; this.shelf.wake(); }); }

  order(): { cap: number; list: Lod[] } | null {
    this.spare = null;
    if (!this.on) return null;
    const t = clock.now();
    return { cap: this.shelf.allowance() * ROOM, list: this.shelf.fine().filter((o) => this.shelf.free(o)).sort((a, b) => this.value(a, t) - this.value(b, t)) };
  }

  dropped(l: Lod, mb: number) { const n = this.note(l); n.gone = clock.now(); if (mb > 0) n.mb = mb; }

  reset() { this.churn = []; this.churning = -Infinity; this.coming.clear(); this.spare = null; this.stop?.(); this.stop = null; this.eye[0] = this.spot[0] = Infinity; }
}

const CELL = 4;

export class Screens {
  private seg: number[] = [];
  private cells = new Map<number, number[]>();
  private mark: Int32Array;
  private stamp = 0;
  private ex = Infinity; private ez = 0; private here = -1;
  private plan: Pick<Plan, 'walls' | 'roomAt'>;
  private known = new WeakMap<object, { at: number; seen: boolean }>();
  private turn = 0;

  constructor(plan: Pick<Plan, 'walls' | 'roomAt'>) {
    this.plan = plan;
    for (const w of plan.walls) {
      const add = (a: number, b: number) => {
        a = Math.max(0, a); b = Math.min(w.len, b);
        if (b - a < 0.05) return;
        const x0 = w.a[0] + w.dx * a, z0 = w.a[1] + w.dz * a, x1 = w.a[0] + w.dx * b, z1 = w.a[1] + w.dz * b, i = this.seg.push(x0, z0, x1 - x0, z1 - z0) / 4 - 1;
        for (let u = Math.floor(Math.min(x0, x1) / CELL); u <= Math.floor(Math.max(x0, x1) / CELL); u++) for (let v = Math.floor(Math.min(z0, z1) / CELL); v <= Math.floor(Math.max(z0, z1) / CELL); v++) {
          const k = u * 65536 + v, c = this.cells.get(k); if (c) c.push(i); else this.cells.set(k, [i]);
        }
      };
      let t = 0;
      for (const c of w.cuts.slice().sort((p, q) => p.t0 - q.t0)) { add(t, c.t0); t = Math.max(t, c.t1); }
      add(t, w.len);
    }
    this.mark = new Int32Array(this.seg.length / 4);
  }

  from(x: number, z: number) {
    if (Math.hypot(x - this.ex, z - this.ez) < 0.5) return;
    this.ex = x; this.ez = z; this.here = this.plan.roomAt(x, z); this.turn++;
  }

  private clear(bx: number, bz: number) {
    const ax = this.ex, az = this.ez, rx = bx - ax, rz = bz - az, S = this.seg, steps = Math.ceil(Math.hypot(rx, rz) / (CELL / 2)) || 1;
    const stamp = ++this.stamp;
    let last = NaN;
    for (let s = 0; s <= steps; s++) {
      const u = Math.floor((ax + (rx * s) / steps) / CELL), v = Math.floor((az + (rz * s) / steps) / CELL), k0 = u * 65536 + v;
      if (k0 === last) continue;
      last = k0;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const c = this.cells.get(k0 + i * 65536 + j);
        if (c) for (const n of c) {
          if (this.mark[n] === stamp) continue;
          this.mark[n] = stamp;
          const o = n * 4, sx = S[o + 2], sz = S[o + 3], den = rx * sz - rz * sx;
          if (Math.abs(den) < 1e-9) continue;
          const qx = S[o] - ax, qz = S[o + 1] - az, t = (qx * sz - qz * sx) / den, q = (qx * rz - qz * rx) / den;
          if (t > 0 && t < 0.98 && q >= 0 && q <= 1) return false;
        }
      }
    }
    return true;
  }

  sees(key: object, room: number, x: number, z: number, r: number) {
    if (this.here < 0 || room === this.here) return true;
    let k = this.known.get(key);
    if (k?.at === this.turn) return k.seen;
    const dx = x - this.ex, dz = z - this.ez, d = Math.hypot(dx, dz) || 1, ox = (-dz / d) * r * 0.7, oz = (dx / d) * r * 0.7;
    const seen = this.clear(x, z) || this.clear(x + ox, z + oz) || this.clear(x - ox, z - oz);
    if (k) { k.at = this.turn; k.seen = seen; } else this.known.set(key, (k = { at: this.turn, seen }));
    return seen;
  }
}
