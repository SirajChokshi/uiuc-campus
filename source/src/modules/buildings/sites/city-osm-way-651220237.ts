import { SURF, type MassSite, type Site, type Surf } from './_api.ts';

const TANK: Surf = { s: SURF.plain, c: 0xeeeeea };
const STEEL: Surf = { s: SURF.metal, c: 0x9a9ea2 };
const FENCE: Surf = { s: SURF.metal, c: 0x55595c };
const FIN: Surf = { s: SURF.plain, c: 0xc4c8cc };
const POST: Surf = { s: SURF.plain, c: 0x3c3f42 };
const PAD: Surf = { s: SURF.concrete, c: 0xb5b0a6 };
const BLUE: Surf = { s: SURF.plain, c: 0x1d5c9e };
const LID: Surf = { s: SURF.plain, c: 0x26282a };
const YELLOW: Surf = { s: SURF.plain, c: 0xe0b020 };
const X0 = 909.4, X1 = 914.2, Z0 = -1027.4, Z1 = -1020.2, CX = (X0 + X1) / 2, CZ = (Z0 + Z1) / 2;

function yard(k: MassSite) {
  const g = k.groundY(CX, CZ), n = k.col ? 8 : k.lod === 0 ? 20 : k.lod === 1 ? 10 : 6, cap = k.lod === 2 || !!k.col;
  k.m.paint(TANK);
  k.m.cyl(911.6, g, -1025.4, 1.3, 1.3, 9.2, n, cap);
  k.m.cyl(912.4, g, -1022.0, 1.0, 1.0, 5.6, n, cap);
  k.m.paint(FENCE);
  k.m.box(X0, g - 0.3, CZ, 0.12, 2.7, Z1 - Z0);
  k.m.box(CX, g - 0.3, Z1, X1 - X0, 2.7, 0.12);
  k.m.box(CX, g - 0.3, Z0, X1 - X0, 2.7, 0.12);
  k.m.box(X1, g - 0.3, CZ, 0.12, 2.7, Z1 - Z0);
  k.m.paint(BLUE);
  for (const z of [-1016.9, -1014.1]) k.m.box(915.9, g, z, 2.0, 1.5, 2.1);
  if (k.col || k.lod === 2) return;
  k.m.paint(TANK);
  k.m.cyl(911.6, g + 9.2, -1025.4, 1.3, 0.5, 0.6, n);
  k.m.cyl(912.4, g + 5.6, -1022.0, 1.0, 0.4, 0.45, n);
  k.m.paint(FIN).box(910.4, g, -1022.0, 1.0, 5.0, 2.0);
  k.m.paint(LID);
  for (const z of [-1016.9, -1014.1]) k.m.box(915.9, g + 1.5, z, 2.1, 0.12, 2.2);
  k.m.paint(PAD).box(CX, g - 0.4, CZ, X1 - X0, 0.5, Z1 - Z0);
  k.m.box(916.3, g - 0.4, -1015.5, 4.2, 0.46, 5.6);
  k.m.box(945, g - 0.4, -1015.4, 6.0, 0.46, 7.6);
  k.m.paint(STEEL).box(927, k.mass.y1, -1015.3, 1.2, 0.8, 3.0);
  if (k.lod > 0) return;
  k.m.cyl(927, k.mass.y1 + 0.8, -1016, 0.3, 0.3, 1.2, 8);
  k.m.cyl(911.6, g, -1025.4, 1.45, 1.45, 0.5, n);
  k.m.beam([913.0, g + 0.6, -1025.4], [913.0, g + 8.5, -1025.4], 0.1);
  k.m.beam([912.9, g + 1.2, -1025.4], [912.9, g + 1.2, -1022.5], 0.12);
  k.m.paint(YELLOW);
  for (const [x, z] of [[914.2, -1018.8], [914.2, -1012.2], [X0 - 0.6, Z1], [X0 - 0.6, CZ], [X0 - 0.6, Z0], [947.6, -1011.9], [947.6, -1018.6]]) k.m.cyl(x, g - 0.2, z, 0.11, 0.11, 1.3, 6);
  k.m.paint({ s: SURF.plain, c: 0x174a84 });
  for (const z of [-1016.9, -1014.1]) {
    k.m.box(914.85, g + 0.9, z, 0.12, 0.2, 2.1);
    for (const o of [-0.7, 0, 0.7]) k.m.box(914.87, g + 0.15, z + o, 0.08, 1.2, 0.1);
  }
  k.m.paint({ s: SURF.plain, c: 0x8a8f94 });
  for (let i = 0; i < 6; i++) k.m.box(910.4, g, -1023 + i * 0.4, 1.2, 5.2, 0.08);
  for (let z = Z0 + 0.3; z < Z1; z += 0.4) k.m.box(X0 - 0.08, g, z, 0.05, 2.35, 0.08);
  for (let x = X0 + 0.3; x < X1; x += 0.4) k.m.box(x, g, Z1 + 0.08, 0.08, 2.35, 0.05);
  k.m.paint(POST);
  for (let i = 0; i <= 3; i++) k.m.box(X0 - 0.05, g - 0.2, Z0 + ((Z1 - Z0) * i) / 3, 0.18, 2.75, 0.18);
  for (let i = 1; i <= 2; i++) k.m.box(X0 + ((X1 - X0) * i) / 2, g - 0.2, Z1 + 0.05, 0.18, 2.75, 0.18);
}

export default {
  id: 'osm:way/651220237',
  keepCorrections: true,
  draw(k) { if (k.index === 0) yard(k); },
  collide(k) { if (k.index === 0) yard(k); },
} satisfies Site;
