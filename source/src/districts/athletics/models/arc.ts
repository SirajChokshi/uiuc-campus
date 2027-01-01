import { M, mat, rect, sides, type Edge, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';
import { arch, block, glaze, serviceDoors, strip, vaultZ, wallFace } from './_common.ts';

const brick = mat('brick', 0x8e4e3e);
const stone = mat('plain', 0xcfc5b3);
const column = mat('plain', 0xcfc4b2);
const white = mat('plain', 0xe6e6e2, { r: 0.5 });
const shellM = mat('plain', 0xe2e2de, { r: 0.5, glow: 0.8 });
const soffit = mat('plain', 0xd4d4d0, { glow: 0.6 });
const rib = mat('plain', 0xb4b6b6, { r: 0.5 });
const roof = mat('concrete', 0x5c585c);
const roofLight = mat('concrete', 0xa3a3a1);
const roofLink = mat('concrete', 0x8f8c8a);
const seam = mat('plain', 0x77747a);
const link = mat('concrete', 0xa39d94);
const glass = mat('glass', 0x4f6676, { glow: 1 });
const poolGlass = mat('glass', 0x46657a, { glow: 1.4 });
const clerestory = mat('glass', 0x2e3338, { glow: 0.6 });
const frameD = mat('plain', 0x4a4a4a);
const leaf = mat('plain', 0x5a5d60);
const conc = mat('concrete', 0xb3ada3);
const shrub = mat('foliage', 0x4d6a3a);
const turf = mat('foliage', 0x7d8a52);

const CX = -751.6, ZF = 691.3, FL = 1, HALL = 10.4, LOW = 4.6, SPINE = 11.8, TOWER = 12.2, WALK = 5.4, EYEBROW = 8.6;
const ZW = 687.8, ZS = 693;

function gymWall(k: Kit, e: Edge) {
  const n = Math.max(1, Math.round(e.len / 8)), bw = e.len / n;
  k.on(e, () => {
    glaze(k, clerestory, frameD, 0.4, HALL - 2.5, e.len - 0.4, HALL - 0.5, 2.6, 2);
    strip(k, stone, 0, e.len, HALL - 2.85, HALL - 2.5, 0.1);
    strip(k, stone, 0, e.len, -3, 0.5, 0.08);
    if (!k.lo) for (let i = 0; i <= n; i++) {
      const u = Math.min(e.len - 0.25, Math.max(0.25, i * bw));
      if (!e.clear(u, 0.5, 1.3)) k.panel(stone, u - 0.25, 3, u + 0.25, HALL, 0.16);
      else strip(k, stone, u - 0.25, u + 0.25, -3, HALL, 0.16);
    }
  });
}

function hall(k: Kit, s: Site, x0: number, z0: number, x1: number, z1: number, splits: number[], top: Mat = roof) {
  k.box(brick, x0, -3, z0, x1, HALL, z1, 'bt');
  k.solid(x0, -3, z0, x1, HALL, z1);
  const sd = s.adopt(sides(x0, z0, x1, z1), 1.5);
  let z = z0;
  for (const zz of [...splits, z1]) {
    k.hip(top, x0, z, x1, zz, HALL, 1.4, 0);
    if (k.hi) {
      const i = Math.min(x1 - x0, zz - z) / 2, y = HALL + 1.45;
      for (const [cx, cz, dx, dz] of [[x0, z, 1, 1], [x1, z, -1, 1], [x0, zz, 1, -1], [x1, zz, -1, -1]]) k.beam(seam, [cx, HALL + 0.05, cz], [cx + dx * i, y, cz + dz * i], 0.3, 0.08);
    }
    z = zz;
  }
  for (const e of Object.values(sd)) k.on(e, () => strip(k, stone, 0, e.len, HALL - 0.35, HALL + 0.1, 0.2));
  return sd;
}

function vaultShell(k: Kit, r: number, y: number, rise: number, z0: number, z1: number, open: boolean) {
  const n = k.pick(18, 10, 6), a = arch(CX, y, r, rise, n), b = arch(CX, y, r - 0.3, rise - 0.3, n);
  vaultZ(k, shellM, a, z0, z1);
  if (open && k.mid) {
    vaultZ(k, soffit, b, z0, z1, true);
    for (let i = 0; i < n; i++) k.polyTo(white, [[...a[i], z0], [...a[i + 1], z0], [...b[i + 1], z0], [...b[i], z0]], [0, 0, -1]);
  }
  const step = k.pick(3, 6, 1e9);
  for (let z = z0 + step / 2; z < z1; z += step) vaultZ(k, rib, arch(CX, y, r + 0.04, rise + 0.04, n), z - 0.1, z + 0.1);
  if (open && k.hi) {
    const c = arch(CX, y, r - 0.5, rise - 0.5, n);
    for (let z = z0 + 0.2; z < z1; z += 2.1) vaultZ(k, rib, c, z - 0.12, z + 0.12, true);
    for (let i = 2; i < n; i += 2) { const [x, yy] = b[i]; k.box(rib, x - 0.06, yy - 0.12, z0, x + 0.06, yy, z1, 't'); }
    for (const f of [0.8, 0.6]) k.face(CX, z1, 0, -1, () => k.archRing(rib, 0, y - 0.6, (r - 0.4) * f, 0.12, 0.14, (rise - 0.4) * f + 0.4));
  }
}

function entrance(k: Kit, s: Site) {
  const R = 4.9, YS = 11.6, ZC = 685.1;
  for (const d of s.doors) if (Math.abs(d.at[0] - CX) < 14 && d.at[1] < 700) d.done = true;
  for (const [x0, x1] of [[-766, CX - R], [CX + R, -737.6]]) {
    block(k, brick, x0, ZF, x1, 696.5, TOWER, roof);
    k.band(white, rect(x0, ZF, x1, 696.5), TOWER - 0.3, TOWER + 0.15, 0.08);
    const sd = sides(x0, ZF, x1, 696.5), inner = x0 < CX;
    for (const e of [sd.N, inner ? sd.W : sd.E]) {
      if (e !== sd.N && !inner) continue;
      k.on(e, () => {
        strip(k, stone, 0, e.len, 10.1, 10.3, 0.06);
        strip(k, stone, 0, e.len, 6.4, 7.5, 0.08);
        strip(k, stone, 0, e.len, -3, FL + 1.6, 0.08);
        strip(k, white, 0, e.len, 5.4, 5.8, 0.1);
      });
    }
    k.on(sd.N, () => {
      const u = inner ? 0 : sd.N.len, dir = inner ? 1 : -1, a = Math.min(u, u + dir * 2.6), b = Math.max(u, u + dir * 2.6);
      k.panel(white, inner ? a : a - 0.3, FL, inner ? b + 0.3 : b, 10.6, 0.12);
      glaze(k, glass, white, a + 0.1, FL, b - 0.1, 10.4, 0.9, 1.2, 0.16);
      const c0 = inner ? 2.8 : sd.N.len - 6.6, c1 = c0 + 3.8;
      for (let i = 0; i < 3; i++) glaze(k, glass, white, c0 + i * 1.3, 9.4, c0 + i * 1.3 + 1.05, 10, 1.1, 1, 0.1);
      const f0 = inner ? 0 : sd.N.len - 7, f1 = f0 + 7;
      k.box(white, f0, EYEBROW, 0, f1, EYEBROW + 0.55, 3.4, 'n', roofLink);
      const px = inner ? f1 - 0.4 : f0 + 0.4;
      k.relief(white, f0, EYEBROW - 0.3, f1, EYEBROW, 0.2, 2.9);
      if (k.mid) k.cbox(white, px, 4.6, 3.05, 0.28, EYEBROW - 4.6, 0.28, 'bt');
      k.cbox(brick, px, -3, 3.05, 0.9, 7.4, 0.9);
      k.cbox(stone, px, 3.9, 3.05, 1, 0.7, 1, '');
      k.cbox(stone, px, 1.2, 3.05, 1, 0.3, 1, '');
      k.solid(px - 0.45, -3, 2.6, px + 0.45, 4, 3.5);
      if (k.hi) for (let q = 1; q < 7; q += 1.8) k.box(rib, f0 + q, EYEBROW - 0.18, 0, f0 + q + 0.2, EYEBROW, 3, 'nt');
    });
  }
  k.box(white, CX - R, -3, ZF, CX + R, YS, 696, 'bn');
  k.solid(CX - R, -3, ZF, CX + R, YS, 696);
  k.face(CX, ZF, 0, -1, () => {
    k.archPanel(white, 0, 0, 2 * R, YS + R, 0);
    k.archPanel(glass, 0, FL, 2 * R - 0.3, YS + R - FL - 0.15, 0.05);
    for (const y of [FL + 2.9, 8.6, 10.2]) strip(k, white, -R, R, y - (y < 5 ? 0 : 0.2), y + (y < 5 ? 1.3 : 0.25), 0.2);
    if (k.mid) {
      for (const u of [-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6]) {
        const top = YS + Math.sqrt(Math.max(0, (R - 0.2) ** 2 - u * u)), t = Math.abs(Math.abs(u) - 1.2) < 0.01 || Math.abs(Math.abs(u) - 3.6) < 0.01 ? 0.22 : 0.06;
        strip(k, white, u - t, u + t, FL + 4.2, top, 0.14);
      }
      for (const y of [6.6, 7.6, 9.4, YS, YS + 1.2, YS + 2.4, YS + 3.5]) {
        const h = y > YS ? Math.sqrt(R * R - (y - YS) ** 2) - 0.2 : R;
        k.panel(white, -h, y - 0.05, h, y + 0.05, 0.13);
      }
      for (const u0 of [-4.3, -1.5, 2.3]) for (let i = 0; i < (u0 === -1.5 ? 3 : 2); i++) {
        const a = u0 + i, b = a + 1;
        k.relief(white, a, FL, a + 0.1, FL + 2.9, 0.16); k.relief(white, b - 0.1, FL, b, FL + 2.9, 0.16);
        k.relief(white, a, FL + 2.3, b, FL + 2.45, 0.16); k.relief(white, a, FL, b, FL + 0.25, 0.16);
        if (k.hi) k.relief(M.steel, a + 0.15, FL + 1, b - 0.15, FL + 1.06, 0.22);
      }
      k.light([0, FL + 3, 2.5], 0xffd8a8, 1.6, 22);
    }
    const W = 2 * R - 1.2, run = 0.4, depth = ZF - ZC - 1.8;
    k.steps(conc, 0, W, FL, depth, run);
    const end = depth + Math.round((FL - Math.min(0, s.ground(CX, ZC))) / 0.16) * run;
    for (const f of [-0.5, -1 / 6, 1 / 6, 0.5]) if (k.mid) k.rail(M.steel, [f * (W - 0.2), FL, depth + 0.2], [f * (W - 0.2), Math.min(0, s.ground(CX, ZC)) + 0.1, end], 0.9);
    for (const sg of [-1, 1]) {
      const x = sg * (R + 0.2), z = depth + 0.3;
      k.cbox(stone, x, -3, z, 1.7, 3 + FL + 1.1, 1.7);
      k.cbox(brick, x, -3, z, 1.6, 3 + FL + 0.4, 1.6);
      k.cbox(stone, x, FL + 0.35, z, 1.8, 0.8, 1.8, '');
      k.cbox(brick, x, FL + 0.55, z, 1.84, 0.35, 1.84, 'bt');
      k.cyl(column, x, FL + 1.1, z, 0.6, YS - FL - 1.3, 18, 0.55);
      k.solid(x - 0.8, -3, z - 0.8, x + 0.8, YS, z + 0.8);
      k.box(white, x - 0.25, YS - 0.3, 0, x + 0.25, YS + 0.15, ZF - ZC, 'n');
      if (k.mid) k.beam(white, [x, YS - 1.6, z], [x, YS, ZF - ZC - 0.4], 0.16);
      const g = (a: number, b: number, top: number, d0: number, d1: number) => {
        const p = sg * a, q = sg * b;
        k.box(stone, Math.min(p, q), -3, d0, Math.max(p, q), top, d1, 'b', shrub);
        k.solid(Math.min(p, q), -3, d0, Math.max(p, q), top, d1);
        if (k.mid) for (let t = a + 1; t < b - 0.5; t += k.pick(1.7, 3, 9)) k.ball(shrub, sg * t, top + 0.3, (d0 + d1) / 2, 1.1, 0.8, Math.min(1.1, (d1 - d0) / 2), 8);
      };
      g(6.4, 13.5, 0.3, depth + 1.6, 9.2);
    }
  });
  vaultShell(k, R + 0.4, YS, R, ZC, ZF, true);
}

function walkway(k: Kit, x0: number, z0: number, x1: number, z1: number, open: boolean, from = x0, to = x1) {
  k.box(white, x0, WALK, z0, x1, WALK + 0.45, z1, '', roofLink);
  const n = Math.round((to - from) / 7);
  for (let i = 0; i <= n; i++) {
    const x = from + 0.4 + ((to - from - 0.8) * i) / n;
    for (const z of open ? [z0 + 0.35, z1 - 0.35] : [z0 + 0.35]) {
      if (k.lo && i % 2) continue;
      k.cbox(white, x, -3, z, 0.32, WALK + 3, 0.32, 'bt');
      k.solid(x - 0.2, -3, z - 0.2, x + 0.2, WALK, z + 0.2);
    }
  }
  if (k.hi) k.box(M.lamp, x0 + 2, WALK - 0.04, (z0 + z1) / 2 - 0.1, x1 - 2, WALK, (z0 + z1) / 2 + 0.1, 't');
}

const LEVEL = 6, REACH = [52, 34];
const footY = (s: Site, i: number) => { const x = CX + (i ? 1 : -1) * REACH[i]; return Math.max(-2.5, Math.min(s.ground(x, ZW + 0.6), s.ground(x, 692)) - 0.1); };
function deckY(dx: number, s: Site) {
  const i = dx < 0 ? 0 : 1, t = Math.min(1, Math.max(0, (Math.abs(dx) - LEVEL) / (REACH[i] - LEVEL)));
  return FL + (footY(s, i) - FL) * t;
}

function raisedWalk(k: Kit, s: Site) {
  const seg = (x0: number, x1: number, z0: number, z1: number) => {
    const y0 = deckY(x0 - CX, s), y1 = deckY(x1 - CX, s);
    const top: V3[] = [[x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1]];
    k.polyTo(conc, top, [0, 1, 0]);
    for (const [z, n] of [[z0, -1], [z1, 1]]) {
      const q: V3[] = [[x0, -3, z], [x1, -3, z], [x1, y1, z], [x0, y0, z]];
      k.polyTo(stone, q, [0, 0, n]);
      k.solidQuad(q[0], q[1], q[2], q[3]);
    }
    k.at(x0, 0, 0, Math.PI / 2, () => k.ramp(-z1, -z0, 0, x1 - x0, y0, y1));
  };
  const L0 = CX - LEVEL, L1 = CX + LEVEL, F0 = CX - REACH[0], F1 = CX + REACH[1];
  seg(L0, CX - 4.3, ZW, ZF); seg(CX + 4.3, L1, ZW, ZF);
  seg(F0, L0, ZW, ZS); seg(L1, F1, ZW, 694.8);
  for (const [x, z] of [[L0, ZS], [L1, 694.8]]) k.solidQuad([x, -3, ZF], [x, -3, z], [x, FL, z], [x, FL, ZF]);
  for (const [a, b] of [[L0, CX - 4.3], [CX + 4.3, L1]]) { k.rail(M.steel, [a, FL, ZW + 0.1], [b, FL, ZW + 0.1], 1); k.solidQuad([a, FL, ZW], [b, FL, ZW], [b, FL + 1, ZW], [a, FL + 1, ZW]); }
  const rail = (x0: number, x1: number, z: number) => {
    const a: V3 = [x0, deckY(x0 - CX, s), z], b: V3 = [x1, deckY(x1 - CX, s), z];
    k.rail(M.steel, a, b, 1);
    k.solidQuad([x0, a[1], z], [x1, b[1], z], [x1, b[1] + 1, z], [x0, a[1] + 1, z]);
  };
  for (const z of [ZW + 0.35, ZS - 0.35]) rail(F0 + 14, L0, z);
  rail(L1, F1 - 8, ZW + 0.1);
  const bank = (x: number): [V3, V3] => [[x, deckY(x - CX, s) - 0.35, ZW], [x, s.ground(x, ZW - 2.6) - 0.1, ZW - 2.6]];
  for (const [x0, x1, dir] of [[F0 + 6, CX - 6, 1], [CX + 6, F1 - 2, -1]]) {
    const n = k.pick(6, 3, 1), at = (i: number) => bank(x0 + ((x1 - x0) * i) / n);
    for (let i = 0; i < n; i++) { const [a, b] = at(i), [c, d] = at(i + 1); k.polyTo(turf, [a, c, d, b], [0, 1, -0.5]); }
    const [t, f] = at(dir > 0 ? n : 0);
    k.polyTo(stone, [t, f, [t[0], f[1] - 0.5, t[2]]], [dir, 0, 0]);
    if (k.mid) for (let x = 8; x < 20; x += k.pick(2.2, 4, 9)) {
      const [m, o] = bank(CX - dir * x);
      k.ball(shrub, m[0], (m[1] + o[1]) / 2 + 0.4, ZW - 1.3, 1.2, 0.9, 1, 8);
    }
  }
}

function pavilion(k: Kit, x0: number, z0: number, x1: number, z1: number, h: number) {
  const P = 1.5, under = h - 1.6;
  for (const x of [x0, x1 - P]) for (const z of [z0, z1 - P]) {
    block(k, brick, x, z, x + P, z + P, under + 0.1);
    if (k.mid) k.box(stone, x - 0.06, -3, z - 0.06, x + P + 0.06, 1, z + P + 0.06, 'b');
  }
  k.box(brick, x0, under, z0, x1, h, z1, 't', roof);
  k.box(white, x0 - 0.3, h, z0 - 0.3, x1 + 0.3, h + 0.4, z1 + 0.3, '', roof);
  if (k.mid) k.band(stone, rect(x0, z0, x1, z1), under, under + 0.35, 0.06);
  k.solid(x0, under, z0, x1, h + 0.4, z1);
}

export default {
  key: 'athletics_arc', name: 'Activities and Recreation Center', ids: ['osm:way/137367429'], match: /(?!)/,
  ref: [-855.6, 691.1, -653.5, 801.1], absorbs: [[-790, 690.8]], view: [0, -1], height: 12, range: 1.3, ownCollision: true,
  doors: [{ at: [-751.6, 691.2], main: true }],
  build(k, s) {
    entrance(k, s);
    block(k, brick, -760, 733.5, -740.5, 794, SPINE, roof);
    block(k, brick, -757.8, 696, -740.5, 733.5, SPINE, roof);
    k.band(stone, rect(-760, 733.5, -740.5, 794), SPINE - 0.3, SPINE + 0.3, 0.12);
    const w = wallFace([-757.8, 696.5], [-757.8, 733.2], -1, 0);
    k.on(w, () => { glaze(k, poolGlass, white, 1, 0.4, w.len - 1, SPINE - 0.8, 2, 2.1); strip(k, stone, 0, w.len, SPINE - 0.4, SPINE + 0.2, 0.15); });
    vaultShell(k, 6, SPINE, 6.2, 695, 733, false);
    for (const [z, nz] of [[695, -1], [733, 1]] as const) k.face(CX, z, 0, nz, () => k.poly(nz < 0 ? glass : shellM, arch(0, SPINE, 6, 6.2, k.pick(14, 8, 6)).map(([x, y]): V3 => [x, y, 0])));
    vaultShell(k, 3, SPINE, 1.5, 757, 777.5, false);
    for (const [z, nz] of [[757, -1], [777.5, 1]] as const) k.polyTo(shellM, arch(CX, SPINE, 3, 1.5, 6).map(([x, y]): V3 => [x, y, z]), [0, 0, nz]);
    for (const [x0, x1] of [[-768.2, -760], [-740.5, -733.6]]) { block(k, brick, x0, 784.5, x1, 793.9, SPINE, roof); k.band(stone, rect(x0, 784.5, x1, 793.9), SPINE - 0.3, SPINE + 0.3, 0.12); }
    k.face(CX, 794, 0, 1, () => {
      glaze(k, glass, white, -5, -1.8, 5, 2.6, 1.25, 2.2);
      k.box(white, -6, 2.7, 0, 6, 3.2, 1.8, 'n', roofLink);
      glaze(k, clerestory, frameD, -2, 6, 2, 10, 1.3, 2);
      strip(k, stone, -16.6, 18, 2.6, 3, 0.03);
    });

    block(k, brick, -740.5, 694.8, -688, 727.5, HALL, roof);
    block(k, brick, -740.5, 727.5, -713, 749, HALL, roof);
    k.band(stone, rect(-740.5, 694.8, -688, 727.5), HALL - 0.25, HALL + 0.3, 0.1);
    const nw = wallFace([-740.5, 694.8], [-688, 694.8], 0, -1);
    k.on(nw, () => {
      strip(k, stone, 0, nw.len, 6.3, 7, 0.08);
      for (let u = 2; u < nw.len - 10; u += 13) { glaze(k, glass, white, u + 1, 0.8, u + 10, 4.6, 1.5, 1.9); glaze(k, glass, white, u + 3, 7.5, u + 8, 8.5, 1.25, 1); }
    });
    k.polyTo(shellM, [[-713, 7.4, 730.5], [-688, 7.4, 730.5], [-688, 10.3, 727.5], [-713, 10.3, 727.5]], [0, 1, 1]);
    for (const [x, z] of [[-733, 733], [-725, 737], [-718, 732], [-733, 739], [-719, 742], [-744, 762], [-744, 770], [-756, 742]]) k.hvac(x, x < -740 ? SPINE : HALL, z, 2.4, 2, 1.4);

    const g1 = hall(k, s, -688, 693.4, -653.9, 799.1, [725, 761]);
    gymWall(k, g1.S); gymWall(k, g1.E); gymWall(k, g1.N);
    gymWall(k, g1.W.sub(g1.W.u(0, 727.5), g1.W.len));
    const g2 = hall(k, s, -740.5, 749, -699.5, 784.3, []);
    gymWall(k, g2.S); gymWall(k, g2.E);
    const g3 = hall(k, s, -800.5, 750.5, -760, 785.2, [], roofLight);
    gymWall(k, g3.S); gymWall(k, g3.W); gymWall(k, g3.N);
    block(k, brick, -773.5, 736, -760, 750.5, HALL - 0.2, roof);
    const pw = hall(k, s, -855.3, 724.5, -820.3, 800.9, [762]);
    gymWall(k, pw.S); gymWall(k, pw.E); gymWall(k, pw.N); gymWall(k, pw.W);
    k.box(link, -842, HALL, 747, -832, 14.4, 757, 'b', roofLink);
    for (const [x, z] of [[-827, 770], [-827, 778], [-848, 790]]) k.hvac(x, HALL + 0.4, z, 2, 2, 1.2);

    s.adopt(sides(-820.3, 735, -800.5, 785.4), 2.5);
    block(k, link, -820.3, 735, -800.5, 785.4, LOW, roofLink);
    block(k, link, -800.5, 735, -773.5, 750.5, LOW, roofLink);
    block(k, link, -713, 727.5, -688, 749, LOW, roofLink);
    block(k, link, -699.5, 749, -688, 784, LOW, roofLink);
    const lk = (a: P2, b: P2, nx: number, nz: number, g: Mat) => { const e = wallFace(a, b, nx, nz); s.adopt([e], 3); k.on(e, () => { glaze(k, g, white, 1, 0.8, e.len - 1, 3.8, 1.5, 1.5); strip(k, white, 0, e.len, LOW - 0.3, LOW, 0.1); }); };
    lk([-820.3, 735], [-773.5, 735], 0, -1, poolGlass);
    lk([-820.3, 785.4], [-800.5, 785.4], 0, 1, glass);
    lk([-699.5, 784], [-688, 784], 0, 1, glass);

    walkway(k, -807, ZW, -762.5, ZS, true, -807, -766);
    walkway(k, -741.2, ZW, -687, 694.7, false, -737.6, -687);
    raisedWalk(k, s);
    pavilion(k, -816.2, 687.6, -806.6, 695.4, 6.8);
    pavilion(k, -687, 685.9, -679.2, 693.2, 7.2);
    serviceDoors(k, s, leaf, stone, () => true, (x, z) => z < 700);
  },
} satisfies Model;
