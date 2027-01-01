import { M, mat, sides, type Edge, type Kit, type P2 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0x8c4c3c);
const stone = mat('plain', 0xe4e0d6);
const soffit = mat('plain', 0xd8d6d0);
const cream = mat('plain', 0xe6dcc2);
const tileM = mat('plain', 0x4a302a);
const roof = mat('slate', 0x5e5a5e);
const flat = mat('concrete', 0x8a8888);
const glass = mat('glass', 0x3e4a54);
const leaf = mat('wood', 0x3a2820);
const gold = mat('plain', 0x7a6a58);

const C = -723, FRONT = -25.7, BACK = -3.7, G = 1.4;
const ROWS = [2.5, 6.0, 9.3];

function group(k: Kit, u: number, y: number, n: number, w = 1.6, h = 1.6) {
  const gap = 0.4, W = n * w + (n - 1) * gap + 0.8;
  k.panel(stone, u - W / 2, y - 0.08, u + W / 2, y + h + 0.4, 0.04);
  k.at(0, 0, 0.04, 0, () => {
    for (let i = 0; i < n; i++) k.win(u + (i - (n - 1) / 2) * (w + gap), y, { w, h, glass, frame: M.frame, trim: k.hi ? stone : null, cols: w > 2 ? 3 : 1, rows: w > 2 ? 1 : 2, lit: 0.45 });
  });
}

function wall(k: Kit, e: Edge, u0: number, u1: number, rows: number[], from = 0) {
  const n = Math.max(1, Math.round((u1 - u0) / 4.6));
  k.on(e, () => { for (let i = 0; i < n; i++) for (const y of rows) if (y > from) group(k, u0 + ((i + 0.5) * (u1 - u0)) / n, y, 1, 1.4); });
}

function pier(k: Kit, x: number, z0: number, z1: number, w: number, top: number) {
  k.box(brick, x - w / 2, -1, z0, x + w / 2, top, z1);
  k.box(stone, x - w / 2 - 0.05, top, z0 - 0.05, x + w / 2 + 0.05, top + 0.14, z1 + 0.05, k.mid ? '' : 'b');
}

export default {
  key: 'sigma_alpha_epsilon',
  name: 'Sigma Alpha Epsilon',
  ids: ['osm:way/562895637'],
  match: /(?!)/,
  ref: [-734.2, -30.6, -711.8, -3.6],
  height: 14.3,
  ownCollision: true,
  view: [0.3, -1],
  doors: [{ at: [C, -30.6], main: true }],
  doorStyle: { w: 1.3, h: 2.3, trim: stone, leaf },
  build(k, s) {
    const [x0, x1, z0] = [C - 6.2, C + 6, -23];
    k.box(soffit, x0, -3, z0, x1, 10.9, BACK, 'bt');
    k.box(brick, x0 - 0.05, -3, z0 + 4, x1 + 0.05, 10.9, BACK + 0.05, 'bt');
    k.solid(x0, -3, z0, x1, 13, BACK);
    k.gable(roof, x0 - 0.05, z0 + 0.6, x1 + 0.05, BACK - 0.3, 10.9, 3.2, 'z', brick, 0.9);
    const R = sides(x0 - 0.05, z0, x1 + 0.05, BACK + 0.05);
    wall(k, R.W, 6.3, R.W.len, ROWS);
    wall(k, R.E, 0, R.E.len - 6.3, ROWS);
    wall(k, R.S, 0, R.S.len, ROWS.slice(1));
    k.on(R.S, () => { group(k, 2.6, ROWS[0], 1, 1.4); group(k, R.S.len - 2.6, ROWS[0], 1, 1.4); k.panel(leaf, R.S.len / 2 - 0.6, 0, R.S.len / 2 + 0.6, 2.3, 0.05); group(k, R.S.len / 2, 11.3, 1, 1, 0.9); });

    for (const sg of [-1, 1]) {
      const a = sg < 0 ? -734.1 : C + 5.2, b = sg < 0 ? C - 5.2 : -711.9;
      k.box(brick, a, -3, FRONT, b, 8.5, -16.9, 'b', flat);
      k.solid(a, -3, FRONT, b, 8.5, -16.9);
      const E = sides(a, FRONT, b, -16.9);
      k.box(brick, a, 8.5, FRONT, b, 9.1, FRONT + 0.4);
      k.box(stone, a, 9.1, FRONT - 0.04, b, 9.22, FRONT + 0.42);
      pier(k, sg < 0 ? a + 0.65 : b - 0.65, FRONT - 0.2, FRONT + 0.6, 1.3, 9.5);
      pier(k, C + sg * 5.5, FRONT - 0.15, FRONT + 0.6, 1.2, 9.5);
      k.face(C + sg * 8, FRONT, 0, -1, () => {
        group(k, 0, ROWS[0], 1, 2.5, 1.5);
        group(k, 0, ROWS[1], 1, 1.6, 1.6);
        if (k.mid) group(k, 0, 0.3, 1, 1.2, 0.5);
      });
      wall(k, sg < 0 ? E.W : E.E, 0.5, 8.3, ROWS.slice(0, 2));
      if (k.mid) k.box(cream, sg < 0 ? a - 1 : b, 8.2, FRONT + 2, sg < 0 ? a : b + 1, 8.5, -17.5, '');
    }
    k.cbox(brick, -716, 8, -18.5, 1.4, 3, 1.4);

    k.box(brick, C - 5.2, -3, FRONT + 0.4, C + 5.2, 12, -22.5, 'b', roof);
    k.solid(C - 5.2, -3, FRONT, C + 5.2, 13, -22.5);
    k.face(C, FRONT - 0.1, 0, -1, () => {
      const top: P2[] = [[5.2, 13], [3.2, 13], [1, 14.1], [1, 14.6], [-1, 14.6], [-1, 14.1], [-3.2, 13], [-5.2, 13]];
      k.extrude(brick, [[-5.2, -3], [5.2, -3], ...top], -1.2, 0, [], true);
      if (k.mid) for (let i = 0; i < top.length - 1; i++) k.beam(tileM, [top[i][0], top[i][1], -0.05], [top[i + 1][0], top[i + 1][1], -0.05], 0.25, 0.12);
      group(k, 0, ROWS[1] + 0.15, 3, 1.7); group(k, 0, ROWS[2], 3, 1.7);
      k.panel(stone, -0.35, 12.3, 0.35, 13.1, 0.03);
      if (k.hi) k.panel(gold, -0.18, 12.5, 0.18, 12.9, 0.05);
      k.panel(tileM, -2.9, G, 2.9, G + 2.8, 0.03);
      k.panel(leaf, -0.6, G, 0.6, G + 2.4, 0.06);
      for (const u of [-2, 2]) k.panel(glass, u - 0.8, G + 1.1, u + 0.8, G + 2.1, 0.06);
      if (k.mid) { for (const u of [-0.85, 0.85]) k.panel(glass, u - 0.12, G + 0.4, u + 0.12, G + 2.3, 0.06); k.light([0, G + 2.6, 2.5]); }
      k.at(0, 0, 4.4, 0, () => k.steps(brick, 0, 2.5, G, 0, 0.3));
      for (const sg of [-1, 1]) k.box(brick, sg * 1.6 - 0.4, -1, 4.4, sg * 1.6 + 0.4, 1.5, 6.2, 'b', stone);
    });

    const pz = -30.2;
    k.box(brick, C - 4.6, -1, pz, C + 4.6, G, FRONT, 'b', stone);
    k.solid(C - 4.6, -3, pz, C + 4.6, G, FRONT);
    for (const sg of [-1, 1]) {
      const o = C + sg * 4.6;
      pier(k, o, pz - 0.2, pz + 0.7, 0.95, 6.2);
      k.solid(o - 0.45, G, pz - 0.2, o + 0.45, 6.2, pz + 0.7);
      k.cbox(brick, C + sg * 1.65, G, pz + 0.2, 0.6, 3.3, 0.6);
      k.cbox(stone, C + sg * 1.6, 4.55, pz + 0.2, 0.66, 0.15, 0.66);
      const lo = Math.min(o, C + sg * 1.9), hi = Math.max(o, C + sg * 1.9);
      k.box(brick, lo, G, pz - 0.05, hi, G + 1, pz + 0.35, 'b', stone);
      k.box(brick, o - 0.25, G, pz, o + 0.25, G + 1, FRONT, 'b', stone);
    }
    k.box(cream, C - 4.2, 4.7, pz - 0.5, C + 4.2, 5.15, FRONT, 'n');
    k.hip(tileM, C - 4.1, pz - 0.3, C + 4.1, FRONT + 1, 5.15, 0.7, 0.1, 1.4);
    for (const d of s.doors) if (d.main) d.done = true;
  },
} satisfies Model;
