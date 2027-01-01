import * as D from './_city-0-kit.ts';
import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const PAINT: Surf[] = [{ s: SURF.plain, c: 0xf0eee6 }, { s: SURF.shingle, c: 0x4a484c }, { s: SURF.brick, c: 0x7a5444 }, { s: SURF.plain, c: 0x8d8a84 }, { s: SURF.siding, c: 0xdcd8cc }];
const EDGES: number[][] = [[964.2, -272.6, 0.0, 1.0], [964.2, -272.6, 0.0, 1.0], [974.4, -266.5, 0.0, -1.0], [964.2, -266.5, 1.0, 0.0], [974.4, -272.6, -1.0, 0.0], [964.2, -272.4, -1.0, 0.0], [964.2, -266.7, -1.0, 0.0]];
const BOXES: number[][] = [
  [1,0,-0.04,6.14,4.05,4.22,0,0.05,1],
  [1,0,-0.04,6.14,7.0,7.3,0,0.05,1],
  [1,0,-0.03,0.13,0.6,7.3,-0.03,0.04,0],
  [1,0,5.97,6.13,0.6,7.3,-0.03,0.04,0],
  [2,0,-0.04,6.14,4.05,4.22,0,0.05,1],
  [2,0,-0.04,6.14,7.0,7.3,0,0.05,1],
  [2,0,-0.03,0.13,0.6,7.3,-0.03,0.04,0],
  [2,0,5.97,6.13,0.6,7.3,-0.03,0.04,0],
  [3,0,-0.04,10.24,4.05,4.22,0,0.05,1],
  [3,0,-0.04,10.24,7.0,7.3,0,0.05,1],
  [3,0,-0.03,0.13,0.6,7.3,-0.03,0.04,0],
  [3,0,10.07,10.23,0.6,7.3,-0.03,0.04,0],
  [4,0,-0.04,10.24,4.05,4.22,0,0.05,1],
  [4,0,-0.04,10.24,7.0,7.3,0,0.05,1],
  [4,0,-0.03,0.13,0.6,7.3,-0.03,0.04,0],
  [4,0,10.07,10.23,0.6,7.3,-0.03,0.04,0],
  [0,2,0,6.1,-0.5,0.5,0,2.1,2],
  [0,3,0,6.1,0.5,0.62,0,2.14,1],
  [0,0,0.05,6.05,3.3,3.55,1.8,2.02,1],
  [0,0,0.08,0.3,3.3,3.55,0,1.8,1],
  [0,0,5.8,6.02,3.3,3.55,0,1.8,1],
  [0,0,0.11,0.29,0.62,3.35,1.81,1.99,1],
  [0,0,0.07,0.33,0.62,0.92,1.77,2.03,0],
  [0,0,0.07,0.33,3.15,3.3,1.77,2.03,0],
  [0,0,1.26,1.44,0.62,3.35,1.81,1.99,1],
  [0,0,1.22,1.48,0.62,0.92,1.77,2.03,0],
  [0,0,1.22,1.48,3.15,3.3,1.77,2.03,0],
  [0,0,2.76,2.94,0.62,3.35,1.81,1.99,1],
  [0,0,2.72,2.98,0.62,0.92,1.77,2.03,0],
  [0,0,2.72,2.98,3.15,3.3,1.77,2.03,0],
  [0,0,5.81,5.99,0.62,3.35,1.81,1.99,1],
  [0,0,5.77,6.03,0.62,0.92,1.77,2.03,0],
  [0,0,5.77,6.03,3.15,3.3,1.77,2.03,0],
  [0,3,1.45,2.75,-0.4,0.465,2.1,2.4,1],
  [0,3,1.45,2.75,-0.4,0.31,2.4,2.7,1],
  [0,3,1.45,2.75,-0.4,0.155,2.7,3.0,1],
];
const FACES: number[][] = [
  [0,1,2,0,1,0.5,-0.3,3.75,2.4,6.4,3.75,2.4,4.0,4.4,0,2.1,4.4,0],
  [0,1,2,-0.5,1,0,-0.3,3.75,2.4,2.1,4.4,0,-0.3,3.75,0],
  [0,1,2,0.5,1,0,6.4,3.75,2.4,4.0,4.4,0,6.4,3.75,0],
  [0,0,1,0,-1,0,-0.3,3.55,0,6.4,3.55,0,6.4,3.55,2.4,-0.3,3.55,2.4],
  [0,0,1,0,0,1,-0.3,3.55,2.4,6.4,3.55,2.4,6.4,3.75,2.4,-0.3,3.75,2.4],
  [0,0,1,-1,0,0,-0.3,3.55,0,-0.3,3.55,2.4,-0.3,3.75,2.4,-0.3,3.75,0],
  [0,0,1,1,0,0,6.4,3.55,0,6.4,3.55,2.4,6.4,3.75,2.4,6.4,3.75,0],
];
const BEAMS: number[][] = [
];
const RAILS: number[][] = [
];
const PICKETS: number[][] = [
  [0,0,0.2,1.35,0.62,1.9,0.85],
  [0,0,2.85,5.9,0.62,1.9,0.85],
  [5,0,0,1.9,0.62,0,0.85],
  [6,0,0,1.9,0.62,0,0.85],
];
const COLS: number[][] = [
];
const LABELS: [number, string, number, number, number, number, number, number, number][] = [
];
const SOLID: number[][] = [
  [0,0,6.1,-0.5,0.62,0,2.1],
  [0,0.1,0.3,0.62,3.55,1.8,2.0],
  [0,1.25,1.45,0.62,3.55,1.8,2.0],
  [0,2.75,2.95,0.62,3.55,1.8,2.0],
  [0,5.8,6.0,0.62,3.55,1.8,2.0],
  [0,0.2,1.35,0.62,1.47,1.85,1.95],
  [0,2.85,5.9,0.62,1.47,1.85,1.95],
  [0,0.15,0.25,0.62,1.47,0,1.9],
  [0,5.85,5.95,0.62,1.47,0,1.9],
  [0,1.45,2.75,-0.4,0.465,2.1,2.4],
  [0,1.45,2.75,-0.4,0.31,2.4,2.7],
  [0,1.45,2.75,-0.4,0.155,2.7,3.0],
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
  D.entrance(k, D.mainDoor(k), { kind: 'casing', head: 'cornice', color: '#f0eee6' });
}

export default {
  id: 'osm:way/1565020708',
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
