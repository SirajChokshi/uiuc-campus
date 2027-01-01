
import type { Bounds, XZ } from './data.ts';

export interface InsetVolume { polygon: XZ[]; bottom: number; top: number }
export interface InsetSpec { building: string; host: string | null; volumes: InsetVolume[] }
export interface Soup { pos: Float32Array; idx: Uint32Array }

export const SLACK = 0.005;
const TINY = 1e-9;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pt = (v: unknown): v is XZ => Array.isArray(v) && num(v[0]) && num(v[1]);

export function areaOf(r: readonly XZ[]) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}
const cross = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function tidy(r: readonly XZ[]): XZ[] {
  let out: XZ[] = [];
  for (const p of r) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4) out.push([p[0], p[1]]); }
  while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 1e-4) out.pop();
  for (let again = true; again && out.length > 3;) {
    again = false;
    for (let i = 0; i < out.length; i++) {
      const n = out.length, a = out[(i + n - 1) % n], b = out[i], c = out[(i + 1) % n];
      const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (l < 1e-4 || (Math.abs(cross(a, b, c)) / l < 1e-4 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0)) { out.splice(i, 1); again = true; break; }
    }
  }
  if (areaOf(out) < 0) out = out.reverse();
  return out;
}

export function readInset(raw: unknown, say: (s: string) => void = () => {}): InsetSpec | undefined {
  if (raw === undefined || raw === null) return undefined;
  const r = raw as InsetSpec;
  if (typeof r !== 'object' || typeof r.building !== 'string' || !r.building) { say('inset.building is missing'); return undefined; }
  if (r.host != null && typeof r.host !== 'string') say('inset.host is neither a hero id nor null');
  const given = Array.isArray(r.volumes) ? r.volumes : [];
  const volumes: InsetVolume[] = [];
  for (const v of given) {
    const ring = v && Array.isArray(v.polygon) && v.polygon.length >= 3 && v.polygon.every(pt) ? tidy(v.polygon) : [];
    if (ring.length < 3 || Math.abs(areaOf(ring)) < 1e-3 || !num(v.bottom) || !num(v.top) || v.top - v.bottom < 1e-3) continue;
    volumes.push({ polygon: ring, bottom: v.bottom, top: v.top });
  }
  if (volumes.length < given.length) say(`inset.volumes: ${given.length - volumes.length} malformed entries ignored`);
  if (!volumes.length) { say('inset has no usable volumes'); return undefined; }
  return { building: r.building, host: typeof r.host === 'string' && r.host && r.host !== 'null' ? r.host : null, volumes };
}


const convex = (r: XZ[]) => r.every((b, i) => cross(r[(i + r.length - 1) % r.length], b, r[(i + 1) % r.length]) > -1e-9);

function ears(r: XZ[]): number[][] {
  const left = r.map((_, i) => i), out: number[][] = [];
  const holds = (a: XZ, b: XZ, c: XZ, p: XZ) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  while (left.length > 3) {
    let done = false;
    for (let strict = 1; strict >= 0 && !done; strict--) for (let i = 0; i < left.length && !done; i++) {
      const n = left.length, a = left[(i + n - 1) % n], b = left[i], c = left[(i + 1) % n];
      if (cross(r[a], r[b], r[c]) <= 1e-10) continue;
      if (strict && left.some((k) => k !== a && k !== b && k !== c && holds(r[a], r[b], r[c], r[k]))) continue;
      out.push([a, b, c]); left.splice(i, 1); done = true;
    }
    if (!done) break;
  }
  if (left.length === 3 && cross(r[left[0]], r[left[1]], r[left[2]]) > 1e-10) out.push(left);
  return out;
}

export function convexPieces(ring: readonly XZ[]): XZ[][] {
  const r = tidy(ring);
  if (convex(r)) return [r];
  const parts = ears(r);
  for (let again = true; again;) {
    again = false;
    search: for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const A = parts[i], B = parts[j];
      for (let s = 0; s < A.length; s++) {
        const u = A[s], v = A[(s + 1) % A.length], t = B.indexOf(v);
        if (t < 0 || B[(t + 1) % B.length] !== u) continue;
        const m = [...A.slice(s + 1), ...A.slice(0, s + 1), ...Array.from({ length: B.length - 2 }, (_, k) => B[(t + 2 + k) % B.length])];
        if (!convex(m.map((k) => r[k]))) continue;
        parts[i] = m; parts.splice(j, 1); again = true; break search;
      }
    }
  }
  return parts.map((p) => p.map((k) => r[k]));
}


interface Prism {
  f: Float64Array;
  box: Float64Array;
}

function boxOf(r: readonly XZ[], lo = 0, hi = 0) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  return Float64Array.from([x0, lo, z0, x1, hi, z1]);
}

function prisms(v: InsetVolume): Prism[] {
  const ring = tidy(v.polygon);
  const outer = (a: XZ, b: XZ) => ring.some((p, i) => { const q = ring[(i + 1) % ring.length]; return p[0] === a[0] && p[1] === a[1] && q[0] === b[0] && q[1] === b[1]; });
  return convexPieces(ring).map((r) => {
    const f = [0, 1, 0, -v.bottom + SLACK, 0, -1, 0, v.top + SLACK];
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
      f.push(nx, 0, nz, -(nx * a[0] + nz * a[1]) + (outer(a, b) ? SLACK : 0));
    });
    return { f: Float64Array.from(f), box: boxOf(r, v.bottom, v.top) };
  });
}

function inRing(r: readonly XZ[], x: number, z: number) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function toRing(r: readonly XZ[], x: number, z: number) {
  let best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, az] = r[j], ex = r[i][0] - ax, ez = r[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return best;
}

const overlap = (a: ArrayLike<number>, b: ArrayLike<number>, pad = 0) => a[0] <= b[3] + pad && a[3] >= b[0] - pad && a[1] <= b[4] + pad && a[4] >= b[1] - pad && a[2] <= b[5] + pad && a[5] >= b[2] - pad;

interface C { x: number; y: number; z: number; s: number; t: number; id: number }
const lerp = (a: C, b: C, k: number): C => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, s: a.s + (b.s - a.s) * k, t: a.t + (b.t - a.t) * k, id: -1 });

function side(poly: C[], f: Float64Array, o: number, sign: number): C[] | null {
  const nx = f[o] * sign, ny = f[o + 1] * sign, nz = f[o + 2] * sign, d = f[o + 3] * sign, out: C[] = [];
  let a = poly[poly.length - 1], da = nx * a.x + ny * a.y + nz * a.z + d;
  for (const b of poly) {
    const db = nx * b.x + ny * b.y + nz * b.z + d;
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) out.push(lerp(a, b, da / (da - db)));
    if (db >= 0) out.push(b);
    a = b; da = db;
  }
  return out.length >= 3 && twice(out) > TINY ? out : null;
}
function twice(p: C[]) {
  let x = 0, y = 0, z = 0;
  for (let i = 1; i + 1 < p.length; i++) {
    const a = p[0], b = p[i], c = p[i + 1], ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    x += uy * vz - uz * vy; y += uz * vx - ux * vz; z += ux * vy - uy * vx;
  }
  return Math.hypot(x, y, z);
}

function where(P: Prism, p: C[]) {
  const f = P.f;
  let all = true;
  for (let o = 0; o < f.length; o += 4) {
    let out = 0;
    for (const c of p) if (f[o] * c.x + f[o + 1] * c.y + f[o + 2] * c.z + f[o + 3] < 0) out++;
    if (out === p.length) return -1;
    if (out) all = false;
  }
  return all ? 1 : 0;
}

export interface Run { cut: InsetCut; start: number; end: number }
export interface Clipped { idx: number[]; base: number; adds: number[]; runs: Run[]; ranges: [number, number][] }

export class InsetCut {
  readonly id: string;
  readonly building: string;
  readonly host: string | null;
  readonly volumes: InsetVolume[];
  readonly tenants: string[];
  opens: boolean;
  readonly box: Float64Array;
  readonly bounds: Bounds;
  open = false;
  doors: { at: XZ; said: XZ; yaw: number; y?: number }[] = [];
  readonly prisms: Prism[];
  private watchers = new Set<(open: boolean) => void>();

  constructor(id: string, s: InsetSpec, [ox, oy, oz]: readonly number[], tenants: string[] = [], opens = false) {
    this.id = id; this.building = s.building; this.host = s.host; this.tenants = tenants; this.opens = opens;
    this.volumes = s.volumes.map((v) => ({ polygon: v.polygon.map(([x, z]) => [x + ox, z + oz] as XZ), bottom: v.bottom + oy, top: v.top + oy }));
    this.box = boxOf(this.volumes.flatMap((v) => v.polygon), Math.min(...this.volumes.map((v) => v.bottom)), Math.max(...this.volumes.map((v) => v.top)));
    this.bounds = { minX: this.box[0], minZ: this.box[2], maxX: this.box[3], maxZ: this.box[5] };
    this.prisms = this.volumes.flatMap(prisms);
  }

  has(x: number, y: number, z: number, pad = 0) {
    if (x < this.box[0] - pad || x > this.box[3] + pad || y < this.box[1] - pad || y > this.box[4] + pad || z < this.box[2] - pad || z > this.box[5] + pad) return false;
    return this.volumes.some((v) => y >= v.bottom - pad && y <= v.top + pad && (inRing(v.polygon, x, z) || (pad > 0 && toRing(v.polygon, x, z) <= pad)));
  }
  holds(x: number, y: number, z: number, h = 1.5, pad = 0) {
    if (x < this.box[0] - pad || x > this.box[3] + pad || z < this.box[2] - pad || z > this.box[5] + pad) return false;
    return this.volumes.some((v) => v.bottom <= y + h * 0.5 && v.top >= y + Math.min(h * 0.5, 0.5) && (inRing(v.polygon, x, z) || (pad > 0 && toRing(v.polygon, x, z) <= pad)));
  }
  touches(b: ArrayLike<number>, pad = SLACK) { return overlap(this.box, b, pad); }

  set(open: boolean) {
    if (open === this.open) return;
    this.open = open;
    for (const w of [...this.watchers]) w(open);
  }
  watch(w: (open: boolean) => void) { this.watchers.add(w); w(this.open); return () => { this.watchers.delete(w); }; }
}

export const overlapBox = (a: Float64Array, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
  a[0] <= x1 + SLACK && a[3] >= x0 - SLACK && a[1] <= y1 + SLACK && a[4] >= y0 - SLACK && a[2] <= z1 + SLACK && a[5] >= z0 - SLACK;

export function clipTriangles(cuts: readonly InsetCut[], pos: ArrayLike<number>, stride: number, idx: ArrayLike<number> | null, ranges: readonly (readonly [number, number])[], m?: ArrayLike<number>, base = Math.floor(pos.length / stride)): Clipped | null {
  const U = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const c of cuts) for (let k = 0; k < 3; k++) { U[k] = Math.min(U[k], c.box[k] - SLACK); U[k + 3] = Math.max(U[k + 3], c.box[k + 3] + SLACK); }
  const e = !m ? null : m.length === 3 ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, m[0], m[1], m[2], 1] : m;
  const W = new Float64Array(9);
  const load = (k: number, i: number) => {
    const o = i * stride, x = pos[o], y = pos[o + 1], z = pos[o + 2];
    if (!e) { W[k] = x; W[k + 1] = y; W[k + 2] = z; return; }
    W[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; W[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; W[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  };
  const out: Clipped = { idx: [], base, adds: [], runs: [], ranges: [] };
  let hit = false, next = base;
  const seen = new Map<string, number>();
  for (const [from, to] of ranges) {
    const start = out.idx.length, gone = cuts.map(() => [] as number[]);
    for (let i = from; i + 2 < to; i += 3) {
      const a = idx ? idx[i] : i, b = idx ? idx[i + 1] : i + 1, c = idx ? idx[i + 2] : i + 2;
      load(0, a); load(3, b); load(6, c);
      const x0 = Math.min(W[0], W[3], W[6]), y0 = Math.min(W[1], W[4], W[7]), z0 = Math.min(W[2], W[5], W[8]), x1 = Math.max(W[0], W[3], W[6]), y1 = Math.max(W[1], W[4], W[7]), z1 = Math.max(W[2], W[5], W[8]);
      if (x1 < U[0] || x0 > U[3] || y1 < U[1] || y0 > U[4] || z1 < U[2] || z0 > U[5]) { out.idx.push(a, b, c); continue; }
      let keep: C[][] | null = null;
      const tri = (): C[] => [{ x: W[0], y: W[1], z: W[2], s: 0, t: 0, id: a }, { x: W[3], y: W[4], z: W[5], s: 1, t: 0, id: b }, { x: W[6], y: W[7], z: W[8], s: 0, t: 1, id: c }];
      let T: C[] | null = null;
      seen.clear();
      const id = (q: C) => {
        if (q.id >= 0) return q.id;
        const key = `${Math.round(q.s * 1e7)},${Math.round(q.t * 1e7)}`;
        let n = seen.get(key);
        if (n === undefined) { seen.set(key, (n = next++)); out.adds.push(a, b, c, q.s, q.t); }
        return (q.id = n);
      };
      const emit = (into: number[], p: C[]) => { const o = id(p[0]); for (let k = 1; k + 1 < p.length; k++) into.push(o, id(p[k]), id(p[k + 1])); };
      for (let n = 0; n < cuts.length; n++) {
        const cut = cuts[n];
        if (!overlapBox(cut.box, x0, y0, z0, x1, y1, z1)) continue;
        for (const P of cut.prisms) {
          if (!overlapBox(P.box, x0, y0, z0, x1, y1, z1)) continue;
          const list: C[][] = keep ?? [(T ??= tri())];
          let rest: C[][] | null = null;
          for (let j = 0; j < list.length; j++) {
            const p = list[j], w = where(P, p);
            let inner: C[] | null = w === 1 ? p : null;
            if (w === 0) { inner = p; for (let o = 0; o < P.f.length && inner; o += 4) inner = side(inner, P.f, o, 1); }
            if (!inner) { rest?.push(p); continue; }
            rest ??= list.slice(0, j);
            if (w === 0) {
              let r: C[] | null = p;
              for (let o = 0; o < P.f.length && r; o += 4) {
                const left = side(r, P.f, o, -1);
                if (left) { rest.push(left); r = side(r, P.f, o, 1); }
              }
            }
            emit(gone[n], inner);
          }
          if (rest) keep = rest;
          if (keep && !keep.length) break;
        }
      }
      if (!keep) { out.idx.push(a, b, c); continue; }
      hit = true;
      for (const p of keep) emit(out.idx, p);
    }
    gone.forEach((g, n) => {
      if (!g.length) return;
      out.runs.push({ cut: cuts[n], start: out.idx.length, end: out.idx.length + g.length });
      for (const v of g) out.idx.push(v);
    });
    out.ranges.push([start, out.idx.length]);
  }
  return hit ? out : null;
}

type Arr = Float32Array | Float64Array | Uint8Array | Uint8ClampedArray | Int8Array | Uint16Array | Int16Array | Uint32Array | Int32Array;
export function grow<T extends Arr>(src: T, stride: number, c: Clipped, flat = 0, unit = -1): T {
  const n = c.adds.length / 5, out = new (src.constructor as new (n: number) => T)((c.base + n) * stride);
  out.set(src.subarray(0, c.base * stride));
  const round = !(src instanceof Float32Array || src instanceof Float64Array);
  for (let i = 0; i < n; i++) {
    const q = i * 5, a = c.adds[q] * stride, b = c.adds[q + 1] * stride, d = c.adds[q + 2] * stride, s = c.adds[q + 3], t = c.adds[q + 4], o = (c.base + i) * stride;
    for (let k = 0; k < stride; k++) {
      if (flat & (1 << k)) { out[o + k] = src[a + k]; continue; }
      const v = src[a + k] * (1 - s - t) + src[b + k] * s + src[d + k] * t;
      out[o + k] = round ? Math.round(v) : v;
    }
    if (unit >= 0 && !round) {
      const j = o + unit, l = Math.hypot(out[j], out[j + 1], out[j + 2]);
      if (l > 1e-6) { out[j] /= l; out[j + 1] /= l; out[j + 2] /= l; }
    }
  }
  return out;
}

export function cutSoup(s: Soup, cuts: readonly InsetCut[], m?: ArrayLike<number>): Soup {
  const c = cuts.length ? clipTriangles(cuts, s.pos, 3, s.idx, [[0, s.idx.length]], m) : null;
  return c ? { pos: grow(s.pos, 3, c), idx: Uint32Array.from(c.idx.slice(0, c.runs[0].start)) } : s;
}

export function joinSoups(list: Soup[]): Soup {
  if (list.length === 1) return list[0];
  const pos = new Float32Array(list.reduce((n, s) => n + s.pos.length, 0)), idx = new Uint32Array(list.reduce((n, s) => n + s.idx.length, 0));
  let v = 0, i = 0;
  for (const s of list) { pos.set(s.pos, v); for (let k = 0; k < s.idx.length; k++) idx[i + k] = s.idx[k] + v / 3; v += s.pos.length; i += s.idx.length; }
  return { pos, idx };
}

export function lining(cut: InsetCut, inside: (x: number, z: number) => boolean, top: number, bottom = -Infinity): Soup {
  const pos: number[] = [], idx: number[] = [];
  const quad = (p: number[][]) => { const o = pos.length / 3; for (const q of p) pos.push(...q); idx.push(o, o + 1, o + 2, o, o + 2, o + 3, o, o + 2, o + 1, o, o + 3, o + 2); };
  const off = 0.4;
  for (const v of cut.volumes) {
    const lo = Math.max(v.bottom, bottom), hi = Math.min(v.top, top), r = v.polygon;
    if (hi <= lo) continue;
    for (let i = 0; i < r.length; i++) {
      const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length], l = Math.hypot(bx - ax, bz - az), nx = (bz - az) / l, nz = -(bx - ax) / l, n = Math.max(1, Math.ceil(l / 0.5));
      const mid = Math.min(Math.max((lo + hi) / 2, v.bottom + 0.1), v.bottom + 1.5);
      let from = -1;
      for (let k = 0; k <= n; k++) {
        const u = (k + 0.5) / n, x = ax + (bx - ax) * u + nx * off, z = az + (bz - az) * u + nz * off;
        const on = k < n && inside(x, z) && !cut.has(x, mid, z);
        if (on && from < 0) from = k;
        if (!on && from >= 0) {
          const p = from / n, q = k / n, x0 = ax + (bx - ax) * p, z0 = az + (bz - az) * p, x1 = ax + (bx - ax) * q, z1 = az + (bz - az) * q;
          quad([[x0, lo, z0], [x1, lo, z1], [x1, hi, z1], [x0, hi, z0]]);
          from = -1;
        }
      }
    }
    if (v.top < top) for (const piece of convexPieces(r)) {
      const cx = piece.reduce((s, p) => s + p[0], 0) / piece.length, cz = piece.reduce((s, p) => s + p[1], 0) / piece.length;
      if (!inside(cx, cz) || cut.has(cx, v.top + 0.2, cz)) continue;
      const o = pos.length / 3;
      for (const [x, z] of piece) pos.push(x, v.top, z);
      for (let k = 1; k + 1 < piece.length; k++) idx.push(o, o + k, o + k + 1, o, o + k + 1, o + k);
    }
  }
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
}

export function openSoup(s: Soup, cuts: readonly InsetCut[], host?: { id: string; inside: (x: number, z: number) => boolean; top: number; bottom?: number }): Soup {
  const on = cuts.filter((c) => c.opens);
  if (!on.length) return s;
  const rest = cutSoup(s, on), own = host ? on.filter((c) => c.building === host.id) : [];
  return own.length ? joinSoups([rest, ...own.map((c) => lining(c, host!.inside, host!.top, host!.bottom))]) : rest;
}


export class Insets {
  readonly list: InsetCut[];
  readonly changed = new Set<() => void>();
  constructor(list: InsetCut[]) { this.list = list; }
  get any() { return this.list.length > 0; }
  of(id: string) { return this.list.find((c) => c.id === id); }
  set(id: string, open: boolean) {
    const c = this.of(id);
    if (!c || c.open === open) return;
    c.set(open);
    for (const f of this.changed) f();
  }
  drop(id: string) { const i = this.list.findIndex((c) => c.id === id); if (i >= 0) this.list.splice(i, 1); }
  cuts(x: number, y: number, z: number, pad = 0) { for (const c of this.list) if (c.has(x, y, z, pad)) return true; return false; }
  holds(x: number, y: number, z: number, h = 1.5, pad = 0) { for (const c of this.list) if (c.holds(x, y, z, h, pad)) return true; return false; }
  opened(x: number, y: number, z: number) { return this.list.some((c) => c.opens && c.has(x, y, z)); }
  doorway(at: XZ, reach = 0.5) {
    let best: (InsetCut['doors'][number] & { cut: InsetCut }) | undefined;
    for (const cut of this.list) for (const d of cut.doors) { const g = Math.hypot(d.at[0] - at[0], d.at[1] - at[1]); if (g < reach) { reach = g; best = { cut, ...d }; } }
    return best;
  }
  owns(tenant: string | undefined) { return !!tenant && this.list.some((c) => c.tenants.includes(tenant)); }
  near(b: Bounds, pad = 0) { return this.list.filter((c) => c.box[0] <= b.maxX + pad && c.box[3] >= b.minX - pad && c.box[2] <= b.maxZ + pad && c.box[5] >= b.minZ - pad); }
  around(x: number, z: number, r: number, except?: string) { return this.list.filter((c) => c.id !== except && Math.hypot(Math.max(c.box[0] - x, 0, x - c.box[3]), Math.max(c.box[2] - z, 0, z - c.box[5])) <= r); }
}

interface Entry { id: string; extra?: Record<string, unknown>; maps?: Record<string, string> }
interface Source {
  assets?: { find?(category: string): readonly unknown[] } | null;
  config?: { params?: URLSearchParams };
  data?: { buildings?: readonly { id: string }[] };
}
const NONE = new Insets([]);
const known = new WeakMap<object, Insets>();

export function insetsOf(ctx: Source | null | undefined): Insets {
  if (!ctx?.assets?.find) return NONE;
  const had = known.get(ctx);
  if (had) return had;
  const list: InsetCut[] = [];
  if (!ctx.config?.params?.get('skip')?.split(',').includes('heroes')) {
    let ids: Set<string> | undefined;
    for (const e of ctx.assets.find('heroes') as readonly Entry[]) {
      const h = e.extra?.hero as { origin?: number[]; inset?: unknown; ownsStorefronts?: unknown; collision?: string } | undefined;
      if (!h?.inset || !Array.isArray(h.origin) || h.origin.length < 3 || !h.origin.slice(0, 3).every(num)) continue;
      const s = readInset(h.inset);
      if (!s) continue;
      ids ??= ctx.data?.buildings && new Set(ctx.data.buildings.map((b) => b.id));
      if (ids && !ids.has(s.building)) continue;
      const t = h.ownsStorefronts, tenants = (Array.isArray(t) ? t : [t]).filter((q): q is string => typeof q === 'string' && !!q);
      list.push(new InsetCut(e.id, s, h.origin, tenants, h.collision === 'own' && !!e.maps?.collider));
    }
  }
  const made = list.length ? new Insets(list) : NONE;
  known.set(ctx, made);
  return made;
}
