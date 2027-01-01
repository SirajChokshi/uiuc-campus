import { SURF, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const BRICK: Surf = { s: SURF.brick, c: 0xa06a50 };
const WHITE: Surf = { s: SURF.plain, c: 0xe6e2d6 };
const UNDER: Surf = { s: SURF.plain, c: 0xcfcbbf };
const STONE: Surf = { s: SURF.dressed, c: 0xc9c3b4 };
const SLAB: Surf = { s: SURF.concrete, c: 0xa9a59c };
const ROOF: Surf = { s: SURF.shingle, c: 0xa39da0 };
const HIP: Surf = { s: SURF.shingle, c: 0x847e82 };
const PATINA: Surf = { s: SURF.copper, c: 0x7cc4ae };

const CX = 1429.45, CZ = -951.95;
const R = 3.55, EAVE_R = 4.35, PIER = 0.6;
const FLOOR = 0.06, SOFFIT = 3.3, EAVE = 3.52, KNEE = 0.72;

const BELL: [number, number][] = [[4.35, 3.52], [4.0, 3.6], [3.68, 3.74], [3.4, 3.95], [3.15, 4.22], [2.9, 4.55], [2.6, 4.9], [2.24, 5.22], [1.82, 5.5], [1.34, 5.72], [0.82, 5.88], [0.3, 5.98]];
const FINIAL: [number, number][] = [[0.34, 5.9], [0.3, 6.0], [0.2, 6.06], [0.17, 6.18], [0.23, 6.24], [0.23, 6.3], [0.15, 6.36], [0.14, 6.44], [0.08, 6.62], [0.07, 6.68], [0.14, 6.73], [0.18, 6.82], [0.18, 6.9], [0.14, 6.99], [0.07, 7.04], [0, 7.05]];

const pick = (p: [number, number][], idx: number[]) => idx.map((i) => p[i]);
const BELLS = [BELL, pick(BELL, [0, 3, 6, 8, 11]), pick(BELL, [0, 4, 8, 11])];
const FINIALS = [FINIAL, pick(FINIAL, [0, 3, 5, 9, 11, 13, 15]), [[0.3, 5.9], [0.1, 7.05]] as [number, number][]];

const ang = (i: number) => ((i - 0.5) * Math.PI) / 4;
const DIR = Array.from({ length: 8 }, (_, i) => [Math.cos(ang(i)), Math.sin(ang(i))]);
const P = (i: number, r: number, y: number): P3 => [CX + DIR[i & 7][0] * r, y, CZ + DIR[i & 7][1] * r];
const BAY = 2 * R * Math.sin(Math.PI / 8), APOTHEM = R * Math.cos(Math.PI / 8);

function bay(i: number) {
  const a = (i * Math.PI) / 4, nx = Math.cos(a), nz = Math.sin(a), tx = -nz, tz = nx;
  const at = (s: number, y: number, o: number): P3 => [CX + nx * (APOTHEM + o) + tx * s, y, CZ + nz * (APOTHEM + o) + tz * s];
  const box = (m: MeshBuf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 1) => {
    const [x, , z] = at((s0 + s1) / 2, 0, (o0 + o1) / 2);
    m.box(x, y0, z, s1 - s0, y1 - y0, o1 - o0, tx, tz, open);
  };
  return { nx, nz, tx, tz, at, box };
}
const BAYS = Array.from({ length: 8 }, (_, i) => bay(i));
const walled = (i: number) => i % 2 === 1;

function ring(m: MeshBuf, r0: number, y0: number, r1: number, y1: number, inward = false) {
  const k = inward ? -1 : 1, up = (r0 - r1) * k, out = (y1 - y0) * k;
  for (let i = 0; i < 8; i++) m.faceTo([P(i, r0, y0), P(i + 1, r0, y0), P(i + 1, r1, y1), P(i, r1, y1)], BAYS[i].nx * out, up, BAYS[i].nz * out);
}
const disc = (m: MeshBuf, r: number, y: number, down = false) => m.faceTo(DIR.map((_, i) => P(i, r, y)), 0, down ? -1 : 1, 0);

function piers(m: MeshBuf, g: number, far = false) {
  if (far) { for (const [x, z] of DIR) for (const f of [1, -1]) { const q = (t: number, y: number): P3 => [CX + x * R - z * t, y, CZ + z * R + x * t]; m.faceTo([q(-0.3, g - 0.4), q(0.3, g - 0.4), q(0.3, g + SOFFIT), q(-0.3, g + SOFFIT)], x * f, 0, z * f); } return; }
  for (const [x, z] of DIR) m.box(CX + x * R, g - 0.6, CZ + z * R, PIER, SOFFIT + 0.6, PIER, x, z, 3);
}

function spandrel(m: MeshBuf, i: number, g: number, lod: number) {
  const { nx, nz, at, box } = BAYS[i], h = BAY / 2 - 0.2, top = g + SOFFIT + 0.02, lo = g + SOFFIT - 0.48, mid = g + SOFFIT - 0.25, o = 0.2;
  if (lod) {
    for (const f of [1, -1]) m.faceTo([at(-h, lo + 0.1, f * o), at(h, lo + 0.1, f * o), at(h, top, f * o), at(-h, top, f * o)], nx * f, 0, nz * f);
    return;
  }
  for (const s of [-1, 1]) {
    for (const f of [1, -1]) m.faceTo([at(s * h, lo, f * o), at(0, mid, f * o), at(0, top, f * o), at(s * h, top, f * o)], nx * f, 0, nz * f);
    m.faceTo([at(s * h, lo, o), at(0, mid, o), at(0, mid, -o), at(s * h, lo, -o)], 0, -1, 0);
    const e = s * (BAY / 2 - PIER / 2 - 0.03);
    box(m, e - 0.07, e + 0.07, lo - 0.16, lo + 0.1, -0.15, 0.15, 2);
  }
}

function roof(m: MeshBuf, g: number, lod: number) {
  const prof = BELLS[lod];
  m.paint(ROOF);
  for (let j = 0; j < prof.length - 1; j++) ring(m, prof[j][0], g + prof[j][1], prof[j + 1][0], g + prof[j + 1][1]);
  if (lod < 2) disc(m, prof[prof.length - 1][0], g + prof[prof.length - 1][1]);
  if (lod === 0) {
    m.paint(HIP);
    for (let i = 0; i < 8; i++) {
      const [x, z] = DIR[i];
      for (let j = 0; j < prof.length - 1; j++) {
        const edge = (q: number, side: number): P3 => {
          const [r, y] = prof[q], w = 0.13 * Math.min(1, r / 2.5 + 0.3);
          if (!side) return P(i, r + 0.02, g + y + 0.06);
          const [nx, nz] = DIR[(i + side + 8) & 7], t = w / (r * 0.765);
          return [CX + (x + (nx - x) * t) * r, g + y + 0.015, CZ + (z + (nz - z) * t) * r];
        };
        for (const side of [-1, 1]) m.faceTo([edge(j, 0), edge(j + 1, 0), edge(j + 1, side), edge(j, side)], x, 1, z);
      }
    }
  }
  const f = FINIALS[lod], n = [12, 6, 4][lod];
  m.paint(PATINA);
  for (let j = 0; j < f.length - 1; j++) m.cyl(CX, g + f[j][1], CZ, f[j][0], f[j + 1][0], f[j + 1][1] - f[j][1], n, false);
}

function draw(k: MassSite) {
  const m = k.m, lod = k.lod, g = k.groundY(CX, CZ), h = BAY / 2 - PIER / 2 + 0.05;
  m.paint(BRICK);
  piers(m, g, lod === 2);
  BAYS.forEach((b, i) => {
    if (!walled(i)) return;
    if (lod === 2) { m.faceTo([b.at(-h, g - 0.3, 0), b.at(h, g - 0.3, 0), b.at(h, g + KNEE + 0.1, 0), b.at(-h, g + KNEE + 0.1, 0)], b.nx, 0, b.nz); return; }
    b.box(m, -h, h, g - 0.5, g + KNEE, -0.17, 0.17, 3);
  });
  if (lod < 2) {
    m.paint(STONE);
    BAYS.forEach((b, i) => {
      if (!walled(i)) return;
      b.box(m, -h, h, g + KNEE, g + KNEE + 0.16, -0.24, 0.24, lod ? 1 : 0);
    });
  }
  m.paint(WHITE);
  if (lod === 0) { ring(m, EAVE_R - 0.12, g + SOFFIT, EAVE_R - 0.04, g + SOFFIT + 0.08); ring(m, EAVE_R - 0.04, g + SOFFIT + 0.08, EAVE_R, g + EAVE); }
  else if (lod === 1) ring(m, EAVE_R, g + SOFFIT, EAVE_R, g + EAVE);
  if (lod < 2) for (let i = 0; i < 8; i++) spandrel(m, i, g, lod);
  m.paint(UNDER);
  if (lod === 0) {
    ring(m, R, g + SOFFIT, EAVE_R - 0.12, g + SOFFIT);
    ring(m, 2.0, g + SOFFIT + 0.75, R, g + SOFFIT);
    disc(m, 2.0, g + SOFFIT + 0.75, true);
    m.paint(WHITE);
    for (let i = 0; i < 8; i++) m.beam(P(i, R - 0.2, g + SOFFIT - 0.02), P(i, 1.95, g + SOFFIT + 0.72), 0.16);
    ring(m, 2.0, g + SOFFIT + 0.62, 2.0, g + SOFFIT + 0.76, true);
    ring(m, 1.85, g + SOFFIT + 0.62, 2.0, g + SOFFIT + 0.62);
    ring(m, 1.85, g + SOFFIT + 0.76, 1.85, g + SOFFIT + 0.62);
    m.cyl(CX, g + SOFFIT + 0.6, CZ, 0.22, 0.3, 0.16, 8, false);
    m.paint({ s: SURF.lamp, c: 0xf2e6c8 }).cyl(CX, g + SOFFIT + 0.42, CZ, 0.08, 0.2, 0.18, 8, false);
  } else disc(m, EAVE_R, g + (lod === 2 ? EAVE : SOFFIT), true);
  if (lod < 2) {
    m.paint(SLAB);
    ring(m, R + 0.35, g - 0.5, R + 0.35, g + FLOOR);
    disc(m, R + 0.35, g + FLOOR);
  }
  roof(m, g, lod);
}

export default {
  id: 'osm:way/1565618678',
  arrange(_c, model) {
    for (const d of model.detail!) {
      d.style.arch = 'shed'; d.style.cornice = 0; d.style.plinthH = 0; d.style.parapet = 0; d.style.bands = false;
      d.style.feat = new Set(['no_clutter']);
      d.walls = []; d.elements = [];
      d.roof = { ...d.roof, faces: [], walls: [], flat: [], ridges: [], eaves: [] };
    }
    model.columns = [];
  },
  draw,
  collide(k) {
    const m = k.m, g = k.groundY(CX, CZ), h = BAY / 2;
    piers(m, g);
    BAYS.forEach((b, i) => { if (walled(i)) b.box(m, -h, h, g - 0.5, g + KNEE + 0.16, -0.24, 0.24); });
    ring(m, EAVE_R, g + SOFFIT - 0.3, EAVE_R, g + EAVE);
    disc(m, EAVE_R, g + SOFFIT - 0.3, true);
    ring(m, EAVE_R, g + EAVE, 2.3, g + 4.9);
    ring(m, 2.3, g + 4.9, 0.3, g + 5.98);
    disc(m, 0.3, g + 5.98);
  },
} satisfies Site;
