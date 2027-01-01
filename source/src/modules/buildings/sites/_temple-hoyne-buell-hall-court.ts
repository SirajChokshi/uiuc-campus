


import { triangulate } from '../poly.ts';
import { SURF, shade, type MeshBuf, type P3, type XZ } from './_api.ts';
import { flat, rnd, tone, type Path } from './_temple-hoyne-buell-hall-pen.ts';

export const COURT_Y = 4.4;
export const COURT_DOOR: XZ = [-82.6, 576.05];
const ZN = COURT_DOOR[1], XC = -94, ZC = 589, XO = -102, ZO = 606.5;
const PX = -88.2, PZ = 580.6;
const RISE = 1.02, FLIGHTS = 4, RISERS = 6, RUN = 2.1, PITCH = 4.2, TREAD = RUN / RISERS, WALK = 3.2, XE = -69.5;
const WZ0 = PZ, WZ1 = 582.4, PW = -98, WTOP = 8.16, WN = 11, WT = 0.3, WLAND = 1.4, WRUN = WN * WT, CHEEK = 0.25;
const STRIPS = [-102, -100, -98, -96, -94];
const BANK = 0.46;
const EASE = 2.5;
const PAVED = 584;

const PAVE = flat(0xc2bbae, SURF.concrete), JOINT = flat(0x9d978c, SURF.concrete), STEP = flat(0xbdb7ab, SURF.concrete);
const WALL = flat(0xaaa59b, SURF.concrete), CAP = flat(0xc4beb2, SURF.concrete), WHITE = flat(0xeeede6), GRASS = flat(0x4b5706, SURF.foliage);
const SEAT = flat(0x9a958b, SURF.concrete);
const SEAT_Z = ZC - 0.25, SEAT_H = 0.45;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
const r3 = (v: number) => Math.round(v * 1000) / 1000;

const PROFILE: [number, number][] = [[ZC, COURT_Y]];
for (let i = 0; i < FLIGHTS; i++) {
  const z = ZC + i * PITCH;
  if (i) PROFILE.push([r3(z), r3(COURT_Y + i * RISE)]);
  PROFILE.push([r3(z + RUN), r3(COURT_Y + (i + 1) * RISE)]);
}
const [ZT, TOP] = PROFILE[PROFILE.length - 1];
const LAWN_END = 8.54, WALK_END = 8.78;
const WEST: [number, number][] = [[XC, COURT_Y], [r3(XC - WRUN), r3((COURT_Y + WTOP) / 2)], [r3(XC - WRUN - WLAND), r3((COURT_Y + WTOP) / 2)], [XO, WTOP]];

const along = (L: [number, number][], t: number) => {
  for (let i = 1; i < L.length; i++) {
    const [a, ya] = L[i - 1], [b, yb] = L[i], u = (t - a) / (b - a);
    if (u <= 1 || i === L.length - 1) return lerp(ya, yb, clamp(u));
  }
  return L[0][1];
};

const bank = (x: number) => COURT_Y + BANK * (XC - x);
const hip = (y: number) => Math.max(XO + EASE, XC - (y - COURT_Y) / BANK);

function eased(n: number, c: number): [number, number][] {
  const L: [number, number][] = [[ZC, COURT_Y], ...PROFILE.slice(1), [ZO, TOP]], out: [number, number][] = [L[0]];
  for (let i = 1; i < L.length - 1; i++) {
    const [z, y] = L[i], a = (y - L[i - 1][1]) / (z - L[i - 1][0]), b = (L[i + 1][1] - y) / (L[i + 1][0] - z);
    if (!n) { out.push(L[i]); continue; }
    for (let k = 0; k <= n; k++) {
      const t = -c + (2 * c * k) / n, w = (t + c) / (2 * c);
      out.push([z + t, y + a * t + ((b - a) * c * w * w)]);
    }
  }
  out.push(L[L.length - 1]);
  return out;
}

export class Court {
  readonly end = ZO;
  private glass: XZ[];
  private grade: (x: number, z: number) => number;
  private under: [number, number][][];
  private drawn = [eased(3, 0.45), eased(0, 0), eased(0, 0)];

  constructor(G: Path, grade: (x: number, z: number) => number) {
    this.grade = grade;
    this.glass = G.st.map((q): XZ => [q.x, q.z]);
    const zs: number[] = [];
    for (let i = 1; i < PROFILE.length; i++) { const a = PROFILE[i - 1][0], b = PROFILE[i][0]; zs.push(a, r3((a + b) / 2)); }
    zs.push(ZT, r3((ZT + ZO) / 2), ZO);
    this.under = STRIPS.slice(1).map((x1, k) => {
      const x0 = STRIPS[k], L: [number, number][] = zs.map((z) => {
        let y = Infinity;
        for (let j = 0; j <= 4; j++) y = Math.min(y, this.lawn(lerp(x0, x1, j / 4), z));
        return [z, r3(Math.floor(y * 100) / 100 - 0.02)];
      });
      for (let i = 1; i < L.length; i++) L[i][1] = r3(Math.min(L[i][1], L[i - 1][1] + 0.45 * (L[i][0] - L[i - 1][0])));
      return L;
    });
  }

  gx(z: number) {
    const g = this.glass;
    for (let i = 1; i < g.length; i++) if (z <= g[i][1] || i === g.length - 1) return lerp(g[i - 1][0], g[i][0], (z - g[i - 1][1]) / (g[i][1] - g[i - 1][1]));
    return g[0][0];
  }
  private floorRing(d: number): XZ[] {
    const n = 6, rim = Array.from({ length: n + 1 }, (_, i): XZ => { const z = lerp(ZN, ZC, i / n); return [r3(this.gx(z) + d), r3(z)]; });
    return [[PX, ZN], ...rim, [XC, ZC], [XC, PZ], [PX, PZ]];
  }

  cuts() {
    const run = (x0: number, x1: number, L: [number, number][]) => ({ width: r3(x1 - x0), path: L.map(([z, y]) => [r3((x0 + x1) / 2), z, y]) });
    const full = (end: number): [number, number][] => [...PROFILE, [ZO, end]];
    const wz = r3((WZ0 + WZ1) / 2), lawn = { kind: 'ramp', surface: 'grass', wall: 'none' };
    return [
      { id: 'court', kind: 'pit', polygon: this.floorRing(0.4), y: COURT_Y, surface: 'concrete', wall: 'none' },
      { ...lawn, id: 'terraces-low', ...run(XC, XE, PROFILE.slice(0, 5)) },
      { ...lawn, id: 'terraces-high', ...run(XC, XE, full(LAWN_END).slice(4)) },
      { ...lawn, id: 'bank', width: r3(ZC - WZ1), path: [[XC, r3((WZ1 + ZC) / 2), COURT_Y], [XO + EASE, r3((WZ1 + ZC) / 2), r3(bank(XO + EASE))], [XO, r3((WZ1 + ZC) / 2), r3(Math.min(bank(XO), this.grade(XO, WZ1), this.grade(XO, ZC)))]] },
      ...this.under.flatMap((L, k) => {
        const id = `corner-${k + 1}`, x0 = STRIPS[k], x1 = STRIPS[k + 1], m = 8;
        return L[0][1] > Math.max(this.grade(x0, ZO), this.grade(x1, ZO)) - 3.9 ? [{ ...lawn, id, ...run(x0, x1, L) }]
          : [{ ...lawn, id, ...run(x0, x1, L.slice(0, m + 1)) }, { ...lawn, id: `${id}b`, ...run(x0, x1, L.slice(m)) }];
      }),
      { id: 'west-stair', kind: 'stairs', width: r3(WZ1 - WZ0), path: WEST.map(([x, y]) => [x, wz, y]), surface: 'concrete', wall: 'concrete', rail: 'rail' },
    ];
  }

  private edgeAt(z: number) { return this.gx(z) - WALK; }
  walk(z: number) { return z > ZT ? lerp(TOP, WALK_END, clamp((z - ZT) / (ZO - ZT))) : along(PROFILE, z); }

  lawn(x: number, z: number, L = PROFILE) {
    let h = Math.max(along(L, z), bank(x));
    if (z <= ZT - 0.5 && x >= XO + EASE) return h;
    const g = this.grade(x, z);
    if (z > ZT) { const t = clamp((z - ZT) / (ZO - ZT)); h = Math.max(lerp(h, g, ease(t)), lerp(TOP, LAWN_END, t)); }
    h = lerp(h, g, ease(1 - (x - XO) / EASE));
    if (z > ZT) h = lerp(h, this.walk(z), ease(1 - (this.edgeAt(z) - x) / 4));
    return h;
  }
  at(x: number, z: number) {
    if (z < ZN || z > ZO || x < XO || x > this.gx(z) + 0.5) return NaN;
    if (z < PZ && x < PX) return NaN;
    if (z <= ZC) return x >= XC ? COURT_Y : z < WZ1 ? along(WEST, x) : this.lawn(x, z);
    return x >= this.edgeAt(z) ? this.walk(z) : this.lawn(x, z);
  }

  private pieces(L: [number, number][], d: number) {
    const out: { G: P3[][]; sx: number; sz: number }[] = [];
    const bands: [number, number, number, number][] = [[WZ1, COURT_Y, ZC, COURT_Y]], crest = bank(XO + EASE);
    for (let i = 1; i < L.length; i++) {
      const [z0, y0] = L[i - 1], [z1, y1] = L[i];
      if (y0 < crest && y1 > crest) { const z = lerp(z0, z1, (crest - y0) / (y1 - y0)); bands.push([z0, y0, z, crest], [z, crest, z1, y1]); }
      else bands.push([z0, y0, z1, y1]);
    }
    const edge = (z: number) => this.edgeAt(z) + 0.05;
    const rim = Math.max(1, Math.round(EASE / d)), inner = Math.max(1, Math.round((XC - XO - EASE) / (d * 2))), wide = d > 3 ? 3 : Math.round((edge(ZO) - XO) / (d * 1.5));
    const west = (h: number) => [...Array.from({ length: rim }, (_, j) => XO + (EASE * j) / rim), ...Array.from({ length: inner + 1 }, (_, j) => Math.min(h, lerp(XO + EASE, XC, j / inner)))];
    const east = (h: number, z: number) => Array.from({ length: wide + 1 }, (_, j) => (j === wide ? edge(z) : clamp(lerp(XO + EASE, edge(ZO), j / wide), h, edge(z))));
    for (const [z0, y0, z1, y1] of bands) {
      const rows = Math.max(1, Math.ceil((z1 - z0) / d - 1e-6));
      const piece = (xs: (h: number, z: number) => number[], sx: number, sz: number) => {
        const G: P3[][] = [];
        for (let i = 0; i <= rows; i++) {
          const z = lerp(z0, z1, i / rows), h = hip(lerp(y0, y1, i / rows));
          G.push(xs(h, z).map((x): P3 => [x, this.lawn(x, z, L), z]));
        }
        out.push({ G, sx, sz });
      };
      const fall = z0 >= ZT ? 0 : (y1 - y0) / (z1 - z0);
      piece(west, y0 >= crest ? 0 : BANK, y0 >= crest ? fall : 0);
      if (z1 > ZC) piece(east, 0, fall);
    }
    return out;
  }
  private each(G: P3[][], f: (i: number, j: number) => void) {
    for (let i = 1; i < G.length; i++) for (let j = 1; j < G[0].length; j++) {
      if (G[i - 1][j][0] - G[i - 1][j - 1][0] > 1e-4 || G[i][j][0] - G[i][j - 1][0] > 1e-4) f(i, j);
    }
  }


  private quad(b: MeshBuf, x0: number, z0: number, x1: number, z1: number, y: number) { b.faceTo([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], 0, 1, 0); }
  private face(b: MeshBuf, a: XZ, c: XZ, lo0: number, lo1: number, hi0: number, hi1: number, nx: number, nz: number) {
    if (hi0 - lo0 < 0.005 && hi1 - lo1 < 0.005) return;
    b.faceTo([[a[0], lo0, a[1]], [c[0], lo1, c[1]], [c[0], Math.max(lo1, hi1), c[1]], [a[0], Math.max(lo0, hi0), a[1]]], nx, 0, nz);
  }
  private both(b: MeshBuf, a: XZ, c: XZ, lo0: number, lo1: number, hi0: number, hi1: number) {
    const nx = -(c[1] - a[1]), nz = c[0] - a[0];
    this.face(b, a, c, lo0, lo1, hi0, hi1, nx, nz); this.face(b, a, c, lo0, lo1, hi0, hi1, -nx, -nz);
  }

  private turf(b: MeshBuf, lod: number) {
    b.paint(GRASS);
    const L = this.drawn[lod], d = [1.6, 4, 8][lod];

    const put = (sx: number, sz: number) => {
      const k = 0.7, l = Math.hypot(sx * k, 1, sz * k), nx = (sx * k) / l, ny = 1 / l, nz = (-sz * k) / l, h = Math.hypot(nx, nz);
      const tx = h > 0.05 ? nz / h : 1, tz = h > 0.05 ? -nx / h : 0, bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
      return ([x, y, z]: P3) => {
        if (!lod) {
          const e = 0.8, dip = (this.lawn(x - e, z) + this.lawn(x + e, z) + this.lawn(x, z - e) + this.lawn(x, z + e)) / 4 - this.lawn(x, z);
          b.col = shade(GRASS.c, 1 - clamp(dip * 0.6, -0.03, 0.08));
        }
        return b.v(x, y, z, nx, ny, nz, x * tx + z * tz, x * bx + y * by + z * bz);
      };
    };
    const west: P3[] = [], south: P3[] = [];
    for (const { G, sx, sz } of this.pieces(L, d)) {
      const V = put(sx, sz), I = G.map((row) => row.map(V));
      this.each(G, (i, j) => b.q(I[i - 1][j - 1], I[i][j - 1], I[i][j], I[i - 1][j]));
      if (G[0][0][0] === XO) for (const row of G) if (!west.length || row[0][2] > west[west.length - 1][2]) west.push(row[0]);
      const end = G[G.length - 1];
      if (end[0][2] === ZO) for (const q of end) if (!south.length || q[0] > south[south.length - 1][0] + 1e-3) south.push(q);
    }
    const V = put(0, 0), step = [0.3, 1.6, 6][lod];
    const fringe = (rim: P3[], dx: number, dz: number, room: (z: number) => number = () => 1) => {
      const at = (x: number, z: number, d: number, up: number) => V([x + dx * d, this.grade(x + dx * d, z + dz * d) + up, z + dz * d]);
      let n = 0, last: number[] = [];
      const lay = (x: number, y: number, z: number) => {
        const t = x + z, j = rnd(++n * 1.7 + dx * 5), grow = room(z);
        const w = grow * (lod ? 0.5 + 0.6 * j : (0.9 + 0.5 * Math.sin(t * 0.8) * Math.sin(t * 0.31 + 2)) * (0.35 + 1.1 * j));
        const now = lod ? [V([x, y, z]), at(x, z, w, 0.03)] : [V([x, y, z]), at(x, z, w * 0.7, 0.03 * grow), at(x, z, w + 0.25 * grow, -0.1)];
        if (last.length) for (let k = 1; k < now.length; k++) b.q(last[k - 1], last[k], now[k], now[k - 1]);
        last = now;
      };
      lay(...rim[0]);
      for (let i = 1; i < rim.length; i++) {
        const p = rim[i - 1], q = rim[i], m = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / step));
        for (let k = 1; k <= m; k++) lay(lerp(p[0], q[0], k / m), lerp(p[1], q[1], k / m), lerp(p[2], q[2], k / m));
        if (lod < 2) b.q(V([p[0] - dx * 0.4, p[1] - 0.06, p[2] - dz * 0.4]), at(p[0], p[2], 0.4, -0.06), at(q[0], q[2], 0.4, -0.06), V([q[0] - dx * 0.4, q[1] - 0.06, q[2] - dz * 0.4]));
      }
    };
    fringe(south, 0, 1);
    fringe(west, -1, 0, (z) => ease((z - PAVED) / 1.5));
    b.paint(GRASS);
  }

  private flight(b: MeshBuf, x: number, z: number, ux: number, uz: number, o0: number, o1: number, y0: number, y1: number, n: number, t: number, lod: number, skew = 0) {
    const ax = -uz, az = ux, len = n * t;
    let r = (y1 - y0) / n;
    const P = (s: number, o: number, y: number): P3 => [x + ux * s + ax * (o + skew * s), y, z + uz * s + az * (o + skew * s)];
    if (lod > 1) { b.paint(STEP).faceTo([P(0, o0, y0), P(0, o1, y0), P(len, o1, y1), P(len, o0, y1)], 0, 1, 0); return; }
    if (lod && n > RISERS) { n = Math.ceil(n / 2); t = len / n; r = (y1 - y0) / n; }
    for (let i = 0; i <= n; i++) {
      const s0 = Math.max(0, (i - 0.5) * t), s1 = Math.min(len, (i + 0.5) * t), y = y0 + i * r;
      b.paint(STEP).faceTo([P(s0, o0, y), P(s0, o1, y), P(s1, o1, y), P(s1, o0, y)], 0, 1, 0);
      if (i < n) b.paint(tone(STEP, 0.82)).faceTo([P(s1, o0, y), P(s1, o1, y), P(s1, o1, y + r), P(s1, o0, y + r)], -ux, 0, -uz);
    }
  }

  private rail(b: MeshBuf, path: P3[], lod: number, h = 0.92, bars = 1) {
    const w = lod ? 0.07 : 0.05, up = (p: P3, d: number): P3 => [p[0], p[1] + d, p[2]];
    b.paint(WHITE);
    const bar = (a: P3, c: P3, t: number) => {
      if (!lod) { b.beam(a, c, t); return; }
      const nx = a[2] - c[2], nz = c[0] - a[0], q = [up(a, -t / 2), up(c, -t / 2), up(c, t / 2), up(a, t / 2)];
      b.faceTo(q, nx, 0, nz); b.faceTo(q, -nx, 0, -nz);
    };
    for (let i = 1; i < path.length; i++) {
      const p = path[i - 1], q = path[i];
      bar(up(p, h), up(q, h), w);
      if (lod && bars > 1) bar(up(p, h / 2), up(q, h / 2), w);
      if (!lod) for (let k = 1; k <= bars; k++) b.beam(up(p, (h * k) / (bars + 1)), up(q, (h * k) / (bars + 1)), w * 0.6);
      const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / (lod ? 4 : 1.7)));
      for (let j = i === 1 ? 0 : 1; j <= n; j++) {
        const m: P3 = [lerp(p[0], q[0], j / n), lerp(p[1], q[1], j / n), lerp(p[2], q[2], j / n)];
        if (!lod) { b.beam(up(m, -0.1), up(m, h), w); continue; }
        const l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, o = (s: number, y: number): P3 => [m[0] + ((q[0] - p[0]) / l) * s, m[1] + y, m[2] + ((q[2] - p[2]) / l) * s];
        bar(o(-w / 2, h / 2 - 0.05), o(w / 2, h / 2 - 0.05), h + 0.1);
      }
    }
  }

  private cheek(b: MeshBuf, xs: number[], z0: number, z1: number, lo: (x: number) => number, hi: (x: number) => number) {
    for (let k = 1; k < xs.length; k++) {
      const a = xs[k - 1], c = xs[k], la = lo(a), lc = lo(c), ta = hi(a), tc = hi(c);
      b.paint(WALL);
      this.face(b, [a, z0], [c, z0], la, lc, ta, tc, 0, -1);
      this.face(b, [a, z1], [c, z1], la, lc, ta, tc, 0, 1);
      b.paint(CAP).faceTo([[a, ta, z0], [c, tc, z0], [c, tc, z1], [a, ta, z1]], 0, 1, 0);
    }
    b.paint(WALL);
    const a = xs[0], c = xs[xs.length - 1];
    this.face(b, [a, z0], [a, z1], lo(a), lo(a), hi(a), hi(a), a - c, 0);
    this.face(b, [c, z0], [c, z1], lo(c), lo(c), hi(c), hi(c), c - a, 0);
  }

  private north(x: number) { return Math.max(along(WEST, x), this.grade(x, WZ0 - 0.3)) + 0.1; }
  private south(x: number) { return Math.max(along(WEST, x), this.lawn(x, WZ1 + CHEEK)) + 0.12; }
  private westLine(x0: number, f: (x: number) => number, z: number): P3[] {
    return [x0, ...WEST.map(([x]) => x).filter((x) => x < x0 - 0.2)].map((x) => [x, f(x), z]);
  }
  private guards(): P3[][] {
    return [this.westLine(XC, (x) => this.south(x), WZ1 + CHEEK / 2), this.westLine(PW, (x) => this.north(x), WZ0 - CHEEK / 2)];
  }
  private seats(): [number, number][] { const e = this.edgeAt(ZC) - 0.6, a = XC + 2.2, m = (a + e) / 2; return [[a, m - 1.3], [m + 1.3, e]]; }

  draw(b: MeshBuf, lod: number, close: boolean) {
    b.paint(lod ? PAVE : JOINT);
    for (const t of triangulate([this.floorRing(0.2)])) b.faceTo(t.map(([x, z]): P3 => [x, COURT_Y - (lod ? 0 : 0.006), z]), 0, 1, 0);
    if (!lod) {
      const T = close ? 0.6 : 1.2, gap = 0.012;
      for (let z = ZN; z < ZC - 0.01; z += T) {
        const z1 = Math.min(ZC, z + T);
        for (let x = XC; x < this.gx(z1); x += T) {
          const x1 = x + T, z0 = x1 <= PX ? Math.max(z, PZ) : z;
          if (z1 - z0 < 0.05) continue;
          b.paint(tone(PAVE, 0.96 + 0.07 * rnd(x * 3.1 + z * 7.7)));
          if (x < PX && x1 > PX && z < PZ) { this.quad(b, PX, z + gap, x1 - gap, z1 - gap, COURT_Y); if (z1 > PZ) this.quad(b, x + gap, PZ, PX, z1 - gap, COURT_Y); continue; }
          this.quad(b, x + gap, z0 + gap, x1 - gap, z1 - gap, COURT_Y);
        }
      }
    }

    this.turf(b, lod);

    if (lod < 2) for (const [a, c] of this.seats()) {
      if (lod) { b.paint(CAP).box((a + c) / 2, COURT_Y - 0.1, SEAT_Z, c - a, SEAT_H + 0.1, 0.45); continue; }
      b.paint(SEAT).box((a + c) / 2, COURT_Y - 0.1, SEAT_Z, c - a, SEAT_H + 0.04, 0.42);
      b.paint(CAP).box((a + c) / 2, COURT_Y + SEAT_H - 0.06, SEAT_Z, c - a + 0.04, 0.06, 0.48);
    }

    const E = (z: number, y: number, o = 0): P3 => [this.edgeAt(z) + o, y, z], I = (z: number, y: number): P3 => [this.gx(z) + 0.3, y, z];
    for (let i = 0; i < FLIGHTS; i++) {
      const [z0, y0] = PROFILE[2 * i], [z1, y1] = PROFILE[2 * i + 1], z2 = i < FLIGHTS - 1 ? PROFILE[2 * i + 2][0] : ZO, y2 = this.walk(z2);
      const x = this.edgeAt(z0), skew = (this.edgeAt(z1) - x) / RUN;
      this.flight(b, x, z0, 0, 1, -(WALK + 0.3), 0, y0, y1, RISERS, TREAD, lod, -skew);
      b.paint(PAVE).faceTo([E(z1, y1), I(z1, y1), I(z2, y2), E(z2, y2)], 0, 1, 0);
      b.paint(WALL);
      if (lod < 2) this.both(b, [this.edgeAt(z1), z1], [this.edgeAt(z2), z2], y1 - 0.3, y2 - 0.3, y1, y2);
      if (i === FLIGHTS - 1) this.both(b, [this.edgeAt(z2), z2], [this.gx(z2) + 0.3, z2], y2 - 0.4, y2 - 0.4, y2, y2);
      if (lod > 1) continue;
      b.paint(CAP).faceTo([E(z0, y0 + 0.12, -0.1), E(z1, y1 + 0.12, -0.1), E(z1, y1 + 0.12, 0.1), E(z0, y0 + 0.12, 0.1)], 0, 1, 0);
      b.paint(WALL);
      for (const o of lod ? [-0.1] : [-0.1, 0.1]) b.faceTo([E(z0, y0 - 0.25, o), E(z1, y1 - 0.25, o), E(z1, y1 + 0.12, o), E(z0, y0 + 0.12, o)], o, 0, 0);
      this.rail(b, [E(z0, y0), E(z1, y1)], lod, 1.0);
    }
    this.westStair(b, lod);
  }

  private westStair(b: MeshBuf, lod: number) {
    for (const i of [0, 2]) this.flight(b, WEST[i][0], WZ1, -1, 0, 0, WZ1 - WZ0, WEST[i][1], WEST[i + 1][1], WN, WT, lod);
    b.paint(PAVE);
    this.quad(b, WEST[2][0], WZ0, WEST[1][0], WZ1, WEST[1][1]);
    const g0 = this.grade(XO - 1.2, WZ0) + 0.03, g1 = this.grade(XO - 1.2, WZ1) + 0.03;
    b.faceTo([[XO, WTOP, WZ0], [XO, WTOP, WZ1], [XO - 1.2, g1, WZ1], [XO - 1.2, g0, WZ0]], 0, 1, 0);
    if (lod < 2) this.quad(b, XO - 0.3, WZ0, XO + 0.3, WZ1, WTOP - 0.12);
    const xs = WEST.flatMap(([x], i) => (i && !lod ? [(x + WEST[i - 1][0]) / 2, x] : [x]));
    const lo = (x: number) => Math.min(along(WEST, x), this.lawn(x, WZ1 + CHEEK)) - 0.3;
    this.cheek(b, [PW + 0.3, ...xs.filter((x) => x < PW)], WZ0 - CHEEK, WZ0 + 0.02, lo, (x) => this.north(x));
    this.cheek(b, xs, WZ1, WZ1 + CHEEK, lo, (x) => this.south(x));
    if (lod > 1) return;
    for (const g of this.guards()) this.rail(b, g, lod, 1.0, 3);
    this.rail(b, WEST.slice(0, 2).map(([x, y]): P3 => [x, y, WZ0 + 0.12]), lod, 0.92);
  }

  collide(b: MeshBuf) {
    for (const { G } of this.pieces(this.drawn[2], 1.5)) this.each(G, (i, j) => {
      const a = G[i - 1][j - 1], c = G[i][j];
      if (Math.min(a[0], G[i][j - 1][0]) >= XC - 1e-6 && c[2] <= ZT + 1e-6) return;
      b.faceTo([a, G[i][j - 1], c, G[i - 1][j]], 0, 1, 0);
    });
    for (const [a, c] of this.seats()) b.box((a + c) / 2, COURT_Y - 0.1, SEAT_Z, c - a, SEAT_H + 0.1, 0.42);
    const S = this.westLine(XC, (x) => this.south(x), WZ1), N = this.westLine(XC, (x) => this.north(x), WZ0);
    for (const [L, up] of [[S, 0], [N, 0], ...this.guards().map((g) => [g, 1.0])] as [P3[], number][]) for (let i = 1; i < L.length; i++) {
      const p = L[i - 1], q = L[i], z = p[2] > WZ0 ? WZ1 : WZ0;
      for (const s of [1, -1]) this.face(b, [p[0], z], [q[0], z], along(WEST, p[0]) - 0.5, along(WEST, q[0]) - 0.5, p[1] + up, q[1] + up, 0, s);
    }
  }
}
