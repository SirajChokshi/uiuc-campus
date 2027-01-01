import type { XZ } from '../../../core/data.ts';

const STEP = 0.42, HEAD = 1.7;
export const K = 4;

export function spread(zone: Int16Array, w: number, h: number, reach: number) {
  const n = w * h, queue = new Int32Array(n);
  let head = 0, tail = 0;
  for (let j = 1; j < h - 1; j++) for (let i = 1, k = j * w + 1; i < w - 1; i++, k++) if (zone[k] >= 0 && (zone[k - 1] < 0 || zone[k + 1] < 0 || zone[k - w] < 0 || zone[k + w] < 0)) queue[tail++] = k;
  for (let d = 1; d <= reach && head < tail; d++) {
    for (const end = tail; head < end; head++) {
      const k = queue[head], z = zone[k];
      for (let s = 0; s < 4; s++) {
        const o = s === 0 ? k - 1 : s === 1 ? k + 1 : s === 2 ? k - w : k + w;
        if (zone[o] < 0 && o > w && o < n - w) { const i = o % w; if (i > 0 && i < w - 1) { zone[o] = z; queue[tail++] = o; } }
      }
    }
  }
}

export class Layers {
  readonly w: number; readonly h: number; readonly x0: number; readonly z0: number; readonly cell: number;
  readonly low: number; readonly high: number; readonly ceil: number;
  readonly zone: Int16Array;
  readonly fl: Float32Array; readonly nf: Uint8Array;
  readonly slot: Int32Array; no = new Uint8Array(1024); ob = new Float32Array(1024 * K * 2); private slots = 0;
  done = 0;
  private tri = new Float64Array(12);

  constructor(zone: Int16Array, w: number, h: number, x0: number, z0: number, cell: number, low: number, high: number) {
    const n = w * h;
    this.zone = zone; this.w = w; this.h = h; this.x0 = x0; this.z0 = z0; this.cell = cell; this.low = low; this.high = high; this.ceil = high + HEAD + 0.2;
    this.fl = new Float32Array(n * K); this.nf = new Uint8Array(n); this.slot = new Int32Array(n);
  }

  private floorAt(k: number, y: number) {
    const fl = this.fl, nf = this.nf, o = k * K, n = nf[k];
    for (let q = 0; q < n; q++) if (Math.abs(fl[o + q] - y) < 0.05) { if (y > fl[o + q]) fl[o + q] = y; return; }
    if (n < K) fl[o + nf[k]++] = y;
    else { let q = 0; for (let m = 1; m < K; m++) if (fl[o + m] > fl[o + q]) q = m; if (y < fl[o + q]) fl[o + q] = y; }
  }
  private blockAt(k: number, a: number, c: number) {
    let s = this.slot[k] - 1;
    if (s < 0) {
      s = this.slots++; this.slot[k] = s + 1;
      if (s === this.no.length) { const no = new Uint8Array(s * 2), ob = new Float32Array(s * 4 * K); no.set(this.no); ob.set(this.ob); this.no = no; this.ob = ob; }
    }
    const ob = this.ob, no = this.no, o = s * K * 2, n = no[s];
    for (let q = 0; q < n; q++) {
      const i = o + q * 2;
      if (a <= ob[i + 1] + 0.1 && c >= ob[i] - 0.1) { if (a < ob[i]) ob[i] = a; if (c > ob[i + 1]) ob[i + 1] = c; return; }
    }
    if (n < K) { const i = o + no[s]++ * 2; ob[i] = a; ob[i + 1] = c; } else { const i = o + (K - 1) * 2; ob[i] = Math.min(ob[i], a); ob[i + 1] = Math.max(ob[i + 1], c); }
  }

  mesh(v: ArrayLike<number>, ix: ArrayLike<number>, t: number) {
    const { w, h, x0, z0, cell, low, ceil, zone } = this;
    let done = this.done;
    for (; t + 2 < ix.length; t += 3) {
      if (done > 6000) { this.done = 0; return t; }
      done++;
      const A = ix[t] * 3, B = ix[t + 1] * 3, C = ix[t + 2] * 3;
      const ay = v[A + 1], by = v[B + 1], cy = v[C + 1], ymin = Math.min(ay, by, cy), ymax = Math.max(ay, by, cy);
      if (ymax < low || ymin > ceil) continue;
      const ax = (v[A] - x0) / cell, az = (v[A + 2] - z0) / cell, bx = (v[B] - x0) / cell, bz = (v[B + 2] - z0) / cell, cx = (v[C] - x0) / cell, cz = (v[C + 2] - z0) / cell;
      const ux = (bx - ax) * cell, uy = by - ay, uz = (bz - az) * cell, vx = (cx - ax) * cell, vy = cy - ay, vz = (cz - az) * cell;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-9) continue;
      if (Math.abs(ny) / nl > 0.6) {
        const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)));
        const j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(h - 1, Math.floor(Math.max(az, bz, cz)));
        done += Math.max(0, (j1 - j0 + 1) * (i1 - i0 + 1));
        const pa = bz - cz, pb = cx - bx, qa = cz - az, qb = ax - cx;
        for (let j = j0; j <= j1; j++) {
          const pz = j + 0.5 - cz, pc = pb * pz, qc = qb * pz, row = j * w;
          for (let i = i0; i <= i1; i++) {
            const k = row + i;
            if (zone[k] < 0) continue;
            const px = i + 0.5 - cx, p = (pa * px + pc) / den;
            if (p < -0.02) continue;
            const q = (qa * px + qc) / den, r = 1 - p - q;
            if (q < -0.02 || r < -0.02) continue;
            this.floorAt(k, p * ay + q * by + r * cy);
          }
        }
        continue;
      }
      done += this.steep(ax, ay, az, bx, by, bz, cx, cy, cz);
    }
    this.done = done;
    return t;
  }

  private steep(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) {
    const { w, h, zone } = this, T = this.tri;
    T[0] = ax; T[1] = ay; T[2] = az; T[3] = bx; T[4] = by; T[5] = bz; T[6] = cx; T[7] = cy; T[8] = cz;
    let s0 = 0, s1 = 3, len = -1;
    for (let m = 0, q = 6; m < 9; q = m, m += 3) { const d = Math.hypot(T[m] - T[q], T[m + 2] - T[q + 2]); if (d > len) { len = d; s0 = m; s1 = q; } }
    if (len < 1e-4) return 0;
    const px = T[s0], pz = T[s0 + 2], dx = (T[s1] - px) / len, dz = (T[s1 + 2] - pz) / len;
    for (let m = 0; m < 3; m++) T[9 + m] = (T[m * 3] - px) * dx + (T[m * 3 + 2] - pz) * dz;
    const steps = Math.max(1, Math.ceil(len * 2.5));
    for (let st = 0; st <= steps; st++) {
      const u = (st / steps) * len, i = Math.floor(px + dx * u), j = Math.floor(pz + dz * u);
      if (i < 0 || j < 0 || i >= w || j >= h || zone[j * w + i] < 0) continue;
      let lo = Infinity, hi = -Infinity;
      for (let e = 0; e < 3; e++) {
        const f = e === 2 ? 0 : e + 1, a0 = T[9 + e], a1 = T[9 + f];
        if (u < Math.min(a0, a1) - 1e-6 || u > Math.max(a0, a1) + 1e-6) continue;
        const y0 = T[e * 3 + 1], y1 = T[f * 3 + 1];
        if (Math.abs(a1 - a0) < 1e-6) { lo = Math.min(lo, y0, y1); hi = Math.max(hi, y0, y1); continue; }
        const y = y0 + ((y1 - y0) * (u - a0)) / (a1 - a0);
        if (y < lo) lo = y; if (y > hi) hi = y;
      }
      if (hi >= lo) this.blockAt(j * w + i, lo, hi);
    }
    return steps * 4;
  }

  box(c: ArrayLike<number>, s: ArrayLike<number>, yaw: number) {
    const { w, h, x0, z0, cell, zone } = this;
    const lo = c[1] - s[1] / 2, hi = c[1] + s[1] / 2;
    if (hi < this.low || lo > this.ceil) return;
    const co = Math.cos(yaw), si = Math.sin(yaw), R = Math.hypot(s[0], s[2]) / 2 + cell;
    const hx = Math.max(s[0] / 2, cell * 0.5), hz = Math.max(s[2] / 2, cell * 0.5);
    const i0 = Math.max(0, Math.floor((c[0] - R - x0) / cell)), i1 = Math.min(w - 1, (c[0] + R - x0) / cell);
    for (let j = Math.max(0, Math.floor((c[2] - R - z0) / cell)); j <= Math.min(h - 1, (c[2] + R - z0) / cell); j++) {
      const dz = z0 + (j + 0.5) * cell - c[2];
      for (let i = i0; i <= i1; i++) {
        if (zone[j * w + i] < 0) continue;
        const dx = x0 + (i + 0.5) * cell - c[0];
        if (Math.abs(dx * co - dz * si) <= hx && Math.abs(dx * si + dz * co) <= hz) this.blockAt(j * w + i, lo, hi);
      }
    }
  }

  blocked(k: number, y: number) {
    const fl = this.fl, nf = this.nf, s = this.slot[k] - 1;
    let tall = 0;
    if (s >= 0) { const ob = this.ob, top = y + HEAD, foot = y + STEP + 0.05; for (let i = s * K * 2, end = i + this.no[s] * 2; i < end; i += 2) if (ob[i] < top && ob[i + 1] > foot) tall = Math.max(tall, ob[i + 1] - y); }
    for (let q = 0, n = nf[k], i = k * K; q < n; q++, i++) { const d = fl[i] - y; if (d > STEP + 0.05 && d < HEAD && d > tall) tall = d; }
    return tall;
  }

  pick(k: number, near: number, tol: number) {
    const fl = this.fl, n = this.nf[k];
    let best = NaN, bd = tol;
    for (let q = 0; q < n; q++) {
      const f = fl[k * K + q], d = Math.abs(f - near);
      if (d <= bd && f >= this.low && f <= this.high && !this.blocked(k, f)) { bd = d; best = f; }
    }
    return best;
  }

  kept() { return { slot: this.slot, no: this.no.slice(0, this.slots), ob: this.ob.slice(0, this.slots * K * 2) }; }
}

export class Flood {
  readonly L: Layers;
  readonly y: Float32Array; readonly reach: Uint8Array; readonly block: Uint8Array;
  private queue: Int32Array;
  private head = 0; private tail = 0;
  constructor(L: Layers) {
    const n = L.w * L.h;
    this.L = L; this.y = new Float32Array(n).fill(NaN); this.queue = new Int32Array(n); this.reach = new Uint8Array(n); this.block = new Uint8Array(n);
  }
  private put(k: number, f: number) { this.y[k] = f; this.reach[k] = 1; this.queue[this.tail++] = k; }

  seed(at: XZ, y: number) {
    const { L, reach } = this, { w, h, x0, z0, cell } = L, ci = Math.floor((at[0] - x0) / cell), cj = Math.floor((at[1] - z0) / cell);
    for (let r = 0; r <= Math.ceil(1.2 / cell); r++) for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (i < 1 || j < 1 || i >= w - 1 || j >= h - 1) continue;
      const k = j * w + i;
      if (reach[k]) { if (Math.abs(this.y[k] - y) < 1) return; continue; }
      const f = L.pick(k, y, 0.8);
      if (f === f) { this.put(k, f); return; }
    }
  }

  run() {
    const { L, y, reach, block, queue } = this, { w, zone, fl, nf } = L, n = w * L.h;
    while (this.head < this.tail) {
      const k = queue[this.head++], f = y[k];
      for (let d = 0; d < 4; d++) {
        const o = k + (d === 0 ? 1 : d === 1 ? -1 : d === 2 ? w : -w);
        if (o < w || o >= n - w || reach[o] || zone[o] < 0) continue;
        let g = L.pick(o, f, STEP);
        if (g !== g) { const hit = L.blocked(o, f); if (hit) block[o] = hit > 1.6 ? 1 : 2; continue; }
        for (let q = 0; q < nf[o]; q++) { const u = fl[o * K + q]; if (u > g && u - f <= STEP && !L.blocked(o, u)) g = u; }
        block[o] = 0; this.put(o, g);
      }
      if ((this.head & 1023) === 0) return true;
    }
    return false;
  }
}
