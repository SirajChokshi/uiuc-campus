import { STEP, type V3 } from '../../../core/physics.ts';
import type { Traversal } from '../moves/parkour.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function bend(u: number, a: number, b: number) {
  const w = 1 - u;
  return u * w * w * a + u * u * (3 - 2 * u) - u * u * w * b;
}
const slope = (v: number, span: number, secs: number) => clamp((v * secs) / Math.max(span, 1e-3), 0, 2.4);

export interface Flow {
  enter: number; leave: number;
  effort: number;
  plain?: boolean;
}

interface Mover {
  feet: V3; vel: V3; grounded: boolean;
  floorAt(x: number, top: number, z: number, depth: number): { y: number } | null;
}

export function climbTime(near: number, h: number, run: number) {
  const still = 1 - ramp(0.5, 4.3, run), tall = ramp(0.7, 1.9, h);
  const base = 0.2 + h * 0.2 + near * 0.05 - run * 0.01;
  return clamp(base + tall * (0.36 + 0.14 * still) + still * 0.06 * (1 - tall), 0.3, 1.12);
}

export function vaultExtra(h: number, run: number) {
  return (1 - ramp(0.5, 3.5, run)) * (0.1 + 0.08 * ramp(0.6, 1.4, h)) + 0.16 * ramp(1.1, 1.55, h);
}

export function pace(b: Mover, m: Traversal, onward: boolean, plain = false) {
  const enter = clamp(b.vel.x * m.dx + b.vel.z * m.dz, 0, 8), rise = m.top - m.from.y;
  const g = b.grounded ? null : b.floorAt(m.from.x, m.from.y + 0.1, m.from.z, 2.5);
  const h = rise + (g ? clamp(m.from.y - g.y, 0, 1) * 0.5 : 0);
  let effort: number;
  if (m.kind === 'mantle') {
    effort = ramp(0.9, 1.8, h);
    m.duration = Math.max(m.duration, climbTime(m.near, h, enter));
    m.exit *= mix(1, 0.6, effort);
  } else {
    effort = ramp(1.1, 1.55, h);
    m.duration += vaultExtra(h, enter);
    m.exit *= mix(1, 0.75, effort);
  }
  m.duration = Math.max(1, Math.round(m.duration / STEP)) * STEP - 1e-6;
  m.flow = { enter, leave: onward ? m.exit : m.exit * 0.4, effort, plain };
}

export function flowAlong(m: Traversal, f: Flow, k: number, out: V3): V3 {
  k = clamp(k, 0, 1);
  const T = m.duration, rise = m.top - m.from.y;
  let d: number, y: number;
  if (m.kind === 'vault') {
    const mid = clamp((m.near + m.far) / 2, 0.1, m.length - 0.3), K = 0.47;
    const t0 = K * T, t1 = (1 - K) * T, rest = m.length - mid;
    const over = (mid / t0 + rest / t1) / 2;
    d = k < K ? mid * bend(k / K, slope(f.enter, mid, t0), slope(over, mid, t0))
      : mid + rest * bend((k - K) / (1 - K), slope(over, rest, t1), slope(f.leave, rest, t1));
    const sill = m.top - Math.min(0.3, rise * 0.35) + 0.08;
    const up = clamp(K * (m.near / mid) + 0.12, 0.3, K), down = clamp(K + (1 - K) * ((m.far - mid) / rest) - 0.08, K, 0.62);
    if (k < up) y = mix(m.from.y, sill, bend(k / up, 1.3, 0));
    else if (k > down) y = mix(sill, m.to.y, bend((k - down) / (1 - down), 0, 1.5));
    else y = sill;
  } else {
    const hold = Math.max(0, m.near - 0.33), lift = m.low ? 0.5 : 0.62, e = f.effort;
    const from = lift * 0.8, rest = m.length - hold;
    const through = ramp(1, 3.5, f.enter) * (1 - ramp(0.8, 1.5, rise)) * (hold > 0.05 ? 1 : 0);
    const close = mix(clamp(0.22 + hold * 0.15, 0.22, from), from, through), over = clamp((k - from) / (1 - from), 0, 1);
    const t0 = close * T, t1 = (1 - from) * T, pass = through * 0.7 * Math.min(hold / t0, rest / t1);
    d = hold * bend(clamp(k / close, 0, 1), Math.max(f.enter > 0.5 ? 0 : 1, slope(f.enter, hold, t0)), slope(pass, hold, t0))
      + rest * bend(over, slope(pass, rest, t1), slope(f.leave, rest, t1));
    const u = clamp(k / lift, 0, 1);
    const hop = 1 - (1 - u) * (1 - u);
    const caught = clamp(1 - 1.35 / Math.max(rise, 0.1), 0.12, 0.4), c = 0.3;
    const haul = u < c ? caught * bend(u / c, 1.6, 0.5) : caught + (1 - caught) * bend((u - c) / (1 - c), (0.5 * caught * (1 - c)) / (c * (1 - caught)), 0);
    y = mix(m.from.y, m.top, mix(mix(hop, bend(u, 1.4, 0), 0.7), haul, e));
    if (m.low) y += 0.05 * Math.sin(k * Math.PI);
  }
  out.x = m.from.x + m.dx * d; out.y = y; out.z = m.from.z + m.dz * d;
  return out;
}
