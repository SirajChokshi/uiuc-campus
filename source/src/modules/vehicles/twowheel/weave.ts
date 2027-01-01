import { clamp } from './model.ts';

export interface Walker { id: number; ahead: number; left: number; vAhead: number; vLeft: number;   scripted?: boolean }

export interface Weaving { yaw: number; slow: number }

const GAP = 1.15;

export function alongArc(f: number, l: number, k: number, out: { ahead: number; left: number }) {
  if (Math.abs(k) < 0.005) { out.ahead = f; out.left = l; return out; }
  const r = 1 / k, dl = r - l;
  const ang = Math.atan2(f, dl * Math.sign(r));
  out.ahead = ang * Math.abs(r);
  out.left = r - Math.sign(r) * Math.hypot(f, dl);
  return out;
}

export class Weaver {
  private id = -1;
  private side = 0;
  private recheck = 0;
  warned = false;
  readonly out: Weaving = { yaw: 0, slow: 0 };

  reset() { this.id = -1; this.side = 0; this.out.yaw = this.out.slow = 0; }

  step(people: readonly Walker[], v: number, steer: number, open: (ahead: number, left: number) => boolean, dt = 1 / 30): Weaving {
    const o = this.out;
    o.yaw = o.slow = 0;
    if (v < 1.5) { this.id = -1; return o; }
    const reach = this.warned ? clamp(v * 2, 6, 20) : clamp(v * 1.5, 5, 17), when = (w: Walker) => w.ahead / Math.max(1, v - w.vAhead);
    const where = (w: Walker, t: number) => w.left + w.vLeft * Math.min(t, 1.2);
    let best: Walker | null = null, at = 0, lat = 0, score = Infinity;
    for (const w of people) {
      if (w.ahead < 0.4 || w.ahead > reach) continue;
      const t = when(w), l = where(w, t), mine = w.id === this.id;
      if (Math.abs(l) > GAP + (mine ? 0.3 : 0.05)) continue;
      const s = w.ahead - (mine ? 2.5 : 0);
      if (s < score) { score = s; best = w; at = t; lat = l; }
    }
    if (!best) { this.id = -1; return o; }
    const B = best;

    const cost = (side: number) => {
      const to = lat + side * GAP;
      let c = Math.abs(to) - side * steer * 0.8;
      for (const w of people) {
        if (w === B || Math.abs(w.ahead - B.ahead) > 3.5) continue;
        const d = Math.abs(where(w, at) - to);
        if (d < GAP) c += (GAP - d) * 3;
      }
      return open(B.ahead, to) ? c : c + 10;
    };
    if (B.id !== this.id || (this.recheck -= dt) <= 0) {
      const l = cost(1), r = cost(-1), pref = Math.min(l, r) >= 10 ? 0 : l < r ? 1 : -1;
      if (B.id !== this.id || !this.side) this.side = pref;
      else {
        const [mine, other] = this.side > 0 ? [l, r] : [r, l];
        if (mine >= 10 || (at > 0.5 && mine - other > 1.2)) this.side = pref;
      }
      this.id = B.id; this.recheck = 0.27;
    }
    const need = lat + this.side * GAP;
    if (this.side && need * this.side > 0) {
      const d = Math.max(2, best.ahead), lead = this.warned ? 1 : 0.55 + 0.45 * clamp(1.6 - at, 0, 1);
      o.yaw = clamp(((2.2 * need * v) / (d * d)) * lead, -1.5, 1.5);
      if (steer * o.yaw < 0 && Math.abs(lat) > 0.75) o.yaw *= 0.5;
    }
    if (!best.scripted && ((!this.side && at < 1) || (at < (this.warned ? 0.4 : 0.6) && Math.abs(lat) < 0.55))) o.slow = clamp(1.25 - at, 0.3, 1);
    return o;
  }
}

export function guide(err: number, off: number, half: number) {
  const fade = clamp(1 - (Math.abs(err) - 0.12) / 0.2, 0, 1);
  if (!fade) return 0;
  const edge = Math.max(0, Math.abs(off) - Math.max(0.2, half - 0.5));
  return clamp(err * 1.2 - Math.sign(off) * edge * 0.8, -0.35, 0.35) * fade;
}
