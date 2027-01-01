

export type RGB = [number, number, number];
export const hex = (c: number): RGB => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mixc = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export function rng(seed: number) {
  let h = seed | 0;
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashStr(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

function octave(out: Float32Array, n: number, px: number, py: number, amp: number, r: () => number) {
  const gx = new Float32Array(px * py), gy = new Float32Array(px * py);
  for (let i = 0; i < gx.length; i++) { const a = r() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  const xi = new Int32Array(n), xj = new Int32Array(n), xf = new Float32Array(n), xu = new Float32Array(n);
  for (let x = 0; x < n; x++) {
    const f = (x * px) / n, i = Math.floor(f), t = f - i;
    xi[x] = i; xj[x] = (i + 1) % px; xf[x] = t; xu[x] = t * t * t * (t * (t * 6 - 15) + 10);
  }
  for (let y = 0; y < n; y++) {
    const f = (y * py) / n, j = Math.floor(f), t = f - j, v = t * t * t * (t * (t * 6 - 15) + 10);
    const r0 = j * px, r1 = ((j + 1) % py) * px, o = y * n;
    for (let x = 0; x < n; x++) {
      const a = r0 + xi[x], b = r0 + xj[x], c = r1 + xi[x], d = r1 + xj[x], s = xf[x], u = xu[x];
      const n0 = gx[a] * s + gy[a] * t, n1 = gx[b] * (s - 1) + gy[b] * t;
      const n2 = gx[c] * s + gy[c] * (t - 1), n3 = gx[d] * (s - 1) + gy[d] * (t - 1);
      const l = n0 + (n1 - n0) * u, h = n2 + (n3 - n2) * u;
      out[o + x] += (l + (h - l) * v) * amp;
    }
  }
}

export function fbm(n: number, px: number, octaves: number, seed: number, py = px, gain = 0.5) {
  const out = new Float32Array(n * n), r = rng(seed);
  let amp = 1;
  for (let o = 0; o < octaves && px <= n / 2 && py <= n / 2; o++, px *= 2, py *= 2, amp *= gain) octave(out, n, px, py, amp, r);
  return normalize(out);
}
export function normalize(f: Float32Array) {
  let s = 0, q = 0;
  for (let i = 0; i < f.length; i++) { s += f[i]; q += f[i] * f[i]; }
  const m = s / f.length, k = 1 / (Math.sqrt(Math.max(q / f.length - m * m, 1e-12)));
  for (let i = 0; i < f.length; i++) f[i] = (f[i] - m) * k;
  return f;
}

export interface Cells { f1: Float32Array; edge: Float32Array; id: Float32Array }
export function voronoi(n: number, c: number, seed: number, jitter = 0.9): Cells {
  const r = rng(seed), px = new Float32Array(c * c), py = new Float32Array(c * c), pid = new Float32Array(c * c);
  for (let i = 0; i < c * c; i++) { px[i] = 0.5 + (r() - 0.5) * jitter; py[i] = 0.5 + (r() - 0.5) * jitter; pid[i] = r(); }
  const f1 = new Float32Array(n * n), edge = new Float32Array(n * n), id = new Float32Array(n * n);
  const nx = new Float32Array(9), ny = new Float32Array(9), ni = new Float32Array(9);
  for (let cy = 0; cy < c; cy++) for (let cx = 0; cx < c; cx++) {
    let k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++, k++) {
      const i = ((cy + dy + c) % c) * c + ((cx + dx + c) % c);
      nx[k] = cx + dx + px[i]; ny[k] = cy + dy + py[i]; ni[k] = pid[i];
    }
    const x0 = Math.ceil((cx * n) / c), x1 = Math.ceil(((cx + 1) * n) / c), y0 = Math.ceil((cy * n) / c), y1 = Math.ceil(((cy + 1) * n) / c);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const fx = (x * c) / n, fy = (y * c) / n;
      let a = 9, b = 9, w = 0;
      for (let q = 0; q < 9; q++) {
        const ddx = nx[q] - fx, ddy = ny[q] - fy, d = ddx * ddx + ddy * ddy;
        if (d < a) { b = a; a = d; w = q; } else if (d < b) b = d;
      }
      a = Math.sqrt(a);
      const o = y * n + x;
      f1[o] = a; edge[o] = Math.sqrt(b) - a; id[o] = ni[w];
    }
  }
  return { f1, edge, id };
}

type Bank = { lo: Float32Array; lo2: Float32Array; mid: Float32Array; mid2: Float32Array; hi: Float32Array; grain: Float32Array; streak: Float32Array; streak2: Float32Array; fine: Float32Array; cells: Cells; cells2: Cells };
const banks = new Map<number, Bank>();
function bank(n: number): Bank {
  let b = banks.get(n);
  if (b) return b;
  const s = Math.max(1, n / 512), p = (v: number) => Math.max(2, Math.round(v * Math.min(1, s)));
  const r = rng(77), grain = new Float32Array(n * n);
  for (let i = 0; i < grain.length; i++) grain[i] = r() + r() - 1;
  normalize(grain);
  b = {
    lo: fbm(n, 3, 5, 11), lo2: fbm(n, 4, 4, 12),
    mid: fbm(n, p(12), 4, 13), mid2: fbm(n, p(16), 4, 14),
    hi: fbm(n, p(48), 3, 15),
    fine: fbm(n, n / 4, 2, 17), grain,
    streak: fbm(n, 2, 4, 18, p(32)), streak2: fbm(n, 4, 3, 19, p(96)),
    cells: voronoi(n, p(32), 20), cells2: voronoi(n, p(96), 21),
  };
  banks.set(n, b);
  return b;
}

export interface Block { id: number; x: number; y: number; w: number; h: number; row: number; col: number; tag: number; rnd: number[] }

export class Surf {
  n: number; mask: number; w: number; d: number; px: number;
  r: Float32Array; g: Float32Array; b: Float32Array; h: Float32Array; rough: Float32Array; metal: Float32Array;
  rand: () => number;
  lo: Float32Array; lo2: Float32Array; mid: Float32Array; mid2: Float32Array; hi: Float32Array; fine: Float32Array; grain: Float32Array; streak: Float32Array; streak2: Float32Array;
  cells: Cells; cells2: Cells;
  ao = 1; aoRadius = 6; aoBake = 0.35;

  constructor(n: number, w: number, d: number, seed: number) {
    this.n = n; this.mask = n - 1; this.w = w; this.d = d; this.px = w / n;
    const f = () => new Float32Array(n * n);
    this.r = f(); this.g = f(); this.b = f(); this.h = f(); this.rough = f().fill(0.8); this.metal = f();
    this.rand = rng(seed);
    const k = bank(n), o = () => (this.rand() * n) | 0;
    this.lo = this.shift(k.lo, o(), o());
    this.lo2 = this.shift(k.lo2, o(), o());
    this.mid = this.shift(k.mid, o(), o());
    this.mid2 = this.shift(k.mid2, o(), o());
    this.hi = this.shift(k.hi, o(), o());
    this.fine = this.shift(k.fine, o(), o());
    this.grain = this.shift(k.grain, o(), o());
    this.streak = this.shift(k.streak, o(), o());
    this.streak2 = this.shift(k.streak2, o(), o());
    const sc = (c: Cells) => { const x = o(), y = o(); return { f1: this.shift(c.f1, x, y), edge: this.shift(c.edge, x, y), id: this.shift(c.id, x, y) }; };
    this.cells = sc(k.cells); this.cells2 = sc(k.cells2);
  }

  shift(f: Float32Array, ox: number, oy: number) {
    const n = this.n, m = this.mask, o = new Float32Array(n * n);
    for (let y = 0; y < n; y++) {
      const sy = ((y + oy) & m) * n, dy = y * n;
      for (let x = 0; x < n - ox; x++) o[dy + x] = f[sy + ox + x];
      for (let x = 0; x < ox; x++) o[dy + n - ox + x] = f[sy + x];
    }
    return o;
  }
  at(f: Float32Array, x: number, y: number) {
    const n = this.n, m = this.mask, xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi;
    const a = (yi & m) * n, b = ((yi + 1) & m) * n, c = xi & m, e = (xi + 1) & m;
    const l = f[a + c] + (f[a + e] - f[a + c]) * u, h = f[b + c] + (f[b + e] - f[b + c]) * u;
    return l + (h - l) * v;
  }
  idx(x: number, y: number) { return ((y & this.mask) << (31 - Math.clz32(this.n))) | (x & this.mask); }

  col(i: number, c: RGB, k = 1) { this.r[i] = c[0] * k; this.g[i] = c[1] * k; this.b[i] = c[2] * k; }
  tint(i: number, c: RGB, t: number, k = 1) {
    this.r[i] += (c[0] * k - this.r[i]) * t; this.g[i] += (c[1] * k - this.g[i]) * t; this.b[i] += (c[2] * k - this.b[i]) * t;
  }
  mul(i: number, k: number) { this.r[i] *= k; this.g[i] *= k; this.b[i] *= k; }
  fill(c: RGB, rough: number, metal = 0) { this.r.fill(c[0]); this.g.fill(c[1]); this.b.fill(c[2]); this.rough.fill(rough); this.metal.fill(metal); }
  each(fn: (i: number, x: number, y: number) => void) {
    const n = this.n;
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) fn(i, x, y);
  }

  courses(rows: number, layout: (row: number) => { widths: number[]; offset: number; tags?: number[] }, fn: (i: number, b: Block, u: number, v: number, e: number) => void) {
    const n = this.n, bh = this.d / rows;
    let id = 0;
    for (let row = 0; row < rows; row++) {
      const { widths, offset, tags } = layout(row), total = widths.reduce((a, b) => a + b, 0);
      const blocks: Block[] = [];
      let acc = 0;
      widths.forEach((wd, col) => {
        blocks.push({ id: id++, x: acc / total, y: row / rows, w: wd / total, h: 1 / rows, row, col, tag: tags?.[col] ?? 0, rnd: [this.rand(), this.rand(), this.rand(), this.rand(), this.rand(), this.rand()] });
        acc += wd;
      });
      const colOf = new Int32Array(n), uOf = new Float32Array(n);
      let bi = 0;
      for (let x = 0; x < n; x++) {
        let t = (x + 0.5) / n - offset; t -= Math.floor(t);
        if (t < blocks[bi].x) bi = 0;
        while (bi < blocks.length - 1 && t >= blocks[bi].x + blocks[bi].w) bi++;
        colOf[x] = bi; uOf[x] = (t - blocks[bi].x) / blocks[bi].w;
      }
      const y0 = Math.ceil((row * n) / rows - 0.5), y1 = Math.ceil(((row + 1) * n) / rows - 0.5);
      for (let y = y0; y < y1; y++) {
        const v = ((y + 0.5) * rows) / n - row, ev = Math.min(v, 1 - v) * bh;
        for (let x = 0; x < n; x++) {
          const b = blocks[colOf[x]], u = uOf[x], eu = Math.min(u, 1 - u) * b.w * this.w;
          fn(y * n + x, b, u, v, eu < ev ? eu : ev);
        }
      }
    }
  }

  stroke(cx: number, cy: number, ang: number, len: number, wid: number, bend: number, c: RGB, h0: number, h1: number, rough: number, k0 = 0.7, k1 = 1.1, flat = false) {
    const steps = Math.max(1, Math.ceil(len / 0.7)), step = len / steps;
    let x = cx, y = cy, a = ang;
    const da = bend / steps;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, hw = (flat ? wid * (0.75 + 0.25 * Math.sin(t * Math.PI)) : wid * (1 - t * 0.8)) * 0.5;
      const hh = mix(h0, h1, t), k = mix(k0, k1, t), R = Math.ceil(hw);
      const ix = Math.round(x), iy = Math.round(y);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const ddx = ix + dx - x, ddy = iy + dy - y, d2 = ddx * ddx + ddy * ddy;
        if (d2 > (hw + 0.35) * (hw + 0.35)) continue;
        const i = this.idx(ix + dx, iy + dy), prof = 1 - Math.min(1, d2 / (hw * hw + 0.2));
        const z = hh + prof * this.px * (flat ? 0.4 : 1.2);
        if (z < this.h[i]) continue;
        this.h[i] = z; this.col(i, c, k * (0.9 + 0.15 * prof)); this.rough[i] = rough;
      }
      a += da; x += Math.cos(a) * step; y += Math.sin(a) * step;
    }
  }

  pebble(cx: number, cy: number, rx: number, ry: number, ang: number, c: RGB, base: number, height: number, rough: number, power = 2, wobble = 0.15) {
    const R = Math.ceil(Math.max(rx, ry) * (1 + wobble)) + 1, ca = Math.cos(ang), sa = Math.sin(ang), ph = this.rand() * 6.28, ph2 = this.rand() * 6.28;
    const ix = Math.round(cx), iy = Math.round(cy), hi = this.hi, grain = this.grain, c1 = Math.cos(ph), s1 = Math.sin(ph), c2 = Math.cos(ph2), s2 = Math.sin(ph2);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const ox = ix + dx - cx, oy = iy + dy - cy, u = (ox * ca + oy * sa) / rx, v = (-ox * sa + oy * ca) / ry;
      const l = Math.sqrt(u * u + v * v) + 1e-6;
      if (l > 1.5 + wobble) continue;
      let q = power === 2 ? l : mix(l, Math.max(Math.abs(u), Math.abs(v), (Math.abs(u) + Math.abs(v)) * 0.75) * 1.08, Math.min(1, power - 2));
      if (wobble) {
        const cu = u / l, cv = v / l, c3 = cu * (4 * cu * cu - 3), s3 = cv * (3 - 4 * cv * cv), c5 = 16 * cu ** 5 - 20 * cu ** 3 + 5 * cu, s5 = 16 * cv ** 5 - 20 * cv ** 3 + 5 * cv;
        q /= 1 + wobble * (0.6 * (s3 * c1 + c3 * s1) + 0.4 * (s5 * c2 + c5 * s2));
      }
      if (q >= 1) continue;
      const i = this.idx(ix + dx, iy + dy), prof = power === 2 ? Math.sqrt(1 - q * q) : Math.min(1, (1 - q) * 4);
      const z = base + height * prof + hi[i] * height * 0.06;
      if (z < this.h[i]) continue;
      this.h[i] = z; this.col(i, c, 0.82 + 0.2 * prof + hi[i] * 0.05 + grain[i] * 0.03); this.rough[i] = rough;
    }
  }

  crack(x: number, y: number, ang: number, len: number, depth: number, dark: number, width = 1, wander = 0.25) {
    for (let s = 0; s < len; s++) {
      ang += (this.rand() - 0.5) * wander;
      x += Math.cos(ang); y += Math.sin(ang);
      const fade = Math.min(1, s / 20, (len - s) / 20), R = Math.ceil(width);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const d = Math.hypot(dx, dy) / (width + 0.5);
        if (d >= 1) continue;
        const i = this.idx(Math.round(x) + dx, Math.round(y) + dy), k = (1 - d) * fade;
        this.h[i] -= depth * k * 0.4; this.mul(i, 1 - dark * k * 0.4);
      }
    }
  }

  grime(amount: number, c: RGB = [0.2, 0.18, 0.15], roughAdd = 0.08) {
    const { lo, lo2, mid, r, g, b, rough } = this;
    for (let i = 0; i < r.length; i++) {
      const t = smooth(0.2, 2.2, lo2[i] * 0.8 + lo[i] * 0.4 + mid[i] * 0.35) * amount;
      r[i] += (c[0] - r[i]) * t; g[i] += (c[1] - g[i]) * t; b[i] += (c[2] - b[i]) * t; rough[i] += roughAdd * t;
    }
  }
}

export function blur(f: Float32Array, n: number, rad: number) {
  const m = n - 1, tmp = new Float32Array(n * n), out = new Float32Array(n * n), k = 1 / (2 * rad + 1);
  for (let y = 0; y < n; y++) {
    const o = y * n; let s = 0;
    for (let x = -rad; x <= rad; x++) s += f[o + (x & m)];
    for (let x = 0; x < n; x++) { tmp[o + x] = s * k; s += f[o + ((x + rad + 1) & m)] - f[o + ((x - rad) & m)]; }
  }
  const acc = new Float32Array(n);
  for (let y = -rad; y <= rad; y++) { const o = (y & m) * n; for (let x = 0; x < n; x++) acc[x] += tmp[o + x]; }
  for (let y = 0; y < n; y++) {
    const o = y * n, a = ((y + rad + 1) & m) * n, b = ((y - rad) & m) * n;
    for (let x = 0; x < n; x++) { out[o + x] = acc[x] * k; acc[x] += tmp[a + x] - tmp[b + x]; }
  }
  return out;
}

export const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const LIN = Float32Array.from({ length: 256 }, (_, i) => toLinear(i / 255));

export interface Baked {
  size: number;
  albedo: Uint8Array;
  normal: Uint8Array;
  orm: Uint8Array;
  mean: RGB;
  meanRough: number;
  meanMetal: number;
}

const q = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

export function bake(s: Surf, bump = 1): Baked {
  const { n, mask: m, h, r: R0, g: G0, b: B0, rough, metal, aoBake } = s, N = n * n;
  const albedo = new Uint8Array(N * 4), normal = new Uint8Array(N * 4), orm = new Uint8Array(N * 4);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < N; i++) { if (h[i] < lo) lo = h[i]; if (h[i] > hi) hi = h[i]; }
  const range = Math.max(hi - lo, 1e-6);
  const rad = Math.max(1, Math.round((s.aoRadius * n) / 512)), near = blur(h, n, rad), far = blur(h, n, rad * 4);
  const kx = (bump * 0.5) / (s.w / n), ky = (bump * 0.5) / (s.d / n), aoK = (s.ao * 1.6) / range;
  for (let y = 0; y < n; y++) {
    const row = y * n, up = ((y + 1) & m) * n, dn = ((y - 1) & m) * n;
    for (let x = 0; x < n; x++) {
      const i = row + x, o = i * 4, l = (x - 1) & m, r = (x + 1) & m;
      const dx = (h[row + r] - h[row + l] + 0.5 * (h[up + r] - h[up + l] + h[dn + r] - h[dn + l])) * 0.5 * kx;
      const dy = (h[up + x] - h[dn + x] + 0.5 * (h[up + r] - h[dn + r] + h[up + l] - h[dn + l])) * 0.5 * ky;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      normal[o] = q(0.5 - 0.5 * dx * inv); normal[o + 1] = q(0.5 - 0.5 * dy * inv); normal[o + 2] = q(0.5 + 0.5 * inv); normal[o + 3] = 255;
      const cav = Math.max(0, near[i] - h[i]) + 0.6 * Math.max(0, far[i] - h[i]);
      const ao = clamp(1 - cav * aoK, 0.25, 1), shade = 1 - (1 - ao) * aoBake;
      albedo[o] = q(R0[i] * shade); albedo[o + 1] = q(G0[i] * shade); albedo[o + 2] = q(B0[i] * shade);
      albedo[o + 3] = 255;
      orm[o] = q(ao); orm[o + 1] = q(clamp(rough[i], 0.03, 1)); orm[o + 2] = q(metal[i]); orm[o + 3] = q((h[i] - lo) / range);
    }
  }
  return summarize(n, albedo, normal, orm);
}

export function summarize(size: number, albedo: Uint8Array, normal: Uint8Array, orm: Uint8Array): Baked {
  let r = 0, g = 0, b = 0, ro = 0, me = 0, k = 0, j = 0;
  for (let o = 0; o < albedo.length; o += 12, k++) { r += LIN[albedo[o]]; g += LIN[albedo[o + 1]]; b += LIN[albedo[o + 2]]; }
  for (let o = 0; o < orm.length; o += 12, j++) { ro += orm[o + 1]; me += orm[o + 2]; }
  return { size, albedo, normal, orm, mean: [r / k, g / k, b / k], meanRough: ro / j / 255, meanMetal: me / j / 255 };
}

export function macroTexture(n = 256) {
  const a = fbm(n, 3, 5, 101), b = fbm(n, 6, 4, 102), c = fbm(n, 24, 3, 103, 2), d = fbm(n, 16, 3, 104);
  const out = new Uint8Array(n * n * 4), q = (v: number) => clamp(0.5 + v * 0.22) * 255;
  for (let i = 0; i < n * n; i++) { out[i * 4] = q(a[i]); out[i * 4 + 1] = q(b[i]); out[i * 4 + 2] = q(c[i]); out[i * 4 + 3] = q(d[i]); }
  return out;
}
