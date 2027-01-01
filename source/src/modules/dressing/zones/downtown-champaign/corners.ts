import type { XZ } from '../../../../core/data.ts';
import { shade, solid, type Kit, type V3 } from '../../kit.ts';
import { bikeHoops, strung } from './common.ts';
import { ALU, bollard, BRICK, CEDAR, conifer, flowers, grass, IRON, LIME, PAVERS, pot, railing, sail, STONE_DARK, tableSet } from './pieces.ts';
import { Frame, type Planner } from './place.ts';
import { streetClock } from './works.ts';

const HALF = Math.PI, SEAT = [{ w: 1.0, h: 0.8, d: 0.7 }], CHARCOAL = solid(0x33363a, { rough: 0.6 });

export function clockCorner(P: Planner) {
  const c = { door: 0.9, prop: 0.2, crossing: 0.8 };
  P.put('street-clock', new Frame(-1384.9, -1167.6, 0.45), 0.7, 0.7, streetClock, { clear: c, seek: 2.5, h: 4, lamps: [{ at: [0, 4.85, -0.6], color: 0xfff0d0, power: 0.8, range: 6 }] });
  const w = P.wall('osm:way/556063144', -1, 0, 15);
  if (!w) return;
  const north = w.a[1] < w.b[1], at = (u: number, o: number): XZ => w.at(north ? u : w.len - u, o);
  P.run('terrace-rail', at(1.5, 2.05), at(3.9, 2.05), 1.65, 0.12, (k, len) => railing(k, len, { h: 0.95, style: 'lattice' }), { clear: c, h: 1, fill: 0.98 });
  for (const u of [2.7, 9.0, 11.3]) P.put('cafe-table', new Frame(...at(u, 1.0), w.yaw), 1.6, 0.8, (k) => tableSet(k, { square: true, r: 0.36, frame: ALU, top: IRON, seat: IRON }), { clear: c, seek: 0.5, collide: SEAT });
  for (const u of [0.8, 13]) P.put('pot', new Frame(...at(u, 1.9), w.yaw), 0.7, 0.7, (k) => pot(k, 0.33, 0.7, CHARCOAL, 'bloom', 0), { clear: c, seek: 0.5, h: 0.7 });
}

export function rearTerrace(P: Planner) {
  const F = Frame.along([-1271.9, -1092.2], [-1263.8, -1089.7]), u0 = 2.2, u1 = 8.4, v0 = 0.1, v1 = 8.0, H = 0.5;
  const C = F.sub((u0 + u1) / 2, (v0 + v1) / 2), w = u1 - u0, d = v1 - v0;
  const y = P.s.ground(C.x, C.z);
  P.put('terrace', C, w, d, (k) => {
    k.cbox(BRICK, 0, -0.6, 0, w, H + 0.6, d, 0.015);
    k.cbox(LIME, 0, H, 0, w + 0.08, 0.08, d + 0.08, 0.015);
    k.box(PAVERS, -w / 2 + 0.25, H + 0.08, -d / 2 + 0.05, w / 2 - 0.25, H + 0.09, d / 2 - 0.25, 0, 'blrfk');
    const e = 0.14, top = H + 0.08;
    for (const s of [-1, 1]) k.at(s * (w / 2 - e), 0, 0, -Math.PI / 2 * s, () => railing(k, d - 2 * e, { y: top }));
    k.at(-1.0, 0, d / 2 - e, 0, () => railing(k, w - 2 - 2 * e, { y: top }));
    for (let i = 0; i < 3; i++) k.cbox(LIME, w / 2 - 1.0, -0.5, d / 2 + 0.17 + i * 0.34, 1.7, 0.5 + (top * (3 - i)) / 4, 0.35, 0.015);
    for (const s of [-1, 1]) { k.rod(IRON, [w / 2 - 1.0 + s * 0.85, top + 0.92, d / 2 - e], [w / 2 - 1.0 + s * 0.85, 1.0, d / 2 + 1.0], 0.025, 6); k.rod(IRON, [w / 2 - 1.0 + s * 0.85, 0, d / 2 + 1.0], [w / 2 - 1.0 + s * 0.85, 1.0, d / 2 + 1.0], 0.025, 6); }
    for (const [x, z] of [[-1.4, -1.6], [1.2, 0.2], [-1.3, 2.2]]) k.at(x, top, z, x, () => tableSet(k, { chairs: 3, top: CEDAR }));
  }, { y, clear: { prop: 0.2 }, h: H + 0.9 });
  const posts: XZ[] = [F.at(u0 + 0.3, v1 + 1.5), F.at(u1 + 0.1, v1 + 2.4), F.at(u0 + 1.5, 0.0), F.at(u1 - 0.6, 0.0)];
  strung(P, posts, [[0, 3], [1, 2], [1, 3]], { h: 3.9, wall: [2, 3], every: 3, clear: { prop: 0.2, buildings: true } });
}

export function theatreForecourt(P: Planner) {
  const F = new Frame(-1561.1, -1074.2, 0), y0 = P.s.ground(F.x, F.z - 2.5), H = P.rel(F, y0), D = 4.75;
  const g: V3[][] = [];
  for (let i = 0; i <= 12; i++) {
    const row: V3[] = [];
    for (let j = 5; j >= 0; j--) { const t = j / 5, u = (-1 + i / 6) * (5.5 + 2.5 * t * t), v = -t * D; row.push([u, H(u, Math.min(v, -0.4)) + 0.035, v]); }
    g.push(row);
  }
  P.s.put({ kind: 'paving', x: F.x, z: F.z - 0.01, y: y0, footing: 'free', r: 5, draw: (k) => {
    k.grime = 0.05; k.grid(PAVERS, g);
    const edge = g.map((r) => r[0]);
    for (let i = 1; i < edge.length; i++) { const a = edge[i - 1], b = edge[i]; k.face(shade(LIME, 0.9), [[a[0], a[1] + 0.012, a[2]], [b[0], b[1] + 0.012, b[2]], [b[0], b[1] + 0.012, b[2] + 0.25], [a[0], a[1] + 0.012, a[2] + 0.25]], { toward: [0, 1, 0] }); }
    for (const e of [g[0], g[12]]) for (let j = 1; j < e.length; j++) { const a = e[j - 1], b = e[j], s = e === g[0] ? 0.25 : -0.25; k.face(shade(LIME, 0.9), [[a[0], a[1] + 0.014, a[2]], [b[0], b[1] + 0.014, b[2]], [b[0] + s, b[1] + 0.014, b[2]], [a[0] + s, a[1] + 0.014, a[2]]], { toward: [0, 1, 0] }); }
  } });
  const c = { door: 0.3, road: 0.2, prop: 0.4 };
  for (const u of [-5.4, -1.8, 1.8, 5.4]) P.put('bollard', F.sub(u, -4.05), 0.25, 0.25, (k) => bollard(k), { clear: { ...c, door: -4.1 }, h: 0.95, r: 0.12 });
  for (const u of [-8.4, 8.6]) P.put('urn', F.sub(u, -4.0), 0.9, 0.9, (k) => pot(k, 0.42, 0.8, LIME, 'bloom', u < 0 ? 2 : 0, 'urn'), { clear: { ...c, door: 1 }, seek: 1.5, h: 0.8 });
  P.put('bike-hoops', F.sub(11.5, -3.9, HALF), 3.0, 1.2, (k) => bikeHoops(k, 4), { clear: { ...c, door: 1 }, seek: 3, h: 0.9 });
}

export function sailPatio(P: Planner) {
  const F = new Frame(-1166, -1429.6, 0), D = 8.5, c = { prop: 0.3, door: 1.0 };
  P.hold(F.sub(14, -2.2), 15, 4.6);
  P.pave('patio-paving', F, -16.5, -D, 19, -0.05, PAVERS, 0.04, STONE_DARK);
  const mast = (u: number, v: number, h: number): V3 | null => {
    const it = P.put('sail-mast', F.sub(u, v), 0.3, 0.3, (k: Kit) => {
      k.lathe(IRON, 0, 0, 0, [[0.2, -0.3], [0.2, 0.05], [0.09, 0.1], [0.08, h], [0, h + 0.03]], 10);
      k.detail(() => k.cyl(ALU, 0, h - 0.25, 0, 0.11, 0.06, { seg: 8 }));
    }, { clear: c, seek: 1, h: 2.5 });
    return it && [it.x, it.y + h - 0.22, it.z];
  };
  const inset = (a: V3, cs: V3[], f = 0.07): V3 => { const m = cs.reduce((s, p) => [s[0] + p[0] / cs.length, s[1] + p[1] / cs.length, s[2] + p[2] / cs.length], [0, 0, 0]); return [a[0] + (m[0] - a[0]) * f, a[1] + (m[1] - a[1]) * f, a[2] + (m[2] - a[2]) * f]; };
  const cover = (cs: (V3 | null)[], color: number) => {
    if (cs.some((q) => !q)) return;
    const all = cs as V3[];
    P.span('sail', all, (k, p) => { const inner = p.map((q) => inset(q, p)); sail(k, inner, color); k.detail(() => p.forEach((q, i) => k.rod(ALU, q, inner[i], 0.012, 4))); });
  };
  const a = mast(-14.5, -7.8, 3.4), b = mast(-15, -1.4, 5.2), m1 = mast(-5, -7.9, 5.0), m2 = mast(-4, -1.3, 3.6), e1 = mast(5.5, -7.8, 3.4), e2 = mast(6, -1.3, 5.2);
  cover([a, b, m2, m1], 0x8c9094);
  cover([m1, m2, e2, e1], 0xb8b6ae);
  const f1 = mast(9, -5.4, 3.8), f2 = mast(17.5, -5.2, 4.3), f3 = mast(14, -8.1, 3.9);
  cover([f1, f2, f3], 0x8c9094);
  for (const [u0, u1] of [[-14, -9.5], [-0.5, 5], [9, 13]]) P.run('slat-screen', F.at(u0, -D + 0.3), F.at(u1, -D + 0.3), 2.7, 0.2, (k, len) => railing(k, len, { h: 1.1, style: 'slat' }), { clear: c, h: 1.1 });
  for (const [u, v] of [[-13, -4.5], [-9.2, -5.8], [0.5, -4.0], [3.6, -5.6], [12, -6.6]]) P.put('cafe-table', F.sub(u, v, u), 1.7, 1.7, (k) => tableSet(k, { chairs: 4, square: true, seat: CEDAR }), { clear: c, seek: 1, collide: SEAT });
  for (const [u, v] of [[-15.6, -5.5], [-15.6, -7.2], [18.2, -7.6]]) P.put('conifer', F.sub(u, v), 0.7, 0.7, (k) => conifer(k, 0, -0.05, 0, 2.4, 0.55), { clear: c, seek: 0.5, h: 1.5 });
  P.run('curb-planting', F.at(-14, -D - 1.2), F.at(16, -D - 1.2), 4.3, 0.8, (k, len, i) => {
    for (let x = -len / 2 + 0.3, j = 0; x < len / 2; x += k.near ? 0.6 : 1.2, j++) {
      if (j % 3) grass(k, x, 0, (k.rng() - 0.5) * 0.3, 0.7 + k.rng() * 0.3, { color: 0x5a8a3c });
      else flowers(k, x, -0.03, -0.1, 0.34, i % 2 ? 0xf0c22e : 0x7a5ccc);
    }
  }, { clear: c, h: 0, fill: 0.75 });
}
