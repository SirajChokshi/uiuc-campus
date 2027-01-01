import { CELL, LAYER, highest, lowest, span, type Patch } from './built.ts';
import { EASE, FIT, side } from './fit.ts';

type Arr = ArrayLike<number>;
export interface HullMesh { pos: Arr; tint?: Arr; card?: Arr; idx?: Arr }

export interface Form { base: number; span: number; vary: number }

const SECT = 16, BANDS = 14, RINGS = 4, TURN = (Math.PI * 2) / SECT;
const LEAF = 0.85;

export interface Hull { top: number; reach: number; foot: number; stem: number; pts: Float32Array; form?: Form }

export function hullOf(list: HullMesh[], form?: Form): Hull {
  const seen = new Set<Arr>(), meshes = list.filter((m) => m.pos.length && !seen.has(m.pos) && !!seen.add(m.pos));
  let top = 0.5, reach = 0.3;
  for (const { pos: P } of meshes) for (let i = 0; i < P.length; i += 3) { if (P[i + 1] > top) top = P[i + 1]; const r = Math.sqrt(P[i] * P[i] + P[i + 2] * P[i + 2]); if (r > reach) reach = r; }
  const cells = SECT * BANDS, cols = SECT * RINGS;
  const far = new Float32Array(cells).fill(-1), lo = new Float32Array(cols).fill(1e9), hi = new Float32Array(cols).fill(-1e9);
  const F = new Float32Array(cells * 3), W = new Float32Array(cols * 3), U = new Float32Array(cols * 3);
  let foot = Infinity, stem = 0;
  const put = (x: number, y: number, z: number, leaf: boolean) => {
    const r = Math.sqrt(x * x + z * z);
    if (leaf && y < foot) foot = y;
    if (!leaf && y > 0.3 && y < Math.min(1.5, top * 0.2) && r > stem && r < top * 0.08) stem = r;
    const s = Math.min(SECT - 1, Math.floor(((Math.atan2(z, x) + Math.PI) / TURN)));
    const c = Math.max(0, Math.min(BANDS - 1, Math.floor((y / top) * BANDS))) * SECT + s;
    if (r > far[c]) { far[c] = r; F[c * 3] = x; F[c * 3 + 1] = y; F[c * 3 + 2] = z; }
    const k = Math.min(RINGS - 1, Math.floor((r / reach) * RINGS)) * SECT + s;
    if (k < SECT && !leaf) return;
    if (y < lo[k]) { lo[k] = y; W[k * 3] = x; W[k * 3 + 1] = y; W[k * 3 + 2] = z; }
    if (y > hi[k]) { hi[k] = y; U[k * 3] = x; U[k * 3 + 1] = y; U[k * 3 + 2] = z; }
  };
  for (const m of meshes) {
    const P = m.pos, T = m.tint, C = m.card, n = P.length / 3, step = n > 40000 ? Math.ceil(n / 40000) : 1;
    for (let i = 0; i < n; i += step) {
      const leaf = !T || T[i * 4 + 3] > 0, k = leaf && C ? 1 - LEAF : 0;
      put(P[i * 3] - (k ? C![i * 4] * k : 0), P[i * 3 + 1] - (k ? C![i * 4 + 1] * k : 0), P[i * 3 + 2] - (k ? C![i * 4 + 2] * k : 0), leaf);
    }
    const I = m.idx;
    if (I && n < 60000) for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], leaf = !T || T[a * 4 + 3] > 0;
      if (leaf && C) continue;
      const dx = P[b * 3] - P[a * 3], dy = P[b * 3 + 1] - P[a * 3 + 1], dz = P[b * 3 + 2] - P[a * 3 + 2], q = Math.min(6, Math.floor(Math.sqrt(dx * dx + dy * dy + dz * dz) / (top / BANDS)));
      for (let k = 1; k <= q; k++) { const f = k / (q + 1); put(P[a * 3] + dx * f, P[a * 3 + 1] + dy * f, P[a * 3 + 2] + dz * f, leaf); }
    }
  }
  const out: number[] = [];
  for (let c = 0; c < cells; c++) if (far[c] >= 0) out.push(F[c * 3], F[c * 3 + 1], F[c * 3 + 2]);
  for (let c = 0; c < cols; c++) { if (lo[c] < 1e9) out.push(W[c * 3], W[c * 3 + 1], W[c * 3 + 2]); if (hi[c] > -1e9 && hi[c] > lo[c]) out.push(U[c * 3], U[c * 3 + 1], U[c * 3 + 2]); }
  return { top, reach, foot: Number.isFinite(foot) ? Math.max(0, foot) : top * 0.3, stem: stem || top * 0.02, pts: Float32Array.from(out), form };
}

export interface Pose { x: number; y: number; z: number; yaw: number; wide: number; tall: number; seed: number; bend: readonly [number, number, number] }

export const raised = (m: readonly [number, number, number], h: number) => (h <= 0 ? h : h < m[0] ? (h * m[1]) / m[0] : m[1] + ((h - m[0]) * (m[2] - m[1])) / (m[2] - m[0]));
const lowered = (m: readonly [number, number, number], h: number) => (h <= 0 ? h : h < m[1] ? (h * m[0]) / m[1] : m[0] + ((h - m[1]) * (m[2] - m[0])) / (m[2] - m[1]));

export function place(h: Hull, p: Pose, x: number, y: number, z: number, out: Float64Array | number[], o = 0) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  let ox = (x * c + z * s) * p.wide, oz = (z * c - x * s) * p.wide;
  const f = h.form;
  if (f && f.vary > 0) {
    const H = Math.max(1, f.span), q = Math.max(0, Math.min(1.2, y / H)), k = q * q * f.vary, ang = p.seed * 6.283, u = 10 / H;
    const g = p.seed * 7.3, reach = H * p.wide * (g - Math.floor(g)) * 0.045 * k;
    const sw = Math.sin(x * u * 0.5 + y * u * 0.6 + p.seed * 40) * Math.sin(z * u * 0.45 - y * u * 0.4 + p.seed * 23) * 0.24 * k + 1;
    ox = ox * sw + Math.cos(ang) * reach; oz = oz * sw + Math.sin(ang) * reach;
  }
  out[o] = ox; out[o + 1] = raised(p.bend, y * p.tall); out[o + 2] = oz; out[o + 3] = y * p.tall;
}

export const reachOf = (h: Hull, wide: number) => (h.form?.vary ? (h.reach * (1 + 0.2 * h.form.vary) + Math.max(1, h.form.span) * 0.045 * h.form.vary) * wide : h.reach * wide);

export const GAP = 0.25;
export const FLOOR = 1.8;

export interface Fitted {
  keep: number;
  roof: number;
  ax: number; az: number;
  depth: number;
}

const L = 64;
const sector = (x: number, z: number) => Math.min(SECT - 1, Math.floor((Math.atan2(z, x) + Math.PI) / TURN));

export class Shaper {
  private pts = new Float64Array(4 * 1024);
  private n = 0;
  private env = new Float32Array(L * SECT);
  private raw = new Float32Array(L * SECT);
  private obs = new Float32Array(5 * 4096);
  private m = 0;
  private order = new Int32Array(1024);
  private buckets = new Int32Array(258);
  private lim = new Float64Array(4);
  private full = new Float64Array(4);
  private best = new Float64Array(4);
  private tried = new Float64Array(4);

  private lay(h: Hull, p: Pose, P: Patch) {
    const src = h.pts, n = src.length / 3;
    if (this.pts.length < n * 4) this.pts = new Float64Array(n * 8);
    this.n = n;
    const E = this.raw.fill(0), off = p.y - P.y0;
    let R = 0;
    for (let i = 0; i < n; i++) {
      place(h, p, src[i * 3], src[i * 3 + 1], src[i * 3 + 2], this.pts, i * 4);
      const x = this.pts[i * 4], y = this.pts[i * 4 + 1], z = this.pts[i * 4 + 2], r = Math.sqrt(x * x + z * z);
      if (r > R) R = r;
      const l = Math.max(0, Math.min(L - 1, Math.floor((y + off) / LAYER))), k = l * SECT + sector(x, z);
      if (r > E[k]) E[k] = r;
    }
    const gapL = Math.max(1, Math.ceil((h.top * p.tall) / BANDS / LAYER / 2)), O = this.env.fill(0);
    for (let l = 0; l < L; l++) for (let s = 0; s < SECT; s++) {
      const r = E[l * SECT + s];
      if (!r) continue;
      for (let q = Math.max(0, l - gapL); q <= Math.min(L - 1, l + gapL); q++) {
        const k = q * SECT + s;
        if (r > O[k]) O[k] = r;
        const a = q * SECT + ((s + 1) % SECT), b = q * SECT + ((s + SECT - 1) % SECT);
        if (r * 0.9 > O[a]) O[a] = r * 0.9;
        if (r * 0.9 > O[b]) O[b] = r * 0.9;
      }
    }
    return R;
  }

  fit(h: Hull, p: Pose, P: Patch, core: number, out: Float32Array, o = 0): Fitted {
    out.fill(0, o, o + FIT);
    const res: Fitted = { keep: 1, roof: Infinity, ax: 0, az: 0, depth: 0 };
    if (!P.count) return res;
    const R = this.lay(h, p, P), off = p.y - P.y0, E = this.env, B = P.bits;
    const floor = Math.max(0, Math.ceil((FLOOR + off) / LAYER)), f0 = span(floor, 63, 0), f1 = span(floor, 63, 1);
    const H0 = raised(p.bend, h.top * p.tall);
    let m = 0, near = Infinity, top = -1, wx = 0, wz = 0;
    const inner = Math.max(0.35, core * 0.8);
    if (this.obs.length < P.count * 5) this.obs = new Float32Array(P.count * 10);
    const O = this.obs;
    for (let q = 0; q < P.count; q++) {
      const c = P.list[q], a = (B[c * 2] & f0) >>> 0, b = (B[c * 2 + 1] & f1) >>> 0;
      if (!a && !b) continue;
      const cx = P.x0 + ((c % P.n) + 0.5) * CELL - p.x, cz = P.z0 + (Math.floor(c / P.n) + 0.5) * CELL - p.z, d2 = cx * cx + cz * cz;
      if (d2 > (R + GAP + CELL) ** 2) continue;
      const d = Math.max(0, Math.sqrt(d2) - CELL * 0.5), s = sector(cx, cz), over = Math.sqrt(d2) < inner;
      let l0 = -1, l1 = -1;
      const first = lowest(a, b), last = highest(a, b);
      for (let l = first; l <= last; l++) {
        if (!((l < 32 ? a >>> l : b >>> (l - 32)) & 1)) continue;
        const r = E[l * SECT + s];
        if (over ? l * LAYER - off < 2.4 || l * LAYER - off > H0 : r <= 0 || r + GAP < d) continue;
        if (l0 < 0) l0 = l;
        l1 = l;
        if (r - d > res.depth) res.depth = r - d;
      }
      if (l0 < 0) continue;
      if (over) { res.roof = Math.min(res.roof, l0 * LAYER - off); continue; }
      O[m * 5] = cx; O[m * 5 + 1] = cz; O[m * 5 + 2] = d; O[m * 5 + 3] = l0; O[m * 5 + 4] = l1; m++;
      if (d < near) near = d;
      if (l1 > top) top = l1;
      const w = 1 / (d * d + 1); wx += (cx / (d + 0.3)) * w; wz += (cz / (d + 0.3)) * w;
    }
    this.m = m;
    if (!m) return res;
    const wl = Math.hypot(wx, wz);
    if (wl > 1e-6) { res.ax = -wx / wl; res.az = -wz / wl; }

    const H = h.top * p.tall, over = (top + 1) * LAYER - off + 0.3;
    let ceil = over < H - EASE * 0.6 ? lowered(p.bend, over) : H + 60;
    for (let pass = 0; pass < 3; pass++) {
      const angle = this.solve(ceil);
      if (ceil > H) { this.write(angle, ceil, core, out, o); break; }
      const higher = this.eased(angle, ceil, core, p, P, floor);
      if (higher < 0) { this.write(angle, ceil, core, out, o); break; }
      const next = (higher + 1) * LAYER - off + 0.3;
      ceil = pass < 2 && next < H - EASE * 0.6 ? Math.max(ceil + 0.5, lowered(p.bend, next)) : H + 60;
      if (pass === 2) { this.write(this.solve(ceil), ceil, core, out, o); }
    }
    let keep = 1;
    for (let k = 0; k < 4; k++) if (this.full[k] > 0.3 && this.best[k] < this.full[k]) keep = Math.min(keep, this.best[k] / this.full[k]);
    res.keep = keep;
    return res;
  }

  private write(angle: number, ceil: number, core: number, out: Float32Array, o: number) {
    let worst = 1;
    for (let k = 0; k < 4; k++) if (this.full[k] > 0.3) worst = Math.min(worst, this.best[k] / this.full[k]);
    const all = Math.max(0.8, Math.min(1, 0.6 + worst));
    for (let k = 0; k < 4; k++) {
      const lim = this.best[k], full = this.full[k];
      if (!Number.isFinite(lim)) { if (all < 1 && full - core > 0.05) out[o + k] = (full * (1 - all)) / (full - core); continue; }
      const room = full - core;
      out[o + k] = side(room > 0.05 ? (full - lim) / room : 0, Math.max(lim, 0.1));
    }
    out[o + 4] = Math.cos(angle); out[o + 5] = Math.sin(angle); out[o + 6] = ceil; out[o + 7] = core;
  }

  private eased(angle: number, ceil: number, core: number, p: Pose, P: Patch, floor: number) {
    const c = Math.cos(angle), s = Math.sin(angle), off = p.y - P.y0;
    let hit = -1;
    for (let i = 0; i < this.n; i++) {
      const raw = this.pts[i * 4 + 3];
      if (raw <= ceil) continue;
      const t = Math.min(1, (raw - ceil) / EASE), w = 1 - t * t * (3 - 2 * t), x = this.pts[i * 4], z = this.pts[i * 4 + 2];
      const mv = (d: number, k: number) => {
        const j = d >= 0 ? k : k + 1, lim = this.best[j], full = this.full[j];
        if (!Number.isFinite(lim) || full - core <= 0.05) return d;
        const g = Math.max(0, Math.min(1, (full - lim) / (full - core))), a = Math.abs(d);
        return Math.sign(d) * (Math.min(a, core) + Math.max(a - core, 0) * (1 - g * w));
      };
      const u = mv(x * c + z * s, 0), v = mv(z * c - x * s, 2), y = this.pts[i * 4 + 1];
      const X = p.x + u * c - v * s, Z = p.z + u * s + v * c;
      for (let e = 0; e < 3; e++) {
        const f = e === 0 ? 1 : e === 1 ? 0.75 : 0.5, cell = P.cell(p.x + (X - p.x) * f, p.z + (Z - p.z) * f);
        if (cell < 0) continue;
        const l = Math.floor((y + off) / LAYER), a = P.bits[cell * 2] & span(Math.max(floor, l - 1), Math.min(63, l + 1), 0), b = P.bits[cell * 2 + 1] & span(Math.max(floor, l - 1), Math.min(63, l + 1), 1);
        if (a || b) { hit = Math.max(hit, highest(P.bits[cell * 2], P.bits[cell * 2 + 1])); break; }
      }
    }
    return hit;
  }

  private solve(ceil: number) {
    const O = this.obs;
    const B = this.buckets.fill(0), order = this.order.length >= this.m ? this.order : (this.order = new Int32Array(this.m * 2));
    const slot = (i: number) => Math.min(255, (O[i * 5 + 2] * 4) | 0);
    for (let i = 0; i < this.m; i++) B[slot(i) + 1]++;
    for (let k = 0; k < 256; k++) B[k + 1] += B[k];
    for (let i = 0; i < this.m; i++) order[B[slot(i)]++] = i;
    const ni = order[0], M = this.m;
    const nx = O[ni * 5], nz = O[ni * 5 + 1], face = O[ni * 5 + 2] + 1.5;
    let mx = 0, mz = 0, cnt = 0, sxx = 0, szz = 0, sxz = 0;
    for (let q = 0; q < M; q++) { const i = order[q], x = O[i * 5], z = O[i * 5 + 1]; if (O[i * 5 + 2] > face + 2) break; if ((x - nx) ** 2 + (z - nz) ** 2 < 9) { mx += x; mz += z; cnt++; } }
    mx /= cnt; mz /= cnt;
    for (let q = 0; q < M; q++) { const i = order[q], x = O[i * 5], z = O[i * 5 + 1]; if (O[i * 5 + 2] > face + 2) break; if ((x - nx) ** 2 + (z - nz) ** 2 < 9) { sxx += (x - mx) ** 2; szz += (z - mz) ** 2; sxz += (x - mx) * (z - mz); } }
    const along = 0.5 * Math.atan2(2 * sxz, sxx - szz), toward = Math.atan2(nz, nx);
    const full = this.tried;
    let score = -Infinity, pick = along;
    const tries = [along, toward, 0, Math.PI / 8, Math.PI / 4, (3 * Math.PI) / 8];
    for (let t = 0; t < tries.length; t++) {
      const a = tries[t];
      let dup = false;
      for (let e = 0; e < t; e++) if (Math.abs(Math.sin(2 * (a - tries[e]))) < 0.12) dup = true;
      if (dup) continue;
      const c = Math.cos(a), s = Math.sin(a);
      full.fill(0);
      for (let i = 0; i < this.n; i++) {
        if (this.pts[i * 4 + 3] > ceil) continue;
        const x = this.pts[i * 4], z = this.pts[i * 4 + 2], u = x * c + z * s, v = z * c - x * s;
        if (u > full[0]) full[0] = u; else if (-u > full[1]) full[1] = -u;
        if (v > full[2]) full[2] = v; else if (-v > full[3]) full[3] = -v;
      }
      const lim = this.lim.fill(Infinity), edge = (Math.abs(c) + Math.abs(s)) * CELL * 0.5 + GAP;
      for (let q = 0; q < M; q++) {
        const i = order[q];
        const x = O[i * 5], z = O[i * 5 + 1], u = x * c + z * s, v = z * c - x * s, ku = u >= 0 ? 0 : 1, kv = v >= 0 ? 2 : 3;
        const du = Math.max(0.1, Math.abs(u) - edge), dv = Math.max(0.1, Math.abs(v) - edge);
        if (du >= lim[ku] || dv >= lim[kv]) continue;
        if (du >= full[ku] + 0.4 || dv >= full[kv] + 0.4) continue;
        if (Math.min(1, du / Math.max(full[ku], 0.3)) >= Math.min(1, dv / Math.max(full[kv], 0.3))) lim[ku] = du; else lim[kv] = dv;
      }
      let worst = 1, sum = 0;
      for (let k = 0; k < 4; k++) { const r = Math.min(1, lim[k] / Math.max(full[k], 0.3)); worst = Math.min(worst, r); sum += r; }
      const sc = worst + sum * 0.25;
      if (sc > score) { score = sc; pick = a; this.best.set(lim); this.full.set(full); }
    }
    return pick;
  }
}
