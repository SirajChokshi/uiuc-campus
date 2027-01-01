

export interface Ground { pos: ArrayLike<number>; idx: ArrayLike<number>; job: ArrayLike<number> }

export const PART = 0.04;
const PROBE = 0.08, MEET = 0.15;
const CELL = 4;
const cellOf = (i: number, j: number) => (i + 32768) * 65536 + j + 32768;

export class Cover {
  G: Ground;
  private cells = new Map<number, number[]>();
  constructor(G: Ground, faces: Iterable<number>) {
    this.G = G;
    const P = G.pos, I = G.idx;
    for (const f of faces) {
      const a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3;
      const i1 = Math.floor(Math.max(P[a], P[b], P[c]) / CELL), j1 = Math.floor(Math.max(P[a + 2], P[b + 2], P[c + 2]) / CELL);
      for (let i = Math.floor(Math.min(P[a], P[b], P[c]) / CELL); i <= i1; i++) for (let j = Math.floor(Math.min(P[a + 2], P[b + 2], P[c + 2]) / CELL); j <= j1; j++) {
        const k = cellOf(i, j), l = this.cells.get(k);
        if (l) l.push(f); else this.cells.set(k, [f]);
      }
    }
  }
  each(x: number, z: number, fn: (f: number, y: number) => void) {
    const l = this.cells.get(cellOf(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!l) return;
    const P = this.G.pos, I = this.G.idx;
    for (let n = 0; n < l.length; n++) {
      const f = l[n], a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3;
      const bx = P[b] - P[a], bz = P[b + 2] - P[a + 2], cx = P[c] - P[a], cz = P[c + 2] - P[a + 2], cr = bx * cz - bz * cx;
      if (cr > -1e-7) continue;
      const dx = x - P[a], dz = z - P[a + 2], u = (dx * cz - dz * cx) / cr, v = (bx * dz - bz * dx) / cr;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      fn(f, P[a + 1] + (P[b + 1] - P[a + 1]) * u + (P[c + 1] - P[a + 1]) * v);
    }
  }
  near(job: number, x: number, z: number, y: number) {
    let best = NaN;
    this.each(x, z, (f, h) => { if (this.G.job[f] === job && !(Math.abs(h - y) >= Math.abs(best - y))) best = h; });
    return best;
  }
}

export interface Join { job: number; other: number; c0: number; c1: number; len: number; mine: number; theirs: number }

export function joinsOf(near: Cover, far: Cover, faces: Iterable<number>, skip?: (x: number, y: number, z: number) => boolean): Join[] {
  const { pos: P, idx: I, job } = near.G;
  const ids = new Map<number, number>(), edges = new Map<number, Map<number, number>>();
  const id = (c: number) => {
    const v = I[c] * 3, k = (Math.round(P[v] * 200) + 1048576) * 4294967296 + (Math.round(P[v + 2] * 200) + 1048576) * 2048 + (Math.round(P[v + 1] * 200) & 2047);
    let i = ids.get(k); if (i === undefined) ids.set(k, (i = ids.size)); return i;
  };
  const M = 67108864;
  for (const f of faces) {
    let E = edges.get(job[f]);
    if (!E) edges.set(job[f], (E = new Map()));
    for (let e = 0; e < 3; e++) {
      const a = id(f * 3 + e), b = id(f * 3 + ((e + 1) % 3)), k = a < b ? a * M + b : b * M + a;
      E.set(k, E.has(k) ? -1 : f * 3 + e);
    }
  }
  const out: Join[] = [];
  for (const E of edges.values()) for (const c0 of E.values()) {
    if (c0 < 0) continue;
    const f = (c0 / 3) | 0, e = c0 - f * 3, c1 = f * 3 + ((e + 1) % 3), me = job[f];
    const a = I[c0] * 3, b = I[c1] * 3, c = I[f * 3 + ((e + 2) % 3)] * 3;
    const dx = P[b] - P[a], dz = P[b + 2] - P[a + 2], len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    let nx = (-dz / len) * PROBE, nz = (dx / len) * PROBE;
    if ((P[c] - P[a]) * nx + (P[c + 2] - P[a + 2]) * nz > 0) { nx = -nx; nz = -nz; }
    const n = Math.min(16, Math.ceil(len / 1.5));
    let other = -1, mine = 0, theirs = 0, met = 0;
    for (let s = 0; s < n; s++) {
      const t = (s + 0.5) / n, x = P[a] + dx * t, y = P[a + 1] + (P[b + 1] - P[a + 1]) * t, z = P[a + 2] + dz * t;
      let o = -1, yo = NaN, own = false;
      near.each(x + nx, z + nz, (g, h) => {
        if (Math.abs(h - y) > MEET) return;
        if (job[g] === me) own = true;
        else if (!(Math.abs(h - y) >= Math.abs(yo - y))) { o = job[g]; yo = h; }
      });
      if (own || o < 0 || (other >= 0 && o !== other)) continue;
      if (Math.abs(near.near(o, x - nx, z - nz, y) - y) < MEET) continue;
      other = o; met++;
      const stray = (j: number, px: number, pz: number, h: number) => { const q = far.near(j, px, pz, h); return q === q ? Math.abs(q - h) : Infinity; };
      const yi = near.near(me, x - nx, z - nz, y), e0 = yi === yi ? stray(me, x - nx, z - nz, yi) : 0, e1 = stray(o, x + nx, z + nz, yo);
      if ((e0 <= mine && e1 <= theirs) || (e0 <= PART && e1 <= PART) || skip?.(x, y, z)) continue;
      mine = Math.max(mine, e0); theirs = Math.max(theirs, e1);
    }
    if (other >= 0) out.push({ job: me, other, c0, c1, len: (len * met) / n, mine, theirs });
  }
  return out;
}
