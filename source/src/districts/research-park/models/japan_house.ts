import { mat, sides, tint, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const plaster = mat('plain', 0xe6e3da, { r: 0.9 });
const timber = mat('wood', 0x3a2e26, { r: 0.7 });
const roof = mat('slate', 0x6b6258, { r: 0.85 });
const shoji = mat('plain', 0xcfcabb, { r: 0.8, glow: 0.15 });
const fascia = mat('plain', 0x342b26, { r: 0.7 });
const soffit = mat('plain', 0xcfcac0, { r: 0.9 });
const glass = mat('glass', 0x3b3a34);
const deck = mat('wood', 0x6e5a48);
const reed = mat('wood', 0xa89878, { r: 0.95 });
const stone = mat('concrete', 0x9a958a);

const CX = 789.25, CZ = 1632.7;
const YAW = Math.atan2(-0.8994, 0.4371);
const EL = 14.1, EW = 7.8, OVER = 1.5, L = EL - OVER, W = EW - OVER;
const FLOOR = 0.4, HEAD = 2.5, TOP = 3.35, EAVE = 3.6, RIDGE = 6.2;

function wall(k: Kit, len: number, pat: string): number[] {
  const bays = pat.split(' ').map((b) => [b[0], Number(b.slice(2))] as const), scale = len / bays.reduce((s, b) => s + b[1], 0), n = bays.length;
  const xs = [0];
  for (const [, w] of bays) xs.push(xs[xs.length - 1] + w * scale);
  if (k.mid) for (const y of [FLOOR, HEAD, TOP - 0.2]) k.relief(timber, -0.1, y, len + 0.1, y + 0.2, 0.08);
  else k.panel(timber, 0, HEAD, len, HEAD + 0.25, 0.08);
  for (let i = 0; i <= n; i++) {
    if (k.lo && i % 2 && i < n) continue;
    k.relief(timber, xs[i] - 0.1, FLOOR, xs[i] + 0.1, TOP, 0.1);
  }
  bays.forEach(([kind], i) => {
    const x0 = xs[i] + 0.1, x1 = xs[i + 1] - 0.1, c = (x0 + x1) / 2, w = x1 - x0;
    switch (kind) {
      case '2': case '3': case '4': k.win(c, FLOOR + 0.2, { w, h: HEAD - FLOOR - 0.2, frame: timber, trim: null, cols: Number(kind), rows: 1, lit: 0.5, glass }); break;
      case 'D':
        k.box(fascia, c - 1.05, -1, 0, c + 1.05, FLOOR + 0.2, 0.12, 'nb');
        k.panel(glass, c - 0.95, -0.2, c + 0.95, FLOOR + 0.2, 0.14);
        k.win(c, FLOOR + 0.2, { w: 1.9, h: HEAD - FLOOR - 0.2, frame: fascia, trim: null, cols: 2, rows: 1, lit: 0.5, glass });
        k.relief(fascia, c + 1.2, 1.6, c + 1.5, 2.5, 0.05);
        k.sign({ text: '日\n本\n館', fg: 0xe6dcc4, bg: 0x2e2621 }, c + 1.35, 2.12, 0.24, 0.72, 0.07);
        break;
      case 'd': k.win(c, FLOOR, { w: 1.2, h: HEAD - FLOOR, frame: timber, trim: null, cols: 1, rows: 1, lit: 0.3, glass }); break;
      case 'S': for (let j = 0; j < 3; j++) k.panel(shoji, x0 + (j * w) / 3 + 0.04, FLOOR + 0.25, x0 + ((j + 1) * w) / 3 - 0.04, HEAD - 0.05, 0.03); break;
      case 'R':
        k.panel(reed, x0, FLOOR + 0.2, x1, HEAD, 0.05);
        if (k.hi) for (const y of [1.1, 1.7, 2.2]) k.panel(deck, x0, y, x1, y + 0.03, 0.06);
        break;
      case 'L':
        k.box(timber, x0, FLOOR, 0.1, x1, HEAD, 0.3);
        if (k.hi) for (let x = x0; x < x1 - 0.05; x += 0.16) k.box(fascia, x, FLOOR, 0.5, x + 0.07, TOP, 0.58, 'tb');
        else if (k.mid) k.panel(fascia, x0, FLOOR, x1, TOP, 0.5);
        break;
      default: break;
    }
  });
  return xs;
}

function hipGable(k: Kit) {
  const ym = 4.85, gl = 6.5, mw = EW - ((ym - EAVE) / (RIDGE - EAVE)) * EW;
  const face = (m: Mat, p: V3[], t: V3) => k.polyTo(m, p, t);
  for (const s of [-1, 1]) {
    face(roof, [[-EL, EAVE, s * EW], [EL, EAVE, s * EW], [gl, ym, s * mw], [-gl, ym, s * mw]], [0, 1, s]);
    face(roof, [[-gl - 0.4, ym, s * mw], [gl + 0.4, ym, s * mw], [gl + 0.4, RIDGE, 0], [-gl - 0.4, RIDGE, 0]], [0, 1, s]);
    face(roof, [[s * EL, EAVE, -EW], [s * EL, EAVE, EW], [s * gl, ym, mw], [s * gl, ym, -mw]], [s, 1, 0]);
    face(timber, [[s * gl, ym - 0.1, -mw], [s * gl, ym - 0.1, mw], [s * gl, RIDGE, 0]], [s, 0, 0]);
    k.box(fascia, -EL, TOP, s * EW - 0.06, EL, EAVE + 0.04, s * EW + 0.06, 'bt');
    k.box(fascia, s * EL - 0.06, TOP, -EW, s * EL + 0.06, EAVE + 0.04, EW, 'bt');
    if (k.hi) for (const t of [-1, 1]) k.beam(fascia, [s * (gl + 0.4), ym, t * mw], [s * (gl + 0.4), RIDGE, 0], 0.12, 0.2);
    if (k.mid) for (const t of [-1, 1]) face(fascia, [[s * gl, ym - 0.05, t * mw], [s * (gl + 0.4), ym - 0.05, t * mw], [s * (gl + 0.4), RIDGE - 0.05, 0], [s * gl, RIDGE - 0.05, 0]], [0, -1, 0]);
  }
  k.box(tint(roof, 0.85), -gl - 0.2, RIDGE - 0.1, -0.22, gl + 0.2, RIDGE + 0.22, 0.22);
  k.quad(soffit, [-EL, TOP, -EW], [EL, TOP, -EW], [EL, TOP, EW], [-EL, TOP, EW]);
}

export default {
  key: 'japan_house',
  name: 'Japan House',
  ids: ['osm:way/138260130'],
  match: /(?!)/,
  ref: [776.1, 1616.7, 802.4, 1648.8],
  ownCollision: true,
  height: 6,
  view: [0.3, -1],
  build(k, s) {
    for (const d of s.doors) d.done = true;
    k.at(CX, 0.3, CZ, YAW, () => {
      k.box(stone, -L, -3, -W, L, FLOOR, W, 'bt');
      k.box(plaster, -L, FLOOR, -W, L, TOP, W, 'bt');
      const e = sides(-L, -W, L, W);
      const face = (side: 'N' | 'S' | 'E' | 'W', pat: string) => { let xs: number[] = []; k.on(e[side], () => { xs = wall(k, e[side].len, pat); }); return xs; };
      const ne = face('N', 'P:2.5 P:2.5 P:2.5 R:1.8 P:0.9 2:2 P:0.9 4:3.6 P:0.9 4:3.6 P:4');
      face('S', 'P:3 P:3 P:3 P:3 R:2 3:2.9 S:2.9 3:2.9 P:2.5');
      face('E', 'P:3 d:2.6 P:3 P:1.5 2:2.5');
      face('W', 'P:1 L:3.5 D:3.6 L:3.5 P:1');
      k.box(deck, L - ne[10], -1, -W - 1.1, L - ne[3], FLOOR, -W, 'bs');
      k.solid(L - ne[10], -3, -W - 1.1, L - ne[3], FLOOR, -W);
      k.box(stone, -L - 2.4, -2, -1.6, -L, -0.25, 1.6, 'be');
      k.solid(-L, -3, -W, L, TOP, W);
      if (k.mid) k.light([-L - 1, 3, 0]);
      hipGable(k);
    });
  },
} satisfies Model;
