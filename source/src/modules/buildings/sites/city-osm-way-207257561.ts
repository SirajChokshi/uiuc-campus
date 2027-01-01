

import { MODE, SURF, at, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import type { Fit } from '../place.ts';

const pl = (c: number): Surf => ({ s: SURF.plain, c });
const CHAR = pl(0x3d3c3f), CAP = pl(0x2c2b2e), SOFFIT = pl(0xb89c78), ALU = pl(0xd2d5d6), PALE = pl(0xe4e6e4), JOINT = pl(0x8c7456), IRON = pl(0x4a4e54);
const BRICK: Surf = { s: SURF.brick3, c: 0xe2cda8 };
const PAVE: Surf = { s: SURF.concrete, c: 0xb5b0a6 };

const SILL = 0.75, HEAD = 3.25, FASCIA = 3.85, DEEP = 0.6, SHALLOW = 0.4, OVER = 4.3, SOUTH = 0.7;
const CANOPY = [12.9, 18.2];

type Kind = 'front' | 'door' | 'jog' | 'shop' | 'back';
function kindOf(w: Wall): Kind {
  const e = w.e;
  if (w.taken.length) return 'shop';
  if (e.nx > 0.9) return e.len > 8 ? 'front' : 'door';
  return e.nz > 0.9 ? 'jog' : 'back';
}
const RUNS: [number, number][] = [[0.25, 4.3], [4.65, 8.7]];
const PIER = 9.05, PD = 0.3;

const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

function block(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, hide = 0) {
  m.wall(e, s0, s1, y0, y1, s0, y0, d);
  const P = (s: number, y: number, o: number) => at(e, s, y, o);
  if (!(hide & 1)) m.faceTo([P(s0, y0, 0), P(s1, y0, 0), P(s1, y0, d), P(s0, y0, d)], 0, -1, 0);
  if (!(hide & 2)) m.faceTo([P(s0, y1, 0), P(s1, y1, 0), P(s1, y1, d), P(s0, y1, d)], 0, 1, 0);
  if (hide & 4) return;
  m.faceTo([P(s0, y0, 0), P(s0, y0, d), P(s0, y1, d), P(s0, y1, 0)], -e.tx, 0, -e.tz);
  m.faceTo([P(s1, y0, 0), P(s1, y0, d), P(s1, y1, d), P(s1, y1, 0)], e.tx, 0, e.tz);
}

function fascia(k: MassSite, e: Edge, s0: number, s1: number, y0: number, d: number, soffit: Surf) {
  const m = k.m, t = k.top + 0.05;
  if (k.lod === 2) { m.paint(CHAR).wall(e, s0, s1, y0, t, 0, 0, 0.1); return; }
  block(m.paint(CHAR), e, s0, s1, y0, t, d, 3);
  m.paint(soffit).faceTo([at(e, s0, y0, 0), at(e, s1, y0, 0), at(e, s1, y0, d), at(e, s0, y0, d)], 0, -1, 0);
  if (k.lod) return;
  block(m.paint(CAP), e, s0 - 0.03, s1 + 0.03, t - 0.1, t + 0.03, d + 0.03);
  m.faceTo([at(e, s0, t + 0.03, -0.35), at(e, s1, t + 0.03, -0.35), at(e, s1, t + 0.03, 0), at(e, s0, t + 0.03, 0)], 0, 1, 0);
  const n = Math.round((s1 - s0) / 1.8);
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; m.wall(e, s - 0.015, s + 0.015, y0, t - 0.1, 0, 0, d + 0.008); }
}

function brickPier(k: MassSite, e: Edge, s0: number, s1: number, y1: number, d = PD) {
  block(k.m.paint(BRICK), e, s0, s1, k.model.base - 0.5, y1, d, k.lod ? 3 : 1);
}

function glazing(k: MassSite, e: Edge, s0: number, s1: number, sill = SILL) {
  const m = k.m, b = k.model.base, y0 = b + sill, y1 = b + HEAD;
  if (k.lod) { m.paint(ALU).wall(e, s0, s1, y0 - 0.1, y0, 0, 0, 0.05); return; }
  block(m.paint(ALU), e, s0 - 0.08, s1 + 0.08, y0 - 0.1, y0, 0.12);
  block(m, e, s0 - 0.08, s1 + 0.08, y1, y1 + 0.08, 0.07);
  block(m, e, s0 - 0.08, s0, y0, y1, 0.07, 3); block(m, e, s1, s1 + 0.08, y0, y1, 0.07, 3);
  if (sill > SILL) return;
  m.paint(JOINT);
  m.wall(e, s0 - 0.08, s1 + 0.08, y0 - 0.24, y0 - 0.21, 0, 0, 0.012);
  const n = Math.max(1, Math.round((s1 - s0) / 0.8));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; m.wall(e, s - 0.015, s + 0.015, b - 0.3, y0 - 0.24, 0, 0, 0.012); }
}

function monogram(k: MassSite, e: Edge, c: number, y: number, h: number, o: number) {
  const m = k.m, n = k.lod ? 5 : 10;
  type Q = [number, number];
  const P = (u: number, v: number, d: number): P3 => at(e, c + (u - 0.7) * h, y + v * h, d);
  const face = (q: Q[], d: number) => m.faceTo(q.map(([u, v]) => P(u, v, d)), e.nx, 0, e.nz);
  const box = (u0: number, v0: number, u1: number, v1: number, d: number) => face([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], d);
  const bowl = (u: number, v: number, r: number, t: number, d: number, a0 = -90, a1 = 90) => {
    const A = (i: number, q: number): Q => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [u + Math.cos(a) * q, v + Math.sin(a) * q]; };
    for (let i = 0; i < n; i++) face([A(i, r), A(i + 1, r), A(i + 1, r - t), A(i, r - t)], d);
  };
  const x = 0.74;
  const letters = (d: number, g: number) => {
    const t = 0.21 + 2 * g;
    box(-g, -g, 0.23 + g, 1 + g, d);
    box(0.2, 0.79 - g, 0.4, 1 + g, d); box(0.2, 0.41 - g, 0.42, 0.62 + g, d); box(0.2, -g, 0.42, 0.21 + g, d);
    bowl(0.4, 0.71, 0.29 + g, t, d); bowl(0.41, 0.3, 0.3 + g, t, d);
    box(x - g, -g, x + 0.22 + g, 1 + g, d);
    box(x + 0.2, 0.79 - g, x + 0.38, 1 + g, d); box(x + 0.2, 0.41 - g, x + 0.38, 0.62 + g, d);
    bowl(x + 0.38, 0.705, 0.295 + g, t, d);
    face([[x + 0.2 - g, 0.48], [x + 0.44 - g, -g], [x + 0.7 + g, -g], [x + 0.46 + g, 0.48]], d);
  };
  m.paint(pl(0xf4f4f2)); letters(o + 0.07, 0.04);
  if (!k.lod) for (const u of [0.1, 0.5, x + 0.1, x + 0.5]) m.ebox(e, c + (u - 0.8) * h, c + (u - 0.6) * h, y + 0.05 * h, y + 0.95 * h, o, o + 0.06);
  m.paint(pl(0x2a5fc4)); letters(o + 0.1, 0);
  m.paint(pl(0xe8458a));
  const d = o + 0.115;
  bowl(0.4, 0.71, 0.29, 0.15, d, -90, 60); bowl(0.41, 0.3, 0.3, 0.15, d, -60, 90);
  box(x, 0, x + 0.17, 1, d);
}

function table(k: MassSite, x: number, z: number) {
  const m = k.m.paint(IRON), g = k.groundY(x, z) + 0.05;
  m.cyl(x, g + 0.7, z, 0.48, 0.48, 0.05, 10);
  m.cyl(x, g, z, 0.05, 0.05, 0.7, 5, false);
  m.cyl(x, g, z, 0.28, 0.2, 0.04, 6);
  for (const s of [-1, 1]) {
    const cz = z + s * 0.85;
    m.box(x, g + 0.42, cz, 0.44, 0.04, 0.42, 1, 0, 0);
    m.box(x, g + 0.46, cz + s * 0.2, 0.44, 0.42, 0.03);
    for (const q of [-0.19, 0.19]) for (const r of [-0.18, 0.18]) m.box(x + q, g, cz + r, 0.03, 0.42, 0.03, 1, 0, 3);
  }
}

export default {
  id: 'osm:way/207257561',
  keepCorrections: true,
  arrange(city, model) {
    const d = model.detail![0], kinds = new Map<string, [Win, number]>();
    const glaze = (w: Wall, s0: number, s1: number, lo: number, hi: number, cols: number) => {
      const fit = fitOf(w), width = +(s1 - s0).toFixed(2), h = hi - lo, key = `${width}|${h}`;
      let kind = kinds.get(key);
      if (!kind) {
        const win: Win = { ...d.style.win, mode: MODE.punched, w: width, h, sill: 0, floorH: h, cols, rows: 1, group: 1, trimBits: 0, frame: ALU.c, base: model.base };
        kinds.set(key, (kind = [win, city.addStyle(win)]));
      }
      const y0 = model.base + lo, y1 = model.base + hi;
      fit.cuts.push({ s0, s1, y0, y1 });
      fit.panels.push({ src: {}, index: fit.panels.length, s0, s1, y0, y1, wall: w.style.wall, depth: 0, win: kind[0], id: kind[1], rows: 1, n: 1, bw: s1 - s0, a: s0, base: y0, pattern: 'punched', blank: false });
    };
    for (const w of d.walls) {
      const kind = kindOf(w);
      if (kind === 'front') for (const [a, b] of RUNS) glaze(w, a, b, SILL, HEAD, 3);
      if (kind === 'jog') glaze(w, 0.3, 1.25, SILL, HEAD, 1);
      if (kind === 'door') {
        const o = model.doors?.find((q) => q.wall === w);
        if (o) {
          for (const [a, b] of sideLights(o.s, o.w)) glaze(w, a, b, SILL, HEAD, 1);
          glaze(w, o.s - o.w / 2, o.s + o.w / 2, o.ground + o.rise + o.h - model.base + 0.1, HEAD, 2);
        }
      }
      if (kind === 'back') for (const r of w.runs) r.street = true;
      if (kind === 'back' && w.e.nx < -0.9 && w.e.len > 8) glaze(w, 4.6, 6.2, 1.1, 2.4, 2);
    }
  },
  draw(k) {
    const m = k.m, b = k.model.base, f = b + FASCIA;
    for (const w of k.detail.walls) {
      const e = w.e, L = e.len, kind = kindOf(w);
      if (kind === 'shop') {
        m.paint(CHAR).wall(e, 0, L, b + OVER, k.top + 0.02, 0, 0, 0.03);
        if (k.lod < 2) { fascia(k, e, -SHALLOW, CANOPY[0], b + OVER, SOUTH, SOFFIT); fascia(k, e, CANOPY[1], L + 0.35, b + OVER, SOUTH, SOFFIT); }
        continue;
      }
      if (kind === 'back') {
        const inner0 = e.nz < -0.9, inner1 = e.nx < -0.9 && L > 8;
        fascia(k, e, inner0 ? (L < 8 ? 0 : -PD) : -SHALLOW, inner1 ? L : L + (e.nx < -0.9 ? SOUTH : SHALLOW), f + 0.2, SHALLOW, SOFFIT);
        if (k.lod < 2) backWall(k, e);
        continue;
      }
      if (kind === 'jog') {
        fascia(k, e, -0.35, L + DEEP, f, DEEP, SOFFIT);
        if (k.lod < 2) glazing(k, e, 0.3, 1.25);
        continue;
      }
      if (kind === 'front') {
        fascia(k, e, -DEEP, PIER, f, DEEP, SOFFIT);
        if (k.lod === 2) { m.paint(BRICK).wall(e, PIER, L, b, k.top, 0, 0, 0.1); continue; }
        brickPier(k, e, PIER, L + SHALLOW, k.top + 0.12);
        monogram(k, e, 2.0, f + 0.42, 1.25, DEEP);
        for (const [s0, s1] of RUNS) glazing(k, e, s0, s1);
        block(m.paint(PALE), e, RUNS[0][1], RUNS[1][0], b + SILL, b + HEAD, 0.09, k.lod ? 7 : 3);
        continue;
      }
      fascia(k, e, -SOUTH, L, f, 0.35, SOFFIT);
      if (k.lod === 2) continue;
      brickPier(k, e, 0, 0.9, f, 0.22);
      brickPier(k, e, L - 0.9, L, f, 0.22);
      const o = k.doors.find((q) => q.wall === w);
      if (!o) continue;
      for (const [s0, s1] of sideLights(o.s, o.w)) glazing(k, e, s0, s1);
      const a = o.s - o.w / 2, c = o.s + o.w / 2, y = o.ground + o.rise + o.h;
      block(m.paint(ALU), e, a - 0.1, c + 0.1, y, y + 0.1, 0.08, k.lod ? 7 : 0);
      glazing(k, e, a, c, y - b + 0.1);
      if (!k.lod) { block(m, e, a - 0.1, a, o.ground - 0.2, y, 0.08, 3); block(m, e, c, c + 0.1, o.ground - 0.2, y, 0.08, 3); }
    }
    if (k.lod) return;
    const g = (x: number, z: number): P3 => [x, k.groundY(x, z) + 0.06, z];
    const edge: [number, number, number][] = [[-1018.6, 1358.2, 1362.6], [-1021.5, 1358.1, 1364.8], [-1024.95, 1358.1, 1366.4], [-1024.95, 1359.5, 1366.4], [-1028.5, 1359.5, 1366.4], [-1031.5, 1359.4, 1364.2], [-1034.5, 1359.4, 1363.4]];
    m.paint(PAVE);
    for (let i = 0; i < edge.length - 1; i++) {
      const [z0, a0, b0] = edge[i], [z1, a1, b1] = edge[i + 1];
      if (z0 === z1) continue;
      for (let j = 0; j < 2; j++) {
        const L = (a: number, b: number, t: number) => a + (b - a) * t;
        m.faceTo([g(L(a0, b0, j / 2), z0), g(L(a0, b0, j / 2 + 0.5), z0), g(L(a1, b1, j / 2 + 0.5), z1), g(L(a1, b1, j / 2), z1)], 0, 1, 0);
      }
    }
    table(k, 1363.8, -1024.0);
    table(k, 1364.8, -1027.4);
  },
} satisfies Site;

function backWall(k: MassSite, e: Edge) {
  const m = k.m, b = k.model.base, L = e.len;
  if (e.nz < -0.9 && L > 20) {
    const c = 7;
    block(m.paint(CHAR), e, c - 0.62, c + 0.62, b - 0.4, b + 2.3, 0.06, k.lod ? 7 : 1);
    m.paint(pl(0x6b6862)).wall(e, c - 0.52, c + 0.52, b - 0.4, b + 2.2, 0, 0, 0.07);
    if (!k.lod) {
      block(m.paint(ALU), e, c + 0.3, c + 0.42, b + 1.0, b + 1.06, 0.12);
      block(m.paint(CHAR), e, c - 0.16, c + 0.16, b + 2.65, b + 2.9, 0.16);
      m.paint({ s: SURF.lamp, c: 0xffe8c0 }).wall(e, c - 0.12, c + 0.12, b + 2.68, b + 2.8, 0, 0, 0.17);
    }
  }
  if (k.lod) return;
  m.paint(JOINT).wall(e, 0, L, b + 0.6, b + 0.63, 0, 0, 0.012);
  const n = Math.round(L / 1.2);
  for (let i = 1; i < n; i++) { const s = (L * i) / n; m.wall(e, s - 0.015, s + 0.015, b - 0.3, b + 0.6, 0, 0, 0.012); }
}

function sideLights(s: number, w: number): [number, number][] {
  return [[1.1, s - w / 2 - 0.2], [s + w / 2 + 0.2, 5.0]].filter(([a, b]) => b - a > 0.4) as [number, number][];
}
