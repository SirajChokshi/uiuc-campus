import type { EnvService } from '../../render/api.ts';
import { clamp, type Frame2 } from '../geom.ts';
import type { Sun } from './light-sun.ts';

const TRAVEL = 0.998, HOURS = 0.24;
const STILL = 2.5, LONGEST = 20, SHORTEST = 0.4;
const EASE = 0.5;
const STEP = 0.012, REST = 0.03;

export const throughClouds = (s: number) => (s >= 0.72 ? 0.5 + 0.5 * clamp((s - 0.72) / 0.28, 0, 1) : 0.5 * clamp((s - 0.18) / 0.54, 0, 1));

export interface Sky { env: EnvService; frame: Frame2 }

export class SunDrift {
  private sky: Sky;
  private bake: (sun: Sun | null, out: Float32Array) => void;
  private out: Uint8Array;
  private base: number;
  private from: Float32Array; private to: Float32Array;
  private cells: Int32Array; private count = 0;
  private at: Sun | null = null;
  private t = 1; private span = 1; private most = 0;
  private k = 0;
  private drawnT = 1; private drawnK = 0; private rest = 0;
  private hour = 0; private clouds = 0; private goal = 0; private fresh = true;

  constructor(sky: Sky, out: Uint8Array, to: Float32Array, bake: (sun: Sun | null, out: Float32Array) => void) {
    this.sky = sky; this.out = out; this.base = to.length; this.bake = bake;
    this.from = new Float32Array(to.length); this.to = to;
    this.cells = new Int32Array(to.length);
  }

  settle() { this.fresh = true; this.step(0); }

  step(dt: number): boolean {
    const { env, frame: fr } = this.sky, d = env.sunDirection;
    if (!d) return false;
    const live = env.sunThrough, clouds = live ?? (env.weather === 'clear' ? 1 : env.weather === 'cloudy' ? 0.72 : 0);
    const hour = Number.isFinite(env.time) ? env.time : 0, pace = Math.abs(Number.isFinite(env.timeScale) ? env.timeScale : 0) / 3600;
    dt = Math.max(0, dt || 0);
    let cut = this.fresh;
    let rate = pace;
    if (!cut) {
      const gone = Math.abs(((((hour - this.hour) % 24) + 36) % 24) - 12);
      if (gone > pace * dt * 1.5 + 0.01) {
        if (dt <= 0 || gone > 1 + pace * dt) cut = true;
        else rate = gone / dt;
      }
      if (live !== undefined && Math.abs(clouds - this.clouds) > 0.05 + dt) cut = true;
    }
    this.hour = hour; this.clouds = clouds; this.fresh = false;

    const want = throughClouds(clouds) * clamp((d.y - 0.04) / 0.1, 0, 1), still = want === this.goal;
    this.goal = want;
    const x = d.x * fr.c - d.z * fr.s, z = d.x * fr.s + d.z * fr.c, a = this.at;
    const span = rate > 0 ? Math.min(LONGEST, HOURS / rate) : STILL;
    if (cut || (this.k <= 0 && this.drawnK <= 0)) {
      this.k = cut ? want : Math.min(want, EASE * dt);
      if (want > 0) { this.lay({ x, y: d.y, z, k: 1 }, 0); this.draw(); return true; }
      this.at = null;
      if (this.drawnK <= 0) return false;
      this.draw();
      return true;
    }
    this.k += clamp(want - this.k, -EASE * dt, EASE * dt);
    if (this.t < 1) this.t = Math.min(1, this.t + dt / this.span);
    if (want > 0 && (!a || a.x * x + a.y * d.y + a.z * z < TRAVEL)) {
      this.lay({ x, y: d.y, z, k: 1 }, span < SHORTEST ? 0 : span);
      if (this.t >= 1) { this.draw(); return true; }
    }
    this.rest += dt;
    const dk = Math.abs(this.k - this.drawnK), dtm = (this.t - this.drawnT) * this.most * this.k;
    if (!this.count) { this.drawnK = this.k; this.drawnT = this.t; return false; }
    const done = (dk > 0 && this.k === want && (still || want === 0)) || (this.t >= 1 && this.drawnT < 1);
    if (!done && (this.rest < REST || Math.max(dk, dtm) < STEP)) return false;
    this.draw();
    return true;
  }

  private lay(sun: Sun, span: number) {
    const { from, to, cells, t } = this;
    for (let i = 0; i < this.count; i++) {
      const c = cells[i];
      if (span > 0) from[c] += (to[c] - from[c]) * t;
      else { from[c] = 0; this.out[(this.base + c) * 4 + 2] = 0; }
    }
    this.bake(sun, to);
    this.at = sun;
    let n = 0, most = 0;
    for (let c = 0; c < to.length; c++) {
      if (from[c] <= 0 && to[c] <= 0) continue;
      if (span <= 0) from[c] = to[c];
      cells[n++] = c;
      const m = Math.abs(to[c] - from[c]);
      if (m > most) most = m;
    }
    this.count = n; this.most = most;
    this.span = span || 1; this.t = this.drawnT = most > 0 ? 0 : 1;
  }

  private draw() {
    const { from, to, cells, out, t } = this, f = this.k * 255, o = this.base * 4 + 2;
    for (let i = 0; i < this.count; i++) { const c = cells[i]; out[o + c * 4] = ((from[c] + (to[c] - from[c]) * t) * f + 0.5) | 0; }
    if (t >= 1) {
      let n = 0;
      for (let i = 0; i < this.count; i++) { const c = cells[i]; from[c] = to[c]; if (to[c] > 0) cells[n++] = c; }
      this.count = n;
    }
    this.drawnT = t; this.drawnK = this.k; this.rest = 0;
  }
}
