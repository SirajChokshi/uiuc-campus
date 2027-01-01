import { shade, solid } from '../../kit.ts';
import { MURAL } from './art.ts';
import { mural, strung } from './common.ts';
import { bar, BRICK, BULB, CEDAR, festoon, IRON, LIME, PAVERS, pot, picnic, railing, tableSet, brickPlanter, SOIL, conifer, STONE, plant } from './pieces.ts';
import { Frame, type Planner } from './place.ts';

const HALF = Math.PI, Q = Math.PI / 2, SEAT = [{ w: 1.0, h: 0.8, d: 0.8 }];

export function marketGarden(P: Planner) {
  const F = Frame.along([-1246.8, -1014], [-1268.4, -1020.9]), c = { door: 1, prop: 0.3 };

  for (const v of [0.7, 4.4, 8.0, 11.6]) P.put('pier', F.sub(0.8, v), 0.6, 0.6, (k) => {
    k.cbox(BRICK, 0, -0.4, 0, 0.55, 1.85, 0.55, 0.015); k.cbox(LIME, 0, 1.45, 0, 0.66, 0.1, 0.66); k.cbox(LIME, 0, 1.55, 0, 0.5, 0.08, 0.5, 0.03);
    if (v > 2 && v < 10) { k.lathe(IRON, 0, 1.63, 0, [[0.14, 0], [0.06, 0.1], [0.12, 0.16]], 10); k.ball(solid(0xffdcaa, { glow: 3 }), 0, 1.97, 0, 0.18, 14); }
  }, { clear: c, h: 1.6 });
  for (const [a, b] of [[1.1, 4.0], [8.4, 11.2]]) P.run('garden-fence', F.at(0.8, a), F.at(0.8, b), 3, 0.15, (k, len) => railing(k, len, { h: 1.3 }), { clear: c, h: 1.3 });

  P.put('conifers', F.sub(7, 0.8, HALF), 7.5, 0.9, (k) => {
    k.cbox(SOIL, 0, -0.3, 0, 7.5, 0.38, 0.9, 0);
    for (let i = 0; i < 6; i++) conifer(k, -3.15 + i * 1.26, 0, 0.12, 1.8 + ((i * 37) % 5) * 0.15, 0.45);
    plant(k, 0, 0.06, -0.25, 7, 0.4, 'prairie');
  }, { clear: c, h: 0.8 });
  strung(P, [[2.4, 0.8], [14, 11.8], [11.6, 0.8], [15.5, 11.5], [18.0, 1.0], [20.5, 11.4]].map(([u, v]) => F.at(u, v)),
    [[0, 1], [1, 2], [2, 3], [3, 4], [3, 5], [0, 3], [4, 5]], { h: 4.3, every: 3, clear: c });

  P.put('ledge', F.sub(7.0, 11.95), 7, 0.5, (k) => {
    k.cbox(CEDAR, 0, 1.02, 0, 7, 0.06, 0.42);
    for (let i = 0; i < 5; i++) {
      const x = -3.3 + i * 1.65; bar(k, IRON, x, -0.2, 0.12, 0.06, 1.22);
      k.beam(IRON, [x, 0.6, 0.12], [x, 1.02, -0.16], 0.04, 0.04, 0);
      if (i < 4) k.at(x + 0.8, 0, -0.6, 0, () => {
        k.cyl(CEDAR, 0, 0.72, 0, 0.18, 0.05, { seg: 12, caps: k.near ? true : undefined });
        for (let j = 0; j < 4; j++) { const a = j * Q + 0.8; k.rod(IRON, [Math.cos(a) * 0.2, -0.05, Math.sin(a) * 0.2], [Math.cos(a) * 0.12, 0.72, Math.sin(a) * 0.12], 0.016, 4); }
        k.detail(() => k.cyl(IRON, 0, 0.25, 0, 0.17, 0.02, { seg: 10, caps: false }));
      });
    }
  }, { clear: c, seek: 1, h: 1.1 });

  P.pave('garden-paving', F, 0.4, 0.15, 22.5, 12.0, shade(PAVERS, 1.1), 0.05);
  P.pave('garden-paving', F, -1.6, 4.4, 0.4, 8.0, shade(PAVERS, 1.1), 0.05);

  for (const [u, v] of [[4.6, 3.3], [8.6, 3.5], [13.2, 3.4], [6.6, 8.0], [15.0, 9.0]]) P.put('picnic-table', F.sub(u, v), 2.2, 1.6, (k) => picnic(k, 2.2, CEDAR), { clear: c, seek: 1, h: 0.8 });
  [[3.4, 9.8], [16.6, 3.4], [11.4, 6.0], [18.9, 8.6]].forEach(([u, v], i) => P.put('cafe-table', F.sub(u, v, i), 1.8, 1.8,
    (k) => tableSet(k, { chairs: 4, seat: CEDAR, parasol: i % 2 === 0 ? [0x8a2f35, 0xe0d4bc] : undefined }), { clear: c, seek: 1, collide: SEAT }));

  P.put('stage', F.sub(21.0, 3.6, Q), 5.0, 2.6, (k) => {
    k.cbox(BRICK, 0, -0.4, 0, 5.0, 0.78, 2.6); k.cbox(CEDAR, 0, 0.38, 0, 5.06, 0.07, 2.66, 0.01);
    k.cbox(STONE, 0, -0.3, -1.5, 1.6, 0.55, 0.4);
    for (const s of [-1, 0, 1]) bar(k, IRON, s * 2.4, 0.45, 1.1, 0.12, 3.2);
    bar(k, IRON, 0, 3.6, 1.1, 5.2, 0.14, 0.14);
    const n = k.near ? 28 : 1;
    for (let i = 0; i < n; i++) bar(k, shade(CEDAR, 0.7 + 0.5 * ((i * 7) % 5) / 5), -2.4 + (4.8 * (i + 0.5)) / n, 0.45, 1.2, 4.8 / n - (n > 1 ? 0.04 : 0), 3.15 - (n > 1 ? 0.4 * Math.abs(Math.sin(i * 0.4)) : 0), 0.05);
    for (const s of [-1, 1]) {
      k.cbox(solid(0x202020), s * 1.9, 0.45, 0.4, 0.45, 0.8, 0.4);
      k.detail(() => { k.rot(s * 1.9, 0.8, 0.2, -Math.PI / 2, 0, 0, () => k.cyl(solid(0x3a3a3a), 0, 0, 0, 0.15, 0.02)); k.rot(s * 1.9, 1.1, 0.2, -Math.PI / 2, 0, 0, () => k.cyl(solid(0x3a3a3a), 0, 0, 0, 0.07, 0.02, { seg: 8 })); });
    }
    k.detail(() => { k.rod(IRON, [0.3, 0.45, -0.5], [0.3, 2.0, -0.5], 0.012, 4); k.cyl(IRON, 0.3, 0.45, -0.5, 0.13, 0.02, { seg: 8 }); k.rod(IRON, [0.3, 2.0, -0.4], [0.3, 2.05, -0.65], 0.02, 6); });
    festoon(k, [-2.4, 3.6, 1.0], [2.4, 3.6, 1.0], 0.4, 0.4);
    for (let i = 0; i < (k.near ? 5 : 0); i++) k.ball(BULB, -2 + i, 3.52, 0.95, 0.06, 8);
  }, { clear: c, seek: 0.5, h: 0.45, lamps: [{ at: [0, 3, -0.5], power: 1.6, range: 10 }] });
  P.put('planter', F.sub(21.8, 9.8, Q), 3.6, 1.1, (k) => brickPlanter(k, 3.6, 1.1, 0.6, 'prairie'), { clear: c, seek: 0.5, h: 0.6 });
  for (const u of [16.2, 19.6]) P.put('conifer', F.sub(u, 0.9), 0.8, 0.8, (k) => conifer(k, 0, -0.05, 0, 2.6, 0.6), { clear: c, seek: 1, h: 1.5 });
  P.put('planter', F.sub(18.5, 11.5), 3.2, 1.0, (k) => brickPlanter(k, 3.2, 1.0, 0.6, 'cottage', 1), { clear: c, seek: 1, h: 0.6 });
  for (const v of [3.7, 8.7]) P.put('pot', F.sub(1.7, v), 0.8, 0.8, (k) => pot(k, 0.38, 0.75, solid(0x3a3d40), 'bloom', v > 5 ? 2 : 0), { clear: c, seek: 0.5, h: 0.8 });
}

export function taylorMural(P: Planner) {
  const w = P.wall('osm:way/613802809', 0.3, -0.95, 15);
  if (w) mural(P, w, w.len * 0.5, 8, 0.9, 2.81, MURAL);
}
