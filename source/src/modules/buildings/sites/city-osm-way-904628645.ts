import { SURF, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const X0 = 1435.3, X1 = 1437.0, Z0 = 40.1, Z1 = 43.5, PX = X1 - 0.12, TREAD = 0.32;
const WHITE: Surf = { s: SURF.plain, c: 0xf1efe8 };
const DECK: Surf = { s: SURF.plain, c: 0x8a8580 };
const STEP: Surf = { s: SURF.concrete, c: 0x9d998f };
const ROOF: Surf = { s: SURF.shingle, c: 0x5e4a42 };
const FAS: Surf = { s: SURF.plain, c: 0x6a5448 };
const BASE: Surf = { s: SURF.concrete, c: 0x6f6b65 };
const GA = 39.0, GB = 44.8;

const box = (k: MassSite, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, open = 1) =>
  k.m.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 1, 0, open);

function shell(k: MassSite, faces: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  const m = k.m;
  if (faces.includes('w')) m.faceTo([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], -1, 0, 0);
  if (faces.includes('e')) m.faceTo([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], 1, 0, 0);
  if (faces.includes('n')) m.faceTo([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], 0, 0, -1);
  if (faces.includes('s')) m.faceTo([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 0, 0, 1);
  if (faces.includes('t')) m.faceTo([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], 0, 1, 0);
  if (faces.includes('b')) m.faceTo([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], 0, -1, 0);
}

function levels(k: MassSite) {
  const o = k.doors[0];
  if (!o || k.mass.part !== 0) return undefined;
  const y = o.ground + o.rise, g = Math.min(o.ground, k.groundY(X0 + 1, Z0 - 1), y - 0.2);
  const n = Math.max(2, Math.ceil((y - g) / 0.18));
  return { y, g, n, r: (y - g) / n, ceil: y + 2.3 };
}

function rail(k: MassSite, x0: number, z0: number, x1: number, z1: number, y: number) {
  const m = k.m, len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  m.paint(WHITE);
  if (k.lod) {
    const q = (t0: number, t1: number, a: number, b: number) => {
      const p: P3[] = [[x0 + ux * t0, y + a, z0 + uz * t0], [x0 + ux * t1, y + a, z0 + uz * t1], [x0 + ux * t1, y + b, z0 + uz * t1], [x0 + ux * t0, y + b, z0 + uz * t0]];
      m.faceTo(p, -uz, 0, ux); m.faceTo(p, uz, 0, -ux);
    };
    q(0, len, 0.85, 0.92); q(0, len, 0.1, 0.16);
    const n = Math.max(1, Math.round(len / 0.9));
    for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n) * len; q(t - 0.025, t + 0.025, 0.16, 0.85); }
    return;
  }
  m.box(cx, y + 0.85, cz, len, 0.07, 0.1, ux, uz, 0);
  m.box(cx, y + 0.1, cz, len, 0.06, 0.07, ux, uz, 0);
  const n = Math.max(1, Math.round(len / (k.lod ? 0.9 : k.fine ? 0.16 : 0.32)));
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; m.box(x0 + (x1 - x0) * t, y + 0.16, z0 + (z1 - z0) * t, 0.045, 0.69, 0.045, ux, uz, 3); }
}

export default {
  id: 'osm:way/904628645',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none' });
    const i = model.masses.findIndex((q) => q.part === 0), roof = model.detail?.[i]?.roof;
    if (roof) roof.eaves = roof.eaves.flatMap((v) => {
      const [A, B, C, D] = v.q;
      if (v.rake || v.inner || Math.abs(A[0] - X0) > 0.1 || Math.abs(B[0] - X0) > 0.1 || Math.min(A[2], B[2]) > GA || Math.max(A[2], B[2]) < GB) return [v];
      const z = (p: P3, at: number): P3 => [p[0], p[1], at];
      const [a, b] = A[2] < B[2] ? [GA, GB] : [GB, GA];
      return [{ ...v, q: [A, z(B, a), z(C, a), D] }, { ...v, q: [z(A, b), B, C, z(D, b)] }];
    });
    (model.terraces ??= []).push({ at: [(X0 + X1) / 2, (Z0 + Z1) / 2], tx: 1, tz: 0, hw: (X1 - X0) / 2, hd: (Z1 - Z0) / 2 });
  },
  draw(k) {
    const L = levels(k);
    if (!L) return;
    const { y, g, n, r, ceil } = L, m = k.m;
    const a = Z0 - 0.15, b = Z1 + 0.15, out = X1 + 0.2, lo = ceil + 0.14, hi = lo + 0.3;
    const ridge = k.detail.roof.top;
    m.paint({ s: SURF.brick, c: 0x7a4636 }); m.box(1431.95, ridge - 0.8, 39.9, 0.7, 1.8, 0.7, 1, 0, k.lod > 1 ? 3 : 1);
    const part = (f: string, ...q: [number, number, number, number, number, number, number?]) => (k.lod ? shell(k, f, q[0], q[1], q[2], q[3], q[4], q[5]) : box(k, ...q));
    if (k.lod === 0) { m.paint(STEP); m.box(1431.95, ridge + 1.0, 39.9, 0.82, 0.1, 0.82, 1, 0, 0); }
    m.paint(BASE); part('ens', X0, X1 - 0.05, g - 1, y - 0.1, Z0 + 0.05, Z1 - 0.05, 3);
    m.paint(WHITE); part('ens', X0, X1, y - 0.12, y - 0.02, Z0, Z1, 2);
    part(k.lod > 1 ? 'ens' : 'ensb', X0, out, ceil, lo, a, b, 2);
    for (const [z, s] of [[a, -1], [b, 1]]) m.faceTo([[X0, lo, z], [out, lo, z], [X0, hi, z]], 0, 0, s);
    m.paint(ROOF); m.faceTo([[X0, hi, a - 0.05], [out + 0.08, lo - 0.02, a - 0.05], [out + 0.08, lo - 0.02, b + 0.05], [X0, hi, b + 0.05]], 0, 1, 0);
    m.paint(WHITE);
    for (const z of [Z0 + 0.12, Z1 - 0.12]) part(k.lod > 1 ? 'ens' : 'wens', PX - 0.09, PX + 0.09, y, ceil, z - 0.09, z + 0.09, 3);
    if (k.lod === 2) return;
    m.paint(DECK); part('enst', X0, X1, y - 0.05, y + 0.01, Z0, Z1);
    m.paint(STEP);
    for (let i = 1; i < n; i++) part('went', X0 + 0.1, X1 - 0.2, g - 0.6, y - i * r, Z0 - i * TREAD, Z0 - (i - 1) * TREAD);
    D.entrance(k, k.doors[0], { kind: 'casing', head: 'plain', color: WHITE });
    rail(k, PX, Z0 + 0.2, PX, Z1 - 0.2, y);
    rail(k, X0, Z1 - 0.12, PX - 0.09, Z1 - 0.12, y);
    m.paint(FAS);
    for (const { q, inner, rake } of k.detail.roof.eaves) {
      if (inner) continue;
      const A = q[3], B = q[2];
      let ox = A[0] - q[0][0], oz = A[2] - q[0][2]; const l = Math.hypot(ox, oz) || 1; ox /= l; oz /= l;
      const P = (p: P3, d: number): P3 => [p[0] + ox * 0.03, p[1] + d, p[2] + oz * 0.03];
      if (rake) m.faceTo([P(A, 0.02), P(B, 0.02), P(B, -0.2), P(A, -0.2)], ox, 0, oz);
    }
  },
  collide(k) {
    const L = levels(k);
    if (!L) return;
    const { y, g, n, ceil } = L, m = k.m, out = Z0 - n * TREAD, a = X0 + 0.1, b = X1 - 0.2;
    box(k, X0, X1, g - 1, y, Z0, Z1);
    m.faceTo([[a, y, Z0], [b, y, Z0], [b, g, out], [a, g, out]], 0, 1, 0);
    for (const [x, s] of [[a, -1], [b, 1]]) m.faceTo([[x, g - 0.5, Z0], [x, y, Z0], [x, g, out], [x, g - 0.5, out]], s, 0, 0);
    box(k, PX - 0.08, PX + 0.08, y, y + 0.9, Z0, Z1); box(k, X0, PX, y, y + 0.9, Z1 - 0.2, Z1 - 0.04);
    for (const z of [Z0 + 0.12, Z1 - 0.12]) m.box(PX, y, z, 0.18, ceil - y, 0.18, 1, 0, 3);
  },
} satisfies Site;
