import { clamp, hash2, lerp, noise } from '../../util.ts';
import type { Kit, V } from '../kit.ts';
import { UP, apply, fin, grid, type Draft, type Fin, type Frame } from './geo.ts';

export interface Stain { u: number; y: number; len: number; w: number; rust: number; k: number }
export interface Recess { u0: number; u1: number; y0: number; y1: number; top1?: number; depth: number }
export interface WallSpec {
  f: Frame; u0: number; u1: number; w: number; dir: number;
  ground: (u: number) => number; top: (u: number) => number;
  bends?: number[];
  look: Fin; seed: number;
  q: number;
  cover?: (u: number) => number;
  lip?: number; crown?: number;
  stains?: Stain[];
  panels?: Recess[];
}

const IRON = fin('steel', 0x3e3a36, 1.1, 0.8), HOLE = fin('matte', 0x151412, 1, 0.1);
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function breaks(a: number, b: number, step: number, fixed: number[], least = 0.04) {
  const out = [a, b];
  for (const v of fixed) if (v > a + least && v < b - least && out.every((o) => Math.abs(o - v) >= least)) out.push(v);
  out.sort((x, y) => x - y);
  const full = [a];
  for (let i = 1; i < out.length; i++) {
    const l = out[i] - out[i - 1], n = Math.max(1, Math.ceil(l / step - 1e-6));
    for (let j = 1; j <= n; j++) full.push(out[i - 1] + (l * j) / n);
  }
  return full;
}

export class Wall {
  s: WallSpec; N: V; stains: Stain[]; panels: Recess[];
  constructor(s: WallSpec) { this.s = s; this.N = s.f.dir(s.dir); this.stains = s.stains ?? []; this.panels = s.q ? s.panels ?? [] : []; }

  tone(u: number, y: number): V {
    const { s } = this, g = s.ground(u), t = s.top(u), H = Math.max(0.3, t - g), h = y - g, d = t - y;
    let k = s.cover ? s.cover(u) : 1;
    const p = s.f.xz(u);
    if (s.q) k *= 0.9 + 0.18 * noise(p[0] / 2.3 + u * 0.1, y / 1.9 + p[1] / 2.3, s.seed);
    const reach = Math.min(H * 0.4, 0.55 + 0.6 * noise(p[0] / 1.7, p[1] / 1.7, s.seed + 3));
    const foot = 1 - smooth(0, reach, h - 0.05), splash = 1 - smooth(0, reach * 0.4, h);
    k *= 1 - 0.38 * foot - 0.15 * splash;
    const lip = s.lip ?? 0.5, crown = Math.min(s.crown ?? 1.3, H * 0.4), under = 1 - smooth(0, crown, d);
    k *= lerp(1, lip, under * under * 0.6 + under * 0.4);
    let r = k * (1 + 0.02 * foot), gg = k * (1 - 0.05 * foot), b = k * (1 - 0.16 * foot - 0.03 * under);
    for (const q of this.stains) {
      const fall = q.y - y;
      if (fall < -0.05 || fall > q.len) continue;
      const v = Math.max(0, fall) / q.len, w = q.w * (1 - 0.55 * v), off = Math.abs(u - q.u);
      if (off >= w) continue;
      const a = clamp(q.k * (1 - smooth(0.15, 1, off / w)) * (1 - v) ** 1.3, 0, 1);
      r *= lerp(1, lerp(0.5, 0.78, q.rust), a); gg *= lerp(1, lerp(0.48, 0.46, q.rust), a); b *= lerp(1, lerp(0.45, 0.27, q.rust), a);
    }
    return [r, gg, b];
  }

  draw(k: Kit) {
    const s = this.s, step = s.q === 2 ? 0.9 : 2.4, fixed = [...(s.bends ?? [])];
    for (const q of this.panels) fixed.push(q.u0, q.u1);
    if (s.q === 2) for (const q of this.stains) fixed.push(q.u, q.u - q.w, q.u + q.w, q.u - q.w * 0.45, q.u + q.w * 0.45);
    const us = s.q ? breaks(s.u0, s.u1, step, fixed, s.q === 2 ? 0.06 : 0.1) : breaks(s.u0, s.u1, 99, s.bends ?? []);
    apply(k, s.look);
    let i = 0;
    while (i < us.length - 1) {
      const m = (us[i] + us[i + 1]) / 2, q = this.panels.find((r) => m > r.u0 && m < r.u1);
      let j = i + 1;
      while (j < us.length - 1 && this.panels.find((r) => (us[j] + us[j + 1]) / 2 > r.u0 && (us[j] + us[j + 1]) / 2 < r.u1) === q) j++;
      const run = us.slice(i, j + 1);
      const lo = (u: number) => s.ground(u) - 0.4;
      if (!q) this.face(k, run, lo, s.top, s.w, 1, true, true);
      else {
        const head = (u: number) => this.head(q, u);
        this.face(k, run, lo, () => q.y0, s.w, 1, true, false);
        this.face(k, run, head, s.top, s.w, 1, false, true);
        this.sink(k, q, run);
      }
      i = j;
    }
  }

  head(q: Recess, u: number) { return lerp(q.y1, q.top1 ?? q.y1, (u - q.u0) / (q.u1 - q.u0)); }

  private face(k: Kit, us: number[], lo: (u: number) => number, hi: (u: number) => number, w: number, shade: number, foot: boolean, crown: boolean) {
    const s = this.s, mid = us[us.length >> 1];
    let H = 0;
    for (const u of us) H = Math.max(H, hi(u) - lo(u));
    if (H <= 0.005) return;
    const marks: ((u: number) => number)[] = [lo];
    if (s.q) {
      const g = s.ground(mid), t = s.top(mid), a = lo(mid), b = hi(mid);
      const want: [number, (u: number) => number][] = [];
      if (foot) for (const h of s.q === 2 ? [0.02, 0.35, 0.8, 1.25] : [0, 0.9]) want.push([g + h, (u) => s.ground(u) + h]);
      if (crown) { const c = s.crown ?? 1.3; for (const h of s.q === 2 ? [c * 0.25, c * 0.55, c] : [c]) want.push([t - h, (u) => s.top(u) - h]); }
      if (s.q === 2) for (const q of this.stains) if (q.u + q.w > us[0] && q.u - q.w < us[us.length - 1]) for (const y of [q.y, q.y - q.len * 0.4]) want.push([y, () => y]);
      const held = [a, b], picked: [number, (u: number) => number][] = [];
      const gap = s.q === 2 ? 0.18 : 0.4;
      for (const m of want) if (m[0] > a + gap && m[0] < b - gap && held.every((y) => Math.abs(y - m[0]) > gap)) { held.push(m[0]); picked.push(m); }
      picked.sort((x, y) => x[0] - y[0]);
      let py = a;
      for (const [y, fn] of [...picked, [b, hi] as [number, (u: number) => number]]) {
        const n = Math.min(4, Math.ceil((y - py) / (s.q === 2 ? 1.1 : 3)));
        const from = marks[marks.length - 1];
        for (let j = 1; j < n; j++) marks.push((u) => lerp(from(u), fn(u), j / n));
        marks.push(fn); py = y;
      }
    } else marks.push(hi);
    const col = us.map((u) => {
      const a = lo(u), b = Math.max(a, hi(u));
      let y = a;
      return marks.map((fn, j) => (j === 0 ? a : j === marks.length - 1 ? b : (y = clamp(fn(u), y, b))));
    });
    grid(k, us.length - 1, marks.length - 1, this.N, (i, j) => {
      const u = us[i], y = col[i][j], m = this.tone(u, y), rim = shade < 1 ? shade * lerp(1, 0.72, smooth(0.5, 0, hi(u) - y)) * lerp(1, 0.85, smooth(0.4, 0, Math.min(u - us[0], us[us.length - 1] - u))) : 1;
      return [s.f.P(u, y, w), [m[0] * rim, m[1] * rim, m[2] * rim]];
    });
  }

  private sink(k: Kit, q: Recess, run: number[]) {
    const s = this.s, f = s.f, c = Math.min(0.05, q.depth * 0.6), w1 = s.w - s.dir * q.depth, head = (u: number) => this.head(q, u);
    const inner = run.map((u, i) => (i === 0 ? u + c : i === run.length - 1 ? u - c : clamp(u, q.u0 + c + 0.005, q.u1 - c - 0.005)));
    this.face(k, inner, () => q.y0 + c, (u) => head(u) - c, w1, 0.9, false, false);
    const edge = (A: number[], B: number[], A1: number[], B1: number[], n: V, k0: number, k1: number) => {
      const i0 = k.n;
      k.faceTo(f.P(A[0], A[1], s.w), f.P(B[0], B[1], s.w), f.P(B1[0], B1[1], w1), f.P(A1[0], A1[1], w1), n[0] + this.N[0] * 0.4, n[1], n[2] + this.N[2] * 0.4);
      for (let i = i0; i < k.n; i++) {
        const x = k.pos[i * 3] - f.x, z = k.pos[i * 3 + 2] - f.z, y = k.pos[i * 3 + 1], u = x * f.ax + z * f.az;
        const back = Math.abs(-x * f.az + z * f.ax - s.w) > q.depth / 2, m = this.tone(u, y), e = back ? k1 : k0;
        for (let e2 = 0; e2 < 3; e2++) k.col[i * 4 + e2] = Math.min(255, k.c[e2] * m[e2] * e);
      }
    };
    for (let i = 0; i + 1 < run.length; i++) {
      edge([run[i], q.y0], [run[i + 1], q.y0], [inner[i], q.y0 + c], [inner[i + 1], q.y0 + c], UP, 1.05, 0.85);
      edge([run[i], head(run[i])], [run[i + 1], head(run[i + 1])], [inner[i], head(inner[i]) - c], [inner[i + 1], head(inner[i + 1]) - c], [0, -1, 0], 0.8, 0.55);
    }
    edge([q.u0, q.y0], [q.u0, q.y1], [q.u0 + c, q.y0 + c], [q.u0 + c, head(q.u0 + c) - c], f.U, 0.95, 0.72);
    edge([q.u1, q.y0], [q.u1, head(q.u1)], [q.u1 - c, q.y0 + c], [q.u1 - c, head(q.u1 - c) - c], [-f.ax, 0, -f.az], 0.95, 0.72);
  }

  plane(u: number, y: number, pad = 0.1): number | null {
    for (const q of this.panels) {
      const t = this.head(q, clamp(u, q.u0, q.u1));
      if (u < q.u0 - pad || u > q.u1 + pad || y < q.y0 - pad || y > t + pad) continue;
      return u > q.u0 + pad && u < q.u1 - pad && y > q.y0 + pad && y < t - pad ? this.s.w - this.s.dir * q.depth : null;
    }
    return this.s.w;
  }

  mark(d: Draft, u0: number, u1: number, y0: number, y1: number, w: number, k: number) {
    const s = this.s, o = w + s.dir * 0.007, K = d.use(s.look).k;
    grid(K, 1, 1, this.N, (i, j) => {
      const u = i ? u1 : u0, y = j ? y1 : y0, m = this.tone(u, y);
      return [s.f.P(u, y, o), [m[0] * k, m[1] * k, m[2] * k]];
    });
  }

  joint(d: Draft, u: number, top = this.s.top(u), half = 0.022) {
    const g = this.s.ground(u) - 0.1, n = Math.max(1, Math.ceil((top - g) / 1.2));
    for (let i = 0; i < n; i++) {
      const a = lerp(g, top, i / n), b = lerp(g, top, (i + 1) / n);
      this.mark(d, u - half, u + half, a, b, this.s.w, 0.3);
      this.mark(d, u + half, u + half + 0.025, a, b, this.s.w, 1.25);
    }
  }

  pour(d: Draft, y: number) {
    const s = this.s, n = Math.ceil((s.u1 - s.u0) / 0.6);
    for (let i = 0; i < n; i++) {
      const a = lerp(s.u0, s.u1, i / n), b = lerp(s.u0, s.u1, (i + 1) / n), w = this.plane((a + b) / 2, y, 0.02);
      if (w === null || this.plane(a, y, 0.01) !== w || this.plane(b, y, 0.01) !== w || y < Math.max(s.ground(a), s.ground(b)) + 0.2 || y > Math.min(s.top(a), s.top(b)) - 0.2) continue;
      this.mark(d, a, b, y - 0.012, y + 0.012, w, 0.62);
    }
  }

  ties(d: Draft, pitchU = 0.75, pitchY = 0.6, ceiling?: number) {
    const s = this.s, len = s.u1 - s.u0, n = Math.max(1, Math.floor((len - 0.3) / pitchU)), g = Math.min(s.ground(s.u0), s.ground(s.u1)), t = Math.max(s.top(s.u0), s.top(s.u1));
    const base = Math.floor(g / pitchY) * pitchY;
    for (let i = 0; i < n; i++) {
      const u = s.u0 + (len - (n - 1) * pitchU) / 2 + i * pitchU;
      for (let y = base + pitchY; y < t; y += pitchY) {
        if (y < s.ground(u) + 0.35 || y > (ceiling ?? s.top(u)) - 0.2 || y > s.top(u) - 0.2) continue;
        const w = this.plane(u, y, 0.12);
        if (w === null) continue;
        const r = 0.024 + 0.006 * hash2(i, Math.round(y * 10), s.seed);
        const K = d.use(s.look).k, m = this.tone(u, y), o = w + s.dir * 0.008, i0 = K.n;
        const base8 = K.c;
        const vert = (du: number, dy: number, k: number) => { const q = s.f.P(u + du, y + dy, o); K.c = [base8[0] * m[0] * k, base8[1] * m[1] * k, base8[2] * m[2] * k]; return K.v(q[0], q[1], q[2], this.N[0], 0, this.N[2], q[0] * this.N[2] - q[2] * this.N[0], q[1]); };
        vert(0, 0, 0.25);
        for (let e = 0; e < 6; e++) { const a = (e / 6) * Math.PI * 2, du = Math.cos(a) * r * 1.3, dy = Math.sin(a) * r * 1.3; vert(du, dy, dy < 0 ? 1.3 : 0.8); }
        K.c = base8;
        for (let e = 0; e < 6; e++) { const a = i0 + 1 + e, b = i0 + 1 + ((e + 1) % 6); if (s.dir > 0) K.idx.push(i0, a, b); else K.idx.push(i0, b, a); }
      }
    }
  }

  weep(d: Draft, u: number, y: number, r = 0.055) {
    const s = this.s, w = this.plane(u, y, 0.15) ?? s.w, e = w + s.dir * 0.07;
    d.use(IRON).rod(s.f.P(u, y, w), s.f.P(u, y, e), r, 8);
    this.disc(d.use(HOLE).k, u, y, e + s.dir * 0.002, r * 0.8, 8);
    this.disc(d.use(fin('rust', 0xffffff, 0.8, 0.5)).k, u, y, w + s.dir * 0.01, r * 1.5, 8);
  }

  private disc(k: Kit, u: number, y: number, w: number, r: number, n: number) {
    const c = this.s.f.P(u, y, w), P = (i: number) => this.s.f.P(u + Math.cos((i / n) * 6.2832) * r, y + Math.sin((i / n) * 6.2832) * r, w);
    for (let i = 0; i < n; i++) k.tri(c, P(i), P(i + 1), this.N);
  }
}

export function stain(u: number, y: number, seed: number, rust: number, scale = 1, odds = 1): Stain | null {
  const h = (i: number) => hash2(Math.round(u * 20), i, seed + Math.round(y * 7));
  if (h(1) > odds) return null;
  return { u: u + (h(2) - 0.5) * 0.1, y, len: (0.9 + h(3) * 1.7) * scale, w: 0.14 + h(4) * 0.16, rust, k: 0.55 + h(6) * 0.5 };
}

export function drips(u0: number, u1: number, top: (u: number) => number, seed: number, every = 1.8, drop = 0.1): Stain[] {
  const out: Stain[] = [];
  for (let u = u0 + 0.3 + hash2(1, 2, seed) * every; u < u1 - 0.3; u += every * (0.5 + hash2(Math.round(u * 10), 3, seed))) {
    const q = stain(u, top(u) - drop, seed, 0.15, 0.8, 0.8);
    if (q) out.push({ ...q, k: q.k * 0.7 });
  }
  return out;
}
