
import type { Polygon, XZ } from '../../../../core/data.ts';
import type { boundsOf } from '../../../../core/geo.ts';
import { REACH, SIZE } from './model.ts';

type Bounds = ReturnType<typeof boundsOf>;
type Edge = [number, number, number, number];

export const DEPTH = 0.4;
const SEAM = 0.02;

function within(polys: Polygon[], x: number, z: number) {
  for (const p of polys) {
    let c = false;
    for (const r of p) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
      const [ax, az] = r[k], [bx, bz] = r[i];
      if (az > z !== bz > z && x < ax + ((z - az) * (bx - ax)) / (bz - az)) c = !c;
    }
    if (c) return true;
  }
  return false;
}

export function outline(polys: Polygon[]): Edge[] { const it = outlining(polys); for (;;) { const r = it.next(); if (r.done) return r.value; } }
function* outlining(polys: Polygon[]): Generator<void, Edge[]> {
  const out: Edge[] = [];
  const pts: XZ[] = polys.flatMap((p) => p.flat());
  for (const p of polys) for (const r of p) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
    if ((i & 15) === 15) yield;
    const [ax, az] = r[k], [bx, bz] = r[i], dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    const ux = dx / len, uz = dz / len;
    const cuts = [0, len];
    for (const [x, z] of pts) {
      const t = (x - ax) * ux + (z - az) * uz;
      if (t > 1e-3 && t < len - 1e-3 && Math.abs((x - ax) * uz - (z - az) * ux) < SEAM) cuts.push(t);
    }
    cuts.sort((m, n) => m - n);
    let from = -1;
    const close = (to: number) => { if (from >= 0) out.push([ax + ux * from, az + uz * from, ax + ux * to, az + uz * to]); from = -1; };
    for (let c = 1; c < cuts.length; c++) {
      const t0 = cuts[c - 1], t1 = cuts[c];
      if (t1 - t0 < 1e-3) continue;
      const t = (t0 + t1) / 2, x = ax + ux * t, z = az + uz * t, o = SEAM * 1.5;
      if (within(polys, x - uz * o, z + ux * o) !== within(polys, x + uz * o, z - ux * o)) { if (from < 0) from = t0; } else close(t0);
    }
    close(len);
  }
  return out;
}

export function paintSigned(data: Uint8Array, b: Bounds, polys: Polygon[], c: number) { const it = paintingSigned(data, b, polys, c); while (!it.next().done); }
export function* paintingSigned(data: Uint8Array, b: Bounds, polys: Polygon[], c: number): Generator<void> {
  const sx = (b.maxX - b.minX) / SIZE, sz = (b.maxZ - b.minZ) / SIZE, d = new Float32Array(SIZE * SIZE).fill(REACH);
  const col = (x: number) => Math.min(SIZE - 1, Math.max(0, Math.floor((x - b.minX) / sx)));
  const row = (z: number) => Math.min(SIZE - 1, Math.max(0, Math.floor((z - b.minZ) / sz)));
  const edges = yield* outlining(polys);
  let done = 0;
  for (const [ax, az, bx, bz] of edges) {
    if (++done % 16 === 0) yield;
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const i0 = col(Math.min(ax, bx) - REACH), i1 = col(Math.max(ax, bx) + REACH), j1 = row(Math.max(az, bz) + REACH);
    for (let j = row(Math.min(az, bz) - REACH); j <= j1; j++) {
      const z = b.minZ + (j + 0.5) * sz - az;
      for (let i = i0; i <= i1; i++) {
        const x = b.minX + (i + 0.5) * sx - ax, t = Math.min(1, Math.max(0, (x * dx + z * dz) / l2));
        const ex = x - t * dx, ez = z - t * dz, q = ex * ex + ez * ez, k = j * SIZE + i;
        if (q < d[k] * d[k]) d[k] = Math.sqrt(q);
      }
    }
  }
  const inside = new Uint8Array(SIZE * SIZE), xs: number[] = [];
  for (const p of polys) {
    yield;
    const box = p[0].map((q) => q[1]), j1 = row(Math.max(...box));
    for (let j = row(Math.min(...box)); j <= j1; j++) {
      const z = b.minZ + (j + 0.5) * sz;
      xs.length = 0;
      for (const r of p) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
        const [ax, az] = r[k], [bx, bz] = r[i];
        if (az > z !== bz > z) xs.push(ax + ((z - az) * (bx - ax)) / (bz - az));
      }
      xs.sort((u, v) => u - v);
      for (let n = 0; n + 1 < xs.length; n += 2) {
        const i1 = Math.min(SIZE, Math.ceil((xs[n + 1] - b.minX) / sx - 0.5));
        for (let i = Math.max(0, Math.ceil((xs[n] - b.minX) / sx - 0.5)); i < i1; i++) inside[j * SIZE + i] = 1;
      }
    }
  }
  for (let k = 0; k < d.length; k++) {
    const s = inside[k] ? -Math.min(d[k], DEPTH) : d[k];
    data[k * 4 + c] = Math.round(((REACH - s) / (REACH + DEPTH)) * 255);
  }
}

export const RIM: [number, number] = [0.01, 0.04];
