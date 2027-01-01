import { SURF, at, shade, type Edge, type MassSite, type MeshBuf, type Site, type Surf, type Wall } from './_api.ts';

const DARK: Surf = { s: SURF.plain, c: 0x1e2022 };
const STEEL: Surf = { s: SURF.plain, c: 0xb4b8bc };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff1d8 };
const CAP: Surf = { s: SURF.plain, c: 0xcfcac0 };
const ORANGE: Surf = { s: SURF.plain, c: 0xe0602a };
const WHITE: Surf = { s: SURF.plain, c: 0xd9d6cf };

const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);

function joints(k: MassSite, w: Wall, s0: number, s1: number, y0: number, y1: number, col: number, cols: number[], rows: number[]) {
  const { m } = k, e = w.e, b = k.model.base, t = 0.015;
  const holes = (w.fit?.panels ?? []).filter((p) => !p.blank || p.wall.c === ORANGE.c).map((p) => {
    if (p.pattern === 'punched' && p.win) { const c = (p.s0 + p.s1) / 2, y = p.base + p.win.sill; return [c - p.win.w / 2, c + p.win.w / 2, y, y + p.win.h]; }
    return [p.s0, p.s1, p.y0, p.y1];
  });
  const spans = (a: number, z: number, cut: number[][]) => {
    const out: number[][] = [];
    for (const [c, d] of cut.sort((p, q) => p[0] - q[0])) { if (c > a) out.push([a, Math.min(c, z)]); a = Math.max(a, d); }
    if (z > a) out.push([a, z]);
    return out.filter(([c, d]) => d - c > 0.05);
  };
  m.paint({ s: SURF.plain, c: shade(col, 0.72) });
  for (const s of cols) for (const [c, d] of spans(b + y0, b + y1, holes.filter((h) => h[0] < s && h[1] > s).map((h) => [h[2], h[3]]))) quad(m, e, s - t, s + t, c, d, 0.012);
  for (const y of rows) for (const [c, d] of spans(s0, s1, holes.filter((h) => h[2] < b + y && h[3] > b + y).map((h) => [h[0], h[1]]))) quad(m, e, c, d, b + y - t, b + y + t, 0.012);
}

function light(k: MassSite, e: Edge, s: number, y: number) {
  k.m.paint(DARK).relief(e, s - 0.08, s + 0.08, y, y + 0.6, 0.1);
  quad(k.m.paint(LAMP), e, s - 0.03, s + 0.03, y + 0.04, y + 0.56, 0.11);
}

function south(k: MassSite, w: Wall) {
  const { m } = k, e = w.e, b = k.model.base;
  joints(k, w, 7.6, 20, 4.8, 9.1, 0x5c4b44, [9.0, 10.6, 12.6, 14.2, 16.2, 17.0, 18.75], [5.9, 7.2]);
  joints(k, w, 0, 3.3, 0.9, 9.1, 0xa39478, [1.5], [2.4, 3.9, 5.9, 7.2]);
  joints(k, w, 20, 23.7, 4.3, 9.1, 0xa39478, [21.5, 22.6], [5.6, 7.15]);
  joints(k, w, 23.7, 26.9, 4.3, 9.1, WHITE.c, [25.3], [5.95, 7.15]);
  m.paint(STEEL);
  for (const s of [10.3, 15.1]) m.beam(at(e, s, b + 4.65, 0), at(e, s, b + 3.93, 1.15), 0.04);
  for (const s of [10.2, 15.2]) light(k, e, s, b + 1.5);
  m.paint(CAP).relief(e, 7.6, 16, b + 4.78, b + 4.86, 0.03, true);
  for (const [a, c] of [[0, 7.6], [16, 26.9]]) m.relief(e, a, c, b + 0.86, b + 0.93, 0.04, true);
}

function east(k: MassSite, w: Wall) {
  const { m } = k, e = w.e, b = k.model.base;
  joints(k, w, 14, 19.6, 5.3, 9.1, WHITE.c, [14.6, 15.4, 16.5, 17.3, 18.2, 19.0], [6.0, 6.5, 7.5, 8.0]);
  joints(k, w, 0, 27.1, 0.9, 3.7, WHITE.c, [1.0, 8.05, 26.3], [2.3]);
  for (const s of [14.5, 19.1]) light(k, e, s, b + 1.9);
  m.paint(CAP);
  for (const [a, c] of [[0, 15], [18.6, 27.1]]) m.relief(e, a, c, b + 0.86, b + 0.93, 0.04, true);
  m.paint(WHITE);
  for (const [s, d] of [[15.01, 1], [18.59, -1]]) m.faceTo([at(e, s, b - 0.3, -1), at(e, s, b - 0.3, 0), at(e, s, b + 2.9, 0), at(e, s, b + 2.9, -1)], e.tx * d, 0, e.tz * d);
  m.faceTo([at(e, 15, b + 2.89, -1), at(e, 18.6, b + 2.89, -1), at(e, 18.6, b + 2.89, 0), at(e, 15, b + 2.89, 0)], 0, -1, 0);
}



interface Tile { s0: number; s1: number; y0: number; y1: number; u: number; v: number; key: number; col: number; surf: number; style: number; bay: number }
interface Grid { xs: number[]; ys: number[]; W: number; H: number; cell: Int32Array; tiles: Tile[]}
interface Laid { e: Edge; t: Tile; s0: number; s1: number; y0: number; y1: number }
interface Plan { n: number; drop: Uint8Array; out: Laid[] }

const plans = new WeakMap<object, Plan[]>();

function massStart(k: MassSite): number {
  const m = k.m;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of k.mass.poly[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  let i = m.ni;
  for (; i >= 3; i -= 3) {
    const q = m.idx[i - 3] * 10, x = m.f[q], y = m.f[q + 1], z = m.f[q + 2];
    if (x < x0 - 8 || x > x1 + 8 || z < z0 - 8 || z > z1 + 8 || y < k.mass.y0 - 8 || y > k.top + 15) break;
  }
  return i;
}

function compact(m: MeshBuf, from: number, drop: Uint8Array) {
  const I = m.idx;
  let o = from;
  for (let t = 0; t < drop.length; t++) {
    if (drop[t]) continue;
    const i = from + t * 3;
    I[o] = I[i]; I[o + 1] = I[i + 1]; I[o + 2] = I[i + 2]; o += 3;
  }
  m.ni = o;
}

function axis(vals: number[]) {
  vals.sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of vals) if (!out.length || v - out[out.length - 1] > 0.003) out.push(v);
  return out;
}
function slot(ax: number[], v: number) {
  let lo = 0, hi = ax.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ax[mid] <= v + 0.0031) lo = mid; else hi = mid - 1; }
  return lo;
}

function gridOf(tiles: Tile[]): Grid | undefined {
  const xs = axis(tiles.flatMap((t) => [t.s0, t.s1])), ys = axis(tiles.flatMap((t) => [t.y0, t.y1]));
  const W = xs.length - 1, H = ys.length - 1;
  if (W < 1 || H < 1 || W * H > 20000) return;
  const cell = new Int32Array(W * H).fill(-1);
  for (let n = 0; n < tiles.length; n++) {
    const t = tiles[n], i0 = slot(xs, t.s0), i1 = slot(xs, t.s1), j0 = slot(ys, t.y0), j1 = slot(ys, t.y1);
    for (let j = j0; j < j1; j++) cell.fill(n, j * W + i0, j * W + Math.max(i0, i1));
  }
  return { xs, ys, W, H, cell, tiles};
}

function cover(e: Edge, g: Grid, tall: boolean): Laid[] {
  const { W, H, cell, tiles, xs, ys } = g, used = new Uint8Array(W * H), out: Laid[] = [];
  const same = (i: number, j: number, key: number) => { const n = j * W + i; return !used[n] && cell[n] >= 0 && tiles[cell[n]].key === key; };
  const N1 = tall ? W : H, N2 = tall ? H : W;
  for (let p = 0; p < N1; p++) for (let q = 0; q < N2; q++) {
    const i = tall ? p : q, j = tall ? q : p, n = j * W + i;
    if (used[n] || cell[n] < 0) continue;
    const t = tiles[cell[n]];
    let i1 = i + 1, j1 = j + 1;
    if (tall) {
      while (j1 < H && same(i, j1, t.key)) j1++;
      side: for (; i1 < W; i1++) for (let y = j; y < j1; y++) if (!same(i1, y, t.key)) break side;
    } else {
      while (i1 < W && same(i1, j, t.key)) i1++;
      up: for (; j1 < H; j1++) for (let x = i; x < i1; x++) if (!same(x, j1, t.key)) break up;
    }
    for (let y = j; y < j1; y++) used.fill(1, y * W + i, y * W + i1);
    out.push({ e, t, s0: xs[i], s1: xs[i1], y0: ys[j], y1: ys[j1] });
  }
  return out;
}

function plan(k: MassSite, from: number): Plan {
  const { f, c, idx: I, ni: end } = k.m;
  const planes = k.detail.walls.filter((w) => w.fit?.cuts.length && !w.arc && w.e.len > 0.5).map((w) => ({ w, e: w.e, tiles: [] as Tile[], idx: [] as number[], bad: false }));
  const drop = new Uint8Array((end - from) / 3), keys = new Map<string, number>(), out: Laid[] = [];
  const yLo = k.mass.y0 - 8, yHi = k.top + 0.01;
  for (let i = from; i + 6 <= end; i += 3) {
    const a = I[i], q = a * 10;
    if (I[i + 1] !== a + 1 || I[i + 2] !== a + 2 || I[i + 3] !== a || I[i + 4] !== a + 2 || I[i + 5] !== a + 3) continue;
    if (f[q + 4] !== 0 || f[q + 1] !== f[q + 11] || f[q + 21] !== f[q + 31] || f[q] !== f[q + 30] || f[q + 2] !== f[q + 32] || f[q + 1] < yLo || f[q + 21] > yHi) continue;
    for (const P of planes) {
      const e = P.e;
      if (Math.abs(f[q + 3] - e.nx) > 1e-3 || Math.abs(f[q + 5] - e.nz) > 1e-3) continue;
      const dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1];
      if (Math.abs(dx * e.nx + dz * e.nz) > 0.002) continue;
      const s0 = dx * e.tx + dz * e.tz, s1 = (f[q + 10] - e.a[0]) * e.tx + (f[q + 12] - e.a[1]) * e.tz, y0 = f[q + 1], y1 = f[q + 21];
      if (s0 < -0.01 || s1 > e.len + 0.01 || s1 <= s0) continue;
      if (Math.abs(f[q + 16] - f[q + 6] - (s1 - s0)) > 0.004 || Math.abs(f[q + 27] - f[q + 7] - (y1 - y0)) > 0.004) { P.bad = true; break; }
      const style = f[q + 9], bay = f[q + 8], u = f[q + 6] - s0, v = f[q + 7] - y0, j = a * 4, col = (c[j] << 16) | (c[j + 1] << 8) | c[j + 2];
      const name = `${col}|${c[j + 3]}|${style}|${bay.toFixed(3)}` + (style || c[j + 3] !== SURF.plain ? `|${Math.round(u * 100)}|${Math.round(v * 100)}` : '');
      let key = keys.get(name);
      if (key === undefined) keys.set(name, (key = keys.size));
      P.tiles.push({ s0, s1, y0, y1, u, v, key, col, surf: c[j + 3], style, bay });
      P.idx.push((i - from) / 3);
      i += 3;
      break;
    }
  }
  for (const P of planes) {
    if (P.bad || P.tiles.length < 4) continue;
    const g = gridOf(P.tiles);
    if (!g) continue;
    const A = cover(P.e, g, false), B = cover(P.e, g, true), best = A.length <= B.length ? A : B;
    if (best.length >= P.tiles.length) continue;
    for (const t of P.idx) drop[t] = drop[t + 1] = 1;
    for (const r of best) out.push(r);
  }
  return { n: drop.length, drop, out };
}

function retile(k: MassSite, from: number) {
  const m = k.m;
  if (m.facade) return;
  let P = plans.get(k.detail);
  if (!P) plans.set(k.detail, (P = []));
  const at = k.lod * 2 + +k.fine;
  let p = P[at];
  if (!p || p.n !== (m.ni - from) / 3) p = P[at] = plan(k, from);
  if (!p.out.length) return;
  compact(m, from, p.drop);
  for (const { e, t, s0, s1, y0, y1 } of p.out) {
    m.col = t.col; m.surf = t.surf; m.bay = t.bay; m.style = t.style;
    m.wall(e, s0, s1, y0, y1, s0 + t.u, y0 + t.v);
  }
}

export default {
  id: 'osm:way/284332672',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part !== 0) return;
    if (k.lod > 0) { retile(k, massStart(k)); return; }
    for (const w of k.detail.walls) {
      if (w.e.len < 20) continue;
      if (w.e.nz > 0.9) south(k, w); else if (w.e.nx > 0.9) east(k, w);
    }
  },
} satisfies Site;
