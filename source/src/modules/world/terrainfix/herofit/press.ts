

export const SPACING = 0.5;
export const UNIT = 0.002;
const LYING = 0.8;

const KNEE = 0.03;

export interface Press { i: number; j: number; w: number; h: number; base: number; d: Uint8Array; c: Int16Array }

type Arr = Float32Array | Int8Array | Uint8Array | Uint16Array | Int16Array;
interface Soup { pos: Float32Array; idx: Uint32Array; col?: Uint8Array; tiles?: Float32Array; [k: string]: unknown }

const BLOCK = 8;

export class Presses {
  readonly list: Press[];
  readonly box = [Infinity, Infinity, -Infinity, -Infinity];
  private blocks = new Map<number, Press[]>();
  constructor(list: Press[]) {
    this.list = list;
    for (const p of list) {
      const [x0, z0, x1, z1] = boxOf(p), B = this.box;
      B[0] = Math.min(B[0], x0); B[1] = Math.min(B[1], z0); B[2] = Math.max(B[2], x1); B[3] = Math.max(B[3], z1);
      for (let a = Math.floor(x0 / BLOCK); a <= Math.floor(x1 / BLOCK); a++) for (let b = Math.floor(z0 / BLOCK); b <= Math.floor(z1 / BLOCK); b++) {
        const k = key(a, b), l = this.blocks.get(k);
        if (l) l.push(p); else this.blocks.set(k, [p]);
      }
    }
  }
  private top = 0;
  drop(x: number, z: number) {
    const l = this.blocks.get(key(Math.floor(x / BLOCK), Math.floor(z / BLOCK)));
    if (!l) return 0;
    let best = 0;
    for (const p of l) {
      const u = x / SPACING - p.i, v = z / SPACING - p.j;
      if (u < 0 || v < 0 || u > p.w - 1 || v > p.h - 1) continue;
      const a = Math.min(p.w - 2, Math.floor(u)), b = Math.min(p.h - 2, Math.floor(v)), s = u - a, t = v - b, k = b * p.w + a, d = p.d;
      const r = (d[k] * (1 - s) + d[k + 1] * s) * (1 - t) + (d[k + p.w] * (1 - s) + d[k + p.w + 1] * s) * t;
      if (r > best) { best = r; const c = p.c; this.top = p.base + ((c[k] * (1 - s) + c[k + 1] * s) * (1 - t) + (c[k + p.w] * (1 - s) + c[k + p.w + 1] * s) * t) * UNIT; }
    }
    return best * UNIT;
  }
  sink(x: number, y: number, z: number) {
    const d = this.drop(x, z);
    if (d <= 0) return y;
    const knee = this.top - KNEE;
    if (y <= knee) return y;
    return y >= this.top + d ? y - d : knee + ((y - knee) * KNEE) / (KNEE + d);
  }
  touches(x0: number, z0: number, x1: number, z1: number) {
    const B = this.box;
    if (x1 < B[0] || x0 > B[2] || z1 < B[1] || z0 > B[3]) return false;
    const a0 = Math.floor(Math.max(x0, B[0]) / BLOCK), a1 = Math.floor(Math.min(x1, B[2]) / BLOCK), b0 = Math.floor(Math.max(z0, B[1]) / BLOCK), b1 = Math.floor(Math.min(z1, B[3]) / BLOCK);
    for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) {
      const l = this.blocks.get(key(a, b));
      if (l) for (const p of l) {
        const i0 = Math.max(0, Math.floor(x0 / SPACING) - p.i), i1 = Math.min(p.w - 1, Math.ceil(x1 / SPACING) - p.i);
        if (i1 < i0) continue;
        const j0 = Math.max(0, Math.floor(z0 / SPACING) - p.j), j1 = Math.min(p.h - 1, Math.ceil(z1 / SPACING) - p.j);
        for (let j = j0; j <= j1; j++) for (let k = j * p.w + i0, e = j * p.w + i1; k <= e; k++) if (p.d[k]) return true;
      }
    }
    return false;
  }
  bends(ax: number, ay: number, az: number, bx: number, by: number, bz: number, tol: number) {
    if (ax > bx || (ax === bx && (az > bz || (az === bz && ay > by)))) { const x = ax, y = ay, z = az; ax = bx; ay = by; az = bz; bx = x; by = y; bz = z; }
    if (!this.touches(ax, Math.min(az, bz), bx, Math.max(az, bz))) return false;
    const dx = bx - ax, dz = bz - az, n = Math.min(256, Math.max(2, Math.ceil(Math.hypot(dx, dz) / (SPACING / 2))));
    const d0 = ay - this.sink(ax, ay, az), d1 = by - this.sink(bx, by, bz);
    for (let k = 1; k < n; k++) {
      const t = k / n, y = ay + (by - ay) * t, e = y - this.sink(ax + dx * t, y, az + dz * t) - (d0 + (d1 - d0) * t);
      if (e > tol || e < -tol * 3) return true;
    }
    return false;
  }
  near(x: number, z: number, size: number, reach = 60) {
    const l = this.list.filter((p) => { const [x0, z0, x1, z1] = boxOf(p); return x1 >= x - reach && x0 <= x + size + reach && z1 >= z - reach && z0 <= z + size + reach; });
    return l.length ? new Presses(l) : undefined;
  }
}

const key = (a: number, b: number) => (a + 4096) * 8192 + b + 4096;
const boxOf = (p: Press) => [p.i * SPACING, p.j * SPACING, (p.i + p.w - 1) * SPACING, (p.j + p.h - 1) * SPACING];

export function pressMesh<T extends { pos: Float32Array; idx: Uint32Array }>(mesh: T | null | undefined, P: Presses, grade: (x: number, z: number) => number, fine = SPACING): T | null | undefined {
  if (!mesh) return mesh;
  const m = mesh as unknown as Soup, I = m.idx, n = m.pos.length / 3;
  const [x0, z0, x1, z1] = P.box;

  const keys = Object.keys(m).filter((k) => k !== 'idx' && k !== 'tiles' && ArrayBuffer.isView(m[k]));
  const src = keys.map((k) => m[k] as Arr), stride = src.map((s) => s.length / n), add: number[][] = keys.map(() => []);
  const pk = keys.indexOf('pos'), pos = m.pos, grow = add[pk];
  let count = n;
  const X = (v: number) => (v < n ? pos[v * 3] : grow[(v - n) * 3]);
  const Y = (v: number) => (v < n ? pos[v * 3 + 1] : grow[(v - n) * 3 + 1]);
  const Z = (v: number) => (v < n ? pos[v * 3 + 2] : grow[(v - n) * 3 + 2]);
  const get = (j: number, v: number, c: number) => (v < n ? src[j][v * stride[j] + c] : add[j][(v - n) * stride[j] + c]);
  const coded = (j: number, c: number) => ((keys[j] === 'col' || keys[j] === 'aux') && c === 3) || keys[j] === 'cell';
  const mids = new Map<number, number>();
  const mid = (a: number, b: number) => {
    const lo = Math.min(a, b), hi = Math.max(a, b), k = lo * 4194304 + hi, had = mids.get(k);
    if (had !== undefined) return had;
    for (let j = 0; j < keys.length; j++) {
      const s = stride[j], whole = !(src[j] instanceof Float32Array);
      for (let c = 0; c < s; c++) {
        const u = get(j, lo, c), w = get(j, hi, c);
        const v = coded(j, c) ? u : (u + w) / 2;
        add[j].push(j === pk ? Math.fround(v) : whole ? Math.round(v) : v);
      }
    }
    mids.set(k, count);
    return count++;
  };

  const out: number[] = [];
  const f2 = fine * fine;
  const halves = (a: number, b: number) => {
    const ax = X(a), az = Z(a), bx = X(b), bz = Z(b), dx = bx - ax, dz = bz - az;
    return dx * dx + dz * dz > f2 && P.bends(ax, Y(a), az, bx, Y(b), bz, fine > SPACING ? 0.02 : 0.006);
  };
  const split = (a: number, b: number, c: number, depth: number) => {
    if (depth > 16) { out.push(a, b, c); return; }
    const ab = halves(a, b), bc = halves(b, c), ca = halves(c, a), k = +ab + +bc + +ca;
    if (k === 0) {
      const ax = X(a), az = Z(a), bx = X(b), bz = Z(b), cx = X(c), cz = Z(c);
      if (Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) > f2 * 2 && dips(a, b, c)) return fan(a, b, c, depth);
      out.push(a, b, c); return;
    }
    if (k === 3) {
      const p = mid(a, b), q = mid(b, c), r = mid(c, a);
      split(a, p, r, depth + 1); split(p, b, q, depth + 1); split(r, q, c, depth + 1); split(p, q, r, depth + 1);
      return;
    }
    if (k === 1) {
      const [A, B, C] = ab ? [a, b, c] : bc ? [b, c, a] : [c, a, b], p = mid(A, B);
      split(A, p, C, depth + 1); split(p, B, C, depth + 1);
      return;
    }
    const [A, B, C] = !ca ? [a, b, c] : !ab ? [b, c, a] : [c, a, b], p = mid(A, B), q = mid(B, C);
    split(p, B, q, depth + 1); split(A, p, q, depth + 1); split(A, q, C, depth + 1);
  };
  const dips = (a: number, b: number, c: number) => {
    const ax = X(a), ay = Y(a), az = Z(a), bx = X(b), by = Y(b), bz = Z(b), cx = X(c), cy = Y(c), cz = Z(c);
    const da = ay - P.sink(ax, ay, az), db = by - P.sink(bx, by, bz), dc = cy - P.sink(cx, cy, cz);
    const n = Math.min(12, Math.ceil(Math.max(Math.hypot(bx - ax, bz - az), Math.hypot(cx - ax, cz - az), Math.hypot(cx - bx, cz - bz)) / fine));
    for (let i = 1; i < n; i++) for (let j = 1; i + j < n; j++) {
      const u = i / n, v = j / n;
      const y = ay + (by - ay) * u + (cy - ay) * v;
      if (y - P.sink(ax + (bx - ax) * u + (cx - ax) * v, y, az + (bz - az) * u + (cz - az) * v) - (da + (db - da) * u + (dc - da) * v) > 0.008) return true;
    }
    return false;
  };
  const fan = (a: number, b: number, c: number, depth: number) => {
    for (let j = 0; j < keys.length; j++) {
      const s = stride[j], whole = !(src[j] instanceof Float32Array);
      for (let q = 0; q < s; q++) {
        const v = coded(j, q) ? get(j, a, q) : (get(j, a, q) + get(j, b, q) + get(j, c, q)) / 3;
        add[j].push(j === pk ? Math.fround(v) : whole ? Math.round(v) : v);
      }
    }
    const o = count++;
    split(a, b, o, depth + 1); split(b, c, o, depth + 1); split(c, a, o, depth + 1);
  };

  let remap: Int32Array | undefined;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2];
    if (remap) remap[i / 3] = out.length;
    const ax = pos[a * 3], az = pos[a * 3 + 2], bx = pos[b * 3], bz = pos[b * 3 + 2], cx = pos[c * 3], cz = pos[c * 3 + 2];
    const l0 = Math.min(ax, bx, cx), l1 = Math.max(ax, bx, cx), m0 = Math.min(az, bz, cz), m1 = Math.max(az, bz, cz);
    if (!P.touches(l0, m0, l1, m1) || Math.min(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1]) > grade((ax + bx + cx) / 3, (az + bz + cz) / 3) + LYING) {
      out.push(a, b, c); continue;
    }
    if (!remap) { remap = new Int32Array(I.length / 3 + 1); for (let k = 0; k <= i / 3; k++) remap[k] = k * 3; }
    split(a, b, c, 0);
  }
  if (!remap) return mesh;
  remap[I.length / 3] = out.length;
  keys.forEach((k, j) => {
    const s = src[j], C = s.constructor as new (n: number) => Arr, d = new C(s.length + add[j].length);
    d.set(s); d.set(add[j], s.length); m[k] = d;
  });
  const Q = m.pos;
  for (let v = 0; v < Q.length; v += 3) {
    const x = Q[v], z = Q[v + 2];
    if (x < x0 || x > x1 || z < z0 || z > z1) continue;
    if (Q[v + 1] < grade(x, z) + LYING + 0.4) Q[v + 1] = P.sink(x, Q[v + 1], z);
  }
  m.idx = new Uint32Array(out);
  const t = m.tiles, at = (i: number) => remap![Math.min(I.length, i) / 3 | 0];
  if (t) for (let k = 0; k + 3 < t.length; k += 8) for (const o of [0, 2]) { const s = at(t[k + o]), e = at(t[k + o] + t[k + o + 1]); t[k + o] = s; t[k + o + 1] = e - s; }
  return mesh;
}

export function pressChunk<D extends { ground: { pos: Float32Array; idx: Uint32Array } | null; trails?: { ground: { pos: Float32Array; idx: Uint32Array } | null; marks: { pos: Float32Array; idx: Uint32Array } | null } }>(d: D, P: Presses | undefined, x: number, z: number, size: number, lod: number, grade: (x: number, z: number) => number): D {
  const near = lod < 2 ? P?.near(x, z, size) : undefined;
  if (!near) return d;
  const fine = lod ? SPACING * 3 : SPACING;
  pressMesh(d.ground, near, grade, fine);
  if (d.trails) { pressMesh(d.trails.ground, near, grade, fine); pressMesh(d.trails.marks, near, grade, fine); }
  return d;
}

const kept = new WeakMap<object, Presses>();
export function pressesOf(input: { press?: Press[] }) {
  if (!input.press?.length) return undefined;
  let p = kept.get(input.press);
  if (!p) kept.set(input.press, (p = new Presses(input.press)));
  return p;
}

export function pressWear<P extends { v: Float32Array; i: Uint32Array; x: number; z: number; r: number }>(p: P | null, input: { press?: Press[] }, stride: number, grade: (x: number, z: number) => number): P | null {
  const all = p && pressesOf(input);
  if (!p || !all || !all.touches(p.x - p.r, p.z - p.r, p.x + p.r, p.z + p.r)) return p;
  const n = p.v.length / stride, w = stride - 3, pos = new Float32Array(n * 3), rest = new Float32Array(n * w);
  for (let k = 0; k < n; k++) { pos.set(p.v.subarray(k * stride, k * stride + 3), k * 3); rest.set(p.v.subarray(k * stride + 3, k * stride + stride), k * w); }
  const m = { pos, rest, idx: p.i };
  pressMesh(m, all.near(p.x - p.r, p.z - p.r, 2 * p.r, 0) ?? all, grade);
  if (m.pos === pos) return p;
  const N = m.pos.length / 3, v = new Float32Array(N * stride);
  for (let k = 0; k < N; k++) { v.set(m.pos.subarray(k * 3, k * 3 + 3), k * stride); v.set(m.rest.subarray(k * w, k * w + w), k * stride + 3); }
  return { ...p, v, i: m.idx };
}
