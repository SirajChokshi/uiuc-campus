


import { luminance, type RGB } from '../../atmosphere.ts';
import { BAKED } from './baked.ts';

const R_GROUND = 6360, R_TOP = 6460, H = Math.sqrt(R_TOP * R_TOP - R_GROUND * R_GROUND);
export const H_VIEW = 0.03;
const H_R = 8.2;

 
const SOLAR = [1.69, 1.75, 1.86, 2.04, 2.06, 1.94, 1.85, 1.88, 1.85, 1.85, 1.77, 1.7, 1.62, 1.55, 1.48, 1.4, 1.35];
const OZONE = [0.01, 0.02, 0.13, 0.37, 0.78, 1.3, 1.9, 3.0, 4.0, 4.6, 5.2, 4.1, 3.0, 2.1, 1.45, 0.92, 0.6];
const tab = (t: number[], l: number) => { const x = Math.min(t.length - 1.001, Math.max(0, (l - 400) / 20)), i = x | 0; return t[i] + (t[i + 1] - t[i]) * (x - i); };

const lobe = (x: number, m: number, a: number, b: number) => { const t = (x - m) * (x < m ? a : b); return Math.exp(-0.5 * t * t); };
function observer(l: number): RGB {
  const X = 0.362 * lobe(l, 442, 0.0624, 0.0374) + 1.056 * lobe(l, 599.8, 0.0264, 0.0323) - 0.065 * lobe(l, 501.1, 0.049, 0.0382);
  const Y = 0.821 * lobe(l, 568.8, 0.0213, 0.0247) + 0.286 * lobe(l, 530.9, 0.0613, 0.0322);
  const Z = 1.217 * lobe(l, 437, 0.0845, 0.0278) + 0.681 * lobe(l, 459, 0.0385, 0.0725);
  return [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
}
const rayleighAt = (l: number) => 1.24062e-3 * (l / 1000) ** -4.08;

export interface Air {
  aod: number;
  angstrom: number;
  ssa: number;
  layer: number;
  falloff: number;
  ozone: number;
  ground: RGB;
  balance: number;
}

export const MIDWEST: Air = { aod: 0.06, angstrom: 1.4, ssa: 0.94, layer: 1.0, falloff: 1.2, ozone: 300, ground: [0.13, 0.12, 0.1], balance: 0.7 };

export const AOD_RANGE = [0.02, 0.16] as const;
export const hazeOf = (aod: number) => (aod - AOD_RANGE[0]) / (AOD_RANGE[1] - AOD_RANGE[0]);

export const VIEW_W = 40, VIEW_H = 32;
const STEPS = 16;
const viewMu = (v: number) => Math.sin(Math.max(0.003, v * v * Math.PI * 0.5));
const viewCosAz = (u: number) => Math.cos(u * u * Math.PI);
const T_W = 96, T_H = 28, M_W = 28, M_H = 16, P_N = 2048, NB = 16;
const ISO = 1 / (4 * Math.PI);

const rayleighPhase = (c: number) => (3 / (16 * Math.PI)) * (1 + c * c);
const hg = (g: number, c: number) => (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * c) ** 1.5);
export const PHASE = { wide: 0.6, narrow: 0.93, back: -0.4, wNarrow: 0.15, wBack: 0.08 };
const miePhase = (c: number) => {
  const P = PHASE;
  return hg(P.wide, c) * (1 - P.wNarrow - P.wBack) + hg(P.narrow, c) * P.wNarrow + hg(P.back, c) * P.wBack;
};
const KEEP = 0.35;

const horizonMu = (r: number) => -Math.sqrt(Math.max(0, 1 - (R_GROUND * R_GROUND) / (r * r)));
const toTop = (r: number, mu: number) => Math.max(0, -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + R_TOP * R_TOP)));
const ozoneAt = (h: number) => Math.max(0, 1 - Math.abs(h - 25) / 15);

const M_LO = -Math.sqrt(0.35);
const mEncode = (mu: number) => Math.min(1, Math.max(0, (Math.sign(mu) * Math.sqrt(Math.abs(mu)) - M_LO) / (1 - M_LO)));
const mDecode = (u: number) => { const s = M_LO + u * (1 - M_LO); return Math.sign(s) * s * s; };

function gamut(out: Float32Array | RGB, o: number, r: number, g: number, b: number) {
  const lo = Math.min(r, g, b);
  if (lo < 0) {
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (l <= 0) { r = Math.max(r, 0); g = Math.max(g, 0); b = Math.max(b, 0); }
    else { const f = l / (l - lo); r = Math.max(0, l + (r - l) * f); g = Math.max(0, l + (g - l) * f); b = Math.max(0, l + (b - l) * f); }
  }
  out[o] = r; out[o + 1] = g; out[o + 2] = b;
}

function bilerp(T: Float32Array, W: number, Hh: number, x: number, y: number, k: number, out: RGB) {
  const i = x > W - 2 ? W - 2 : x | 0, j = y > Hh - 2 ? Hh - 2 : y | 0, fx = x - i, fy = y - j, o = (j * W + i) * 3, n = o + W * 3;
  out[0] = k * ((T[o] + (T[o + 3] - T[o]) * fx) * (1 - fy) + (T[n] + (T[n + 3] - T[n]) * fx) * fy);
  out[1] = k * ((T[o + 1] + (T[o + 4] - T[o + 1]) * fx) * (1 - fy) + (T[n + 1] + (T[n + 4] - T[n + 1]) * fx) * fy);
  out[2] = k * ((T[o + 2] + (T[o + 5] - T[o + 2]) * fx) * (1 - fy) + (T[n + 2] + (T[n + 5] - T[n + 2]) * fx) * fy);
}

export interface Static { trans: Float32Array; multi: Float32Array; coeff: number[] }

export class SkyModel {
  readonly rayleigh = new Float32Array(VIEW_W * VIEW_H * 3);
  readonly mie = new Float32Array(VIEW_W * VIEW_H * 3);
  sunY = NaN;

  private air: Air;
  private sR = new Float64Array(NB); private sM = new Float64Array(NB); private sO = new Float64Array(NB);
  private W = new Float64Array(NB * 3);
  private kR: RGB = [0, 0, 0]; private kE: RGB = [0, 0, 0]; private kMs: RGB = [0, 0, 0]; private kMe: RGB = [0, 0, 0]; private kO: RGB = [0, 0, 0];
  private prof = new Float32Array(P_N);
  private trans = new Float32Array(T_W * T_H * 3);
  private multi = new Float32Array(M_W * M_H * 3);
  private geo: Float64Array;
  private t: RGB = [0, 0, 0];
  private ms: RGB = [0, 0, 0];
  private nextR = new Float32Array(VIEW_W * VIEW_H * 3);
  private nextM = new Float32Array(VIEW_W * VIEW_H * 3);
  private nextY = NaN;
  private row = 0;

  haze = NaN;
  private nextHaze = 0;
  private levels: Static[];

  constructor(air?: Air) {
    this.air = air ?? MIDWEST;
    const raw = (h: number) => (h < this.air.layer ? 1 - 0.2 * (h / this.air.layer) : 0.8 * Math.exp(-(h - this.air.layer) / this.air.falloff)) + 0.005 * Math.exp(-h / 6);
    let col = 0;
    for (let i = 0; i < 2000; i++) col += raw(((i + 0.5) / 2000) * 60) * (60 / 2000);
    for (let i = 0; i < P_N; i++) { const v = i / (P_N - 1); this.prof[i] = raw(v * v * 100) / col; }
    if (air) {
      this.spectrum(); this.buildTrans(); this.buildMulti();
      this.levels = [this.tables(), this.tables()];
      this.haze = 0;
    } else { this.levels = BAKED.map(unpack); this.setHaze((this.haze = hazeOf(MIDWEST.aod))); }
    this.geo = this.geometry();
  }

  tables(): Static { return { trans: this.trans.slice(), multi: this.multi.slice(), coeff: [...this.kR, ...this.kE, ...this.kMs, ...this.kMe, ...this.kO] }; }

  private mixed = NaN;
  private setHaze(f: number) {
    if (f === this.mixed) return;
    this.mixed = f;
    const [A, B] = this.levels, c = A.coeff.map((v, i) => v + (B.coeff[i] - v) * f);
    [this.kR, this.kE, this.kMs, this.kMe, this.kO] = [0, 3, 6, 9, 12].map((i) => c.slice(i, i + 3) as RGB);
    for (let i = 0; i < this.multi.length; i++) this.multi[i] = A.multi[i] + (B.multi[i] - A.multi[i]) * f;
    for (let i = 0; i < this.trans.length; i++) {
      const p = A.trans[i], q = B.trans[i];
      this.trans[i] = p > 0 && q > 0 ? Math.exp(Math.log(p) * (1 - f) + Math.log(q) * f) : p * (1 - f) + q * f;
    }
  }

  private spectrum() {
    const a = this.air, o3 = ((a.ozone * 2.687e16) / 15) * 1e-21, span = 300 / NB, sum = [0, 0, 0];
    for (let b = 0; b < NB; b++) {
      const l0 = 400 + b * span, l = l0 + span / 2;
      this.sR[b] = rayleighAt(l); this.sO[b] = tab(OZONE, l) * o3; this.sM[b] = a.aod * (l / 550) ** -a.angstrom;
      for (let x = l0 - (b ? 0 : 10) + 1; x < l0 + span; x += 2) {
        const c = observer(x), s = tab(SOLAR, x);
        for (let i = 0; i < 3; i++) { this.W[b * 3 + i] += c[i] * s; sum[i] += c[i] * s; }
      }
    }
    for (let i = 0; i < NB * 3; i++) this.W[i] /= sum[i % 3];

    const tau = (b: number, k: number) => k * (this.sR[b] * H_R + (this.sM[b] * MIDWEST.aod) / a.aod + this.sO[b] * 15);
    const fold = (f: (b: number) => number): RGB => {
      const o: RGB = [0, 0, 0];
      for (let b = 0; b < NB; b++) { const v = f(b); for (let i = 0; i < 3; i++) o[i] += v * this.W[b * 3 + i]; }
      return o;
    };
    this.kR = fold((b) => this.sR[b]);
    this.kMs = fold((b) => this.sM[b] * a.ssa);
    const k = 3, ext = (s: Float64Array, col: number) => fold((b) => Math.exp(-s[b] * col * k)).map((v) => -Math.log(Math.max(v, 1e-3)) / (col * k)) as RGB;
    this.kE = ext(this.sR, H_R); this.kMe = ext(this.sM, 1); this.kO = ext(this.sO, 15).map((v) => Math.max(v, 0)) as RGB;

    const wb = fold((b) => Math.exp(-tau(b, 1.25))), wl = luminance(wb);
    for (let i = 0; i < NB * 3; i++) this.W[i] *= (wl / wb[i % 3]) ** a.balance;
  }

  private aero(h: number) { return this.prof[Math.min(P_N - 1, (Math.sqrt(Math.max(h, 0) * 0.01) * (P_N - 1) + 0.5) | 0)]; }

  private buildTrans() {
    const { sR, sM, sO, W } = this, R2 = R_GROUND * R_GROUND;
    for (let j = 0; j < T_H; j++) {
      const rho = (H * j) / (T_H - 1), r = Math.sqrt(rho * rho + R2), dMin = R_TOP - r, dMax = rho + H;
      for (let i = 0; i < T_W; i++) {
        const d = dMin + (i / (T_W - 1)) * (dMax - dMin);
        const mu = d <= 0 ? 1 : Math.min(1, Math.max(-1, (H * H - rho * rho - d * d) / (2 * r * d)));
        let cr = 0, cm = 0, co = 0;
        const mid = Math.max(0, -r * mu), n = 64, r2t = r * r - mid * mid, up = mu >= 0 ? r * mu : 0;
        for (let side = mid > 0 ? 0 : 1; side < 2; side++) {
          const len = side ? d - mid : mid;
          for (let s = 0; s < n; s++) {
            const e0 = (s / n) ** 2 * len, e1 = ((s + 1) / n) ** 2 * len, x = (e0 + e1) / 2, ds = e1 - e0;
            const h = Math.sqrt(Math.max(R2, r2t + x * x + 2 * up * x)) - R_GROUND;
            cr += Math.exp(-h / H_R) * ds; cm += this.aero(h) * ds; co += ozoneAt(h) * ds;
          }
        }
        let R = 0, G = 0, B = 0;
        for (let b = 0; b < NB; b++) { const v = Math.exp(-(sR[b] * cr + sM[b] * cm + sO[b] * co)); R += v * W[b * 3]; G += v * W[b * 3 + 1]; B += v * W[b * 3 + 2]; }
        gamut(this.trans, (j * T_W + i) * 3, R, G, B);
      }
    }
  }

  private sunT(r: number, mu: number, out: RGB) {
    const q = (R_GROUND * R_GROUND) / (r * r), mh = -Math.sqrt(Math.max(0, 1 - q)), vis = (mu - mh) / 0.0094 + 0.5;
    if (vis <= 0) { out[0] = out[1] = out[2] = 0; return false; }
    if (mu < mh) mu = mh;
    const rho = Math.sqrt(Math.max(0, r * r - R_GROUND * R_GROUND)), dMin = R_TOP - r;
    let x = (toTop(r, mu) - dMin) / (rho + H - dMin);
    x = (x < 0 ? 0 : x > 1 ? 1 : x) * (T_W - 1);
    const y = Math.min(1, rho / H) * (T_H - 1);
    bilerp(this.trans, T_W, T_H, x, y, vis < 1 ? vis : 1, out);
    return true;
  }

  private buildMulti() {
    const DIRS = 64, N = 16, dirs: [number, number][] = [], t = this.t;
    for (let i = 0; i < DIRS; i++) {
      const y = 1 - (2 * (i + 0.5)) / DIRS;
      dirs.push([Math.sqrt(1 - y * y) * Math.cos(i * 2.399963), y]);
    }
    const alb = this.air.ground, L = [0, 0, 0], F = [0, 0, 0], thr = [1, 1, 1];
    for (let j = 0; j < M_H; j++) {
      const v = j / (M_H - 1), r0 = R_GROUND + 0.05 + v * v * 50;
      for (let i = 0; i < M_W; i++) {
        const ms = mDecode(i / (M_W - 1)), sx = Math.sqrt(1 - ms * ms);
        L.fill(0); F.fill(0);
        for (const [dx, dy] of dirs) {
          const hit = dy < horizonMu(r0);
          const len = hit ? -r0 * dy - Math.sqrt(Math.max(0, r0 * r0 * (dy * dy - 1) + R_GROUND * R_GROUND)) : toTop(r0, dy);
          thr.fill(1);
          let prev = 0;
          for (let s = 0; s < N; s++) {
            const e = (s + 1) / N, end = len * (hit ? e : e * e), ds = end - prev, d = (prev + end) / 2;
            prev = end;
            const px = dx * d, py = r0 + dy * d, r = Math.max(R_GROUND, Math.sqrt(px * px + py * py)), h = r - R_GROUND;
            const dr = Math.exp(-h / H_R), dm = this.aero(h), dz = ozoneAt(h);
            this.sunT(r, (px * sx + py * ms) / r, t);
            for (let c = 0; c < 3; c++) {
              const ex = this.kE[c] * dr + this.kMe[c] * dm + this.kO[c] * dz, tr = Math.exp(-ex * ds);
              const w = ((thr[c] * (1 - tr)) / ex) * (this.kE[c] * dr + this.kMs[c] * dm);
              L[c] += w * t[c] * ISO; F[c] += w; thr[c] *= tr;
            }
          }
          if (hit) {
            const gm = (dx * len * sx + (r0 + dy * len) * ms) / R_GROUND;
            if (gm > 0 && this.sunT(R_GROUND + 0.01, gm, t)) for (let c = 0; c < 3; c++) L[c] += (thr[c] * t[c] * gm * alb[c]) / Math.PI;
          }
        }
        for (let c = 0; c < 3; c++) this.multi[(j * M_W + i) * 3 + c] = L[c] / DIRS / (1 - Math.min(0.8, F[c] / DIRS));
      }
    }
  }

  private multiT(h: number, mu: number, out: RGB) {
    const e = Math.sqrt(mu < 0 ? -mu : mu), u = ((mu < 0 ? -e : e) - M_LO) / (1 - M_LO);
    bilerp(this.multi, M_W, M_H, (u < 0 ? 0 : u > 1 ? 1 : u) * (M_W - 1), Math.sqrt((h < 0 ? 0 : h > 50 ? 50 : h) / 50) * (M_H - 1), 1, out);
  }

  private geometry() {
    const r0 = R_GROUND + H_VIEW, g = new Float64Array(VIEW_H * STEPS * 7);
    let o = 0;
    for (let j = 0; j < VIEW_H; j++) {
      const mu = viewMu(j / (VIEW_H - 1)), len = toTop(r0, mu), s = Math.sqrt(1 - mu * mu);
      let prev = 0;
      for (let k = 0; k < STEPS; k++) {
        const e = (k + 1) / STEPS, end = len * e * e, d = prev + (end - prev) * 0.4;
        const r = Math.sqrt(r0 * r0 + d * d + 2 * r0 * mu * d), h = r - R_GROUND;
        g[o++] = s * d; g[o++] = r0 + mu * d; g[o++] = r; g[o++] = Math.exp(-h / H_R); g[o++] = this.aero(h); g[o++] = ozoneAt(h); g[o++] = end - prev;
        prev = end;
      }
    }
    return g;
  }

  private rowAt(j: number, sunY: number, R: Float32Array, M: Float32Array, stride = 1) {
    const mu = viewMu(j / (VIEW_H - 1)), vx = Math.sqrt(1 - mu * mu), sx = Math.sqrt(Math.max(0, 1 - sunY * sunY));
    const { t, ms, geo: g, kR, kE, kMs, kMe, kO } = this, cols = j === VIEW_H - 1 ? 1 : VIEW_W, keep = KEEP * 4 * Math.PI, iso = 1 - KEEP;
    const [r0, r1, r2] = kR, [e0, e1, e2] = kE, [s0, s1, s2] = kMs, [m0, m1, m2] = kMe, [z0, z1, z2] = kO;
    for (let i = 0; i < cols; i += stride) {
      const ca = viewCosAz(i / (VIEW_W - 1)), kx = ca * sx, ph = rayleighPhase(vx * kx + mu * sunY);
      let T0 = 1, T1 = 1, T2 = 1, A0 = 0, A1 = 0, A2 = 0, B0 = 0, B1 = 0, B2 = 0;
      for (let k = 0, o = j * STEPS * 7; k < STEPS; k++, o += 7) {
        const r = g[o + 2], dr = g[o + 3], dm = g[o + 4], dz = g[o + 5], ds = -g[o + 6];
        const smu = (g[o] * kx + g[o + 1] * sunY) / r;
        this.multiT(r - R_GROUND, smu, ms);
        this.sunT(r, smu, t);
        let sm = s0 * dm, ex = e0 * dr + m0 * dm + z0 * dz, tr = Math.exp(ex * ds), w = (T0 * (1 - tr)) / ex;
        T0 *= tr; A0 += w * (r0 * dr * (t[0] * ph + ms[0]) + sm * ms[0] * iso); B0 += w * sm * (t[0] + ms[0] * keep);
        sm = s1 * dm; ex = e1 * dr + m1 * dm + z1 * dz; tr = Math.exp(ex * ds); w = (T1 * (1 - tr)) / ex;
        T1 *= tr; A1 += w * (r1 * dr * (t[1] * ph + ms[1]) + sm * ms[1] * iso); B1 += w * sm * (t[1] + ms[1] * keep);
        sm = s2 * dm; ex = e2 * dr + m2 * dm + z2 * dz; tr = Math.exp(ex * ds); w = (T2 * (1 - tr)) / ex;
        T2 *= tr; A2 += w * (r2 * dr * (t[2] * ph + ms[2]) + sm * ms[2] * iso); B2 += w * sm * (t[2] + ms[2] * keep);
      }
      const o = (j * VIEW_W + i) * 3;
      gamut(R, o, A0, A1, A2); gamut(M, o, B0, B1, B2);
    }
    for (let i = cols; i < VIEW_W; i++) { const s = j * VIEW_W * 3; for (let c = 0; c < 3; c++) { R[s + i * 3 + c] = R[s + c]; M[s + i * 3 + c] = M[s + c]; } }
  }

  transmittance(h: number, mu: number, out: RGB = [0, 0, 0]): RGB { this.sunT(R_GROUND + Math.max(h, 0.002), mu, out); return out; }

  update(sunY: number, rows = VIEW_H, haze = this.haze): boolean {
    sunY = Math.max(-0.3, Math.min(1, sunY));
    haze = Math.min(1, Math.max(0, haze));
    const gap = Math.abs(sunY - this.sunY), dg = Math.abs(haze - this.haze);
    if (Number.isNaN(this.sunY) && rows < VIEW_H) {
      this.setHaze(haze);
      for (let j = 0; j < VIEW_H - 1; j += 2) this.rowAt(j, sunY, this.rayleigh, this.mie, 2);
      this.rowAt(VIEW_H - 1, sunY, this.rayleigh, this.mie);
      for (const T of [this.rayleigh, this.mie]) fillGaps(T);
      this.coarse = true;
      return this.publish(sunY, haze);
    }
    const same = !this.coarse && gap < (sunY < 0.3 ? 0.0015 : 0.005) && dg < 0.01;
    if (!(gap < 0.04) || dg > 0.25 || (rows >= VIEW_H && !same)) {
      this.nextY = NaN; this.coarse = false;
      this.setHaze(haze);
      for (let j = 0; j < VIEW_H; j++) this.rowAt(j, sunY, this.rayleigh, this.mie);
      return this.publish(sunY, haze);
    }
    if (Number.isNaN(this.nextY)) { if (same) return false; this.nextY = sunY; this.nextHaze = haze; this.row = 0; this.setHaze(haze); }
    for (const end = Math.min(VIEW_H, this.row + rows); this.row < end; this.row++) this.rowAt(this.row, this.nextY, this.nextR, this.nextM);
    if (this.row < VIEW_H) return false;
    this.rayleigh.set(this.nextR); this.mie.set(this.nextM);
    const y = this.nextY; this.nextY = NaN; this.coarse = false;
    return this.publish(y, this.nextHaze);
  }

  private publish(y: number, haze: number) { this.sunY = y; this.haze = haze; return true; }
  private coarse = false;
}

function fillGaps(T: Float32Array) {
  const W = VIEW_W * 3, at = (o: number, a: number, b: number) => { for (let c = 0; c < 3; c++) T[o + c] = (T[a + c] + T[b + c]) / 2; };
  for (let j = 0; j < VIEW_H - 1; j += 2) for (let i = 1; i < VIEW_W; i += 2) { const o = j * W + i * 3; at(o, o - 3, i < VIEW_W - 1 ? o + 3 : o - 3); }
  for (let j = 1; j < VIEW_H - 1; j += 2) for (let i = 0; i < VIEW_W; i++) { const o = j * W + i * 3; at(o, o - W, o + W); }
}

const q4 = (v: number) => Math.round(255 * Math.sqrt(Math.sqrt(Math.min(1.4, Math.max(0, v)) / 1.4)));
const q16 = (v: number) => (v <= 0 ? 0 : Math.max(1, Math.min(65535, Math.round(((Math.log2(v) + 40) / 40) * 65535))));
const NT = T_W * T_H * 3, NM = M_W * M_H * 3;
export function pack(s: Static) {
  const b = new Uint8Array(NT + NM * 2);
  s.trans.forEach((v, i) => { b[i] = q4(v); });
  s.multi.forEach((v, i) => { const q = q16(v); b[NT + i * 2] = q >> 8; b[NT + i * 2 + 1] = q & 255; });
  return { coeff: s.coeff.map((v) => +v.toPrecision(6)), data: btoa(String.fromCharCode(...b)) };
}
function unpack(p: { coeff: number[]; data: string }): Static {
  const raw = atob(p.data), trans = new Float32Array(NT), multi = new Float32Array(NM), dec = new Float32Array(256);
  for (let i = 0; i < 256; i++) dec[i] = 1.4 * (i / 255) ** 4;
  for (let i = 0; i < NT; i++) trans[i] = dec[raw.charCodeAt(i)];
  for (let i = 0; i < NM; i++) { const q = raw.charCodeAt(NT + i * 2) * 256 + raw.charCodeAt(NT + i * 2 + 1); multi[i] = q ? 2 ** ((q / 65535) * 40 - 40) : 0; }
  return { trans, multi, coeff: p.coeff };
}

export interface ViewTable { rayleigh: Float32Array; mie: Float32Array; sunY: number }

const hgPhase = (g: number) => (c: number) => (1 - g * g) / (4 * Math.PI * (1 + g * g - 2 * g * c) ** 1.5);
export const ENV_G = 0.45;
const envPhase = hgPhase(ENV_G), evenPhase = (c: number) => Math.min(envPhase(c), 1.5 * ISO);

export function lookUp(t: ViewTable, mu: number, ca: number, out: RGB = [0, 0, 0], phase: (c: number) => number = miePhase): RGB {
  mu = Math.min(1, Math.max(0, mu)); ca = Math.min(1, Math.max(-1, ca));
  const x = Math.sqrt(Math.acos(ca) / Math.PI) * (VIEW_W - 1), y = Math.sqrt(Math.asin(mu) / (Math.PI / 2)) * (VIEW_H - 1);
  const i = Math.min(VIEW_W - 2, x | 0), j = Math.min(VIEW_H - 2, y | 0), fx = x - i, fy = y - j, o = (j * VIEW_W + i) * 3, w = VIEW_W * 3;
  const ph = phase(Math.sqrt(1 - mu * mu) * ca * Math.sqrt(Math.max(0, 1 - t.sunY * t.sunY)) + mu * t.sunY);
  const at = (a: Float32Array, k: number) => (a[k] + (a[k + 3] - a[k]) * fx) * (1 - fy) + (a[k + w] + (a[k + w + 3] - a[k + w]) * fx) * fy;
  for (let c = 0; c < 3; c++) out[c] = at(t.rayleigh, o + c) + at(t.mie, o + c) * ph;
  return out;
}

export function measure(t: ViewTable) {
  const env: RGB = [0, 0, 0], horizon: RGB = [0, 0, 0], o: RGB = [0, 0, 0], A = 8, B = 12;
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) {
    lookUp(t, Math.sqrt((i + 0.5) / A), Math.cos(((j + 0.5) / B) * Math.PI), o, envPhase);
    for (let c = 0; c < 3; c++) env[c] += o[c] / (A * B);
  }
  for (let j = 0; j < B; j++) {
    lookUp(t, 0.06, Math.cos(1.2 + ((j + 0.5) / B) * (Math.PI - 1.2)), o, evenPhase);
    for (let c = 0; c < 3; c++) horizon[c] += o[c] / B;
  }
  return { env, horizon, zenith: lookUp(t, 1, 1) };
}

export const fogLobe = (c: number) => { c = Math.max(0, c); return 0.5 * c ** 8 + 0.5 * c ** 48; };

export function fitHorizon(t: ViewTable, f: (c: RGB) => RGB = (c) => c, mu = 0.012) {
  const N = 48, sx = Math.sqrt(Math.max(0, 1 - t.sunY * t.sunY)), ce = Math.sqrt(1 - mu * mu), o: RGB = [0, 0, 0];
  const sw: number[] = [], ss: RGB[] = [];
  let mw = 0, vw = 0;
  const base: RGB = [0, 0, 0], glow: RGB = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const ca = Math.cos(((i + 0.5) / N) * Math.PI), w = fogLobe(ce * ca * sx + mu * t.sunY);
    lookUp(t, mu, ca, o); const v = f([...o]); sw.push(w); ss.push(v); mw += w / N;
    for (let c = 0; c < 3; c++) base[c] += v[c] / N;
  }
  for (let i = 0; i < N; i++) { vw += (sw[i] - mw) ** 2; for (let c = 0; c < 3; c++) glow[c] += (sw[i] - mw) * (ss[i][c] - base[c]); }
  for (let c = 0; c < 3; c++) { glow[c] = vw > 1e-4 ? Math.max(0, glow[c] / vw) : 0; base[c] = Math.max(0, base[c] - glow[c] * mw); }
  return { base, glow };
}
