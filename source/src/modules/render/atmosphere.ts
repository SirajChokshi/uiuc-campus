

export type RGB = [number, number, number];

const R_GROUND = 6360, R_TOP = 6460, H_VIEW = 0.25;
const RAYLEIGH: RGB = [5.802e-3, 13.558e-3, 33.1e-3], H_R = 8;
const MIE = 6e-3, MIE_EXT = 6.7e-3, H_M = 1.2;
const OZONE: RGB = [0.8e-3, 2.4e-3, 0.1e-3];
const ozone = (h: number) => Math.max(0, 1 - Math.abs(h - 25) / 15);

export const LUT_W = 32, LUT_H = 32;
const STEPS = 14;

function toTop(r: number, mu: number) {
  const b = r * mu;
  return -b + Math.sqrt(Math.max(0, b * b - r * r + R_TOP * R_TOP));
}

const T_W = 96, T_H = 24;
const tU = (mu: number) => Math.sign(mu) * Math.sqrt(Math.abs(mu)) * 0.5 + 0.5;
const tMu = (u: number) => { const s = u * 2 - 1; return Math.sign(s) * s * s; };
const tV = (h: number) => Math.sqrt(Math.min(Math.max(h / (R_TOP - R_GROUND), 0), 1));

export const luminance = (c: ArrayLike<number>, i = 0) => 0.2126 * c[i] + 0.7152 * c[i + 1] + 0.0722 * c[i + 2];

export interface AirModel {
  transmittance(h: number, mu: number, out: RGB): RGB;
  update(a: Atmosphere, sunY: number): boolean;
}

export class Atmosphere {
  model: AirModel | null = null;
  private table = new Float32Array(T_W * T_H * 3);
  readonly rayleigh = new Float32Array(LUT_W * LUT_H * 3);
  readonly mie = new Float32Array(LUT_W * LUT_H * 3);
  sunY = NaN;
  readonly mean: RGB = [0, 0, 0];
  readonly zenith: RGB = [0, 0, 0];
  readonly horizon: RGB = [0, 0, 0];
  private t: RGB = [0, 0, 0];
  private t2: RGB = [0, 0, 0];

  constructor() {
    const mieExt = MIE_EXT;
    for (let j = 0; j < T_H; j++) {
      const v = j / (T_H - 1), r = R_GROUND + v * v * (R_TOP - R_GROUND);
      for (let i = 0; i < T_W; i++) {
        const mu = tMu(i / (T_W - 1)), o = (j * T_W + i) * 3;
        const muH = -Math.sqrt(Math.max(0, 1 - (R_GROUND * R_GROUND) / (r * r)));
        const vis = Math.min(1, Math.max(0, (mu - muH) / 0.012 + 0.5));
        if (vis <= 0) { this.table[o] = this.table[o + 1] = this.table[o + 2] = 0; continue; }
        const m = Math.max(mu, muH), len = toTop(r, m), n = 40;
        let dr = 0, dm = 0, dz = 0, prev = 0;
        for (let s = 0; s < n; s++) {
          const end = len * ((s + 1) / n) ** 2, ds = end - prev, d = prev + ds / 2;
          prev = end;
          const h = Math.sqrt(r * r + d * d + 2 * r * d * m) - R_GROUND;
          dr += Math.exp(-h / H_R) * ds; dm += Math.exp(-h / H_M) * ds; dz += ozone(h) * ds;
        }
        for (let c = 0; c < 3; c++) this.table[o + c] = vis * Math.exp(-(RAYLEIGH[c] * dr + mieExt * dm + OZONE[c] * dz));
      }
    }
  }

  transmittance(h: number, mu: number, out: RGB = [0, 0, 0]): RGB {
    if (this.model) return this.model.transmittance(h, mu, out);
    const x = tU(Math.min(1, Math.max(-1, mu))) * (T_W - 1), y = tV(h) * (T_H - 1);
    const i = Math.min(T_W - 2, x | 0), j = Math.min(T_H - 2, y | 0), fx = x - i, fy = y - j;
    const o = (j * T_W + i) * 3, t = this.table, w = T_W * 3;
    for (let c = 0; c < 3; c++) {
      const a = t[o + c] + (t[o + 3 + c] - t[o + c]) * fx, b = t[o + w + c] + (t[o + w + 3 + c] - t[o + w + c]) * fx;
      out[c] = a + (b - a) * fy;
    }
    return out;
  }

  adopt(R: Float32Array, M: Float32Array, w: number, h: number, from: { mean: RGB; zenith: RGB; horizon: RGB }) {
    for (let j = 0; j < LUT_H; j++) for (let i = 0; i < LUT_W; i++) {
      const s = (Math.round((j / (LUT_H - 1)) * (h - 1)) * w + Math.round((i / (LUT_W - 1)) * (w - 1))) * 3, o = (j * LUT_W + i) * 3;
      for (let c = 0; c < 3; c++) { this.rayleigh[o + c] = R[s + c]; this.mie[o + c] = M[s + c]; }
    }
    for (let c = 0; c < 3; c++) { this.mean[c] = from.mean[c]; this.zenith[c] = from.zenith[c]; this.horizon[c] = from.horizon[c]; }
  }

  private integrate(mu: number, cosAz: number, sunY: number, R: Float32Array, M: Float32Array, o: number) {
    const r0 = R_GROUND + H_VIEW, len = Math.min(toTop(r0, mu), 600);
    const sx = Math.sqrt(Math.max(0, 1 - sunY * sunY)), vx = Math.sqrt(Math.max(0, 1 - mu * mu)) * cosAz;
    const c = vx * sx + mu * sunY, phase = (3 / (16 * Math.PI)) * (1 + c * c);
    const mie = MIE, mieExt = MIE_EXT, t = this.t;
    let tr = 1, tg = 1, tb = 1, rr = 0, rg = 0, rb = 0, mr = 0, mg = 0, mb = 0, prev = 0;
    for (let s = 0; s < STEPS; s++) {
      const end = len * ((s + 1) / STEPS) ** 2, ds = end - prev, d = prev + ds * 0.5;
      prev = end;
      const py = r0 + mu * d, px = vx * d, pz2 = Math.max(0, 1 - mu * mu - vx * vx) * d * d;
      const r = Math.sqrt(py * py + px * px + pz2), h = r - R_GROUND;
      const dr = Math.exp(-h / H_R), dm = Math.exp(-h / H_M), dz = ozone(h);
      const smu = (px * sx + py * sunY) / r;
      this.transmittance(h, smu, t);
      const ms = 0.09 * Math.min(1, Math.max(0, (smu + 0.2) / 0.5)) ** 1.5;
      const t2 = this.transmittance(h + 12, smu + 0.04, this.t2);
      const msr = ms * (0.25 + 0.75 * t2[0]), msg = ms * (0.25 + 0.75 * t2[1]), msb = ms * (0.25 + 0.75 * t2[2]);
      const er = Math.exp(-(RAYLEIGH[0] * dr + mieExt * dm + OZONE[0] * dz) * ds);
      const eg = Math.exp(-(RAYLEIGH[1] * dr + mieExt * dm + OZONE[1] * dz) * ds);
      const eb = Math.exp(-(RAYLEIGH[2] * dr + mieExt * dm + OZONE[2] * dz) * ds);
      const kr = (RAYLEIGH[0] * dr + mieExt * dm + OZONE[0] * dz), kg = (RAYLEIGH[1] * dr + mieExt * dm + OZONE[1] * dz), kb = (RAYLEIGH[2] * dr + mieExt * dm + OZONE[2] * dz);
      const wr = (tr * (1 - er)) / kr, wg = (tg * (1 - eg)) / kg, wb = (tb * (1 - eb)) / kb;
      const m = mie * dm;
      rr += wr * (RAYLEIGH[0] * dr * (t[0] * phase + msr) + m * msr * 0.5);
      rg += wg * (RAYLEIGH[1] * dr * (t[1] * phase + msg) + m * msg * 0.5);
      rb += wb * (RAYLEIGH[2] * dr * (t[2] * phase + msb) + m * msb * 0.5);
      mr += wr * m * t[0]; mg += wg * m * t[1]; mb += wb * m * t[2];
      tr *= er; tg *= eg; tb *= eb;
    }
    R[o] = rr; R[o + 1] = rg; R[o + 2] = rb; M[o] = mr; M[o + 1] = mg; M[o + 2] = mb;
  }

  update(sunY: number): boolean {
    if (this.model) return this.model.update(this, sunY);
    sunY = Math.max(sunY, -0.3);
    if (Math.abs(sunY - this.sunY) < 0.004) return false;
    for (let j = 0; j < LUT_H; j++) {
      const v = j / (LUT_H - 1), mu = Math.sin(Math.max(0.004, v * v * Math.PI * 0.5));
      for (let i = 0; i < LUT_W; i++) {
        const u = i / (LUT_W - 1);
        this.integrate(mu, Math.cos(u * u * Math.PI), sunY, this.rayleigh, this.mie, (j * LUT_W + i) * 3);
      }
    }
    this.sunY = sunY;
    this.summarise();
    return true;
  }

  private summarise() {
    const iso = 1 / (4 * Math.PI);
    this.mean.fill(0); this.horizon.fill(0);
    let wsum = 0, hsum = 0;
    const hz = Math.round(Math.sqrt(0.06 / (Math.PI / 2)) * (LUT_H - 1));
    for (let j = 0; j < LUT_H; j++) {
      const v = j / (LUT_H - 1), e = v * v * Math.PI * 0.5, wj = Math.sin(e) * Math.cos(e) * (v + 0.02);
      for (let i = 0; i < LUT_W; i++) {
        const wi = i / (LUT_W - 1) + 0.02, o = (j * LUT_W + i) * 3;
        for (let c = 0; c < 3; c++) {
          const l = this.rayleigh[o + c] + this.mie[o + c] * iso;
          this.mean[c] += l * wj * wi;
          if (j === hz) this.horizon[c] += l * wi;
        }
        wsum += wj * wi;
        if (j === hz) hsum += wi;
      }
    }
    const z = (LUT_W * LUT_H - 1) * 3;
    for (let c = 0; c < 3; c++) { this.mean[c] /= wsum; this.horizon[c] /= hsum; this.zenith[c] = this.rayleigh[z + c] + this.mie[z + c] * iso; }
  }
}
