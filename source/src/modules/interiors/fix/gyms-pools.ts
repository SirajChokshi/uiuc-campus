import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import { clamp, type Rect } from '../geom.ts';
import type { Fixture } from '../lightmap.ts';
import type { Finish } from '../looks/stage.ts';
import { Mesher, rgb, shade, type Mat } from '../mesher.ts';
import type { PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { lanesIn } from '../sportmodels.ts';

export type PoolStyle = 'swim' | 'race' | 'pond' | 'tub';
export interface Basin {
  style: PoolStyle;
  hl: number; ha: number;
  top: number; drop: number; depth: number;
  lanes: number;
  steps: boolean;
  ladder: number | null;
}

export const TREAD = 0.38, RISE = 0.32, STEPS = 3, RAIL_GAP = 0.25, RAIL_IN = 0.22, STEP_RAIL = 0.4;
const STEEL = 0xc4c8cc;

export { isPool } from './drawn-apart.ts';

export function basinOf(it: Item): Basin {
  const tint = Math.abs(it.tint) % 12;
  if (it.kind === 'hot_tub') return { style: 'tub', hl: it.w / 2 - 0.28, ha: it.d / 2 - 0.28, top: it.h + 0.04, drop: 0.14, depth: 0.85, lanes: 0, steps: false, ladder: null };
  const hl = it.w / 2 - 0.35, ha = it.d / 2 - 0.35, L = hl * 2, A = ha * 2, top = 0.025;
  if (tint === 2) return { style: 'pond', hl, ha, top, drop: 0.12, depth: 0.6, lanes: 0, steps: false, ladder: null };
  if (tint === 1) return { style: 'race', hl, ha, top, drop: 0.1, depth: 2.2, lanes: lanesIn(it.d), steps: false, ladder: -hl + 1.2 };
  const steps = L >= 5 && A >= 2.4, lanes = L > 8 ? Math.max(1, Math.floor(A / 3)) : 0;
  return { style: 'swim', hl, ha, top, drop: 0.2, depth: clamp(1 + A * 0.1, 1.2, 1.7), lanes, steps, ladder: steps ? null : -hl + Math.min(1.2, L / 4) };
}

function tube(M: Mesher, x: number, path: [number, number][], r: number, seg: number, turned = false) {
  const b = M.buf('metal'), c = rgb(STEEL), n0 = b.n;
  path.forEach(([y, z], i) => {
    const p = path[Math.max(0, i - 1)], q = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const ty = (q[0] - p[0]) / l, tz = (q[1] - p[1]) / l;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, nx = Math.cos(a), s = Math.sin(a), ny = -tz * s, nz = ty * s;
      if (turned) M.vert(b, z + nz * r, y + ny * r, x + nx * r, nz, ny, nx, k / seg, i * 0.2, c);
      else M.vert(b, x + nx * r, y + ny * r, z + nz * r, nx, ny, nz, k / seg, i * 0.2, c);
      if (i && k) {
        const v = n0 + i * (seg + 1) + k, u = v - seg - 1;
        if (turned) b.idx.push(u - 1, u, v, u - 1, v, v - 1); else b.idx.push(u - 1, v, u, u - 1, v - 1, v);
      }
    }
  });
}

export function drawDeck(M: Mesher, it: Item, detail: boolean) {
  const B = basinOf(it), hw = it.w / 2, hd = it.d / 2, e = hw - B.hl, stone = B.style === 'pond' ? 0xa8a294 : 0xd6cfc0;
  if (B.style === 'tub') {
    for (const s of [-1, 1]) {
      M.box('floor_tile', 0xb8c6cc, 0, 0, s * (hd - 0.14), it.w - 0.04, it.h, 0.24, 'b');
      M.box('floor_tile', 0xb8c6cc, s * (hw - 0.14), 0, 0, 0.24, it.h, it.d - 0.52, 'b');
    }
  }
  const y0 = B.style === 'tub' ? it.h : 0, h = B.top - y0;
  const run = (len: number, put: (c: number, l: number, col: number) => void) => {
    const n = detail ? Math.max(1, Math.round(len / 0.6)) : 1, l = len / n;
    for (let i = 0; i < n; i++) put(-len / 2 + (i + 0.5) * l, n > 1 ? l - 0.008 : l, shade(stone, 0.96 + ((i * 7) % 5) * 0.015));
  };
  for (const s of [-1, 1]) {
    run(it.w, (c, l, col) => M.box('concrete', col, c, y0, s * (hd - e / 2), l, h, e, 'b'));
    run(B.ha * 2, (c, l, col) => M.box('concrete', col, s * (hw - e / 2), y0, c, e, h, l, 'b'));
  }
  if (B.steps) for (const s of [-1, 1]) {
    const z = s * (B.ha - STEP_RAIL), x0 = -B.hl - 0.22, path: [number, number][] = [[B.top, x0], [0.75, x0]];
    const n = detail ? 6 : 3;
    for (let i = 1; i <= n; i++) { const a = (i / n) * Math.PI * 0.75; path.push([0.75 + Math.sin(a) * 0.18, x0 + 0.18 - Math.cos(a) * 0.18]); }
    const [ey, ex] = path[path.length - 1];
    path.push([B.top, ex + (ey - B.top)]);
    tube(M, z, path, 0.022, detail ? 8 : 5, true);
    M.cyl('metal', STEEL, x0, B.top, z, 0.05, 0.015, 0.04, 8);
  }
  if (B.ladder === null) return;
  for (const s of [-1, 1]) for (const o of [-RAIL_GAP, RAIL_GAP]) {
    const x = B.ladder + o, out = s * (B.ha + 0.24), inn = s * (B.ha - RAIL_IN), mid = (out + inn) / 2, R = Math.abs(out - inn) / 2, y = 0.62;
    const path: [number, number][] = [[B.top, out], [y, out]], n = detail ? 8 : 4;
    for (let i = 1; i <= n; i++) { const a = (i / n) * Math.PI; path.push([y + Math.sin(a) * R, mid + s * Math.cos(a) * R]); }
    path.push([B.top, inn]);
    tube(M, x, path, 0.022, detail ? 8 : 5);
    M.cyl('metal', STEEL, x, B.top, out, 0.05, 0.015, 0.04, 8);
  }
}

function slab(M: Mesher, m: Mat, c: number, x: number, w: number, y0: number, z0: number, y1: number, z1: number, t: number) {
  const dy = y1 - y0, dz = z1 - z0, l = Math.hypot(dy, dz), ny = (dz / l) * t, nz = (-dy / l) * t, X0 = x - w / 2, X1 = x + w / 2;
  const E: [number, number, number] = [0, dy, dz], N: [number, number, number] = [0, ny, nz];
  M.quad(m, c, [X1, y0 + ny, z0 + nz], [-w, 0, 0], E);
  M.quad(m, shade(c, 0.8), [X0, y0, z0], [w, 0, 0], E);
  M.quad(m, shade(c, 0.9), [X1, y0, z0], E, N);
  M.quad(m, shade(c, 0.9), [X0, y0, z0], N, E);
  M.quad(m, shade(c, 0.9), [X0, y0, z0], N, [w, 0, 0]);
  M.quad(m, shade(c, 0.9), [X1, y1, z1], N, [-w, 0, 0]);
}

export function drawLounger(M: Mesher, it: Item, detail: boolean) {
  const { w, h, d } = it, hw = w / 2, hd = d / 2, frame = 0x5a4a3c, c = [0x2f5f8a, 0xe4dccc, 0x3a7a80][it.tint % 3];
  const seat = 0.3, hinge = 0.25, z1 = hd - 0.12, y1 = h - 0.06;
  for (const s of [-1, 1]) {
    const x = s * (hw - 0.03);
    M.box('wood', frame, x, seat - 0.07, 0, 0.05, 0.07, d - 0.04);
    for (const z of [-hd + 0.12, hd - 0.12]) M.box('wood', frame, x, 0, z, 0.05, seat - 0.07, 0.06, 'tb');
    M.rod('wood', frame, [x * 0.8, seat - 0.04, hd - 0.1], [x * 0.8, seat + (y1 - seat) * 0.55, hinge + (z1 - hinge) * 0.6], 0.03);
  }
  for (const z of [-hd + 0.05, hd - 0.05]) M.box('wood', frame, 0, seat - 0.07, z, w - 0.1, 0.06, 0.05);
  const n = detail ? 3 : 1, len = (hinge + hd - 0.04) / n;
  for (let i = 0; i < n; i++) {
    const z = -hd + 0.04 + (i + 0.5) * len;
    if (detail) M.soft('fabric', c, 0, seat - 0.01, z, w - 0.1, 0.08, len - 0.012, 0.03);
    else M.box('fabric', c, 0, seat - 0.01, z, w - 0.1, 0.08, len, 'b');
  }
  slab(M, 'wood', frame, 0, w - 0.1, seat - 0.04, hinge + 0.03, y1 - 0.04, z1 + 0.03, 0.04);
  slab(M, 'fabric', c, 0, w - 0.1, seat, hinge, y1, z1, 0.07);
  if (detail) {
    M.soft('fabric', 0xf2efe8, 0, seat + 0.07, -hd + 0.4, w - 0.24, 0.05, 0.34, 0.02);
    M.box('fabric', 0x24508a, 0, seat + 0.07, -hd + 0.4, w - 0.236, 0.053, 0.05, 'b');
  }
}

export function poolFinish(r: PRoom, f: Finish, recorded?: { floor?: string; ceiling?: string }): Finish {
  const s = r.kind === 'fitness' ? sportOf(r.src, r.kind) : undefined;
  if ((s !== 'pool' && s !== 'deck') || r.src.space || r.look) return f;
  const out = { ...f };
  if (f.ceil === 'open' && !r.src.ceilingMaterial && !recorded?.ceiling) {
    out.roof = 'wall_paint'; out.rc = 0xe8e8e4;
    if (r.area < 600) out.ceil = 'plain';
  }
  if (f.floor === 'floor_carpet' && !r.src.floorMaterial && !recorded?.floor) { out.floor = 'floor_tile'; out.fc = 0xcfc8ba; }
  return out;
}


export const MIRROR = 256;
export const STRIP = MIRROR / 8;

export interface Surround { box: Rect; h: number; data: Uint8Array }

export function surround(it: Item, r: PRoom, f: Finish | undefined, fixtures: Fixture[]): Surround {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw), B = basinOf(it);
  const loc = (p: XZ): XZ => { const dx = p[0] - it.x, dz = p[1] - it.z; return [dx * c - dz * s, dx * s + dz * c]; };
  const pts = r.poly[0].map(loc), xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  const box = { x0: Math.min(-B.hl - 0.5, Math.min(...xs)), x1: Math.max(B.hl + 0.5, Math.max(...xs)), z0: Math.min(-B.ha - 0.5, Math.min(...zs)), z1: Math.max(B.ha + 0.5, Math.max(...zs)) };
  const h = Math.max(1.5, r.h - B.top), W = box.x1 - box.x0, D = box.z1 - box.z0;
  const data = new Uint8Array(MIRROR * MIRROR * 4);
  const known = (m: Mat | undefined, col: number | undefined, dflt: number) => (col === undefined || (m?.startsWith('lib:') && !m.endsWith(':tint')) ? dflt : col);
  const wall = rgb(known(f?.wall, f?.wc, 0xd8d6d0)), roof = rgb(known(f?.roof, f?.rc, 0xa8a6a2)), sky = f?.ceil === 'sky';
  const dado = f?.wainscot ? rgb(f.wainscot) : null;
  const put = (i: number, j: number, col: readonly number[], k: number, day = 0) => {
    const o = (j * MIRROR + i) * 4;
    for (let q = 0; q < 3; q++) data[o + q] = Math.min(255, col[q] * k * 127.5);
    data[o + 3] = day * 255;
  };
  const half = MIRROR / 2, lights = fixtures.filter((q) => q.room === r.i).map((q) => loc([q.x, q.z]));
  const long = (r.inner.x1 - r.inner.x0 >= r.inner.z1 - r.inner.z0) === (Math.abs(c) > 0.7);
  const strip = f?.ceil === 'open' || f?.ceil === 'tile';
  const lx = Math.max(strip ? (long ? 0.7 : 0.3) : 0.35, (W / MIRROR) * 1.2), lz = Math.max(strip ? (long ? 0.3 : 0.7) : 0.35, (D / half) * 1.2);
  for (let j = 0; j < half; j++) for (let i = 0; i < MIRROR; i++) {
    const x = box.x0 + ((i + 0.5) / MIRROR) * W, z = box.z0 + ((j + 0.5) / half) * D;
    if (sky) put(i, j, [0.5, 0.5, 0.5], 1, 1);
    else put(i, j, roof, f?.ceil === 'open' && Math.floor((long ? x : z) / 1.5) % 4 === 0 ? 0.55 : 0.8);
  }
  if (!sky) for (const [x, z] of lights) {
    const i0 = Math.floor(((x - lx - box.x0) / W) * MIRROR), i1 = Math.ceil(((x + lx - box.x0) / W) * MIRROR);
    const j0 = Math.floor(((z - lz - box.z0) / D) * half), j1 = Math.ceil(((z + lz - box.z0) / D) * half);
    for (let j = Math.max(0, j0); j < Math.min(half, j1); j++) for (let i = Math.max(0, i0); i < Math.min(MIRROR, i1); i++) put(i, j, [1, 0.97, 0.9], 2);
  }
  const cuts = r.walls.flatMap((w) => w.cuts.map((q) => {
    const a = loc([w.a[0] + w.dx * q.t0, w.a[1] + w.dz * q.t0]), b = loc([w.a[0] + w.dx * q.t1, w.a[1] + w.dz * q.t1]);
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, alongZ = Math.abs(a[1] - b[1]) > Math.abs(a[0] - b[0]);
    const side = alongZ ? (mx < 0 ? 0 : 1) : mz < 0 ? 2 : 3, k = alongZ ? 1 : 0;
    return { side, u0: Math.min(a[k], b[k]), u1: Math.max(a[k], b[k]), y0: q.y0 - B.top, y1: q.y1 - B.top, kind: q.kind };
  }));
  for (let side = 0; side < 4; side++) {
    const [u0, len] = side < 2 ? [box.z0, D] : [box.x0, W], mine = cuts.filter((q) => q.side === side);
    for (let j = 0; j < STRIP; j++) for (let i = 0; i < MIRROR; i++) {
      const u = u0 + ((i + 0.5) / MIRROR) * len, y = ((j + 0.5) / STRIP) * h, row = half + side * STRIP + j;
      const q = mine.find((m) => u > m.u0 && u < m.u1 && y > m.y0 && y < m.y1);
      if (q?.kind === 'window') {
        const bar = u - q.u0 < 0.08 || q.u1 - u < 0.08 || (q.u1 - q.u0 > 2 && Math.abs(((u - q.u0) % 1.5) - 0.75) > 0.7);
        if (bar) put(i, row, [0.1, 0.1, 0.1], 1); else put(i, row, [0.3, 0.3, 0.3], 1, 1);
      } else if (q?.kind === 'door') put(i, row, [0.3, 0.16, 0.08], 0.8);
      else if (q) put(i, row, wall, 0.35);
      else if (y < 0.15) put(i, row, [0.08, 0.07, 0.06], 1);
      else put(i, row, dado && y < 1.1 ? dado : wall, (side % 2 ? 0.85 : 0.75) * (0.8 + 0.2 * (y / h)));
    }
  }
  return { box, h, data };
}


export const RIPPLE = 256;

export function ripples(): Uint8Array {
  const S = RIPPLE, TAU = Math.PI * 2, out = new Uint8Array(S * S * 4);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const waves = Array.from({ length: 28 }, (_, i) => {
    const k = 2 + i * 0.55 + rnd(), a = rnd() * TAU;
    return { x: Math.round(Math.cos(a) * k) || 1, y: Math.round(Math.sin(a) * k), p: rnd() * TAU, amp: 1 / (1 + k * 0.35) };
  });
  const gx = new Float32Array(S * S), gz = new Float32Array(S * S);
  let peak = 0;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    let a = 0, b = 0;
    for (const w of waves) {
      const d = Math.cos(((w.x * i + w.y * j) / S) * TAU + w.p) * w.amp, l = Math.hypot(w.x, w.y);
      a += (d * w.x) / l; b += (d * w.y) / l;
    }
    gx[j * S + i] = a; gz[j * S + i] = b; peak = Math.max(peak, Math.abs(a), Math.abs(b));
  }
  const N = 6, cells = Array.from({ length: N * N }, (_, k) => [(k % N) + 0.15 + rnd() * 0.7, Math.floor(k / N) + 0.15 + rnd() * 0.7]);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / S, v = j / S, o = j * S + i;
    const cu = u * N + 0.22 * Math.sin(v * TAU * 3 + Math.sin(u * TAU * 2)), cv = v * N + 0.22 * Math.sin(u * TAU * 3 + Math.cos(v * TAU * 2));
    let d1 = 9, d2 = 9;
    const ci = Math.floor(cu), cj = Math.floor(cv);
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const x = ci + a, y = cj + b, wx = ((x % N) + N) % N, wy = ((y % N) + N) % N, p = cells[wy * N + wx];
      const d = Math.hypot(p[0] + x - wx - cu, p[1] + y - wy - cv);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    const noise = 0.5 + 0.25 * Math.sin(u * TAU * 2 + v * TAU + 1) + 0.15 * Math.sin(v * TAU * 3 - u * TAU) + 0.1 * Math.sin((u + v) * TAU * 5);
    out[o * 4] = 127.5 + (gx[o] / peak) * 127;
    out[o * 4 + 1] = 127.5 + (gz[o] / peak) * 127;
    out[o * 4 + 2] = 255 * Math.exp(-(d2 - d1) * 7);
    out[o * 4 + 3] = 255 * clamp(noise, 0, 1);
  }
  return out;
}
