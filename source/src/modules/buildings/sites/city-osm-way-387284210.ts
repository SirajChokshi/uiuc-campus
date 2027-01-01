import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type Site, type Surf, type P3 } from './_api.ts';
import * as D from './_city-0-kit.ts';

function walk(k: MassSite, e: Edge, path: [number, number][], hw: number, col: Surf) {
  if (k.col || k.lod === 2) return;
  const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
  k.m.paint(col);
  for (let j = 0; j + 1 < path.length; j++) {
    const [s0, o0] = path[j], [s1, o1] = path[j + 1], l = Math.hypot(s1 - s0, o1 - o0), us = (s1 - s0) / l, uo = (o1 - o0) / l;
    const n = Math.max(1, Math.ceil(l / (k.lod ? 4 : 1.5))), ext = j + 2 < path.length ? hw : 0;
    for (let q = 0; q < n; q++) {
      const a = (l * q) / n, b = q === n - 1 ? l + ext : (l * (q + 1)) / n;
      const C = (t: number, w: number) => G(s0 + us * t - uo * w, o0 + uo * t + us * w);
      k.m.faceTo([C(a, -hw), C(a, hw), C(b, hw), C(b, -hw)], 0, 1, 0);
    }
  }
}

function build(k: MassSite) {
  if (k.mass.part === 1 && !k.col && k.lod < 2) {
    const y = k.model.base, m = k.m.paint({ s: SURF.plain, c: 0xe6dcc0 }), e = edgeAB([1022.8, 27.6], [1022.8, 34.4]);
    m.ebox(e, -0.05, e.len + 0.05, y + 3.95, y + 4.22, -0.1, 0.25);
    const G = [[0, 4.2], [1.36, 7.32], [3.4, 9.0], [5.44, 7.32], [6.8, 4.2]];
    const board = (a: number[], b: number[], o: number) => k.lod ? m.faceTo([at(e, a[0], y + a[1] + 0.04, o), at(e, b[0], y + b[1] + 0.04, o), at(e, b[0], y + b[1] - 0.22, o), at(e, a[0], y + a[1] - 0.22, o)], e.nx, 0, e.nz) : m.beam(at(e, a[0], y + a[1] - 0.08, o), at(e, b[0], y + b[1] - 0.08, o), 0.25);
  for (let j = 0; j < 4; j++) board(G[j], G[j + 1], 0.12);
    return;
  }
  if (k.mass.part !== 0) return;
  const y = k.model.base, m = k.m, e = edgeAB([1033, 22.3], [1023.9, 22.3]), t = { s: SURF.plain, c: 0xe6dcc0 };
  const br = { s: SURF.brick3, c: 0xa85e4c }, dk = { s: SURF.wood, c: 0xa8703e }, lite = k.lod > 0;
  const q = edgeAB([1033, 22.9], [1023.9, 22.9]), cx = 1031.15;
  if (!k.col && k.lod === 2) { m.paint(br).box(cx, y - 0.5, 22.3, 1.2, 11, 0.9); return; }
  m.paint(br).box(cx, y - 0.5, 22.3, 1.5, 5.3, 0.9);
  m.box(cx, y + 6.6, 22.35, 0.95, 3.9, 0.8);
  const A: P3[] = [[cx - 0.75, y + 4.8, 21.85], [cx + 0.75, y + 4.8, 21.85], [cx + 0.75, y + 4.8, 22.75], [cx - 0.75, y + 4.8, 22.75]];
  const B: P3[] = [[cx - 0.475, y + 6.6, 21.95], [cx + 0.475, y + 6.6, 21.95], [cx + 0.475, y + 6.6, 22.75], [cx - 0.475, y + 6.6, 22.75]];
  const N = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let j = 0; j < 4; j++) m.faceTo([A[j], A[(j + 1) % 4], B[(j + 1) % 4], B[j]], N[j][0], 0.1, N[j][1]);
  const d = D.mainDoor(k);
  if (d) {
    const g = d.ground, fl = g + d.rise, s0 = 4.9, s1 = 8.7, c = d.s, hw = 0.75;
    m.paint(dk).ebox(q, s0, s1, g - 0.5, fl, -1.7, 0.7, 1);
    const n = lite && !k.col ? 2 : 4;
    for (let j = 1; j < n; j++) m.ebox(q, c - hw, c + hw, g - 0.5, fl - ((fl - g) * j) / n, 0.7, 0.7 + (1.2 * j) / n, 1);
    m.paint(t);
    for (const s of [s0 + 0.12, c - hw - 0.14, c + hw + 0.14, s1 - 0.12]) {
      m.paint(t).ebox(q, s - 0.1, s + 0.1, fl + 0.85, y + 3.3, 0.45, 0.65, 3);
      m.paint({ s: SURF.concrete, c: 0xb5afa4 }).ebox(q, s - 0.15, s + 0.15, g - 0.5, fl + 0.85, 0.4, 0.72, 1);
      if (!k.col && !lite) { m.paint(t); m.ebox(q, s - 0.14, s + 0.14, fl + 0.85, fl + 0.97, 0.41, 0.69); m.ebox(q, s - 0.14, s + 0.14, y + 3.1, y + 3.22, 0.41, 0.69); }
    }
    m.paint(t);
    for (const [a, b] of [[s0 + 0.27, c - hw - 0.29], [c + hw + 0.29, s1 - 0.27]]) {
      if (b - a < 0.2) continue;
      m.paint(dk);
      if (k.col || lite) m.ebox(q, a, b, fl, fl + 0.9, 0.52, 0.58);
      else { m.ebox(q, a, b, fl + 0.82, fl + 0.9, 0.5, 0.6); for (let u = a + 0.1; u < b; u += 0.18) m.ebox(q, u - 0.025, u + 0.025, fl, fl + 0.82, 0.53, 0.58, 3); }
    }
    if (!k.col && !lite) for (const sg of [-1, 1]) {
      const u = c + sg * (hw + 0.02);
      m.paint(dk).beam(at(e, u, fl + 0.88, 0), at(e, u, g + 0.95, 1.0), 0.07);
      m.beam(at(e, u, g, 1.0), at(e, u, g + 0.97, 1.0), 0.08);
    }
    walk(k, e, [[c, 0.9], [c, 10.2]], 0.7, { s: SURF.concrete, c: 0xa9a49b });
    if (!k.col && k.lod < 2) {
      m.paint(t).ebox(q, s0, s1, y + 3.2, y + 3.3, -1.7, 0.6, 2);
      const bk = edgeAB([1033, 24.5], [1023.9, 24.5]);
      if (!lite) for (const sg of [-1, 1]) m.relief(bk, c + sg * 0.58 - 0.08, c + sg * 0.58 + 0.08, fl, fl + d.h, 0.06, lite);
      if (!lite) m.relief(bk, c - 0.7, c + 0.7, fl + d.h, fl + d.h + 0.18, 0.08, lite);
    }
  }
  if (k.col || k.lod === 2) return;
  m.paint({ s: SURF.concrete, c: 0x6a645e }).box(cx, y + 10.5, 22.35, 1.05, 0.12, 0.9, 1, 0, 0);
  m.paint(t).ebox(e, -0.3, e.len + 0.3, y + 3.28, y + 3.62, -0.1, 0.3);
  const wv = edgeAB([1023.9, 22.3], [1023.9, 27.6]);
  m.ebox(wv, 0, wv.len, y + 3.28, y + 3.62, -0.1, 0.3);
  m.ebox(wv, 2.2, 5.0, y + 2.95, y + 3.1, 0, 0.72);
  const G = [[0, 3.6], [1.82, 7.5], [4.55, 9.6], [7.28, 7.5], [9.1, 3.6]];
  const board = (a: number[], b: number[], o: number) => k.lod ? m.faceTo([at(e, a[0], y + a[1] + 0.04, o), at(e, b[0], y + b[1] + 0.04, o), at(e, b[0], y + b[1] - 0.22, o), at(e, a[0], y + a[1] - 0.22, o)], e.nx, 0, e.nz) : m.beam(at(e, a[0], y + a[1] - 0.08, o), at(e, b[0], y + b[1] - 0.08, o), 0.25);
  for (let j = 0; j < 4; j++) board(G[j], G[j + 1], 0.12);
  m.relief(e, 2.7, 6.5, y + 4.15, y + 4.3, 0.1, lite);
  m.relief(e, 2.7, 6.5, y + 6.0, y + 6.15, 0.1, lite);
  for (const s of [2.78, 3.87, 5.33, 6.42]) m.relief(e, s - 0.1, s + 0.1, y + 4.3, y + 6.0, 0.1, lite);
  const disc = (r: number, o: number) => { const n = lite ? 8 : 14; m.faceTo(Array.from({ length: n }, (_, j) => at(e, 4.55 + Math.cos((j / n) * 6.2832) * r, y + 8.5 + Math.sin((j / n) * 6.2832) * r, o)), 0, 0, -1); };
  disc(0.36, 0.04);
  m.paint({ s: SURF.louver, c: 0xb8b2a4 }); disc(0.27, 0.06);
}

export default {
  id: 'osm:way/387284210',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true, noLamp: true }); },
  draw: build,
  collide: build,
} satisfies Site;
