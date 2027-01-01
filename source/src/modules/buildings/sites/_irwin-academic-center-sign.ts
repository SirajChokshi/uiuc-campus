import { type MeshBuf, type Surf, type XZ } from './_api.ts';
import { hash } from '../realism/mf-parts-core.ts';

const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const lo = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * a, hi = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * a;
  return lo + (hi - lo) * b;
}
const fbm = (x: number, y: number) => 0.5 * noise(x, y) + 0.3 * noise(x * 2.3 + 7.1, y * 2.3 + 3.7) + 0.2 * noise(x * 5.1 + 1.3, y * 5.1 + 9.2);

function streaks(len: number, seed: number) {
  const out: number[][] = [];
  for (let u = 0.15, i = 0; u < len; i++) {
    const r = hash(i, seed), q = hash(i + 40, seed);
    if (q > 0.15) out.push([u, 0.07 + 0.1 * hash(i + 80, seed), 0.3 + 0.7 * r * r, 0.65 + 0.35 * q]);
    u += 0.3 + 0.55 * hash(i + 120, seed);
  }
  return out;
}

const KNEE = 0.2, POW = Math.log((0.5 * 0.57) / KNEE) / Math.log(0.5 / KNEE);
const lin = (v: number) => (v / 255) ** 2.2, byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) ** (1 / 2.2) * 255);
const luma = (c: number) => 0.2126 * lin((c >> 16) & 255) + 0.7152 * lin((c >> 8) & 255) + 0.0722 * lin(c & 255);
const shown = (y: number) => (y <= KNEE ? y : KNEE * (y / KNEE) ** POW);
const asked = (y: number) => (y <= KNEE ? y : KNEE * (y / KNEE) ** (1 / POW));
function stained(base: number, k: number, cool: number) {
  const y0 = luma(base), g = asked(shown(y0) * k ** 2.2) / y0;
  const ch = (sh: number, t: number) => byte(lin((base >> sh) & 255) * g * t) << sh;
  return ch(16, 1 - cool) | ch(8, 1) | ch(0, 1 + cool);
}

export function patina(base: number, len: number, top: number, seed: number, blotch = 1, drip = 1) {
  const S = streaks(len, seed);
  return (u: number, h: number) => {
    const x = u + seed * 13.7, fall = top - h;
    const wx = x + 0.25 * noise(x * 3 + 5, h * 3), wy = h + 0.2 * noise(x * 3, h * 3 + 11);
    const n = fbm(wx * 1.5, wy * 1.15);
    let k = ease(0.49, 0.6, n) * 0.55 + ease(0.55, 0.66, fbm(x * 3.4 + 3, h * 2.8)) * 0.25;
    k = k * blotch + 0.35 * ease(0.32, 0, h) * (0.5 + noise(x * 2.5, 4.4));
    let s = 0.5 * ease(0.14, 0, fall);
    for (const [c, w, l, f] of S) {
      if (fall > l || Math.abs(u - c) > w * 2.2) continue;
      const t = Math.max(0, fall) / l, ww = w * (1.5 - 0.8 * t);
      s = Math.max(s, f * ease(ww, ww * 0.3, Math.abs(u - c)) * (1 - 0.85 * t * t));
    }
    const blot = Math.min(0.8, k), run = Math.min(1, s * drip);
    return stained(base, (0.98 + 0.04 * noise(x * 6, h * 6)) * (1 - 0.3 * blot) * (1 - 0.36 * run), 0.12 * blot);
  };
}

export function resample(path: XZ[], step: number): XZ[] {
  const out: XZ[] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1], [bx, bz] = path[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let j = 1; j <= n; j++) out.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
  }
  return out;
}
export const lengthOf = (path: XZ[]) => path.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0), 0);

export function skin(b: MeshBuf, Y: number, path: XZ[], hs: number[], surf: Surf, col: (u: number, h: number) => number, open?: (x: number, z: number, h: number) => boolean) {
  const n = path.length, i0 = b.nv;
  let u = 0;
  b.paint(surf);
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)], c = path[Math.min(n - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const nx = -(c[1] - a[1]) / l, nz = (c[0] - a[0]) / l;
    if (i) u += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    for (const h of hs) { b.col = col(u, h); b.v(path[i][0], Y + h, path[i][1], nx, 0, nz, u, Y + h); }
  }
  const m = hs.length;
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j + 1 < m; j++) {
    if (open?.((path[i][0] + path[i + 1][0]) / 2, (path[i][1] + path[i + 1][1]) / 2, (hs[j] + hs[j + 1]) / 2)) continue;
    const a = i0 + i * m + j;
    b.q(a, a + m, a + m + 1, a + 1);
  }
  b.col = surf.c;
}
