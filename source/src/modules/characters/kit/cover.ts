import type { Layout, Range } from './layout.ts';

const CELL = 0.01;
const OVER = 0.05, THROUGH = 0.03;
const EDGE = 3;
const CLOTH = 1, RIM = 2;

interface Shell { x: number; y: number; z: number; nx: number; ny: number; nz: number; g: Uint8Array }

function shellOf(P: ArrayLike<number>, I: ArrayLike<number>, ranges: Range[]): Shell {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const r of ranges) for (let v = r.v * 3; v < (r.v + r.vn) * 3; v += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[v + c]); hi[c] = Math.max(hi[c], P[v + c]); }
  const pad = EDGE + 1, [nx, ny, nz] = lo.map((l, c) => Math.ceil((hi[c] - l) / CELL) + pad * 2 + 1);
  const S: Shell = { x: lo[0] - pad * CELL, y: lo[1] - pad * CELL, z: lo[2] - pad * CELL, nx, ny, nz, g: new Uint8Array(nx * ny * nz) };
  const at = (x: number, y: number, z: number) => (Math.floor((z - S.z) / CELL) * ny + Math.floor((y - S.y) / CELL)) * nx + Math.floor((x - S.x) / CELL);

  const weld = new Map<number, number>(), joined = new Map<number, number>(), uses = new Map<number, number>();
  const w = (v: number) => {
    let q = joined.get(v);
    if (q !== undefined) return q;
    const k = ((Math.round(P[v * 3] * 2e3) + 8192) * 16384 + Math.round(P[v * 3 + 1] * 2e3) + 8192) * 16384 + Math.round(P[v * 3 + 2] * 2e3) + 8192;
    q = weld.get(k) ?? v; weld.set(k, q); joined.set(v, q);
    return q;
  };
  const use = (a: number, b: number) => { if (a === b) return; const k = a < b ? a * 1048576 + b : b * 1048576 + a; uses.set(k, (uses.get(k) ?? 0) + 1); };
  for (const r of ranges) for (let t = r.i; t < r.i + r.n; t += 3) {
    const i0 = I[t], i1 = I[t + 1], i2 = I[t + 2], w0 = w(i0), w1 = w(i1), w2 = w(i2);
    use(w0, w1); use(w1, w2); use(w2, w0);
    const a = i0 * 3, b = i1 * 3, c = i2 * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const long = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, (vx - ux) ** 2 + (vy - uy) ** 2 + (vz - uz) ** 2));
    const s = Math.min(40, Math.max(1, Math.ceil(long / (CELL * 0.7))));
    for (let i = 0; i <= s; i++) for (let j = 0; j <= s - i; j++) {
      const p = i / s, q = j / s;
      S.g[at(P[a] + ux * p + vx * q, P[a + 1] + uy * p + vy * q, P[a + 2] + uz * p + vz * q)] = CLOTH;
    }
  }
  const rim = new Set<number>();
  for (const [k, n] of uses) {
    if (n !== 1) continue;
    const a = Math.floor(k / 1048576) * 3, b = (k % 1048576) * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2];
    const s = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy + dz * dz) / CELL));
    for (let i = 0; i <= s; i++) rim.add(at(P[a] + (dx * i) / s, P[a + 1] + (dy * i) / s, P[a + 2] + (dz * i) / s));
  }
  const near: number[] = [];
  for (let k = -EDGE; k <= EDGE; k++) for (let j = -EDGE; j <= EDGE; j++) for (let i = -EDGE; i <= EDGE; i++) if (i * i + j * j + k * k <= EDGE * EDGE + 1) near.push((k * ny + j) * nx + i);
  for (const o of rim) for (const d of near) if (S.g[o + d]) S.g[o + d] = RIM;
  return S;
}

function hidden(S: Shell, x: number, y: number, z: number, nx: number, ny: number, nz: number) {
  let found = 0;
  for (let d = 0; d <= OVER; d += CELL * 0.7) {
    for (let s = 1; s >= -1; s -= 2) {
      if (s < 0 && (d === 0 || d > THROUGH)) continue;
      const i = Math.floor((x + nx * d * s - S.x) / CELL), j = Math.floor((y + ny * d * s - S.y) / CELL), k = Math.floor((z + nz * d * s - S.z) / CELL);
      if (i < 0 || j < 0 || k < 0 || i >= S.nx || j >= S.ny || k >= S.nz) continue;
      const c = S.g[(k * S.ny + j) * S.nx + i];
      if (c === RIM) return false;
      if (c) found = 1;
    }
    if (found) return true;
  }
  return false;
}

export class Covers {
  private P: ArrayLike<number>; private N: ArrayLike<number>; private I: ArrayLike<number>; private L: Layout;
  private shells = new Map<string, Shell>(); private kept = new Map<string, Uint32Array>();
  constructor(P: ArrayLike<number>, N: ArrayLike<number>, I: ArrayLike<number>, L: Layout) { this.P = P; this.N = N; this.I = I; this.L = L; }

  under(r: number, outer: readonly number[]): Uint32Array {
    const o = outer.join(), k = `${r}|${o}`;
    let got = this.kept.get(k);
    if (got) return got;
    let S = this.shells.get(o);
    if (!S) this.shells.set(o, (S = shellOf(this.P, this.I, outer.map((q) => this.L.ranges[q]))));
    const { P, N, I } = this, R = this.L.ranges[r], gone = new Uint8Array(R.vn);
    for (let i = 0; i < R.vn; i++) { const v = (R.v + i) * 3; gone[i] = +hidden(S, P[v], P[v + 1], P[v + 2], N[v], N[v + 1], N[v + 2]); }
    const out = new Uint32Array(R.n);
    let m = 0;
    for (let t = R.i; t < R.i + R.n; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      if (gone[a - R.v] && gone[b - R.v] && gone[c - R.v]) continue;
      out[m++] = a; out[m++] = b; out[m++] = c;
    }
    this.kept.set(k, (got = out.slice(0, m)));
    return got;
  }
}
