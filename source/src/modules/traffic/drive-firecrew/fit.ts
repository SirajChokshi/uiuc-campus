import type { Skin } from '../../characters/cabinfit/hull.ts';
import { CHEST, HEAD, HIPS, JAW, NB, NECK, SPINE, clav, fing, foot, fore, hand, shin, sx, thigh, toe, upper } from '../../characters/rig.ts';
import { TAU, clamp, mix, sm, two, type Bind, type P3 } from './mesh.ts';

const COLS = 24, STEP = 0.03;
const YX = 10, YW = 0.02, YA = 19;

export class Girth {
  readonly y0: number; readonly rows: number;
  readonly cx: Float32Array; readonly cz: Float32Array; readonly r: Float32Array;
  constructor(y0: number, y1: number, pts: number[], guess: (y: number) => [number, number, number, number], centred = false) {
    this.y0 = y0;
    const R = (this.rows = Math.max(2, Math.ceil((y1 - y0) / STEP) + 1));
    this.cx = new Float32Array(R); this.cz = new Float32Array(R); this.r = new Float32Array(R * COLS);
    const lo = new Float32Array(R * 2).fill(9), hi = new Float32Array(R * 2).fill(-9);
    const row = (y: number) => Math.round((y - y0) / STEP);
    for (let i = 0; i < pts.length; i += 3) {
      const k = row(pts[i + 1]);
      for (let q = Math.max(0, k - 1); q <= Math.min(R - 1, k + 1); q++) {
        lo[q * 2] = Math.min(lo[q * 2], pts[i]); hi[q * 2] = Math.max(hi[q * 2], pts[i]);
        lo[q * 2 + 1] = Math.min(lo[q * 2 + 1], pts[i + 2]); hi[q * 2 + 1] = Math.max(hi[q * 2 + 1], pts[i + 2]);
      }
    }
    const known: boolean[] = [];
    for (let q = 0; q < R; q++) {
      const g = guess(y0 + q * STEP), ok = hi[q * 2] - lo[q * 2] > 0.02 && hi[q * 2 + 1] - lo[q * 2 + 1] > 0.02;
      known.push(ok);
      this.cx[q] = centred ? 0 : ok ? (lo[q * 2] + hi[q * 2]) / 2 : g[0];
      this.cz[q] = ok ? (lo[q * 2 + 1] + hi[q * 2 + 1]) / 2 : g[1];
    }
    smooth(this.cx, 3); smooth(this.cz, 3);
    for (let i = 0; i < pts.length; i += 3) {
      const k = row(pts[i + 1]);
      for (let q = Math.max(0, k - 1); q <= Math.min(R - 1, k + 1); q++) {
        const dx = pts[i] - this.cx[q], dz = pts[i + 2] - this.cz[q], d = Math.hypot(dx, dz);
        const c = Math.round((Math.atan2(dx, -dz) / TAU) * COLS + COLS) % COLS;
        if (d > this.r[q * COLS + c]) this.r[q * COLS + c] = d;
      }
    }
    for (let q = 0; q < R; q++) {
      const o = q * COLS, g = guess(y0 + q * STEP);
      let have = 0;
      for (let c = 0; c < COLS; c++) if (this.r[o + c] > 0) have++;
      if (!known[q] || have < 6) {
        for (let c = 0; c < COLS; c++) { const a = (c / COLS) * TAU; this.r[o + c] = 1 / Math.hypot(Math.sin(a) / g[2], Math.cos(a) / g[3]); }
        continue;
      }
      const was = this.r.slice(o, o + COLS);
      for (let c = 0; c < COLS; c++) {
        if (was[c] > 0) continue;
        let l = 1, h = 1;
        while (!was[(c - l + COLS) % COLS]) l++;
        while (!was[(c + h) % COLS]) h++;
        this.r[o + c] = mix(was[(c - l + COLS) % COLS], was[(c + h) % COLS], l / (l + h));
      }
    }
    const raw = this.r.slice();
    for (let it = 0; it < 3; it++) {
      const was = this.r.slice();
      for (let q = 0; q < R; q++) for (let c = 0; c < COLS; c++) {
        const i = q * COLS + c, s = (was[q * COLS + ((c + 1) % COLS)] + was[q * COLS + ((c + COLS - 1) % COLS)] + was[Math.max(0, q - 1) * COLS + c] + was[Math.min(R - 1, q + 1) * COLS + c] + was[i] * 2) / 6;
        this.r[i] = Math.max(s, raw[i] * 0.97);
      }
    }
  }
  private at(y: number) { return clamp((y - this.y0) / STEP, 0, this.rows - 1.001); }
  centre(y: number): P3 { const f = this.at(y), i = Math.floor(f), t = f - i; return [mix(this.cx[i], this.cx[i + 1], t), y, mix(this.cz[i], this.cz[i + 1], t)]; }
  reach(y: number, a: number) {
    const f = this.at(y), i = Math.floor(f), t = f - i, g = ((((a / TAU) * COLS) % COLS) + COLS) % COLS, c = Math.floor(g) % COLS, d = (c + 1) % COLS, u = g - Math.floor(g), o = i * COLS;
    return mix(mix(this.r[o + c], this.r[o + d], u), mix(this.r[o + COLS + c], this.r[o + COLS + d], u), t);
  }
  point(y: number, a: number, off = 0): P3 {
    const c = this.centre(y), r = this.reach(y, a) + off;
    return [c[0] + Math.sin(a) * r, y, c[2] - Math.cos(a) * r];
  }
  toward(x: number, y: number, side: number) {
    let best = side < 0 ? 0 : Math.PI, gap = 1e9;
    for (let k = -30; k <= 30; k++) {
      const a = (side < 0 ? 0 : Math.PI) + (k / 30) * 1.5, d = Math.abs(this.point(y, a)[0] - x);
      if (d < gap) { gap = d; best = a; }
    }
    return best;
  }
}

function smooth(a: Float32Array, n: number) {
  for (let it = 0; it < n; it++) {
    const w = a.slice();
    for (let i = 1; i < a.length - 1; i++) a[i] = (w[i - 1] + w[i] * 2 + w[i + 1]) / 4;
  }
}

export interface Glove { pos: number[]; nrm: number[]; bind: Bind[]; index: number[] }

export class Fit {
  readonly J: P3[];
  readonly trunk: Girth; readonly legs: Girth[]; readonly arms: Girth[];
  readonly head: { c: P3; w: number; d: number; top: number };
  readonly feet: { x: number; w: number; heel: number; toe: number }[];
  gloves: Glove[] | null = null;
  private yoke = new Float32Array(YX * YA);
  private yc: P3;

  constructor(s: Skin | null, joints: ArrayLike<number>) {
    const J = (this.J = Array.from({ length: NB }, (_, i): P3 => [joints[i * 3], joints[i * 3 + 1], joints[i * 3 + 2]]));
    const trunk: number[] = [], legs: number[][] = [[], []], arms: number[][] = [[], []], head: number[] = [], feet: number[][] = [[], []];
    const hipY = J[thigh(0)][1], shY = J[upper(0)][1], wrY = J[hand(0)][1];
    if (s) for (let i = 0; i < s.n; i++) {
      let b = s.bone[i * 4], top = s.w[i * 4];
      for (let k = 1; k < 4; k++) if (s.w[i * 4 + k] > top) { top = s.w[i * 4 + k]; b = s.bone[i * 4 + k]; }
      const x = s.pos[i * 3], y = s.pos[i * 3 + 1], z = s.pos[i * 3 + 2];
      if (b === HEAD || b === JAW) { head.push(x, y, z); continue; }
      const side = b >= 6 && b < 16 ? (b >= 11 ? 1 : 0) : b >= 16 ? (b >= 20 ? 1 : 0) : -1;
      if (side >= 0 && (b === upper(side) || b === fore(side))) { if (y > wrY - 0.02 && y < shY) arms[side].push(x, y, z); continue; }
      if (side >= 0 && (b === hand(side) || b === fing(side))) continue;
      if (b === NECK && y > J[NECK][1] + 0.03) continue;
      if (side >= 0 && b >= 16) {
        if (y < 0.12 && (b === foot(side) || b === toe(side))) feet[side].push(x, y, z);
        if (y > 0.06) legs[side].push(x, y, z);
        if (y > hipY - 0.12) trunk.push(x, y, z);
        continue;
      }
      if (Math.abs(x) < 0.24) trunk.push(x, y, z);
    }
    this.trunk = new Girth(hipY - 0.1, J[NECK][1], trunk, (y) => [0, 0.015, mix(0.17, 0.15, sm(0.9, 1.1, y)) + 0.02 * sm(1.15, 1.3, y), 0.12], true);
    this.legs = [0, 1].map((k) => new Girth(0.1, hipY, legs[k], (y) => [sx(k) * 0.108, 0.055, mix(0.045, 0.085, sm(0.1, 0.8, y)), mix(0.05, 0.09, sm(0.1, 0.8, y))]));
    this.arms = [0, 1].map((k) => new Girth(wrY, shY - 0.04, arms[k], (y) => [sx(k) * 0.183, 0.025, mix(0.03, 0.05, sm(wrY, shY, y)), mix(0.035, 0.058, sm(wrY, shY, y))]));

    const brow = J[HEAD][1] + 0.07;
    let top = -9, w = 0, z0 = 9, z1 = -9;
    for (let i = 0; i < head.length; i += 3) {
      if (head[i + 1] < brow) continue;
      top = Math.max(top, head[i + 1]); w = Math.max(w, Math.abs(head[i])); z0 = Math.min(z0, head[i + 2]); z1 = Math.max(z1, head[i + 2]);
    }
    const ok = top > brow && z1 > z0;
    this.head = { c: [0, brow, ok ? clamp((z0 + z1) / 2, -0.03, 0.03) : 0], w: ok ? clamp(w, 0.078, 0.1) : 0.085, d: ok ? clamp((z1 - z0) / 2, 0.095, 0.125) : 0.108, top: ok ? clamp(top, brow + 0.06, brow + 0.12) : brow + 0.085 };

    this.yc = [0, shY - 0.1, this.trunk.centre(shY - 0.1)[2]];
    const Y = this.yoke;
    for (let i = 0; i < trunk.length; i += 3) {
      const dy = trunk[i + 1] - this.yc[1], dz = trunk[i + 2] - this.yc[2], x = Math.round(Math.abs(trunk[i]) / YW);
      if (dy < -0.02 || x >= YX) continue;
      const a = clamp(Math.round((Math.atan2(dz, Math.max(dy, 0)) / Math.PI + 0.5) * (YA - 1)), 0, YA - 1), d = Math.hypot(dy, dz);
      for (let q = Math.max(0, x - 1); q <= Math.min(YX - 1, x + 1); q++) for (let b = Math.max(0, a - 1); b <= Math.min(YA - 1, a + 1); b++) Y[q * YA + b] = Math.max(Y[q * YA + b], d);
    }
    for (let q = 0; q < YX; q++) for (let b = 0; b < YA; b++) {
      const t = (b / (YA - 1) - 0.5) * Math.PI, guess = 1 / Math.hypot(Math.sin(t) / 0.12, Math.cos(t) / (0.2 - q * 0.006));
      Y[q * YA + b] = Y[q * YA + b] > 0.05 ? Math.min(Y[q * YA + b], guess + 0.05) : guess;
    }
    for (let it = 0; it < 2; it++) {
      const was = Y.slice();
      for (let q = 0; q < YX; q++) for (let b = 1; b < YA - 1; b++) Y[q * YA + b] = Math.max(was[q * YA + b] * 0.98, (was[q * YA + b - 1] + was[q * YA + b] * 2 + was[q * YA + b + 1]) / 4);
    }

    this.feet = [0, 1].map((k) => {
      const F = feet[k];
      let x0 = 9, x1 = -9, heel = -9, tip = 9;
      for (let i = 0; i < F.length; i += 3) { x0 = Math.min(x0, F[i]); x1 = Math.max(x1, F[i]); heel = Math.max(heel, F[i + 2]); tip = Math.min(tip, F[i + 2]); }
      const a = J[foot(k)];
      return heel - tip > 0.15 ? { x: (x0 + x1) / 2, w: clamp((x1 - x0) / 2, 0.045, 0.065), heel: clamp(heel, a[2] + 0.05, a[2] + 0.1), toe: clamp(tip, a[2] - 0.25, a[2] - 0.18) }
        : { x: a[0] + sx(k) * 0.006, w: 0.054, heel: a[2] + 0.075, toe: a[2] - 0.215 };
    });
  }

  over(x: number, t: number, off = 0): P3 {
    const f = clamp(Math.abs(x) / YW, 0, YX - 1.001), g = clamp(t) * (YA - 1.001), q = Math.floor(f), b = Math.floor(g), u = f - q, v = g - b, Y = this.yoke, i = q * YA + b;
    const r = mix(mix(Y[i], Y[i + 1], v), mix(Y[i + YA], Y[i + YA + 1], v), u) + off, a = (clamp(t) - 0.5) * Math.PI;
    return [x, this.yc[1] + Math.cos(a) * r, this.yc[2] + Math.sin(a) * r];
  }

  torso = (p: P3): Bind => {
    const y = p[1], hip = this.J[thigh(0)][1];
    if (y < hip + 0.04) {
      const leg = 0.55 * sm(hip + 0.04, hip - 0.16, y) * (p[2] < 0.02 ? 1 : 0.6), r = sm(-0.07, 0.07, p[0]);
      return [HIPS, 1 - leg, thigh(0), leg * (1 - r), thigh(1), leg * r];
    }
    const a = sm(hip + 0.02, hip + 0.14, y), b = sm(this.J[CHEST][1] - 0.07, this.J[CHEST][1] + 0.1, y);
    return [HIPS, 1 - a, SPINE, a * (1 - b), CHEST, a * b];
  };
  arm = (s: number) => (p: P3): Bind => { const e = this.J[fore(s)][1]; return two(fore(s), upper(s), sm(e - 0.05, e + 0.05, p[1])); };
  leg = (s: number) => (p: P3): Bind => { const k = this.J[shin(s)][1]; return two(shin(s), thigh(s), sm(k - 0.06, k + 0.06, p[1])); };
  shoulder = (s: number) => (p: P3): Bind => {
    const e = this.J[fore(s)][1], sh = this.J[upper(s)][1], up = sm(e - 0.05, e + 0.05, p[1]), c = 0.45 * sm(sh - 0.08, sh + 0.03, p[1]);
    return [fore(s), 1 - up, upper(s), up * (1 - c), clav(s), up * c];
  };
}
