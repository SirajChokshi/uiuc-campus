
import { SURF, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const BEAM = { s: SURF.plain, c: 0xa8987c };
const VENT = { s: SURF.metal, c: 0x8e8e8c };
const PAVE: Surf = { s: SURF.concrete, c: 0xa29f98 };
const JOINT: Surf = { s: SURF.plain, c: 0x7c7a74 };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d0 };
const HOUSING: Surf = { s: SURF.plain, c: 0x4a4844 };
const BEAMS: [number, number][] = [[-1287.8, 1192.2], [-1277.8, 1190.6], [-1272.7, 1190.5]];

function beams(k: MassSite) {
  if (k.mass.part !== 0) return;
  const top = k.mass.y1, z0 = 1185.3;
  k.m.paint(BEAM);
  for (const [x, z1] of BEAMS) k.m.box(x, top - 1.3, (z0 + z1) / 2, 0.9, 1.3, z1 - z0, 1, 0, 0);
}

function pave(k: MassSite, x0: number, x1: number, z0: number, z1: number) {
  const m = k.m, step = k.lod ? 8 : 4, nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
  const X = (i: number) => x0 + ((x1 - x0) * i) / nx, Z = (j: number) => z0 + ((z1 - z0) * j) / nz;
  const P = (x: number, z: number, d = 0.06): P3 => [x, k.groundY(x, z) + d, z];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = X(i), b = X(i + 1), c = Z(j), d = Z(j + 1);
    m.paint(PAVE).faceTo([P(a, c), P(b, c), P(b, d), P(a, d)], 0, 1, 0);
    if (i === 0) m.faceTo([P(a - 0.6, c, -0.03), P(a, c), P(a, d), P(a - 0.6, d, -0.03)], 0, 1, 0);
    if (i === nx - 1) m.faceTo([P(b, c), P(b + 0.6, c, -0.03), P(b + 0.6, d, -0.03), P(b, d)], 0, 1, 0);
    if (k.lod) continue;
    m.paint(JOINT);
    if (i) m.faceTo([P(a, c, 0.07), P(a + 0.04, c, 0.07), P(a + 0.04, d, 0.07), P(a, d, 0.07)], 0, 1, 0);
    if (j) m.faceTo([P(a, c, 0.07), P(b, c, 0.07), P(b, c + 0.04, 0.07), P(a, c + 0.04, 0.07)], 0, 1, 0);
  }
}

export default {
  id: 'osm:way/563149315',
  keepCorrections: true,
  draw(k) {
    beams(k);
    if (k.mass.part !== 0 || k.lod === 2) return;
    pave(k, -1290, -1271.3, 1166.8, 1178.3);
    pave(k, -1290, -1271.3, 1183.6, 1186.2);
    pave(k, -1290.5, -1288.5, 1161, 1166.8);
    pave(k, -1273, -1271.3, 1161, 1166.8);
    const y = k.mass.y0;
    for (const x of [-1285, -1280.6, -1276.2]) for (const z of [1170.5, 1176, 1181.5]) {
      if (!k.lod) k.m.paint(HOUSING).box(x, y - 0.08, z, 1.3, 0.1, 0.7, 1, 0, 2);
      k.m.paint(LAMP).box(x, y - 0.12, z, 1.1, 0.06, 0.5, 1, 0, 2);
    }
    if (k.lod) return;
    k.m.paint(VENT);
    for (const z of [1166, 1169, 1172]) k.m.box(-1285.5, k.mass.y1, z, 0.5, 0.25, 0.5);
  },
  collide: beams,
} satisfies Site;
