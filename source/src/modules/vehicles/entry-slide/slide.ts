import type { Object3D } from 'three/webgpu';
import type { Vehicle } from '../api.ts';
import type { JackView } from '../carin/api.ts';
import { jacking } from '../carin/state.ts';
import type { CarDoors } from '../dooranim/control.ts';

type P3 = { x: number; y: number; z: number };
type Leaf = NonNullable<ReturnType<CarDoors['of']>>;
type Grip = Leaf['grips'][number];

const COVERED = 0.3;
const ofShove = (g: Grip) => !g.over && !!g.progress && !g.body && g.len === 1 && g.keys[0] === 0 && g.keys[1] === 0.25 && g.keys[2] === 0.7 && g.keys[3] === 1;

export interface Climbing {
  phase: 'walk' | 'clip' | 'settle' | 'done';
  readonly seated: number;
  readonly seat: P3;
  readonly at: P3 & { yaw: number };
  readonly length: number;
  hurry: boolean;
  step: number;
  gain(): number;
  update(dt: number): boolean;
}

const CALM = 1.1;
const SAT = 0.74;
export const SPAN = 0.62;
const LEAVE = 0.1, ARRIVE = 0.88;
const PULL = 0.06, SHUT = 0.62;

const clamp = (x: number) => Math.min(1, Math.max(0, x));

export const travelled = (u: number) => { const t = clamp((u - LEAVE) / (ARRIVE - LEAVE)); return 0.8 * t * t * (3 - 2 * t) + 0.2 * t; };

export class Slide {
  readonly v: Vehicle;
  readonly home: P3;
  readonly by: number;
  seated = 0;
  u = 0;
  leaf: Leaf | null = null;
  private on = false;
  private tail = false;
  private over = false;
  private rate = 1;
  private shove: JackView | null = null;

  constructor(v: Vehicle, home: P3, by: number) { this.v = v; this.home = { x: home.x, y: home.y, z: home.z }; this.by = by; }

  get k() { return travelled(this.u); }
  get going() { return this.on && !this.over; }
  get led() { return !!this.shove; }

  private farLeaf() {
    const leaf = (this.v.doors as Partial<CarDoors> | undefined)?.of?.({ x: this.home.x + this.by, z: this.home.z });
    return leaf?.grips && Math.sign(leaf.center.x) === Math.sign(this.by) ? leaf : null;
  }

  private giveWay() {
    const j = jacking();
    if (this.shove || this.on || !j || (j.v as Vehicle) !== this.v || j.plan.style !== 'pushed' || j.t <= 0) return;
    const leaf = this.farLeaf(), own = leaf?.grips.find(ofShove);
    if (!leaf || !own) return;
    this.shove = j;
    for (const g of leaf.grips) if (g !== own && !g.body && g.progress) g.over = true;
  }

  step(s: Climbing, dt: number): boolean {
    this.giveWay();
    if (this.shove) {
      const more = s.update(dt);
      this.seated = s.seated;
      if (!more || this.shove.t >= COVERED || jacking() !== this.shove) { this.u = 1; this.over = true; }
      return more;
    }
    if (this.tail) {
      s.step = dt * this.rate;
      const A = s.at, S = s.seat;
      A.x = S.x; A.y = S.y; A.z = S.z; A.yaw = 0;
    } else {
      const was = s.phase;
      if (!s.update(dt)) {
        if (was !== 'clip') { this.u = 1; this.over = true; return false; }
        this.tail = true; s.phase = 'clip';
        s.at.x = s.seat.x; s.at.z = s.seat.z;
      } else if (dt > 0 && s.step > 0) this.rate = s.step / dt;
      this.seated = s.seated;
    }
    if (!this.on && (this.tail || this.seated >= SAT || this.u > 0)) { this.on = true; this.shutBehind(); }
    else if (this.on) this.u = Math.min(1, this.u + (dt * (CALM / Math.max(0.3, s.length)) * (s.hurry ? Math.max(1, s.gain()) : 1)) / SPAN);
    if (this.u < 1) return true;
    this.over = true; s.phase = 'done';
    return false;
  }

  private shutBehind() {
    const leaf = this.farLeaf();
    if (!leaf) return;
    this.leaf = leaf;
    for (const g of leaf.grips) {
      if (g.over || !g.progress || g.body) continue;
      const follow = g.progress, now = follow();
      if (!(now < 1) || now < g.keys[1] || g.keys[1] >= 0.9) continue;
      const gone = clamp((now - g.keys[2]) / (g.keys[3] - g.keys[2] || 1));
      g.keys = [g.keys[0], g.keys[1], 0.9, 0.99];
      g.progress = () => {
        const u = follow();
        if (!(u < 1) || this.over) return u;
        return 0.9 + 0.09 * (gone + (1 - gone) * clamp((this.u - PULL) / (SHUT - PULL)));
      };
    }
  }

  get latched() { return this.going && !!this.leaf && this.u > PULL + 0.1 && this.leaf.open < 0.35; }
}

let live: { body: Object3D; slide: Slide } | null = null;

export function startSlide(v: Vehicle, body: Object3D, home: P3, by: number) {
  const slide = new Slide(v, home, by);
  live = { body, slide };
  return slide;
}
export function dropSlide(body: object) { if (live?.body === body) live = null; }
export const slideOf = (body: object) => (live?.body === body ? live.slide : null);
export const shutEarly = (v: Vehicle | null | undefined) => !!live && live.slide.v === v && live.slide.latched;
