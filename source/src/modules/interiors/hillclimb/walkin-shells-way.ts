
import { aside, depth, pointAt, type Half, type V3, type Walker, type Way } from '../ewperf/inwalk-way.ts';

export interface Lane {
  h: Half;
  reach: number; lean: number;
  half: number; wide: number;
  floor?: number[];
}
export const STEP = 0.25;

const MOUTH = 0.6, CATCH = 0.5, OFF = 0.05, SLIDE = 2.5;
const STRIDE = 0.2, CROSSING = 0.7, BRISK = 9;
const UNDER = 0.6;
const MEET = 0.12, APART = 0.12;
const MEANT = 0.6, ASTRAY = 0.4;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export function floorOn(l: Lane, r: number) {
  const F = l.floor;
  if (!F?.length) return l.h.y;
  const k = clamp(r / STEP, 0, F.length - 1), i = Math.min(F.length - 2, Math.floor(k));
  return i < 0 ? F[0] : mix(F[i], F[i + 1], k - i);
}

export class Guide {
  readonly out: Lane; readonly in: Lane;
  readonly way: Way;
  readonly turn: { in: number; out: number; wall: number; enter: number; leave: number };
  readonly wall: number; readonly skew: number;
  private s0: number; private s1: number; private y0: number; private y1: number;
  private tall: boolean; private top: number; private sA: number; private sB: number; private end: number;
  readonly gap: number;
  private p: V3 = { x: 0, y: 0, z: 0 };
  landing: ((x: number, z: number) => boolean) | null = null;

  constructor(out: Lane, inn: Lane) {
    this.out = out; this.in = inn;
    const h = inn.h, a = pointAt(out.h, out.reach, floorOn(out, out.reach), out.lean), b = pointAt(h, -inn.reach, h.y, inn.lean);
    this.wall = depth(h, out.h.x, out.h.z); this.skew = aside(h, out.h.x, out.h.z);
    const end = depth(h, a.x, a.z), far = aside(h, a.x, a.z), near = Math.min(0, this.wall), fore = Math.max(0, this.wall);
    const enter = Math.min(fore + MEET, end - 0.4), leave = Math.max(near - MEET, 0.4 - inn.reach);
    this.turn = { in: Math.max(Math.min(-Math.min(0.15, inn.reach - 0.25), leave - APART), 0.25 - inn.reach), out: Math.min(Math.max(0.2, this.wall + 0.2, enter + APART), end - 0.25), wall: this.wall, enter, leave };
    const need = Math.max(0, Math.abs(this.skew) * 0.8 - (fore - near));
    this.s1 = Math.min(end, fore + Math.max(0.5, need * 0.7));
    this.s0 = Math.max(-inn.reach, near - Math.max(0.3, need * 0.3));
    this.sA = far; this.sB = inn.lean; this.end = end;
    const rise = h.y - out.h.y;
    this.y1 = Math.min(end, fore + clamp(Math.abs(rise) * 0.8, 0.6, 1.6));
    this.y0 = Math.max(-inn.reach, near - clamp(Math.abs(rise) * 0.6, 0.5, 1));
    this.top = floorOn(out, this.y1 - this.wall);
    const climb = h.y - this.top;
    this.tall = climb > UNDER;
    if (this.tall) { this.turn.out = Math.min(this.turn.out, Math.max(0.2, Math.min(this.wall + 0.2, 0.2 + Math.max(0, this.wall) * 0.5))); const k = UNDER / climb, t = this.turn.in; this.y0 = Math.max(this.y0, t - ((this.y1 - t) * k) / (1 - k)); }
    this.gap = Math.hypot(Math.abs(this.wall), this.skew, rise);
    const bent = Math.abs(far) > 0.4 || Math.abs(rise) > 0.5 || !!inn.lean, half = Math.min(out.half, inn.half);
    this.way = { a, m: { x: h.x, y: this.height(0), z: h.z }, b, nx: h.nx, nz: h.nz, half: bent ? Math.min(half, 0.2) : half, halfOut: out.wide, halfIn: inn.wide,
      out: end, in: inn.reach, open: false, armed: false, held: false, limp: false, span: Math.abs(far) > 0.2, side: 1, pace: Infinity, passes: true, across: this };
  }

  middle(t: number) {
    const o = t >= this.wall ? mix(this.skew, this.sA, clamp((t - this.wall) / (this.end - this.wall || 1), 0, 1)) : this.skew;
    const i = this.sB * clamp(-t / (this.in.reach || 1), 0, 1);
    return t >= this.s1 ? o : t <= this.s0 ? i : mix(i, o, (t - this.s0) / (this.s1 - this.s0));
  }
  height(t: number) {
    if (this.tall && this.way?.side < 0) return Math.max(this.ramp(t), this.in.h.y - UNDER * clamp((t - this.y0) / (this.turn.out - this.y0 || 1), 0, 1));
    return this.ramp(t);
  }
  private ramp(t: number) {
    if (t >= this.y1) return floorOn(this.out, t - this.wall);
    if (t <= this.y0) return this.in.h.y;
    return mix(this.in.h.y, this.top, (t - this.y0) / (this.y1 - this.y0));
  }
  private width(t: number) {
    const w = this.way;
    return t >= 0 ? mix(w.half, w.halfOut, clamp(t / (w.out || 1), 0, 1)) : mix(w.half, w.halfIn, clamp(-t / (w.in || 1), 0, 1));
  }

  sight(t: number, s: number, y: number, inside: boolean) {
    const w = this.way;
    let side = 0, lift = 0;
    if (Math.abs(this.skew) >= 0.2) {
      const mid = this.middle(t);
      if (inside) side = this.sB * clamp(-t / (w.in || 1), 0, 1) - mid;
      else if (t < w.out) {
        const line = mix(this.skew, this.sA, clamp((t - this.wall) / (this.end - this.wall || 1), 0, 1)), off = s - mid;
        const near = clamp(Math.abs(this.skew) + 1.5 - Math.abs(off), 0, 1), k = 1 - clamp((t - Math.max(0, this.wall)) / (w.out - Math.max(0, this.wall) || 1), 0, 1);
        side = (line - mid + (clamp(off, -w.halfOut, w.halfOut) - off) * k) * near;
      }
    }
    if (Math.abs(this.in.h.y - this.top) > 0.3 && t > this.y0 && (t < this.y1 || this.tall)) lift = (inside ? this.in.h.y : floorOn(this.out, Math.max(0, t - this.wall))) - y;
    return { side, lift };
  }
  get hold() { return Math.min(1.2, Math.max(Math.abs(this.wall) / 3, this.gap / 5)); }

  carry(b: Walker, dt: number): boolean {
    const w = this.way, h = this.in.h, f = b.feet, v = b.vel, t0 = depth(h, f.x, f.z), s0 = aside(h, f.x, f.z), ground = this.height(t0);
    if (Math.abs(f.y - ground) > 1.5 && Math.abs(f.y - w.a.y) > 1 && Math.abs(f.y - w.b.y) > 1 && !(w.held && f.y > Math.min(w.a.y, w.b.y) - 1 && f.y < Math.max(w.a.y, w.b.y) + 1)) { w.held = false; return false; }
    let vt = v.x * h.nx + v.z * h.nz, vs = v.z * h.nx - v.x * h.nz;
    const c0 = this.middle(t0), off = s0 - c0, edge = this.width(t0);
    if (w.held && (t0 > w.out + MOUTH + 0.5 || t0 < -w.in - MOUTH - 0.5 || Math.abs(off) > edge + 3.5)) w.held = false;
    const pad = w.side < 0 ? this.landing : null, pace = pad ? Math.hypot(vt, vs) : 0, share = pad ? vt / (pace || 1) : 1;
    if (pad && w.held && !w.limp && t0 < this.turn.in && pace > 0.5 && Math.abs(share) < ASTRAY) { w.held = false; return false; }
    if (!w.held) {
      if (!w.armed || w.limp) return false;
      if (pad && (share < MEANT || !(pad(f.x, f.z) || (t0 >= -w.in - 0.1 && Math.abs(off) <= edge + 0.1)))) return false;
      const side = w.side, end = side > 0 ? w.out : w.in, m = this.middle(side * end), r = t0 * side;
      const straight = w.span && side > 0 ? Math.abs(s0 - clamp(s0, Math.min(0, m), Math.max(0, m))) : Math.abs(s0 - m);
      if (r > end + MOUTH || r < Math.min(-0.6, side > 0 ? this.wall - 0.6 : -this.wall - 0.6) || Math.min(Math.abs(off), straight) > edge + CATCH) return false;
      if (-vt * side < 0.2 || f.y < ground - 0.9 || Math.abs(f.y - (side > 0 ? floorOn(this.out, t0 - this.wall) : h.y)) > 1.2) return false;
      w.held = true;
    }
    const speed = Math.hypot(vt, vs);
    if (w.limp) { vt = w.side * SLIDE; vs = 0; }
    else if (speed > 0.3 && Math.abs(vt) / speed > 0.35 && Math.abs(off) >= edge - 0.02 && vs * off > 0) { vt = Math.sign(vt) * Math.max(Math.abs(vt), speed * 0.85); vs = 0; }
    else if (speed > 0.8 && w.span && Math.abs(vt) / speed > 0.2) vt = Math.sign(vt) * Math.max(Math.abs(vt), speed * 0.85);
    const lo = Math.min(this.s0, this.y0), hi = Math.max(this.s1, this.y1), run = hi - lo;
    if (this.gap > 1.5 && Math.abs(vt) > 0.8 && t0 > lo && t0 < hi) vt = Math.sign(vt) * Math.max(Math.abs(vt), Math.min(BRISK, run / CROSSING));
    const slope = Math.abs(this.middle(t0 + 0.1) - this.middle(t0 - 0.1)) / 0.2, most = (STRIDE / Math.hypot(1, slope)) / Math.max(dt, 1 / 60);
    vt = clamp(vt, -most, most);
    const t = t0 + vt * dt, c1 = this.middle(t), lim = this.width(t);
    let rel = off + vs * dt;
    if (Math.abs(rel) > lim) {
      const was = Math.abs(off), pull = Math.max(1.5, Math.abs(vt) * Math.max(0.9, (was - lim) / Math.max(0.3, Math.abs(t0))));
      rel = Math.sign(rel) * Math.max(lim, Math.min(Math.abs(rel), Math.max(was, lim)) - pull * dt);
    } else if (Math.abs(vt) > 0.5 && Math.abs(t) < Math.abs(t0)) rel -= Math.sign(rel) * Math.min(Math.abs(rel), 0.25 * Math.abs(vt) * dt);
    const p = pointAt(h, t, this.height(t), c1 + rel);
    if ((t > w.out + OFF - 1e-6 || t < -w.in - OFF + 1e-6) && Math.abs(t) > Math.abs(t0)) w.held = false;
    const dy = p.y - f.y, left = Math.max(0.05, vt >= 0 ? w.out - t : t + w.in);
    const rise = Math.max(0.08, (3 + Math.abs(vt) * 1.5) * dt, (Math.abs(dy) * Math.abs(vt) * dt) / left);
    this.p.x = p.x; this.p.z = p.z; this.p.y = w.held ? f.y + clamp(dy, -rise, rise) : p.y;
    b.carry(this.p);
    b.grounded = true; v.y = 0; b.floor = null;
    return true;
  }
}
