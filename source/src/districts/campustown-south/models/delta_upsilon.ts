import { mat, rect, sides, type Edge, type Kit, type Mat, type V3, type WinOpts } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0x8f6457);
const brickD = mat('brick', 0x7a544a);
const stucco = mat('plain', 0xe4dfd4, { r: 0.9 });
const timber = mat('plain', 0x3a2f2a, { r: 0.8 });
const stone = mat('plain', 0xcbbfae);
const roof = mat('slate', 0x50545a);
const deck = mat('concrete', 0xdcdcd8);
const glass = mat('glass', 0x343c44);
const frame = mat('plain', 0x77736e, { r: 0.5 });
const oak = mat('wood', 0x6a4630);
const dark = mat('plain', 0x241c18);

const EAVE = 6.6, TOP = 12.5, FLOOR = 3.4, DOOR = -567.4;
const casement: WinOpts = { w: 1.1, h: 1.6, frame, glass, trim: stone, cols: 2, rows: 3, lit: 0.45 };

function strip(k: Kit, x0: number, y0: number, x1: number, y1: number) {
  if (k.hi) k.relief(timber, x0, y0, x1, y1, 0.05); else if (k.mid) k.panel(timber, x0, y0, x1, y1, 0.03);
}

function bank(k: Kit, u: number, y: number, n: number, h = 1.5) {
  const o = { ...casement, w: n * 0.75, h, cols: n, trim: timber };
  k.at(0, 0, 0.05, 0, () => k.win(u, y, o));
}

function studded(k: Kit, u0: number, u1: number, y0: number, y1: number, banks: [number, number][]) {
  strip(k, u0, y0, u1, y0 + 0.25);
  strip(k, u0, y1 - 0.2, u1, y1);
  strip(k, u0, y0 + 0.8, u1, y0 + 0.95);
  const n = Math.max(2, Math.round((u1 - u0 - 0.16) / 0.62)), w = (u1 - u0 - 0.16) / n;
  for (let i = 0; i <= n; i++) {
    const u = u0 + 0.08 + i * w;
    strip(k, u - 0.07, y0 + 0.2, u + 0.07, y0 + 0.85);
    if (!banks.some(([c, m]) => Math.abs(c - u) < m * 0.375 + 0.12)) strip(k, u - 0.07, y0 + 0.9, u + 0.07, y1 - 0.15);
  }
  for (const [c, m] of banks) bank(k, c, y0 + 0.98, m, Math.min(1.45, y1 - y0 - 1.4));
}

function arcade(k: Kit, a: number, b: number, n: number) {
  const w = (b - a) / n, holes = Array.from({ length: n }, (_, i): [number, number, number] => [a + w * (i + 0.5), w - 0.6, 2.75]);
  k.at(0, 0, -0.4, 0, () => { k.box(dark, a, FLOOR - 0.3, 0, b, FLOOR, 0.4, 't'); k.arcade(stone, a, b, 0.15, FLOOR - 0.3, holes, 0.4, 0.55); });
}

function timberGable(k: Kit, e: Edge, y: number, h: number, n = 1) {
  const c = e.len / 2, slope = h / c;
  k.on(e, () => {
    strip(k, 0, y - 0.05, e.len, y + 0.2);
    for (let d = -c + 0.55; d < c - 0.5; d += 0.55) {
      if (n && Math.abs(d) < n * 0.375 + 0.15) continue;
      strip(k, c + d - 0.07, y + 0.2, c + d + 0.07, y + h - Math.abs(d + Math.sign(d) * 0.07) * slope);
    }
    if (n) {
      bank(k, c, y + 0.3, n, 1.2);
      const t = c * (1 - 1.75 / h);
      if (k.mid) strip(k, c - t, y + 1.6, c + t, y + 1.75);
      strip(k, c - 0.07, y + 1.75, c + 0.07, y + h - 0.2);
    }
    if (k.mid) for (const s of [-1, 1]) k.beam(timber, [c + s * (c + 0.3), y - 0.3 * slope - 0.1, 0.3], [c, y + h - 0.12, 0.3], 0.1, 0.28);
  });
}

function cropped(k: Kit, x0: number, z0: number, x1: number, z1: number, insets: [number, number, number, number]) {
  const [w, n, e, s] = insets, o = 0.35;
  const lo = (i: number) => EAVE - (o * (TOP - EAVE)) / i;
  const A: V3 = [x0 - o, lo(w), z1 + o], B: V3 = [x1 + o, lo(e), z1 + o], C: V3 = [x1 + o, lo(e), z0 - o], D: V3 = [x0 - o, lo(w), z0 - o];
  const a: V3 = [x0 + w, TOP, z1 - s], b: V3 = [x1 - e, TOP, z1 - s], c: V3 = [x1 - e, TOP, z0 + n], d: V3 = [x0 + w, TOP, z0 + n];
  for (const q of [[A, B, b, a], [B, C, c, b], [C, D, d, c], [D, A, a, d]] as V3[][]) k.poly(roof, q);
  if (k.mid) for (const q of [[A, B, b, a], [B, C, c, b], [C, D, d, c], [D, A, a, d]] as V3[][]) k.poly(timber, [...q].reverse());
  k.quad(deck, a, b, c, d);
}

function mass(k: Kit, m: Mat, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, top?: Mat) {
  k.box(m, x0, y0, z0, x1, y1, z1, y0 < 0 ? (top ? 'b' : 'bt') : '', top);
  if (y0 < 0) k.solid(x0, -3, z0, x1, y1, z1);
  return sides(x0, z0, x1, z1);
}

function windows(k: Kit, e: Edge, us: number[], ys: number[], o: WinOpts = {}) {
  k.on(e, () => { for (const y of ys) for (const u of us) k.win(u, y, { ...casement, ...o }); });
}

function stack(k: Kit, x: number, z: number, w: number, d: number, y0: number, y1: number) {
  k.cbox(brick, x, y0, z, w, y1 - y0, d);
  if (!k.mid) return;
  for (const y of [y1 - 1.1, y1 - 0.25]) k.cbox(stone, x, y, z, w + 0.16, 0.18, d + 0.16, '');
  k.cap(roof, rect(x - w / 2 + 0.15, z - d / 2 + 0.12, x + w / 2 - 0.15, z + d / 2 - 0.12), y1 + 0.02);
}

function skylights(k: Kit, x: number, z: number, y: number, dir: number, slope: number) {
  if (!k.mid) return;
  const p = (dz: number, t: number): V3 => [x + dir * t, y + t * slope + 0.08, z + dz];
  for (const c of [-0.5, 0.5]) k.polyTo(glass, [p(c - 0.42, 0), p(c + 0.42, 0), p(c + 0.42, 0.9), p(c - 0.42, 0.9)], [0, 1, 0]);
}

export default {
  key: 'delta_upsilon',
  name: 'Delta Upsilon',
  ids: ['osm:way/899342484'],
  match: /(?!)/,
  ref: [-580.7, 186.1, -559.4, 210.2],
  height: TOP,
  ownCollision: true,
  view: [-0.4, 1],
  doors: [{ at: [DOOR, 207.8], main: true }],
  doorStyle: { w: 1.2, h: 2.3, trim: stone, leaf: oak },
  build(k, s) {
    const rows = [1.1, 4.3];
    const core = mass(k, brick, -580.5, 193.7, -559.6, 204.5, -3, EAVE);
    cropped(k, -580.5, 193.7, -559.6, 204.5, [2.2, 3.5, 2.2, 3.5]);
    const north = mass(k, brick, -573.6, 186.4, -562.8, 199, -3, EAVE - 0.01);
    cropped(k, -573.6, 186.4, -562.8, 200, [3.4, 1.2, 3.4, 0.8]);
    k.solid(-578.3, EAVE, 197.2, -561.8, TOP, 201);
    k.solid(-570.2, EAVE, 187.6, -566.2, TOP, 197.2);

    for (const [x0, x1, side] of [[-580.55, -577.5, 'W'], [-562.6, -559.55, 'E']] as const) {
      const e = core[side];
      for (const c of [196.5, 201.7]) {
        k.gable(roof, x0, c - 2.55, x1, c + 2.55, EAVE, 3.9, 'x', stucco, 0.3);
        timberGable(k, sides(x0, c - 2.55, x1, c + 2.55)[side], EAVE, 3.9, 2);
      }
      k.on(e, () => {
        k.panel(stucco, 0.2, FLOOR, e.len - 0.2, EAVE, 0.08);
        k.at(0, 0, 0.08, 0, () => studded(k, 0.2, e.len - 0.2, FLOOR, EAVE, [[2.8, 3], [8, 3]]));
      });
      windows(k, e, [1.6, 3.6, 7.2, 9.2], [1.1]);
    }

    windows(k, north.N, [2.6, 5.4, 8.2], rows);
    windows(k, north.E, [2, 5], rows);
    windows(k, north.W, [2.4, 5.2], [4.3]);
    windows(k, core.N, [2], rows);
    windows(k, core.S, [1.5], rows, { w: 1 });

    mass(k, brick, -580, 187, -573.6, 193.7, -3, 3.8, deck);

    const [wx0, wx1, wz1] = [-578.4, -572.6, 209.6];
    const back = mass(k, brick, wx0 + 0.1, 204.5, wx1, 206.4, -3, FLOOR);
    k.box(stone, wx0, -1, 206.4, wx1, 0.15, wz1);
    const wing = mass(k, stucco, wx0, 203.5, wx1, wz1, FLOOR, EAVE);
    k.solid(wx0, FLOOR, 203.5, wx1, EAVE, wz1);
    k.gable(roof, wx0, 200, wx1, wz1, EAVE, 4.4, 'z', stucco, 0.35);
    timberGable(k, wing.S, EAVE, 4.4, 1);
    k.on(wing.S, () => { studded(k, 0, 5.8, FLOOR, EAVE, [[2.9, 5]]); arcade(k, 0, 5.8, 1); });
    k.on(wing.W, () => { studded(k, 1, 6.1, FLOOR, EAVE, [[3.6, 3]]); arcade(k, 2.9, 5.7, 1); });
    k.on(wing.E, () => { studded(k, 0, 3.6, FLOOR, EAVE, [[1.7, 2]]); arcade(k, 0.4, 3.2, 1); });
    k.on(back.S, () => { k.win(1.6, 1.1, casement); k.panel(oak, 3.4, 0.15, 4.5, 2.4, 0.04); });

    const link = mass(k, brick, -575.5, 200, -571.6, 206, -3, FLOOR);
    k.box(stucco, -575.5, FLOOR, 201, -571.6, 9.7, 206, '', deck);
    k.on(link.S, () => { studded(k, 2.9, 3.9, 6.5, 9.7, []); k.at(0, 0, 0.06, 0, () => k.win(3.25, 1.1, { ...casement, w: 0.7 })); });

    k.box(brick, -572, -3, 205.6, -570.2, 9.4, 207.1);
    k.solid(-572, -3, 205.6, -570.2, 9.4, 207.1);
    stack(k, -571.1, 206.3, 1.4, 1.1, 9, 15);
    if (k.mid) for (const y of [3.6, 9.3]) k.box(stone, -572.07, y, 205.55, -570.13, y + 0.18, 207.17, '');
    if (k.hi) k.face(-571.1, 207.1, 0, 1, () => k.relief(stone, -0.3, 6.6, 0.3, 7.3, 0.05));

    const gx0 = -571.6, gx1 = -564.8, gc = (gx0 + gx1) / 2;
    mass(k, brick, gx0, 201, gx1, 206.4, -3, 7);
    k.gable(roof, gx0, 201, gx1, 206.4, 7, 5.2, 'z', brick, 0.15);
    k.face(gc, 206.4, 0, 1, () => k.win(-0.2, 8.2, { ...casement, w: 1.1, h: 2, head: 'arch' }));
    k.extrude(brick, [[gx1, -1], [-563.6, -1], [-563.6, 5.6], [gx1, 7]], 201, 205.4);
    k.polyTo(roof, [[gx1 - 0.3, 7.5, 202], [-563.4, 5.4, 202], [-563.4, 5.4, 205.6], [gx1 - 0.3, 7.5, 205.6]], [0, 1, 0]);
    k.solid(gx1, -3, 204, -563.6, 5.6, 205.4);
    const pc = DOOR, px0 = pc - 1.95, px1 = pc + 1.95;
    mass(k, brickD, px0, 205, px1, 207.8, -3, 3.8);
    k.gable(roof, px0, 205.5, px1, 207.8, 3.8, 3.6, 'z', brickD, 0.15);
    k.face(pc, 207.8, 0, 1, () => {
      k.win(0, 4.2, { ...casement, w: 0.75, h: 1.1 });
      k.extrude(stone, [[-1, 0.3], [1, 0.3], [1, 2.5], [0.72, 3], [0, 3.5], [-0.72, 3], [-1, 2.5]], 0, 0.04);
      k.extrude(oak, [[-0.62, 0.3], [0.62, 0.3], [0.62, 2.35], [0.42, 2.8], [0, 3.1], [-0.42, 2.8], [-0.62, 2.35]], 0.04, 0.08);
      if (k.hi) k.panel(dark, -0.02, 0.3, 0.02, 3, 0.1);
      for (const sx of [-1, 1]) { k.relief(brickD, sx * 1.7 - 0.3, -1, sx * 1.7 + 0.3, 2.2, 0.55); k.relief(stone, sx * 1.7 - 0.33, 2.2, sx * 1.7 + 0.33, 2.35, 0.6); }
      if (k.mid) { k.lantern(-1.22, 2.4); k.light([0, 2.8, 1.4]); }
      k.steps(stone, 0, 2.4, 0.3, 0.5);
    });
    for (const d of s.doors) if (d.main) d.done = true;

    const [bx0, bx1] = [-563.9, -560.1];
    const base = mass(k, brick, bx0, 202, bx1, 205, -3, FLOOR);
    windows(k, base.S, [1.9], [1.1], { w: 1.5, cols: 3 });
    const bay = mass(k, stucco, bx0 - 0.1, 201, bx1 + 0.1, 205.3, FLOOR, 9);
    k.gable(roof, bx0 - 0.1, 201.5, bx1 + 0.1, 205.3, 9, 2.8, 'z', stucco, 0.25);
    timberGable(k, bay.S, 9, 2.8, 0);
    k.on(bay.S, () => { studded(k, 0, 4, FLOOR, 6.2, [[2, 2]]); studded(k, 0, 4, 6.2, 9, [[2, 2]]); });

    k.box(stone, wx1, -1, 204.5, -564.4, 0.12, 210.2);
    k.face(wx1, 210, 0, 1, () => { k.balustrade(stone, 0, DOOR - 1.4 - wx1, 0.1, 0, 0.8); k.balustrade(stone, DOOR + 1.4 - wx1, -564.4 - wx1, 0.1, 0, 0.8); });
    if (k.mid) k.face(-564.6, 210, 1, 0, () => k.balustrade(stone, 0.1, 4.4, 0.1, 0, 0.8));

    stack(k, -576.2, 194.4, 1.5, 1.3, 5, 14.6);
    stack(k, -567, 191.5, 1.5, 1.2, 12, 14.6);
    const slope = (TOP - EAVE) / 3.4;
    for (const z of [189.5, 192.5]) skylights(k, -564.4, z, EAVE + 1.6 * slope, -1, slope);
    s.restDoors(k);
  },
} satisfies Model;
