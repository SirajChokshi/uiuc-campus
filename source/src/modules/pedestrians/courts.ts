import type { XZ } from '../../core/data.ts';
import type { Floors } from './floors.ts';
import { Line, Shape, type Sample } from './util.ts';

export interface CourtCut { readonly kind: string; readonly polygon: XZ[]; readonly y: number; readonly top: number; readonly build: string }
export interface CourtSource { readonly list: readonly CourtCut[]; at(x: number, z: number): { cut: CourtCut; y: number } | undefined }

const CELL = 0.5;
const RIM = 8;
const STEP = 0.5;
const HEAD = 1.8, ABOVE = 2.2;
const LAYERS = 4;
const DEEP = 1.5;
const LAP = 0.1;

interface Court { x0: number; z0: number; x1: number; z1: number; lo: number; hi: number; cuts: Set<CourtCut>; done?: Survey }

export class Survey {
  readonly I: number; readonly J: number; readonly W: number; readonly H: number;
  readonly inside: Uint8Array;
  readonly y: Float32Array;
  readonly own: Uint8Array;
  walls: number[] = [];
  constructor(I: number, J: number, W: number, H: number) {
    this.I = I; this.J = J; this.W = W; this.H = H;
    this.inside = new Uint8Array(W * H); this.y = new Float32Array(W * H); this.own = new Uint8Array(W * H);
  }
  cell(x: number, z: number) {
    const i = Math.floor(x / CELL) - this.I, j = Math.floor(z / CELL) - this.J;
    return i < 0 || j < 0 || i >= this.W || j >= this.H ? -1 : i + j * this.W;
  }
  lay(floors: Floors) {
    for (let k = 0; k < this.y.length; k++) if (this.own[k]) floors.set((this.I + (k % this.W) + 0.5) * CELL, (this.J + ((k / this.W) | 0) + 0.5) * CELL, this.y[k]);
  }
  disc() { return [(this.I + this.W / 2) * CELL, (this.J + this.H / 2) * CELL, (Math.max(this.W, this.H) * CELL) / 2]; }
  breaks(line: { len: number; sample(s: number, o: Sample): Sample }) {
    if (!this.walls.length) return false;
    const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 }, n = Math.max(1, Math.ceil(line.len / 0.2));
    let was = -1;
    for (let s = 0; s <= n; s++) {
      line.sample((line.len * s) / n, q);
      const k = this.cell(q.x, q.z);
      if (k >= 0 && was >= 0 && k !== was && (this.inside[k] || this.inside[was]) && Math.abs(this.y[k] - this.y[was]) > STEP) return true;
      was = k;
    }
    return false;
  }
}

export class Courts {
  private list: Court[] = [];
  private src: CourtSource;

  constructor(src: CourtSource) {
    this.src = src;
    for (const c of src.list ?? []) {
      if (c.build !== 'model' || !(c.polygon?.length > 2) || !Number.isFinite(c.y) || !Number.isFinite(c.top)) continue;
      const s = new Shape([c.polygon]);
      let o: Court = { x0: s.x0, z0: s.z0, x1: s.x1, z1: s.z1, lo: c.y, hi: c.top, cuts: new Set([c]) };
      const m = RIM * CELL * 2;
      for (let i = this.list.length - 1; i >= 0; i--) {
        const p = this.list[i];
        if (p.x0 > o.x1 + m || p.x1 < o.x0 - m || p.z0 > o.z1 + m || p.z1 < o.z0 - m) continue;
        for (const k of o.cuts) p.cuts.add(k);
        p.x0 = Math.min(p.x0, o.x0); p.z0 = Math.min(p.z0, o.z0); p.x1 = Math.max(p.x1, o.x1); p.z1 = Math.max(p.z1, o.z1);
        p.lo = Math.min(p.lo, o.lo); p.hi = Math.max(p.hi, o.hi);
        this.list.splice(i, 1); o = p;
      }
      this.list.push(o);
    }
    this.list = this.list.filter((c) => c.hi - c.lo >= DEEP);
  }
  static of(src: CourtSource | undefined) {
    const c = src?.list?.length ? new Courts(src) : undefined;
    return c?.list.length ? c : undefined;
  }

  ground?: (x: number, z: number) => number;

  over(line: Line) {
    const ground = this.ground;
    if (!ground) return false;
    const [x0, z0, x1, z1] = line.box(), near = this.list.filter((c) => c.x0 <= x1 && c.x1 >= x0 && c.z0 <= z1 && c.z1 >= z0);
    if (!near.length) return false;
    const cuts = near.flatMap((c) => [...c.cuts]), ways = cuts.filter((k) => k.kind !== 'pit').map((k) => new Shape([k.polygon]));
    const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 }, n = Math.max(1, Math.ceil(line.len / 0.3));
    line.sample(0, q);
    let y = ground(q.x, q.z), px = q.x, pz = q.z;
    for (let k = 1; k <= n; k++) {
      line.sample((line.len * k) / n, q);
      const g = ground(q.x, q.z);
      if (Math.abs(g - y) > 0.8) {
        const a = this.src.at(px, pz)?.cut, b = this.src.at(q.x, q.z)?.cut;
        if (((a && cuts.includes(a)) || (b && cuts.includes(b))) && !ways.some((s) => s.has(px, pz) || s.has(q.x, q.z))) return true;
      }
      y = g; px = q.x; pz = q.z;
    }
    return false;
  }

  *read(v: ArrayLike<number>, idx: ArrayLike<number>, ox: number, oy: number, oz: number, ground: (x: number, z: number) => number, floors: Floors, segs: number[], shut: (x: number, z: number) => boolean): Generator<void, number[]> {
    const near = this.list.filter((c) => v[0] + ox > c.x0 - 400 && v[0] + ox < c.x1 + 400 && v[2] + oz > c.z0 - 400 && v[2] + oz < c.z1 + 400);
    if (!near.length) return segs;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i + 2 < v.length; i += 3) {
      if (v[i] < x0) x0 = v[i]; if (v[i] > x1) x1 = v[i];
      if (v[i + 2] < z0) z0 = v[i + 2]; if (v[i + 2] > z1) z1 = v[i + 2];
    }
    const hit = near.filter((c) => x0 + ox < c.x1 && x1 + ox > c.x0 && z0 + oz < c.z1 && z1 + oz > c.z0);
    if (!hit.length) return segs;
    const mine: Survey[] = [], found: [Court, Survey][] = [];
    for (const c of hit) {
      if (c.done) continue;
      const s = yield* this.survey(c, v, idx, ox, oy, oz, ground, floors, shut);
      if (s) found.push([c, s]);
    }
    for (const c of hit) c.done?.lay(floors);
    for (const [c, s] of found) { c.done = s; mine.push(s); }
    if (!hit.some((c) => c.done?.walls.length)) return segs;
    const out: number[] = [];
    for (let i = 0; i < segs.length; i += 4) {
      const ax = segs[i], az = segs[i + 1], bx = segs[i + 2], bz = segs[i + 3], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CELL));
      let from = 0;
      const keep = (to: number) => { if (to > from) out.push(ax + ((bx - ax) * from) / n, az + ((bz - az) * from) / n, ax + ((bx - ax) * to) / n, az + ((bz - az) * to) / n); };
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        if (this.walled(ax + (bx - ax) * t, az + (bz - az) * t)) { keep(k); from = k + 1; }
      }
      keep(n);
    }
    for (const s of mine) for (const w of s.walls) out.push(w);
    return out;
  }

  breaks(pts: readonly XZ[]) {
    for (const { done: s } of this.list) {
      if (!s?.walls.length) continue;
      const [cx, cz, r] = s.disc();
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
        if (Math.max(ax, bx) < cx - r || Math.min(ax, bx) > cx + r || Math.max(az, bz) < cz - r || Math.min(az, bz) > cz + r) continue;
        if (s.breaks(new Line([ax, az, bx, bz]))) return true;
      }
    }
    return false;
  }

  private walled(x: number, z: number) {
    for (const c of this.list) {
      const s = c.done;
      if (!s?.walls.length) continue;
      const k = s.cell(x, z);
      if (k >= 0 && (s.inside[k] || s.inside[k - 1] || s.inside[k + 1] || s.inside[k - s.W] || s.inside[k + s.W])) return true;
    }
    return false;
  }

  private *survey(c: Court, v: ArrayLike<number>, idx: ArrayLike<number>, ox: number, oy: number, oz: number, ground: (x: number, z: number) => number, floors: Floors, shut: (x: number, z: number) => boolean): Generator<void, Survey | null> {
    const I = Math.floor(c.x0 / CELL) - RIM, J = Math.floor(c.z0 / CELL) - RIM;
    const W = Math.floor(c.x1 / CELL) + RIM + 1 - I, H = Math.floor(c.z1 / CELL) + RIM + 1 - J, N = W * H;
    if (N > 2e5) return null;
    const S = new Survey(I, J, W, H), { inside, y } = S;
    const X = (i: number) => (I + i + 0.5) * CELL, Z = (j: number) => (J + j + 0.5) * CELL;
    const base = new Float32Array(N), was = new Float32Array(N);
    let count = 0;
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const k = i + j * W, x = X(i), z = Z(j), h = this.src.at(x, z);
        base[k] = ground(x, z); was[k] = Math.max(base[k], floors.at(x, z));
        if (h && c.cuts.has(h.cut)) { inside[k] = 1; count++; }
      }
      if ((j & 7) === 7) yield;
    }
    if (!count) return null;

    const low = c.lo - 0.5, high = c.hi + ABOVE;
    const faces: (number[] | undefined)[] = new Array(N), steep: number[] = [];
    const bx0 = I * CELL, bz0 = J * CELL, bx1 = (I + W) * CELL, bz1 = (J + H) * CELL;
    let work = 0, covered = 0;
    for (let t = 0; t + 2 < idx.length; t += 3) {
      if ((work += 4) > 20000) { work = 0; yield; }
      const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3;
      const ax = v[a] + ox, ay = v[a + 1] + oy, az = v[a + 2] + oz;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[d] - v[a], wy = v[d + 1] - v[a + 1], wz = v[d + 2] - v[a + 2];
      const mx = ax + Math.min(0, ux, wx), Mx = ax + Math.max(0, ux, wx), mz = az + Math.min(0, uz, wz), Mz = az + Math.max(0, uz, wz);
      if (Mx < bx0 || mx > bx1 || Mz < bz0 || mz > bz1 || ay + Math.max(0, uy, wy) < low || ay + Math.min(0, uy, wy) > high + HEAD) continue;
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      if (ny * ny < 0.4 * (nx * nx + ny * ny + nz * nz) || Math.abs(ny) < 1e-6) { steep.push(t); continue; }
      const inv = 1 / (ux * wz - uz * wx);
      const i0 = Math.max(0, Math.ceil(mx / CELL - 0.5) - I), i1 = Math.min(W - 1, Math.floor(Mx / CELL - 0.5) - I);
      const j0 = Math.max(0, Math.ceil(mz / CELL - 0.5) - J), j1 = Math.min(H - 1, Math.floor(Mz / CELL - 0.5) - J);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = X(i) - ax, pz = Z(j) - az, s = (px * wz - pz * wx) * inv, r = (ux * pz - uz * px) * inv;
        if (s < -1e-6 || r < -1e-6 || s + r > 1 + 1e-6) continue;
        const f = ay + uy * s + wy * r, k = i + j * W;
        if (f < low) continue;
        const l = faces[k];
        if (l) l.push(f); else { faces[k] = [f]; if (inside[k]) covered++; }
      }
      work += 20 + Math.max(0, i1 - i0) * Math.max(0, j1 - j0);
    }
    if (covered < count * 0.5) return null;
    yield;

    const L = new Float32Array(N * LAYERS), n = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      const l = faces[k];
      if (!l) continue;
      if ((work += 20 + l.length * 10) > 20000) { work = 0; yield; }
      if (l.length > 1) l.sort((p, q) => p - q);
      for (let m = 0; m < l.length && n[k] < LAYERS; m++) {
        if (m + 1 < l.length && l[m + 1] - l[m] < HEAD) continue;
        if (l[m] > high) break;
        if (inside[k] && l[m] < base[k] - 0.4) continue;
        L[k * LAYERS + n[k]++] = l[m];
      }
    }
    yield;

    const seen = new Uint8Array(N * LAYERS), todo: number[] = [];
    const near = (k: number, h: number, tol: number) => {
      let best = -1, bd = tol;
      for (let m = 0; m < n[k]; m++) { const e = Math.abs(L[k * LAYERS + m] - h); if (e <= bd) { bd = e; best = k * LAYERS + m; } }
      return best;
    };
    const mark = (s: number) => { if (s >= 0 && !seen[s]) { seen[s] = 1; todo.push(s); } };
    for (let k = 0; k < N; k++) {
      if (inside[k]) { if (n[k] === 1) mark(near(k, base[k], 0.3)); }
      else mark(near(k, was[k], 0.3));
    }
    const D = [1, -1, W, -W];
    const edge = (k: number, d: number) => (d === 0 ? k % W === W - 1 : d === 1 ? k % W === 0 : d === 2 ? k + W >= N : k < W);
    while (todo.length) {
      if ((work += 20) > 20000) { work = 0; yield; }
      const s = todo.pop()!, k = (s / LAYERS) | 0;
      for (let d = 0; d < 4; d++) if (!edge(k, d)) mark(near(k + D[d], L[s], STEP));
    }
    yield;

    for (let k = 0; k < N; k++) {
      let h = NaN;
      for (let m = n[k] - 1; m >= 0; m--) if (seen[k * LAYERS + m]) { h = L[k * LAYERS + m]; break; }
      if (inside[k]) {
        if (Number.isNaN(h)) { const s = near(k, base[k], Infinity); h = s < 0 ? base[k] : L[s]; }
        y[k] = Math.max(h, base[k]);
      } else y[k] = h > was[k] + 0.1 ? h : was[k];
    }
    const done = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      if (inside[k] || done[k] || y[k] === was[k]) continue;
      const patch = [k]; done[k] = 1;
      let open = false;
      for (let p = 0; p < patch.length; p++) for (let d = 0; d < 4; d++) {
        const q = patch[p];
        if (edge(q, d)) { open = true; continue; }
        const o = q + D[d];
        if (!inside[o] && !done[o] && y[o] !== was[o]) { done[o] = 1; patch.push(o); }
      }
      if (open) for (const q of patch) y[q] = was[q];
    }
    for (let k = 0; k < N; k++) {
      if ((k & 4095) === 4095) yield;
      let own = !!inside[k] || y[k] !== was[k];
      for (let o = -W; o <= W && !own; o += W) for (let d = -1; d <= 1; d++) if (inside[k + o + d]) own = true;
      if (own) S.own[k] = 1;
    }
    S.lay(floors);
    yield;

    const block = new Uint8Array(N);
    for (let k = 0; k < N; k++) for (let d = 0; d < 4; d += 2) {
      if (edge(k, d)) continue;
      const o = k + D[d];
      if ((inside[k] || inside[o]) && Math.abs(y[k] - y[o]) > STEP) block[k] |= d ? 2 : 1;
    }
    const P = new Float64Array(9), cut: number[] = [];
    for (const t of steep) {
      if ((work += 30) > 20000) { work = 0; yield; }
      for (let m = 0; m < 3; m++) { const q = idx[t + m] * 3; P[m * 3] = v[q] + ox; P[m * 3 + 1] = v[q + 1] + oy; P[m * 3 + 2] = v[q + 2] + oz; }
      const k = S.cell((P[0] + P[3] + P[6]) / 3, (P[2] + P[5] + P[8]) / 3);
      if (k < 0 || !inside[k]) continue;
      let g = Infinity;
      for (let d = -1; d < 4; d++) { const o = d < 0 ? k : k + D[d]; if (inside[o] && y[o] < g) g = y[o]; }
      const h = g + 0.9;
      cut.length = 0;
      for (let m = 0; m < 3; m++) {
        const i = m * 3, j = ((m + 1) % 3) * 3, u = P[i + 1] - h, w = P[j + 1] - h;
        if ((u > 0) === (w > 0)) continue;
        const f = u / (u - w);
        cut.push(P[i] + (P[j] - P[i]) * f, P[i + 2] + (P[j + 2] - P[i + 2]) * f);
      }
      if (cut.length !== 4) continue;
      const len = Math.hypot(cut[2] - cut[0], cut[3] - cut[1]), steps = Math.max(1, Math.ceil(len / 0.25)), alongX = Math.abs(cut[2] - cut[0]) > Math.abs(cut[3] - cut[1]);
      if (len < 0.05) continue;
      for (let m = 0; m < steps; m++) {
        const f = (m + 0.5) / steps, px = cut[0] + (cut[2] - cut[0]) * f, pz = cut[1] + (cut[3] - cut[1]) * f;
        const i = alongX ? Math.floor(px / CELL) - I : Math.round(px / CELL) - I - 1, j = alongX ? Math.round(pz / CELL) - J - 1 : Math.floor(pz / CELL) - J;
        if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) continue;
        const q = i + j * W, o = q + (alongX ? W : 1);
        if (Math.abs(Math.min(y[q], y[o]) - g) < 0.6) block[q] |= alongX ? 2 : 1;
      }
    }
    yield;

    if (!this.leaves(S, block, c, shut)) return S;
    yield;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = i + j * W;
      if (block[k] & 1 && !(j && block[k - W] & 1)) { let e = j; while (e < H && block[i + e * W] & 1) e++; const x = (I + i + 1) * CELL; S.walls.push(x, (J + j) * CELL - LAP, x, (J + e) * CELL + LAP); }
      if (block[k] & 2 && !(i && block[k - 1] & 2)) { let e = i; while (e < W && block[e + j * W] & 2) e++; const z = (J + j + 1) * CELL; S.walls.push((I + i) * CELL - LAP, z, (I + e) * CELL + LAP, z); }
    }
    return S;
  }

  private leaves(S: Survey, block: Uint8Array, c: Court, shut: (x: number, z: number) => boolean) {
    const { W, H, inside, y } = S, N = W * H, X = (k: number) => (S.I + (k % W) + 0.5) * CELL, Z = (k: number) => (S.J + ((k / W) | 0) + 0.5) * CELL;
    const tight = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      if (block[k] & 1) tight[k] = tight[k + 1] = 1;
      if (block[k] & 2) tight[k] = tight[k + W] = 1;
    }
    let start = -1;
    for (let k = 0; k < N; k++) if (inside[k] && !tight[k] && (start < 0 || y[k] < y[start]) && !shut(X(k), Z(k))) start = k;
    if (start < 0) return false;
    const seen = new Uint8Array(N), todo = [start];
    seen[start] = 1;
    while (todo.length) {
      const k = todo.pop()!, i = k % W, j = (k / W) | 0;
      if ((i === 0 || j === 0 || i === W - 1 || j === H - 1) && y[k] > c.lo) return true;
      for (const o of [i < W - 1 ? k + 1 : -1, i ? k - 1 : -1, j < H - 1 ? k + W : -1, j ? k - W : -1]) {
        if (o < 0 || seen[o] || tight[o]) continue;
        seen[o] = 1;
        if (!shut(X(o), Z(o))) todo.push(o);
      }
    }
    return false;
  }
}
