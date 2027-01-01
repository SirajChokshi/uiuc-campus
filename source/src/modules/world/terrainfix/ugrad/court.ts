import type { Cuts } from '../../cuts/plan.ts';
import { Mesh, type MeshData } from '../../mesh.ts';
import { L } from '../../surfaces.ts';
import type { Terrain } from '../../terrain.ts';
import { CHUNK, hash2 } from '../../util.ts';
import { BOX, CENTRE, COURT, FLOOR, RAIL, RIM } from './site.ts';

const [X0, Z0, X1, Z1] = BOX, W = X1 - X0, [CX, CZ] = CENTRE;
const STOREY = 4.8, IRON = 0x24272a, FRAME = 0x3a3d3c, GLASS = 0x4a5c66, LEAF = [0x4c6a2e, 0x5d7a34, 0x3f5c2c];

const cat = <T extends Float32Array | Int8Array | Uint8Array | Uint32Array>(a: T, b: T): T => {
  const o = new (a.constructor as new (n: number) => T)(a.length + b.length);
  o.set(a); o.set(b, a.length);
  return o;
};

export function addCourt(C: Cuts | undefined, t: Terrain, i: number, j: number, lod: number, solid: MeshData | null): MeshData | null {
  if (!C || i !== Math.floor(CX / CHUNK) || j !== Math.floor(CZ / CHUNK) || !C.list.some((c) => c.id === COURT)) return solid;
  const m = new Mesh(t);
  draw(m, lod);
  const add = m.data()!;
  if (!solid) return add;
  const n = solid.pos.length / 3;
  return { pos: cat(solid.pos, add.pos), nor: cat(solid.nor, add.nor), uv: cat(solid.uv, add.uv), col: cat(solid.col, add.col), idx: cat(solid.idx, add.idx.map((k) => k + n)) };
}

function draw(m: Mesh, lod: number) {
  const fine = lod === 0, some = lod < 2;
  const flat = (x0: number, z0: number, x1: number, z1: number, y: number) => m.face([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [x0, z1, x1, z0]);

  m.use(L.pavers, 0xffffff, 0.95, 0);
  flat(X0, Z0, X1, Z1, FLOOR);

  const sides: [number, number, number][] = [[CX, Z0, 0], [X1, CZ, -Math.PI / 2], [CX, Z1, Math.PI], [X0, CZ, Math.PI / 2]];
  sides.forEach(([x, z, yaw], s) => {
    m.frame(x, 0, z, yaw);
    const h = W / 2, wall = (a: number, b: number, y0: number, y1: number, o = 0) => m.face(m.P(a, y0, o), m.P(b, y0, o), m.P(b, y1, o), m.P(a, y1, o), [a, y0, b, y1]);
    m.use(L.cast, 0xf2ece0, 1, 0);
    wall(-h, h, FLOOR, RIM + 0.2);

    const bay = W / 3;
    for (let k = 0; k < 2; k++) {
      const y0 = FLOOR + k * STOREY, lo = y0 + 0.7, hi = y0 + 3.9;
      for (let b = 0; b < 3; b++) {
        const a = -h + b * bay + 0.7, e = a + bay - 1.4;
        m.metal(GLASS); wall(a, e, lo, hi, 0.03);
        if (!some) continue;
        m.solid(FRAME);
        const bars = fine ? 5 : 2;
        for (let q = 0; q <= bars; q++) m.box(a + ((e - a) * q) / bars, lo, 0.06, 0.09, hi - lo, 0.1);
        m.box((a + e) / 2, hi - 0.8, 0.06, e - a, 0.09, 0.1);
        m.box((a + e) / 2, hi, 0.06, e - a + 0.09, 0.1, 0.1);
        m.use(L.cast, 0xffffff, 1.05, 0); m.box((a + e) / 2, lo - 0.12, 0.1, e - a + 0.3, 0.14, 0.2);
      }
      m.use(L.cast, 0xe4dccb, 0.95, 0); m.box(0, y0 + STOREY - 0.45, 0.08, W, 0.4, 0.16);
    }
    if (some) { m.use(L.cast, 0xe4dccb, 0.95, 0); for (const q of [-0.5, 0.5]) m.box(q * bay, FLOOR, 0.12, 0.7, RIM - FLOOR, 0.24); }

    m.use(L.cast, 0xffffff, 1.08, 0); m.box(0, RIM - 0.3, -0.15, s % 2 ? W - 0.5 : W + 1.1, 0.5, 0.8);
    m.metal(IRON);
    const len = W + 0.5, top = RIM + RAIL;
    m.box(0, top - 0.07, -0.25, s % 2 ? len - 0.09 : len + 0.09, 0.07, 0.09, fine);
    if (some) {
      m.box(0, RIM + 0.32, -0.25, len, 0.05, 0.05);
      const posts = 11;
      for (let q = 0; q < posts; q++) m.box(-len / 2 + (len * q) / posts, RIM + 0.2, -0.25, 0.08, RAIL - 0.2, 0.08);
      if (fine) for (let q = 0; q < posts * 8; q++) if (q % 8) {
        const u = -len / 2 + (len * q) / (posts * 8);
        wall(u - 0.015, u + 0.015, RIM + 0.35, top - 0.05, -0.25);
        m.face(m.P(u + 0.015, RIM + 0.35, -0.25), m.P(u - 0.015, RIM + 0.35, -0.25), m.P(u - 0.015, top - 0.05, -0.25), m.P(u + 0.015, top - 0.05, -0.25));
      }
    }

    const reach = s % 2 ? h - 2.4 : h;
    m.use(L.cast, 0xffffff, 1, 0); m.box(0, FLOOR, 1.2, reach * 2, 0.3, 2.4);
    m.use(L.mulch, 0xffffff, 1, 0); m.face(m.P(-reach + 0.15, FLOOR + 0.32, 2.25), m.P(reach - 0.15, FLOOR + 0.32, 2.25), m.P(reach - 0.15, FLOOR + 0.32, 0.1), m.P(-reach + 0.15, FLOOR + 0.32, 0.1));
    if (some) for (let q = 0, n = Math.floor(reach * 1.3); q < n; q++) {
      const r = 0.45 + hash2(q, s, 3) * 0.3;
      bush(m, -reach + 0.8 + ((reach * 2 - 1.6) * q) / (n - 1), FLOOR + 0.3, 1.2 + (hash2(q, s, 5) - 0.5) * 0.6, r, LEAF[q % 3], fine ? 8 : 5);
    }
  });

  m.frame(CX, FLOOR, CZ, 0);
  m.use(L.cast, 0xffffff, 1, 0); m.cyl(0, 0, 0, 5.4, 5.4, 0.35, 32, true);
  m.use(L.grass, 0xffffff, 1, 0); m.cyl(0, 0.35, 0, 5.1, 5.1, 0.04, 32, true);
}

function bush(m: Mesh, x: number, y: number, z: number, r: number, tint: number, seg: number) {
  m.solid(tint);
  const prof = [[0.7, 0], [1, 0.3], [0.95, 0.6], [0.75, 0.85], [0.4, 1.02], [0, 1.08]];
  for (let k = 0; k + 1 < prof.length; k++) m.cyl(x, y + prof[k][1] * r, z, prof[k][0] * r, prof[k + 1][0] * r, (prof[k + 1][1] - prof[k][1]) * r, seg, false);
}
