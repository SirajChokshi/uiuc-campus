
import { site, type KitWall, type Rect, type SiteKit, type Surf, type XZ } from '../realism/mf-site-kit.ts';
import * as P from '../realism/mf-parts.ts';
import { L, R, T, type Brush } from '../realism/mf-parts-core.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import { SURF, shade } from './_api.ts';
import { type Cell, OVER, band, bollard, cells, cube, curb, door, flat, glazing, glow, hash, host, level, metal, mullions, onWall, paint, patchwork, skin, slab, soldiers, wallOf, world, type Run } from './_henry-dale-betty-smith-football-kit.ts';
import { ALU, LOBBY_HALF, LOBBY_HEAD, entrances, headOf, massDoors } from './_henry-dale-betty-smith-football-doors.ts';
import { balustrade, barriers, lettering, stair } from './_henry-dale-betty-smith-football-field.ts';
import { pavers, terrace } from './_henry-dale-betty-smith-football-terrace.ts';

const UNDER = { over: true, under: true };
const LAMP = glow(0xffd9a8);

const SOUTH_COLS = [-634.6, -625.4, -615.6, -605.8, -596, -586.2, -576.4];
const LOW_COLS = [-568.2, -557.4, -546.2];
const EAST_COLS = [813.6, 823.8, 834.0];
const BOLLARDS: XZ[] = [[-542.6, 808.2], [-544.3, 808.6], [-546.6, 808.7], [-548.6, 808.5], [-550, 808.1], [-551.5, 807.3], [-553.2, 806.2], [-554.7, 804.8]];
const LOBBY_ROWS = [0.95, LOBBY_HEAD, 3.0, 5.0, 5.6, 7.5, 8.35];

function span(w: KitWall, a: XZ, b: XZ, y0: number, y1: number): Rect {
  const p = w.locate(a[0], a[1]).s, q = w.locate(b[0], b[1]).s;
  return { s0: Math.min(p, q), s1: Math.max(p, q), y0, y1 };
}

function column(k: SiteKit, s: Surf, x: number, z: number, top: number, r: number, base = 0) {
  const y = k.groundAt(x, z);
  if (k.lod > 0 || k.raw.col) { k.cyl(s, x, z, y - 0.3, top + 0.05, r, { sides: k.lod === 2 ? 5 : 8, solid: true, over: true }); return; }
  world(k, (g) => {
    const n = g.close ? 28 : 16;
    g.use(s).lathe(x, z, [[r, y - 0.4], [r, top + 0.05]], n, 1, false);
    if (base) g.use(paint(0xc4c0b8, SURF.dressed)).lathe(x, z, [[r + 0.04, y - 0.4], [r + 0.04, y + base], [r, y + base + 0.04]], n);
    g.use(s, 0.82);
    g.lathe(x, z, [[r, top - 0.12], [r + 0.04, top - 0.08], [r + 0.04, top]], n, 0.8);
    if (g.close) { g.use(s, 0.7); for (let v = y + 3; v < top - 1; v += 3) g.lathe(x, z, [[r + 0.003, v], [r + 0.003, v + 0.015]], 28); }
  });
}

const EDGE = [0xc9c3b8, 0xbab4aa, 0xd3ccbf, 0xb2aca3].map((c) => paint(c));

function tier(g: Brush, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, tones: Surf[], seed: number, edges: string) {
  const nx = Math.max(1, Math.round((x1 - x0) / (x1 - x0 > z1 - z0 ? 2.4 : 1.2))), nz = Math.max(1, Math.round((z1 - z0) / (x1 - x0 > z1 - z0 ? 1.2 : 2.4)));
  const dx = (x1 - x0) / nx, dz = (z1 - z0) / nz, j = g.close ? 0.012 : 0, y = y0 - 0.012;
  for (let i = 0; i < nx; i++) for (let q = 0; q < nz; q++) {
    g.use(tones[Math.floor(hash(seed + i, q, 5) * tones.length)]);
    level(g, x0 + i * dx + j, z0 + q * dz + j, x0 + (i + 1) * dx - j, z0 + (q + 1) * dz - j, y, -1, 0.9);
  }
  const e = 0.012;
  for (let i = 0; i < nx; i++) {
    const a = x0 + i * dx + j, b = a + dx - 2 * j;
    g.use(EDGE[Math.floor(hash(seed + i, 77, 5) * EDGE.length)]);
    if (edges.includes('S')) g.front(a, b, y0, y1, z1 + e);
    if (edges.includes('N')) g.quad([a, y0, z0 - e, b, y0, z0 - e, b, y1, z0 - e, a, y1, z0 - e], 0, 0, -1);
  }
  for (let q = 0; q < nz; q++) {
    const a = z0 + q * dz + j, b = a + dz - 2 * j;
    g.use(EDGE[Math.floor(hash(seed + q, 91, 5) * EDGE.length)]);
    if (edges.includes('E')) g.quad([x1 + e, y0, a, x1 + e, y0, b, x1 + e, y1, b, x1 + e, y1, a], 1, 0, 0);
    if (edges.includes('W')) g.quad([x0 - e, y0, a, x0 - e, y0, b, x0 - e, y1, b, x0 - e, y1, a], -1, 0, 0);
  }
}

function strip(g: Brush, x: number, z: number, y: number, alongX: boolean, len = 1.3) {
  const a = alongX ? len / 2 : 0.07, b = alongX ? 0.07 : len / 2;
  if (g.close) { g.use(metal(0x8a8a88)); level(g, x - a - 0.03, z - b - 0.03, x + a + 0.03, z + b + 0.03, y - 0.006, -1); }
  g.use(LAMP); level(g, x - a, z - b, x + a, z + b, y - 0.014, -1);
}

function canopies(k: SiteKit, stone: Surf, soffit: Surf, inner: Surf, col: Surf) {
  for (const x of SOUTH_COLS) column(k, col, x, 879.6, 11.35, 0.36);
  for (const x of LOW_COLS) column(k, col, x, 879.4, 5.0, 0.36);
  for (const z of EAST_COLS) column(k, col, -545.9, z, 9.6, 0.38, 0.42);

  slab(k, inner, -635.6, 871.6, -570, 880.3, 11.3, 11.72, UNDER);
  slab(k, inner, -554.6, 812.0, -545.2, 835.2, 9.55, 9.92, UNDER);
  slab(k, stone, -543.6, 846.6, -542.98, 872.7, 15.4, 15.5, UNDER);
  slab(k, stone, -569.3, 845.98, -542.98, 846.6, 15.4, 15.5, UNDER);
  slab(k, stone, -569.3, 846.6, -568.9, 872.7, 15.4, 15.5, UNDER);
  slab(k, stone, -568.9, 872.3, -543.6, 872.7, 15.4, 15.5, UNDER);
  if (k.lod === 2) return;

  flat(k, soffit, -636.5, 870, -543.9, 881, 11.68, true);
  flat(k, soffit, -555.4, 811.2, -544.4, 846.5, 9.88, true);
  flat(k, soffit, -570, 872.4, -543.9, 879.9, 4.98, true);
  slab(k, stone, -636.56, 869.94, -543.9, 881.06, 12.48, 12.66, { ...UNDER, top: paint(0xe6e6e2, SURF.membrane) });
  slab(k, stone, -555.46, 811.14, -544.34, 846.0, 10.68, 10.86, { ...UNDER, top: paint(0xe6e6e2, SURF.membrane) });
  if (k.lod > 0) return;
  world(k, (g) => {
    const tones = [0x7d7973, 0x8f8a83, 0x74716c, 0x9d978e].map((c) => paint(c));
    tier(g, -635.6, 871.6, -570, 880.3, 11.3, 11.68, tones, 3, 'SW');
    tier(g, -554.6, 812.0, -545.2, 835.2, 9.55, 9.88, tones, 9, 'NEWS');
    for (let x = -633; x < -572; x += 4.9) for (const z of [874.6, 877.8]) strip(g, x, z, 11.288, false);
    for (let z = 816.5; z < 834; z += 3.6) strip(g, -546.1, z, 9.538, false);
    for (const x of [-552.6, -549.4]) strip(g, x, 813.2, 9.538, true);
    for (let x = -566; x < -546; x += 4) strip(g, x, 878.6, 4.98, true);
    if (!g.close) return;
    g.use(paint(shade(soffit.c, 0.7)));
    for (let x = -634.5; x < -544; x += 2.4) level(g, x, 879.9, x + 0.02, 881, 11.672, -1);
    for (let z = 813; z < 846; z += 2.4) level(g, -546.4, z, -544.4, z + 0.02, 9.872, -1);
    for (let x = -568.8; x < -544; x += 2.4) level(g, x, 877.5, x + 0.02, 879.9, 4.972, -1);
  });
}

function lobby(k: SiteKit, stone: Surf) {
  const frame = paint(0xd6d8d9);
  for (const side of ['E', 'N'] as const) {
    const w = wallOf(k, 3, side);
    if (!w) continue;
    const d = w.doors[0], top = 8.95;
    const n = Math.round(w.length / 1.22), run: Run = { s0: 0, s1: w.length, y0: 0.36, y1: top, o: 0, cuts: Array.from({ length: n - 1 }, (_, i) => (w.length * (i + 1)) / n) };
    const gap: Rect | undefined = d && { s0: d.s - LOBBY_HALF, s1: d.s + LOBBY_HALF, y0: -1, y1: LOBBY_HEAD };
    if (d) w.castLight(d.s - 1, 6.5, 2.2, { color: '#ff9a5a', intensity: 14, range: 16 });
    else w.castLight(w.length * 0.5, 6.0, 2.0, { color: '#ff7a48', intensity: 16, range: 20 });
    onWall(w, (g) => {
      g.use(stone);
      const base = (a: number, b: number) => g.block(a, b, -1, 0.36, -0.1, 0.1, 0.015, 1, L | R | T);
      if (gap) { base(-0.1, gap.s0); base(gap.s1, w.length); } else base(0, w.length + 0.1);
      mullions(g, frame, run, LOBBY_ROWS, side === 'N' ? 0.08 : 0.07, 0.12, gap, side === 'N');
      if (side === 'E') g.use(frame).block(w.length - 0.08, w.length + 0.15, 0.36, 9.1, -0.08, 0.15, 0.01, 1, R | L | T);
      else g.use(frame).block(w.length - 0.1, w.length, 0.36, 9.1, -0.1, 0.12, 0.01);
    });
  }
  const x = -552.7, z = 813.3, y = k.groundAt(x, z);
  world(k, (g) => {
    g.use(paint(0xe6e6e2)); cube(g, x - 0.07, z - 0.07, x + 0.07, z + 0.07, y - 0.1, y + 1.15, 0.01);
    g.use(paint(0x1c1d1f)); cube(g, x - 0.05, z - 0.09, x + 0.05, z - 0.07, y + 0.95, y + 1.1, 0.005);
  }, (g) => g.solid(x - 0.07, x + 0.07, y - 0.1, y + 1.15, z - 0.07, z + 0.07));
}

function courses(k: SiteKit, stone: Surf, brick: Surf) {
  for (const w of k.masses.find((m) => m.part === 0)?.walls ?? []) {
    const low = w.runs.filter((r) => r.y0 < 1 && r.s1 - r.s0 > 1);
    if (!low.length) continue;
    onWall(w, (g) => {
      for (const r of low) {
        const a = r.s0, b = r.s1;
        if (w.side === 'W') {
          band(g, stone, a, b, 5.0, 5.4, 0.03);
          let s = a;
          for (const q of [...w.doors.map((d) => [d.s0 - 0.06, d.s1 + 0.06]).sort((p, q) => p[0] - q[0]), [b, b]]) { band(g, stone, s, q[0], 0.85, 1.0, 0.03); s = q[1]; }
          continue;
        }
        band(g, stone, a, b, 5.0, 5.28, 0.025);
        if (w.side === 'N' && Math.abs(w.at(0)[0] + 553) < 0.5) {
          band(g, stone, a, b, 0.85, 1.0, 0.03);
          soldiers(g, brick, a, b, 3.3, 3.52);
          if (g.hi) { g.use(paint(0xd8d6d0)).block(1.1, 1.26, 1.75, 1.87, 0, 0.06, 0.005); }
        }
        if (g.hi) band(g, stone, a, b, 10.9, 11.2, 0.025);
      }
    });
  }
  const N6 = wallOf(k, 6, 'N'), E6 = wallOf(k, 6, 'E');
  if (N6) onWall(N6, (g) => {
    const d = N6.doors[0];
    if (d) { band(g, stone, -0.03, d.s0 - 0.06, 0.85, 1.0, 0.03); band(g, stone, d.s1 + 0.06, 2.9, 0.85, 1.0, 0.03); }
    else band(g, stone, -0.03, 2.9, 0.85, 1.0, 0.03);
    band(g, stone, 1.7, 2.9, 5.0, 5.28, 0.025);
  });
  if (E6) onWall(E6, (g) => band(g, stone, 4, E6.length, 0.85, 1.0, 0.03));
}

function rowsOf(part: number, r: Run): number[] {
  const h = r.y1 - r.y0, even = (n: number) => Array.from({ length: n - 1 }, (_, i) => r.y0 + (h * (i + 1)) / n);
  if (part === 0) return r.y0 > 5.5 ? [r.y1 - 0.6] : [r.y1 - 0.75];
  if (part === 11) return h > 2 ? [r.y1 - 0.7] : [];
  if (part === 8) return [r.y0 + 0.9, r.y0 + 2.6, r.y1 - 0.9];
  if (part === 9) return [r.y0 + 2.2, r.y1 - 0.8];
  if (part === 6) return h > 7 ? [r.y0 + 1.9, r.y0 + 2.5, r.y0 + 4.9, r.y0 + 5.5] : h < 4.8 && r.y0 < 1 ? [r.y0 + 2.4, r.y1 - 0.7] : even(4);
  return even(2);
}

function bayDoor(w: KitWall, r: Run, i: number, head: number, leaves = 1): Rect | undefined {
  const e = [r.s0, ...r.cuts, r.s1], a = e[i], b = e[i + leaves];
  const fit = door(w, { s0: a, s1: b, y0: r.y0, y1: head }, { ...ALU, inside: true, leaves, o: r.o + 0.01, solid: false, keep: true });
  return fit ? { s0: a + 0.04, s1: b - 0.04, y0: r.y0 - 1, y1: head } : undefined;
}

function blinds(g: Brush, r: Run) {
  const e = [r.s0, ...r.cuts, r.s1], o = r.o + 0.012;
  for (let i = 0; i < e.length - 1; i++) {
    g.use(paint(0x93a3aa), 0.97 + 0.04 * hash(i, 6)).front(e[i] + 0.03, e[i + 1] - 0.03, r.y0 + 0.06, r.y1 - 0.05, o, 0.8, 1);
    if (g.close) g.use(paint(0x848e92)).front(e[i] + 0.03, e[i + 1] - 0.03, r.y0 + 0.06, r.y0 + 0.1, o + 0.006);
  }
}

function cladding(k: SiteKit, tones: Surf[], stone: Surf, alu: Surf, brick: Surf) {
  for (const m of k.masses) if (m.part !== 3) for (const w of m.walls) {
    if (!w.windows.length) continue;
    const runs = glazing(w);
    const doors = runs.map((r) => {
      const rows = rowsOf(m.part, r);
      if (m.part === 0 && w.side === 'S' && r.cuts.length > 30) return [bayDoor(w, r, 3, rows[0]), bayDoor(w, r, 20, rows[0], 2), bayDoor(w, r, 36, rows[0])];
      if (m.part === 0 && w.side === 'W') return [bayDoor(w, r, 2, rows[0])];
      if (m.part === 0 && w.side === 'N') return [bayDoor(w, r, 3, rows[0], 2), bayDoor(w, r, 11, rows[0], 2)];
      return [];
    });
    onWall(w, (g) => runs.forEach((r, i) => {
      const rows = rowsOf(m.part, r), ds = doors[i].filter((d): d is Rect => !!d);
      if (ds.length < 2) { mullions(g, alu, r, rows, 0.06, 0.07, ds[0]); return; }
      let from = r.s0;
      ds.forEach((d, j) => {
        const to = j === ds.length - 1 ? r.s1 : r.cuts.find((c) => c > d.s1 + 3) ?? r.s1;
        mullions(g, alu, { ...r, s0: from, s1: to, cuts: r.cuts.filter((c) => c > from + 0.01 && c < to - 0.01) }, rows, 0.06, 0.07, d);
        from = to;
      });
    }));
    if (m.part === 11) onWall(w, (g) => { for (const r of runs) if (r.y1 - r.y0 > 2) blinds(g, r); });
    if (m.part === 9) for (const r of w.runs) w.box(paint(0x8d8a84), r.s0, r.s1, 4.5, 5.0, 0, 0.16, OVER);
  }
  for (const w of k.masses.find((m) => m.part === 11)?.walls ?? []) for (const g of glazing(w)) {
    if (g.y0 > 1) w.box(stone, g.s0 - 0.1, g.s1 + 0.1, g.y0 - 0.14, g.y0, g.o, 0.06);
    P.lintel(w, { ...g, o: 0 }, { kind: 'soldier', h: 0.22, surf: brick });
  }
  const S = wallOf(k, 0, 'S');
  if (S) {
    const run = glazing(S)[0];
    if (run) {
      const list: Cell[] = [], n = Math.round((run.s1 - run.s0) / 2.77), dx = (run.s1 - run.s0) / n, mid = run.y1 + 0.6;
      for (let i = 0; i < n; i++) {
        const a = run.s0 + i * dx, dark = i % 2 === 1;
        list.push([a, a + dx, mid, 11.2, dark ? 4 : i % 4 ? 2 : 0]);
        if (k.lod) list.push([a, a + dx, run.y1, mid, dark ? 1 : 3]);
        else list.push([a, a + dx * 0.6, run.y1, mid, dark ? 2 : 3], [a + dx * 0.6, a + dx, run.y1, mid, dark ? 0 : 5]);
      }
      cells(S, tones, list, 0.03);
      patchwork(S, tones, 0, run.s0, 5, 11.2, 0.02, 1, 1.2);
      patchwork(S, tones, run.s1, S.length, 5, 11.2, 0.02, 8, 1.2);
      S.box(tones[1], run.s0, run.s1, 5, run.y0, 0, 0.02, OVER);
    }
    S.box(tones[1], 0, S.length, 11.15, 11.32, -0.3, 0.02, OVER);
  }
  const W = wallOf(k, 0, 'W');
  if (W) {
    patchwork(W, tones, 0, W.length, 5.4, 11.2, 0.03, 2, 1.3, glazing(W));
    for (const g of glazing(W)) W.box(stone, g.s0, g.s1, 5.0, g.y0, 0, 0.05);
  }
  for (const w of k.masses.find((m) => m.part === 0)?.walls ?? []) {
    if (k.lod === 0 && Math.abs((w.runs[0]?.y0 ?? 0) - 5.8) < 0.1) patchwork(w, tones, 0, w.length, 5.8, 11.2, 0.03, 21 + w.raw.i, 1.2, glazing(w));
  }
  const E6 = wallOf(k, 6, 'E');
  if (E6) {
    const r = (z0: number, z1: number, y0: number, y1: number) => span(E6, [-543.5, z0], [-543.5, z1], y0, y1);
    const a = r(857.2, 861.6, 6.0, 14.2), b = r(861.6, 872.4, 12.2, 14.2);
    const foot = r(846.5, 868.4, 0, 0.35);
    E6.box(stone, foot.s0, foot.s1, -0.8, 0.35, 0, 0.05, { under: false });
    patchwork(E6, tones, a.s0, a.s1, a.y0, a.y1, 0.03, 3, 1.05);
    patchwork(E6, tones, b.s0, b.s1, b.y0, b.y1, 0.03, 4, 1.0);
  }
  const N6 = wallOf(k, 6, 'N');
  if (N6) {
    const a = span(N6, [-569, 846.5], [-545.2, 846.5], 11.2, 14.2);
    patchwork(N6, tones, a.s0, a.s1, a.y0, a.y1, 0.03, 5, 1.1);
  }
  for (const [side, seed] of [['W', 6], ['S', 7]] as const) {
    const w = wallOf(k, 6, side);
    if (w) {
      patchwork(w, tones, 0, w.length, side === 'S' ? 12.6 : 11.2, 14.2, 0.03, seed, 1.2);
      w.box(stone, side === 'W' ? -0.5 : 0, w.length + (side === 'W' ? 0.3 : 0.52), 14.2, 15.4, 0, 0.3);
    }
    const u = wallOf(k, 8, side);
    if (u) patchwork(u, tones, 0, u.length, 5, 6.3, 0.03, seed + 10, 0.65);
  }
}

function stoneJoints(k: SiteKit) {
  const stone = k.surf('stucco_eifs', '#bba683');
  for (const m of k.masses) for (const w of m.walls) {
    const base = k.raw.model.base, ps = w.raw.fit?.panels ?? [];
    if (m.part === 6) {
      const rs: Rect[] = ps.filter((p) => p.depth > 0.1).map((p) => ({ s0: p.s0, s1: p.s1, y0: p.y0 - base, y1: p.y1 - base }));
      if (w.side === 'E') rs.push({ s0: -8.6, s1: 0, y0: 4.6, y1: 12.6 }, { s0: -0.32, s1: 0, y0: 14.2, y1: 15.4 });
      if (w.side === 'S') rs.push({ s0: 0, s1: w.length + 0.52, y0: 14.2, y1: 15.4 });
      if (w.side === 'W') rs.push({ s0: -0.5, s1: w.length + 0.3, y0: 14.2, y1: 15.4 });
      const o = w.side === 'S' || w.side === 'W' ? 0.3 : 0.5;
      if (rs.length && (k.lod === 0 || w.side === 'E' || w.side === 'N')) onWall(w, (g) => skin(g, stone, rs, o + (g.hi ? 0.03 : 0.06), 1.2, [1.4, 0.6, 1.8, 0.6], 4.6));
    } else if (m.part === 7 && w.side !== 'E') {
      onWall(w, (g) => skin(g, stone, w.runs.map((r) => ({ s0: r.s0, s1: r.s1, y0: r.y0, y1: m.top })), g.hi ? 0.03 : 0.06, 1.2, [1.4, 0.6, 1.8, 0.6], 4.6));
    } else if (m.part === 12 && k.lod === 0) {
      const r = { s0: 0, s1: w.length, y0: 0.3, y1: 3.5 }, holes = ps.map((p) => ({ s0: p.s0, s1: p.s1, y0: 0.3, y1: p.y1 - base }));
      const rs: Rect[] = [];
      let s = 0;
      for (const h of holes.sort((p, q) => p.s0 - q.s0)) { rs.push({ ...r, s0: s, s1: h.s0 }, { ...h, y0: h.y1, y1: 3.5 }); s = h.s1; }
      rs.push({ ...r, s0: s });
      onWall(w, (g) => skin(g, stone, rs, 0.02, 1.5, [1.6], 0.3));
    } else if ((m.part === 4 || m.part === 10) && k.lod === 0) onWall(w, (g) => {
      for (const r of w.runs) skin(g, stone, [{ s0: r.s0, s1: r.s1, y0: m.bottom, y1: m.top - 0.12 }], 0.03, 2.4, [m.top - 0.12 - m.bottom], m.bottom);
    });
  }
}

function field(k: SiteKit, stone: Surf, brick: Surf) {
  balustrade(k, [[-636.05, 5, 871.8], [-636.05, 5, 875.25], [-570, 5, 875.25]]);
  world(k, (g) => {
    const deck = paint(0x8f8e8a, SURF.dressed);
    pavers(g, deck, -636.2, 872.4, -570, 875.4, 5.012, 0.75);
    pavers(g, deck, -636.2, 871.8, -631.72, 872.4, 5.012, 0.75);
  });
  slab(k, stone, -636.28, 875.3, -569, 875.48, 4.85, 5.03, OVER);
  slab(k, stone, -636.28, 871.72, -636.1, 875.3, 4.85, 5.03, OVER);
  world(k, (g) => {
    g.use(metal(0x6b625c));
    for (const x of SOUTH_COLS) {
      g.bar([x, 4.6, 875.4], [x, 4.6, 879.5], 0.22, 0.46);
      if (g.hi) cube(g, x - 0.22, 875.4, x + 0.22, 875.44, 4.28, 4.84, 0.005);
      if (g.close) for (const dx of [-0.16, 0.16]) for (const y of [4.38, 4.6, 4.78]) g.disc(x + dx, y, 875.44, 875.47, 0.022, 6);
    }
  });

  for (const w of k.masses.find((m) => m.part === 11)?.walls ?? []) {
    if (w.side !== 'S') {
      w.box(stone, 0, w.length, 0.85, 1.0, 0, 0.04);
      w.box(stone, 0, w.length, -0.8, 0.45, 0, 0.05, { under: false });
      if (w.side === 'W') w.box(k.shade(brick, 0.78), 0, w.length, 3.8, 4.02, 0, 0.02);
      continue;
    }
    const gaps = [span(w, [-630.25, 875.4], [-628.95, 875.4], 0, 1), span(w, [-621.5, 875.4], [-611.5, 875.4], 0, 1), span(w, [-609.4, 875.4], [-584, 875.4], 0, 1)];
    let s = 0;
    for (const q of [...gaps, { s0: w.length, s1: w.length }]) {
      w.box(stone, s, q.s0, 0.85, 1.0, 0, 0.04, { split: true });
      w.box(stone, s, q.s0, -0.8, 0.45, 0, 0.05, { split: true, under: false });
      s = q.s1;
    }
    w.box(k.shade(brick, 0.78), 0, w.length, 3.95, 4.17, 0, 0.02, OVER);
    for (const [x0, x1] of [[-609.4, -604.8], [-589.9, -584]]) {
      const r = span(w, [x0, 875.4], [x1, 875.4], 0, 3.5), inside = w.doors.find((d) => d.s > r.s0 && d.s < r.s1);
      const fl = inside?.floor ?? 0.35, D = inside?.o ?? -1.6;
      onWall(w, (g) => {
        g.use(paint(0x4a4440)).quad([r.s0, 3.48, 0, r.s1, 3.48, 0, r.s1, 3.48, D, r.s0, 3.48, D], 0, -1, 0, 0.7, 0.3);
        g.use(brick, 0.6);
        for (const [s, dir] of [[r.s0 + 0.015, 1], [r.s1 - 0.015, -1]]) g.quad([s, fl, 0, s, 3.5, 0, s, 3.5, D, s, fl, D], dir, 0, 0, 0.8, 0.2);
        g.use(paint(0x6f6b65, SURF.dressed)).block(r.s0, r.s1, -0.5, fl + 0.005, D, 0.02, 0, 0.4, T);
        if (g.hi) { const c = (r.s0 + r.s1) / 2; g.use(LAMP).quad([c - 0.4, 3.465, -0.86, c + 0.4, 3.465, -0.86, c + 0.4, 3.465, -0.74, c - 0.4, 3.465, -0.74], 0, -1, 0); }
      });
    }
    for (const d of w.doors) if (d.s < 10) {
      P.lintel(w, { s0: d.s0 - 0.15, s1: d.s1 + 0.15, y0: d.floor, y1: 3.4, o: 0 }, { kind: 'soldier', h: 0.22, surf: brick, over: true });
    }
  }
  const st = wallOf(k, 12, 'S');
  if (st) {
    const y = 0.38;
    Garage.garageDoor(st, st.locate(-594.7, 876.6).s, { kind: 'ribbed', width: 3.4, h: 3.0 - y, y, recess: 0.25, surf: paint(0xb5ad9f), frame: false });
    Garage.serviceDoor(st, st.locate(-591.5, 876.6).s, { kind: 'steel', width: 1.0, h: 2.55 - y, y, recess: 0.2, surf: paint(0xa39c90), frame: paint(0x8a857c), lamp: false });
  }
}

function roofs(k: SiteKit) {
  const vent = metal(0xb8bab8), walk = paint(0xcfcfc9, SURF.membrane);
  for (const [x, z] of [[-619, 821.5], [-611, 820], [-616, 830.5], [-611, 828]]) P.condenser(k, x, z, { y: 11.2, width: 1.8, depth: 1.8, h: 1.1 });
  P.roofVent(k, -625, 859.5, { y: 11.2, kind: 'gooseneck' });
  if (k.lod > 0) return;
  flat(k, walk, -627.5, 846.8, -569.5, 847.6, 11.22);
  flat(k, walk, -627.5, 841.5, -626.7, 871.5, 11.23);
  flat(k, walk, -627.5, 852, -620, 852.8, 11.22);
  for (const x of [-606.5, -590, -572.5]) flat(k, walk, x, 847.6, x + 0.8, 871.5, 11.23);
  for (const x of [-618, -612]) flat(k, walk, x, 816, x + 0.8, 846.8, 11.23);
  flat(k, walk, -561.5, 862.5, -547.5, 863.3, 15.42);
  world(k, (g) => {
    for (const [x, z, y] of [[-626, 849.5, 11.2], [-626, 867.5, 11.2], [-608.5, 849.5, 11.2], [-608.5, 867, 11.2], [-588.5, 849.5, 11.2], [-588.5, 867, 11.2], [-570.5, 849.5, 11.2], [-570.5, 867, 11.2], [-622.5, 823.5, 11.2], [-562.5, 862.9, 15.4], [-546.5, 862.9, 15.4]]) {
      g.use(paint(0xd2d2cc, SURF.membrane)); level(g, x - 1.2, z - 1.2, x + 1.2, z + 1.2, y + 0.015);
      g.use(metal(0x4a4c4e)).cyl(x, z, y, y + 0.12, 0.2, 8, 0.12);
    }
  });
  for (const [x, z] of [[-621, 851], [-603, 850], [-603, 866], [-586, 858], [-571, 855], [-621, 863], [-614, 840], [-558, 838], [-558, 842]]) k.cyl(vent, x, z, 11.2, 11.7, 0.07, { sides: 6 });
  for (const [x, z] of [[-551, 858], [-551.5, 859.5], [-560, 868]]) k.cyl(vent, x, z, 15.4, 15.9, 0.08, { sides: 6 });
  const cope = paint(0xa8a49c, SURF.dressed);
  for (const w of k.masses.find((m) => m.part === 0)?.walls ?? []) for (const r of w.runs) if (r.y0 < 1) w.box(cope, r.s0, r.s1, 11.08, 11.26, -0.3, 0.05, { over: true, back: true });
}

const SEATS: [number, number, number][] = [[-544.0, 819.2, 1.8], [-544.0, 825.6, 2.4], [-544.0, 832.0, 1.8]];

function court(k: SiteKit) {
  for (const [x, z] of BOLLARDS) bollard(k, x, z);
  for (const z of [817.4, 822.4, 828.8, 835.2]) bollard(k, -544.9, z);
  const seats = SEATS.map(([x, z, l]) => [x, z, l, k.groundAt(x, z)]);
  world(k, (g) => {
    g.use(paint(0xdcd9d2, SURF.dressed));
    for (const [x, z, l, y] of seats) cube(g, x - 0.3, z - l / 2, x + 0.3, z + l / 2, y - 0.3, y + 0.45, 0.02);
  }, (g) => { for (const [x, z, l, y] of seats) g.solid(x - 0.3, x + 0.3, y - 0.3, y + 0.45, z - l / 2, z + l / 2); });
  if (k.lod > 0) return;
  world(k, (g) => {
    const ring: XZ[] = Array.from({ length: 29 }, (_, q) => { const a = ((-50 + q * 10) * Math.PI) / 180; return [-546.6 + Math.cos(a) * 9, 798.8 + Math.sin(a) * 9]; });
    g.use(paint(0xb4b0a8, SURF.concrete));
    curb(k, g, ring, 0.03, 0.3);
  });
}

function fittings(k: SiteKit, brick: Surf) {
  if (k.lod > 0) return;
  const m = k.raw.model;
  for (const { wall: w, door: d } of k.doors) {
    const raw = m.doors?.find((q) => q.wall === w.raw && Math.abs(q.s - d.s) < 0.01);
    if (d.main || w.side === 'S' || !raw) continue;
    const head = headOf(raw, m.base);
    P.lintel(w, { s0: d.s0 - 0.06, s1: d.s1 + 0.06, y0: d.floor, y1: head, o: 0 }, { kind: 'soldier', h: 0.22, surf: brick, over: true });
    if (m.masses[raw.mass].part === 6) { P.sconce(w, d.s0 - 0.25, head - 0.1, { kind: 'box', size: 1.0 }); continue; }
    const side = d.s0 > 1.2 ? d.s0 - 0.5 : d.s1 + 0.5;
    P.intercom(w, side, d.floor + 1.3, { buttons: 2 });
    P.sconce(w, d.s, head + 0.55, { kind: 'box', size: 1.3 });
  }
  const W = wallOf(k, 0, 'W');
  if (W) for (const z of [830, 850]) P.vent(W, W.locate(-631.9, z).s, 3.4, { kind: 'louvre', width: 1.6, h: 1.0, surf: metal(0x6e5a50) });
  const H = host(k);
  [[-558.85, 0x2f8f8a], [-557.95, 0x2c4f86], [-556.15, 0x8a2f2a]].forEach(([x, c]) => craft.extra(H, [x, k.groundAt(x, 813.5), 813.5], 'bike', { face: [1, 0], surf: paint(c) }));
  for (const x of [-620, -600, -584]) {
    for (const d of [0, 1.9]) craft.seat(H, [x + d, 5, 873.7], { kind: 'lounge', face: [d ? -0.35 : 0.35, 1], cloth: paint(0x34445e), surf: metal(0x3a3a3a) });
    craft.table(H, [x + 0.95, 5, 873.5], { kind: 'bistro', surf: metal(0x3a3a3a) });
  }
}

export default site({
  id: 'osm:way/144480164',
  far: true,
  style(st, { mass }) {
    if (mass.part === 3) st.win = { ...st.win, lit: 1 };
    else if ([0, 6, 8, 9, 11].includes(mass.part)) st.win = { ...st.win, lit: 1 };
  },
  arrange(_city, model) {
    entrances(model);
    model.masses.forEach((q, i) => {
      if (q.part !== 6) return;
      for (const w of model.detail?.[i]?.walls ?? []) if (w.e.nx > 0.9) for (const p of w.fit?.panels ?? []) if (p.depth > 0.1 && p.s1 > w.e.len - 0.05) p.s1 = w.e.len + p.depth;
    });
  },
  draw: massDoors,
  collide: massDoors,
  *build(k: SiteKit) {
    const stone = k.surf('cast_stone_smooth', '#c9b796');
    const soffit = paint(0xcfc6b6), inner = paint(0x6a645c), col = metal(0xb4aca4), alu = paint(0xc8cbcd);
    const tones = [0xa3a3a4, 0x96979a, 0xb9b8b4, 0x8a8b90, 0x7f8187, 0xaaa59c].map((c) => paint(c));
    const brick = k.surf('brick_flecked', '#94503c');
    canopies(k, stone, soffit, inner, col);
    stair(k, brick, stone);
    lettering(k, brick, tones[1]);
    if (k.lod === 2) return;
    yield;
    lobby(k, stone);
    fittings(k, brick);
    courses(k, stone, brick);
    cladding(k, tones, stone, alu, brick);
    stoneJoints(k);
    yield;
    field(k, stone, brick);
    barriers(k);
    terrace(k, tones);
    yield;
    roofs(k);
    court(k);
  },
});
