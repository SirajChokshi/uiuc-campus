import * as D from './_city-0-kit.ts';
import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const PAINT: Surf[] = [{ s: SURF.plain, c: 0xddd3bf }, { s: SURF.brick, c: 0xa0604e }, { s: SURF.concrete, c: 0xaaa59c }, { s: SURF.plain, c: 0xbdb5a6 }, { s: SURF.plain, c: 0xc9c0ae }, { s: SURF.shingle, c: 0x55585e }, { s: SURF.plain, c: 0x2c2c2e }];
const EDGES: number[][] = [[1023.6, -329.8, -1.0, 0.0], [1029.9, -328.4, -1.0, 0.0], [1029.6, -328.4, -0.0, -1.0], [1029.6, -328.4, -0.0, -1.0]];
const BOXES: number[][] = [
  [0,1,-0.02,6.62,-0.4,0.6,0,0.03,1],
  [0,0,-0.03,6.63,0.6,0.85,0,0.06,1],
  [0,0,-0.03,0.13,0.85,7.0,-0.03,0.04,0],
  [0,0,6.47,6.63,0.85,7.0,-0.03,0.04,0],
  [0,0,0.54,0.66,6.818,7.618,0,0.1,0],
  [0,0,2.34,2.46,8.673,9.473,0,0.1,0],
  [0,0,4.14,4.26,8.673,9.473,0,0.1,0],
  [0,0,5.94,6.06,6.818,7.618,0,0.1,0],
  [1,1,0,6.3,-0.5,0.72,0,2.4,2],
  [1,2,0,6.3,0.72,0.84,0,2.4,1],
  [1,0,0,6.3,3.54,3.84,0,2.35,1],
  [1,1,0.0,0.6,-0.5,1.94,1.8,2.4,1],
  [1,4,-0.05,0.65,1.94,2.04,1.75,2.45,0],
  [1,1,0.07,0.53,2.04,4.94,1.87,2.33,1],
  [1,4,0.02,0.58,4.94,5.04,1.82,2.38,0],
  [1,1,2.0,2.6,-0.5,1.94,1.8,2.4,1],
  [1,4,1.95,2.65,1.94,2.04,1.75,2.45,0],
  [1,1,2.07,2.53,2.04,4.94,1.87,2.33,1],
  [1,4,2.02,2.58,4.94,5.04,1.82,2.38,0],
  [1,1,3.7,4.3,-0.5,1.94,1.8,2.4,1],
  [1,4,3.65,4.35,1.94,2.04,1.75,2.45,0],
  [1,1,3.77,4.23,2.04,4.94,1.87,2.33,1],
  [1,4,3.72,4.28,4.94,5.04,1.82,2.38,0],
  [1,1,5.7,6.3,-0.5,1.94,1.8,2.4,1],
  [1,4,5.65,6.35,1.94,2.04,1.75,2.45,0],
  [1,1,5.77,6.23,2.04,4.94,1.87,2.33,1],
  [1,4,5.72,6.28,4.94,5.04,1.82,2.38,0],
  [1,2,4.3,5.7,-0.4,0.672,2.4,2.7,1],
  [1,2,4.3,5.7,-0.4,0.504,2.7,3.0,1],
  [1,2,4.3,5.7,-0.4,0.336,3.0,3.3,1],
  [1,2,4.3,5.7,-0.4,0.168,3.3,3.6,1],
  [1,6,4.325,4.375,0,1.05,3.575,3.625,0],
  [1,6,5.625,5.675,0,1.05,3.575,3.625,0],
];
const FACES: number[][] = [
];
const BEAMS: number[][] = [
  [0,0,0.1,0,0.6,6.918,0.05,0.6,7.568,0.42],
  [0,0,0.1,0,2.4,8.773,0.05,2.4,9.423,0.42],
  [0,0,0.1,0,4.2,8.773,0.05,4.2,9.423,0.42],
  [0,0,0.1,0,6.0,6.918,0.05,6.0,7.568,0.42],
  [1,6,0.05,0,4.35,1.79,2.4,4.35,1.05,3.6],
  [1,6,0.05,0,5.65,1.79,2.4,5.65,1.05,3.6],
];
const RAILS: number[][] = [
];
const PICKETS: number[][] = [
  [1,3,0.5,2.1,3.84,2.1,1.0],
  [1,3,0.6,2.0,0.84,2.1,1.0],
  [1,3,2.5,3.8,3.84,2.1,1.0],
  [1,3,2.6,3.7,0.84,2.1,1.0],
  [1,3,4.2,5.8,3.84,2.1,1.0],
  [2,3,0,1.8,0.84,0,1.0],
  [3,3,0,1.8,3.84,0,1.0],
];
const COLS: number[][] = [
];
const LABELS: [number, string, number, number, number, number, number, number, number][] = [
];
const SOLID: number[][] = [
  [1,0,6.3,-0.5,0.84,0,2.4],
  [1,0.0,0.6,0.84,4.94,1.8,2.4],
  [1,2.0,2.6,0.84,4.94,1.8,2.4],
  [1,3.7,4.3,0.84,4.94,1.8,2.4],
  [1,5.7,6.3,0.84,4.94,1.8,2.4],
  [1,0.3,2.3,0.84,1.84,2.05,2.15],
  [1,2.3,4.0,0.84,1.84,2.05,2.15],
  [1,0.25,0.35,0.84,1.84,0,1.8],
  [1,4.3,5.7,-0.4,0.672,2.4,2.7],
  [1,4.3,5.7,-0.4,0.504,2.7,3.0],
  [1,4.3,5.7,-0.4,0.336,3.0,3.3],
  [1,4.3,5.7,-0.4,0.168,3.3,3.6],
];

const edges: Edge[] = EDGES.map(([x, z, tx, tz]) => edgeAB([x, z], [x + tx, z + tz]));

function rail(k: MassSite, e: Edge, s0: number, s1: number, y: number, o: number, c: Surf) {
  if (k.lod === 2) return;
  const m = k.m.paint(c), fine = k.lod === 0 && k.fine;
  const bar = (a: number, b: number, y0: number, y1: number, t: number) => {
    if (fine) return m.ebox(e, a, b, y0, y1, o - t, o + t);
    m.wall(e, a, b, y0, y1, 0, 0, o);
    m.faceTo([at(e, a, y0, o - 0.02), at(e, b, y0, o - 0.02), at(e, b, y1, o - 0.02), at(e, a, y1, o - 0.02)], -e.nx, 0, -e.nz);
  };
  const n = fine ? 5 : 3, t = fine ? 0.025 : 0.05;
  for (let i = 0; i < n; i++) { const yy = y + 1.0 - (i * 0.85) / n; bar(s0, s1, yy - 2 * t, yy, 0.03); }
  const posts = Math.max(1, Math.round((s1 - s0) / 1.8));
  for (let i = 0; i <= posts; i++) { const s = s0 + 0.04 + ((s1 - s0 - 0.08) * i) / posts; bar(s - 0.035, s + 0.035, y, y + 1.0, 0.035); }
}

function pickets(k: MassSite, e: Edge, s0: number, s1: number, y: number, o: number, h: number, c: Surf) {
  if (k.lod === 2) return;
  const m = k.m.paint(c), fine = k.lod === 0 && k.fine;
  const flat = (a: number, b: number, y0: number, y1: number) => {
    m.wall(e, a, b, y0, y1, 0, 0, o);
    m.faceTo([at(e, a, y0, o - 0.02), at(e, b, y0, o - 0.02), at(e, b, y1, o - 0.02), at(e, a, y1, o - 0.02)], -e.nx, 0, -e.nz);
  };
  if (fine) { m.ebox(e, s0, s1, y + h - 0.07, y + h, o - 0.05, o + 0.05); m.ebox(e, s0, s1, y + 0.08, y + 0.14, o - 0.03, o + 0.03); }
  else { flat(s0, s1, y + h - 0.1, y + h); flat(s0, s1, y + 0.06, y + 0.16); }
  const n = Math.max(1, Math.round((s1 - s0) / (fine ? 0.16 : 0.5))), t = fine ? 0.022 : 0.06;
  for (let i = 0; i < n; i++) { const s = s0 + ((s1 - s0) * (i + 0.5)) / n; flat(s - t, s + t, y + 0.12, y + h - 0.05); }
}

function details(k: MassSite) {
  const b = k.model.base; void b;
  D.entrance(k, D.mainDoor(k), { kind: 'casing', head: 'plain', color: '#ddd6c6' });
  D.sill(k, D.windows(k, D.wallsFacing(k, 'N')), { kind: 'wood', color: '#ddd6c6' });
}

export default {
  id: 'osm:way/904629599',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all', noSteps: true }); },
  draw(k) {
    details(k);
    if (k.index !== 0) return;
    const b = k.model.base, m = k.m;
    for (const [ei, p, s0, s1, y0, y1, o0, o1, lod] of BOXES) {
      if (k.lod <= lod) m.paint(PAINT[p]).ebox(edges[ei], s0, s1, b + y0, b + y1, o0, o1);
    }
    for (const f of FACES) {
      if (k.lod > f[2]) continue;
      const e = edges[f[0]], pts: P3[] = [];
      for (let i = 6; i < f.length; i += 3) pts.push(at(e, f[i], b + f[i + 1], f[i + 2]));
      m.paint(PAINT[f[1]]).faceTo(pts, e.tx * f[3] + e.nx * f[5], f[4], e.tz * f[3] + e.nz * f[5]);
    }
    for (const [ei, p, w, lod, s0, y0, o0, s1, y1, o1] of BEAMS) {
      if (k.lod <= lod) m.paint(PAINT[p]).beam(at(edges[ei], s0, b + y0, o0), at(edges[ei], s1, b + y1, o1), w);
    }
    for (const [ei, p, s0, s1, y, o, h] of PICKETS) pickets(k, edges[ei], s0, s1, b + y, o, h, PAINT[p]);
    if (k.lod < 2) for (const [ei, p, s, o, y0, y1, r0, r1] of COLS) {
      const [x, , z] = at(edges[ei], s, 0, o);
      m.paint(PAINT[p]).cyl(x, b + y0, z, r0, r1, y1 - y0, k.lod ? 5 : 10, false);
    }
    if (k.lod === 0) for (const [ei, text, s, y, o, w, h, fg, bg] of LABELS) {
      const e = edges[ei];
      k.signs.push({ text, p: at(e, s, b + y, o), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: false, lit: false });
    }
    for (const [ei, p, s0, s1, y, o] of RAILS) rail(k, edges[ei], s0, s1, b + y, o, PAINT[p]);
  },
  collide(k) {
    details(k);
    if (k.index !== 0) return;
    const b = k.model.base;
    for (const [ei, s0, s1, y0, y1, o0, o1] of SOLID) k.m.ebox(edges[ei], s0, s1, b + y0, b + y1, o0, o1);
  },
} satisfies Site;
