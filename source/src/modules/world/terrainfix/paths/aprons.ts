
import type { CurbPlan } from '../../realism/curbs-plan.ts';
import { lerp } from '../../util.ts';

export const CELL = 0.1, TILE = 32, UNIT = 0.01;
export const GAP = 1, BASE = 64;
export const REACH = 1.0;
const CROWN = 0.2, CURB_W = 0.3;

export type Tile = [number, number, number[]];

export const encode = (lift: number) => Math.max(2, Math.min(255, BASE + Math.round(lift / UNIT)));

export function packTile(i: number, j: number, c: Uint8Array): Tile {
  const r: number[] = [];
  for (let k = 0; k < c.length;) { let n = 1; while (c[k + n] === c[k]) n++; r.push(c[k], n); k += n; }
  return [i, j, r];
}

interface Spot { x: number; z: number; yaw: number; sx: number; sy: number; sz: number }
const NONE: readonly Spot[] = [];
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

export class Aprons {
  private tiles = new Map<number, Uint8Array>();
  private last = -1;
  private cur: Uint8Array | undefined;
  private spots = new Map<number, Spot[]>();
  constructor(list: readonly Tile[]) {
    for (const [i, j, r] of list) {
      const k = key(i, j), c = this.tiles.get(k) ?? new Uint8Array(TILE * TILE);
      let at = 0;
      for (let q = 0; q + 1 < r.length; q += 2) { if (r[q]) c.fill(r[q], at, at + r[q + 1]); at += r[q + 1]; }
      if (at === c.length) this.tiles.set(k, c);
    }
  }
  cover = (x: number, z: number, r: number): readonly Spot[] => {
    const S = CELL * TILE;
    let out: Spot[] | undefined;
    for (let i = Math.floor((x - r) / S); i <= Math.floor((x + r) / S); i++) for (let j = Math.floor((z - r) / S); j <= Math.floor((z + r) / S); j++) {
      const k = key(i, j), c = this.tiles.get(k);
      if (!c) continue;
      let list = this.spots.get(k);
      if (!list) {
        this.spots.set(k, (list = []));
        const B = 4;
        for (let b = 0; b < TILE; b += B) for (let a = 0; a < TILE;) {
          const full = (q: number) => { let n = 0; for (let v = 0; v < B; v++) for (let u = 0; u < B; u++) if (c[(b + v) * TILE + q + u]) n++; return n >= 6; };
          if (!full(a)) { a += B; continue; }
          let e = a + B;
          while (e < TILE && full(e)) e += B;
          list.push({ x: (i * TILE + (a + e) / 2) * CELL, z: (j * TILE + b + B / 2) * CELL, yaw: 0, sx: (e - a) * CELL, sy: 0, sz: B * CELL });
          a = e;
        }
      }
      (out ??= []).push(...list);
    }
    return out ?? NONE;
  };
  at(x: number, z: number) {
    const a = Math.floor(x / CELL), b = Math.floor(z / CELL), i = Math.floor(a / TILE), j = Math.floor(b / TILE), k = key(i, j);
    if (k !== this.last) { this.last = k; this.cur = this.tiles.get(k); }
    return this.cur ? this.cur[(b - j * TILE) * TILE + a - i * TILE] : 0;
  }
  lift(x: number, z: number) { const v = this.at(x, z); return v > GAP ? (v - BASE) * UNIT : NaN; }
  near(x: number, z: number, r: number) {
    const S = CELL * TILE, i0 = Math.floor((x - r) / S), i1 = Math.floor((x + r) / S), j0 = Math.floor((z - r) / S), j1 = Math.floor((z + r) / S);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > this.tiles.size) {
      for (const k of this.tiles.keys()) { const i = Math.floor(k / 8192) - 4096, j = (k % 8192) - 4096; if (i >= i0 && i <= i1 && j >= j0 && j <= j1) return true; }
      return false;
    }
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (this.tiles.has(key(i, j))) return true;
    return false;
  }
}

interface Fill {
  x: number; z: number; mx: number; mz: number; nx: number; nz: number; s: number; y: number;
  cut: number; top: number; cw: number; vw: number; tw: number;
  crown: number; fill: number; fillEnd: number; hard: boolean; layer: number; tint: number;
  open?: unknown; bare?: boolean; over?: unknown; paved?: boolean;
}

export function gapAt(A: Aprons, plan: CurbPlan, x: number, z: number, nx: number, nz: number, from = CROWN, reach = REACH): [number, number] | null {
  for (let o = from; o <= from + reach + 1e-6; o += CELL) {
    const px = x + nx * o, pz = z + nz * o, l = A.lift(px, pz);
    if (l === l) return [o, l];
    if (o > from + 0.05) { const u = plan.under(px, pz); if (u.hard && u.st?.e.cls !== 'walk') return null; }
  }
  return null;
}

const poured = new WeakSet<Fill>();
export const pouredTo = (q: Fill) => poured.has(q);

function pour(A: Aprons, plan: CurbPlan, q: Fill, limit: number) {
  if (q.paved || q.bare || q.cw < 0.02) return false;
  const c = CROWN * (q.cw / CURB_W), hit = gapAt(A, plan, q.x, q.z, q.nx, q.nz, c, limit < 0.9 ? limit : REACH);
  if (!hit) return false;
  const [o, l] = hit, gap = o - c;

  let far = 0.25, end = l;
  if (l <= 0.03) for (let d = 0.1; d <= 0.45; d += CELL) { const m = A.lift(q.x + q.nx * (o + d), q.z + q.nz * (o + d)); if (m !== m) break; far = d; end = m; if (m > 0.03) break; }
  const fill = Math.max(0.15, gap + far);
  poured.add(q);
  if (q.hard && q.fill >= fill) return true;
  q.hard = true; q.crown = c; q.over = undefined;
  q.fill = fill;
  q.fillEnd = Math.min(Math.max(0.012, end - 0.015), q.top - 0.004);
  return true;
}

export function fitAprons<Q extends Fill>(plan: CurbPlan, S: Q[], limit: number, back: (plan: CurbPlan, q: Q, limit: number) => void): Q[] {
  const A = plan.aprons;
  if (!A || S.length < 2) return S;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const q of S) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
  if (!A.near((x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2 + 2)) return S;
  const t = plan.lay.t, on = poured;
  const mark = (q: Q) => { pour(A, plan, q, limit); return q; };
  const mid = (P: Q, R: Q, f: number) => {
    const x = lerp(P.x, R.x, f), z = lerp(P.z, R.z, f), mx = lerp(P.mx, R.mx, f), mz = lerp(P.mz, R.mz, f), l = Math.hypot(mx, mz) || 1;
    const q: Q = { ...P, x, z, mx, mz, nx: mx / l, nz: mz / l, s: lerp(P.s, R.s, f), y: t.at(x, z), cut: lerp(P.cut, R.cut, f), top: lerp(P.top, R.top, f),
      cw: lerp(P.cw, R.cw, f), vw: lerp(P.vw, R.vw, f), tw: lerp(P.tw, R.tw, f), crown: P.cw, fill: 0, fillEnd: 0, hard: false, layer: 0, tint: 0xffffff, open: P.open ?? R.open, over: undefined, paved: undefined };
    back(plan, q, limit);
    return mark(q);
  };
  for (const q of S) mark(q);
  const out: Q[] = [];
  for (let i = 0; i < S.length; i++) {
    const P = S[i], R = S[i + 1];
    out.push(P);
    if (!R || P.bare || R.bare) continue;
    const len = Math.hypot(R.x - P.x, R.z - P.z);
    if (len < 0.4 || !A.near((P.x + R.x) / 2, (P.z + R.z) / 2, len / 2 + 2)) continue;
    const n = Math.ceil(len / 0.5);
    let lo = 0, a = P, last = P, lastF = 0;
    const add = (q: Q, f: number) => { if ((f - lastF) * len > 0.05 && (1 - f) * len > 0.05) { out.push(q); last = q; lastF = f; } };
    for (let k = 1; k <= n; k++) {
      const f = k / n, b = k === n ? R : mid(P, R, f);
      if (on.has(a) !== on.has(b)) {
        let l = lo, h = f, p = a, q = b;
        while ((h - l) * len > 0.12) { const m = (l + h) / 2, c = mid(P, R, m); if (on.has(c) === on.has(p)) { l = m; p = c; } else { h = m; q = c; } }
        add(p, l); add(q, h);
      } else if (k < n && on.has(b) && (Math.abs(b.fill - last.fill) > 0.25 || Math.abs(b.fillEnd - last.fillEnd) > 0.04)) add(b, f);
      lo = f; a = b;
    }
  }
  return out;
}
