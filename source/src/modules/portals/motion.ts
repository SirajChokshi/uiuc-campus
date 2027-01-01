import type { Crossing, CrossingState, PortalDoor } from '../../core/portals.ts';

export const APPROACH = 0.26, THROUGH = 0.62;
const AJAR = 0.42;

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => { t = clamp01(t); return t * t * (3 - 2 * t); };
export const span = (a: number, b: number, t: number) => ease((t - a) / (b - a));

export const glides = (c: Crossing) => !!c.glide || (c.door.kind === 'open' && c.way === 'within');

export class Course {
  t = 0;
  u = -1;
  waited = 0;
  ready = false;
  failed = false;
  readonly c: Crossing;
  glide: boolean;
  private from: number;
  constructor(c: Crossing, insideBefore: number) { this.c = c; this.from = insideBefore; this.glide = glides(c); }

  step(dt: number) {
    this.t += dt;
    if (this.u >= 0) { this.u += dt; return; }
    const due = this.failed ? this.t : APPROACH;
    if (this.t < due) return;
    if (this.ready) this.u = this.t - due > dt ? 0 : this.t - due;
    else this.waited += Math.min(dt, this.t - due);
  }
  get done() { return this.u >= this.length; }
  get length() { return this.failed ? 0.3 : THROUGH; }
  get a() { return clamp01(this.t / APPROACH); }
  get p() { return this.u < 0 ? 0 : clamp01(this.u / this.length); }

  open() {
    const d = this.c.door;
    if (d.kind === 'open') return 1;
    const creep = 1 - Math.exp(-this.waited * 0.8);
    const held = lerp(AJAR, AJAR + 0.15, creep) * span(0.25, 1, this.a);
    return lerp(held, 1, 1 - (1 - clamp01(this.p / 0.6)) ** 2.2);
  }

  fill(s: CrossingState) {
    const p = this.p, to = this.failed ? this.from : this.c.way === 'enter' ? 1 : this.c.way === 'leave' ? 0 : this.from;
    s.crossing = this.c;
    s.phase = this.u >= 0 ? 'through' : this.t >= APPROACH ? 'hold' : 'approach';
    s.progress = (Math.min(this.t, APPROACH) + Math.max(0, Math.min(this.u, this.length))) / (APPROACH + this.length);
    s.open = this.open();
    s.mix = this.failed || this.u < 0 ? 0 : this.glide ? span(0, 0.6, p) : this.waited < 0.1 && this.c.door.kind !== 'open' ? 1 : span(0, 0.3, p);
    s.inside = lerp(this.from, to, span(0, 0.85, p) * 0.85 + 0.15 * this.a);
    s.waited = this.waited;
  }
}

export interface Eye { x: number; y: number; z: number }

export function marks(d: PortalDoor, start: Eye, tanHalf: number, aspect: number) {
  const x = d.leaves === 1 && d.kind !== 'open' ? -d.hinge * d.width * 0.14 : 0;
  const hold: Eye = { x: lerp(x, start.x, 0.25), y: 1.6, z: Math.min(Math.max(1.25, d.width * 0.55 + 0.75), Math.max(1.0, start.z - 0.35)) };
  const open = d.leaves === 1 ? d.width * 0.4 : d.width * 0.5;
  const clear = Math.min((d.height - 1.6) / tanHalf, open / (tanHalf * aspect));
  return { hold, end: { x, y: 1.6, z: -Math.max(0.3, 0.5 - clear * 0.4) } };
}

export function eyeAt(c: Course, start: Eye, hold: Eye, end: Eye, out: Eye): Eye {
  const creep = (1 - Math.exp(-c.waited * 0.7)) * 0.22;
  const a = c.a, k = a * (1.15 - 0.15 * a) * 0.5 + ease(a) * 0.5;
  let f = k;
  const hz = hold.z - creep;
  out.x = lerp(start.x, hold.x, ease(a)); out.y = lerp(start.y, hold.y, ease(a)); out.z = lerp(start.z, hz, f);
  if (c.u >= 0 && !c.failed) {
    const p = c.p;
    f = p * (0.55 + 0.45 * p);
    f = Math.min(1, f * 1.35);
    out.x = lerp(hold.x, end.x, ease(p * 1.3)); out.y = lerp(hold.y, end.y, p); out.z = lerp(hz, end.z, f);
  }
  return out;
}
