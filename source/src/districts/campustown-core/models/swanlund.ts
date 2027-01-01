import { Edge, M, edgesOf, mat, rect, sides, tint, type Kit } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { glassDoors, glazing, hole, pierced, type Hole } from './_kit.ts';

const brick = mat('brick', 0x6a3a33);
const roof = mat('concrete', 0x545154);
const coping = mat('plain', 0x6a5f5c, { r: 0.6, m: 0.2 });
const glass = mat('glass', 0x2b3036);
const frame = mat('plain', 0x3a3530, { r: 0.5, m: 0.3 });
const bronze = mat('plain', 0x6e5a40, { r: 0.45, m: 0.5 });

const CX = -241.85, CZ = -148.6, YAW = 0.02;
const HX = 12.25, HZ = 11.1, SPINE = 5.6, FLANK = 21, TOP = 25;
const SILL = [1.3, 5.3, 9.3, 13.3, 17.3], WH = 1.2, CORNER = 2, IN = 0.3;

function run(k: Kit, e: Edge, left: number, right: number, holes: Hole[]) {
  k.on(e, () => k.at(left, 0, 0, 0, () => pierced(k, brick, e.len - left - right, -3, FLANK, IN, holes.map((h) => ({ ...h, u0: h.u0 - left, u1: h.u1 - left })), M.shadow)));
}

function corner(k: Kit, x: number, z: number, sx: number, sz: number) {
  const x0 = Math.min(x, x - sx * CORNER), x1 = Math.max(x, x - sx * CORNER), z0 = Math.min(z, z - sz * CORNER), z1 = Math.max(z, z - sz * CORNER);
  const skip = `b${sx > 0 ? 'w' : 'e'}${sz > 0 ? 'n' : 's'}`;
  let y = -3;
  for (const s of SILL) {
    k.box(brick, x0, y, z0, x1, s, z1, skip);
    const g = k.glassFor({ glass, lit: 0.3 });
    if (k.lo) { k.box(glass, x0, s, z0, x1, s + WH, z1, skip + 't'); y = s + WH; continue; }
    const [a, b] = sx > 0 ? [x0, x1 - IN] : [x0 + IN, x1], [c, d] = sz > 0 ? [z0, z1 - IN] : [z0 + IN, z1];
    k.box(g, a, s, c, b, s + WH, d, skip + 't');
    if (k.hi) {
      const px = sx > 0 ? b : a, pz = sz > 0 ? d : c;
      k.cbox(frame, px, s, pz, 0.12, WH, 0.12, 'bt');
    }
    y = s + WH;
    k.quad(brick, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]);
  }
  k.box(brick, x0, y, z0, x1, FLANK, z1, skip + 't');
}

function endFace(k: Kit, side: 1 | -1, g: number) {
  const proj = side < 0 ? 0.5 : 0.8, recess = side < 0 ? 2.4 : 1.2, z = side * (HZ + proj);
  const e = side < 0 ? new Edge([SPINE, z], [-SPINE, z]) : new Edge([-SPINE, z], [SPINE, z]);
  const L = e.len, c = L / 2, doorH = side < 0 ? 3 : 2.4, open = side < 0 ? 7 : 3;
  const y0 = Math.max(-0.3, Math.min(g, 0.6));
  const slot = glazing(k, glass, frame, 1.6), hall = glazing(k, glass, frame, 1.5, 3, 0.5);
  const holes = [hole(c, 5.6, 5.6, 6.4, hall), ...[17.3, 21.3].map((y) => hole(c, y, 5, WH, slot))];
  const back = z - side * recess;
  k.box(brick, -SPINE, -3, back, -open / 2, y0 + doorH, z, 'bt');
  k.box(brick, open / 2, -3, back, SPINE, y0 + doorH, z, 'bt');
  k.on(new Edge([(-open / 2) * side, back], [(open / 2) * side, back]), () => {
    if (side < 0 && k.mid) {
      k.panel(tint(brick, 0.9), 0, -3, open, y0 + doorH, 0);
      for (const [u0, u1] of [[0.4, open / 2 - 1.7], [open / 2 + 1.7, open - 0.4]]) {
        k.panel({ ...glass, glow: 0.7 }, u0, y0, u1, y0 + doorH - 0.1, 0.03);
        if (k.hi) for (const u of [u0, u1]) k.relief(bronze, u - 0.05, y0, u + 0.05, y0 + doorH - 0.1, 0.08);
        if (k.hi) k.relief(bronze, u0, y0 + doorH - 0.18, u1, y0 + doorH - 0.1, 0.08);
      }
      glassDoors(k, open / 2, y0, 3.4, doorH - 0.1, 0.06, bronze);
      if (k.hi) for (let i = 0; i < 3; i++) { const x = open / 2 - 1.7 + (3.4 * i) / 3; k.box(M.steel, x, y0 + 1.01, 0.1, x + 3.4 / 3, y0 + 1.06, 0.25, 'new'); }
      k.box(M.lamp, open / 2 - 1.5, y0 + doorH - 0.04, 0.8, open / 2 + 1.5, y0 + doorH, 1.2, 't');
    } else {
      k.panel(brick, 0, -3, open, y0 + doorH, 0);
      glassDoors(k, open / 2, y0, 1.2, 2.2, 0, frame);
      if (k.hi) k.box(M.steel, open / 2 - 0.6, y0 + 1.01, 0.04, open / 2 + 0.6, y0 + 1.06, 0.19, 'new');
    }
    k.quad(brick, [0, y0 + doorH, 0], [open, y0 + doorH, 0], [open, y0 + doorH, recess], [0, y0 + doorH, recess]);
    if (side < 0) k.light([open / 2, y0 + 2.6, 1.2]);
  });
  k.on(e, () => pierced(k, brick, L, y0 + doorH, TOP, proj, holes, M.shadow));
  if (k.lo) k.box(brick, -SPINE, y0 + doorH, side * HZ, SPINE, TOP, z, 'bnst');
  k.cap(roof, rect(-SPINE, Math.min(z, side * HZ), SPINE, Math.max(z, side * HZ)), TOP);
}

const model: Model = {
  key: 'swanlund',
  name: 'Swanlund Administration Building',
  ids: ['osm:way/138183424'],
  match: /(?!)/,
  ref: [-254.3, -160, -229.4, -135.1],
  height: FLANK,
  ownCollision: true,
  doors: [{ at: [-241.8, -160.3], main: true }],
  view: [-0.6, -1],
  build(k, s) {
    for (const d of s.doors) d.done = true;
    const gn = s.ground(CX, CZ - HZ - 2), gs = s.ground(CX, CZ + HZ + 2);
    k.at(CX, 0, CZ, YAW, () => {
      const f = sides(-HX, -HZ, HX, HZ);
      const slot = glazing(k, glass, frame, 1.6);
      k.cap(roof, rect(-HX, -HZ, HX, HZ), FLANK - 0.6);
      for (const side of ['E', 'W'] as const) {
        const e = f[side];
        run(k, e, CORNER, CORNER, SILL.map((y) => hole(e.len / 2, y, 11, WH, slot)));
      }
      const wing = HX - SPINE;
      for (const side of ['N', 'S'] as const) {
        const e = f[side];
        const narrow = (u: number) => [hole(u, 5.3, 0.7, 15.3, glazing(k, glass, frame, 1, 5, 0.2))];
        run(k, e.sub(0, wing), CORNER, 0, narrow(wing - 1.3));
        run(k, e.sub(e.len - wing, e.len), 0, CORNER, narrow(1.3));
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) corner(k, sx * HX, sz * HZ, sx, sz);
      const inner = rect(-HX + 0.4, -HZ + 0.4, HX - 0.4, HZ - 0.4);
      k.cap(coping, [rect(-HX, -HZ, HX, HZ), inner], FLANK);
      if (k.mid) for (const e of edgesOf([rect(-HX, -HZ, HX, HZ), inner]).slice(4)) k.wall(tint(brick, 0.85), e, FLANK - 0.6, FLANK);

      endFace(k, -1, gn);
      endFace(k, 1, gs);
      k.box(brick, -SPINE, FLANK - 0.6, -HZ - 0.01, SPINE, TOP, HZ + 0.01, 'bns', roof);
      for (const x of [-1, 1]) {
        const e = sides(-SPINE, -HZ, SPINE, HZ)[x > 0 ? 'E' : 'W'];
        k.on(e, () => k.win(e.len / 2 - x * 4, FLANK + 1.3, { w: 6, h: WH, glass, frame, trim: null, cols: 4, rows: 1, lit: 0.2 }));
      }
      k.parapet(brick, rect(-SPINE, -HZ - 0.5, SPINE, HZ + 0.8), TOP, 0.5, 0.35);
      k.hvac(0, TOP, -1, 5, 7, 1.3);

      k.solid(-HX, -3, -HZ + 2, HX, FLANK, HZ - 0.4);
      for (const [a, b, z0, z1] of [[-HX, -3.5, -HZ, -HZ + 2], [3.5, HX, -HZ, -HZ + 2], [-HX, -1.5, HZ - 0.4, HZ], [1.5, HX, HZ - 0.4, HZ]]) k.solid(a, -3, z0, b, FLANK, z1);
    });
  },
};
export default model;
