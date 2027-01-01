import { Edge, mat, tint, type Kit, type P2 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { gableEnd, lite, roofAt, roofX } from './_util.ts';

const brick = mat('brick', 0x624c40);
const siding = mat('plain', 0xc9c1b2, { r: 0.7 });
const lap = tint(siding, 0.86);
const shaded = tint(siding, 0.86);
const shingle = mat('slate', 0x8a5e4e, { r: 0.9 });
const rib = mat('plain', 0x8d776a, { r: 0.8 });
const soffit = mat('plain', 0xcfcabe);
const slab = mat('concrete', 0xa8a49c);
const fascia = mat('plain', 0x4a3c34, { r: 0.6 });
const iron = mat('plain', 0x2b2927, { r: 0.5, m: 0.4 });
const ironFar = mat('plain', 0x6e6a64, { r: 0.7 });
const door = mat('plain', 0x3a302a, { r: 0.6 });
const frame = mat('plain', 0xe8e6df, { r: 0.5 });
const glass = mat('glass', 0x3e474c, { r: 0.15, m: 0.35 });
const recess = mat('plain', 0x4a4640);
const well = mat('plain', 0x24221f);

const X0 = -961.1, X1 = -901.7, BW = (X1 - X0) / 15, FL = 3;
const S = 366.2, G = 364.7, W = 361.9;
const x = (i: number) => X0 + i * BW;
const STAIRS = [1, 13];

const tall: P2[] = [[S + 0.45, 12.15], [358.6, 16.4], [355.5, 14.2]];
const low: P2[] = [[S + 0.45, 12.15], [362.6, 14.4], [355.5, 10.9]];

function railing(k: Kit, a: number, b: number, y: number, z: number, h = 1.05) {
  if (k.lo) { k.panel(ironFar, a, y, b, y + h, z); return; }
  k.box(iron, a, y + h - 0.05, z - 0.03, b, y + h, z + 0.03, k.hi ? '' : 'bew');
  k.panel(iron, a, y + 0.1, b, y + 0.14, z);
  const n = Math.round((b - a) / k.pick(0.16, 0.6, 1)), t = k.pick(0.012, 0.045, 0.05);
  for (let i = 0; i < n; i++) { const u = a + ((i + 0.5) * (b - a)) / n; k.panel(iron, u - t, y + 0.12, u + t, y + h, z); }
}

function laps(k: Kit, a: number, b: number, y0: number, y1: number) {
  if (k.hi) for (let y = y0 + 0.3; y < y1; y += 0.36) k.panel(lap, a, y, b, y + 0.025, 0.008);
}

function unit(k: Kit, c: number, y: number, flip: number) {
  const d = c + flip * 0.95;
  lite(k, glass, frame, c - flip * 0.7, y + 0.95, 1.5, 1.15, 2, 1, 0.45);
  k.panel(tint(door, 0.9 + k.rnd() * 0.3), d - 0.45, y, d + 0.45, y + 2.05, 0.04);
  if (k.hi) { k.panel(frame, d - 0.52, y + 2.05, d + 0.52, y + 2.12, 0.03); }
}

function entry(k: Kit, c: number, z: number) {
  const a = c - 0.85, b = c + 0.85, y = 0.06, top = 2.3, trim = mat('plain', 0x8f9294, { r: 0.5 });
  k.panel(mat('glass', 0x5a6a74, { glow: 1 }), a, y, b, top, z + 0.03);
  for (const u of [a, c, b]) k.box(trim, u - 0.05, y, z, u + 0.05, top, z + 0.1, 'bn');
  k.box(trim, a - 0.05, top - 0.05, z, b + 0.05, top + 0.08, z + 0.1, 'n');
  k.box(trim, a, y, z, b, y + 0.2, z + 0.08, 'bnew');
  if (k.hi) for (const u of [c - 0.42, c + 0.42]) k.box(trim, u - 0.3, y + 1, z + 0.03, u + 0.3, y + 1.06, z + 0.12, 'n');
  k.box(mat('plain', 0xfff0d0, { glow: 3 }), c - 0.2, top + 0.2, z, c + 0.2, top + 0.3, z + 0.08, 'nt');
}

function stair(k: Kit, a: number, b: number) {
  const depth = G - W, m = (a + b) / 2;
  if (k.mid) k.box(slab, a, -1, -depth, b, 0.06, -0.1, 'bnew');
  for (let f = 0; f < 4; f++) {
    const y = f * FL;
    k.panel(f || k.lo ? well : tint(shaded, 0.8), a, y, b, y + FL, -depth + 0.01);
    if (k.lo) continue;
    if (f === 3) break;
    if (f === 0) continue;
    const L = -depth + 0.8;
    k.box(slab, a, y + 1.35, -depth, b, y + 1.5, L, 'wne');
    k.beam(slab, [a + 1, y, 0], [a + 1, y + 1.45, L], 1.7, 0.16);
    k.beam(slab, [b - 1, y + 1.45, L], [b - 1, y + 2.95, 0], 1.7, 0.16);
    if (k.hi) {
      k.beam(iron, [m - 0.1, y + 1, 0], [m - 0.1, y + 2.45, L], 0.04);
      k.beam(iron, [m + 0.1, y + 2.45, L], [m + 0.1, y + 3.95, 0], 0.04);
    }
  }
  for (const [u, s] of [[a, 1], [b, -1]]) k.polyTo(recess, [[u, -1, -depth], [u, -1, 0], [u, 12.2, 0], [u, 12.2, -depth]], [s, 0, 0]);
}

function section(k: Kit, x0: number, x1: number, prof: P2[], ends: [number, number], rear: number) {
  const over = 0.2;
  roofX(k, shingle, fascia, x0 - ends[0] * over, x1 + ends[1] * over, prof, 0.22);
  k.polyTo(soffit, [[x0, roofAt(prof, G) - 0.25, G], [x1, roofAt(prof, G) - 0.25, G], [x1, roofAt(prof, S + 0.4) - 0.25, S + 0.4], [x0, roofAt(prof, S + 0.4) - 0.25, S + 0.4]], [0, -1, 0]);
  const back = new Edge([x1, 355.8], [x0, 355.8]);
  k.wall(rear > 11 ? brick : shaded, back, -3, rear);
  k.on(back, () => {
    const n = Math.round(back.len / BW);
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * BW;
      if (k.mid && rear > 11) k.panel(shaded, c - 1.1, -0.5, c + 1.1, 3 * FL + 2.6, 0.02);
      if (k.lo) { k.panel(glass, c - 0.6, 1.2, c + 0.6, 8, 0.08); continue; }
      for (let f = 0; f < (rear > 11 ? 4 : 3); f++) lite(k, glass, frame, c, f * FL + 1, 1.5, 1.2, 2, 1, 0.4);
    }
  });
  if (k.mid) for (let u = x0 + 2 * BW; u < x1 - 0.5; u += 2 * BW) roofX(k, rib, tint(rib, 0.8), u - 0.15, u + 0.15, [[prof[0][0] - 0.8, roofAt(prof, prof[0][0] - 0.8) + 0.25], [prof[1][0], prof[1][1] + 0.25], [prof[2][0] + 0.4, roofAt(prof, prof[2][0] + 0.4) + 0.25]], 0.3);
}

const model: Model = {
  key: 'residence_halls_gregory_102',
  name: '102 E. Gregory',
  ids: ['osm:way/235244492'],
  match: /(?!)/,
  ref: [-961.1, 355.7, -901.7, 366.3],
  height: 12,
  ownCollision: true,
  view: [0.4, 0.9],
  doors: [{ at: [x(1.5), 366.6], main: true }],
  build(k, s) {
    const under = (p: P2[]): P2[] => p.map(([z, y]) => [z, y - 0.1]);
    section(k, X0, x(6), tall, [1, 0], roofAt(tall, 355.8));
    section(k, x(6), x(10), low, [0, 0], roofAt(low, 355.8));
    section(k, x(10), X1, tall, [0, 1], roofAt(tall, 355.8));
    gableEnd(k, brick, X0, -1, 355.8, 365.3, -3, under(tall));
    gableEnd(k, brick, X1, 1, 355.8, 365.3, -3, under(tall));
    gableEnd(k, brick, x(6), 1, 355.8, S + 0.3, 10, under(tall));
    gableEnd(k, brick, x(10), -1, 355.8, S + 0.3, 10, under(tall));
    k.solid(X0, -3, 355.8, X1, 12.2, G);
    k.solid(X0, -3, G, x(1), 12.2, 365.3); k.solid(x(14), -3, G, X1, 12.2, 365.3);

    k.on(new Edge([X1, 365.3], [X1, 355.8]), () => {
      k.panel(siding, 6.2, 0.6, 7.3, 13.2, k.lo ? 0.1 : 0.02);
      for (let f = 0; f < 4; f++) lite(k, glass, frame, 6.75, f * FL + 1 + (f === 3 ? 0.4 : 0), 0.9, 1.1, 1, 2, 0.3, k.lo ? 0.14 : 0.04);
    });

    for (const i of [0, 14]) {
      const e = new Edge([x(i), 365.3], [x(i + 1), 365.3]);
      k.wall(siding, e, -3, roofAt(tall, 365.3) - 0.1);
      k.on(e, () => { laps(k, 0, BW, 0, 12.6); for (let f = 0; f < 4; f++) lite(k, glass, frame, BW / 2, f * FL + 1, 1.6, 1.25, 2, 2, 0.45); });
      const [u, sg] = i ? [x(14), -1] : [x(1), 1];
      gableEnd(k, shaded, u, sg, G, 365.3, -3, under(tall));
    }

    const e = new Edge([X0, G], [X1, G]), D = S - G;
    k.on(e, () => {
      const a = BW, b = 14 * BW;
      k.panel(shaded, 2 * BW, -2, 13 * BW, 13.2, 0);
      laps(k, 2 * BW, 13 * BW, 0, 13);
      k.box(slab, a, -1, -0.1, b, 0.06, D, 'bn');
      for (let f = 0; f < 4; f++) {
        const y = f ? f * FL : 0.06;
        for (let i = 2; i < 13; i++) unit(k, (i + 0.5) * BW, y, i % 2 ? 1 : -1);
        if (f) {
          k.box(fascia, a, y - 0.25, 0, b, y, D, 'n', slab);
          railing(k, a, b, y, D - 0.05);
        } else if (k.mid) for (const [p, q] of [[a, 1.5 * BW - 1], [1.5 * BW + 1, 13.5 * BW - 1], [13.5 * BW + 1, b]]) railing(k, p, q, y, D - 0.05);
      }
      const top = roofAt(tall, S);
      for (let i = 1; i <= 14; i++) {
        const u = Math.min(Math.max(i * BW, a + 0.1), b - 0.1);
        if (k.lo) { if (i % 2) k.panel(iron, u - 0.12, 0, u + 0.12, top, D + 0.08); continue; }
        k.box(iron, u - 0.07, 0, D - 0.12, u + 0.07, top, D + 0.02, 'bt');
        if (k.hi && i < 14) k.box(iron, u - 0.06, 12.05, 0, u + 0.06, 12.25, D, 'ns');
      }
      k.polyTo(recess, [[a, 12.2, W - G], [b, 12.2, W - G], [b, 12.2, 0], [a, 12.2, 0]], [0, -1, 0]);
      for (const i of STAIRS) {
        const c = (i + 0.5) * BW;
        stair(k, i * BW + 0.01, (i + 1) * BW - 0.01);
        k.panel(shaded, i * BW, 12, (i + 1) * BW, 13.2, 0);
        if (k.mid) {
          entry(k, c, W - G + 0.01);
          k.light([c, 2.4, 1.2], 0xffd8a8, 0.8, 10);
        }
      }
      for (let i = 3; i < 13; i += 3) k.light([(i + 0.5) * BW, 2.5, 1], 0xffd8a8, 0.6, 9);
    });
    for (const d of s.doors) d.done = true;
  },
};
export default model;
