
export interface Spring {
  response: number;
  damping: number;
}

export interface Curve {
  ms: number;
  at: number[];
  v: number[];
  to: number;
}

const STEP = 1 / 240;

export function swing(s: Spring, x: number, v: number, t: number): [number, number] {
  const w = (2 * Math.PI) / Math.max(0.02, s.response), z = Math.min(1, Math.max(0.1, s.damping));
  if (z >= 0.999) {
    const b = v + w * x, e = Math.exp(-w * t);
    return [(x + b * t) * e, (v - w * b * t) * e];
  }
  const a = z * w, d = w * Math.sqrt(1 - z * z), b = (v + a * x) / d, e = Math.exp(-a * t), c = Math.cos(d * t), n = Math.sin(d * t);
  const p = e * (x * c + b * n);
  return [p, e * ((b * d - a * x) * c - (x * d + a * b) * n)];
}

export function spring(s: Spring, from: number, to: number, v = 0, near = 0.004, most = 1.2): Curve {
  const x = from - to;
  let end = 0;
  for (let t = STEP; t <= most; t += STEP) {
    const [p, q] = swing(s, x, v, t);
    if (Math.abs(p) > near || Math.abs(q) > near * 12) end = t;
  }
  end = Math.min(most, end + STEP);
  const n = Math.max(2, Math.min(48, Math.ceil(end * 60)));
  const at: number[] = [], sp: number[] = [];
  for (let i = 0; i <= n; i++) {
    const [p, q] = swing(s, x, v, (end * i) / n);
    const k = i / n, fade = k > 0.8 ? 1 - (k - 0.8) / 0.2 : 1;
    at.push(i === n ? to : to + p * fade); sp.push(i === n ? 0 : q);
  }
  return { ms: end * 1000, at, v: sp, to };
}

export function glide(from: number, to: number, ms: number, ease: (k: number) => number): Curve {
  const n = 20, at: number[] = [], v: number[] = [], dt = ms / 1000 / n;
  for (let i = 0; i <= n; i++) at.push(i === n ? to : from + (to - from) * ease(i / n));
  for (let i = 0; i <= n; i++) v.push((at[Math.min(n, i + 1)] - at[Math.max(0, i - 1)]) / (dt * (i === 0 || i === n ? 1 : 2)));
  return { ms, at, v, to };
}

export function sample(c: Curve, ms: number): [number, number] {
  const n = c.at.length - 1;
  if (!(ms < c.ms)) return [c.to, 0];
  const f = Math.max(0, (ms / c.ms) * n), i = Math.min(n - 1, Math.floor(f)), k = f - i;
  return [c.at[i] + (c.at[i + 1] - c.at[i]) * k, c.v[i] + (c.v[i + 1] - c.v[i]) * k];
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const span = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));
