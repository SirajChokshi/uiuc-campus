import type { Road } from '../../../../../core/data.ts';
import type { Path } from '../../../graph.ts';
import type { Carriageways } from '../../../../world/api.ts';
import type { Net } from './net.ts';
import { plans } from './plan.ts';

const STEP = 3;
export interface Pose { x: number; z: number; dx: number; dz: number }
export interface Proj { s: number; o: number; d: number }
export interface Gate { s: number; node: string; road: Road;   turn: number }

export class Lanes {
  private cells = new Map<number, number[]>();
  private f: number[] = [];
  constructor(c: Carriageways) {
    for (const w of c.ways) {
      if (w.minor) continue;
      for (let i = 1; i < w.points.length; i++) {
        const a = w.points[i - 1], b = w.points[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.5) continue;
        const id = this.f.length;
        this.f.push(a[0], a[1], (b[0] - a[0]) / len, (b[1] - a[1]) / len, len, w.left, w.right, w.half);
        for (let x = Math.floor(Math.min(a[0], b[0]) / 32); x <= Math.floor(Math.max(a[0], b[0]) / 32); x++)
          for (let z = Math.floor(Math.min(a[1], b[1]) / 32); z <= Math.floor(Math.max(a[1], b[1]) / 32); z++) {
            const k = (x + 1024) * 2048 + z + 1024, l = this.cells.get(k);
            if (l) l.push(id); else this.cells.set(k, [id]);
          }
      }
    }
  }
  at(x: number, z: number, dx: number, dz: number, out: number[]) {
    const l = this.cells.get((Math.floor(x / 32) + 1024) * 2048 + Math.floor(z / 32) + 1024), f = this.f;
    if (!l) return false;
    let best = 2.5, hit = -1, sign = 1;
    for (const i of l) {
      const dot = f[i + 2] * dx + f[i + 3] * dz;
      if (Math.abs(dot) < 0.9) continue;
      const rx = x - f[i], rz = z - f[i + 1], t = rx * f[i + 2] + rz * f[i + 3];
      if (t < -1 || t > f[i + 4] + 1) continue;
      const d = Math.abs(rz * f[i + 2] - rx * f[i + 3]);
      if (d < best) { best = d; hit = i; sign = dot; }
    }
    if (hit < 0) return false;
    out[0] = sign > 0 ? f[hit + 5] : f[hit + 6]; out[1] = sign > 0 ? f[hit + 6] : f[hit + 5]; out[2] = f[hit + 7];
    return true;
  }
}

export class Line {
  readonly n: number; readonly len: number; readonly path: Path;
  readonly x: Float32Array; readonly z: Float32Array; readonly dx: Float32Array; readonly dz: Float32Array;
    readonly k: Float32Array;
    readonly lo: Float32Array; readonly hi: Float32Array;
    readonly wlo: Float32Array; readonly whi: Float32Array;
    readonly home: Float32Array;
    readonly ps: Float32Array;
  readonly gates: Gate[] = [];

  constructor(path: Path, hw: number, net: Net | null, lanes: Lanes | null, lead?: [number, number]) {
    this.path = path;
    const raw: number[] = [], rs: number[] = [], rw: number[] = [], rr: (Road | null)[] = [];
    const sp = net ? plans.get(path)?.spans : undefined;
    let k = 0;
    const n0 = Math.max(2, Math.ceil(path.length / STEP) + 1), st = path.length / (n0 - 1) || 1;
    for (let i = 0; i < n0; i++) {
      const s = i * st, q = path.sample(s);
      while (sp && k < sp.length - 1 && s > sp[k].s1) k++;
      raw.push(q.at[0], q.at[1]); rs.push(s); rw.push(q.width || 8); rr.push(sp ? net!.legs[sp[k].leg].road : null);
    }
    if (lead) {
      const d = Math.hypot(raw[0] - lead[0], raw[1] - lead[1]), m = Math.ceil(d / STEP), pre: number[] = [];
      for (let i = 0; i < m; i++) pre.push(lead[0] + ((raw[0] - lead[0]) * i) / m, lead[1] + ((raw[1] - lead[1]) * i) / m);
      raw.unshift(...pre);
      for (let i = 0; i < m; i++) { rs.unshift(0); rw.unshift(6); rr.unshift(null); }
    }
    const m = rs.length, sx = new Float64Array(m), sz = new Float64Array(m);
    for (let i = 0; i < m; i++) { sx[i] = raw[i * 2]; sz[i] = raw[i * 2 + 1]; }
    for (let pass = 0; pass < 10; pass++) for (let i = 1; i < m - 1; i++) {
      sx[i] = sx[i] * 0.5 + (sx[i - 1] + sx[i + 1]) * 0.25; sz[i] = sz[i] * 0.5 + (sz[i - 1] + sz[i + 1]) * 0.25;
    }
    const cum = new Float64Array(m);
    for (let i = 1; i < m; i++) cum[i] = cum[i - 1] + Math.hypot(sx[i] - sx[i - 1], sz[i] - sz[i - 1]);
    this.len = Math.max(cum[m - 1], 0.1);
    const n = (this.n = Math.max(2, Math.ceil(this.len / STEP) + 1)), F = () => new Float32Array(n);
    this.x = F(); this.z = F(); this.dx = F(); this.dz = F(); this.k = F(); this.lo = F(); this.hi = F(); this.home = F(); this.wlo = F(); this.whi = F(); this.ps = F();
    const edge = [0, 0, 0];
    let j = 0;
    for (let i = 0; i < n; i++) {
      const s = (i / (n - 1)) * cum[m - 1];
      while (j < m - 2 && cum[j + 1] < s) j++;
      const t = Math.min(1, (s - cum[j]) / ((cum[j + 1] - cum[j]) || 1));
      this.x[i] = sx[j] + (sx[j + 1] - sx[j]) * t; this.z[i] = sz[j] + (sz[j + 1] - sz[j]) * t;
      this.ps[i] = rs[j] + (rs[j + 1] - rs[j]) * t;
      const r = rr[j], w = rw[j], one = !!r?.oneway;
      let ux = raw[j * 2 + 2] - raw[j * 2], uz = raw[j * 2 + 3] - raw[j * 2 + 1];
      const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
      let L: number, R: number, H: number;
      if (lanes && lanes.at(raw[j * 2], raw[j * 2 + 1], ux, uz, edge) && edge[0] + edge[1] > 2.5) { L = edge[0]; R = edge[1]; H = edge[2]; }
      else { const half = Math.min(w / 2, one ? Math.max(1.8, (r?.lanes || 1) * 1.7) : Math.max(3, (r?.lanes || 2) * 1.7)); L = R = half; H = Math.max(half, w / 2); }
      const inset = hw + 0.15;
      this.wlo[i] = Math.min(0, -Math.max(L, H) + inset + 0.2); this.whi[i] = Math.max(0, Math.max(R, H) - inset - 0.2);
      this.lo[i] = Math.min(0, -L + inset); this.hi[i] = Math.max(0, R - inset);
      this.home[i] = Math.min(this.hi[i], one ? Math.max(0, Math.min(R - 1.7, 1.8)) : Math.max(0.8, Math.min(R - 1.7, R / 2 + 0.6)));
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), ux = this.x[b] - this.x[a], uz = this.z[b] - this.z[a], l = Math.hypot(ux, uz);
      this.dx[i] = l > 1e-6 ? ux / l : 0; this.dz[i] = l > 1e-6 ? uz / l : -1;
    }
    const gap = this.len / (n - 1);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
      this.k[i] = Math.atan2(this.dx[a] * this.dz[b] - this.dz[a] * this.dx[b], this.dx[a] * this.dx[b] + this.dz[a] * this.dz[b]) / ((b - a) * gap);
    }
    for (const arr of [this.lo, this.hi, this.wlo, this.whi, this.home]) {
      for (let i = 1; i < n; i++) arr[i] = Math.max(arr[i - 1] - 0.6, Math.min(arr[i - 1] + 0.6, arr[i]));
      for (let i = n - 2; i >= 0; i--) arr[i] = Math.max(arr[i + 1] - 0.6, Math.min(arr[i + 1] + 0.6, arr[i]));
    }
    if (sp) for (let q = 0; q < sp.length - 1; q++) {
      const a = net!.legs[sp[q].leg], b = net!.legs[sp[q + 1].leg], dot = a.bx * b.ax + a.bz * b.az;
      this.gates.push({ s: this.fromPath(sp[q].s1), node: a.gate?.node ?? '', road: a.gate?.road ?? a.road, turn: dot > 0.7 ? 0 : Math.sign(a.bx * b.az - a.bz * b.ax) });
    }
  }

  get gap() { return this.len / (this.n - 1); }
  i(s: number) { const i = Math.round((s / this.len) * (this.n - 1)); return i < 0 ? 0 : i >= this.n ? this.n - 1 : i; }
  toPath(s: number) { return this.ps[this.i(s)]; }
  fromPath(p: number) {
    let lo = 0, hi = this.n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.ps[m] <= p) lo = m; else hi = m; }
    return lo * this.gap;
  }

  at(s: number, o: number, out: Pose) {
    const u = Math.max(0, Math.min(this.n - 1.0001, (s / this.len) * (this.n - 1))), i = Math.floor(u), t = u - i;
    let dx = this.dx[i] + (this.dx[i + 1] - this.dx[i]) * t, dz = this.dz[i] + (this.dz[i + 1] - this.dz[i]) * t;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const over = s < 0 ? s : s > this.len ? s - this.len : 0;
    out.x = this.x[i] + (this.x[i + 1] - this.x[i]) * t + dx * over - dz * o;
    out.z = this.z[i] + (this.z[i + 1] - this.z[i]) * t + dz * over + dx * o;
    out.dx = dx; out.dz = dz;
    return out;
  }

  project(x: number, z: number, from: number, to: number, out: Proj) {
    const g = this.gap, a = this.i(from), b = Math.min(this.n - 2, this.i(to));
    let best = Infinity;
    out.s = Math.max(0, Math.min(this.len, from)); out.o = 0; out.d = Infinity;
    for (let i = Math.min(a, b); i <= b; i++) {
      const ex = this.x[i + 1] - this.x[i], ez = this.z[i + 1] - this.z[i], l2 = ex * ex + ez * ez || 1e-9;
      let t = ((x - this.x[i]) * ex + (z - this.z[i]) * ez) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const rx = x - (this.x[i] + ex * t), rz = z - (this.z[i] + ez * t), d2 = rx * rx + rz * rz;
      if (d2 < best) { best = d2; out.s = (i + t) * g; out.o = (rz * ex - rx * ez) / Math.sqrt(l2); }
    }
    out.d = Math.sqrt(best);
    return out;
  }

  clearAhead(s: number, max = 200) {
    for (let i = this.i(s); i < this.n; i++) {
      const d = i * this.gap - s;
      if (d > max) return max;
      if (Math.abs(this.k[i]) > 0.025) return Math.max(0, d);
    }
    return Math.max(0, Math.min(max, this.len - s));
  }
}
