import { layout, type Layout, type Text } from '../realism/mf-craft-signs-type.ts';
import { SURF, at, edgeAB, mixc, shade, type Edge, type MassSite, type MeshBuf, type P3, type Surf } from './_api.ts';

export const sf = (c: number, s: number = SURF.plain): Surf => ({ c, s });

export const NO_BOT = 1, NO_TOP = 2, NO_BACK = 4, NO_SIDES = 8, NO_FRONT = 16;

const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
const LAT = Float32Array.from({ length: 4096 }, (_, i) => hash(i & 63, i >> 6));
export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const i0 = i & 63, i1 = (i + 1) & 63, j0 = (j & 63) << 6, j1 = ((j + 1) & 63) << 6;
  const p = LAT[j0 + i0], q = LAT[j0 + i1], r = LAT[j1 + i0], t = LAT[j1 + i1];
  return p + (q - p) * a + (r - p) * b + (p - q - r + t) * a * b;
}

const KEPT = new Map<string, { f: Float32Array; c: Uint8Array; idx: Uint32Array }>();

export class Pen {
  readonly m: MeshBuf; readonly Y: number; readonly lod: number; readonly col: boolean; readonly k: MassSite;
  constructor(k: MassSite) { this.k = k; this.m = k.m; this.Y = k.model.base; this.lod = k.lod; this.col = !!k.col; }
  get near() { return this.lod === 0 && !this.col; }
  get close() { return this.near && this.k.close; }
  g(x: number, z: number) { return this.k.groundY(x, z) - this.Y; }
  use(s: Surf, fin = 0) { this.m.paint(s, fin); return this; }

  sheet(p: P3[], n: P3, k: number | number[] = 1, each?: P3[], uv?: [number, number][]) {
    const m = this.m, c = p.length;
    if (c < 3) return;
    let gx = 0, gy = 0, gz = 0;
    for (let i = 0; i < c; i++) {
      const a = p[i], b = p[(i + 1) % c];
      gx += (a[1] - b[1]) * (a[2] + b[2]); gy += (a[2] - b[2]) * (a[0] + b[0]); gz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    if (gx * gx + gy * gy + gz * gz < 1e-10) return;
    const flip = gx * n[0] + gy * n[1] + gz * n[2] < 0, s = m.nv, col = m.col;
    const h = Math.hypot(n[0], n[2]), tx = h > 0.05 ? n[2] / h : 1, tz = h > 0.05 ? -n[0] / h : 0;
    if (typeof k === 'number') m.col = shade(col, k);
    for (let j = 0; j < c; j++) {
      const i = flip ? c - 1 - j : j, q = p[i], d = each ? each[i] : n, y = q[1] + this.Y;
      if (typeof k !== 'number') m.col = shade(col, k[i]);
      m.v(q[0], y, q[2], d[0], d[1], d[2], uv ? uv[i][0] : q[0] * tx + q[2] * tz, uv ? uv[i][1] : y);
    }
    m.col = col;
    for (let i = 1; i < c - 1; i++) m.tri(s, s + i, s + i + 1);
  }

  keep(name: string, draw: () => void) {
    const m = this.m, key = `${name}|${this.lod}|${this.k.close}|${this.k.fine}|${this.Y}`, v0 = m.nv, i0 = m.ni, had = KEPT.get(key);
    if (had) {
      m.room(v0 + had.c.length / 4, i0 + had.idx.length);
      m.f.set(had.f, v0 * 10); m.c.set(had.c, v0 * 4);
      for (let i = 0; i < had.idx.length; i++) m.idx[i0 + i] = had.idx[i] + v0;
      m.nv = v0 + had.c.length / 4; m.ni = i0 + had.idx.length;
      return;
    }
    draw();
    KEPT.set(key, { f: m.f.slice(v0 * 10, m.nv * 10), c: m.c.slice(v0 * 4, m.nv * 4), idx: m.idx.slice(i0, m.ni).map((i) => i - v0) });
  }
  join(a: number, b: number, c: number, d: number, nx: number, ny: number, nz: number) {
    const f = this.m.f, A = a * 10, B = b * 10, C = c * 10, D = d * 10;
    const ux = f[C] - f[A], uy = f[C + 1] - f[A + 1], uz = f[C + 2] - f[A + 2], vx = f[D] - f[B], vy = f[D + 1] - f[B + 1], vz = f[D + 2] - f[B + 2];
    if ((uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz >= 0) this.m.q(a, b, c, d); else this.m.q(a, d, c, b);
  }
  poly(p: P3[], dx: number, dy: number, dz: number) {
    const Y = this.Y;
    this.m.faceTo(p.map((q): P3 => [q[0], q[1] + Y, q[2]]), dx, dy, dz);
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, skip = 0) {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    this.m.box((x0 + x1) / 2, y0 + this.Y, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 1, 0, skip & 3);
  }
  flat(x0: number, x1: number, z0: number, z1: number, y: number, up = 1) {
    this.poly([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], 0, up, 0);
  }
  cyl(x: number, z: number, y0: number, y1: number, r0: number, r1 = r0, n = 8, top = true) { this.m.cyl(x, y0 + this.Y, z, r0, r1, y1 - y0, n, top); }

  tube(a: P3, b: P3, r: number, n = 8) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    let ux = -dz, uz = dx; const ul = Math.hypot(ux, uz);
    if (ul < 1e-3) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
    const vx = dy * uz, vy = dz * ux - dx * uz, vz = -dy * ux, m = this.m, s0 = m.nv;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2, c = Math.cos(t), q = Math.sin(t), nx = ux * c + vx * q, ny = vy * q, nz = uz * c + vz * q;
      m.v(a[0] + nx * r, a[1] + ny * r + this.Y, a[2] + nz * r, nx, ny, nz, t * r, 0);
      m.v(b[0] + nx * r, b[1] + ny * r + this.Y, b[2] + nz * r, nx, ny, nz, t * r, l);
    }
    const f = m.f, A = s0 * 10, B = A + 10, C = A + 20;
    const e1 = [f[B] - f[A], f[B + 1] - f[A + 1], f[B + 2] - f[A + 2]], e2 = [f[C] - f[A], f[C + 1] - f[A + 1], f[C + 2] - f[A + 2]];
    const out = (e1[1] * e2[2] - e1[2] * e2[1]) * f[A + 3] + (e1[2] * e2[0] - e1[0] * e2[2]) * f[A + 4] + (e1[0] * e2[1] - e1[1] * e2[0]) * f[A + 5] > 0;
    for (let i = 0; i < n; i++) { const j = s0 + i * 2; if (out) m.q(j, j + 1, j + 3, j + 2); else m.q(j, j + 2, j + 3, j + 1); }
  }
  blob(x: number, y: number, z: number, r: number, flat = 1, n = 6) {
    const m = this.m, s0 = m.nv, rows = 4;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2, v = (j / rows - 0.5) * Math.PI, nx = Math.cos(v) * Math.cos(t), ny = Math.sin(v), nz = Math.cos(v) * Math.sin(t);
      m.v(x + nx * r, y + ny * r * flat + this.Y, z + nz * r, nx, ny, nz, t * r, v * r);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const a = s0 + j * (n + 1) + i, b = a + n + 1; m.q(a, b, b + 1, a + 1); }
  }
  bar(a: P3, b: P3, w: number, h: number, caps = false) {
    let dx = b[0] - a[0], dz = b[2] - a[2];
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const ux = (-dz * w) / 2, uz = (dx * w) / 2, v = h / 2;
    const C = (p: P3, i: number, j: number): P3 => [p[0] + ux * i, p[1] + v * j, p[2] + uz * i];
    const ring: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let i = 0; i < 4; i++) {
      const [p, q] = [ring[i], ring[(i + 1) % 4]], mi = p[0] + q[0], mj = p[1] + q[1];
      this.poly([C(a, p[0], p[1]), C(b, p[0], p[1]), C(b, q[0], q[1]), C(a, q[0], q[1])], ux * mi, mj, uz * mi);
    }
    if (caps) {
      this.poly(ring.map(([i, j]) => C(a, i, j)), -dx, 0, -dz);
      this.poly(ring.map(([i, j]) => C(b, i, j)), dx, 0, dz);
    }
  }
}

export class Face {
  readonly p: Pen; readonly e: Edge;
  constructor(p: Pen, e: Edge) { this.p = p; this.e = e; }
  static of(p: Pen, ax: number, az: number, bx: number, bz: number) { return new Face(p, edgeAB([ax, az], [bx, bz])); }
  P(s: number, y: number, o = 0): P3 { return at(this.e, s, y, o); }
  g(s: number, o = 0) { const q = this.P(s, 0, o); return this.p.g(q[0], q[2]); }
  rect(s0: number, s1: number, y0: number, y1: number, o: number, k = 1) {
    const { e, p } = this;
    if (k > 0) p.m.wall(e, s0, s1, y0 + p.Y, y1 + p.Y, s0, y0, o || 1e-4);
    else p.poly([this.P(s0, y0, o), this.P(s1, y0, o), this.P(s1, y1, o), this.P(s0, y1, o)], -e.nx, 0, -e.nz);
  }
  lid(s0: number, s1: number, o0: number, o1: number, y: number, up = 1) {
    this.p.poly([this.P(s0, y, o0), this.P(s1, y, o0), this.P(s1, y, o1), this.P(s0, y, o1)], 0, up, 0);
  }
  side(s: number, y0: number, y1: number, o0: number, o1: number, k: number) {
    const e = this.e;
    this.p.poly([this.P(s, y0, o0), this.P(s, y0, o1), this.P(s, y1, o1), this.P(s, y1, o0)], e.tx * k, 0, e.tz * k);
  }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    if (!(skip & NO_FRONT)) this.rect(s0, s1, y0, y1, o1);
    if (!(skip & NO_BACK)) this.rect(s0, s1, y0, y1, o0, -1);
    if (!(skip & NO_SIDES)) { this.side(s0, y0, y1, o0, o1, -1); this.side(s1, y0, y1, o0, o1, 1); }
    if (!(skip & NO_TOP)) this.lid(s0, s1, o0, o1, y1);
    if (!(skip & NO_BOT)) this.lid(s0, s1, o0, o1, y0, -1);
  }
  vert(s: number, y: number, o: number, c: number, ds = 0, dy = 0) {
    const e = this.e, m = this.p.m, l = 1 / Math.sqrt(1 + ds * ds + dy * dy);
    m.col = c;
    return m.v(e.a[0] + e.tx * s + e.nx * o, y + this.p.Y, e.a[1] + e.tz * s + e.nz * o, (e.nx + e.tx * ds) * l, dy * l, (e.nz + e.tz * ds) * l, s, y);
  }
  cell(s0: number, s1: number, y0: number, y1: number, o: number, c: number, ds = 0) {
    const i = this.vert(s0, y0, o, c, ds);
    this.vert(s1, y0, o, c, ds); this.vert(s1, y1, o, c, ds); this.vert(s0, y1, o, c, ds);
    this.p.join(i, i + 1, i + 2, i + 3, this.e.nx, 0, this.e.nz);
  }
  grid(S: number[], H: number[], o: number, tone: (s: number, y: number) => number, skip?: (s: number, y: number) => boolean) {
    const m = this.p.m, keep = m.col, v0 = m.nv, w = S.length;
    for (const y of H) for (const s of S) this.vert(s, y, o, tone(s, y));
    for (let j = 0; j + 1 < H.length; j++) for (let i = 0; i + 1 < w; i++) {
      if (skip?.((S[i] + S[i + 1]) / 2, (H[j] + H[j + 1]) / 2)) continue;
      const a = v0 + j * w + i;
      this.p.join(a, a + 1, a + w + 1, a + w, this.e.nx, 0, this.e.nz);
    }
    m.col = keep;
  }
  run(s: number, y: number, hw: number, len: number, o: number, base: number, stain: number, k: number) {
    const m = this.p.m, keep = m.col, i = this.vert(s - hw, y, o, base);
    this.vert(s, y, o, mixc(base, stain, k)); this.vert(s + hw, y, o, base);
    this.vert(s - hw * 0.5, y - len, o, base); this.vert(s, y - len, o, base); this.vert(s + hw * 0.5, y - len, o, base);
    this.p.join(i, i + 1, i + 4, i + 3, this.e.nx, 0, this.e.nz); this.p.join(i + 1, i + 2, i + 5, i + 4, this.e.nx, 0, this.e.nz);
    m.col = keep;
  }
  print(text: Text, s: number, y: number, o: number, c: number, lay: Layout, level = 1) {
    const B = layout(text, lay, level), m = this.p.m, e = this.e, Y = this.p.Y + y;
    const x0 = e.a[0] + e.tx * s + e.nx * o, z0 = e.a[1] + e.tz * s + e.nz * o;
    m.paint({ c, s: SURF.plain });
    const flip = e.tx * e.nz - e.tz * e.nx < 0;
    for (const q of B.glyphs) for (const { xy, tri } of q.g.shapes) {
      const v0 = m.nv;
      for (let i = 0; i < xy.length; i += 2) {
        const a = q.x + xy[i] * q.sx, b = Y + q.y + xy[i + 1] * q.sy;
        m.v(x0 + e.tx * a, b, z0 + e.tz * a, e.nx, 0, e.nz, a, b);
      }
      for (let i = 0; i < tri.length; i += 3) if (flip) m.tri(v0 + tri[i], v0 + tri[i + 2], v0 + tri[i + 1]); else m.tri(v0 + tri[i], v0 + tri[i + 1], v0 + tri[i + 2]);
    }
  }
  pad(s0: number, s1: number, y0: number, y1: number, o0: number, d: number) {
    if (this.p.close) this.box(s0, s1, y0, y1, o0, d, NO_BACK); else this.rect(s0, s1, y0, y1, d);
  }
}
