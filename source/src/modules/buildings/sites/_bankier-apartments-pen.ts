import { FINISH } from '../realism/fvl/porch-kit/finish.ts';
import { ALL, B, Brush, L, R, T, hash, type P2 } from '../realism/mf-parts-core.ts';
import { MODE, SURF, at, shade, type Edge, type MassSite, type MeshBuf, type P3, type Surf } from './_api.ts';
import { lettering, type Lettering } from './_bankier-apartments-letters.ts';

export const sf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const FRAME = 0x3b332c, BRONZE = sf(FRAME), BRONZE_IN = sf(0x463c33), GASKET = sf(0x1c1a18);
export const STEEL = sf(0xb4b6b8, SURF.metal), IRON = sf(0x3a3b3d, SURF.metal);
export const LAMP = sf(0xffd9a6, SURF.lamp), SLAB = sf(0x9d988f, SURF.concrete), WHITE = sf(0xf1efe9);
export const PAPER = sf(0xe9e7e1);

export const GRAIN = 1.8;

export type Bend = [number, number, number, number];

export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const p = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * a, q = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * a;
  return p + (q - p) * b;
}

export function laid(m: MeshBuf, box: { minX: number; maxX: number; minZ: number; maxZ: number }, pad: number, f: (t: number) => void) {
  for (let t = m.ni - 3, miss = 0; t >= 0 && miss < 400; t -= 3) {
    const i = m.idx[t] * 10, x = m.f[i], z = m.f[i + 2];
    if (x < box.minX - pad || x > box.maxX + pad || z < box.minZ - pad || z > box.maxZ + pad) { miss++; continue; }
    miss = 0; f(t);
  }
}
export const colorAt = (m: MeshBuf, v: number) => (m.c[v * 4] << 16) | (m.c[v * 4 + 1] << 8) | m.c[v * 4 + 2];
export const drop = (m: MeshBuf, t: number) => { m.idx[t + 1] = m.idx[t + 2] = m.idx[t]; };

export class Pen extends Brush {
  readonly k: MassSite;
  fine = -1;
  constructor(k: MassSite, e: Edge) {
    super();
    this.k = k; this.on(k.m, e); this.base = k.model.base; this.off = 0;
    this.lod = k.lod > 0 ? Math.min(2, k.lod) : k.fine ? 0 : 1; this.hi = this.lod === 0; this.close = this.hi && k.close;
  }
  override v(s: number, y: number, o: number, ns: number, ny: number, no: number, ao = 1, u?: number, w?: number) {
    const i = super.v(s, y, o, ns, ny, no, ao, u, w);
    if (this.m.surf === this.fine) {
      const f = this.m.f, j = i * 10 + 6;
      if (w === undefined) f[j + 1] -= this.base;
      f[j] *= GRAIN; f[j + 1] *= GRAIN;
    }
    return i;
  }
  wall(s: Surf, k = 1) { this.use(s, k); this.m.bay = this.k.gr; return this; }
  satin(c: number) { this.paint(c, SURF.plain); this.m.style = FINISH.paint; return this; }
  world(s: number, y: number, o: number): P3 { return at(this.e, s, y + this.base, o); }
  flat(s0: number, s1: number, y: number, o0: number, o1: number, up: number, a = 1, b = a) { this.quad([s0, y, o0, s1, y, o0, s1, y, o1, s0, y, o1], 0, up, 0, a, b); }
  side(s: number, y0: number, y1: number, o0: number, o1: number, dir: number, a = 1, b = a) { this.quad([s, y0, o0, s, y1, o0, s, y1, o1, s, y0, o1], dir, 0, 0, a, b); }

  skin(c: number[][], dir: P3, ao = 1) {
    const col = this.m.col, i0 = this.m.nv;
    for (const [s, y, o, a, b, d, t] of c) {
      const l = Math.hypot(a, b, d) || 1;
      this.m.col = t === 1 ? col : shade(col, t);
      this.v(s, y, o, a / l, b / l, d / l, ao);
    }
    this.m.col = col;
    const [p, q, r] = c, ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const w = (uy * vz - uz * vy) * dir[0] + (uz * vx - ux * vz) * dir[1] + (ux * vy - uy * vx) * dir[2];
    if (w >= 0) this.m.q(i0, i0 + 1, i0 + 2, i0 + 3); else this.m.q(i0, i0 + 3, i0 + 2, i0 + 1);
  }
  tone(s0: number, s1: number, y0: number, y1: number, o: number, t0: number, t1: number, ao = 1) {
    this.skin([[s0, y0, o, 0, 0, 1, t0], [s1, y0, o, 0, 0, 1, t0], [s1, y1, o, 0, 0, 1, t1], [s0, y1, o, 0, 0, 1, t1]], [0, 0, 1], ao);
  }

  sheetOf(rows: number[][][], dir: P3, ao = 1) {
    const col = this.m.col, i0 = this.m.nv, n = rows[0].length;
    for (const r of rows) for (const [s, y, o, a, b, d, t, u, w] of r) {
      const l = Math.hypot(a, b, d) || 1;
      this.m.col = t === 1 ? col : shade(col, t);
      this.v(s, y, o, a / l, b / l, d / l, ao, u, w);
    }
    this.m.col = col;
    const p = rows[0][0], q = rows[0][n - 1], r = rows[rows.length - 1][0];
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const flip = (uy * vz - uz * vy) * dir[0] + (uz * vx - ux * vz) * dir[1] + (ux * vy - uy * vx) * dir[2] < 0;
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) {
      const a = i0 + i * n + j;
      if (flip) this.m.q(a, a + n, a + n + 1, a + 1); else this.m.q(a, a + 1, a + n + 1, a + n);
    }
  }

  mould(s0: number, s1: number, sec: Bend[], ends = true, m0 = 0, m1 = 0) {
    let run = sec[0][1];
    const rows = sec.map(([o, y, n, t], i) => {
      if (i) run += Math.hypot(o - sec[i - 1][0], y - sec[i - 1][1]);
      const no = Math.sqrt(Math.max(0, 1 - n * n));
      return [[s0 - m0 * o, y, o, 0, n, no, t, s0 - m0 * o, run], [s1 + m1 * o, y, o, 0, n, no, t, s1 + m1 * o, run]];
    });
    const [oa, ya] = sec[0], [ob, yb] = sec[sec.length - 1];
    this.sheetOf(rows, [0, oa - ob, yb - ya]);
    if (ends) for (const [s, d] of [[s0, -1], [s1, 1]]) this.face(sec.map(([o, y]): P3 => [s, y, o]), [d, 0, 0], 0.9);
  }

  band(s0: number, s1: number, y0: number, y1: number, d: number, back = 0, ends = true, m0 = 0, m1 = 0) {
    const a = s0 - m0 * d, b = s1 + m1 * d, c = s0 - m0 * back, e = s1 + m1 * back, lo = y0 - 0.035;
    this.front(a, b, y0, y1, d);
    this.skin([[s0, lo, 0, 0, -0.5, 0.87, 0.86], [s1, lo, 0, 0, -0.5, 0.87, 0.86], [b, y0, d, 0, -0.35, 0.94, 0.94], [a, y0, d, 0, -0.35, 0.94, 0.94]], [0, -1, 0]);
    this.quad([a, y1, d, b, y1, d, e, y1, back, c, y1, back], 0, 1, 0);
    if (ends) for (const [s, k] of [[s0, -1], [s1, 1]]) this.face([[s, lo, 0], [s, y0, d], [s, y1, d], [s, y1, back]], [k, 0, 0], 0.92);
  }

  reveal(wall: Surf, s0: number, s1: number, y0: number, y1: number, o: number, fall = 0, ease = 0.04, sides = ALL) {
    this.wall(wall);
    const e = ease, lo = y0 - fall, n = 1;
    if (this.k.lod > 1) {
      this.side(s0 - e, lo - e, y1 + e, 0, o, 1, 0.9, 0.7); this.side(s1 + e, lo - e, y1 + e, 0, o, -1, 0.9, 0.7);
      this.flat(s0 - e, s1 + e, y1 + e, 0, o, -1, 0.8); this.flat(s0 - e, s1 + e, lo - e, 0, o, 1);
      return;
    }
    const arc = (i: number): [number, number, number] => { const t = (i / n) * Math.PI / 2; return [e * (1 - Math.sin(t)), -e * (1 - Math.cos(t)), Math.cos(t)]; };
    const corner = (sx: number, sy: number, i: number, ds: number, dy: number) => {
      const [d, z, f] = arc(i), g = Math.sqrt(1 - f * f);
      const s = sx ? s1 + d : s0 - d, y = sy ? y1 + d : lo - d, bend = (e * i) / n;
      return [s, y, z, ds * g, dy * g, f, 1 - 0.04 * (i / n), s + ds * bend, y + dy * bend];
    };
    const steps = Array.from({ length: n + 1 }, (_, i) => i);
    const runs: [number, number, number, number, number, number, number][] = [[L, 0, 0, 0, 1, 1, 0], [R, 1, 1, 1, 0, -1, 0], [T, 0, 1, 1, 1, 0, -1], [B, 1, 0, 0, 0, 0, 1]];
    for (const [bit, ax, ay, bx, by, ds, dy] of runs) {
      if (!(sides & bit)) continue;
      this.sheetOf(steps.map((i) => [corner(ax, ay, i, ds, dy), corner(bx, by, i, ds, dy)]), [ds, dy, 1]);
    }
    this.side(s0, lo, y1, -e, o, 1, 0.95, 0.6); this.side(s1, lo, y1, -e, o, -1, 0.95, 0.6);
    this.skin([[s0, y1, -e, 0, -0.8, 0.6, 0.9], [s1, y1, -e, 0, -0.8, 0.6, 0.9], [s1, y1, o, 0, -0.8, 0.6, 0.72], [s0, y1, o, 0, -0.8, 0.6, 0.72]], [0, -1, 0], 0.8);
    this.quad([s0, lo, -e, s1, lo, -e, s1, y0, o, s0, y0, o], 0, 1, 0.1, 1, 0.75);
  }

  sash(s0: number, s1: number, y0: number, y1: number, w: number, o: number, g: number, ao = 1, sides = ALL, wb = w) {
    const l = sides & L ? w : 0, r = sides & R ? w : 0, t = sides & T ? w : 0, b = sides & B ? wb : 0;
    const a = s0 + l, c = s1 - r, lo = y0 + b, hi = y1 - t;
    if (l) this.front(s0, a, y0, y1, o, ao);
    if (r) this.front(c, s1, y0, y1, o, ao);
    if (t) this.tone(a, c, hi, y1, o, 0.92, 0.8, ao);
    if (b) this.tone(a, c, y0, lo, o, 0.88, 1.04, ao);
    if (o - g < 0.004) return;
    const k = Math.min(0.012, (o - g) * 0.5);
    const edge = (p: P2, q: P2, ds: number, dy: number, tn: number) => this.skin([
      [p[0], p[1], o, ds * 0.5, dy * 0.5, 1, tn], [q[0], q[1], o, ds * 0.5, dy * 0.5, 1, tn],
      [q[0] + ds * k, q[1] + dy * k, g, ds * 0.5, dy * 0.5, 1, tn * 0.85], [p[0] + ds * k, p[1] + dy * k, g, ds * 0.5, dy * 0.5, 1, tn * 0.85],
    ], [ds, dy, 1], ao);
    if (l) edge([a, lo], [a, hi], 1, 0, 0.9);
    if (r) edge([c, hi], [c, lo], -1, 0, 0.9);
    if (t) edge([a, hi], [c, hi], 0, -1, 0.85);
    if (b) edge([c, lo], [a, lo], 0, 1, 1);
  }

  glass(s0: number, s1: number, y0: number, y1: number, o: number, frame = FRAME) {
    this.k.pane(this.e, s0, s1, y0 + this.base, y1 + this.base, o, { ...this.k.detail.style.win, frame }, MODE.punched);
  }
  mark(name: Lettering, s: number, width: number, put: (v: number) => [number, number], ny = 0, no = 1) {
    const { xy, tris } = lettering(name), b = this.m, first = b.nv;
    for (let v = 0; v < xy.length; v += 2) {
      const [y, o] = put(xy[v + 1] * width);
      this.v(s + xy[v] * width, y, o, 0, ny, no, 1, xy[v], xy[v + 1]);
    }
    for (let v = 0; v < tris.length; v += 3) b.tri(first + tris[v], first + tris[v + 1], first + tris[v + 2]);
  }
  text(name: Lettering, s: number, y: number, o: number, width: number) {
    this.mark(name, s, width, (v) => [y + v, o]);
    return lettering(name).h * width;
  }
}
