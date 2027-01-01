
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3, Walker, Way } from '../ewperf/inwalk-way.ts';

export interface Leg {
  x: number; y: number; z: number;
  nx: number; nz: number;
  len: number; lean: number; endY: number;
  seam: number; land: number;
  half: number;
  floor?: number[];
  keep: number;
  aside?: boolean;
  door?: number;
}

export const STEP = 0.25;
export const MOUTH = 0.6;
const CATCH = 0.5, OFF = 0.05, SLIDE = 2.5, PACE = 3.6;
const ONWARD = 1.6;
const MEANT = 0.6, ASTRAY = 0.4;
export const MOST_TURN = (100 * Math.PI) / 180, STRAIGHTEN = (15 * Math.PI) / 180;

export const along = (l: Leg, x: number, z: number) => (x - l.x) * l.nx + (z - l.z) * l.nz;
export const beside = (l: Leg, x: number, z: number) => (z - l.z) * l.nx - (x - l.x) * l.nz;
const share = (l: Leg, t: number) => Math.max(0, Math.min(1, t / (l.len || 1)));
export const middleOf = (l: Leg, t: number) => l.lean * share(l, t);
export const spanOf = (l: Leg, off: number) => (l.door ? Math.max(Math.min(0, l.door), Math.min(Math.max(0, l.door), off)) : 0);
const widthOf = (l: Leg, t: number) => l.half * (0.5 + 0.5 * share(l, t));

export function floorOf(l: Leg, t: number) {
  const f = l.floor;
  if (!f || f.length < 2) return l.y + (l.endY - l.y) * share(l, t);
  const k = Math.max(0, Math.min(f.length - 1, t / STEP)), i = Math.min(f.length - 2, Math.floor(k));
  return f[i] + (f[i + 1] - f[i]) * (k - i);
}

export function onLeg(l: Leg, t: number, s = middleOf(l, t), o: V3 = { x: 0, y: 0, z: 0 }): V3 {
  o.x = l.x + l.nx * t - l.nz * s; o.z = l.z + l.nz * t + l.nx * s; o.y = floorOf(l, t);
  return o;
}

export const turnOf = (out: Leg, inn: Leg) => wrapAngle(yawFromDir(inn.nx, inn.nz) - yawFromDir(-out.nx, -out.nz));

export function spin<T extends { x: number; z: number }>(v: T, a: number): T {
  const c = Math.cos(a), s = Math.sin(a), x = v.x;
  v.x = x * c + v.z * s; v.z = v.z * c - x * s;
  return v;
}

const at: V3 = { x: 0, y: 0, z: 0 };

export class Guide {
  out: Leg; in: Leg;
  why: string;
  due = false;
  private fresh = false;
  private rel = 0;
  landing: ((x: number, z: number) => boolean) | null = null;

  constructor(out: Leg, inn: Leg, why = '') { this.out = out; this.in = inn; this.why = why; }

  leg(inside: boolean) { return inside ? this.in : this.out; }
  get turn() { return turnOf(this.out, this.in); }
  reset() { this.due = this.fresh = false; this.rel = 0; }

  near(inside: boolean, p: V3, more = 0.8) { const l = this.leg(inside); return along(l, p.x, p.z) < l.len + more; }

  catch(w: Way, x: number, z: number, far: number, before: number) {
    const l = this.out, t = along(l, x, z), off = beside(l, x, z) - middleOf(l, t);
    if (t > l.len + before || t < l.seam - 1 || Math.abs(off) > far) return false;
    w.held = w.armed = true; this.rel = off; this.due = this.fresh = false;
    return true;
  }

  carry(w: Way, b: Walker, dt: number): boolean {
    const l = this.leg(w.side < 0), f = b.feet, v = b.vel;
    const t0 = along(l, f.x, f.z), off = beside(l, f.x, f.z) - middleOf(l, t0), ground = floorOf(l, t0);
    let vt = v.x * l.nx + v.z * l.nz, vs = v.z * l.nx - v.x * l.nz;
    if (w.held && !this.due && (t0 > l.len + MOUTH + 0.5 || t0 < l.seam - 1 || Math.abs(off) > l.half + 3 || Math.abs(f.y - ground) > 1.5)) w.held = false;
    const pad = w.side < 0 ? this.landing : null, pace = pad ? Math.hypot(vt, vs) : 0, share = pad ? -vt / (pace || 1) : 1;
    if (pad && w.held && !this.fresh && !this.due && !w.limp && pace > 0.5 && Math.abs(share) < ASTRAY) { w.held = false; return false; }
    if (!w.held) {
      this.due = this.fresh = false;
      if (pad && (share < MEANT || !(pad(f.x, f.z) || (t0 <= l.len + 0.1 && Math.abs(off) <= l.half + 0.1)))) return false;
      if (!w.armed || w.limp || t0 > l.len + MOUTH || t0 < l.seam - 1 || (Math.abs(off) > l.half + CATCH && Math.abs(off - spanOf(l, off)) > CATCH)) return false;
      if (vt > -0.2 || f.y < ground - 0.8 || f.y > ground + 1.2) return false;
      w.held = true; this.rel = off;
    }
    const speed = Math.hypot(vt, vs);
    if (w.limp) { vt = SLIDE; vs = 0; this.due = false; }
    else if (speed > 0.3 && Math.abs(vt) / speed > 0.35) {
      vt = Math.sign(vt) * Math.max(Math.abs(vt), speed * 0.9); vs *= 0.5;
    }
    if (this.fresh) {
      if (vt < -0.3) this.fresh = false;
      else vt = Math.max(vt, ONWARD);
    }
    vt = Math.max(-PACE, Math.min(PACE, vt));
    let t = t0 + vt * dt;
    if (t <= l.seam && vt < 0) { t = Math.min(t0, l.seam); this.due = true; }
    else if (vt > 0.2) this.due = false;
    const lim = widthOf(l, t);
    let rel = this.rel + vs * dt;
    if (Math.abs(rel) > lim) {
      const was = Math.abs(this.rel), pull = Math.max(1.5, Math.abs(vt) * Math.max(0.9, (was - lim) / Math.max(0.3, t0 - l.seam)));
      rel = Math.sign(rel) * Math.max(lim, Math.min(Math.abs(rel), Math.max(was, lim)) - pull * dt);
    } else if (vt < -0.5) rel -= Math.sign(rel) * Math.min(Math.abs(rel), 0.3 * -vt * dt);
    this.rel = rel;
    onLeg(l, t, middleOf(l, t) + rel, at);
    const end = t > l.len + OFF - 1e-6 && vt > 0;
    if (end) { w.held = false; this.fresh = false; }
    else {
      const dy = at.y - f.y, most = Math.max(0.04, (1.2 + Math.abs(vt)) * dt);
      if (Math.abs(dy) > most && Math.abs(dy) < 1.2) at.y = f.y + Math.sign(dy) * most;
    }
    b.carry(at);
    b.grounded = true; v.y = 0; b.floor = null;
    return true;
  }

  across(into: boolean, p: V3, v: { x: number; z: number }) {
    const a = this.leg(!into), b = this.leg(into);
    let turn = into ? this.turn : -this.turn;
    const speed = Math.hypot(v.x, v.z);
    if (speed > 0.3 && b.keep < 1) {
      const slant = wrapAngle(yawFromDir(v.x, v.z) - yawFromDir(-a.nx, -a.nz));
      if (Math.abs(slant) < 1.4) {
        const more = Math.max(-STRAIGHTEN, Math.min(STRAIGHTEN, -slant * (1 - b.keep))), most = Math.max(MOST_TURN, Math.abs(turn));
        turn = Math.max(-most, Math.min(most, turn + more));
      }
    }
    const t = along(a, p.x, p.z), off = beside(a, p.x, p.z) - middleOf(a, t);
    const lim = widthOf(b, b.land), rel = Math.max(-lim, Math.min(lim, -off));
    return { to: onLeg(b, b.land, middleOf(b, b.land) + rel), turn, rel };
  }

  arrived(w: Way, into: boolean, rel: number) {
    w.side = into ? -1 : 1; w.held = true;
    this.due = false; this.fresh = true; this.rel = rel;
  }
}

export function guideWay(g: Guide): Way {
  const i = g.in, o = g.out;
  return { a: onLeg(o, o.len), m: { x: i.x, y: i.y, z: i.z }, b: onLeg(i, i.len), nx: -i.nx, nz: -i.nz, half: 0.1, halfOut: o.half, halfIn: i.half,
    out: o.len, in: i.len, open: false, armed: false, held: false, limp: false, span: false, side: 1, pace: PACE, passes: true, guide: g };
}
