import type { Bounds, XZ } from '../../../core/data.ts';
import type { Mesh } from '../mesh.ts';
import type { Model } from '../model.ts';
import { CHUNK, Grid, clamp, clipHalf, lerp } from '../util.ts';
import { CALM, MAX_DEPTH, channelsFor, gap, type Channels, type Reach, type Shore } from './water-channel.ts';
import { Cutters, Shape, boxOf, clipBox, cutter, hits, ringOf, signed, triangles } from './water-channel-geom.ts';
import { KINDS, watersOf, type Body, type Waters } from './water-site.ts';

const CELL = [1.5, 5, 16];
const FIELD_SPEED = 0.5;

export const gainOf = (r: number) => (r < CALM ? lerp(0.4, 1, r / CALM) : lerp(1, 2.8, (r - CALM) / (1 - CALM)));
export const GAIN_UNIT = 80;
const GAIN_MAX = 240;
const encodeGain = (g: number) => Math.round(clamp(g * GAIN_UNIT, 1, GAIN_MAX));
export const FOAM_STEP = 16;
export const isChannelVertex = (col: ArrayLike<number>, v: number) => col[v * 4 + 3] > 0 && col[v * 4 + 3] <= GAIN_MAX;

interface Plan { parts: { p: number[][]; b: Bounds }[]; grid: Grid<{ p: number[][]; b: Bounds }> }
const plans = new WeakMap<Reach, Plan>();

function skirt(s: Shore, e: number): XZ[] {
  return [[s.ax, s.az], [s.bx, s.bz], [s.bx + s.m1[0] * e, s.bz + s.m1[1] * e], [s.ax + s.m0[0] * e, s.az + s.m0[1] * e]];
}

function planOf(C: Channels, r: Reach): Plan {
  let plan = plans.get(r);
  if (plan) return plan;
  const before = new Cutters();
  for (const o of C.list) { if (o === r) break; if (hits(o.shape.b, r.shape.b, 6)) before.add([o.shape.poly[0]]); }
  plan = { parts: [], grid: new Grid(32) };
  const add = (p: number[][]) => {
    for (const q of before.list.length ? before.less(p) : [p]) { const it = { p: q, b: boxOf(q) }; plan!.parts.push(it); plan!.grid.addB(it, it.b); }
  };
  for (const t of triangles(r.shape.poly)) add(t);
  if (r.extend > 0) for (const s of r.shores) if (!s.join) add(skirt(s, r.extend));
  plans.set(r, plan);
  return plan;
}

const skirts = new WeakMap<Channels, Cutters>();
function skirtsOf(C: Channels) {
  let k = skirts.get(C);
  if (!k) {
    skirts.set(C, (k = new Cutters()));
    for (const r of C.list) if (r.extend > 0) for (const s of r.shores) if (!s.join) {
      const q = skirt(s, r.extend), c = cutter(signed(q) < 0 ? q.reverse() : q);
      k.list.push(c); k.grid.addB(c, c.b);
    }
  }
  return k;
}

function shoreGap(W: Waters, x: number, z: number, R = 8) {
  let d = R;
  for (const s of W.segsIn(x - R, z - R, x + R, z + R)) d = Math.min(d, gap(s, x, z));
  return d;
}

const done = new WeakMap<Mesh, number>();
export function channelCell(M: Model, w: Mesh, i: number, j: number, lod: number) {
  if (!channelsFor(M).length) return;
  const W = watersOf(M), C = W.channels;
  if (!C) return;
  const from = done.get(w) ?? 0;
  lay(M, W, C, w, i, j, lod, from);
  done.set(w, w.idx.length);
}
function lay(M: Model, W: Waters, C: Channels, w: Mesh, i: number, j: number, lod: number, from: number) {
  const B = M.input.bounds, b: Bounds = { minX: i * CHUNK, minZ: j * CHUNK, maxX: (i + 1) * CHUNK, maxZ: (j + 1) * CHUNK };
  if (i === Math.floor(B.minX / CHUNK)) b.minX = -1e6; if (i === Math.floor((B.maxX - 1) / CHUNK)) b.maxX = 1e6;
  if (j === Math.floor(B.minZ / CHUNK)) b.minZ = -1e6; if (j === Math.floor((B.maxZ - 1) / CHUNK)) b.maxZ = 1e6;
  if (!C.near(b, 6)) return;
  carve(C, w, from);
  for (const r of C.within(b, 6)) fill(W, C, r, w, b, lod);
}

function carve(C: Channels, w: Mesh, from: number) {
  const { pos, nor, uv, col, idx } = w, out: number[] = [], K = skirtsOf(C);
  const V = (v: number) => [pos[v * 3], pos[v * 3 + 2], pos[v * 3 + 1], nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]];
  for (let k = from; k < idx.length; k += 3) {
    const a = idx[k], b = idx[k + 1], c = idx[k + 2], tri = [V(a), V(b), V(c)];
    if (!hits(C.b, boxOf(tri), 6)) { out.push(a, b, c); continue; }
    if (Math.abs(signed(tri)) < 1e-6) { if (!C.gone((tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3)) out.push(a, b, c); continue; }
    const parts = C.cut.less(tri).flatMap((p) => K.less(p));
    if (parts.length === 1 && parts[0] === tri) { out.push(a, b, c); continue; }
    for (const p of parts) {
      const i0 = pos.length / 3;
      for (const v of p) { pos.push(v[0], v[2], v[1]); nor.push(v[3], v[4], v[5]); uv.push(v[0], v[1]); col.push(col[a * 4], col[a * 4 + 1], col[a * 4 + 2], col[a * 4 + 3]); }
      for (let m = 1; m < p.length - 1; m++) out.push(i0, i0 + m, i0 + m + 1);
    }
  }
  idx.length = from;
  for (const v of out) idx.push(v);
}

function fill(W: Waters, C: Channels, r: Reach, w: Mesh, b: Bounds, lod: number) {
  const plan = planOf(C, r), S = CELL[Math.min(lod, 2)], kind = KINDS.indexOf(r.kind), course = r.course;
  const sb = r.shape.b, pad = r.extend * 2 + 0.1;
  const x0 = Math.max(b.minX, sb.minX - pad), z0 = Math.max(b.minZ, sb.minZ - pad), x1 = Math.min(b.maxX, sb.maxX + pad), z1 = Math.min(b.maxZ, sb.maxZ + pad);
  if (x1 <= x0 || z1 <= z0) return;
  const made = new Map<string, number>();
  const vert = (x: number, z: number) => {
    const key = `${Math.round(x * 2000)},${Math.round(z * 2000)}`;
    let v = made.get(key);
    if (v !== undefined) return v;
    const s = r.sample(x, z, shoreGap(W, x, z));
    v = w.v(x, r.level(x, z), z, 0, 1, 0, s.fx, s.fz);
    w.col[v * 4] = kind + FOAM_STEP * Math.round(clamp(s.foam, 0, 1) * 15); w.col[v * 4 + 1] = Math.round(clamp(s.depth / MAX_DEPTH, 0, 1) * 255); w.col[v * 4 + 2] = Math.round(s.hard * 255); w.col[v * 4 + 3] = encodeGain(gainOf(s.rough));
    made.set(key, v);
    return v;
  };
  const emit = (p: number[][]) => {
    if (p.length < 3 || Math.abs(signed(p)) < 1e-6) return;
    const q = p.map((v) => vert(v[0], v[1]));
    for (let m = 1; m < q.length - 1; m++) w.up(q[0], q[m], q[m + 1]);
  };
  for (const it of plan.grid.box(x0, z0, x1, z1)) {
    if (!hits(it.b, b)) continue;
    const p = clipBox(it.p, b.minX, b.minZ, b.maxX, b.maxZ);
    if (p.length < 3) continue;
    const pb = boxOf(p);
    for (let gx = Math.floor(pb.minX / S) * S; gx < pb.maxX; gx += S) {
      const colm = clipHalf(clipHalf(p, 1, 0, gx), -1, 0, -(gx + S));
      if (colm.length < 3) continue;
      const cb = boxOf(colm);
      for (let gz = Math.floor(cb.minZ / S) * S; gz < cb.maxZ; gz += S) {
        let parts = [clipHalf(clipHalf(colm, 0, 1, gz), 0, -1, -(gz + S))];
        if (parts[0].length < 3) continue;
        if (lod < 2) for (const k of course.bands(gx + S / 2, gz + S / 2)) {
          const [px, pz] = course.p[k], [tx, tz] = course.t[k], c = tx * px + tz * pz;
          parts = parts.flatMap((q) => {
            const ds = q.map((v) => tx * v[0] + tz * v[1] - c);
            return Math.min(...ds) < -0.02 && Math.max(...ds) > 0.02 ? [clipHalf(q, tx, tz, c), clipHalf(q, -tx, -tz, -c)] : [q];
          });
        }
        const Wk = r.works;
        if (Wk && lod < 2) {
          if (lod === 0 && Wk.busy(gx, gz, gx + S, gz + S)) {
            const h = S / 3;
            parts = parts.flatMap((q) => {
              const out: number[][][] = [];
              for (let m = 0; m < 3; m++) {
                const cc = clipHalf(clipHalf(q, 1, 0, gx + m * h), -1, 0, -(gx + (m + 1) * h));
                if (cc.length >= 3) for (let n = 0; n < 3; n++) { const e = clipHalf(clipHalf(cc, 0, 1, gz + n * h), 0, -1, -(gz + (n + 1) * h)); if (e.length >= 3) out.push(e); }
              }
              return out;
            });
          }
          const cell = { minX: gx, minZ: gz, maxX: gx + S, maxZ: gz + S };
          for (const k of Wk.creases) if (hits(k.b, cell)) parts = parts.flatMap((q) => {
            const ds = q.map((v) => k.nx * v[0] + k.nz * v[1] - k.c);
            return Math.min(...ds) < -0.01 && Math.max(...ds) > 0.01 ? [clipHalf(q, k.nx, k.nz, k.c), clipHalf(q, -k.nx, -k.nz, -k.c)] : [q];
          });
        }
        for (const q of parts) emit(q);
      }
    }
  }
}

export function channelOwn(W: Waters, bodies: Body[], own: Int16Array, x0: number, z0: number, n: number, px: number) {
  const C = W.channels!, S = n * px;
  if (!C.near({ minX: x0, minZ: z0, maxX: x0 + S, maxZ: z0 + S })) return true;
  let any = false;
  for (let k = 0; k < n * n; k++) {
    if (own[k] < 0) continue;
    if (!bodies[own[k]].channel && C.gone(x0 + ((k % n) + 0.5) * px, z0 + (Math.floor(k / n) + 0.5) * px)) own[k] = -1;
    else any = true;
  }
  return any;
}

export function channelField(W: Waters, out: Uint8Array, bodies: Body[], own: Int16Array, D: Float32Array, x0: number, z0: number, n: number, px: number) {
  if (!bodies.some((b) => b.channel)) return out;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const k = r * n + c, x = x0 + (c + 0.5) * px, z = z0 + (r + 0.5) * px;
    let b: Body | undefined = own[k] >= 0 ? bodies[own[k]] : undefined, d = Math.sqrt(D[k]);
    if (!b) {
      if (d > 3) continue;
      search: for (let e = 1; e <= 3; e++) for (let j = -e; j <= e; j++) for (let i = -e; i <= e; i++) {
        const rr = r + j, cc = c + i;
        if (rr >= 0 && cc >= 0 && rr < n && cc < n && own[rr * n + cc] >= 0) { b = bodies[own[rr * n + cc]]; break search; }
      }
      b ??= W.at(x + 1.5, z) ?? W.at(x - 1.5, z) ?? W.at(x, z + 1.5) ?? W.at(x, z - 1.5);
      d = 0;
    }
    if (!b?.channel) continue;
    const s = b.channel.sample(x, z, d), m = Math.hypot(s.fx, s.fz), f = m > FIELD_SPEED ? FIELD_SPEED / m : 1;
    out[k * 4 + 2] = Math.round(128 + clamp(s.fx * f * 2, -1, 1) * 127);
    out[k * 4 + 3] = Math.round(128 + clamp(s.fz * f * 2, -1, 1) * 127);
  }
  return out;
}

export function channelCovers(W: Waters, x0: number, z0: number, side: number, n: number, m: { top: Float32Array; base: Float32Array; leaf: Float32Array; cover: Float32Array }) {
  const px = side / n;
  for (const r of W.channels!.list) for (const c of r.c.covers ?? []) {
    const ring = ringOf(c.outline)!, b = boxOf(ring);
    if (!hits(b, { minX: x0, minZ: z0, maxX: x0 + side, maxZ: z0 + side }, px)) continue;
    const shape = new Shape([ring]), lo = (v: number, o: number) => clamp(Math.floor((v - o) / px) - 1, 0, n - 1);
    for (let j = lo(b.minZ, z0); j <= lo(b.maxZ + 2 * px, z0); j++) for (let i = lo(b.minX, x0); i <= lo(b.maxX + 2 * px, x0); i++) {
      let hit = 0;
      for (let q = 0; q < 9; q++) if (shape.has(x0 + (i + ((q % 3) + 0.5) / 3) * px, z0 + (j + (Math.floor(q / 3) + 0.5) / 3) * px)) hit++;
      if (!hit) continue;
      const k = j * n + i;
      m.cover[k] = Math.max(m.cover[k], hit / 9);
      if (hit >= 3 && m.top[k] - m.base[k] < 2) { m.base[k] = c.under - 1; m.top[k] = Math.max(c.top, c.under + 4.5); m.leaf[k] = 0; }
    }
  }
}
