import { SURF, pt2, type MassSite, type P3, type Site } from './_api.ts';


const ARRAYS = [
  [0, 1413.9, 475.2, 1415.6, 482.4, 1, 7],
  [0, 1417.9, 480.6, 1419.9, 482.7, 2, 2],
  [1, 1421.1, 479.5, 1423.3, 481.2, 2, 1],
];

function walk(k: MassSite) {
  const d = k.doors.find((o) => o.main);
  if (!d || k.lod === 2) return;
  const e = d.wall.e, n = k.lod ? 1 : 6, len = 13.6;
  const P = (u: number, i: number, dn = 0): P3 => { const [x, z] = pt2(e, d.s + u, 1 + ((len - 1) * i) / n); return [x, k.groundY(x, z) + 0.06 - dn, z]; };
  k.m.paint({ s: SURF.concrete, c: 0xa8a398 });
  for (let i = 0; i < n; i++) {
    k.m.faceTo([P(-0.65, i), P(0.65, i), P(0.65, i + 1), P(-0.65, i + 1)], 0, 1, 0);
    if (k.lod === 0) for (const g of [-1, 1]) k.m.faceTo([P(g * 0.65, i), P(g * 0.65, i + 1), P(g * 0.65, i + 1, 0.3), P(g * 0.65, i, 0.3)], g * e.tx, 0, g * e.tz);
  }
}

export default {
  id: 'osm:way/897350647',
  keepCorrections: true,
  draw(k) {
    walk(k);
    const R = k.detail.roof, m = k.m;
    const P = (x: number, z: number): P3 => [x, R.heightAt(x, z) + 0.1, z];
    m.paint({ s: SURF.solar, c: 0x414752 });
    for (const [part, x0, z0, x1, z1, nx, nz] of ARRAYS) {
      if (part !== k.mass.part) continue;
      if (k.lod > 0) { m.faceTo([P(x0, z0), P(x1, z0), P(x1, z1), P(x0, z1)], 0, 1, 0); continue; }
      const dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        const x = x0 + a * dx, z = z0 + b * dz;
        m.faceTo([P(x, z), P(x + dx - 0.05, z), P(x + dx - 0.05, z + dz - 0.05), P(x, z + dz - 0.05)], 0, 1, 0);
      }
    }
  },
} satisfies Site;
