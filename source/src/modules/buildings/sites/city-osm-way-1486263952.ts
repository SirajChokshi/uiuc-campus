
import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type Site, type Surf } from './_api.ts';

const flatC = (c: number): Surf => ({ s: SURF.plain, c });
const RED = flatC(0x8a3a3c), RIB = flatC(0x6a2a2d), COPE = flatC(0x83373a);
const BACK: Surf = { s: SURF.metal, c: 0xb9bcbd };
const STEEL = flatC(0x6b4a44);
const ALU: Surf = { s: SURF.metal, c: 0xa4a8ab };
const UNDER = flatC(0xb8babb);
const DARK = flatC(0x1f2224), BRONZE = flatC(0x3a3c3c);
const NAVY = 0x13294b, ORANGE = 0xe8602c, GREEN = 0x1d6b4c, WHITE = 0xf2f2ee;
const A0 = 3.0, A1 = 26.2, B0 = 30.8, B1 = 50.7, RECESS = 1.8, LOAD = 17.7, PIER = 0.35;
const V0 = 8.6, V1 = 12.2, VD = -0.6, WINS = [16.2, 19.9, 23.6];

const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) =>
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
const slab = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const poly = (m: MeshBuf, e: Edge, pts: number[][], o: number) => m.faceTo(pts.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
const rect = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);

function ribs(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, pitch = 0.16) {
  m.paint(RIB);
  for (let y = y0 + pitch * 0.5; y < y1 - 0.05; y += pitch) rect(m, e, s0, s1, y, y + pitch * 0.3, o + 0.012);
}

function joints(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, c: number, o = 0, marks?: number[]) {
  m.paint(flatC(shade(c, 0.72)));
  const n = Math.max(1, Math.round((s1 - s0) / 4.2)), rows = Math.max(1, Math.round((y1 - y0) / 0.8));
  for (const s of marks ?? Array.from({ length: n - 1 }, (_, i) => s0 + ((s1 - s0) * (i + 1)) / n)) rect(m, e, s - 0.022, s + 0.022, y0, y1, o + 0.012);
  for (let i = 1; i < rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; rect(m, e, s0, s1, y, y + 0.04, o + 0.012); }
}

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
  const em = 0.54, h = 0.76, s0 = 42.8;
  const rows: ['I' | 'P', string, number, number][] = [['I', 'llinois', 2.89, 0], ['P', 'lasma', 2.84, 0.6], ['I', 'nstitute', 3.61, 1.12]];
  rows.forEach(([g, t, w, dx], i) => {
    const s = s0 + dx, y = y0 + 4.42 - i * 0.62;
    block(m, e, g, s, y, h, o + i * 0.045);
    line(k, e, t, w, s + (g === 'I' ? 0.62 : 0.8) * h + 0.12, y + h * 0.7, em, NAVY, wall, 0.03);
  });
  const t0 = 15.6, ty = y0 + 4.72, q = 0.46;
  m.paint(flatC(0xe6e8ea));
  if (k.lod) rect(m, e, t0, t0 + 0.95, ty - 0.5, ty + 0.5, o); else m.relief(e, t0, t0 + 0.95, ty - 0.5, ty + 0.5, 0.05);
  if (!k.lod) {
    m.paint(flatC(0x4a78b8));
    for (const [a, b, c, d] of [[0.18, 0.3, 0.1, 0.3], [0.18, 0.46, 0.22, 0.3], [0.38, 0.46, -0.1, 0.3], [0.38, 0.62, -0.1, -0.02], [0.54, 0.62, -0.1, 0.3], [0.54, 0.78, 0.22, 0.3], [0.54, 0.78, -0.1, -0.02]])
      rect(m, e, t0 + a, t0 + b, ty + c, ty + d, 0.062);
    m.paint(flatC(0x9aa6b4));
    for (const v of [-0.24, -0.36]) rect(m, e, t0 + 0.18, t0 + 0.78, ty + v, ty + v + 0.05, 0.062);
  }
  line(k, e, 'Indoor Climate', 7.0, t0 + 1.15, ty + 0.25, q, 0x1c3f8c, wall);
  line(k, e, 'Research & Training', 9.67, t0 + 1.15, ty - 0.25, q, 0x1c3f8c, wall);
  const cs = 8.8, cy = y0 + 4.74, n = k.lod ? 12 : 24;
  const oval = (rx: number, ry: number, c: number, z: number) => {
    m.paint(flatC(c));
    poly(m, e, Array.from({ length: n }, (_, i) => [cs + Math.cos((i / n) * 6.2832) * rx, cy + Math.sin((i / n) * 6.2832) * ry]), z);
  };
  oval(1.75, 0.56, GREEN, o); oval(1.66, 0.5, WHITE, o + 0.012); oval(1.6, 0.46, GREEN, o + 0.024);
  m.paint(flatC(GREEN));
  rect(m, e, cs - 1.75, cs + 1.75, cy - 0.86, cy - 0.64, o);
  if (!k.lod) { m.paint(flatC(0xd8e4dc)); for (let i = 0; i < 9; i++) rect(m, e, cs - 1.55 + i * 0.35, cs - 1.3 + i * 0.35, cy - 0.78, cy - 0.72, o + 0.012); }
  k.signs.push({ text: 'COUNTRY Financial', p: at(e, cs, cy, o + 0.06), nx: e.nx, nz: e.nz, w: 2.3, h: 0.8, fg: WHITE, bg: GREEN, serif: false, lit: false,
    bare: { depth: 0.01, layers: 0, markColor: WHITE, shadow: GREEN } });
}

function hazard(k: MassSite, e: Edge) {
  const m = k.m, s = e.len - 1.5, y = k.mass.y0 + 4.5, r = 0.33, o = PIER + 0.025, Z = 0.72;
  const dia = (ds: number, dy: number, q: number, c: number, z: number) => { m.paint(flatC(c)); poly(m, e, [[ds, dy - q], [ds + q, dy], [ds, dy + q], [ds - q, dy]].map(([a, b]) => [s + a * Z, y + b * Z]), z); };
  dia(0, 0, r * 2 + 0.05, 0x2a2a2a, o);
  dia(0, r, r * 0.95, 0xc8322c, o + 0.012); dia(-r, 0, r * 0.95, 0x2c4fa0, o + 0.012); dia(r, 0, r * 0.95, 0xe0c030, o + 0.012); dia(0, -r, r * 0.95, 0xf0f0f0, o + 0.012);
  if (k.lod) return;
  m.paint(flatC(0x151515));
  const bar = (a: number, b: number, c: number, d: number) => poly(m, e, [[a - 0.03, b], [a + 0.03, b], [c + 0.03, d], [c - 0.03, d]].map(([u, v]) => [s + u * Z, y + v * Z]), o + 0.025);
  const rule = (a: number, b: number, v: number, w: number) => rect(m, e, s + a * Z, s + b * Z, y + v * Z, y + w * Z, o + 0.025);
  bar(0.06, r - 0.15, 0.06, r + 0.15); bar(-0.1, r - 0.04, 0.06, r + 0.15); rule(-0.12, 0.12, r - 0.07, r - 0.02);
  bar(r + 0.02, -0.15, r + 0.02, 0.15); bar(r - 0.07, 0.07, r + 0.02, 0.15);
  for (const d of [-0.08, 0.08]) bar(-r + d, -0.14, -r + d, 0.14);
  for (const d of [-0.14, 0.12]) rule(-r - 0.11, -r + 0.11, d, d + 0.05);
  bar(-0.06, -r - 0.12, -0.13, -r + 0.12); bar(-0.06, -r - 0.12, 0, -r + 0.1); bar(0.06, -r - 0.12, 0, -r + 0.1); bar(0.06, -r - 0.12, 0.13, -r + 0.12);
  rule(-0.17, 0.17, -r - 0.025, -r + 0.025);
}

function storefront(k: MassSite, e: Edge, a: number, b: number, o: number, head: number) {
  const m = k.m, y0 = k.mass.y0, d = (a + b) / 2, win = { ...k.detail.style.win, frame: DARK.c };
  m.paint(BRONZE); rect(m, e, a, b, y0 + 2.42, y0 + head, o + 0.02);
  for (const [p, q] of [[a, d - 0.95], [d + 0.95, b]]) {
    rect(m, e, p, q, y0 - 0.1, y0 + 2.42, o + 0.02);
    k.pane(e, p + 0.08, q - 0.08, y0 + 0.2, y0 + 2.36, o + 0.035, win);
  }
}

function darkenTrim(k: MassSite, e: Edge) {
  const m = k.m, f = m.f, c = m.c, y1 = k.mass.y0 + 2.8;
  for (let v = m.nv - 1; v >= Math.max(0, m.nv - 40000); v--) {
    const q = v * 10, j = v * 4;
    if (f[q + 1] > y1 || c[j] < c[j + 1] * 1.6 || f[q + 9] > 0) continue;
    const dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
    if ((s > V0 + 0.05 && s < V1 - 0.05 && o > VD - 0.3 && o < 0.3) || (s > A1 + 0.4 && s < B0 - 0.4 && o > -RECESS - 0.3 && o < -RECESS + 0.4)) { c[j] = 0x3a; c[j + 1] = 0x3c; c[j + 2] = 0x3c; }
  }
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, y0 = k.mass.y0, deck = k.mass.y1, top = y0 + 7.2, fine = k.lod === 0;
  const C: [number, number][] = [[-1201.7, 2120.7], [-1202.3, 2067], [-1235.6, 2067.3], [-1235.1, 2121.1]];
  const wallC = k.detail.style.wall.c;
  const walls = C.map((a, i) => edgeAB(a, C[(i + 1) % 4]));
  const inset = (e: Edge) => (Math.abs(e.nx) > 0.7 ? RECESS + 0.05 : 3.0);
  for (const e of walls) {
    const along = Math.abs(e.nx) > 0.7 ? 3.0 : RECESS + 0.05, d = -inset(e);
    const f = edgeAB(pt2(e, along, d), pt2(e, e.len - along, d));
    m.paint(RED).ebox(f, -0.06, f.len + 0.06, deck - 0.1, top, -0.12, 0, k.lod === 2 ? 3 : 1);
    if (k.lod === 2) continue;
    const back = edgeAB(pt2(f, f.len, -0.13), pt2(f, 0, -0.13));
    m.paint(BACK).wall(back, 0, back.len, deck, top - 0.1, 0, 0);
    m.paint(COPE).ebox(e, -0.1, e.len + 0.1, k.top - 0.2, k.top + 0.06, -0.38, 0.1);
    if (!fine) { ribs(m, f, 0, f.len, deck + 0.3, top, 0.02, 0.5); continue; }
    ribs(m, f, 0, f.len, deck + 0.1, top, 0);
    m.paint(STEEL);
    for (let s = 1.5; s < back.len - 1; s += 3.6) {
      rect(m, back, s - 0.05, s + 0.05, deck, top - 0.15, 0.02);
      m.beam(at(back, s, top - 0.5, 0.03), at(back, s, deck, 1.2), 0.07);
    }
    rect(m, back, 0, back.len, deck + 0.5, deck + 0.6, 0.02);
    if (e.nz < -0.7) { joints(m, e, 0, LOAD - 2.1, y0 + 2.9, k.top - 0.15, wallC); joints(m, e, LOAD + 2.1, e.len, y0 + 2.9, k.top - 0.15, wallC); }
    else if (e.nx < 0.7) joints(m, e, 0, e.len, y0 + 2.7, k.top - 0.15, wallC);
  }
  const e = walls[0], N = walls[1], cy = y0 + 2.85, end = B0 + 2.4;
  m.paint(RED).wall(e, A1, B0, deck - 0.2, top - 0.02, 0, 0, -RECESS + 0.01);
  if (k.lod === 2) { m.paint(ALU).ebox(e, A0, end, cy, cy + 0.24, -RECESS, 1.4, 1); return; }
  m.paint(ALU).ebox(e, A0, end, cy, cy + 0.24, -RECESS, 1.4, 1);
  m.paint(UNDER); slab(m, e, A0, end, cy, -RECESS, 1.4, -1);
  m.paint(COPE);
  for (const [a, b] of [[0, A0], [B1, e.len]]) m.ebox(e, a - (a ? 0.04 : 0.1), b + (a ? 0.1 : 0.04), k.top - 0.2, k.top + 0.06, 0, PIER + 0.1);
  darkenTrim(k, e);
  storefront(k, e, V0, V1, VD, 2.9);
  storefront(k, e, A1 + 0.5, B0 - 0.5, -RECESS, 2.85);
  signs(k, e);
  hazard(k, e);
  m.paint({ s: SURF.concrete, c: 0xb9b5ac });
  slab(m, e, V0, V1, y0 + 0.05, VD, 0.6, 1);
  m.paint({ s: SURF.metal, c: 0xc4c6c6 });
  for (const [s, o, h] of [[34, -25, 3.4], [36.5, -25.5, 3.0], [39, -25, 3.6], [44, -8, 3.2]]) {
    const [x, z] = pt2(e, s, o);
    m.cyl(x, deck, z, 0.22, 0.2, h, fine ? 10 : 5);
    if (fine) m.cyl(x, deck, z, 0.45, 0.3, 0.8, 8);
  }
  if (!fine) return;
  ribs(m, e, A1, B0, y0 + 3.1, top, -RECESS + 0.01);
  m.paint(DARK);
  cheek(m, e, V0 + 0.04, y0 - 0.2, cy, VD, 0.01, 1); cheek(m, e, V1 - 0.04, y0 - 0.2, cy, VD, 0.01, -1);
  ribs(m, e, A0, V0, y0, y0 + 0.9, 0, 0.13);
  ribs(m, e, B0, B1, y0, y0 + 0.9, 0, 0.13);
  ribs(m, N, 0.5, 13.7, y0, y0 + 0.9, 0, 0.13);
  m.paint(DARK);
  rect(m, e, A0, V0, y0 + 2.76, cy, 0.02); rect(m, e, B0, B1, y0 + 2.76, y0 + 2.9, 0.02);
  for (const s of WINS) rect(m, e, s - 0.8, s + 0.8, y0 + 2.76, cy, 0.02);
  const marksA = [V0, V1, 15.4, 17.0, 19.1, 20.7, 22.8, 24.4];
  joints(m, e, A0, A1, cy + 0.24, k.top - 0.15, wallC, 0, [5.8, ...marksA]);
  m.paint(flatC(shade(wallC, 0.72)));
  for (const s of marksA.slice(2)) rect(m, e, s - 0.022, s + 0.022, y0, y0 + 0.9, 0.012);
  for (const [a, b] of [[V1, 15.4], [17, 19.1], [20.7, 22.8], [24.4, A1]]) for (const h of [0.95, 1.9]) rect(m, e, a, b, y0 + h, y0 + h + 0.04, 0.012);
  joints(m, e, B0, B1, cy + 0.1, k.top - 0.15, wallC);
  joints(m, e, 0, A0, y0 + 0.3, k.top - 0.15, wallC, PIER);
  joints(m, e, B1, e.len, y0 + 0.3, k.top - 0.15, wallC, PIER);
  for (const s of [5.2, 7.6, 10.2, 13.4, 16.6, 19.8, 23.0, 25.4, 31.8]) {
    const hi = s > 7 && s < 21.5 ? cy + 0.95 : cy + 1.25;
    m.paint(ALU).beam(at(e, s, cy + 0.22, 1.25), at(e, s, hi, 0), 0.045);
    m.relief(e, s - 0.1, s + 0.1, hi - 0.12, hi + 0.12, 0.04);
  }
  m.paint(flatC(0x3a3532));
  for (const s of [5, 12, 20.6, 28]) m.relief(N, s - 0.15, s + 0.15, y0 + 3.5, y0 + 3.8, 0.18);
  m.paint(flatC(0xd8b020));
  for (const s of [LOAD - 2.2, LOAD + 2.2]) { const [x, z] = pt2(N, s, 0.35); m.cyl(x, k.groundY(x, z) - 0.1, z, 0.09, 0.09, 1.3, 8); }
}

export default { id: 'osm:way/1486263952', keepCorrections: true, draw } satisfies Site;
