import { SURF, edgeAB, type Edge, type MassSite, type Site, type Surf, at, type P3 } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WINS: number[][] = [[1390.15, 7.4, 0, -1, 1.08, 5.15, 1.6, 0], [1391.7, 7.4, 0, -1, 1.08, 5.15, 1.6, 0], [1393.25, 7.4, 0, -1, 1.08, 5.15, 1.6, 0], [1390.15, 7.4, 0, -1, 1.08, 2.0, 1.8, 0], [1391.7, 7.4, 0, -1, 1.08, 2.0, 1.8, 0], [1393.25, 7.4, 0, -1, 1.08, 2.0, 1.8, 0], [1396.4, 9.1, 1, 0, 1.08, 5.15, 1.6, 0], [1396.4, 9.1, 1, 0, 1.08, 2.0, 1.8, 0], [1396.4, 12.2, 1, 0, 1.08, 5.15, 1.6, 0], [1396.4, 13.75, 1, 0, 1.08, 5.15, 1.6, 0], [1396.4, 15.3, 1, 0, 1.08, 5.15, 1.6, 0], [1396.4, 18.025, 1, 0, 1.08, 5.15, 1.6, 0], [1396.4, 19.575, 1, 0, 1.08, 5.15, 1.6, 0], [1396.4, 18.025, 1, 0, 1.08, 2.0, 1.8, 0], [1396.4, 19.575, 1, 0, 1.08, 2.0, 1.8, 0], [1387.0, 9.1, -1, 0, 1.08, 5.15, 1.6, 0], [1387.0, 9.1, -1, 0, 1.08, 2.0, 1.8, 0], [1387.0, 12.35, -1, 0, 1.08, 5.15, 1.6, 0], [1387.0, 13.9, -1, 0, 1.08, 5.15, 1.6, 0], [1387.0, 15.45, -1, 0, 1.08, 5.15, 1.6, 0], [1387.0, 18.025, -1, 0, 1.08, 5.15, 1.6, 0], [1387.0, 19.575, -1, 0, 1.08, 5.15, 1.6, 0], [1387.0, 18.025, -1, 0, 1.08, 2.0, 1.8, 0], [1387.0, 19.575, -1, 0, 1.08, 2.0, 1.8, 0], [1388.825, 20.8, 0, 1, 1.08, 5.15, 1.6, 0], [1390.375, 20.8, 0, 1, 1.08, 5.15, 1.6, 0], [1388.825, 20.8, 0, 1, 1.08, 2.0, 1.8, 0], [1390.375, 20.8, 0, 1, 1.08, 2.0, 1.8, 0], [1393.025, 20.8, 0, 1, 1.08, 5.15, 1.6, 0], [1394.575, 20.8, 0, 1, 1.08, 5.15, 1.6, 0], [1393.025, 20.8, 0, 1, 1.08, 2.0, 1.8, 0], [1394.575, 20.8, 0, 1, 1.08, 2.0, 1.8, 0], [1382.8, 12.5, -1, 0, 1.0, 1.3, 1.5, 2], [1382.8, 13.9, -1, 0, 1.0, 1.3, 1.5, 2], [1382.8, 15.3, -1, 0, 1.0, 1.3, 1.5, 2], [1384.2, 10.9, 0, -1, 1.0, 1.3, 1.5, 2], [1385.6, 10.9, 0, -1, 1.0, 1.3, 1.5, 2], [1384.2, 16.9, 0, 1, 1.0, 1.3, 1.5, 2], [1385.6, 16.9, 0, 1, 1.0, 1.3, 1.5, 2]];
const BAND = 4.95;
const WOOD: Surf = { s: SURF.plain, c: 0x54403a };
const BAR: Surf = { s: SURF.plain, c: 0xe4dfd4 };
const CAP: Surf = { s: SURF.stone, c: 0xd9d0bf };

const edge = (x: number, z: number, nx: number, nz: number): Edge => edgeAB([x, z], [x + nz, z - nx]);

function shell(k: MassSite, faces: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  const m = k.m;
  if (faces.includes('w')) m.faceTo([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], -1, 0, 0);
  if (faces.includes('e')) m.faceTo([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], 1, 0, 0);
  if (faces.includes('n')) m.faceTo([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], 0, 0, -1);
  if (faces.includes('s')) m.faceTo([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 0, 0, 1);
  if (faces.includes('t')) m.faceTo([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], 0, 1, 0);
  if (faces.includes('b')) m.faceTo([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], 0, -1, 0);
}

function skin(k: MassSite, e: Edge, faces: string, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  const m = k.m, P = (s: number, y: number, o: number): P3 => at(e, s, y, o);
  if (faces.includes('f')) m.faceTo([P(s0, y0, o1), P(s1, y0, o1), P(s1, y1, o1), P(s0, y1, o1)], e.nx, 0, e.nz);
  if (faces.includes('k')) m.faceTo([P(s0, y0, o0), P(s1, y0, o0), P(s1, y1, o0), P(s0, y1, o0)], -e.nx, 0, -e.nz);
  if (faces.includes('l')) m.faceTo([P(s0, y0, o0), P(s0, y0, o1), P(s0, y1, o1), P(s0, y1, o0)], -e.tx, 0, -e.tz);
  if (faces.includes('r')) m.faceTo([P(s1, y0, o0), P(s1, y0, o1), P(s1, y1, o1), P(s1, y1, o0)], e.tx, 0, e.tz);
  if (faces.includes('t')) m.faceTo([P(s0, y1, o0), P(s1, y1, o0), P(s1, y1, o1), P(s0, y1, o1)], 0, 1, 0);
  if (faces.includes('b')) m.faceTo([P(s0, y0, o0), P(s1, y0, o0), P(s1, y0, o1), P(s0, y0, o1)], 0, -1, 0);
}

function fascia(k: MassSite, r: MassSite['detail']['roof'], drop: number, skipX = -1) {
  k.m.paint(WOOD);
  for (const { q, inner } of r.eaves) {
    if (inner || Math.abs(q[3][1] - q[2][1]) > 0.05) continue;
    const A = q[3], B = q[2];
    if (Math.max(A[0], B[0]) < skipX) continue;
    const len = Math.hypot(B[0] - A[0], B[2] - A[2]);
    if (len < 0.2) continue;
    if (k.lod) {
      let ox = A[0] - q[0][0], oz = A[2] - q[0][2]; const l = Math.hypot(ox, oz) || 1; ox /= l; oz /= l;
      const ux = (B[0] - A[0]) / len, uz = (B[2] - A[2]) / len;
      const P = (p: P3, s: number, d: number, y: number): P3 => [p[0] + ux * s + ox * d, A[1] + y, p[2] + uz * s + oz * d];
      k.m.faceTo([P(A, -0.03, 0.04, -drop), P(B, 0.03, 0.04, -drop), P(B, 0.03, 0.04, 0.03), P(A, -0.03, 0.04, 0.03)], ox, 0, oz);
      if (k.lod === 1) k.m.faceTo([P(A, -0.03, -0.04, -drop), P(B, 0.03, -0.04, -drop), P(B, 0.03, 0.04, -drop), P(A, -0.03, 0.04, -drop)], 0, -1, 0);
      continue;
    }
    k.m.box((A[0] + B[0]) / 2, A[1] - drop, (A[2] + B[2]) / 2, len + 0.06, drop + 0.03, 0.08, (B[0] - A[0]) / len, (B[2] - A[2]) / len, 0);
  }
}

const PAVE: Surf = { s: SURF.plain, c: 0xa9a49a };

function entry(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d || k.mass.part !== 0) return;
  const f = D.stoop(k, d, { width: 2.2, landing: 0.9, rails: 'none' });
  D.entrance(k, d, { kind: 'casing', head: 'plain', color: WOOD });
  if (!f) return;
  for (const s of [f.s0 - 0.3, f.s1 + 0.3]) {
    if (k.lod && !k.col) {
      k.m.paint(k.detail.style.wall ); skin(k, d.wall.e, k.lod > 1 ? 'flr' : 'fklr', s - 0.3, s + 0.3, d.ground - 0.5, f.top + 0.5, Math.max(0, f.end - 0.9), f.end - 0.3);
      k.m.paint(CAP); skin(k, d.wall.e, k.lod > 1 ? 'ft' : 'flrt', s - 0.35, s + 0.35, f.top + 0.5, f.top + 0.58, Math.max(0, f.end - 0.95), f.end - 0.25);
      continue;
    }
    k.m.paint(k.detail.style.wall); k.m.ebox(d.wall.e, s - 0.3, s + 0.3, d.ground - 0.5, f.top + 0.5, Math.max(0, f.end - 0.9), f.end - 0.3, 1);
    if (!k.col) { k.m.paint(CAP); k.m.ebox(d.wall.e, s - 0.35, s + 0.35, f.top + 0.5, f.top + 0.58, Math.max(0, f.end - 0.95), f.end - 0.25, 0); }
  }
}

function drive(k: MassSite) {
  if (k.mass.part !== 0 || k.lod > 1) return;
  const m = k.m, x0 = 1396.6, x1 = 1400.1, z0 = 2.0, z1 = 17.5, n = k.lod ? 4 : 10;
  const P = (x: number, z: number, d = 0.06): P3 => [x, k.groundY(x, z) + d, z];
  m.paint(PAVE);
  for (let i = 0; i < n; i++) {
    const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n;
    m.faceTo([P(x0, a), P(x1, a), P(x1, b), P(x0, b)], 0, 1, 0);
    if (k.lod === 0) for (const [x, g] of [[x0, -1], [x1, 1]]) m.faceTo([P(x, a), P(x, b), P(x, b, -0.3), P(x, a, -0.3)], g, 0, 0);
  }
}

export default {
  id: 'osm:way/406516965',
  keepCorrections: true,
  style(st, { mass }) {
    if (mass.part === 0 || mass.part === 2) st.win = { ...st.win, trim: WOOD.c };
  },
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none' });
    (model.terraces ??= []).push({ at: [1398.3, 9.5], tx: 1, tz: 0, hw: 1.9, hd: 7.5 });
  },
  collide: entry,
  draw(k) {
    entry(k);
    drive(k);
    const m = k.m, b = k.model.base, part = k.mass.part, lite = k.lod > 0;
    if (part === 0) {
      m.paint(CAP);
      for (const x of [1388.75, 1394.65]) if (lite) shell(k, k.lod > 1 ? 'nt' : 'went', x - 0.49, x + 0.49, b + BAND + 0.6, b + BAND + 0.68, 6.83, 7.51); else m.box(x, b + BAND + 0.6, 7.17, 0.98, 0.08, 0.68, 1, 0, 0);
      const i = k.model.masses.findIndex((q) => q.part === 1), car = k.model.detail?.[i];
      if (car) fascia(k, car.roof, 0.45, 1396.6);
      m.paint(k.detail.style.wall); m.box(1391.0, b + 8.6, 14.5, 0.9, 2.0, 1.3, 1, 0, lite ? 3 : 1);
      m.paint(CAP); m.box(1391.0, b + 10.6, 14.5, 1.04, 0.1, 1.44, 1, 0, lite ? 1 : 0);
      if (k.lod < 2) fascia(k, k.detail.roof, 0.2);
    }
    if (k.lod > 0) return;
    for (const [x, z, nx, nz, w, y0, h, p] of WINS) {
      if (p !== part) continue;
      const e = edge(x, z, nx, nz), a = w / 2, lo = b + y0, hi = lo + h, t = 0.09;
      m.paint(WOOD);
      if (nx < 0 || nz > 0 || p === 2) {
        m.wall(e, -a - t, -a, lo, hi, 0, 0, 0.05); m.wall(e, a, a + t, lo, hi, 0, 0, 0.05);
        m.wall(e, -a - t, a + t, hi, hi + t, 0, 0, 0.05); m.relief(e, -a - t - 0.03, a + t + 0.03, lo - 0.09, lo, 0.1, true);
      } else {
      m.relief(e, -a - t, -a, lo, hi, 0.06, lite); m.relief(e, a, a + t, lo, hi, 0.06, lite);
      m.relief(e, -a - t, a + t, hi, hi + t, 0.06, lite); m.relief(e, -a - t - 0.03, a + t + 0.03, lo - 0.09, lo, 0.1, lite);
      }
      m.paint(BAR);
      const mid = lo + h / 2, o = k.fine ? -0.1 : 0.02, q = mid + h / 4;
      for (const s of [-w / 6, w / 6]) m.wall(e, s - 0.016, s + 0.016, mid, hi, 0, 0, o);
      m.wall(e, -a, a, q - 0.016, q + 0.016, 0, 0, o + 0.004);
    }
  },
} satisfies Site;
