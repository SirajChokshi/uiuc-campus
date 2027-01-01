import type { LiveFire, LivePatch } from '../layer.ts';

export const PATCHES = 96;
const MOST = 7, TONGUES = 18;
const JOIN = 0.8;
const ALONG = [0.45, 0.18, 0.75, 0.31, 0.6, 0.86, 0.07, 0.52, 0.95], ACROSS = [0.05, -0.4, 0.3, 0.4, -0.4, -0.1, 0.3, 0.35, 0.15], UNEVEN = [1, 0.75, 0.86, 0.7, 0.92, 0.78, 0.75, 0.7, 0.64];
const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (v: number) => { const s = Math.sin(v * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const joins = (p: LivePatch) => p.shape === 'area' || p.shape === 'seam' || p.shape === 'opening';
const reachOf = (p: LivePatch) => Math.max(p.width, p.shape === 'opening' ? 0 : p.length) * 0.5;
const topOf = (p: LivePatch) => p.y + (p.shape === 'opening' ? p.length * 0.5 : 0);

export const partOf = (p: LivePatch) => (p.spec as { part?: string }).part ?? '';

export const isLow = (part: string) => part === 'arch' || part === 'tank' || part === 'pool';
export const staysLow = (p: LivePatch) => isLow(partOf(p)) || (partOf(p) === 'seam' && !!(p.spec as { low?: boolean }).low);
const riseOf = (p: LivePatch) => (p.spec as { above?: number }).above ?? 0;

export class BodyState {
  join = new Float32Array(PATCHES * 4);
  tongue = new Float32Array(TONGUES * 8);
  fresh = true;
}

export class Bodies {
  readonly of = new Int8Array(PATCHES);
  readonly from = new Int8Array(PATCHES);
  readonly to = new Int8Array(PATCHES);
  readonly edge = new Float32Array(PATCHES);
  readonly lip = new Float32Array(PATCHES);
  readonly inward = new Float32Array(PATCHES);
  readonly x = new Float32Array(TONGUES);
  readonly y = new Float32Array(TONGUES);
  readonly z = new Float32Array(TONGUES);
  readonly h = new Float32Array(TONGUES);
  readonly wide = new Float32Array(TONGUES);
  readonly heat = new Float32Array(TONGUES);
  readonly ix = new Float32Array(TONGUES);
  readonly iz = new Float32Array(TONGUES);
  readonly seed = new Float32Array(TONGUES);
  readonly lead = new Uint8Array(TONGUES);
  count = 0;
  rx = 1; rz = 0; bx = 0; bz = 1;
  private group = new Int16Array(PATCHES);
  private used = new Uint8Array(TONGUES);
  private vehicle = false;
  private bike = false;
  car = false;
  heavy = false;
  private hatches = false;
  wall = false;
  private crown = -1e5;
  private rx0 = 0; private ry0 = 0; private rz0 = 0;

  find(f: LiveFire, s: BodyState, phase: number, dt: number) {
    const P = f.patches, n = Math.min(P.length, PATCHES), G = this.group;
    this.count = 0;
    this.of.fill(-1);
    this.used.fill(0);
    if (!n) return;
    const p0 = P[0], turn = p0.spec.yaw ?? 0, c = Math.cos(turn), m = Math.sin(turn), l = Math.hypot(1, p0.spec.slope ?? 0);
    const rx = p0.rx * c + p0.bx * l * m, rz = p0.rz * c + p0.bz * l * m, k = Math.hypot(rx, rz);
    if (k > 0.2) { this.rx = rx / k; this.rz = rz / k; } else { this.rx = 1; this.rz = 0; }
    this.bx = -this.rz; this.bz = this.rx;
    this.vehicle = f.fuel === 'vehicle' || f.fuel === 'battery' || partOf(p0) !== '';
    this.bike = P.some((p) => partOf(p) === 'engine' || partOf(p) === 'tyre' || partOf(p) === 'saddle');
    this.car = this.vehicle && !this.bike && (f.spec.height ?? 1) <= 1.1 && P.some((p) => partOf(p) === 'bay' || partOf(p) === 'seam');
    this.heavy = this.vehicle && !this.bike && !this.car && (f.spec.height ?? 1) > 1.1;
    this.wall = !this.vehicle && P.some((p) => p.shape === 'opening');
    this.hatches = this.heavy && P.some((p) => partOf(p) === 'roof');
    this.crown = -1e5;
    const tall = (f.spec.owner as { size?: { y?: number } } | undefined)?.size?.y;
    if (this.heavy && tall !== undefined && Number.isFinite(tall)) this.crown = f.floor + Math.min(4.5, tall);
    for (let i = 0; i < n; i++) {
      const p = P[i];
      G[i] = joins(p) && f.fuel !== 'candle' && p.heat > 0.005 && p.caught > 0 && p.height > 0.005 ? i : -1;
      this.edge[i] = -1e5; this.lip[i] = 0; this.inward[i] = 0;
      if (p.shape === 'opening') this.over(P, i, n);
    }
    const join = JOIN * (1 - 0.6 * f.douse) * (this.heavy ? 1.5 : 1);
    for (let i = 0; i < n; i++) {
      if (G[i] < 0) continue;
      for (let j = i + 1; j < n; j++) {
        if (G[j] < 0 || G[i] === G[j]) continue;
        const a = P[i], b = P[j];
        if (Math.abs(topOf(a) - topOf(b)) > (this.heavy ? 3 : this.vehicle ? 2 : 1.2) || Math.hypot(a.x - b.x, a.z - b.z) > join + reachOf(a) + reachOf(b)) continue;
        if (!this.vehicle && (a.shape === 'opening') !== (b.shape === 'opening') && Math.hypot(a.x - b.x, a.z - b.z) > 1) continue;
        if (!this.vehicle && a.shape === 'opening' && b.shape === 'opening' && a.ox * b.ox + a.oz * b.oz < 0.7) continue;
        const from = Math.max(G[i], G[j]), to = Math.min(G[i], G[j]);
        for (let q = 0; q < n; q++) if (G[q] === from) G[q] = to;
      }
    }
    const e = s.fresh ? 1 : 1 - Math.exp(-dt * 3);
    for (let i = 0; i < n; i++) if (G[i] === i) this.lay(f, s, i, n, e);
    const T = s.tongue;
    for (let t = 0; t < TONGUES; t++) {
      const o = t * 8;
      if (!this.used[t]) T[o + 5] *= 1 - e;
      if (T[o + 5] < 0.01 && !this.used[t]) { T[o + 5] = 0; this.heat[t] = 0; continue; }
      const seed = hash(f.seed * 40 + t * 3.7);
      const beat = 1 + 0.1 * Math.sin(phase * (5 + seed * 3) + seed * 6.28) + 0.06 * Math.sin(phase * (10 + seed * 4) + seed * 20);
      this.x[t] = p0.x + this.rx * T[o] + this.bx * T[o + 2];
      this.y[t] = p0.y + T[o + 1];
      this.z[t] = p0.z + this.rz * T[o] + this.bz * T[o + 2];
      this.h[t] = T[o + 3] * beat;
      this.wide[t] = T[o + 4];
      this.heat[t] = T[o + 5];
      const sway = Math.sin(phase * 4.1 + seed * 30) * 0.08 * this.h[t];
      this.ix[t] = this.rx * T[o + 6] + this.bx * T[o + 7] + Math.cos(seed * 9) * sway;
      this.iz[t] = this.rz * T[o + 6] + this.bz * T[o + 7] + Math.sin(seed * 9) * sway;
      this.seed[t] = seed;
      this.count = t + 1;
    }
    const J = s.join;
    for (let i = 0; i < n; i++) {
      const o = i * 4, t = this.of[i], p = P[i];
      if (t >= 0) {
        const dx = this.x[t] - p.x, dz = this.z[t] - p.z, u = dx * this.rx + dz * this.rz, v = dx * this.bx + dz * this.bz;
        const top = this.y[t] + this.h[t] - p.y, q = J[o + 3] < 0.01 ? 1 : e;
        J[o] += (u - J[o]) * q; J[o + 1] += (top - J[o + 1]) * q; J[o + 2] += (v - J[o + 2]) * q;
      }
      J[o + 3] += ((t >= 0 ? 1 : 0) - J[o + 3]) * e;
    }
    s.fresh = false;
  }

  near(i: number, x: number, z: number) {
    let best = this.of[i], bd = 1e9;
    for (let t = this.from[i]; t < this.to[i]; t++) {
      const d = Math.hypot(x - this.x[t], z - this.z[t]) + (1 - clamp01(this.heat[t] * 3)) * 1.2;
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  private over(P: LivePatch[], i: number, n: number) {
    const p = P[i], flat = Math.hypot(p.ox, p.oz);
    if (flat < 0.2) return;
    const ox = p.ox / flat, oz = p.oz / flat, top = topOf(p), part = partOf(p);
    if (this.heavy && staysLow(p) && part !== 'pool') { this.edge[i] = top + 0.2; this.lip[i] = 0; this.inward[i] = 0.1; return; }
    const above = riseOf(p);
    if (this.heavy && above > 0) { this.edge[i] = Math.max(top, p.y + above); this.lip[i] = 0.05; this.inward[i] = 0.8; return; }
    let best = 1e9, at = -1, inside = 0;
    for (let j = 0; j < n; j++) {
      const q = P[j];
      if (q.shape !== 'area' || partOf(q) === 'pool' || partOf(q) === 'cabin' || partOf(q) === 'spill' || q.y < top - 0.3 || q.y > top + (this.vehicle ? 2.5 : 1.2)) continue;
      if (part === 'window' && partOf(q) !== 'roof') continue;
      if (this.wall) break;
      const dx = q.x - p.x, dz = q.z - p.z, d = -(dx * ox + dz * oz);
      if (d < 0.05 || d > 1.8) continue;
      const along = Math.abs(dz * ox - dx * oz) - 0.5 * (Math.abs(q.rz * ox - q.rx * oz) * q.width + Math.abs(q.bz * ox - q.bx * oz) * q.length);
      if (along > 0.6) continue;
      const score = d + Math.max(0, along) * 2;
      if (score < best) { best = score; at = j; inside = d; }
    }
    if (at >= 0) {
      const q = P[at], half = 0.5 * (Math.abs(q.rx * ox + q.rz * oz) * q.width + Math.abs(q.bx * ox + q.bz * oz) * q.length);
      this.edge[i] = Math.max(top + 0.06, q.y + 0.12);
      this.lip[i] = Math.max(0, Math.min(0.6, inside - half - 0.1));
      this.inward[i] = Math.min(1.1, inside);
    } else if (this.vehicle && !this.bike) {
      const gap = this.heavy ? 0.6 : 0.2;
      let mid = 0.7, roof = top + (this.heavy && part === 'window' ? gap : 0), opposite = false;
      for (let j = 0; j < n; j++) {
        const q = P[j];
        if (j === i || q.shape !== 'opening' || partOf(q) !== 'window') continue;
        const dx = q.x - p.x, dz = q.z - p.z, k = -(dx * ox + dz * oz), face = q.ox * ox + q.oz * oz;
        if (part !== 'window' && Math.hypot(dx, dz) < 4) roof = Math.max(roof, topOf(q) + gap);
        if (opposite || face > 0.3 || k < 0.2 || k > 3) continue;
        if (face < -0.7) { mid = k / 2; opposite = true; } else mid = k;
      }
      this.edge[i] = Math.max(roof, Math.min(this.crown, roof + 1)) + (part === 'arch' ? 0.2 : 0.12);
      this.lip[i] = 0.1;
      this.inward[i] = Math.min(1.2, mid);
    }
  }

  private lay(f: LiveFire, s: BodyState, g: number, n: number, e: number) {
    const P = f.patches, G = this.group;
    let members = 0, w = 0, tall = 0, heat = 0, cabin = 0, bay = 0, panes = 0;
    let lo = 1e5, hi = -1e5, vlo = 1e5, vhi = -1e5, holds = false;
    for (let i = g; i < n; i++) if (G[i] === g && this.holds(P[i])) holds = true;
    for (let i = g; i < n; i++) {
      if (G[i] !== g) continue;
      const p = P[i], k = p.heat * (0.3 + p.width * p.length), part = partOf(p);
      w += k; members++;
      tall = Math.max(tall, p.height); heat = Math.max(heat, p.heat);
      if (part === 'window' || part === 'roof' || (!part && p.shape === 'opening')) cabin += p.caught;
      else if (p.shape === 'area') bay = Math.max(bay, p.caught);
      if (part === 'cabin' || holds && !this.holds(p)) continue;
      if (this.heavy && p.caught < 0.15 && i !== g) continue;
      const u = p.x * this.bx + p.z * this.bz, v = p.x * this.rx + p.z * this.rz;
      const eu = 0.4 * (Math.abs(p.rx * this.bx + p.rz * this.bz) * p.width + Math.abs(p.bx * this.bx + p.bz * this.bz) * (p.shape === 'opening' ? 0 : p.length));
      const ev = 0.4 * (Math.abs(p.rx * this.rx + p.rz * this.rz) * p.width + Math.abs(p.bx * this.rx + p.bz * this.rz) * (p.shape === 'opening' ? 0 : p.length));
      const grow = 0.5 + 0.5 * p.caught;
      lo = Math.min(lo, u - eu * grow); hi = Math.max(hi, u + eu * grow);
      vlo = Math.min(vlo, v - ev * grow); vhi = Math.max(vhi, v + ev * grow);
    }
    for (let i = 0; i < n; i++) if (partOf(P[i]) === 'window' || (!partOf(P[i]) && G[i] === g && P[i].shape === 'opening')) panes++;
    cabin = clamp01(cabin / Math.max(1, Math.min(panes, 3)));
    if (hi < lo) return;
    if ((members < 2 && !(this.vehicle && (P[g].shape === 'area' && P[g].width * P[g].length > 0.3 || this.heavy && P[g].shape === 'opening'))) || w <= 0 || this.count + MOST > TONGUES) return;
    const turned = vhi - vlo > hi - lo + 0.4;
    const ax = turned ? this.rx : this.bx, az = turned ? this.rz : this.bz, sx = turned ? this.bx : this.rx, sz = turned ? this.bz : this.rz;
    const a0 = turned ? vlo : lo, span = turned ? vhi - vlo : hi - lo, s0 = turned ? (lo + hi) / 2 : (vlo + vhi) / 2, side = (turned ? hi - lo : vhi - vlo) / 2;
    const many = this.heavy ? 3 + 2 * clamp01((span - 1.5) / 8) : 3 + 3 * clamp01((span - 0.5) / 2.5), count = Math.ceil(many - 0.01);
    const size = (f.spec.height ?? 1) * Math.sqrt(f.look.height / 1.7);
    let height: number;
    if (this.vehicle) {
      const long = smooth(5, 9, span), heavy = smooth(0.1, 0.3, (f.spec.height ?? 1) - 1);
      height = (this.bike ? 1 + 0.8 * smooth(0.3, 1.2, span) : 1.05 + (this.heavy ? 0.6 : 0) * (1 - cabin) * (1 - bay) + 1.05 * bay * (1 - cabin) + 1.25 * cabin + 1.2 * Math.max(long, heavy) * cabin) * size * (0.6 + 0.4 * smooth(0.1, 0.9, heat));
      height *= (1 + f.surge * 0.05) * (1 - f.douse * 0.5) * Math.min(1, heat * 6);
    } else height = tall * 0.9 * (1 - f.douse * 0.45);
    const first = this.count;
    let mx = 0, mz = 0;
    const T = s.tongue, p0 = P[0];
    for (let t = 0; t < count; t++) {
      const seed = hash(f.seed * 40 + (first + t) * 3.7), u = a0 + span * (ALONG[t] + (seed - 0.5) * (this.heavy ? 0.15 : 0.05)), v = s0 + side * ACROSS[t];
      const x = ax * u + sx * v, z = az * u + sz * v;
      let best = g, bd = 1e9, h = 0, sum = 0;
      for (let i = 0; i < n; i++) {
        const p = P[i], lit = G[i] === g;
        const d = Math.hypot(p.x - x, p.z - z);
        if (lit) { const q = p.heat / (0.3 + d); h += p.heat * q; sum += q; }
        if (!lit || partOf(p) === 'cabin' || holds && !this.holds(p)) continue;
        this.stand(p, i, x, z);
        const fed = !this.car && p.shape === 'opening' && (partOf(p) === 'window' || this.heavy || this.wall);
        const near = Math.hypot(this.rx0 - x, this.rz0 - z) - (p.shape === 'area' || fed ? 0.2 : 0) - p.heat * 0.2 + d * 0.05 + (p.shape === 'opening' && !fed ? 3 : 0)
          + (this.car && partOf(p) === 'window' || this.heavy ? (1 - p.caught) * 2 : 0) + (this.heavy && (partOf(p) === 'pool' || partOf(p) === 'arch' || partOf(p) === 'tank') ? 3 : 0) + (this.wall && p.shape === 'area' ? 0.5 : 0);
        if (near < bd) { bd = near; best = i; }
      }
      const r = P[best];
      this.stand(r, best, x, z);
      const px = this.rx0, py = this.ry0 - (this.heavy && partOf(r) === 'roof' ? 0.15 : 0), pz = this.rz0;
      if (t === 0) { mx = px; mz = pz; }
      const fade = clamp01(many - t);
      let crowded = 1;
      if (this.car || this.heavy) for (let j = 0; j < t; j++) {
        const o = (first + j) * 8, ox = px - p0.x, oz = pz - p0.z;
        crowded = Math.min(crowded, smooth(this.heavy ? 0.2 : 0.05, this.heavy ? 0.6 : 0.2, Math.hypot(ox * this.rx + oz * this.rz - T[o], ox * this.bx + oz * this.bz - T[o + 2])));
      }
      let tallness = height * UNEVEN[t] * (0.75 + 0.25 * fade);
      const roof = this.vehicle && (partOf(r) === 'roof' || (partOf(r) === 'window' && r.shape === 'opening'));
      if (this.heavy) tallness = Math.min(this.hatches ? 3.6 : 2.8, tallness * (this.hatches ? 0.85 + 0.4 * UNEVEN[t] : 0.5 + 0.5 * UNEVEN[t]));
      else if (roof) tallness *= 0.65 + 0.15 * cabin;
      else if (this.vehicle && partOf(r) === 'window') tallness *= 0.5 + 0.4 * r.caught;
      const dx = mx - px, dz = mz - pz, d = Math.hypot(dx, dz), lean = Math.min(this.wall || this.car ? 0.2 : 0.5, (tallness * (this.wall || this.car ? 0.15 : this.heavy ? 0.25 : 0.4)) / Math.max(0.01, d));
      const o = (first + t) * 8, q = T[o + 5] < 0.01 ? 1 : e;
      const lx = px - p0.x, lz = pz - p0.z;
      let wide = Math.min(2.2, 0.5 + (span / many) * 0.7 + side * 0.25, this.vehicle && !this.bike ? 2.2 : height * 0.9 + 0.1) * (0.75 + 0.45 * seed) * (roof ? 0.75 : 1);
      if (this.heavy) wide = Math.min(2.4, Math.max(1.6, wide * 1.3) * (0.9 + 0.3 * seed));
      if (this.car && r.shape === 'seam') wide = Math.min(wide, 0.65);
      if (this.car && r.shape === 'area') wide = Math.min(wide, Math.max(0.6, Math.min(r.width, r.length) * 1.15));
      this.lead[first + t] = t === 0 ? 1 : 0;
      T[o] += (lx * this.rx + lz * this.rz - T[o]) * q;
      T[o + 1] += (py - p0.y - T[o + 1]) * q;
      T[o + 2] += (lx * this.bx + lz * this.bz - T[o + 2]) * q;
      T[o + 3] += (tallness - T[o + 3]) * q;
      T[o + 4] += (wide - T[o + 4]) * q;
      T[o + 5] += ((h / sum) * fade * crowded - T[o + 5]) * q;
      T[o + 6] += ((dx * this.rx + dz * this.rz) * lean - T[o + 6]) * q;
      T[o + 7] += ((dx * this.bx + dz * this.bz) * lean - T[o + 7]) * q;
      this.used[first + t] = 1;
    }
    this.count += count;
    for (let i = g; i < n; i++) {
      if (G[i] !== g) continue;
      const p = P[i], dx = p.x - p0.x, dz = p.z - p0.z, u = dx * this.rx + dz * this.rz, v = dx * this.bx + dz * this.bz;
      let best = first, bd = 1e9;
      for (let t = 0; t < count; t++) {
        const o = (first + t) * 8, d = Math.hypot(u - T[o], v - T[o + 2]) + (1 - clamp01(many - t)) * 1.5 + (1 - clamp01(T[o + 5] * 5)) * 1.5;
        if (d < bd) { bd = d; best = first + t; }
      }
      this.of[i] = best; this.from[i] = first; this.to[i] = first + count;
    }
  }

  private holds(p: LivePatch) {
    const part = partOf(p);
    return part !== 'cabin' && !(this.heavy && staysLow(p)) && !(this.hatches && part === 'window' && !(riseOf(p) > 0));
  }

  private stand(r: LivePatch, i: number, x: number, z: number) {
    const dx = x - r.x, dz = z - r.z;
    if (r.shape === 'opening') {
      const flat = Math.hypot(r.ox, r.oz) || 1, ox = r.ox / flat, oz = r.oz / flat;
      const along = Math.max(-0.45 * r.width, Math.min(0.45 * r.width, dz * ox - dx * oz));
      const inn = this.edge[i] > -1e4 ? Math.max(this.heavy ? 0.6 : 0.25, Math.min(this.inward[i] * 1.3, -(dx * ox + dz * oz))) : -0.45;
      this.rx0 = r.x - oz * along - ox * inn; this.rz0 = r.z + ox * along - oz * inn;
      this.ry0 = this.edge[i] > -1e4 ? this.edge[i] - (riseOf(r) > 0 ? 0.15 : 0) : r.y - r.length * 0.2;
      return;
    }
    const k = this.car && r.shape === 'area' ? 0.15 : partOf(r) === 'roof' ? 0.3 : 0.4;
    const a = Math.max(-k * r.width, Math.min(k * r.width, dx * r.rx + dz * r.rz));
    const b = Math.max(-k * r.length, Math.min(k * r.length, dx * r.bx + dz * r.bz));
    this.rx0 = r.x + r.rx * a + r.bx * b; this.ry0 = r.y + r.ry * a + r.by * b; this.rz0 = r.z + r.rz * a + r.bz * b;
  }
}
