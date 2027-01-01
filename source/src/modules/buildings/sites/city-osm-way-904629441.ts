import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const PAINT: Surf[] = [{ s: SURF.plain, c: 0xe8e4da }, { s: SURF.shingle, c: 0x45454a }, { s: SURF.siding, c: 0xb3a58e }, { s: SURF.concrete, c: 0x9c978f }, { s: SURF.wood, c: 0x7d746a }];
const EDGES: number[][] = [[822.0, -363.4, 1.0, 0.0], [822.4, -363.4, 0.0, 1.0], [830.8, -363.4, 0.0, 1.0]];
const BOXES: number[][] = [
  [0,0,-0.03,0.13,0.6,7.0,-0.03,0.04,1],
  [0,0,9.07,9.23,0.6,7.0,-0.03,0.04,1],
  [0,3,0.2,9.0,-0.4,0.5,0,2.6,2],
  [0,4,0.2,9.0,0.5,0.6,0,2.6,1],
  [0,3,1.6,3.2,-0.4,0.45,2.6,2.9,1],
  [0,3,1.6,3.2,-0.4,0.3,2.9,3.2,1],
  [0,3,1.6,3.2,-0.4,0.15,3.2,3.5,1],
  [0,0,0.29,0.51,0.6,3.4,2.29,2.51,1],
  [0,0,1.29,1.51,0.6,3.4,2.29,2.51,1],
  [0,0,3.29,3.51,0.6,3.4,2.29,2.51,1],
  [0,0,5.99,6.21,0.6,3.4,2.29,2.51,1],
  [0,0,8.69,8.91,0.6,3.4,2.29,2.51,1],
  [0,0,0.2,9.0,3.25,3.45,0,2.6,2],
];
const FACES: number[][] = [
  [0,1,2,0,1,0,0.0,4.4,0,9.2,4.4,0,9.2,3.5,2.85,0.0,3.5,2.85],
  [0,0,1,0,-1,0,0.0,4.25,0,9.2,4.25,0,9.2,3.35,2.85,0.0,3.35,2.85],
  [0,0,1,0,0,1,0.0,3.35,2.85,9.2,3.35,2.85,9.2,3.5,2.85,0.0,3.5,2.85],
  [0,0,1,-1,0,0,0.0,4.25,0,0.0,3.35,2.85,0.0,3.5,2.85,0.0,4.4,0],
  [0,0,1,1,0,0,9.2,4.25,0,9.2,3.35,2.85,9.2,3.5,2.85,9.2,4.4,0],
  [0,2,1,-1,0,0,0.2,3.4,0,0.2,3.4,2.6,0.2,4.35,0],
  [0,2,1,1,0,0,9.0,3.4,0,9.0,3.4,2.6,9.0,4.35,0],
];
const BEAMS: number[][] = [
];
const RAILS: number[][] = [
];
const PICKETS: number[][] = [
  [0,0,0.5,1.3,0.6,2.4,0.85],
  [0,0,3.5,8.7,0.6,2.4,0.85],
  [1,0,0.1,2.3,0.6,0,0.85],
  [2,0,0.1,2.3,0.6,0,0.85],
];
const COLS: number[][] = [
];
const LABELS: [number, string, number, number, number, number, number, number, number][] = [
];
const SOLID: number[][] = [
  [0,0.2,9.0,-0.4,0.6,0,2.6],
  [0,1.6,3.2,-0.4,0.45,2.6,2.9],
  [0,1.6,3.2,-0.4,0.3,2.9,3.2],
  [0,1.6,3.2,-0.4,0.15,3.2,3.5],
  [0,0.29,0.51,0.6,3.4,2.29,2.51],
  [0,1.29,1.51,0.6,3.4,2.29,2.51],
  [0,3.29,3.51,0.6,3.4,2.29,2.51],
  [0,5.99,6.21,0.6,3.4,2.29,2.51],
  [0,8.69,8.91,0.6,3.4,2.29,2.51],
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

export default {
  id: 'osm:way/904629441',
  keepCorrections: true,
  draw(k) {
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
    if (k.index !== 0) return;
    const b = k.model.base;
    for (const [ei, s0, s1, y0, y1, o0, o1] of SOLID) k.m.ebox(edges[ei], s0, s1, b + y0, b + y1, o0, o1);
  },
} satisfies Site;
