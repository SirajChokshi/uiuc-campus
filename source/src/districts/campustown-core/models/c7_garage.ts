import { M, edgesOf, mat, rect, sides, type Kit, type Side } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';
import { glassDoors, hole, pierced, type Hole } from './_kit.ts';

const brick = mat('brick', 0x7e4c41);
const inner = mat('plain', 0x232120, { glow: 0.25 });
const deck = mat('concrete', 0xb4b6b6);
const lip = mat('concrete', 0xa9a49c);
const soffit = mat('concrete', 0x6f6c68);
const paint = mat('plain', 0xe6e4dc);

const X0 = -334.9, X1 = -283.4, Z0 = -161, Z1 = -122.5, ZM = -140.8, XS = -296;
const HI = 14.6, LO = 12.2, TOWER = 19.2, STEP = 3, D = 1.2;

function stack(k: Kit, u: number, w: number, top: number, from = 1.1): Hole[] {
  const out: Hole[] = [];
  for (let y = from; y + 1.8 < top - 0.2; y += STEP) out.push(hole(u, y, w, 1.7, (h, d) => {
    k.box(lip, h.u0, h.y0 - 0.2, -0.3, h.u1, h.y0 + 0.02, k.hi ? 0.05 : 0.01, 'ewn');
    k.quad(soffit, [h.u0, h.y0 + 0.01, 0], [h.u1, h.y0 + 0.01, 0], [h.u1, h.y0 + 0.01, d], [h.u0, h.y0 + 0.01, d]);
    k.panel(soffit, h.u0, h.y1 - 0.5, h.u1, h.y1, d + 0.05);
    if (k.hi) k.cbox(M.lamp, (h.u0 + h.u1) / 2, h.y1 - 0.12, d + 0.5, 1.2, 0.08, 0.2, 't');
  }));
  return out;
}

function mass(k: Kit, b: [number, number, number, number], top: number, show: Side[], openings: (side: Side, u: (c: number) => number, len: number) => Hole[]) {
  const f = sides(...b);
  for (const side of show) {
    const e = f[side], u = (c: number) => (side === 'N' || side === 'S' ? e.u(c, 0) : e.u(0, c));
    k.on(e, () => {
      pierced(k, brick, e.len, -3, top + 1, D, openings(side, u, e.len), inner);
      if (!k.lo) k.relief(lip, 0, top + 0.88, e.len, top + 1.1, 0.04);
    });
  }
  const r = rect(...b);
  k.cap(deck, r, k.lo ? top + 1 : top);
  if (k.mid) {
    const i = rect(b[0] + 0.4, b[1] + 0.4, b[2] - 0.4, b[3] - 0.4);
    k.cap(lip, [r, i], top + 1);
    for (const e of edgesOf([r, i]).slice(4)) if (show.includes(({ N: 'S', S: 'N', E: 'W', W: 'E' } as const)[e.side])) k.wall(deck, e, top, top + 1);
  }
}

function stalls(k: Kit, x0: number, x1: number, z: number, dir: number, y: number) {
  if (!k.hi) return;
  for (let x = x0; x <= x1; x += 2.7) k.cap(paint, rect(x - 0.06, Math.min(z, z + dir * 5), x + 0.06, Math.max(z, z + dir * 5)), y + 0.03);
}

const drive = (k: Kit): Hole['fill'] => (h, d) => {
  k.panel(mat('plain', 0x141312), h.u0, h.y0, h.u1, h.y1, d + 0.04);
  if (!k.hi) return;
    k.box(mat('plain', 0xc9a227), h.u0, h.y1 - 0.35, -0.3, h.u1, h.y1 - 0.15, -0.2, '');
};

function tower(k: Kit, s: Site) {
  const b: [number, number, number, number] = [-298.5, -161.8, -291.8, -155.4], f = sides(...b);
  const door = s.doors.find((d) => d.main) ?? s.doors[0];
  const at = Math.min(Math.max(door?.at[1] ?? -157.1, b[1] + 1.2), -156.6);
  const g = Math.max(-0.5, Math.min(1, s.ground(b[2] + 1.5, at)));
  for (const d of s.doors) if (d === door) d.done = true;
  const light = (u: number, y0: number) => {
    if (k.lo) return;
    for (let y = y0; y < TOWER - 3; y += STEP * 0.75) k.win(u, y, { w: 1.6, h: 0.6, glass: mat('glass', 0x30363a), frame: M.darkFrame, trim: null, cols: 2, rows: 1, lit: 0.8 });
  };
  k.box(brick, b[0], -3, b[1], b[2], TOWER, b[3], 'b', deck);
  k.parapet(brick, rect(...b), TOWER, 0.4, 0.3);
  k.on(f.E, () => {
    const u = f.E.u(b[2], at);
    glassDoors(k, u, g, 1.2, 2.3, 0, M.darkFrame);
    light(f.E.len / 2, 4);
    k.light([u, g + 2.5, 0.8]);
  });
}

const model: Model = {
  key: 'c7_garage',
  name: 'C7',
  ids: ['osm:way/138484217'],
  match: /(?!)/,
  ref: [-335, -161.8, -283.2, -122.3],
  height: LO,
  ownCollision: true,
  doors: [{ at: [-291.3, -157.1], main: true }],
  view: [0.4, -1],
  build(k, s) {
    const g = Math.max(-0.5, Math.min(0.5, s.ground(-330, Z0 - 2)));
    mass(k, [X0, Z0, XS, ZM], HI, ['N', 'W'], (side, u) => side === 'W'
      ? stack(k, u(Z0 + 4.3), 6, HI)
      : [hole(u(-329.5), g - 0.1, 7, 3, drive(k)), ...stack(k, u(-329.5), 7, HI, 4.1), ...stack(k, u(-303), 4.5, HI)]);
    const hf = sides(X0, Z0, XS, ZM);
    k.wall(soffit, hf.S, LO, HI + 1);
    k.wall(brick, hf.E, LO, HI + 1);
    mass(k, [X0, ZM, XS, Z1], LO, ['S', 'W'], (side, u) => side === 'W' ? stack(k, u(Z1 - 4.6), 6, LO) : stack(k, u(X0 + 5), 6, LO));
    mass(k, [XS, -155.4, X1, Z1], LO, ['N', 'E', 'S'], (side, u) => side === 'N' ? stack(k, 4.7, 6.2, LO) : side === 'E' ? stack(k, u(-144), 19.5, LO) : stack(k, u(X1 - 5), 6, LO));
    tower(k, s);
    stalls(k, X0 + 3, -302, Z0 + 0.6, 1, HI); stalls(k, X0 + 3, -302, ZM - 0.6, -1, HI);
    stalls(k, X0 + 12, X1 - 12, Z1 - 0.6, -1, LO); stalls(k, X0 + 12, X1 - 12, ZM + 0.6, 1, LO);
    k.solid(X0, -3, Z0, XS, HI, ZM);
    k.solid(X0, -3, ZM, XS, LO, Z1);
    k.solid(XS, -3, -155.4, X1, LO, Z1);
    k.solid(-298.5, -3, -161.8, -291.8, TOWER, -155.4);
  },
};
export default model;
