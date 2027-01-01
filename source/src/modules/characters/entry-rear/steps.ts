

export interface Hold { f: number; y: number }
export interface Climb {
  holds: Hold[];
  lead: number;
  door: number; room: number; floor: number; inward: boolean;
  seconds: number;
}
export interface Footing { f: number; y: number;   air: number }

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };

const count = (c: Climb) => c.holds.length;
const LAP = 0.35;
const span = (c: Climb) => 1 / (count(c) - (count(c) - 1) * LAP);
const startOf = (c: Climb, i: number) => i * span(c) * (1 - LAP);
const onto = (c: Climb, i: number) => c.holds[Math.min(i + 1, c.holds.length - 1)];

export function footAt(c: Climb, s: number, u: number, out: Footing): Footing {
  let at = c.holds[0];
  const w = span(c);
  out.air = 0;
  for (let i = 0; i < count(c); i++) {
    if ((i % 2 === 0) !== (s === c.lead)) continue;
    const to = onto(c, i), t = u >= 1 ? 1 : clamp((u - startOf(c, i)) / w);
    if (t <= 0) break;
    if (t >= 1) { at = to; continue; }
    const up = to.y > at.y;
    const ky = up ? ease(t / 0.7) : ease((t - 0.3) / 0.7), kf = up ? ease((t - 0.25) / 0.75) : ease(t / 0.75);
    out.air = Math.sin(Math.PI * t);
    out.f = at.f + (to.f - at.f) * kf;
    out.y = at.y + (to.y - at.y) * ky + 0.09 * out.air;
    return out;
  }
  out.f = at.f; out.y = at.y;
  return out;
}

const knot = (c: Climb, i: number, key: 'f' | 'y') => {
  const j = Math.min(count(c), Math.max(0, i));
  const a = j === 0 ? c.holds[0] : onto(c, j - 1), b = j <= 1 ? c.holds[0] : onto(c, j - 2);
  const k = a.y === b.y ? 0.5 : a.y > b.y ? 0.62 : 0.38;
  return b[key] + (a[key] - b[key]) * k;
};

export function bodyAt(c: Climb, u: number, out: Hold): Hold {
  const n = count(c), x = clamp(u) * n, i = Math.min(n - 1, Math.floor(x)), t = x - i;
  const cr = (key: 'f' | 'y') => {
    const p0 = knot(c, i - 1, key), p1 = knot(c, i, key), p2 = knot(c, i + 1, key), p3 = knot(c, i + 2, key);
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  };
  out.f = cr('f'); out.y = cr('y');
  return out;
}

export function under(c: Climb, f: number) {
  const inside = c.inward ? f - c.door : c.door - f;
  return ease((inside + 0.6) / 0.6);
}
