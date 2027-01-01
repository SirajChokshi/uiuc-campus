
import type { MeshBuf } from '../../../mesh.ts';
import type { Model, Wall } from '../../../model.ts';
import type { Edge } from '../../../poly.ts';
import { isSkin } from '../../roofwork-kit.ts';

interface Side { id: number; e: Edge; w: Wall; lip: number; grounded: boolean; floor: number; left: number; right: number; profile?: Float32Array; top?: number; stack?: Side[] }
interface Face<S> { v0: number; v1: number; nx: number; ny: number; nz: number; x0: number; x1: number; y0: number; y1: number; rect: boolean; side?: S }
interface Openings { hollows?: { at(v: number): unknown } }

const STRIDE = 8, UNIT = 128, FULL = 1024, FAR = 250, OPEN = 100 * UNIT;
const OUT_L = 2, OUT_R = 8, TRIM = 128 | 2 | 8 | 32, REVEAL = 1024;
const CELL = 8, STEP = 2;
const ABOVE = 0xf800;
const fix = (m: number) => (m > FAR ? FAR : m < -FAR ? -FAR : m) * UNIT + (m < 0 ? -0.5 : 0.5);

export const LEAST = 3 * 400;
const BATCH = 4000, KINDS = 9;
const SPAN = 24000;

const kindOf = (walled: boolean, trim: boolean) => (walled ? 4 : trim ? 2 : 0) + (trim ? 1 : 0);

export const looseFit = { on: true };

const waiting = new WeakMap<object, [number, number]>();

export function deferFaces<F>(i0: number, i1: number): F[] | undefined {
  if (i1 - i0 < LEAST || !looseFit.on) return undefined;
  const l: F[] = [];
  waiting.set(l, [i0, i1]);
  return l;
}

interface Flat<S> { s: S; ax: number; az: number; nx: number; nz: number; tx: number; tz: number; len: number; lo: number; hi: number; floor: number; runs: Wall['runs']; back: boolean; prof: Float32Array | undefined }

let spare: Int16Array | undefined;

function areaOf(f: Float32Array, idx: Uint32Array, k0: number, k1: number) {
  let area = 0;
  for (let q = k0; q < k1; q += 3) {
    const A = idx[q] * 10, B = idx[q + 1] * 10, C = idx[q + 2] * 10;
    const ux = f[B] - f[A], uy = f[B + 1] - f[A + 1], uz = f[B + 2] - f[A + 2], wx = f[C] - f[A], wy = f[C + 1] - f[A + 1], wz = f[C + 2] - f[A + 2];
    const px = uy * wz - uz * wy, py = uz * wx - ux * wz, pz = ux * wy - uy * wx;
    area += 0.5 * Math.sqrt(px * px + py * py + pz * pz);
  }
  return area;
}

function even(f: Float32Array, v1: number, nx: number, nz: number) {
  const z = (v1 - 1) * 10, a = f[z + 3], b = f[z + 4], c = f[z + 5], lz = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
  return Math.abs(a * lz - nx) < 1e-3 && Math.abs(c * lz - nz) < 1e-3;
}

function profileOf(s: Side, groundY: (x: number, z: number) => number) {
  if (!s.profile) {
    const e = s.e, n = Math.max(1, Math.ceil(e.len / STEP)), P = new Float32Array(n + 1);
    for (let q = 0; q <= n; q++) { const u = (q / n) * e.len; P[q] = groundY(e.a[0] + e.tx * u + e.nx * 0.5, e.a[1] + e.tz * u + e.nz * 0.5); }
    s.profile = P;
  }
  return s.profile;
}

const span = new Int32Array(2);
function walk(idx: Uint32Array, k: number, i1: number) {
  let a = idx[k], b = idx[k + 1], c = idx[k + 2];
  let lo = a < b ? (a < c ? a : c) : b < c ? b : c, hi = a > b ? (a > c ? a : c) : b > c ? b : c;
  for (k += 3; k < i1; k += 3) {
    a = idx[k]; b = idx[k + 1]; c = idx[k + 2];
    const l = a < b ? (a < c ? a : c) : b < c ? b : c, h = a > b ? (a > c ? a : c) : b > c ? b : c;
    if (l > hi || h < lo) break;
    if (l < lo) lo = l; if (h > hi) hi = h;
  }
  span[0] = lo; span[1] = hi + 1;
  return k;
}

function stackedAt(s: Side, x: number, y: number, z: number): Side {
  const top = s.top!;
  if (y >= s.floor && y <= top) return s;
  let best = s, gap = Math.max(s.floor - y, y - top);
  for (const o of s.stack!) {
    const d = Math.max(0, o.floor - y, y - o.top!);
    if (d >= gap) continue;
    const t = (x - o.e.a[0]) * o.e.tx + (z - o.e.a[1]) * o.e.tz;
    if (t > -0.3 && t < o.e.len + 0.3) { best = o; gap = d; }
  }
  return best;
}

export interface LooseFit<F> {
  rest(faces: F[], out: Int16Array): Iterable<F>;
}

export function* fitLoose<S extends Side, F extends Face<S>>(faces: F[], sides: S[], cells: Map<number, S[]>, m: Model, buf: MeshBuf, from: number, wear: number, groundY: (x: number, z: number) => number, stacked?: (s: S, x: number, y: number, z: number) => S): Generator<void, LooseFit<F> | undefined> {
  const range = waiting.get(faces);
  if (!range) return undefined;
  waiting.delete(faces);
  const [i0, i1] = range, f = buf.f, idx = buf.idx, drips = buf.drips || null, nv = buf.nv;
  if (nv <= from) return undefined;
  const hollows = (drips as Openings | null)?.hollows;

  const walls: Flat<S>[] = sides.map((s) => {
    const e = s.e;
    return { s, ax: e.a[0], az: e.a[1], nx: e.nx, nz: e.nz, tx: e.tx, tz: e.tz, len: e.len, lo: s.floor - 3, hi: s.lip + 3, floor: s.grounded ? NaN : s.floor - 20, runs: s.w.runs, back: !s.w.front && s.w.ring === 0, prof: undefined };
  });
  let gi0 = Infinity, gj0 = Infinity, gi1 = -Infinity, gj1 = -Infinity;
  for (const key of cells.keys()) {
    const i = Math.round(key / 65536), j = key - i * 65536;
    if (i < gi0) gi0 = i; if (i > gi1) gi1 = i; if (j < gj0) gj0 = j; if (j > gj1) gj1 = j;
  }
  const gw = cells.size ? gi1 - gi0 + 1 : 0, gh = cells.size ? gj1 - gj0 + 1 : 0;
  if (gw * gh > 65536) return undefined;
  const grid: (Flat<S>[] | undefined)[] = new Array(gw * gh);
  for (const [key, l] of cells) { const i = Math.round(key / 65536), j = key - i * 65536; grid[(i - gi0) * gh + (j - gj0)] = l.map((s) => walls[s.id]); }

  const wallAt = (i: number, nx: number, nz: number, cy: number) => {
    const cx = (f[i] + f[i + 20]) / 2, cz = (f[i + 2] + f[i + 22]) / 2;
    const gi = Math.floor(cx / CELL) - gi0, gj = Math.floor(cz / CELL) - gj0;
    const near = gi >= 0 && gi < gw && gj >= 0 && gj < gh ? grid[gi * gh + gj] : undefined;
    let wall: Flat<S> | undefined;
    if (near === undefined) return wall;
    let best = Infinity;
    for (let q = 0; q < near.length; q++) {
      const w = near[q], dx = cx - w.ax, dz = cz - w.az, o = dx * w.nx + dz * w.nz;
      if (o < -1.5 || o > 0.7) continue;
      const t = dx * w.tx + dz * w.tz;
      if (t < -0.3 || t > w.len + 0.3) continue;
      const facing = nx * w.nx + nz * w.nz;
      if (facing < -0.5) continue;
      const score = Math.abs(o) + (facing > 0.95 ? 0 : 1) + (cy < w.lo || cy > w.hi ? 5 : 0);
      if (score < best) { best = score; wall = w; if (score < 0.01) break; }
    }
    return wall !== undefined && wall.s.stack ? walls[(stacked ? stacked(wall.s, cx, cy, cz) : stackedAt(wall.s, cx, cy, cz)).id] : wall;
  };

  const need = (nv - from) * STRIDE, shift = from * STRIDE;
  let out = spare;
  spare = undefined;
  if (!out || out.length < need) out = new Int16Array(Math.max(need, 1 << 16, (out?.length ?? 0) * 2));
  const held = out;
  held.fill(0, 0, need);

  const w0 = Math.round(wear * FULL), w1 = Math.round(Math.min(1, wear * 1.15) * FULL), w2 = Math.round(wear * 0.7 * FULL);
  const low = m.base + 4;
  let spot: Map<number, number> | undefined, lastKey = NaN, lastG = 0;

  const witness: (F | undefined)[] = new Array(KINDS).fill(undefined), lean: number[] = new Array(KINDS).fill(0);
  const ups: number[] = [];
  let upA = -1, upB = -1;

  const record = (v0: number, v1: number, nx: number, ny: number, nz: number, x0: number, x1: number, y0: number, y1: number, area: number, side: S | undefined) =>
    ({ v0, v1, nx, ny, nz, x0, x1, y0, y1, rect: even(f, v1, nx, nz) && area > (x1 - x0) * (y1 - y0) * 0.97, side, span: undefined, drip: undefined, behind: !!drips && f[v0 * 10 + 9] >= 0.5 && drips.behind(v0, f[v0 * 10 + 9]) }) as unknown as F;

  let k = i0, last = from, count = 0, seen = 0;
  while (k < i1) {
    if (++count === BATCH || seen > SPAN) { count = seen = 0; yield; }
    const k0 = k;
    let a = idx[k], b = idx[k + 1], c = idx[k + 2];
    let lo = a < b ? (a < c ? a : c) : b < c ? b : c, hi = a > b ? (a > c ? a : c) : b > c ? b : c;
    for (k += 3; k < i1; k += 3) {
      a = idx[k]; b = idx[k + 1]; c = idx[k + 2];
      const l = a < b ? (a < c ? a : c) : b < c ? b : c, h = a > b ? (a > c ? a : c) : b > c ? b : c;
      if (l > hi || h < lo) break;
      if (l < lo) lo = l; if (h > hi) hi = h;
    }
    const v0 = lo, v1 = hi + 1;
    if (v0 < last || v1 > nv) { faces.length = 0; spare = held; return undefined; }
    last = v1; seen += v1 - v0;
    const i = v0 * 10, end = v1 * 10;
    const mx = f[i + 3], my = f[i + 4], mz = f[i + 5], l = 1 / (Math.sqrt(mx * mx + my * my + mz * mz) || 1);
    const nx = mx * l, ny = my * l, nz = mz * l, tilt = Math.abs(ny), style = f[i + 9];
    const upright = tilt < 0.3, cls = upright ? 0 : ny < -0.5 ? 2 : 1;
    const behind = style >= 0.5 && drips !== null && drips.behind(v0, style);
    let keep = !(style < 0.5 || behind) || !(tilt <= 2) || v1 - v0 < 3 || (!behind && hollows !== undefined && ny > -0.5 && hollows.at(v0) !== undefined);
    const q0 = v0 * STRIDE - shift;

    if (!keep && !behind && tilt > 0.3 && !(ny > 0.9) && witness[cls] !== undefined) {
      const w = cls === 2 ? w2 : w0;
      for (let q = q0, e = v1 * STRIDE - shift; q < e; q += STRIDE) {
        held[q] = OPEN; held[q + 1] = OPEN; held[q + 2] = OPEN; held[q + 3] = OPEN; held[q + 4] = OPEN; held[q + 5] = OPEN; held[q + 7] = w;
      }
      continue;
    }

    const h = Math.sqrt(nx * nx + nz * nz), tx = h > 0.05 ? nz / h : 1, tz = h > 0.05 ? -nx / h : 0;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    if (tilt < 0.7) {
      for (let p = i; p < end; p += 10) {
        const x = f[p] * tx + f[p + 2] * tz, y = f[p + 1];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    } else {
      for (let p = i; p < end; p += 10) {
        const x = f[p] * tx + f[p + 2] * tz, y = f[p] * ny * tz - f[p + 2] * ny * tx;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    const W = x1 - x0, H = y1 - y0;
    const wall = tilt > 0.3 ? undefined : wallAt(i, nx, nz, (y0 + y1) / 2);

    let flags = behind ? REVEAL : 0, floorY = NaN, worn = cls === 2 ? w2 : w0;
    if (!keep && !(W >= 0 && H >= 0)) keep = true;
    if (!keep && wall !== undefined) {
      const facing = nx * wall.nx + nz * wall.nz, s = wall.s;
      const dx = f[i] - wall.ax, dz = f[i + 2] - wall.az, o = dx * wall.nx + dz * wall.nz;
      floorY = wall.floor;
      if (!(facing < 0.98) && !(o < 0.07 || W < 4 || H > 1.2)) keep = true;
      else if (upright) {
        if (facing > 0.98) {
          if (Math.abs(o) < 0.03 || (o < 0.1 && y0 < s.floor - 0.2)) keep = true;
        } else if (drips) {
          if (facing > 0.8 && Math.abs(o) < 0.1 && W < 0.15) {
            const along0 = dx * wall.tx + dz * wall.tz;
            if ((along0 < 0.12 && (s.left & OUT_L) !== 0) || (along0 > wall.len - 0.12 && (s.right & OUT_R) !== 0)) keep = true;
          }
          if (!keep && !behind) {
            const o2 = (f[i + 20] - wall.ax) * wall.nx + (f[i + 22] - wall.az) * wall.nz;
            if (Math.min(o, o2) < -0.08 && Math.max(o, o2) < 0.01 && drips.holds(v0)) flags = REVEAL;
          }
        }
        if (!keep) {
          const base = wall.ax * tx + wall.az * tz, tm = ((x0 - base) + (x1 - base)) / 2, R = wall.runs;
          let street = false;
          for (let r = 0; r < R.length; r++) {
            const run = R[r];
            if (tm >= run.s0 - 0.01 && tm <= run.s1 + 0.01) {
              if (run.hide > (s.grounded ? run.g0 : -Infinity) && y1 > run.hide) floorY = run.hide;
              street = !!run.street;
              break;
            }
          }
          if (wall.back && !street) worn = w1;
        }
      }
    }

    let area = -1;
    if (!keep && flags === 0) {
      const big = Math.max(W, H), small = Math.min(W, H);
      if (big > 0.25 && small > 0.04 && (upright || (ny > 0.9 && small < 6)) && !isSkin(style) && even(f, v1, nx, nz)) {
        area = areaOf(f, idx, k0, k);
        if (area > W * H * 0.97) flags = TRIM;
      }
    }
    const kind = !upright ? cls : behind ? 8 : flags === REVEAL ? 7 : worn !== w0 ? 6 : kindOf(wall !== undefined, flags === TRIM);
    const probe = !keep && witness[kind] === undefined;
    if (keep || probe) {
      if (area < 0) area = areaOf(f, idx, k0, k);
      const F = record(v0, v1, nx, ny, nz, x0, x1, y0, y1, area, wall?.s);
      faces.push(F);
      if (keep) continue;
      witness[kind] = F; lean[kind] = cls;
    } else {
      if (upright) { if (v0 !== upB) { if (upA >= 0) ups.push(upA, upB); upA = v0; } upB = v1; }
    }

    const trim = flags === TRIM, lip = trim ? y1 : y1 + 60;
    const measured = floorY !== floorY;
    let prof: Float32Array | undefined, pn = 0;
    if (measured && wall !== undefined) { prof = wall.prof ??= profileOf(wall.s, groundY); pn = prof.length - 1; }
    const grounded = measured && wall === undefined && upright && y0 < low;
    for (let p = i, q = q0; p < end; p += 10, q += STRIDE) {
      const x = f[p], y = f[p + 1], z = f[p + 2];
      let g = floorY;
      if (measured) {
        if (prof !== undefined) {
          const t = (x - wall!.ax) * wall!.tx + (z - wall!.az) * wall!.tz;
          const u = Math.max(0, Math.min(pn - 1e-4, (t / wall!.len) * pn)), c = Math.floor(u);
          g = prof[c] + (prof[c + 1] - prof[c]) * (u - c);
        } else if (grounded) {
          const gx = Math.round(x / 2), gz = Math.round(z / 2), key = gx * 100000 + gz;
          if (key !== lastKey) {
            spot ??= new Map();
            let s = spot.get(key);
            if (s === undefined) spot.set(key, (s = groundY(gx * 2, gz * 2)));
            lastKey = key; lastG = s;
          }
          g = lastG;
        } else g = -1e3;
      }
      held[q] = g < -999 ? OPEN : fix(y - g);
      held[q + 1] = upright ? fix(lip - y) : OPEN;
      if (trim) {
        const u = x * tx + z * tz, w = tilt < 0.7 ? y : x * ny * tz - z * ny * tx;
        held[q + 2] = fix(u - x0); held[q + 3] = fix(x1 - u); held[q + 4] = fix(w - y0); held[q + 5] = fix(y1 - w);
      } else { held[q + 2] = OPEN; held[q + 3] = OPEN; held[q + 4] = OPEN; held[q + 5] = OPEN; }
      held[q + 6] = flags; held[q + 7] = worn;
    }
  }
  if (upA >= 0) ups.push(upA, upB);

  function* again(list: F[]): Generator<F> {
    const had = new Set(list.map((F) => F.v0));
    for (let a = i0; a < i1;) {
      const b = walk(idx, a, i1), v0 = span[0], v1 = span[1], k0 = a;
      a = b;
      if (had.has(v0)) continue;
      const i = v0 * 10, l = 1 / (Math.sqrt(f[i + 3] * f[i + 3] + f[i + 4] * f[i + 4] + f[i + 5] * f[i + 5]) || 1);
      const nx = f[i + 3] * l, ny = f[i + 4] * l, nz = f[i + 5] * l, h = Math.sqrt(nx * nx + nz * nz), tx = h > 0.05 ? nz / h : 1, tz = h > 0.05 ? -nx / h : 0;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let p = i; p < v1 * 10; p += 10) {
        const x = f[p] * tx + f[p + 2] * tz, y = Math.abs(ny) < 0.7 ? f[p + 1] : f[p] * ny * tz - f[p + 2] * ny * tx;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      yield record(v0, v1, nx, ny, nz, x0, x1, y0, y1, areaOf(f, idx, k0, b), Math.abs(ny) > 0.3 ? undefined : wallAt(i, nx, nz, (y0 + y1) / 2)?.s);
    }
  }

  return {
    *rest(list: F[], dst: Int16Array) {
      const more: (number | undefined)[] = [undefined, undefined, undefined];
      let agree = true, above = -1;
      for (let c = 0; c < witness.length; c++) {
        const F = witness[c];
        if (!F) continue;
        yield F;
        const a = F.v0 * STRIDE, d = dst[a + 7] - held[a + 7 - shift], was = more[lean[c]], bits = dst[a + 6] & ABOVE;
        if (was === undefined) more[lean[c]] = d; else if (was !== d) agree = false;
        if (d && lean[c]) agree = false;
        if (above < 0) above = bits; else if (above !== bits) agree = false;
        for (let q = a; q < F.v1 * STRIDE; q++) {
          const ch = q & 7, mine = held[q - shift];
          if (dst[q] !== (ch === 7 ? mine + d : ch === 6 ? ((mine | bits) << 16) >> 16 : mine)) agree = false;
        }
      }
      if (agree) {
        const d = more[0];
        if (d) for (let r = 0; r < ups.length; r += 2) for (let q = ups[r] * STRIDE - shift + 7, e = ups[r + 1] * STRIDE - shift; q < e; q += STRIDE) held[q] += d;
        if (above > 0) for (let q = 6, e = (last - from) * STRIDE; q < e; q += STRIDE) if (held[q + 1] !== 0) held[q] |= above;
        for (const F of witness) if (F) held.set(dst.subarray(F.v0 * STRIDE, F.v1 * STRIDE), F.v0 * STRIDE - shift);
        dst.set(held.subarray(0, (last - from) * STRIDE), shift);
      } else looseFit.on = false;
      spare = held;
      if (!agree) yield* again(list);
      const seen = new Set(witness);
      for (const F of list) if (!seen.has(F)) yield F;
    },
  };
}
