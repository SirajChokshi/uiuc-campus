
import { SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const GRAVEL = 0x85817a, CURB = paint(0xb4afa4, SURF.concrete), CONCRETE = paint(0xa9a59c, SURF.concrete);
const GREY = paint(0xb9bcbc, SURF.metal), DARK = paint(0x3a3c3e);
const hash = (i: number, j = 0) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };

const ROAD = -1313.8, WEST = -1360.5, NORTH = 2111.2, WALL = 2131.2, BEND = -1327.6;
function edges(x: number): [number, number] {
  const arc = (r: number) => { const t = Math.max(0, Math.min(r, x - BEND)); return Math.sqrt(r * r - (r - t) ** 2); };
  const flare = 2.2 * Math.max(0, (x + 1319) / 5) ** 2;
  return [NORTH + arc(5.2) - flare, WALL - arc(8.4) + flare];
}

function lot(k: MassSite) {
  const m = k.m, up = k.lod ? 0.12 : 0.07;
  const xs: number[] = [], n0 = k.lod ? 3 : 11, n1 = k.lod ? 3 : 12;
  for (let i = 0; i < n0; i++) xs.push(WEST + ((BEND - WEST) * i) / n0);
  for (let i = 0; i < n1; i++) xs.push(BEND + 8.4 * (1 - Math.cos((i / n1) * Math.PI * 0.5)));
  xs.push(...(k.lod ? [-1319.2] : [-1319.2, -1317.5, -1316, -1314.8]), ROAD);
  const rows = k.lod ? 2 : 8, i0 = m.nv;
  m.paint(paint(GRAVEL, SURF.gravel));
  for (const x of xs) {
    const [a, b] = edges(x);
    for (let j = 0; j <= rows; j++) {
      const z = a + ((b - a) * j) / rows;
      if (!k.lod) m.col = shade(GRAVEL, 0.94 + 0.1 * hash(Math.round(x), Math.round(z)));
      m.v(x, k.groundY(Math.min(x, -1315), z) + (x === ROAD ? 0.015 : up), z, 0, 1, 0, x, z);
    }
  }
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < rows; j++) {
    const a = i0 + i * (rows + 1) + j, b = a + rows + 1;
    m.q(a, a + 1, b + 1, b);
  }
  if (k.lod) return;
  const G = (x: number, z: number, h = up): P3 => [x, k.groundY(x, z) + h, z];
  for (const side of [0, 1]) {
    const d = side ? 1 : -1;
    const pts = xs.filter((x) => x >= BEND && x < -1314.5).map((x) => [x, edges(x)[side]]);
    const out = pts.map((_, i) => {
      const [x0, z0] = pts[Math.max(0, i - 1)], [x1, z1] = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(x1 - x0, z1 - z0);
      return [(-(z1 - z0) / l) * d, ((x1 - x0) / l) * d];
    });
    const w = 0.16, h = 0.15, O = (i: number, y: number) => G(pts[i][0] + out[i][0] * w, pts[i][1] + out[i][1] * w, y);
    m.paint(CURB);
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], [ox, oz] = out[i];
      const A = G(x0, z0, h), B = G(x1, z1, h), C = O(i + 1, h), D = O(i, h);
      m.faceTo([A, B, C, D], 0, 1, 0);
      m.faceTo([G(x0, z0, -0.1), G(x1, z1, -0.1), B, A], -ox, 0, -oz);
      m.faceTo([O(i, -0.2), O(i + 1, -0.2), C, D], ox, 0, oz);
      if (i === pts.length - 2) m.faceTo([G(x1, z1, -0.2), O(i + 1, -0.2), C, B], 1, 0, 0);
    }
  }
  m.paint(paint(shade(GRAVEL, 0.85), SURF.gravel));
  for (let i = 0; i < n0; i++) m.faceTo([G(xs[i], NORTH, -0.3), G(xs[i + 1], NORTH, -0.3), G(xs[i + 1], NORTH), G(xs[i], NORTH)], 0, 0, -1);
}

function pad(k: MassSite, x0: number, z0: number, x1: number, z1: number) {
  const m = k.m.paint(CONCRETE), P = (x: number, z: number, h: number): P3 => [x, k.groundY(x, z) + h, z];
  const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  m.faceTo(c.map(([x, z]) => P(x, z, 0.1)), 0, 1, 0);
  if (k.lod) return;
  c.forEach(([x, z], i) => { const [u, v] = c[(i + 1) % 4]; m.faceTo([P(x, z, -0.3), P(u, v, -0.3), P(u, v, 0.1), P(x, z, 0.1)], (x + u) / 2 - (x0 + x1) / 2, 0, (z + v) / 2 - (z0 + z1) / 2); });
}

function shrub(k: MassSite, x: number, z: number, r: number, h: number, i: number) {
  const m = k.m, y = k.groundY(x, z), n = 7, rings = [[0.8, 0], [1, 0.45], [0.6, 0.9]], tone = [0x5d7a3a, 0x6a8642, 0x557234][i % 3];
  m.paint(paint(tone, SURF.foliage));
  const v0 = m.nv, N = n + 1;
  rings.forEach(([q, t], j) => {
    m.col = shade(tone, 0.7 + 0.5 * t);
    for (let a = 0; a <= n; a++) {
      const ang = (-a / n) * Math.PI * 2, cx = Math.cos(ang), cz = Math.sin(ang), w = r * q * (0.8 + 0.4 * hash(i * 31 + (a % n), j));
      const up = 0.3 + t, l = Math.hypot(1, up);
      m.v(x + cx * w, y + h * t, z + cz * w, cx / l, up / l, cz / l, a, h * t);
    }
  });
  for (let j = 0; j < 2; j++) for (let a = 0; a < n; a++) { const v = v0 + j * N + a; m.q(v, v + N, v + N + 1, v + 1); }
  const c = m.v(x, y + h * 1.08, z, 0, 1, 0, 0, 0);
  for (let a = 0; a < n; a++) m.tri(c, v0 + 2 * N + a, v0 + 2 * N + a + 1);
}

function fittings(k: MassSite, east: Edge, north: Edge) {
  const m = k.m, b = k.model.base;
  const s = east.len - 1.6, [gx, gz] = pt2(east, s, 0.2), g = k.groundY(gx, gz);
  m.paint(GREY).ebox(east, s - 0.25, s + 0.25, b + 0.3, b + 1.6, 0, 0.22, 1);
  m.paint(paint(0x1e2433)).ebox(east, s - 0.65, s + 0.65, b + 2.95, b + 3.45, 0, 0.05, 0);
  k.signs.push({ text: 'South Studio 7', p: at(east, s, b + 3.2, 0.07), nx: east.nx, nz: east.nz, w: 1.25, h: 0.45, fg: 0xf2f2f2, bg: 0x1e2433, serif: false, lit: false });
  if (k.lod) return;
  m.beam(at(east, s, g - 0.1, 0.08), at(east, s, b + 0.3, 0.08), 0.07);
  m.beam(at(east, s, b + 1.6, 0.08), at(east, s, b + 2.3, 0.08), 0.06);
  m.paint(DARK).wall(east, s - 0.1, s + 0.1, b + 1.1, b + 1.3, 0, 0, 0.23);
  const c = east.len / 2 - 1.3, y = b + 4.7;
  m.paint(GREY).ebox(east, c - 0.25, c + 0.25, y - 0.25, y + 0.25, 0, 0.1, 0);
  m.paint(DARK).faceTo(Array.from({ length: 8 }, (_, i) => at(east, c + 0.17 * Math.cos((i * Math.PI) / 4), y + 0.17 * Math.sin((i * Math.PI) / 4), 0.11)), east.nx, 0, east.nz);
  for (const u of [11.3, 19.9]) {
    m.paint(GREY).ebox(north, u - 0.4, u + 0.4, b + 0.85, b + 1.35, 0, 0.25, 0);
    m.paint(DARK).wall(north, u - 0.32, u + 0.32, b + 0.93, b + 1.27, 0, 0, 0.26);
  }
  for (const u of [9.6, 21.0]) m.paint(DARK).ebox(north, u - 0.15, u + 0.15, b + 2.9, b + 3.2, 0, 0.25, 0);
}

export default {
  id: 'osm:way/1553404880',
  keepCorrections: true,
  draw(k) {
    if (k.lod === 2) return;
    const east = k.detail.walls.find((w) => w.e.nx > 0.9)?.e, north = k.detail.walls.find((w) => w.e.nz < -0.9)?.e;
    lot(k);
    if (east && north) fittings(k, east, north);
    const R = k.detail.roof;
    for (const [x, z] of [[-1333.5, 2133.5], [-1333.5, 2136], [-1346, 2136.5], [-1353, 2136.5]]) {
      const y = R.heightAt(x, z) - 0.15;
      k.m.paint(DARK).cyl(x, y, z, 0.22, 0.22, 0.4, k.lod ? 5 : 8, false);
      k.m.paint(GREY).cyl(x, y + 0.4, z, 0.34, 0.2, 0.18, k.lod ? 5 : 8);
    }
    if (k.lod) return;
    pad(k, -1352.5, 2145, -1349.8, 2147); pad(k, -1347.5, 2145, -1342.8, 2146.8); pad(k, -1340.3, 2145, -1337.8, 2146.8);
    if (east) for (let i = 0; i < 16; i++) {
      const [x, z] = pt2(east, 1.8 + i * 0.68 + 0.4 * hash(i), 0.55 + 0.6 * hash(i, 3));
      shrub(k, x, z, 0.55 + 0.4 * hash(i, 5), 0.45 + 0.45 * hash(i, 7), i);
    }
  },
} satisfies Site;
