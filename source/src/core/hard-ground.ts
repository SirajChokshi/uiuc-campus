

export interface HardRect { minX: number; minZ: number; maxX: number; maxZ: number }
export interface HardGround extends HardRect { rects: HardRect[];   plants: boolean }

const BUCKET = 16;
const REACH = 2;
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

export class HardGrounds {
  private owners = new Set<string>();
  private cells = new Map<number, { r: HardRect; plants: boolean }[]>();
  private fresh: HardGround[] = [];
  on = false;
  heard?: () => void;

  wants(owner: string) { return this.on && !this.owners.has(owner); }
  claim(owner: string) {
    if (!this.wants(owner)) return false;
    this.owners.add(owner);
    return true;
  }

  add(rects: HardRect[], plants = true) {
    if (!rects.length) return;
    const g: HardGround = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity, rects, plants };
    for (const r of rects) {
      g.minX = Math.min(g.minX, r.minX); g.minZ = Math.min(g.minZ, r.minZ); g.maxX = Math.max(g.maxX, r.maxX); g.maxZ = Math.max(g.maxZ, r.maxZ);
      const e = { r, plants };
      for (let i = Math.floor((r.minX - REACH) / BUCKET); i <= Math.floor((r.maxX + REACH) / BUCKET); i++)
        for (let j = Math.floor((r.minZ - REACH) / BUCKET); j <= Math.floor((r.maxZ + REACH) / BUCKET); j++) {
          const k = key(i, j), c = this.cells.get(k);
          if (c) c.push(e); else this.cells.set(k, [e]);
        }
    }
    this.fresh.push(g);
    this.heard?.();
  }

  take() { const f = this.fresh; this.fresh = []; return f; }

  near(x: number, z: number, d: number) {
    if (!this.cells.size) return false;
    const c = this.cells.get(key(Math.floor(x / BUCKET), Math.floor(z / BUCKET)));
    if (!c) return false;
    const d2 = Math.min(d, REACH) ** 2;
    for (let n = 0; n < c.length; n++) {
      const e = c[n];
      if (!e.plants) continue;
      const r = e.r, dx = Math.max(r.minX - x, 0, x - r.maxX), dz = Math.max(r.minZ - z, 0, z - r.maxZ);
      if (dx * dx + dz * dz <= d2) return true;
    }
    return false;
  }

  mask(minX: number, minZ: number, n: number, cell: number, out: Uint8Array, d: number) {
    if (!this.cells.size) return;
    d = Math.min(d, REACH);
    const size = n * cell, d2 = d * d;
    for (let bi = Math.floor(minX / BUCKET); bi <= Math.floor((minX + size - 1e-6) / BUCKET); bi++)
      for (let bj = Math.floor(minZ / BUCKET); bj <= Math.floor((minZ + size - 1e-6) / BUCKET); bj++) {
        const c = this.cells.get(key(bi, bj));
        if (!c) continue;
        for (const { r } of c) {
          const i0 = Math.max(0, Math.ceil((r.minX - d - minX) / cell - 0.5)), i1 = Math.min(n - 1, Math.floor((r.maxX + d - minX) / cell - 0.5));
          if (i1 < i0) continue;
          const j0 = Math.max(0, Math.ceil((r.minZ - d - minZ) / cell - 0.5)), j1 = Math.min(n - 1, Math.floor((r.maxZ + d - minZ) / cell - 0.5));
          for (let j = j0; j <= j1; j++) {
            const z = minZ + (j + 0.5) * cell, dz = Math.max(r.minZ - z, 0, z - r.maxZ);
            for (let i = i0; i <= i1; i++) {
              const x = minX + (i + 0.5) * cell, dx = Math.max(r.minX - x, 0, x - r.maxX);
              if (dx * dx + dz * dz <= d2) out[j * n + i] = 0;
            }
          }
        }
      }
  }

  reset() { this.owners.clear(); this.cells.clear(); this.fresh = []; this.on = false; this.heard = undefined; }
}

export const hardGrounds = new HardGrounds();

export const GRAIN = 0.125;

export class Raster {
  readonly i0: number; readonly j0: number; readonly w: number; readonly h: number;
  readonly bits: Uint8Array;
  constructor(minX: number, minZ: number, maxX: number, maxZ: number, pad = 4) {
    this.i0 = Math.floor(minX / GRAIN) - pad; this.j0 = Math.floor(minZ / GRAIN) - pad;
    this.w = Math.ceil(maxX / GRAIN) + pad - this.i0; this.h = Math.ceil(maxZ / GRAIN) + pad - this.j0;
    this.bits = new Uint8Array(this.w * this.h);
  }

  tri(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, v = 1) {
    if (bz < az) { let t = ax; ax = bx; bx = t; t = az; az = bz; bz = t; }
    if (cz < az) { let t = ax; ax = cx; cx = t; t = az; az = cz; cz = t; }
    if (cz < bz) { let t = bx; bx = cx; cx = t; t = bz; bz = cz; cz = t; }
    if (cz - az < 1e-6) return;
    const j0 = Math.max(0, Math.ceil(az / GRAIN - 0.5) - this.j0), j1 = Math.min(this.h - 1, Math.floor(cz / GRAIN - 0.5) - this.j0);
    const kac = (cx - ax) / (cz - az), kab = bz - az > 1e-9 ? (bx - ax) / (bz - az) : 0, kbc = cz - bz > 1e-9 ? (cx - bx) / (cz - bz) : 0;
    for (let j = j0; j <= j1; j++) {
      const z = (j + this.j0 + 0.5) * GRAIN;
      let lo = ax + (z - az) * kac, hi = z < bz ? ax + (z - az) * kab : bx + (z - bz) * kbc;
      if (lo > hi) { const t = lo; lo = hi; hi = t; }
      const i0 = Math.max(0, Math.ceil(lo / GRAIN - 0.5) - this.i0), i1 = Math.min(this.w - 1, Math.floor(hi / GRAIN - 0.5) - this.i0);
      if (i1 >= i0) this.bits.fill(v, j * this.w + i0, j * this.w + i1 + 1);
    }
  }

  rects(out: HardRect[] = []) { return runs(this.bits, this.i0, this.j0, this.w, this.h, out); }
}

function runs(bits: Uint8Array, ci: number, cj: number, w: number, h: number, out: HardRect[]) {
  let open = new Map<number, HardRect>(), next = new Map<number, HardRect>();
  for (let j = 0; j < h; j++) {
    const z = (j + cj) * GRAIN, row = j * w;
    next.clear();
    for (let i = 0; i < w; i++) {
      if (bits[row + i] === 0) continue;
      const a = i;
      while (i < w && bits[row + i] !== 0) i++;
      const k = a * 65536 + i, had = open.get(k);
      if (had) { had.maxZ = z + GRAIN; next.set(k, had); continue; }
      const r = { minX: (a + ci) * GRAIN, minZ: z, maxX: (i + ci) * GRAIN, maxZ: z + GRAIN };
      out.push(r); next.set(k, r);
    }
    const t = open; open = next; next = t;
  }
  return out;
}

export function quadsOutline(q: ArrayLike<number>): HardRect[] {
  const out: HardRect[] = [];
  for (let i = 0; i + 7 < q.length; i += 8) {
    const a = Math.min(q[i], q[i + 2], q[i + 4], q[i + 6]), c = Math.max(q[i], q[i + 2], q[i + 4], q[i + 6]);
    const b = Math.min(q[i + 1], q[i + 3], q[i + 5], q[i + 7]), d = Math.max(q[i + 1], q[i + 3], q[i + 5], q[i + 7]);
    if (!(c - a < 200 && d - b < 200)) continue;
    const R = new Raster(a, b, c, d, 1);
    R.tri(q[i], q[i + 1], q[i + 2], q[i + 3], q[i + 4], q[i + 5]);
    R.tri(q[i], q[i + 1], q[i + 4], q[i + 5], q[i + 6], q[i + 7]);
    R.rects(out);
  }
  return out;
}
