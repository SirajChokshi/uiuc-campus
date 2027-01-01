import { shade, solid, type Kit } from '../../kit.ts';
import { strung } from './common.ts';
import { bench, brickPlanter, CEDAR, concretePlanter, furled, IRON, PAVERS, picnic, plant, pot, railing, SOIL, STONE_DARK, tableSet, TIMBER } from './pieces.ts';
import { Frame, type Planner } from './place.ts';
import { archGate, pergola } from './works.ts';

const HALF = Math.PI, Q = Math.PI / 2, SEAT = [{ w: 1.0, h: 0.8, d: 0.8 }];

export function taylorWalk(P: Planner) {
  const F = Frame.along([-1383.9, -1103.7], [-1339.6, -1089.4]);
  const o = { seek: 1.5, clear: { door: 1.0, prop: 0.3 } };
  const face = (u: number, v: number) => F.sub(u, v, v < 0 ? HALF : 0);
  strung(P, [8.6, 13, 16, 23.5, 26.5, 32.5, 38].map((u, i) => F.at(u, i % 2 ? 4.2 : -4.2)), [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]], { h: 4.1, every: 2, seek: 2, clear: { door: 0.8, prop: 0.2 } });
  ([[2.8, -3.8, 2.8, 'bloom'], [14.4, -3.9, 3.4, 'cottage'], [25.6, -3.9, 3.0, 'bloom']] as const).forEach(([u, v, w, mix], i) =>
    P.put('planter', face(u, v), w, 1.0, (k) => concretePlanter(k, w, 1.0, 0.55, mix, i + 1), { ...o, h: 0.6 }));
  for (const [u, v] of [[8.6, -3.9], [8.0, 5.6], [11.8, 5.8], [25.0, 4.4]]) P.put('bench', face(u, v), 1.8, 0.65, (k) => bench(k), { ...o, h: 0.6 });
  P.put('planter', face(17.5, 6.2), 3.0, 1.0, (k) => concretePlanter(k, 3.0, 1.0, 0.55, 'prairie'), { ...o, h: 0.6 });
  for (const u of [19.3, 23.0]) P.put('pot', face(u, -4.1), 0.8, 0.8, (k) => pot(k, 0.38, 0.75, solid(0x2c2e30), 'bloom', 2, 'urn'), { ...o, seek: 0.5, clear: { door: 0.8 }, h: 0.8 });
}

export function sidePatio(P: Planner) {
  const F = Frame.along([-1356, -1101.4], [-1350.9, -1118.3]), c = { prop: 0, door: 0.8, road: 0 }, D = 5.0, L = 12.5;
  P.pave('patio-paving', F, 0.4, 0.05, L, D, PAVERS, 0.05, STONE_DARK);
  const fence = (k: Kit, len: number) => railing(k, len, { style: 'greek' });
  P.run('patio-fence', F.at(0.5, D), F.at(L, D), 3, 0.2, fence, { clear: c, h: 1 });
  P.run('patio-fence', F.at(L, 0.3), F.at(L, D - 0.1), 2.4, 0.2, fence, { clear: c, h: 1 });
  strung(P, [F.at(1.0, 0.6), F.at(1.6, D - 0.3), F.at(6.3, 0.6), F.at(6.8, D - 0.3), F.at(L - 0.4, 0.6), F.at(L - 0.4, D - 0.3)], [[0, 1], [1, 2], [0, 3], [2, 3], [3, 4], [2, 5]], { h: 3.5, wood: true, every: 4, clear: c });
  const box = (w: number) => (k: Kit) => { k.cbox(TIMBER, 0, -0.3, 0, w, 0.8, 0.6); k.box(SOIL, -w / 2 + 0.08, 0.5, -0.22, w / 2 - 0.08, 0.52, 0.22, 0, 'blrfk'); plant(k, 0, 0.5, 0, w - 0.3, 0.4, 'prairie'); };
  P.put('planter', F.sub(0.9, 3.0, -Q), 2.4, 0.6, box(2.4), { clear: c, seek: 0.5, h: 0.5 });
  for (const u of [3.6, 8.8]) P.put('planter', F.sub(u, D - 0.55), 2.6, 0.6, box(2.6), { clear: c, seek: 0.5, h: 0.5 });
  P.put('bench', F.sub(L - 0.8, 2.6, Q), 1.8, 0.65, (k) => bench(k, 1.8, solid(0xd2a12a, { rough: 0.5 })), { clear: c, seek: 0.5, h: 0.6 });
  for (const u of [3.8, 8.6]) P.put('cafe-table', F.sub(u, 2.5, u), 1.7, 1.7, (k) => tableSet(k, { chairs: 4, square: true, top: CEDAR, parasol: u > 5 ? [0x3f9c9a] : undefined }), { clear: c, seek: 0.5, collide: SEAT });
  P.put('parasol', F.sub(6.2, 1.8), 0.5, 0.5, (k) => furled(k, 0x3f9c9a), { clear: c, h: 0, minor: true });
}

export function beerGarden(P: Planner) {
  const F = Frame.along([-1339.6, -1089.4], [-1359.9, -1029.3]);
  const c = { door: 1.0, prop: 0.3 };
  const gate = (u: number, mid: number, w: number) => {
    const f = F.sub(u, mid, Q);
    const ok = [-1, 1].every((s) => !P.free(f.sub((s * w) / 2, 0), 0.7, 0.7, { clear: c }));
    if (!ok) { P.s.refused.push({ kind: 'gate', x: f.x, z: f.z, why: 'post' }); return; }
    for (const s of [-1, 1]) P.hold(f.sub((s * w) / 2, 0), 0.8, 0.8);
    P.s.put({ kind: 'gate', x: f.x, z: f.z, yaw: f.yaw, footing: 'overhead', r: w / 2, draw: (k) => archGate(k, w),
      collide: [-1, 1].map((s) => ({ x: (s * w) / 2, w: 0.6, h: 3, d: 0.6 })) });
    return f;
  };
  [[11, 1.5, 6.2], [11.5, 1.5, 5.8], [12, 1.4, 5.2]].some(([u, m, w]) => gate(u, m, w));
  [[57, 0.5, 5.3], [57.5, 0.5, 5.0], [56.5, 0.5, 4.6]].some(([u, m, w]) => gate(u, m, w));

  const walk = shade(PAVERS, 1.05);
  P.pave('paving', F, 9.5, -2.2, 31.5, 5.3, walk, 0.05);
  P.pave('paving', F, 31.5, -2.5, 43.2, 5.2, walk, 0.05);
  P.pave('paving', F, 43.2, -2.7, 58, 4.3, walk, 0.05);

  P.put('pergola', F.sub(37.5, 3.8), 7.0, 2.6, (k) => pergola(k, 7.0, 2.6), { clear: c, seek: 1,
    collide: [{ z: 1.0, w: 7, h: 2.5, d: 0.6 }, ...[-3.4, 0, 3.4].map((x) => ({ x, z: -1.2, w: 0.25, h: 2.5, d: 0.25 }))],
    lamps: [{ at: [0, 2.6, 0], power: 1.4, range: 8 }] });
  for (const u of [35.8, 39.2]) P.put('cafe-table', F.sub(u, 3.2), 1.7, 0.9, (k) => tableSet(k, { frame: IRON, top: CEDAR }), { clear: c, tight: true, collide: SEAT, seek: 0.5 });

  for (const [a, b] of [[13, 15.8], [19.2, 25.5], [43.5, 49], [51.5, 55.5]]) P.run('garden-rail', F.at(a, 1.4), F.at(b, 1.4), 2.5, 0.15, (k, len) => railing(k, len, { h: 0.9 }), { clear: c, h: 0.9 });

  const seat = (u: number, v: number, kind: number) => kind === 0
    ? P.put('picnic-table', F.sub(u, v), 2.0, 1.6, (k) => picnic(k, 1.9, CEDAR), { clear: c, seek: 1, h: 0.8 })
    : P.put('cafe-table', F.sub(u, v, u * 0.4), 1.7, 1.7, (k) => tableSet(k, { chairs: 3, parasol: kind === 2 ? [0x2f4a3a, 0xd9cfb8] : undefined }), { clear: c, seek: 1, collide: SEAT });
  [[14.4, 3.4, 0], [20.8, 3.4, 2], [23.8, 3.5, 0], [45.2, 2.9, 0], [48.2, 2.9, 1], [52.8, 2.9, 0], [55.3, 2.9, 1]].forEach(([u, v, t]) => seat(u, v, t));

  for (const [u, v] of [[15, -1.75], [30, -2.2], [45.5, -2.2], [52, -2.3]]) P.put('planter', F.sub(u, v, HALF), 3.0, 0.9, (k) => brickPlanter(k, 3.0, 0.9, 0.55, 'green'), { clear: c, seek: 2, h: 0.6 });
  strung(P, [13, 17.6, 21, 27.4, 31.5, 42, 47.8, 50, 55].map((u, i) => F.at(u, i % 2 ? -1.9 + (u > 30 ? -0.5 : 0) : u > 42 ? 4.0 : 4.8)), [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8]], { h: 4.0, every: 2, seek: 1.5, clear: c, sag: 0.45 });
}
