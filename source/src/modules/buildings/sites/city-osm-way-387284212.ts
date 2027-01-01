import { SURF, type MassSite, type P3, type Site } from './_api.ts';

interface Letters { c: number[]; n: number[]; y: number; t: number; color: number; segs: number[][] }
const LETTERS: Letters[] = [{"c": [846.2, 441.6], "n": [0, -1], "y": 3.35, "t": 0.15, "color": 0x1e1c1b, "segs": [[-0.25, 0.925, -1.0, 0.925], [-1.0, 0.925, -0.535, 0.5], [-0.535, 0.5, -1.0, 0.075], [-1.0, 0.075, -0.25, 0.075], [0.25, 0.075, 0.25, 0.925], [0.25, 0.925, 1.0, 0.925], [1.0, 0.925, 1.0, 0.075]]}];

function letters(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, d = 0.06;
  for (const L of LETTERS) {
    const [nx, nz] = L.n, rx = nz, rz = -nx, y0 = k.model.base + L.y;
    const P = (u: number, v: number, o: number): P3 => [L.c[0] + rx * u + nx * o, y0 + v, L.c[1] + rz * u + nz * o];
    m.paint({ s: SURF.plain, c: L.color });
    for (const [a, b, c, e] of L.segs) {
      const l = Math.hypot(c - a, e - b), du = (c - a) / l, dv = (e - b) / l, h = L.t / 2, x = h * 0.5;
      const q = [[a - du * x - dv * h, b - dv * x + du * h], [c + du * x - dv * h, e + dv * x + du * h], [c + du * x + dv * h, e + dv * x - du * h], [a - du * x + dv * h, b - dv * x - du * h]];
      m.faceTo(q.map(([u, v]) => P(u, v, d)), nx, 0, nz);
      if (k.lod > 0) continue;
      for (let i = 0; i < 4; i++) {
        const [u0, v0] = q[i], [u1, v1] = q[(i + 1) % 4], mu = (u0 + u1) / 2 - (a + c) / 2, mv = (v0 + v1) / 2 - (b + e) / 2;
        m.faceTo([P(u0, v0, 0), P(u1, v1, 0), P(u1, v1, d), P(u0, v0, d)], rx * mu, mv, rz * mu);
      }
    }
  }
}

export default {
  id: 'osm:way/387284212',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    letters(k);
  },
} satisfies Site;
