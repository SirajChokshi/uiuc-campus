import type { XZ } from '../../../core/data.ts';
import { Edge, mat, rect, sides, tint, type Kit, type Mat, type Side } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { bays, glassDoor, glazing, pane } from './_util.ts';

const brick = mat('brick', 0x8c5444);
const lime = mat('stone', 0xd2c8b4, { r: 0.8 });
const limeT = mat('plain', 0xd2c8b4);
const core = mat('metal', 0x6c7177, { r: 0.55, m: 0.3 });
const darkM = mat('plain', 0x383c40, { r: 0.5, m: 0.3 });
const mid = mat('plain', 0x44484c, { r: 0.5, m: 0.3 });
const cope = mat('plain', 0x8c9094, { r: 0.5, m: 0.3 });
const glass = mat('glass', 0x40505a, { r: 0.14, m: 0.4 });
const alu = mat('plain', 0xb8bcbe, { r: 0.4, m: 0.4 });
const roofW = mat('concrete', 0xc4c4c0);
const lawn = mat('grass', 0x6c8a44);
const pave = mat('concrete', 0xc6c3bb);

const FL = [0, 4.8, 9.5, 14, 18.5], POD = 9.5, TOP = 18.5, PENT = 23.1;

function win(k: Kit, u: number, f: number, w = 1.3, h = 2.4) {
  const y = FL[f] + 1.1;
  k.panel(pane(k, glass, 0.45), u - w / 2, y, u + w / 2, y + h, 0.06);
  if (k.lo) return;
  k.relief(cope, u - w / 2, y - 0.08, u + w / 2, y, 0.14);
  if (k.hi) { k.relief(tint(brick, 0.75), u - w / 2 - 0.12, y, u - w / 2, y + h, 0.14); k.relief(tint(brick, 0.75), u + w / 2, y, u + w / 2 + 0.12, y + h, 0.14); k.relief(tint(brick, 0.75), u - w / 2 - 0.12, y + h, u + w / 2 + 0.12, y + h + 0.12, 0.14); }
}

function strips(k: Kit, e: Edge, n: number, f0: number, f1: number, u0 = 0.8, u1 = e.len - 0.8) {
  k.on(e, () => {
    for (const u of bays(u0, u1, n)) {
      k.panel(darkM, u - 0.75, FL[f0] + 0.8, u + 0.75, FL[f1] - 0.7, 0.04);
      for (let f = f0; f < f1; f++) k.panel(pane(k, glass, 0.45), u - 0.65, FL[f] + 1, u + 0.65, FL[f] + 3.7, 0.07);
      if (k.hi) for (const s of [-1, 1]) k.relief(darkM, u + s * 0.75 - 0.06, FL[f0] + 0.8, u + s * 0.75 + 0.06, FL[f1] - 0.7, 0.18);
    }
  });
}
function grid(k: Kit, e: Edge, f0: number, f1: number, keep: (i: number, f: number, n: number) => boolean = () => true, bay = 3.4) {
  const n = Math.max(1, Math.floor((e.len - 1.5) / bay));
  k.on(e, () => bays(0.75, e.len - 0.75, n).forEach((u, i) => { for (let f = f0; f < f1; f++) if (keep(i, f, n)) win(k, u, f); }));
}

function block(k: Kit, m: Mat, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, top: Mat = roofW): Record<Side, Edge> {
  const r = rect(x0, z0, x1, z1);
  k.prism(m, r, y0 || -3, y1, top, y0 > 0);
  k.band(cope, r, y1 - 0.2, y1 + 0.05, 0.06);
  if (!y0 && m === brick) k.band(limeT, r, -1, 0.6, 0.06);
  k.solid(x0, y0 || -3, z0, x1, y1, z1);
  return sides(x0, z0, x1, z1);
}

function entrance(k: Kit, e: Edge, u: number, w: number, canopy: Mat | null, label?: string) {
  if (k.lo) return;
  k.on(e, () => {
    glassDoor(k, u, 0, w, 2.7, alu, glass, 0.16);
    if (canopy) {
      k.box(canopy, u - w / 2 - 1.2, 3.6, 0, u + w / 2 + 1.2, 4.6, 2.6, 'n');
      for (const s of [-1, 1]) k.box(canopy, u + s * (w / 2 + 1.2) - 0.2, 0, 2.2, u + s * (w / 2 + 1.2) + 0.2, 3.6, 2.6, 'bt');
      if (label) k.sign({ text: label, fg: 0xc9cdd0, bg: null, font: 'sans' }, u, 4.1, w, 0.45, 2.63);
    }
    k.light([u, 3.4, 1.5]);
  });
}

export default {
  key: 'south_quad_wymer_hall',
  name: 'Steven S. Wymer Hall',
  ids: ['osm:way/1264844582'],
  match: /(?!)/,
  ref: [-415.6, 399.7, -374.4, 480.9],
  height: 18.5,
  ownCollision: true,
  view: [0.7, 0.7],
  doors: [{ at: [-400, 417], main: true }],
  build(k, s) {
    const C = block(k, core, -412, 418, -382, 442, 0, PENT);
    strips(k, C.N, 5, 2, 4, 7, 21.8);
    strips(k, C.S, 6, 2, 4, 10.2, 23.8);
    glazing(k, C.N, 0, FL[2], { glass, frame: alu, u0: 11.5, u1: 20.5, bay: 1.3, row: 3.1, d: 0.1, lit: 0.9 });
    entrance(k, C.N, 17.5, 4, darkM, 'STEVEN S. WYMER HALL');
    k.hvac(-390, PENT, 425, 6, 4, 2);
    if (k.mid) for (let i = 0; i < 4; i++) k.cyl(cope, -405 + (i % 2) * 4, PENT, 430 + (i >> 1) * 5, 0.4, 1.6, 8);
    grid(k, C.W.sub(16, 24), 2, 4);
    const L1 = block(k, lime, -393.5, 407, -388, 418, 0, 10);
    block(k, lime, -404.6, 414, -402.5, 418, 0, 10);
    if (!k.lo) k.on(L1.W, () => k.sign({ text: 'GIES COLLEGE OF BUSINESS', fg: 0xd5d2c8, bg: 0x2c2f31, font: 'sans' }, 4, 3.3, 4.2, 0.65, 0.06));

    const NW = block(k, brick, -415.6, 412.3, -404.5, 434, 0, TOP);
    strips(k, NW.N, 3, 0, 4); grid(k, NW.W, 0, 4); grid(k, NW.S.sub(7.5, 11.1), 2, 4, () => true, 3);
    const E = block(k, brick, -388, 399.8, -374.6, 450, 0, TOP);
    strips(k, E.N, 3, 0, 4);
    grid(k, E.E, 0, 4, (i, f, n) => f >= 2 || (f === 1 && i < n * 0.5) || (f === 0 && (i === 2 || i === 10)), 3.6);
    grid(k, E.W.sub(E.W.len - 18, E.W.len), 2, 4); grid(k, E.W.sub(0, 8), 2, 4, () => true, 3.2);
    const O = block(k, brick, -388, 449.9, -374.7, 456.5, POD, TOP);
    strips(k, O.S, 3, 2, 4); grid(k, O.E, 2, 4, () => true, 3.2); grid(k, O.W, 2, 4, () => true, 3.2);
    if (!k.lo) k.on(E.E, () => k.panel(darkM, E.E.u(-374.6, 428) - 0.6, 0, E.E.u(-374.6, 428) + 0.6, 2.6, 0.08));
    block(k, darkM, -388.5, 441.9, -378.5, 456.5, 0, POD, lawn);
    const EE = new Edge([-378.5, 456.5], [-378.5, 450]);
    glazing(k, EE, 0, POD, { glass, frame: alu, bay: 1.6, row: 3.1, d: 0.05, lit: 0.9 });
    entrance(k, EE, 3.25, 4.6, null);

    block(k, brick, -414.7, 434, -388, 472, 0, POD - 0.02, lawn);
    block(k, brick, -414.72, 471.9, -401.5, 476.8, 0, POD, lawn);
    strips(k, new Edge([-414.7, 476.8], [-401.5, 476.8]), 4, 0, 2);
    grid(k, new Edge([-414.72, 434], [-414.72, 476.8]), 0, 2);
    block(k, darkM, -401.5, 471.9, -392, 475.5, 0, POD - 0.02, lawn);
    const SE = new Edge([-401.5, 475.5], [-393.5, 475.5]);
    glazing(k, SE, 0, POD, { glass, frame: alu, bay: 1.6, row: 3.1, d: 0.05, lit: 0.9 });
    entrance(k, SE, 4.4, 3.8, darkM);
    const SW = block(k, brick, -413, 441.9, -402, 463, POD, TOP);
    strips(k, SW.S, 3, 2, 4); grid(k, SW.E, 2, 4, () => true, 3.2); grid(k, SW.W, 2, 4, () => true, 3.2);

    const n = k.pick(10, 10, 6), arc: XZ[] = [];
    const cx = -385.2, cz = 469.5, rx = 10.2, rz = 11.4;
    for (let i = 0; i <= n; i++) { const a = (2.55 * i) / n; arc.push([cx + rx * Math.cos(a), cz + rz * Math.sin(a)]); }
    const front: XZ[] = [[-375, 456.5], [-375, 462.5], ...arc];
    const D: XZ[] = [...front, [-396, 462], [-392, 456.5]];
    k.prism(lime, D, -3, POD, pave);
    k.solidPrism(D, -3, POD);
    for (let i = 0; i < front.length - 1; i++) {
      const e = new Edge(front[i + 1], front[i]), m = e.len / 2;
      k.on(e, () => {
        k.panel(mid, 0, FL[1], e.len, POD, 0.03);
        k.relief(limeT, -0.2, FL[1], 0.7, POD + 0.6, 0.14);
        k.panel(pane(k, glass), m - 0.45, FL[1] + 1, m + 1.05, FL[1] + 3.1, 0.06);
        if (i % 2 === 0) k.panel(darkM, 0.05, 0.8, 0.55, 3.8, 0.05);
        if (!k.lo) k.box(darkM, -0.08, POD - 0.5, -0.35, e.len + 0.08, POD + 0.8, 0.12, 'b');
        if (k.hi) k.panel(tint(limeT, 0.8), 0, 2.3, e.len, 2.38, 0.04);
      });
    }

    if (!k.lo) {
      k.cap(pave, rect(-399, 456, -386, 475.4), POD + 0.01);
      k.cap(pave, rect(-397.5, 442, -395.5, 457), POD + 0.01);
      k.cap(pave, rect(-397.5, 458, -386, 460), POD + 0.01);
      k.box(darkM, -401, POD, 448.5, -391, POD + 0.5, 455);
      for (let i = 0; i < 4; i++) k.box({ ...glass, glow: 0.5 }, -400 + i * 2.2, POD + 0.5, 450, -398.4 + i * 2.2, POD + 0.7, 453.5);
      for (const e of [new Edge([-414.7, 434], [-414.7, 471.9]), new Edge([-414.72, 476.8], [-401.5, 476.8]), new Edge([-414.72, 471.9], [-414.72, 476.8])]) k.on(e, () => k.box(brick, 0, POD - 0.05, -0.35, e.len, POD + 0.9, 0, 'b', darkM));
      if (k.hi) {
        for (const [x, z] of [[-408, 468], [-404, 474.5], [-383, 459]]) k.box(darkM, x - 2, POD, z - 0.6, x + 2, POD + 0.5, z + 0.6, 'b', lawn);
        const sail = mat('plain', 0xf0efea, { r: 0.7 });
        for (const [x, z] of [[-392, 462], [-388.2, 462], [-384.4, 462], [-393, 466], [-389.2, 466], [-385.4, 466], [-389.5, 470], [-385.7, 470], [-381.9, 467.5]].map(([a, c]) => [a, c + 1.5])) {
          k.cbox(alu, x - 1.6, POD, z - 1.6, 0.12, 3.2, 0.12, 'bt');
          k.quad2(sail, [x - 1.6, POD + 3.2, z - 1.6], [x + 1.6, POD + 2.8, z - 1.6], [x + 1.6, POD + 3.2, z + 1.6], [x - 1.6, POD + 2.8, z + 1.6]);
        }
      }
    }
    for (const d of s.doors) d.done = true;
  },
} satisfies Model;
