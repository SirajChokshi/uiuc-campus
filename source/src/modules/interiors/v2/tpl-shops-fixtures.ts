import type { Item } from '../furnish.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import { turn } from './tpl-shops-goods.ts';

type Built = Item & { fix?: string };

export const FIXTURES = {
  styling: ['cabinet', [1.2, 2.15, 0.45]],
  barber: ['cabinet', [1.2, 2.15, 0.45]],
  basin: ['sink', [0.8, 1.05, 1.3]],
  dryer: ['armchair', [0.75, 1.5, 0.8]],
  trolley: ['cabinet', [0.45, 0.9, 0.4]],
  manicure: ['table', [1.1, 0.76, 0.55]],
  polish: ['wall_shelf', [1.4, 2.0, 0.25]],
  spa_bed: ['exam_table', [0.9, 0.72, 2.0]],
  drape: ['partition', [2.1, 2.0, 0.1]],
  towels: ['shelf', [1.0, 1.7, 0.4]],
  retail: ['display_table', [1.1, 1.3, 1.1]],
  door_rack: ['shelf', [2.2, 2.2, 1.0]],
  sashes: ['shelf', [1.8, 1.9, 0.8]],
  lumber: ['crates', [2.4, 0.9, 1.0]],
  radiator: ['cabinet', [1.0, 0.75, 0.3]],
  mantel: ['fireplace', [1.7, 1.35, 0.4]],
  column: ['statue', [0.5, 2.6, 0.5]],
  bricks: ['crates', [1.2, 0.8, 1.0]],
  tanks: ['display_case', [1.8, 1.7, 0.6]],
  sacks: ['crates', [1.2, 0.92, 0.9]],
  lanterns: ['display_table', [1.5, 1.4, 0.8]],
  crystals: ['display_table', [1.4, 1.1, 0.8]],
  deli: ['cooler', [2.0, 1.25, 0.9]],
  dispensers: ['wall_shelf', [1.8, 2.0, 0.5]],
} as const satisfies Record<string, readonly [string, readonly [number, number, number]]>;
export type Fixture = keyof typeof FIXTURES;

export const isFixture = (s: string): s is Fixture => Object.hasOwn(FIXTURES, s);
export function fixture(what: Fixture, room: number): Built {
  const [kind, [w, h, d]] = FIXTURES[what];
  return { kind, src: kind, x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: true, tint: 0, room, fix: `tshp:${what}`, ...(what === 'dryer' ? { seat: true } : {}) };
}

const WHITE = 0xf0ece4, INK = 0x2a2826, BRASS = 0xc09a50, STEEL = 0xb4b8bc, WARM = 0xffd9a0;
const OLD = [0x7a4a2c, 0x5e7a6a, 0x8a3a30, 0xd8ccb0, 0x4a5a70, 0x9a7048, 0x6a6a60];
const BRIGHT = [0xc83a5a, 0xe88aa0, 0x8a4aa0, 0xe8703a, 0x3a8a9a, 0xf0c0c8, 0x6a1a3a];
const GLOW = [0xe8a040, 0xd85a40, 0x4aa8a0, 0xc870c0, 0x70b060];
const rnd = (i: number, j = 0) => { const s = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return s - Math.floor(s); };
const pick = (l: number[], i: number, j = 0) => l[Math.floor(rnd(i, j) * l.length)];

export function drawFixture(M: Mesher, it: Built, fine = true): boolean {
  if (!it.fix?.startsWith('tshp:')) return false;
  const what = it.fix.slice(5) as Fixture, { w, h, d } = it, hw = w / 2, hd = d / 2, t = it.tint;
  const B = (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number) => M.box(m, c, x, y, z, bw, bh, bd, y < 0.01 ? 'b' : '');
  const S = (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number, r = 0.05) => (fine ? M.soft(m, c, x, y, z, bw, bh, bd, r) : B(m, c, x, y, z, bw, bh, bd));
  const C = (m: Mat, c: number, x: number, y: number, z: number, r: number, ch: number, r1 = r, n = 12) => M.cyl(m, c, x, y, z, r, ch, r1, fine ? n : 6);
  const face = (m: Mat, c: number, x: number, y: number, z: number, fw: number, fh: number) => M.quad(m, c, [x + fw / 2, y, z], [-fw, 0, 0], [0, fh, 0]);
  const vial = (c: number, x: number, y: number, z: number, vh: number, r = 0.03) => { C('gloss', c, x, y, z, r, vh, r, 8); C('gloss', INK, x, y + vh, z, r * 0.5, vh * 0.2, r * 0.5, 6); };
  const towel = (c: number, x: number, y: number, z: number, n: number) => { for (let i = 0; i < n; i++) S('fabric', shade(c, 0.94 + (i % 2) * 0.06), x, y + i * 0.06, z, 0.3, 0.058, 0.24, 0.025); };

  switch (what) {
    case 'styling': case 'barber': {
      const old = what === 'barber', wood = old ? 0x5a3622 : 0xb08a64, top = old ? 0xe8e4dc : WHITE;
      B('wood', wood, 0, 0, hd - 0.06, w, h, 0.12);
      for (const s of [-1, 1]) B('wood', shade(wood, 0.85), s * (hw - 0.17), 0, 0.02, 0.32, 0.82, d - 0.08);
      B('gloss', top, 0, 0.82, 0, w, 0.05, d);
      B(old ? 'wood' : 'metal', old ? shade(wood, 1.3) : BRASS, 0, 1.08, hd - 0.135, 0.78, 0.98, 0.03);
      face('metal', 0xc8d4dc, 0, 1.13, hd - 0.155, 0.68, 0.88);
      if (fine) {
        for (const s of [-1, 1]) {
          for (let i = 0; i < 3; i++) { face('wood', shade(wood, 1.15), s * (hw - 0.17), 0.1 + i * 0.24, -hd + 0.055, 0.26, 0.2); B('metal', BRASS, s * (hw - 0.17), 0.2 + i * 0.24, -hd + 0.045, 0.1, 0.015, 0.02); }
          for (let i = 0; i < 4; i++) M.ball('glow', WARM, s * 0.47, 1.2 + i * 0.25, hd - 0.15, 0.035, 0.035, 0.035, 8);
        }
        const L = old ? [0x2a6a8a, 0x8a4a20, 0x3a6a4a] : BRIGHT;
        for (let i = 0; i < 3; i++) vial(pick(L, i, t), -hw + 0.1 + i * 0.08, 0.87, 0, 0.12 + rnd(i, t + 3) * 0.1);
        towel(old ? WHITE : 0xd8c8c0, hw - 0.2, 0.87, -0.04, 2);
        B('gloss', INK, 0.1, 0.87, -0.08, 0.18, 0.06, 0.07);
        if (old) C('gloss', 0x3a90b0, -0.15, 0.87, 0.02, 0.05, 0.16);
      }
      break;
    }
    case 'basin': {
      B('wood', 0x6a4a36, 0, 0, hd - 0.25, 0.6, 0.8, 0.45);
      turn(M, 'gloss', WHITE, 0, 0.8, hd - 0.3, [[0.12, 0], [0.27, 0.12], [0.3, 0.22], [0.27, 0.22], [0.12, 0.08], [0, 0.08]], fine ? 16 : 8);
      C('metal', STEEL, 0, 0.98, hd - 0.06, 0.02, 0.12);
      C('metal', INK, 0, 0, -0.2, 0.25, 0.05);
      S('fabric', 0x4a3a34, 0, 0.05, -0.25, 0.6, 0.42, 0.7);
      S('fabric', 0x4a3a34, 0, 0.4, 0.05, 0.6, 0.5, 0.18);
      for (const s of [-1, 1]) S('fabric', 0x3e302c, s * 0.34, 0.3, -0.25, 0.1, 0.32, 0.6);
      break;
    }
    case 'dryer': {
      C('metal', STEEL, 0, 0, 0, 0.25, 0.04); C('metal', STEEL, 0, 0.04, 0, 0.05, 0.25);
      S('fabric', 0x8a5a6a, 0, 0.3, -0.05, 0.56, 0.18, 0.55); S('fabric', 0x8a5a6a, 0, 0.45, 0.22, 0.56, 0.5, 0.14);
      C('metal', STEEL, 0, 0.4, hd - 0.05, 0.025, 0.85);
      turn(M, 'gloss', 0xe8e0d8, 0, 1.12, 0.12, [[0.24, 0], [0.25, 0.1], [0.2, 0.28], [0.1, 0.37], [0, 0.38]], fine ? 16 : 8);
      break;
    }
    case 'trolley':
      for (let i = 0; i < 3; i++) B('gloss', 0x3a3a40, 0, 0.15 + i * 0.35, 0, w, 0.05, d);
      for (const a of [-1, 1]) for (const b of [-1, 1]) B('metal', STEEL, a * (hw - 0.02), 0, b * (hd - 0.02), 0.025, 0.9, 0.025);
      if (fine) { for (let i = 0; i < 3; i++) vial(pick(BRIGHT, i, t), -0.12 + i * 0.12, 0.9, 0, 0.14); towel(WHITE, 0, 0.55, 0, 2); }
      break;
    case 'manicure':
      B('gloss', WHITE, 0, h - 0.04, 0, w, 0.04, d);
      B('wood', 0xc8a888, hw - 0.2, 0, 0, 0.38, h - 0.04, d - 0.06); B('wood', 0xc8a888, -hw + 0.04, 0, 0, 0.05, h - 0.04, d - 0.06);
      S('fabric', 0xe8c8d0, -0.15, h, 0, 0.4, 0.05, 0.18, 0.02);
      if (fine) {
        for (let i = 0; i < 4; i++) vial(pick(BRIGHT, i, t), 0.2 + i * 0.07, h, 0.15, 0.05, 0.02);
        C('metal', BRASS, hw - 0.12, h, -0.12, 0.07, 0.02); C('metal', BRASS, hw - 0.12, h, -0.12, 0.012, 0.35); C('glow', WARM, hw - 0.12, h + 0.33, -0.12, 0.1, 0.1, 0.06);
      }
      break;
    case 'polish':
      B('wood', 0xd8c0a8, 0, 0, hd - 0.02, w, h, 0.04); B('wood', 0xc8a888, 0, 0, 0, w, 0.8, d);
      for (let i = 0; i < 6; i++) {
        const y = 0.95 + i * 0.17;
        B('gloss', WHITE, 0, y - 0.02, 0.03, w - 0.1, 0.02, 0.14);
        if (!fine) { B('gloss', BRIGHT[i], 0, y, 0.03, w - 0.15, 0.08, 0.05); continue; }
        for (let j = 0; j < 16; j++) B('gloss', shade(BRIGHT[(i + (j >> 2)) % BRIGHT.length], 0.7 + (j % 4) * 0.15), ((j + 0.5) / 16 - 0.5) * (w - 0.15), y, 0.02, 0.045, 0.08, 0.04);
      }
      break;
    case 'spa_bed':
      for (const a of [-1, 1]) for (const b of [-1, 1]) B('wood', 0x8a6444, a * (hw - 0.1), 0, b * (hd - 0.15), 0.06, 0.55, 0.06);
      B('wood', 0x8a6444, 0, 0.15, 0, w - 0.2, 0.03, d - 0.3);
      S('fabric', WHITE, 0, 0.55, 0, w, 0.14, d, 0.05);
      S('fabric', pick([0x8aa090, 0xc8a890, 0xa89ab0], t), 0, 0.68, -0.35, w + 0.02, 0.05, 1.1, 0.02);
      S('fabric', WHITE, 0, 0.69, hd - 0.3, 0.5, 0.1, 0.3);
      if (fine) towel(WHITE, 0, 0.18, 0.3, 3);
      break;
    case 'drape': {
      const c = pick([0xd8c8b0, 0xb8c0ac, 0xccb4a8], t);
      B('metal', BRASS, 0, h - 0.03, 0, w, 0.03, 0.03);
      for (const s of [-1, 1]) { B('metal', BRASS, s * (hw - 0.02), 0, 0, 0.03, h, 0.03); B('metal', BRASS, s * (hw - 0.02), 0, 0, 0.06, 0.02, 0.3); }
      if (!fine) { B('fabric', c, 0, 0.1, 0, w - 0.1, h - 0.15, 0.04); break; }
      const n = Math.round(w / 0.1), at = (i: number): [number, number] => [(i / n - 0.5) * (w - 0.1), Math.sin(i * 1.3) * 0.02];
      for (let i = 0; i < n; i++) {
        const [x0, z0] = at(i), [x1, z1] = at(i + 1), k = shade(c, 0.95 + 0.05 * Math.cos(i * 1.3));
        M.quad('fabric', k, [x0, 0.08, z0], [x1 - x0, 0, z1 - z0], [0, h - 0.12, 0], undefined, 0.85, 1);
        M.quad('fabric', k, [x1, 0.08, z1], [x0 - x1, 0, z0 - z1], [0, h - 0.12, 0], undefined, 0.85, 1);
      }
      break;
    }
    case 'towels':
      for (const s of [-1, 1]) B('wood', 0x9a7a58, s * (hw - 0.02), 0, 0, 0.04, h, d);
      for (let i = 0; i < 4; i++) {
        const y = 0.1 + i * 0.42;
        B('wood', 0x9a7a58, 0, y, 0, w, 0.03, d);
        if (i < 3) for (const s of [-1, 1]) towel(i === 1 ? 0xb8c4b0 : WHITE, s * 0.22, y + 0.03, 0, 3);
        else if (fine) for (let j = -1; j <= 1; j++) { C('paint', 0xf4ecd8, j * 0.25, y + 0.03, 0, 0.04, 0.1 + (j + 1) * 0.04); M.ball('glow', 0xffc060, j * 0.25, y + 0.15 + (j + 1) * 0.04, 0, 0.012, 0.02, 0.012, 6); }
      }
      B('wood', 0x9a7a58, 0, h - 0.03, 0, w, 0.03, d);
      break;
    case 'retail': {
      const wood = 0xb08a64, L = [0xe8d8c8, 0xc88a7a, 0x8aa090, 0x4a3a34, 0xd8b060, WHITE];
      C('wood', wood, 0, 0, 0, hw, 0.55, hw, 20); C('gloss', WHITE, 0, 0.55, 0, hw, 0.04, hw, 20);
      C('wood', wood, 0, 0.59, 0, 0.32, 0.36, 0.32, 16); C('gloss', WHITE, 0, 0.95, 0, 0.34, 0.03, 0.34, 16);
      C('wood', wood, 0, 0.98, 0, 0.14, 0.3, 0.14, 12);
      if (!fine) { C('gloss', L[1], 0, 0.59, 0, 0.45, 0.15); break; }
      for (const [rad, y, n] of [[0.44, 0.59, 14], [0.24, 0.98, 8]]) for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        vial(L[(Math.floor(i / 3) + t) % L.length], Math.cos(a) * rad, y, Math.sin(a) * rad, 0.13 + (Math.floor(i / 3) % 2) * 0.06, 0.035);
      }
      C('paint', 0xc8b8a0, 0, 1.28, 0, 0.07, 0.12, 0.09); M.ball('paint', 0x5a8a4a, 0, 1.48, 0, 0.14, 0.11, 0.14, 8);
      break;
    }
    case 'door_rack':
      B('wood', 0x6a5038, 0, 0, 0, w, 0.1, d); B('wood', 0x6a5038, 0, 1.9, hd - 0.1, w, 0.08, 0.08);
      for (const s of [-1, 1]) B('wood', 0x6a5038, s * (hw - 0.04), 0, hd - 0.1, 0.08, 2.0, 0.08);
      for (let i = 0; i < 7; i++) {
        const x = ((i + 0.5) / 7 - 0.5) * (w - 0.3), c = pick(OLD, i, t), dh = 1.95 + rnd(i, t + 1) * 0.15, dd = 0.85;
        B('wood', c, x, 0.1, -0.02, 0.05, dh, dd);
        if (fine) for (const s of [-1, 1]) {
          for (const [y, ph] of [[0.3, 0.7], [1.15, 0.75]]) B(i % 3 === 0 && y > 1 ? 'glass' : 'wood', i % 3 === 0 && y > 1 ? 0x8aa0a8 : shade(c, 0.8), x + s * 0.028, y, -0.02, 0.01, ph, dd - 0.25);
          M.ball('metal', BRASS, x + s * 0.05, 1.05, -0.36, 0.03, 0.03, 0.03, 6);
        }
      }
      break;
    case 'sashes':
      B('wood', 0x6a5038, 0, 0, 0, w, 0.12, d);
      for (let i = 0; i < 4; i++) {
        const z = hd - 0.15 - i * 0.16, x = (rnd(i, t) - 0.5) * 0.4, sw = 0.9 + rnd(i, t + 2) * 0.4, sh = 1.75 - i * 0.25, c = pick([0xe8e2d4, 0x4a6a5a, 0x7a4a2c, 0x8a3a30], i, t);
        for (const s of [-1, 1]) B('wood', c, x + s * (sw / 2 - 0.04), 0.12, z, 0.08, sh, 0.05);
        for (const y of [0.12, 0.12 + sh / 2, 0.12 + sh - 0.08]) B('wood', c, x, y, z, sw, 0.08, 0.05);
        if (fine) { B('wood', c, x, 0.12, z, 0.03, sh, 0.03); for (const y of [0.25, 0.75]) B('wood', c, x, 0.12 + sh * y, z, sw, 0.03, 0.03); }
        B('glass', (i + t) % 3 ? 0xa8c0c8 : 0xc8a060, x, 0.2, z, sw - 0.16, sh - 0.16, 0.01);
      }
      break;
    case 'lumber':
      for (const s of [-0.8, 0.8]) B('wood', 0x5a4632, s, 0, 0, 0.1, 0.1, d);
      for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
        if (i > 4 && rnd(i * 4 + j, t) < 0.4) continue;
        const l = w * (0.75 + rnd(i, j + t) * 0.25);
        B('wood', shade(0x8a6a4c, 0.7 + rnd(j, i + t) * 0.5), (rnd(i + 9, j) - 0.5) * (w - l), 0.1 + i * 0.11, ((j + 0.5) / 4 - 0.5) * d, l, 0.1, d / 4 - 0.02);
      }
      break;
    case 'radiator': {
      const c = pick([0x9a9a94, 0x5a5a58, 0xc8c0b0, 0x6a7a70], t);
      if (!fine) { B('metal', c, 0, 0.1, 0, w, h - 0.1, d); break; }
      for (let i = 0; i < 10; i++) { const x = ((i + 0.5) / 10 - 0.5) * w; S('paint', c, x, 0.1, 0, 0.07, h - 0.1, d * 0.8, 0.03); if (i === 0 || i === 9) B('paint', c, x, 0, 0, 0.06, 0.12, d * 0.7); }
      B('paint', shade(c, 0.8), 0, 0.15, 0, w, 0.06, 0.08);
      break;
    }
    case 'mantel': {
      const c = pick([0xe4dccb, 0x6a4028, 0x8a8a84, 0x3a4a44], t);
      B('brick', 0x8a4a38, 0, 0, 0.08, w - 0.3, h - 0.1, 0.2);
      face('paint', 0x1a1614, 0, 0.05, -0.025, 0.7, 0.75);
      for (const s of [-1, 1]) { B('wood', c, s * (hw - 0.25), 0, -0.02, 0.28, h - 0.1, 0.25); if (fine) B('wood', shade(c, 0.85), s * (hw - 0.25), 0.2, -0.15, 0.14, 0.7, 0.02); }
      B('wood', c, 0, h - 0.4, -0.02, w - 0.2, 0.3, 0.22); B('wood', shade(c, 1.1), 0, h - 0.1, 0, w, 0.1, d);
      break;
    }
    case 'column': {
      const c = pick([0xe0d8c8, 0xb8b0a0, 0x8a6444], t), m: Mat = c === 0x8a6444 ? 'wood' : 'stone';
      B(m, c, 0, 0, 0, w, 0.2, d); B(m, c, 0, h - 0.15, 0, w, 0.15, d);
      turn(M, m, c, 0, 0.2, 0, [[0.23, 0], [0.24, 0.06], [0.19, 0.12], [0.18, 0.2], [0.18, h - 1.2], [0.15, h - 0.6], [0.18, h - 0.55], [0.16, h - 0.5], [0.24, h - 0.35]], fine ? 16 : 8);
      break;
    }
    case 'bricks':
      B('wood', 0x8a7050, 0, 0, 0, w, 0.14, d);
      if (!fine) { B('brick', 0x9a5040, 0, 0.14, 0, w - 0.1, h - 0.14, d - 0.1); break; }
      for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) {
        if (i > 5 && rnd(i * 16 + j * 4 + k, t) < 0.35) continue;
        B('brick', shade(0xa05848, 0.75 + rnd(i + j, k + t) * 0.4), ((j + 0.5) / 4 - 0.5) * (w - 0.1), 0.14 + i * 0.08, ((k + 0.5) / 4 - 0.5) * (d - 0.1), (w - 0.1) / 4 - 0.01, 0.075, (d - 0.1) / 4 - 0.01);
      }
      break;
    case 'tanks':
      B('paint', INK, 0, 0, 0, w, 0.6, d); B('paint', INK, 0, 1.12, 0, w, 0.06, d);
      for (const s of [-1, 1]) B('metal', INK, s * (hw - 0.03), 0.6, hd - 0.03, 0.05, h - 0.6, 0.05);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const x = (j - 0.5) * hw, y = 0.6 + i * 0.58, tw = hw - 0.06;
        face('glow', shade(0x3a90c8, 0.45), x, y, hd - 0.04, tw, 0.46);
        B('paint', 0xc8b890, x, y, 0, tw - 0.02, 0.05, d - 0.08); B('paint', INK, x, y + 0.46, 0, tw, 0.04, d - 0.04);
        if (fine) {
          for (let k = 0; k < 6; k++) M.ball('glow', shade(pick([0xff8030, 0xffd040, 0x40c0ff, 0xff5050], k + i * 7, j + t), 0.8), x + (rnd(k, i + j * 3 + t) - 0.5) * (tw - 0.2), y + 0.14 + rnd(k, j + 5) * 0.25, (rnd(k, 9) - 0.5) * 0.3, 0.04, 0.022, 0.012, 6);
          for (const s of [-0.3, 0.28]) C('paint', 0x3a8a40, x + s, y + 0.05, 0.12, 0.05, 0.25, 0.01, 6);
        }
        B('glass', 0xa8d0e0, x, y, 0, tw, 0.46, d - 0.06);
      }
      break;
    case 'sacks':
      B('wood', 0x8a7050, 0, 0, 0, w, 0.12, d);
      const label = pick([0xa83a2a, 0x2a6a4a, 0x2a4a8a], t, 3), cloth = pick([0xb89a70, 0xd8ccb0, 0xa88a64], t, 1);
      B('wood', 0x7a6044, 0, 0.12, hd / 2, w - 0.1, 0.25, hd - 0.1);
      for (let k = 0; k < 2; k++) for (let j = 0; j < 3; j++) {
        const x = ((j + 0.5) / 3 - 0.5) * (w - 0.06), z = (k - 0.5) * hd, y = k ? 0.37 : 0.12, c = shade(cloth, 0.9 + rnd(j, k + t) * 0.15);
        S('fabric', c, x, y, z, 0.34, 0.5, 0.24, 0.06);
        if (fine) { face('paint', label, x, y + 0.18, z - 0.125, 0.22, 0.14); B('fabric', shade(c, 0.85), x, y + 0.5, z, 0.3, 0.05, 0.08); }
      }
      break;
    case 'lanterns':
      B('wood', 0x6a3a24, 0, 0.7, 0, w, 0.06, d);
      for (const a of [-1, 1]) for (const b of [-1, 1]) B('wood', 0x5a3020, a * (hw - 0.08), 0, b * (hd - 0.08), 0.07, 0.7, 0.07);
      for (let i = 0; i < 5; i++) {
        const x = ((i + 0.5) / 5 - 0.5) * (w - 0.1), z = i % 2 ? 0.15 : -0.15, k = 0.8 + rnd(i, t) * 0.6, c = shade(pick(GLOW, i, t), 0.6), r = 0.1 * k, lh = 0.26 * k, y = 0.82;
        C('metal', BRASS, x, 0.76, z, r * 0.8, 0.06, r, 6);
        C('glow', c, x, y, z, r, lh, r, 6);
        if (fine) for (let j = 0; j < 6; j++) B('metal', BRASS, x + Math.cos((j * Math.PI) / 3) * r, y, z + Math.sin((j * Math.PI) / 3) * r, 0.015, lh, 0.015);
        if (fine) C('metal', BRASS, x, y + lh / 2, z, r + 0.005, 0.015, r + 0.005, 6);
        turn(M, 'metal', BRASS, x, y + lh, z, [[r * 1.1, 0], [r * 0.9, 0.06], [r * 0.4, 0.12], [0, 0.22]], 6);
      }
      break;
    case 'crystals':
      B('fabric', 0x3a2a50, 0, 0, 0, w, 0.8, d);
      for (let i = 0; i < 9; i++) {
        const x = ((i % 5) - 2) * 0.26 + (i > 4 ? 0.13 : 0), z = i > 4 ? 0.15 : -0.15, c = pick([0xa070d0, 0xe8a0c0, 0xd8e8f0, 0x60b090, 0xe0b050], i, t), ch = 0.1 + rnd(i, t) * 0.2;
        turn(M, 'gloss', c, x, 0.8, z, [[0.06, 0], [0.06, ch], [0, ch + 0.07]], 6);
        if (fine) turn(M, 'gloss', shade(c, 0.85), x + 0.08, 0.8, z + 0.04, [[0.04, 0], [0.04, ch * 0.6], [0, ch * 0.6 + 0.05]], 6);
      }
      break;
    case 'deli':
      B('paint', 0x6a2a28, 0, 0, 0, w, 0.8, d); B('metal', STEEL, 0, 0.78, 0, w, 0.04, d);
      B('metal', STEEL, 0, h - 0.03, 0, w, 0.03, d);
      for (const s of [-1, 1]) { B('metal', STEEL, s * (hw - 0.02), 0.8, -hd + 0.02, 0.03, h - 0.8, 0.03); B('glass', 0xd0e0e8, s * (hw - 0.02), 0.82, 0, 0.01, h - 0.85, d - 0.06); }
      B('paint', 0xd8d8d4, 0, 0.82, hd - 0.03, w, h - 0.85, 0.04);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
        const x = ((i + 0.5) / 6 - 0.5) * (w - 0.1), z = (j - 0.5) * 0.36, c = pick([0xa83a34, 0xc86a60, 0x8a2a2a, 0xe0b0a0, 0xd8a040], i, j + t);
        B('metal', STEEL, x, 0.82, z, 0.3, 0.02, 0.32);
        if (fine) for (let k = 0; k < 4; k++) S('gloss', shade(c, 0.9 + (k % 2) * 0.12), x + ((k % 2) - 0.5) * 0.13, 0.84, z + ((k >> 1) - 0.5) * 0.14, 0.11, 0.04, 0.12, 0.03);
        else B('paint', c, x, 0.84, z, 0.26, 0.05, 0.26);
      }
      B('glass', 0xd0e0e8, 0, 0.82, -hd + 0.02, w - 0.04, h - 0.85, 0.01);
      break;
    case 'dispensers':
      B('wood', 0xa8845c, 0, 0, hd - 0.02, w, h, 0.04); B('wood', 0x9a7850, 0, 0, 0, w, 0.8, d);
      for (let i = 0; i < 2; i++) {
        const y = 0.95 + i * 0.52;
        B('wood', 0x9a7850, 0, y - 0.03, 0.05, w, 0.03, d - 0.1);
        for (let j = 0; j < 6; j++) {
          const x = ((j + 0.5) / 6 - 0.5) * (w - 0.1), c = pick([0xc8a060, 0x7a4a2a, 0xe8dcc0, 0x8a9a50, 0xb85a30], j, i + t), fill = 0.16 + rnd(j, i + t) * 0.14;
          C('metal', STEEL, x, y, 0.04, 0.04, 0.1, 0.1, 8); B('paint', c, x, y + 0.1, 0.04, 0.2, fill, 0.24); B('glass', 0xd8e4e8, x, y + 0.1 + fill, 0.04, 0.2, 0.32 - fill, 0.24);
          B('wood', 0x6a4a30, x, y + 0.42, 0.04, 0.22, 0.03, 0.26);
          if (fine) { face('paint', WHITE, x, y + 0.13, -0.085, 0.12, 0.07); B('metal', INK, x, y + 0.03, -0.04, 0.02, 0.02, 0.1); }
        }
      }
      break;
    default: { const never: never = what; return never; }
  }
  return true;
}
