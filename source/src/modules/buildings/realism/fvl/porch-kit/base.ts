import { SURF, isBrick, isStone, mixc, shade as dim, type Surf } from '../../../mesh.ts';
import { FINISH, type Finish } from './finish.ts';
import type { Look } from './look.ts';
import { OPEN, wrap, type Lathe, type Pt } from './mesh.ts';
import { CAPSTONE, card, coat, newel, stone } from './parts.ts';

export type Steps = 'timber' | 'concrete' | 'cheeks';
export type Skirt = 'boards' | 'masonry';

export const CONCRETE: Surf = { c: 0xa8a49b, s: SURF.concrete };
const masonry = (s: number) => isBrick(s) || isStone(s) || s === SURF.block || s === SURF.block_split;

const FLOORS = [0x8a7f72, 0x7f8284, 0x857a6e, 0x7d827c];

export function footing(look: Look, turn: number, plinth: Surf, rise: number): { steps: Steps; skirt: Skirt; floor: Finish } {
  const heavy = look.column === 'tapered' || (look.cornice === 'eave' && look.column !== 'plain');
  const light = look.column === 'turned' || look.column === 'chamfered';
  const floor = { f: { c: FLOORS[turn % FLOORS.length], s: SURF.plain }, tag: FINISH.floor };
  if (heavy) return { steps: rise > 0.45 ? 'cheeks' : 'concrete', skirt: 'masonry', floor };
  if (light) return { steps: 'timber', skirt: masonry(plinth.s) && turn % 2 ? 'masonry' : 'boards', floor };
  return { steps: turn % 3 === 0 ? 'timber' : 'concrete', skirt: 'masonry', floor };
}

export interface Flight { a: number; b: number; g: number; n: number; r: number; t: number; land: number }

export function deck(L: Lathe, a: number, b: number, d: number, g: number, y: number, plinth: Surf, skirt: Skirt, wood: Finish, floor: Finish, fine: boolean) {
  L.frame(0, 0);
  const top = y - 0.04, low = g - 1.2;
  coat(L, floor);
  const rows = fine ? [0, 0.5, d + 0.03] : [0, d + 0.03], k = fine ? [0.6, 0.9, 1] : [0.7, 1];
  for (let i = 0; i < rows.length - 1; i++) {
    const V = (s: number, j: number) => L.v(s, y, rows[j], 0, 1, 0, k[j], rows[j], s);
    L.q(V(a - 0.03, i), V(b + 0.03, i), V(b + 0.03, i + 1), V(a - 0.03, i + 1));
  }
  coat(L, { f: floor.f, tag: FINISH.paint });
  wrap(L, a, b, d, [[0, top, 0.7], [0.03, top, 0.85], [0.03, y, 1]]);
  const shade = L.shade;
  L.shade = null;
  if (L.far && skirt === 'boards' && top - g > 0.2) {
    coat(L, { f: { c: mixc(dim(wood.f.c, 0.85), 0x2a2724, 0.38), s: SURF.plain }, tag: FINISH.paint });
    wrap(L, a, b, d, [[0, low, 0.75], [0, top, 0.7]]);
  } else if (skirt === 'boards' && top - g > 0.2) {
    stone(L, { c: 0x3a3632, s: SURF.plain }, g);
    wrap(L, a, b, d, [[-0.06, low, 0.3], [-0.06, top, 0.3]]);
    coat(L, wood);
    const rim = Math.max(g + 0.05, top - 0.14);
    wrap(L, a, b, d, [[-0.06, rim, 0.7], [0, rim, 0.9], [0, top, 0.75]]);
    wrap(L, a, b, d, [[-0.01, low, 0.8], [-0.01, g + 0.08, 0.9], [-0.06, g + 0.08, 0.8]]);
    const pitch = fine ? 0.13 : 0.2, w = pitch * 0.62;
    const side = (s: number, o: number, ds: number, dout: number, len: number) => {
      L.frame(s, o, ds, dout);
      const n = Math.max(1, Math.round(len / pitch));
      for (let i = 0; i < n; i++) {
        const u = ((i + 0.5) * len) / n - w / 2;
        L.shift = (i * 0.37) % 1;
        L.quad([u, g + 0.08, -0.02, u + w, g + 0.08, -0.02, u + w, rim, -0.02, u, rim, -0.02], 0, 0, 1, 0.75, 0.7);
        if (fine) {
          L.quad([u, g + 0.08, -0.06, u, g + 0.08, -0.02, u, rim, -0.02, u, rim, -0.06], -1, 0, 0, 0.6, 0.6);
          L.quad([u + w, g + 0.08, -0.06, u + w, g + 0.08, -0.02, u + w, rim, -0.02, u + w, rim, -0.06], 1, 0, 0, 0.6, 0.6);
        }
      }
      L.shift = 0;
      L.box(len - 0.1, len, g, rim, -0.06, 0.005, 3, 0.75, 0.8);
    };
    side(a, d, 1, 0, b - a);
    side(b, d, 0, -1, d);
    side(a, 0, 0, 1, d);
    L.frame(0, 0);
  } else {
    stone(L, plinth, g);
    const sec: Pt[] = top - g > 0.35 ? [[0, low, 0.8], [0, top - 0.2, 1], [0, top, 0.65]] : [[0, low, 0.8], [0, top, 0.75]];
    wrap(L, a, b, d, sec);
  }
  L.shade = shade;
}

export function flight(L: Lathe, F: Flight, kind: Steps, wood: Finish, floor: Finish, wall: Surf, fine: boolean) {
  const { a, b, g, n, r, t, land } = F, low = g - 1.2, shade = L.shade;
  L.frame(0, 0);
  L.shade = null;
  const cheek = kind === 'cheeks' ? 0.12 : 0, s0 = a + cheek, s1 = b - cheek;
  for (let i = 0; i < n; i++) {
    const y = g + (n - i) * r, o0 = i ? land + (i - 1) * t : land, o1 = land + (i + 1) * t, foot = i === n - 1 ? low : y - r;
    if (L.far) {
      if (kind === 'timber') coat(L, floor); else stone(L, CONCRETE);
      L.quad([s0, y, o0, s1, y, o0, s1, y, o1, s0, y, o1], 0, 1, 0, 0.8, 1);
      if (kind === 'timber') coat(L, wood);
      L.quad([s0, foot, o1, s1, foot, o1, s1, y, o1, s0, y, o1], 0, 0, 1, 0.85, 0.7);
      if (!cheek) for (const [s, dir] of [[s0, -1], [s1, 1]]) L.quad([s, low, o0, s, low, o1, s, y, o1, s, y, o0], dir, 0, 0, 0.8, 0.9);
      continue;
    }
    const nose = kind === 'timber' ? 0.03 : 0.02, th = kind === 'timber' ? 0.04 : 0.05;
    const over = kind === 'timber' ? 0.02 : 0;
    if (kind === 'timber') coat(L, floor); else stone(L, CONCRETE);
    const mid = o0 + (o1 - o0) * 0.4, back = i ? o0 : o0 + 0.03;
    L.quad([s0 - over, y, back, s1 + over, y, back, s1 + over, y, mid, s0 - over, y, mid], 0, 1, 0, 0.65, 1);
    L.quad([s0 - over, y, mid, s1 + over, y, mid, s1 + over, y, o1 + nose, s0 - over, y, o1 + nose], 0, 1, 0, 1, 1);
    if (kind === 'timber') coat(L, { f: floor.f, tag: FINISH.paint });
    L.quad([s0 - over, y - th, o1 + nose, s1 + over, y - th, o1 + nose, s1 + over, y, o1 + nose, s0 - over, y, o1 + nose], 0, 0, 1, 1, 1);
    if (fine) L.quad([s0 - over, y - th, o1, s1 + over, y - th, o1, s1 + over, y - th, o1 + nose, s0 - over, y - th, o1 + nose], 0, -1, 0, 0.6, 0.7);
    if (kind === 'timber') coat(L, wood);
    L.quad([s0, foot, o1, s1, foot, o1, s1, y - th, o1, s0, y - th, o1], 0, 0, 1, 0.85, 0.6);
    if (!cheek) for (const [s, dir] of [[s0, -1], [s1, 1]]) {
      if (kind === 'timber') {
        L.quad([s, low, o0, s, low, o1, s, y - th, o1, s, y - th, o0], dir, 0, 0, 0.8, 0.9);
        coat(L, { f: floor.f, tag: FINISH.paint });
        L.quad([s + dir * over, y - th, o0, s + dir * over, y - th, o1 + nose, s + dir * over, y, o1 + nose, s + dir * over, y, o0], dir, 0, 0, 0.95, 1);
        L.quad([s, y - th, o0, s + dir * over, y - th, o0, s + dir * over, y - th, o1, s, y - th, o1], 0, -1, 0, 0.6, 0.6);
        coat(L, wood);
      } else { L.quad([s, low, o0, s, low, o1, s, y - th, o1, s, y - th, o0], dir, 0, 0, 0.8, 1); L.quad([s, y - th, o0, s, y - th, o1 + nose, s, y, o1 + nose, s, y, o0], dir, 0, 0, 1, 1); }
    }
  }
  if (cheek) {
    const blocks = n > 5 ? 2 : 1, per = Math.ceil(n / blocks);
    for (let k = 0; k < blocks; k++) {
      const i0 = k * per, i1 = Math.min(n, i0 + per), o0 = k ? land + i0 * t : land, o1 = land + i1 * t + 0.02, y = g + (n - i0) * r + 0.12;
      for (const [p, q] of [[a - 0.16, s0], [s1, b + 0.16]]) {
        stone(L, masonry(wall.s) ? wall : CONCRETE).box(p, q, low, y - 0.07, o0, o1, 3, 0.8, 0.9);
        stone(L, CAPSTONE).box(p - 0.02, q + 0.02, y - 0.07, y, o0, o1 + 0.02, 0, 1, 1);
      }
    }
  }
  L.shade = shade;
}

const GRIP: Pt[] = [[-0.03, -0.09, 0.8], [0.03, -0.09, 0.8], [0.03, -0.05, 0.8], [0.05, -0.04, 0.95], [0.05, -0.015, 1], [0.035, 0, 1], [-0.035, 0, 1], [-0.05, -0.015, 1], [-0.05, -0.04, 0.95], [-0.03, -0.05, 0.8]];
const SHOE: Pt[] = [[-0.028, -0.035, 0.85], [0.028, -0.035, 0.85], [0.028, 0.03, 1], [-0.028, 0.03, 1]];
const up = (sec: readonly Pt[], y: number): Pt[] => sec.map(([w, h, k]) => [w, h + y, k]);

export function stairRails(L: Lathe, F: Flight, from: number, look: Look, wood: Finish, fine: boolean) {
  const { a, b, g, n, r, t, land } = F, y = g + n * r, shade = L.shade;
  L.shade = null;
  coat(L, wood);
  const end = land + (n - 1.5) * t, foot = g + r, run = end - land, fall = (y - foot) * (run / ((n - 1) * t));
  for (const s of [a + 0.08, b - 0.08]) {
    L.frame(s, from, 0, 1);
    const lead = land - from;
    if (lead > 0.02) L.run(0, lead, up(GRIP, y + 0.94), true, false);
    L.frame(s, land, 0, 1);
    L.run(0, run, up(GRIP, y + 0.94), true, false, -fall);
    L.run(0, run, up(SHOE, y + 0.16), true, false, -fall);
    const k = Math.max(2, Math.round(run / (fine ? 0.14 : L.far ? 0.4 : 0.2)));
    for (let i = 0; i < k; i++) {
      const u = ((i + 0.5) * run) / k, h = y - (fall * u) / run;
      if (L.far) { card(L, u - 0.045, u + 0.045, h + 0.17, h + 0.87); continue; }
      L.box(u - 0.02, u + 0.02, h + 0.17, h + 0.87, -0.02, 0.02, 3, 0.95, 0.8);
    }
    newel(L.frame(s, end), look.column, y - fall, fine);
    L.box(-0.065, 0.065, foot, y - fall, -0.065, 0.065, OPEN, 0.75, 0.8);
  }
  L.frame(0, 0);
  L.shade = shade;
}
