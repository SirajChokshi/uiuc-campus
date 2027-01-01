
import { SURF, at, shade, type MassSite, type P3, type Site } from './_api.ts';

function pave(k: MassSite, x0: number, z0: number, x1: number, z1: number) {
  const cell = k.lod ? 6 : 1.5, nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell);
  const p = (i: number, j: number): P3 => {
    const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz;
    return [x, k.groundY(x, z) + 0.07, z];
  };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)], 0, 1, 0);
}

function apron(k: MassSite) {
  k.m.paint({ s: SURF.concrete, c: 0xa8a49c });
  pave(k, -1267.75, 1751.65, -1263.7, 1761.65);
  pave(k, -1263.7, 1756.0, -1261.3, 1761.65);
  for (const w of k.detail.walls) for (const q of w.fit?.panels ?? []) {
    if (q.depth >= 0) continue;
    const y = k.groundY(w.e.a[0] + 0.5, w.e.a[1] - 1) + 0.07;
    k.m.faceTo([at(w.e, q.s0, y, q.depth), at(w.e, q.s1, y, q.depth), at(w.e, q.s1, y, 0.05), at(w.e, q.s0, y, 0.05)], 0, 1, 0);
  }
  for (const d of k.doors) {
    if (!d.main) continue;
    const e = d.wall.e, y = d.ground + d.rise + d.h + 0.15, a = d.s - d.w / 2 - 0.1, b = d.s + d.w / 2 + 0.1;
    k.m.paint({ s: SURF.plain, c: 0x9c988e }).relief(e, a, b, y, y + 0.75, 0.08);
    k.m.paint({ s: SURF.plain, c: 0x2a2826 }).faceTo([at(e, d.s - 0.15, y + 0.3, 0.1), at(e, d.s + 0.15, y + 0.3, 0.1), at(e, d.s + 0.15, y + 0.55, 0.1), at(e, d.s - 0.15, y + 0.55, 0.1)], e.nx, 0, e.nz);
  }
}

export default {
  id: 'osm:way/563118999',
  keepCorrections: true,
  draw(k) {
    if (k.lod === 2) return;
    if (k.mass.part < 0) {
      apron(k);
      k.m.paint({ s: SURF.metal, c: 0x3a3937 });
      for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
        if (p.depth >= 0) continue;
        for (let y = p.y0 + 0.3; y < p.y1 - 0.1; y += k.lod ? 0.6 : 0.25) k.m.ebox(w.e, p.s0, p.s1, y, y + 0.06, p.depth, p.depth + 0.06);
      }
      return;
    }
    const brick = k.detail.style.wall;
    for (const w of k.detail.walls) {
      const e = w.e;
      if (e.nx < -0.9) continue;
      const a = 0.3, b = e.len - 0.3, y0 = k.mass.y0 + 4.8, y1 = k.top - 0.5;
      k.m.paint({ s: brick.s, c: shade(brick.c, 0.62) }).wall(e, a, b, y0, y1, 0, 0, 0.02);
      k.m.paint(brick);
      k.m.relief(e, 0, a, y0 - 0.3, y1 + 0.5, 0.15);
      k.m.relief(e, b, e.len, y0 - 0.3, y1 + 0.5, 0.15);
      k.m.relief(e, a, b, y1, y1 + 0.5, 0.15);
      k.m.relief(e, a, b, y0 - 0.3, y0, 0.15);
    }
  },
} satisfies Site;
