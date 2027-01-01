export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const frac = (x: number) => ((x % 1) + 1) % 1;

export function key(t: number, k: readonly number[]) {
  const n = k.length >> 1;
  if (t <= k[0]) return k[1];
  if (t >= k[2 * n - 2]) return k[2 * n - 1];
  let i = 0;
  while (t > k[2 * i + 2]) i++;
  const m = (j: number) => {
    if (j <= 0 || j >= n - 1) return 0;
    const a = (k[2 * j + 1] - k[2 * j - 1]) / (k[2 * j] - k[2 * j - 2]), b = (k[2 * j + 3] - k[2 * j + 1]) / (k[2 * j + 2] - k[2 * j]);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const h = k[2 * i + 2] - k[2 * i], u = (t - k[2 * i]) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * k[2 * i + 1] + (u3 - 2 * u2 + u) * h * m(i) + (3 * u2 - 2 * u3) * k[2 * i + 3] + (u3 - u2) * h * m(i + 1);
}

export function squash(t: number, down: number, end: number, depth = 0.12) {
  if (t <= 0 || t >= end) return 0;
  if (t < down) { const x = t / down, k = Math.min(1.8, (1.5 * down) / Math.max(depth, 0.05)); return x * x * (3 - 2 * x) + k * x * (1 - x) * (1 - x); }
  const x = (t - down) / (end - down);
  return 1 - x * x * x * (x * (x * 6 - 15) + 10);
}

export function gather(x: number, at = 0.58, end = 1.1) {
  if (x <= 0 || x >= end) return 0;
  if (x < at) { const u = x / at; return u * u * (3 - 2 * u) + 1.1 * u * (1 - u) * (1 - u); }
  const u = (x - at) / (end - at);
  return 1 - u * u * (3 - 2 * u);
}

export class Follow {
  x = 0; v = 0;
  set(x: number) { this.x = x; this.v = 0; }
  to(goal: number, w: number, dt: number) {
    if (dt <= 0) return this.x;
    const d = this.x - goal, c = this.v + w * d, e = Math.exp(-w * dt);
    this.v = (this.v - w * c * dt) * e; this.x = goal + (d + c * dt) * e;
    return this.x;
  }
}
