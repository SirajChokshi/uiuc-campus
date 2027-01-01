import { M, mat, rect, sides, tint, type Edge, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { bays, roofAt, roofX } from './_util.ts';

const wall = mat('wood', 0x6f604f, { r: 0.9 });
const seam = mat('plain', 0x3a3028, { r: 0.95 });
const board = mat('wood', 0x77654f, { r: 0.9 });
const timber = mat('wood', 0x6a5644, { r: 0.9 });
const rail = mat('wood', 0x9a8a74, { r: 0.9 });
const deck = mat('wood', 0x7a6650, { r: 0.9 });
const plank = mat('wood', 0x8a5232, { r: 0.85 });
const shingle = mat('slate', 0x6b6760, { r: 0.95 });
const brick = mat('brick', 0x8a5c4a);
const floor = mat('concrete', 0xa39e93);
const notice = mat('plain', 0x6fa8c8, { r: 0.7 });


const L = 6.2, W = 4.9, E = 2.9, R = 5.4, ROOM = 1.0, SIDE = 1.5, Y = 0.12;
const prof: P2[] = [[W + 0.6, E - 0.3], [0, R], [-W - 0.6, E - 0.3]];
const COURSE = 0.24;

function log(k: Kit, m: Mat, u0: number, u1: number, y: number) {
  if (u1 - u0 < 0.05) return;
  const h = COURSE;
  if (!k.hi) { k.panel(m, u0, y + 0.04, u1, y + h, 0.03); return; }
  const P: P2[] = [[0, 0], [0.07, h * 0.3], [0.07, h * 0.7], [0, h]];
  for (let i = 0; i < 3; i++) {
    const [d0, a] = P[i], [d1, b] = P[i + 1];
    k.quad(i === 0 ? tint(m, 0.82) : m, [u0, y + a, d0], [u1, y + a, d0], [u1, y + b, d1], [u0, y + b, d1]);
  }
}

function logs(k: Kit, e: Edge, gaps: [number, number, number][] = []) {
  k.wall(k.lo ? wall : seam, e, 0, E);
  if (k.lo) return;
  k.on(e, () => {
    for (let i = 0, y = Y; y < E - 0.1; i++, y += COURSE) {
      const m = tint(wall, 0.9 + ((i * 7) % 5) * 0.05);
      let u = -0.04;
      for (const [a, b, t] of gaps) if (y < t) { log(k, m, u, a, y); u = b; }
      log(k, m, u, e.len + 0.04, y);
    }
  });
}

function plankDoor(k: Kit, c: number) {
  const a = c - 0.48, b = c + 0.48, t = Y + 2.1;
  k.panel(plank, a, Y, b, t, 0.02);
  if (k.lo) return;
  k.relief(timber, a - 0.12, Y, a, t + 0.12, 0.1); k.relief(timber, b, Y, b + 0.12, t + 0.12, 0.1); k.relief(timber, a, t, b, t + 0.12, 0.1);
  if (!k.hi) return;
  for (let i = 1; i < 6; i++) k.panel(seam, a + i * 0.16 - 0.01, Y, a + i * 0.16 + 0.01, t, 0.03);
  k.relief(M.iron, b - 0.16, Y + 1, b - 0.1, Y + 1.12, 0.07, 0.02);
}

function guard(k: Kit, ax: number, az: number, bx: number, bz: number) {
  for (const h of [0.95, 0.55]) k.beam(rail, [ax, Y + h, az], [bx, Y + h, bz], 0.08, 0.2);
  k.solid(Math.min(ax, bx) - 0.1, -1, Math.min(az, bz) - 0.1, Math.max(ax, bx) + 0.1, 1.1, Math.max(az, bz) + 0.1);
}

function bench(k: Kit, x0: number, x1: number, z: number) {
  if (k.lo) return;
  k.box(rail, x0, Y + 0.42, z - 0.2, x1, Y + 0.5, z + 0.2, '');
  for (const x of [x0 + 0.3, x1 - 0.3]) k.box(timber, x - 0.06, Y, z - 0.16, x + 0.06, Y + 0.42, z + 0.16, 'bt');
}

function gableWall(k: Kit, x: number, s: number, z0: number, z1: number, y0: number) {
  k.face(x, 0, s, 0, () => {
    const [a, b] = s < 0 ? [z0, z1] : [-z1, -z0];
    k.extrude(board, [[a, y0], [b, y0], [b, roofAt(prof, b)], [0, R], [a, roofAt(prof, a)]], -0.15, 0, [], true);
    if (k.lo) return;
    const step = k.hi ? 0.28 : 0.84;
    for (let u = a + 0.14, i = 0; u < b - 0.05; u += step, i++) {
      const t = roofAt(prof, u) - 0.12;
      if (t > y0 + 0.1) k.panel(tint(board, i % 2 ? 0.72 : 0.85), u, y0, u + 0.05, t, 0.015);
    }
  });
}

const model: Model = {
  key: 'residence_halls_illini_grove_shelter',
  name: 'Seward Staley Illini Grove',
  ids: ['osm:way/1317229993'],
  match: /(?!)/,
  ref: [594.9, 713.7, 610.3, 729],
  height: E,
  ownCollision: true,
  view: [-0.6, -0.8],
  doors: [{ at: [603, 716], main: true }],
  build(k, s) {
    k.at(603, 0, 722.6, -Math.PI / 2, () => {
      k.box(floor, -L - 0.15, -2, -W - 0.15, L + 0.15, Y, W + 0.15);
      k.solid(-L - 0.15, -3, -W - 0.15, L + 0.15, Y, W + 0.15);
      const X = L + 0.5, O = W + 0.6, low = E - 0.3;
      roofX(k, shingle, deck, -X, X, prof, 0.16);
      k.ramp(-X, X, O, 0, low, R); k.ramp(-X, X, 0, -O, R, low);
      if (k.mid) {
        const n = k.hi ? 16 : 6;
        for (const sg of [-1, 1]) {
          for (let i = 1; i < n; i++) {
            const f = i / n, z = sg * O * f, y = R + (low - R) * f;
            const q: V3[] = [[-X, y, z], [X, y, z], [X, y + 0.05, z], [-X, y + 0.05, z]];
            k.polyTo(tint(shingle, 0.7), q, [0, 0, sg]);
            k.polyTo(tint(shingle, i % 3 ? 1.04 : 0.94), [[-X, y + 0.05, z], [X, y + 0.05, z], [X, y + ((R - low) / n) * 0.9, z - (sg * O * 0.9) / n], [-X, y + ((R - low) / n) * 0.9, z - (sg * O * 0.9) / n]], [0, 1, sg]);
          }
          for (const x of [-X, X]) k.beam(timber, [x, low - 0.1, sg * O], [x, R - 0.1, 0], 0.08, 0.26);
        }
        k.beam(tint(shingle, 0.85), [-X, R, 0], [X, R, 0], 0.4, 0.1);
      }

      const room = sides(ROOM, -W, L, SIDE);
      const eastDoor = room.N.u(L - 1.3, -W), southDoor = room.E.u(L, 0.3);
      logs(k, room.N, [[eastDoor - 0.6, eastDoor + 0.6, Y + 2.2]]);
      logs(k, room.E, [[southDoor - 0.6, southDoor + 0.6, Y + 2.2]]);
      logs(k, room.S); logs(k, room.W);
      k.on(room.N, () => {
        plankDoor(k, eastDoor);
        if (k.mid) { const u = room.N.u(ROOM + 0.5, -W); k.relief(M.steel, u - 0.2, 1.0, u + 0.2, 1.15, 0.35); k.relief(M.steel, u - 0.04, Y, u + 0.04, 1.0, 0.14); }
      });
      k.on(room.E, () => plankDoor(k, southDoor));
      k.on(room.S, () => {
        for (const c of [1.6, 3.0]) { k.relief(timber, c - 0.6, 1.1, c + 0.6, 2.3, 0.12); k.panel(notice, c - 0.5, 1.2, c + 0.5, 2.2, 0.14); }
      });
      k.solid(ROOM, -3, -W, L, R, SIDE);
      gableWall(k, L, 1, -W, W, E);
      gableWall(k, ROOM, -1, -W, SIDE, E);
      k.box(wall, ROOM, E - 0.05, SIDE - 0.12, L, roofAt(prof, SIDE), SIDE, 'b');
      if (k.hi) for (let i = 0, y = Y + COURSE / 2; y < E - 0.15; i++, y += COURSE) {
        const m = tint(wall, 1.05);
        for (const [x, z] of [[L, -W], [L, SIDE], [ROOM, -W]]) {
          if (i % 2) k.tube(m, [[x, y, z - 0.2], [x, y, z + 0.2]], 0.12, 6);
          else k.tube(m, [[x - 0.2, y, z], [x + 0.2, y, z]], 0.12, 6);
        }
      }

      const F = -L + 0.15, B = L - 0.15, G = W - 0.15, P = 1.6;
      const bay = (ROOM - F) / 3, xs = [F, F + bay, F + 2 * bay, ROOM], mid = (ROOM + B) / 2;
      gableWall(k, -L, -1, -W, W, E - 0.05);
      for (const x of [F, B]) k.box(timber, x - 0.15, E - 0.3, -W, x + 0.15, E, W, '');
      for (const [z, end] of [[-G, ROOM], [G, L]]) {
        k.box(timber, -L, E - 0.3, z - 0.15, end, E + 0.05, z + 0.15, '');
        k.box(timber, -L, E, z - 0.1, end, E + 0.12, z + 0.1, 'b');
      }
      const posts: P2[] = [[F, -G], [F, -P], [F, P], [F, G], ...xs.slice(1, 3).flatMap((x): P2[] => [[x, -G], [x, G]]), [ROOM, G], [mid, G], [B, G], [B, SIDE + 0.15]];
      for (const [x, z] of posts) {
        k.cbox(timber, x, Y, z, 0.26, E - 0.25, 0.26, 'bt');
        k.solid(x - 0.14, 0, z - 0.14, x + 0.14, E, z + 0.14);
        if (k.lo) continue;
        for (const d of [-1, 1]) {
          if ((x === F || x === B) && Math.abs(z + d * 0.8) < W && (x === F || z + d > SIDE)) k.beam(timber, [x, E - 1.05, z], [x, E - 0.25, z + d * 0.75], 0.14);
          if (Math.abs(z) === G && Math.abs(x + d * 0.8) < L) k.beam(timber, [x, E - 1.05, z], [x + d * 0.75, E - 0.25, z], 0.14);
        }
      }
      for (const sg of [-1, 1]) guard(k, F, sg * P, F, sg * G);
      guard(k, F, -G, F + bay, -G);
      guard(k, F, G, ROOM, G);
      guard(k, B, SIDE, B, G);
      bench(k, F + 0.2, F + bay - 0.2, -G + 0.35);
      bench(k, F + 0.2, ROOM - 0.2, G - 0.35);
      if (k.mid) {
        for (const x of xs.slice(1, 3)) {
          k.box(timber, x - 0.1, E - 0.25, -G, x + 0.1, E, G, 'ns');
          if (k.hi) k.cbox(timber, x, E, 0, 0.16, R - E - 0.2, 0.16, 'bt');
        }
        k.box(timber, -L, R - 0.45, -0.1, L, R - 0.15, 0.1, 'tew');
        for (const x of bays(-L, L, k.hi ? 18 : 8)) for (const sg of [-1, 1]) k.beam(timber, [x, low - 0.24, sg * (O - 0.05)], [x, R - 0.26, 0], 0.1, 0.2);
      }
      const lampX = xs[1];
      k.cbox(M.lamp, lampX, E - 0.45, 0, 0.3, 0.2, 0.3, 't');
      k.light([lampX, 2.4, 0], 0xffc98a, 0.9, 10);

      const C = ROOM + 0.6;
      k.box(brick, C - 0.5, E, -0.55, C + 0.5, 6.0, 0.55);
      if (k.mid) { k.box(M.concrete, C - 0.58, 6.0, -0.63, C + 0.58, 6.12, 0.63, ''); k.cap(M.shadow, rect(C - 0.3, -0.35, C + 0.3, 0.35), 6.13); }
    });
    for (const d of s.doors) d.done = true;
  },
};
export default model;
