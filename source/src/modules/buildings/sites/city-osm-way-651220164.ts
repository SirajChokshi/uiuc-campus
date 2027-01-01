
import { SURF, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const FASCIA: Surf = { s: SURF.plain, c: 0x7c5e46 };
const SOFFIT: Surf = { s: SURF.plain, c: 0x8a6c52 };
const OX = 1017.3, OZ = -630.1, L = Math.hypot(18.2, 3.4), UX = 18.2 / L, UZ = 3.4 / L;
const X = (u: number, v: number): XZ => [OX + UX * u + UZ * v, OZ + UZ * u - UX * v];
const P = (u: number, v: number, y: number): P3 => { const [x, z] = X(u, v); return [x, y, z]; };

const BLOCKS: Record<number, [number, number, number, number, number, number]> = {
  0: [0, 18.5, 0, 27.2, 3.6, 15.0],
  1: [25.5, 42.9, 0.7, 26.4, 28.9, 39.6],
};
const EAVE = 0.9, RISE = 1.1, LOW = 5.5, LIP = 0.45;

function skirt(k: MassSite, [u0, u1, v0, v1, c0, c1]: number[]) {
  const m = k.m, y = k.mass.y0 + LOW, yo = y + 0.02, yi = y + RISE, yf = y + LIP;
  const roof = k.detail.style.roof;
  const a0 = u0 - EAVE, a1 = u1 + EAVE, b0 = v0 - EAVE, b1 = v1 + EAVE, run = 3.4;
  const up = (pts: P3[], du: number, dv: number) => m.paint(roof).faceTo(pts, UX * du + UZ * dv, 3, UZ * du - UX * dv);
  up([P(a0, b0, yo), P(a0, b1, yo), P(c0, b1 - run, yi), P(c0, b0 + run, yi)], -1, 0);
  up([P(a1, b0, yo), P(a1, b1, yo), P(c1, b1 - run, yi), P(c1, b0 + run, yi)], 1, 0);
  for (const [b, d] of [[b0, 1], [b1, -1]]) {
    up([P(a0, b, yo), P(c0, b, yo), P(c0, b + d * run, yi)], 0, -d);
    up([P(a1, b, yo), P(c1, b, yo), P(c1, b + d * run, yi)], 0, -d);
    const w = d > 0 ? v0 : v1;
    up([P(c0, b, yo), P(c1, b, yo), P(c1, w, yf), P(c0, w, yf)], 0, -d);
  }
  const ring: [number, number][] = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
  const inner: [number, number][] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const out = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let i = 0; i < 4; i++) {
    const p = ring[i], q = ring[(i + 1) % 4], [du, dv] = out[i], lo = yo - 0.25;
    m.paint(FASCIA).faceTo([P(p[0], p[1], lo), P(q[0], q[1], lo), P(q[0], q[1], yo), P(p[0], p[1], yo)], UX * du + UZ * dv, 0, UZ * du - UX * dv);
    if (k.lod === 2) continue;
    const r = inner[(i + 1) % 4], s = inner[i];
    m.paint(SOFFIT).faceTo([P(p[0], p[1], lo), P(q[0], q[1], lo), P(r[0], r[1], lo), P(s[0], s[1], lo)], 0, -1, 0);
  }
}

export default {
  id: 'osm:way/651220164',
  keepCorrections: true,
  draw(k) {
    const b = BLOCKS[k.mass.part];
    if (b) skirt(k, b);
  },
} satisfies Site;
