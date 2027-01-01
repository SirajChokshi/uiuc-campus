import { SHAPE } from './pieces.ts';

type P = [number, number, number];
export const TRIS = 80;
export const ROW = TRIS * 3 * 2;

const h1 = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: P): P => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

class Build {
  d: number[] = [];
  shade = 1; accent = 0;
  get tris() { return this.d.length / 24; }
  v(p: P, n: P) { this.d.push(p[0], p[1], p[2], this.shade, n[0], n[1], n[2], this.accent); }
  tri(a: P, b: P, c: P, o: P = [0, 0, 0]) {
    let n = unit(cross(sub(b, a), sub(c, a)));
    const m: P = [(a[0] + b[0] + c[0]) / 3 - o[0], (a[1] + b[1] + c[1]) / 3 - o[1], (a[2] + b[2] + c[2]) / 3 - o[2]];
    if (dot(n, m) < 0) { n = [-n[0], -n[1], -n[2]]; this.v(a, n); this.v(c, n); this.v(b, n); }
    else { this.v(a, n); this.v(b, n); this.v(c, n); }
  }
  quad(a: P, b: P, c: P, d: P, o: P = [0, 0, 0]) { this.tri(a, b, c, o); this.tri(a, c, d, o); }
  face(a: P, b: P, c: P) { const n = unit(cross(sub(b, a), sub(c, a))); this.v(a, n); this.v(b, n); this.v(c, n); }
  set(shade: number, accent = 0) { this.shade = shade; this.accent = accent; return this; }

  lathe(prof: [number, number, number?, number?][], n: number, crumple = 0, open = false) {
    const at = (i: number, j: number, inset = 0): P => {
      const a = ((j % n) / n) * Math.PI * 2, [x, r] = prof[i];
      const k = (r - inset) * (1 + crumple * (h1(i * 7 + (j % n) * 13 + prof.length) - 0.6) * (i > 0 && i < prof.length - 1 || open ? 1 : 0.4));
      return [x, Math.cos(a) * k, Math.sin(a) * k];
    };
    for (let i = 1; i < prof.length; i++) {
      const dx = prof[i][0] - prof[i - 1][0], dr = prof[i][1] - prof[i - 1][1];
      this.set(prof[i][2] ?? 1, prof[i][3] ?? 0);
      for (let j = 0; j < n; j++) {
        const nor = (jj: number, s = 1): P => { const a = (jj / n) * Math.PI * 2; return unit([-dr * s, dx * Math.cos(a) * s, dx * Math.sin(a) * s]); };
        for (const side of open ? [1, -1] : [1]) {
          if (side < 0) this.set(0.45, 0);
          const ins = side < 0 ? 0.08 : 0;
          const A = at(i - 1, j, ins), B = at(i, j, ins), C = at(i, j + 1, ins), D = at(i - 1, j + 1, ins);
          const n0 = nor(j, side), n1 = nor(j + 1, side);
          if (side > 0) { this.v(A, n0); this.v(D, n1); this.v(C, n1); this.v(A, n0); this.v(C, n1); this.v(B, n0); }
          else { this.v(A, n0); this.v(C, n1); this.v(D, n1); this.v(A, n0); this.v(B, n0); this.v(C, n1); }
        }
      }
    }
  }

  lump(rings: number, n: number, rough: number, seed: number, flat = false, squash = 0.8) {
    const at = (i: number, j: number): P => {
      const v = (i / rings) * Math.PI, jj = i === 0 || i === rings ? 0 : j % n, a = (jj / n) * Math.PI * 2 + i * 0.4;
      const k = 1 - rough * h1(seed + i * 31 + jj * 7);
      let y = -Math.cos(v) * k;
      if (y < 0) y *= squash;
      return [Math.sin(v) * Math.cos(a) * k, y, Math.sin(v) * Math.sin(a) * k];
    };
    for (let i = 0; i < rings; i++) for (let j = 0; j < n; j++) {
      const A = at(i, j), B = at(i + 1, j), C = at(i + 1, j + 1), D = at(i, j + 1);
      this.set(0.75 + 0.5 * Math.min(1, Math.hypot(...B)) * (flat ? 0.8 + 0.3 * h1(i + j * 5 + seed) : 0.9) - 0.1, this.accent);
      const t = (a: P, b: P, c: P) => {
        if (flat) return this.tri(a, b, c);
        const out = dot(cross(sub(b, a), sub(c, a)), a[1] === 0 && a[0] === 0 ? b : a) >= 0;
        this.v(a, unit(a)); for (const q of out ? [b, c] : [c, b]) this.v(q, unit(q));
      };
      if (i < rings - 1) t(A, B, C);
      if (i > 0) t(A, C, D);
    }
  }

  slab(o: [number, number, number?][], thick = 1, side = 0.85) {
    const cx = o.reduce((s, p) => s + p[0], 0) / o.length, cz = o.reduce((s, p) => s + p[1], 0) / o.length, c: P = [cx, 0, cz];
    const top = (i: number): P => [o[i % o.length][0], thick, o[i % o.length][1]], bot = (i: number): P => [o[i % o.length][0], -thick, o[i % o.length][1]];
    for (let i = 0; i < o.length; i++) {
      this.set(1); this.tri([cx, thick, cz], top(i), top(i + 1), c);
      this.set(0.8); this.tri([cx, -thick, cz], bot(i), bot(i + 1), c);
      this.set(side, o[i][2] ?? 0); this.quad(top(i), top(i + 1), bot(i + 1), bot(i), c);
    }
  }

  sheet(nx: number, nz: number, y: (u: number, v: number, i: number, j: number) => number, crease = 0.25) {
    const at = (i: number, j: number): P => [i / nx * 2 - 1, y(i / nx, j / nz, i, j), j / nz * 2 - 1];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
      for (const [p, q, r] of (i + j) % 2 ? [[a, d, c], [a, c, b]] : [[a, d, b], [b, d, c]]) {
        const s = 1 - crease * h1(i * 3 + j * 11 + r[0]);
        this.set(s); this.face(p, q, r);
        this.set(s * 0.85); this.face(p, r, q);
      }
    }
  }

  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    const c: P = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const q = (i: number): P => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    for (const [a, b, d, e] of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) this.quad(q(a), q(b), q(d), q(e), c);
  }

  sweep(st: [number, number, number?][], sec: [number, number][], ends = 1) {
    const at = (i: number, j: number): P => { const [x, y, s = 1] = st[i], [a, b] = sec[j % sec.length]; return [x, y + a * s, b * s]; };
    const mid = (i: number): P => [(st[i][0] + st[i + 1][0]) / 2, (st[i][1] + st[i + 1][1]) / 2, 0];
    for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < sec.length; j++) this.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), mid(i));
    const keep = this.shade; this.set(keep, ends);
    for (const [i, o] of [[0, 0], [st.length - 1, st.length - 2]]) for (let j = 1; j < sec.length - 1; j++) this.tri(at(i, 0), at(i, j), at(i, j + 1), mid(o));
  }
}

const MAKERS: Record<number, (b: Build) => void> = {
  [SHAPE.wad]: (b) => b.lump(4, 8, 0.4, 3, true),
  [SHAPE.sheet]: (b) => b.sheet(4, 3, (u, v, i, j) => Math.sin(u * 3.1) * 0.7 + Math.abs(v - 0.5) * 1.2 - 0.6 + (h1(i + j * 9) - 0.5) * 0.7, 0.18),
  [SHAPE.can]: (b) => b.lathe([[-1, 0.05], [-1, 0.82, 0.9, 1], [-0.8, 1, 1, 0], [0.78, 1, 1, 0], [1, 0.82, 0.9, 1], [0.95, 0.05, 0.8, 1]], 8, 0.14),
  [SHAPE.cup]: (b) => {
    b.lathe([[-1, 0.55], [1, 1, 1, 0]], 8, 0, true);
    b.lathe([[-1, 0.05], [-1, 0.55, 0.9, 0]], 8);
    b.lathe([[-0.25, 0.735, 1, 1], [0.3, 0.86, 1, 1]], 8);
    b.lathe([[0.9, 1.04, 0.95, 0], [1.02, 1.04, 0.95, 0]], 8);
  },
  [SHAPE.bottle]: (b) => b.lathe([[-1, 0.1], [-0.9, 1, 1, 1], [0.25, 1, 1, 0], [0.65, 0.42, 1, 1], [0.86, 0.4, 1, 1], [1, 0.1, 0.7, 0]], 8),
  [SHAPE.bag]: (b) => b.lump(5, 9, 0.3, 11, false, 0.75),
  [SHAPE.carton]: (b) => {
    b.set(1); b.box(-1, 0.7, -1, 1, -0.9, 0.9);
    b.sheet(1, 1, (u) => 0.9 - u * 0.5, 0);
    for (let i = b.d.length - 12 * 8; i < b.d.length; i += 8) { b.d[i] = 0.85 + b.d[i] * 0.3; b.d[i + 1] = b.d[i + 1] - (b.d[i] - 0.55) * 1.5; }
  },
  [SHAPE.plank]: (b) => b.slab([[-1, -1], [0.55, -1, 1], [1, -0.55, 1], [0.62, -0.2, 1], [0.9, 0.15, 1], [0.5, 0.5, 1], [0.78, 0.8, 1], [0.55, 1], [-1, 1]]),
  [SHAPE.splinter]: (b) => {
    const A: P = [1, 0, 0.1], B: P = [-1, 0.2, -0.2], r: P[] = [[0.1, 1, -0.7], [0.2, 1, 0.8], [-0.1, -1, 0.7], [0, -1, -1]];
    for (let i = 0; i < 4; i++) { b.set(1, 1).tri(A, r[i], r[(i + 1) % 4]); b.set(0.95, i % 2).tri(B, r[i], r[(i + 1) % 4]); }
  },
  [SHAPE.shard]: (b) => b.slab([[1, -0.2, 1], [0.2, 1, 1], [-0.9, 0.45, 1], [-0.55, -0.9, 1]], 1, 1.6),
  [SHAPE.strip]: (b) => b.sweep([[-1, -0.5], [-0.3, -0.45], [0.1, -0.15], [0.45, 0.45], [1, 0.65, 0.8]], [[-0.3, -1], [0.3, -1], [0.3, 1], [-0.3, 1]]),
  [SHAPE.chunk]: (b) => b.lump(3, 6, 0.45, 21, true, 0.7),
  [SHAPE.shell]: (b) => {
    const o: [number, number][] = [[1, 0.1], [0.45, 1], [-0.3, 0.75], [-1, 0.9], [-0.8, -0.3], [-0.2, -1], [0.7, -0.7]];
    const y = (x: number, k: number) => 0.6 - 1.4 * x * x + k;
    for (let i = 0; i < o.length; i++) {
      const [x0, z0] = o[i], [x1, z1] = o[(i + 1) % o.length];
      b.set(1); b.tri([0, y(0, 0.2), 0], [x0, y(x0, 0.2), z0], [x1, y(x1, 0.2), z1], [0, -20, 0]);
      b.set(0.7); b.tri([0, y(0, -0.2), 0], [x0, y(x0, -0.2), z0], [x1, y(x1, -0.2), z1], [0, 20, 0]);
      b.set(1.2, 1).quad([x0, y(x0, 0.2), z0], [x1, y(x1, 0.2), z1], [x1, y(x1, -0.2), z1], [x0, y(x0, -0.2), z0], [0, y(0.5, 0) + 0.2, 0]);
    }
  },
  [SHAPE.tube]: (b) => {
    b.sweep([[-1, -0.3], [-0.2, -0.3], [0.15, -0.15], [1, 0.35, 0.92]], [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]]);
  },
  [SHAPE.twig]: (b) => {
    const s: [number, number][] = [[-0.15, -0.06], [0.15, -0.06], [0, 0.06]];
    b.sweep([[-1, 0], [0, 0.3], [1, 0.1, 0.5]], s, 0);
    for (let i = 0; i < 5; i++) {
      const x = -0.5 + i * 0.32, k = i % 2 ? 1 : -1;
      b.set(1.1, 1).quad([x, 0.3, 0], [x + 0.15, 0.9, k * 0.6], [x + 0.4, 0.4, k], [x + 0.25, 0.1, k * 0.4], [x, -9, 0]);
      b.set(0.8, 1).quad([x, 0.3, 0], [x + 0.15, 0.9, k * 0.6], [x + 0.4, 0.4, k], [x + 0.25, 0.1, k * 0.4], [x, 9, 0]);
    }
  },
  [SHAPE.rag]: (b) => b.sheet(4, 4, (u, v) => Math.sin(u * 9 + v * 3) * 0.8 * Math.sin(v * 3.14) + Math.sin(v * 7) * 0.4, 0.3),
  [SHAPE.board]: (b) => b.sweep([[-1, 0], [1, 0]], [[-1, -1], [1, -1], [1, 1], [-1, 1]], 0),
  [SHAPE.bolt]: (b) => b.lathe([[-1, 0.05], [-1, 1, 1], [-0.4, 1, 0.9], [-0.4, 0.5, 0.8], [1, 0.5, 0.8, 1], [1, 0.05, 0.8, 1]], 6),
};

export const SHAPES = Object.keys(SHAPE).length;

export function shapeTable() {
  const out = new Float32Array(ROW * 4 * SHAPES);
  for (let s = 0; s < SHAPES; s++) {
    const b = new Build(); MAKERS[s](b);
    if (b.tris > TRIS) throw new Error(`debris shape ${s} has ${b.tris} triangles`);
    out.set(b.d, s * ROW * 4);
    for (let i = b.d.length; i < ROW * 4; i += 8) out[s * ROW * 4 + i + 5] = 1;
  }
  return out;
}
