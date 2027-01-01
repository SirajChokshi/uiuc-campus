import { SURF, pt2, type Door, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const DRIVE: Surf = { s: SURF.concrete, c: 0xa39f96 };
const LIFT = 0.05, BEV = 0.15;
const WALK0 = -1424.95, WALK1 = -1423.35, CURB = -1418.93;
const CURB_TOP = 0.17, CROWN = 0.2;

function drive(k: MassSite, o: Door) {
  const { m, lod } = k, e = o.wall.e, z = pt2(e, o.s)[1];
  const walk0 = WALK0 - z + 0.5, walk1 = WALK1 - z - 0.5, kerb = CURB - CROWN + 0.04 - z;
  const quad = (a: P3, b: P3, c: P3, d: P3) => m.faceTo([a, b, c, d], 0, 1, 0);
  const P = (s: number, d: number, y: number): P3 => { const [x, w] = pt2(e, o.s + s, d); return [x, y, w]; };
  const lawn = (s: number, d: number) => { const [x, w] = pt2(e, o.s + s, d); return k.groundY(x, w); };
  const piece = (c: number[], w0: number, w1: number, top: (s: number, d: number) => number, foot: (s: number, d: number) => number) => {
    const d0 = c[0], d1 = c[c.length - 1];
    const half = (d: number) => w0 + ((w1 - w0) * (d - d0)) / (d1 - d0);
    for (let i = 0; i < c.length - 1; i++) {
      const p = c[i], q = c[i + 1], u = half(p), v = half(q);
      quad(P(-u, p, top(-u, p)), P(u, p, top(u, p)), P(v, q, top(v, q)), P(-v, q, top(-v, q)));
      if (!lod) for (const j of [-1, 1]) quad(P(j * u, p, top(j * u, p)), P(j * v, q, top(j * v, q)), P(j * (v + BEV), q, foot(j * v, q)), P(j * (u + BEV), p, foot(j * u, p)));
    }
  };
  const cuts = (a: number, b: number) => { const n = lod ? 1 : Math.ceil((b - a) / 2); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
  const foot = (s: number, d: number) => lawn(s, d) - 0.04;
  m.paint(DRIVE);
  piece([...cuts(0, walk0 - 0.9), walk0], 2.9, 2.6, (s, d) => lawn(s, d) + LIFT - 0.07 * Math.max(0, 1 - (walk0 - d) / 0.9), foot);
  const start = walk1 + 0.9, rise = kerb - 1.6, probe = kerb - 0.4;
  const base = (s: number, d: number) => lawn(s, Math.min(d, probe));
  const up = (s: number, d: number) => base(s, d) + LIFT - 0.07 * Math.max(0, 1 - (d - walk1) / 0.9) + (CURB_TOP + 0.015 - LIFT) * Math.max(0, (d - rise) / (kerb - rise));
  piece([walk1, ...cuts(start, rise), kerb], 2.4, 3.0, up, (s, d) => base(s, d) - 0.04);
  if (!lod) quad(P(-3, kerb, up(-3, kerb)), P(3, kerb, up(3, kerb)), P(3, kerb + 0.08, base(3, kerb) + CURB_TOP - 0.03), P(-3, kerb + 0.08, base(-3, kerb) + CURB_TOP - 0.03));
}

export default {
  id: 'osm:way/1359071512',
  keepCorrections: true,
  draw(k) {
    if (k.lod === 2 || k.index !== 0) return;
    for (const o of k.doors) if (o.main) drive(k, o);
  },
} satisfies Site;
