import { SURF, pt2, type MassSite, type P3, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const ARRAYS: [number, number, number, number, number, number][] = [
  [1363.6, 1365.4, 719.2, 722.5, 2, 3],
  [1365.5, 1373.7, 721.75, 722.5, 9, 1],
  [1370.9, 1371.8, 720.0, 721.65, 1, 2],
  [1373.8, 1375.3, 719.0, 722.5, 2, 3],
];

function solar(k: MassSite) {
  if (k.lod === 2) return;
  const R = k.detail.roof, P = (x: number, z: number, l: number): P3 => [x, R.heightAt(x, z) + l, z];
  for (const [x0, x1, z0, z1, c, r] of ARRAYS) {
    if (!Number.isFinite(R.heightAt(x0, z0))) continue;
    k.m.paint({ s: SURF.metal, c: 0x8a8e94 }).faceTo([P(x0, z0, 0.06), P(x1, z0, 0.06), P(x1, z1, 0.06), P(x0, z1, 0.06)], 0, 1, 0.6);
    k.m.paint({ s: SURF.glass, c: 0x1c2433 });
    if (k.lod) { k.m.faceTo([P(x0, z0, 0.08), P(x1, z0, 0.08), P(x1, z1, 0.08), P(x0, z1, 0.08)], 0, 1, 0.6); continue; }
    const w = (x1 - x0) / c, h = (z1 - z0) / r, g = 0.03;
    for (let i = 0; i < c; i++) for (let j = 0; j < r; j++) {
      const a = x0 + i * w + g, b = a + w - 2 * g, u = z0 + j * h + g, v = u + h - 2 * g;
      k.m.faceTo([P(a, u, 0.08), P(b, u, 0.08), P(b, v, 0.08), P(a, v, 0.08)], 0, 1, 0.6);
    }
  }
}

function build(k: MassSite) {
  const door = D.mainDoor(k), front = D.frontWall(k);
  if (!D.porch(k, door, { height: 2.2, width: 3.8, depth: 2.0, roof: 'gable', rise: 0.6, posts: 'paired', rail: 'none' })) { D.stoop(k, door); D.hood(k, door); }
  D.entrance(k, door, { kind: 'casing' });
  D.eaves(k, front, { frieze: 0.25 });
  D.surround(k, D.windows(k, front), { head: 'cap', casing: 0.12 });
}

function pave(k: MassSite, x0: number, x1: number, z0: number, z1: number, n: number, lift = 0.07) {
  const P = (x: number, i: number): P3 => { const z = z0 + ((z1 - z0) * i) / n; return [x, k.groundY(x, z) + lift, z]; };
  for (let i = 0; i < n; i++) k.m.faceTo([P(x0, i), P(x1, i), P(x1, i + 1), P(x0, i + 1)], 0, 1, 0);
}

function walk(k: MassSite) {
  const o = D.mainDoor(k);
  if (!o || k.lod === 2) return;
  const [x, z] = pt2(o.wall.e, o.s, 0), end = 743.25;
  k.m.paint({ s: SURF.concrete, c: 0xa4a098 });
  pave(k, x - 0.7, x + 0.7, z + 2.6, end, k.lod ? 3 : 10);
  pave(k, 1361.8, x - 0.7, z + 4.0, z + 5.0, 1);
  k.m.paint({ s: SURF.concrete, c: 0x9c988f });
  pave(k, 1358.0, 1361.8, 709.5, end, k.lod ? 5 : 16);
}

export default {
  id: 'osm:way/897350807',
  keepCorrections: true,
  arrange(city, model, reg) {
    for (const o of model.doors ?? []) if (o.main) o.rise = Math.min(o.rise, 0.45);
    D.prepare(city, model, reg, { doors: 'main' });
    for (const d of model.detail ?? []) for (const w of d.walls) if (w.e.nz > 0.9) (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts.push({ s0: 0, s1: w.e.len, y0: -900, y1: -899 });
  },
  draw(k) { build(k); walk(k); if (k.mass.part === 0) solar(k); },
  collide: build,
} satisfies Site;
