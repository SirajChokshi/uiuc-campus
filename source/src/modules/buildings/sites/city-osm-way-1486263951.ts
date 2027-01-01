
import { SURF, at, edgeAB, pt2, shade, type City, type Model, type Edge, type MassSite, type MeshBuf, type Site, type Surf } from './_api.ts';

const RED: Surf = { s: SURF.plain, c: 0x8a3a3c };
const RIB: Surf = { s: SURF.plain, c: 0x5e2527 };
const ALU: Surf = { s: SURF.metal, c: 0xb4b8bb };
const UNDER: Surf = { s: SURF.plain, c: 0xc4c6c6 };
const COPE: Surf = { s: SURF.plain, c: 0xc9cccc };
const GREY: Surf = { s: SURF.plain, c: 0x6a6d6f };
const PAVE: Surf = { s: SURF.concrete, c: 0xb5b1a8 };
const DOORS = [18.4, 40.6], HW = 1.6, RC = 1.0, TOP = 7.1, HI = 2.65, T = 0.3;

const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) =>
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const back = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) =>
  m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)], -e.nx, 0, -e.nz);

function clearDeckLine(k: MassSite, e: Edge) {
  const m = k.m, f = m.f, y = k.mass.y1;
  for (let i = m.ni - 3; i >= Math.max(0, m.ni - 60000); i -= 3) {
    const v0 = m.idx[i], q0 = v0 * 10;
    if (Math.abs(f[q0 + 1] - y) > 0.2 || f[q0] < -1238 || f[q0] > -1201.5 || f[q0 + 2] < 1988 || f[q0 + 2] > 2043.5) continue;
    const edge = f[q0 + 9] === -7101;
    if (!edge && (f[q0 + 4] > -0.9 || Math.abs(f[q0 + 1] - y) > 0.05)) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const q = m.idx[i + j] * 10, dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1];
      const s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
      inside = edge ? Math.abs(f[q + 1] - y) < 0.2 && (o > -0.3 || s < 0.3 || s > e.len - 0.3) && o > -35.5 : o > -RC - 0.05 && o < 0.05 && DOORS.some((d) => Math.abs(s - d) < HW + 0.05);
    }
    if (inside) m.idx[i + 1] = m.idx[i + 2] = v0;
  }
}

function joints(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, marks: number[]) {
  const top = y0 + TOP - 0.27;
  for (const s of marks) m.wall(e, s - 0.025, s + 0.025, y0 + HI, top, s, y0, 0.015);
  for (const h of [4.1, 5.55]) m.wall(e, s0, s1, y0 + h, y0 + h + 0.04, s0, h, 0.015);
}
const even = (s0: number, s1: number) => {
  const n = Math.max(1, Math.round((s1 - s0) / 3.7));
  return Array.from({ length: n - 1 }, (_, i) => s0 + ((s1 - s0) * (i + 1)) / n);
};

function parapet(k: MassSite, e: Edge, s0: number, s1: number, c0 = 0, c1 = 0, i0 = 0, i1 = 0) {
  const m = k.m, deck = k.mass.y1, top = k.mass.y0 + TOP, wall = k.detail.style.wall;
  m.paint(wall, 0, k.gr).wall(e, s0, s1, deck, k.lod === 2 ? top : top - 0.2, s0, deck - k.mass.y0);
  m.paint({ s: wall.s, c: shade(wall.c, 0.85) });
  back(m, e, s0 + i0, s1 - i1, deck, top, -T);
  if (k.lod === 2) return;
  m.paint(COPE).ebox(e, s0 - c0, s1 + c1, top - 0.2, top, -T - 0.04, 0.04, 1);
  m.faceTo([at(e, s0 - c0, top - 0.2, 0.04), at(e, s1 + c1, top - 0.2, 0.04), at(e, s1 + c1, top - 0.27, 0), at(e, s0 - c0, top - 0.27, 0)], e.nx, -0.5, e.nz);
}

function entry(k: MassSite, e: Edge, d: number) {
  const m = k.m, y0 = k.mass.y0, deck = k.mass.y1, top = y0 + TOP, a = d - HW, b = d + HW, cy = y0 + 3.2, wall = k.detail.style.wall;
  m.paint(RED).wall(e, a, b, deck, top, a, 0, -RC);
  m.paint(wall);
  cheek(m, e, a + 0.01, y0 - 0.3, top, -RC, 0, 1);
  cheek(m, e, b - 0.01, y0 - 0.3, top, -RC, 0, -1);
  if (k.lod === 2) { m.paint(ALU).ebox(e, a, b, cy, cy + 0.28, -RC, 1.9); return; }
  m.paint({ s: wall.s, c: shade(wall.c, 0.85) });
  cheek(m, e, a - T, deck, top, -RC - T, -T, -1);
  cheek(m, e, b + T, deck, top, -RC - T, -T, 1);
  back(m, e, a - T, b + T, deck, top, -RC - T);
  m.paint(COPE);
  flat(m, e, a - T, a, top, -RC - T, -T, 1);
  flat(m, e, b, b + T, top, -RC - T, -T, 1);
  flat(m, e, a, b, top, -RC - T, -RC, 1);
  m.paint(ALU).ebox(e, a + 0.03, b - 0.03, cy, cy + 0.28, -RC, 1.9, 1);
  m.paint(UNDER); flat(m, e, a + 0.03, b - 0.03, cy, -RC, 1.9, -1);
  m.paint(ALU);
  for (const q of [a + 0.25, b - 0.25]) m.beam(at(e, q, cy + 0.26, 1.7), at(e, q, cy + 1.7, -RC), 0.05);
  const win = { ...k.detail.style.win, frame: 0xb4b8ba };
  m.paint(ALU).wall(e, a, b, cy - 0.1, cy, a, 0, -RC + 0.02);
  m.wall(e, a, b, y0 + 2.45, y0 + 2.6, a, 0, -RC + 0.02);
  k.pane(e, a + 0.02, b - 0.02, y0 + 2.6, cy - 0.1, -RC + 0.02, win);
  for (const [p, q] of [[a + 0.02, d - 0.92], [d + 0.92, b - 0.02]]) k.pane(e, p, q, y0 + 0.05, y0 + 2.45, -RC + 0.02, win, 1);
  m.paint(PAVE); flat(m, e, a, b, y0 + 0.06, -RC, 2.2, 1);
  if (k.lod) return;
  m.paint(RIB);
  for (let y = cy + 0.4; y < top - 0.08; y += 0.22) m.wall(e, a, b, y, y + 0.07, a, y, -RC + 0.015);
}

const flatC = (c: number): Surf => ({ s: SURF.plain, c });
const NAVY = 0x13294b, ORANGE = 0xe8602c;
const poly = (m: MeshBuf, e: Edge, pts: number[][], o: number) => m.faceTo(pts.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
const rect = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);

function line(k: MassSite, e: Edge, text: string, wide: number, left: number, y: number, em: number, fg: number, bg: number, o = 0.03) {
  const w = (wide * em) / 0.94 + 0.02, h = (0.7 * em) / 0.72, d = 0.04;
  k.signs.push({ text, p: at(e, left + (wide * em) / 2, y, o + d + (k.lod ? 0.05 : 0)), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: false, lit: false,
    bare: { depth: d, layers: k.lod ? 0 : 2, markColor: fg, shadow: shade(bg, 0.55) } });
}

function block(m: MeshBuf, e: Edge, kind: 'I' | 'P', s: number, y: number, h: number, o: number) {
  const R = (x: number, v: number, w: number, t: number, g: number, q: number) => rect(m, e, s + (x - g) * h, s + (x + w + g) * h, y + (v - g) * h, y + (v + t + g) * h, q);
  const bowl = (cx: number, cy: number, rx: number, ry: number, q: number) =>
    poly(m, e, Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 + (i / 8) * Math.PI; return [s + (cx + Math.cos(a) * rx) * h, y + (cy + Math.sin(a) * ry) * h]; }), q);
  for (const [c, g, q] of [[NAVY, 0.06, o], [ORANGE, 0, o + 0.015]]) {
    m.paint(flatC(c));
    if (kind === 'I') { R(0.17, 0, 0.28, 1, g, q); R(0, 0, 0.62, 0.2, g, q); R(0, 0.8, 0.62, 0.2, g, q); continue; }
    R(0.12, 0, 0.27, 1, g, q); R(0, 0, 0.52, 0.19, g, q); R(0, 0.81, 0.5, 0.19, g, q); R(0.3, 0.4, 0.2, 0.6, g, q);
    bowl(0.5, 0.7, 0.3 + g, 0.3 + g, q);
  }
  if (kind !== 'P') return;
  m.paint(flatC(NAVY));
  R(0.39, 0.6, 0.1, 0.2, 0, o + 0.03);
  bowl(0.49, 0.7, 0.11, 0.1, o + 0.03);
}

function signs(k: MassSite, e: Edge) {
  const m = k.m, y0 = k.mass.y0, wall = k.detail.style.wall.c, o = k.lod ? 0.04 : 0.025;
  const a = 5.2, b = y0 + 4.0;
  m.paint(flatC(0xd24a22));
  if (k.lod) rect(m, e, a, a + 1.35, b, b + 1.4, o); else m.relief(e, a, a + 1.35, b, b + 1.4, 0.1);
  line(k, e, 'Lw', 1.39, a + 0.12, b + 0.36, 0.62, 0xc9d3e0, 0xd24a22, k.lod ? 0.06 : 0.11);
  line(k, e, 'LabWorks', 4.82, a + 1.55, b + 0.42, 0.98, 0x2c4470, wall);
  const em = 0.7, h = 0.98, s0 = 46.2;
  const rows: ['I' | 'P', string, number, number][] = [['I', 'llinois', 2.89, 0], ['P', 'lasma', 2.84, 0.76], ['I', 'nstitute', 3.61, 1.44]];
  rows.forEach(([g, t, w, dx], i) => {
    const s = s0 + dx, y = y0 + 5.2 - i * 0.78;
    block(m, e, g, s, y, h, o + i * 0.045);
    line(k, e, t, w, s + (g === 'I' ? 0.62 : 0.8) * h + 0.15, y + h * 0.7, em, NAVY, wall, 0.03);
  });
}

function table(k: MassSite, e: Edge) {
  const m = k.m, [x, z] = pt2(e, 48.8, 1.0), g = k.groundY(x, z);
  m.paint(flatC(0x2a5cb0));
  m.cyl(x, g + 0.72, z, 0.6, 0.6, 0.05, k.lod ? 6 : 12);
  if (k.lod) return;
  m.paint(flatC(0x1c1c1e)).cyl(x, g, z, 0.06, 0.06, 0.72, 6);
  for (const [ds, dO] of [[-0.85, 0], [0.85, 0], [0, -0.8], [0, 0.8]]) {
    const [px, pz] = pt2(e, 48.8 + ds, 1.0 + dO);
    m.paint(flatC(0x1c1c1e)).beam([x, g + 0.3, z], [px, g + 0.42, pz], 0.05);
    m.paint(flatC(0x2a5cb0)).box(px, g + 0.42, pz, ds ? 0.3 : 0.8, 0.05, ds ? 0.8 : 0.3, 1, 0, 0);
  }
}

function openSky(city: City, model: Model) {
  for (const w of model.detail?.[0]?.walls ?? []) for (const p of w.fit?.panels ?? []) {
    if (!p.win || !p.id) continue;
    const win = p.win = { ...p.win, base: model.base - 60 };
    p.id = city.addStyle(win);
  }
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, y0 = k.mass.y0, c = k.detail.style.wall.c;
  const E = edgeAB([-1202.2, 2042.7], [-1202.3, 1988.7]), N = edgeAB([-1202.3, 1988.7], [-1237.5, 1988.8]), S = edgeAB([-1237.4, 2042.8], [-1202.2, 2042.7]);
  const W = edgeAB([-1237.5, 1988.8], [-1237.4, 2042.8]);
  const runs = [[0, DOORS[0] - HW], [DOORS[0] + HW, DOORS[1] - HW], [DOORS[1] + HW, E.len]];
  clearDeckLine(k, E);
  parapet(k, E, runs[0][0], runs[0][1], 0.03, 0);
  parapet(k, E, runs[1][0], runs[1][1]);
  parapet(k, E, runs[2][0], runs[2][1], 0, 0.03);
  parapet(k, N, 0, N.len, -T, 0, T, 0); parapet(k, S, 0, S.len, 0, -T, 0, T);
  m.paint(k.detail.style.wall);
  cheek(m, N, N.len, k.mass.y1, y0 + TOP, -T, 0, 1);
  cheek(m, S, 0, k.mass.y1, y0 + TOP, -T, 0, -1);
  for (const d of DOORS) entry(k, E, d);
  if (k.lod === 2) return;
  signs(k, E);
  table(k, E);
  m.paint(COPE).ebox(W, T, W.len - T, k.mass.y1 - 0.14, k.mass.y1 + 0.03, -0.2, 0.03, 1);
  if (k.lod) return;
  m.paint(GREY);
  for (const w of k.detail.walls) {
    const ps = (w.fit?.panels ?? []).filter((p) => p.y1 < y0 + HI + 0.1).sort((p, q) => p.s0 - q.s0);
    let t = -1;
    const gap = (to: number) => { if (t >= 0 && to - t > 0.05) for (let i = 0; i < 17; i++) { const y = y0 + 0.99 + i * 0.1; m.wall(w.e, t, to, y, y + 0.03, t, y, 0.012); } };
    for (const p of ps) {
      if (t < 0 || p.s0 - t > 4) { t = p.s0; }
      if (!p.win) { if (!ps.some((o) => o !== p && Math.abs(o.s0 - p.s1) < 0.05)) { gap(p.s1); t = -1; } continue; }
      for (let i = 0; i < p.n; i++) {
        const mid = p.a + (i + 0.5) * p.bw;
        gap(mid - p.win.w / 2 - 0.01);
        t = mid + p.win.w / 2 + 0.01;
      }
      if (!ps.some((o) => o !== p && Math.abs(o.s0 - p.s1) < 0.05)) { gap(p.s1); t = -1; }
    }
  }
  m.paint({ s: SURF.plain, c: shade(c, 0.74) });
  const marks = (first: number, n: number) => Array.from({ length: n }, (_, i) => first + i * 3.7 - 1.0);
  joints(m, E, runs[0][0], runs[0][1], y0, [0.45, ...marks(3.0, 3), 13.1, 16.35]);
  joints(m, E, runs[1][0], runs[1][1], y0, marks(22.1, 5));
  joints(m, E, runs[2][0], runs[2][1], y0, [...marks(44.1, 3), E.len - 0.45]);
  joints(m, N, 0, N.len, y0, [0.45, ...marks(2.7, 3), 12, ...even(12, N.len)]);
  joints(m, S, 0, S.len, y0, [5.8, ...even(5.8, S.len - 12), S.len - 12, ...marks(S.len - 10.1, 3), S.len - 0.45]);
  for (const [e, l] of [[E, [...marks(3.0, 3), ...marks(22.1, 5), ...marks(44.1, 3)]], [N, marks(2.7, 3)], [S, marks(S.len - 10.1, 3)]] as [Edge, number[]][])
    for (const s of l) m.wall(e, s - 0.025, s + 0.025, y0, y0 + 0.95, s, y0, 0.015);
  for (const s of even(0, W.len)) if (Math.abs(s - 20.5) > 1) m.wall(W, s - 0.025, s + 0.025, y0, k.mass.y1 - 0.14, s, y0, 0.015);
}

export default { id: 'osm:way/1486263951', keepCorrections: true, arrange: openSky, draw } satisfies Site;
