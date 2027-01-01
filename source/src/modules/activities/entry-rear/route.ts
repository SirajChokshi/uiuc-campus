import type { Climb, Hold } from '../../characters/entry-rear/steps.ts';
import type { RearWay } from '../../vehicles/api.ts';

export type P = [number, number];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const gap = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const length = (path: P[]) => path.reduce((n, p, i) => (i ? n + gap(path[i - 1], p) : 0), 0);

function crosses(a: P, b: P, hw: number, hl: number) {
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 2; i++) {
    const h = i ? hl : hw, d = b[i] - a[i];
    if (Math.abs(d) < 1e-9) { if (Math.abs(a[i]) >= h) return false; continue; }
    let u = (-h - a[i]) / d, v = (h - a[i]) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    if (t0 >= t1) return false;
  }
  return true;
}

export function round(a: P, b: P, hw: number, hl: number): P[] {
  const m = 0.4, W = hw + m, L = hl + m;
  const out = (p: P): P => (Math.abs(p[0]) < W && Math.abs(p[1]) < L ? (W - Math.abs(p[0]) < L - Math.abs(p[1]) ? [Math.sign(p[0] || 1) * W, p[1]] : [p[0], Math.sign(p[1] || 1) * L]) : p);
  const A = out(a), Z = out(b), clear = (p: P, q: P) => !crosses(p, q, W - 0.02, L - 0.02);
  if (clear(A, Z)) return [a, b];
  const C: P[] = [[W + 0.25, L + 0.25], [W + 0.25, -L - 0.25], [-W - 0.25, -L - 0.25], [-W - 0.25, L + 0.25]];
  let best: P[] = [a, b], least = Infinity;
  for (let i = 0; i < 4; i++) for (const dir of [1, -1]) {
    const way: P[] = [A];
    for (let n = 0; n < 3; n++) {
      const c = C[(i + dir * n + 8) % 4];
      if (!clear(way[way.length - 1], c)) break;
      way.push(c);
      if (clear(c, Z)) { const all = [a, ...way.slice(1), b], l = length(all); if (l < least) { least = l; best = all; } break; }
    }
  }
  return best;
}

export function along(path: P[], d: number, out: P): P {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], l = gap(a, b);
    if (d <= l || i === path.length - 1) { const t = l > 0 ? clamp(d / l, 0, 1) : 1; out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; return out; }
    d -= l;
  }
  out[0] = path[0][0]; out[1] = path[0][1];
  return out;
}

export function holdsIn(w: RearWay, ground: number): P[] {
  const s = w.step && w.step.y - ground > 0.15 && w.floor - w.step.y > 0.12 ? w.step : null;
  const edge = s ? s.z : w.z;
  const holds: P[] = [[edge + 0.3, ground]];
  if (s) holds.push([Math.max(w.z + 0.1, s.z - 0.14), s.y]);
  holds.push([w.z - 0.24, w.floor]);
  return holds;
}

export function climbOver(w: RearWay, holds: P[], inward: boolean, lead: number): Climb {
  const z0 = holds[0][0], dir = inward ? -1 : 1;
  const list: Hold[] = holds.map(([z, y]) => ({ f: (z - z0) * dir, y }));
  return { holds: list, lead, door: (w.z - z0) * dir, room: w.top - w.floor, floor: w.floor, inward, seconds: (inward ? 0.3 : 0.32) * list.length };
}

export const dashSeconds = (d: number) => { const v = clamp(d / 1.8, 2.6, 4.6); return Math.max(0, d - 0.25) / v + v / 14 + 0.5; };

export const walkPace = (d: number) => clamp(d / 1.8, 1.7, 2.0);

export function rollOn(speed: number, far: number, reach = 13, slow = 4) {
  const v = Math.abs(speed), decel = 4.5;
  const braking = v > slow ? (v * v - slow * slow) / (2 * decel) : 0, at = Math.min(v, slow);
  return Math.max(braking + at * 0.3 + (at * at) / 20, far - reach + 1.5);
}

export function pullingUp(stop: P, speed: number) {
  const ahead = -stop[1] * (speed < 0 ? -1 : 1), v = Math.abs(speed);
  return v < 14 && Math.abs(stop[0]) < 11 && ahead > -10 && ahead < 13 + (v * v) / 7 + 4;
}
