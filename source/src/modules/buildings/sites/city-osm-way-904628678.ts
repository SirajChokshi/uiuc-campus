import { SURF, type MassSite, type P3, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function solar(k: MassSite, x: number, z: number, dx: number, dz: number, rows: number[][], cell = 1.1) {
  const R = k.detail.roof, ux = -dz, uz = dx;
  const W = (u: number, v: number): [number, number] => [x + ux * u + dx * v, z + uz * u + dz * v];
  const H = (u: number, v: number) => R.heightAt(...W(u, v));
  const r0 = rows[0], um = (r0[2] + r0[3]) / 2, vm = (r0[0] + r0[1]) / 2, h0 = H(um, vm), s = (H(um, vm + 0.2) - H(um, vm - 0.2)) / 0.4;
  const Y = (v: number) => h0 + s * (v - vm);
  const P = (u: number, v: number): P3 => { const [a, b] = W(u, v); return [a, Y(v) + 0.12, b]; };
  k.m.paint({ s: SURF.solar, c: 0x414752 });
  for (const [v0, v1, u0, u1] of rows) {
    const n = Math.max(1, Math.round((u1 - u0) / cell)), w = (u1 - u0) / n, gap = k.lod ? 0 : 0.03;
    let run = -1;
    for (let i = 0; i <= n; i++) {
      const a = u0 + i * w, b = a + w;
      const ok = i < n && [[a, v0], [b, v0], [a, v1], [b, v1]].every(([u, v]) => Math.abs(H(u, v) - Y(v)) < 0.12);
      if (k.lod) { if (ok && run < 0) run = i; if (!ok && run >= 0) { const c = u0 + run * w; k.m.faceTo([P(c, v0), P(a, v0), P(a, v1), P(c, v1)], 0, 1, 0); run = -1; } }
      else if (ok) k.m.faceTo([P(a + gap, v0 + gap), P(b - gap, v0 + gap), P(b - gap, v1 - gap), P(a + gap, v1 - gap)], 0, 1, 0);
    }
  }
}


function build(k: MassSite) {
  const door = D.mainDoor(k);
  if (door) {
    if (!D.porch(k, door, { width: 3.4, depth: 2.0, roof: 'gable', rise: 0.9, height: 2.4, posts: 'craftsman', rail: 'picket', stair: 1.9 })) { D.stoop(k, door); D.hood(k, door); }
    D.entrance(k, door, { kind: 'casing', width: 0.12 });
  }
  if (k.mass.part === 0 && !k.col) {
    solar(k, 1215.6, -30.1, 0, 1, [[0.6, 2.2, -2.0, 2.0], [2.2, 3.8, -2.0, 2.0], [3.8, 5.4, -2.0, 2.0]], 1.0);
    D.eaves(k, D.wallsFacing(k, 'N'), { brackets: 'knee', pitch: 2.6 });
  }
  if (k.mass.part !== 2) D.surround(k, D.windows(k, D.outerWalls(k)), { head: { kind: 'stone', h: 0.14, ext: 0.08 }, sill: 'stone' });
}
export default {
  id: 'osm:way/904628678', keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', trim: true, drop: ['brackets'] }); },
  draw: build, collide: build,
} satisfies Site;
