import { circle, M, mat, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const shingle = mat('slate', 0xc4c1b6, { r: 0.9 });
const trim = mat('plain', 0xe4e2da, { r: 0.6 });
const leaf = mat('plain', 0xc9c6ba, { r: 0.7 });
const brick = mat('brick', 0x7a4b3e);
const roof = mat('slate', 0x5c5e63, { r: 0.75 });
const glass = mat('glass', 0x2f3a40);
const white = mat('slate', 0xdedbd2, { r: 0.9 });
const boards = mat('plain', 0xd2cec3, { r: 0.9 });
const redBrick = mat('brick', 0x9a5444);
const shake = mat('slate', 0x5e5654, { r: 0.85 });
const turf = mat('grass', 0x6f8a4a);

const dir = (a: number): [number, number] => [Math.sin(a), -Math.cos(a)];
const gap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

function slideDoor(k: Kit, w: number, h: number, y0 = -1) {
  const back: Mat = tint(trim, 0.9);
  k.box(back, -w / 2 - 0.25, y0, -0.6, w / 2 + 0.25, h + 0.25, 0.1, 'n');
  if (!k.mid) return k.panel(tint(leaf, 0.85), -w / 2, 0, w / 2, h, 0.2);
  const n = 4, lw = w / n;
  for (let i = 0; i < n; i++) {
    const x0 = -w / 2 + i * lw;
    k.relief(leaf, x0 + 0.03, 0, x0 + lw - 0.03, h, 0.1, 0.1);
    const gx0 = x0 + lw * 0.22, gx1 = x0 + lw * 0.78, gy0 = h * 0.58, gy1 = h * 0.9;
    k.panel(glass, gx0, gy0, gx1, gy1, 0.23);
    if (k.hi) {
      for (let c = 1; c < 3; c++) { const x = gx0 + ((gx1 - gx0) * c) / 3; k.panel(trim, x - 0.02, gy0, x + 0.02, gy1, 0.25); }
      for (let c = 1; c < 4; c++) { const y = gy0 + ((gy1 - gy0) * c) / 4; k.panel(trim, gx0, y - 0.02, gx1, y + 0.02, 0.25); }
    }
  }
  if (k.hi) k.relief(M.iron, -w / 2 - 1.4, h + 0.05, w / 2 + 1.4, h + 0.13, 0.18, 0.1);
}

type Face = (a: number, fn: (y: number) => void, out?: number) => void;
interface Drum { x: number; z: number; r: number; eave: number }
const WIN = { frame: trim, trim, lit: 0, glass };
const pane = (k: Kit, y: number, w: number, h: number, cols = 3, rows = 4, x = 0) => k.win(x, y, { ...WIN, w, h, cols, rows });

function facer(k: Kit, b: Drum, base: number): Face {
  return (a, fn, out = 0) => {
    const [dx, dz] = dir(a);
    const y = k.groundAt(b.x + dx * (b.r + 1.5), b.z + dz * (b.r + 1.5)) - base;
    k.face(b.x + dx * (b.r + out), b.z + dz * (b.r + out), dx, dz, () => fn(y), base);
  };
}

function bell(k: Kit, b: Drum, base: number, prof: P2[], m: Mat) {
  const seg = 48, er = b.r + 0.75;
  k.lathe(tint(trim, 0.7), b.x, base, b.z, [[b.r, b.eave], [er, b.eave - 0.25]], seg);
  k.lathe(trim, b.x, base, b.z, [[er, b.eave - 0.25], [er, b.eave - 0.08]], seg);
  const all: P2[] = [[er, b.eave - 0.08], ...prof];
  for (let i = 0; i < all.length - 1; i++) k.lathe(m, b.x, base, b.z, [all[i], all[i + 1]], seg);
  k.solidPrism(circle(b.x, b.z, b.r, 20), base - 4, base + b.eave);
}

function plankDoors(k: Kit, w: number, h: number, leaves = 2) {
  k.box(white, -w / 2 - 0.3, 0, -0.9, w / 2 + 0.3, h + 0.3, 0.12, 'nb');
  k.panel(leaf, -w / 2, 0, w / 2, h, 0.16);
  if (k.mid) for (let i = 1; i < leaves; i++) { const x = -w / 2 + (i * w) / leaves; k.panel(tint(leaf, 0.6), x - 0.03, 0, x + 0.03, h, 0.18); }
}

const soffitM = tint(trim, 0.75);

function hood(k: Kit, w: number, y: number, d: number) {
  const x = w / 2;
  k.polyTo(shake, [[-x, y + 0.7, -0.8], [x, y + 0.7, -0.8], [x, y, d], [-x, y, d]], [0, 1, 1]);
  k.polyTo(soffitM, [[-x, y + 0.6, -0.8], [x, y + 0.6, -0.8], [x, y - 0.08, d], [-x, y - 0.08, d]], [0, -1, 0]);
  if (k.mid) for (const s of [-1, 1]) k.beam(trim, [s * (x - 0.5), y - 1.1, -0.3], [s * (x - 0.5), y, d - 0.2], 0.14);
}

function eastBarn(k: Kit, b: Drum, base: number) {
  const seg = 48, plinth = 2.3, door = 0, mow = 5.0, face = facer(k, b, base);
  k.lathe(brick, b.x, base, b.z, [[b.r + 0.04, -4], [b.r + 0.04, plinth]], seg);
  k.lathe(shingle, b.x, base, b.z, [[b.r, plinth], [b.r, b.eave]], seg);
  if (k.mid) k.lathe(trim, b.x, base, b.z, [[b.r + 0.1, plinth - 0.05], [b.r + 0.1, plinth + 0.12], [b.r, plinth + 0.18]], seg);
  bell(k, b, base, [[9.5, 9], [8.4, 11.2], [6.8, 13.2], [3.8, 14.6], [0, 15.4]], roof);
  face(door, (y) => k.at(0, y, 0, 0, () => {
    slideDoor(k, 4.8, Math.min(6.4, b.eave - 1.1 - y));
    k.box(M.concrete, -3, -1.5, 0, 3, 0.06, 1.6, 'nb');
  }));
  face(door + Math.PI, (y) => k.at(0, y, 0, 0, () => slideDoor(k, 3.6, Math.min(3.2, plinth - y + 1.2))));
  face(mow, () => k.at(0, b.eave - 4.2, 0, 0, () => slideDoor(k, 3, 3.2, -0.25)), 0.02);
  for (let i = 0; i < 14; i++) {
    const a = door + ((i + 0.5) / 14) * Math.PI * 2;
    if (gap(a, door) <= 0.38 || gap(a, door + Math.PI) <= 0.38) continue;
    face(a, (y) => {
      if (plinth - y > 1.5 && y > -2) pane(k, plinth - 1.35, 1, 0.9, 3, 2);
      if (i % 2 === 1 && gap(a, mow) > 0.3) pane(k, plinth + (b.eave - plinth) * 0.32, 0.95, 1.4);
    }, 0.05);
  }
}

function southBarn(k: Kit, b: Drum, base: number) {
  const door = 1.13, face = facer(k, b, base);
  k.lathe(boards, b.x, base, b.z, [[b.r, -4], [b.r, b.eave]], 48);
  bell(k, b, base, [[9.8, 6.2], [7.4, 10], [4.2, 12.2], [0, 13.2]], shake);
  for (const a of [door, door + Math.PI]) face(a, () => {
    k.box(boards, -4.5, -1, -1.4, 4.5, 4.1, 0.15, 'nb');
    k.solid(-4.5, -1, -1.4, 4.5, 4.1, 0.15);
    k.polyTo(shake, [[-4.7, 5.1, -1.4], [4.7, 5.1, -1.4], [4.7, 4.05, 0.6], [-4.7, 4.05, 0.6]], [0, 1, 1]);
    for (const s of [-4.5, 4.5]) k.polyTo(boards, [[s, 4.1, -1.3], [s, 5.05, -1.3], [s, 4.1, 0.15]], [Math.sign(s), 0, 0]);
    k.at(0, -0.1, 0.15, 0, () => {
      k.panel(leaf, -2.3, 0, 2.3, 3.8, 0.05);
      if (k.mid) {
        k.panel(tint(leaf, 0.6), -0.04, 0, 0.04, 3.8, 0.07);
        for (const x of [-3.4, 3.4]) pane(k, 1.7, 0.8, 1.1, 3, 2, x);
      }
    });
  });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    if (gap(a, door) < 0.58 || gap(a, door + Math.PI) < 0.58) continue;
    face(a, () => { pane(k, 1.8, 0.8, 1.15, 3, 2); pane(k, 4.1, 0.75, 0.8, 2, 2); }, 0.02);
  }
}

function westBarn(k: Kit, b: Drum, base: number) {
  const seg = 48, loft = 2.1, door = 1.13, stable = 1.68, wing = 3.92, face = facer(k, b, base);
  k.lathe(redBrick, b.x, base, b.z, [[b.r + 0.04, -4], [b.r + 0.04, loft]], seg);
  k.lathe(white, b.x, base, b.z, [[b.r, loft], [b.r, b.eave]], seg);
  if (k.mid) k.lathe(trim, b.x, base, b.z, [[b.r + 0.1, loft - 0.05], [b.r + 0.1, loft + 0.15], [b.r, loft + 0.2]], seg);
  bell(k, b, base, [[11, 9.5], [9.6, 13], [6.8, 15.7], [2.6, 17.2]], shake);

  const cy = base + 17.1, cr = 2.6;
  k.lathe(trim, b.x, cy - 0.3, b.z, [[cr, 0], [cr, 2.2]], 13, { flat: true });
  k.lathe(shake, b.x, cy + 1.85, b.z, [[cr + 0.35, 0], [0, 1.05]], 13, { flat: true });
  k.lathe(soffitM, b.x, cy + 1.85, b.z, [[0, 0], [cr + 0.35, 0]], 13);
  if (k.mid) {
    for (let i = 0; i < 4; i++) {
      const [dx, dz] = dir(0.6 + (i * Math.PI) / 2);
      k.face(b.x + dx * cr, b.z + dz * cr, dx, dz, () => {
        k.panel(tint(trim, 0.7), -0.45, 0.25, 0.45, 1.7, 0.02);
        if (k.hi) for (let s = 0; s < 7; s++) k.panel(trim, -0.45, 0.3 + s * 0.2, 0.45, 0.38 + s * 0.2, 0.04);
      }, cy);
    }
    k.cyl(M.iron, b.x, cy + 2.8, b.z, 0.04, 0.8, 5);
  }

  const a0 = Math.PI / 2 - 0.52, a1 = Math.PI / 2 + 0.36, ro = b.r + 4.3, top = base + loft - 0.1;
  k.lathe(redBrick, b.x, base - 4, b.z, [[ro, 0], [ro, loft + 3.9]], 12, { a0, a1 });
  k.lathe(mat('concrete', 0xcfcfcc), b.x, top, b.z, [[ro, 0], [b.r - 0.2, 0.1]], 12, { a0, a1 });
  for (const [a, s] of [[a0, -1], [a1, 1]] as P2[]) {
    const P = (r: number, y: number): V3 => [b.x + Math.cos(a) * r, y, b.z - Math.sin(a) * r];
    k.polyTo(redBrick, [P(b.r, base - 4), P(ro, base - 4), P(ro, top), P(b.r, top)], [-Math.sin(a) * s, 0, -Math.cos(a) * s]);
  }
  const arc = Array.from({ length: 7 }, (_, i) => a0 + ((a1 - a0) * i) / 6);
  const ring = (r: number) => arc.map((a): [number, number] => [b.x + Math.cos(a) * r, b.z - Math.sin(a) * r]);
  k.solidPrism([...ring(ro), ...ring(b.r - 0.5).reverse()], base - 4, top);

  face(door, () => {
    k.at(0, loft, 0, 0, () => {
      plankDoors(k, 3.8, 4);
      hood(k, 5.4, 4.3, 1.4);
    });
    const L = 4, F = 15, hw = 2.6, sp = 7, g = Math.min(loft - 0.3, k.terrain(0, F));
    k.box(M.concrete, -hw, -3, -0.5, hw, loft, L, 'nb');
    k.solid(-hw, -3, -0.5, hw, loft, L);
    if (k.mid) for (const s of [-1, 1]) k.rail(M.iron, [s * (hw - 0.1), loft, 0.2], [s * (hw - 0.1), loft, L], 1);
    k.polyTo(turf, [[-hw, loft, L], [hw, loft, L], [hw, g, F], [-hw, g, F]], [0, 1, 0]);
    k.ramp(-hw, hw, L, F, loft, g);
    for (const s of [-1, 1]) {
      const A: V3 = [s * hw, loft, L], B: V3 = [s * sp, g - 1, L + 1];
      for (const [C, D] of [[[s * hw, g, F], [s * (hw + 2), g - 0.8, F]], [[s * hw, loft, L - 2.5], [s * (sp - 1.5), g - 1, 0]]] as V3[][]) {
        k.polyTo(turf, [A, B, D, C], [0, 1, 0]);
        k.solidQuad(A, B, D, C);
      }
    }
  });

  face(stable, (y) => k.at(0, y, 0, 0, () => plankDoors(k, 1.3, Math.min(2.1, Math.max(1.7, loft - y - 0.25)), 1)), 0.05);

  const n = 28;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    if (gap(a, door) < 0.36 || gap(a, wing) < 0.42) continue;
    face(a, (y) => {
      if (gap(a, 0.08) > 0.5 && gap(a, stable) > 0.15 && loft - y > 1.4) pane(k, loft - Math.min(2.3, loft - y - 0.4), 1, Math.min(1.8, loft - y - 0.9));
      if (i % 3 === 0) { pane(k, loft + 1.5, 1.05, 2.1); pane(k, b.eave - 1.1, 1, 0.8, 3, 3); }
    }, 0.05);
  }

  const [dx, dz] = dir(wing);
  k.face(b.x, b.z, dx, dz, () => {
    k.box(redBrick, -3.3, -4, 9, 3.3, loft, 16.3, 'nbt');
    k.box(white, -3.3, loft, 9, 3.3, 5.6, 16.3, 'nb');
    k.gable(shake, -3.3, 9, 3.3, 16.3, 5.6, 2.5, 'z', white, 0.6);
    k.solid(-3.3, -4, 9, 3.3, 5.6, 16.3);
    const g = Math.min(loft - 1.6, k.terrain(0, 17));
    k.at(0, g, 16.3, 0, () => plankDoors(k, 2.8, loft - g - 0.3));
    k.at(0, loft, 16.3, 0, () => pane(k, 1.3, 1.1, 1.4));
  }, base);
}

const BARNS: (Drum & { build: (k: Kit, b: Drum, base: number) => void })[] = [
  { x: 260.5, z: 1524, r: 9.4, eave: 5.6, build: southBarn },
  { x: 316, z: 1504.35, r: 9.6, eave: 8.4, build: eastBarn },
  { x: 201.6, z: 1505.5, r: 10.7, eave: 9, build: westBarn },
];

export default {
  key: 'round_barns',
  name: 'Leah J. Wightman Round Barns',
  ids: ['osm:way/402079646'],
  match: /(?!)/,
  ref: [188, 1494.2, 212.9, 1519.3],
  absorbs: [[260.5, 1524], [316, 1504.35]],
  ownCollision: true,
  height: 20,
  range: 1.5,
  view: [0.5, -1],
  build(k, s) {
    for (const d of s.doors) d.done = true;
    for (const b of s.surveyed ? BARNS : BARNS.slice(2)) {
      let sum = 0;
      for (let i = 0; i < 8; i++) { const [dx, dz] = dir((i / 8) * Math.PI * 2); sum += s.ground(b.x + dx * b.r, b.z + dz * b.r); }
      b.build(k, b, sum / 8);
    }
  },
} satisfies Model;
