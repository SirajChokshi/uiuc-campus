
import type { Item } from '../furnish.ts';
import { rgb, shade, type Mat, type Mesher } from '../mesher.ts';
import { BRASS, Face, disc } from '../ornament.ts';

type V = [number, number, number];
export type Piece = 'counter' | 'stone' | 'rustic' | 'shelves' | 'screens' | 'taps' | 'low' | 'bins' | 'cubbies' | 'trolley' | 'kegs' | 'barrel' | 'barrel_table' | 'plank_table'
  | 'ledge' | 'jukebox' | 'riser' | 'tub' | 'bistro' | 'dome' | 'globes' | 'festoon' | 'arch' | 'tiles' | 'post' | 'beam' | 'grid' | 'banquette';

export const PIECES: Record<Piece, string> = {
  counter: 'bar_counter', stone: 'bar_counter', rustic: 'bar_counter', shelves: 'back_bar', screens: 'back_bar', taps: 'back_bar', low: 'back_bar',
  bins: 'shelf', cubbies: 'shelf', trolley: 'display_table', kegs: 'crates', barrel: 'crates', barrel_table: 'high_table', plank_table: 'high_table',
  ledge: 'table', jukebox: 'arcade', riser: 'stage', tub: 'armchair', bistro: 'coffee_table', dome: 'lamp', globes: 'chandelier', festoon: 'lamp', arch: 'mirror', tiles: 'rug',
  post: 'pillar', beam: 'board', grid: 'board', banquette: 'booth',
};
const HANGING = new Set<Piece>(['dome', 'globes', 'festoon', 'arch', 'tiles', 'beam', 'grid']);
const hex = (c: number) => (c & 0xffffff).toString(16).padStart(6, '0');

export function barPiece(what: Piece, src: string, room: number, at: [number, number], yaw: number, size: [number, number, number], c = 0, c2 = 0, y = 0): Item & { fix: string } {
  const [w, h, d] = size, hung = HANGING.has(what);
  const it: Item & { fix: string } = { kind: PIECES[what], src, x: at[0], z: at[1], y, yaw, w, h, d, solid: !hung && y < 0.5, tint: 0, room, fix: `bar:${what}:${hex(c)},${hex(c2)}` };
  if (what === 'tub') it.seat = true;
  if (what === 'dome' || what === 'globes' || what === 'festoon') it.ownLamp = true;
  return it;
}
export const pieceOf = (it: Item & { fix?: string }) => (it.fix?.startsWith('bar:') ? (it.fix.split(':')[1] as Piece) : undefined);

const INK = 0x242426, STEEL = 0xa8acb0, WARM = 0xffd29a;
const WINE = [0x243a22, 0x3a1a14, 0x4a5424, 0x22202a, 0x8a8044, 0x4a2a1c], LABEL = [0xe8e0cc, 0xd8c8a0, 0xf0ece4, 0xc89a50, 0x8a2a2a, 0x2a3a5a, 0xd8a0a0];
const SPIRIT = [0xb86a24, 0xd8dcd8, 0x8a4a1a, 0x4a7a4a, 0xc89a40, 0x7a2a24, 0xd0a060, 0x5a7aa0], CAP = [0xa82424, 0xc0a040, 0x202020, 0xe0d0b0, 0x6a2030];

const pick = <T>(l: T[], i: number) => l[Math.abs((Math.imul(i + 17, 0x9e3779b1) >>> 7) % l.length)];
const scale = (n: number, want: number) => Math.max(1, Math.round(n / want));

export function drawBar(M: Mesher, it: Item & { fix?: string }, detail = true): boolean {
  if (!it.fix?.startsWith('bar:')) return false;
  const [, what, cols] = it.fix.split(':') as [string, Piece, string], [c, c2] = cols.split(',').map((q) => parseInt(q, 16)), { w, h, d } = it, hw = w / 2, hd = d / 2;
  const B = (m: Mat, k: number, x: number, y: number, z: number, bw: number, bh: number, bd: number) => M.box(m, k, x, y, z, bw, bh, bd, y < 0.01 ? 'b' : '');
  const C = (m: Mat, k: number, x: number, y: number, z: number, r: number, ch: number, r1 = r, n = 12) => M.cyl(m, k, x, y, z, r, ch, r1, detail ? n : Math.min(n, 8));
  const S = (m: Mat, k: number, x: number, y: number, z: number, bw: number, bh: number, bd: number, r = 0.05) => (detail ? M.soft(m, k, x, y, z, bw, bh, bd, r) : B(m, k, x, y, z, bw, bh, bd));
  const front = (z: number) => new Face(M, z, -1);
  const lit = shade(WARM, 0.8);

  const bottle = (x: number, y: number, z: number, glass: number, i: number, wine = true, s = 1) => {
    const r = (wine ? 0.038 : 0.045) * s, body = (wine ? 0.2 : 0.17 + (i % 3) * 0.02) * s, neck = 0.09 * s;
    const prism = (k: number, y0: number, hh: number, q: number) => {
      if (!detail) { M.quad('gloss', k, [x + q, y0, z - q], [-2 * q, 0, 0], [0, hh, 0]); return; }
      M.quad('gloss', k, [x + q * 0.6, y0, z - q], [-1.2 * q, 0, 0], [0, hh, 0]);
      M.quad('gloss', shade(k, 0.7), [x + q * 1.1, y0, z + q * 0.2], [-0.5 * q, 0, -1.2 * q], [0, hh, 0]);
      M.quad('gloss', shade(k, 0.7), [x - q * 0.6, y0, z - q], [-0.5 * q, 0, 1.2 * q], [0, hh, 0]);
    };
    prism(glass, y, body, r);
    prism(glass, y + body, neck, r * 0.4);
    if (detail) M.quad('paint', pick(LABEL, i * 3 + 1), [x + r * 0.62, y + body * 0.22, z - r - 0.003], [-1.24 * r, 0, 0], [0, body * 0.45, 0]);
  };
  const row = (x0: number, x1: number, y: number, z: number, seed: number, wine = true) => {
    const n = Math.max(1, Math.floor((x1 - x0) / (detail ? (wine ? 0.12 : 0.15) : 0.3)));
    for (let i = 0; i < n; i++) {
      const k = wine ? seed * 7 + Math.floor(i / 3) : seed * 31 + i;
      bottle(x0 + ((i + 0.5) / n) * (x1 - x0), y, z, pick(wine ? WINE : SPIRIT, k), k, wine);
    }
  };
  const taps = (x: number, y: number, z: number, n: number, len = n * 0.14) => {
    B('metal', STEEL, x, y + 0.24, z, len, 0.07, 0.07);
    for (const s of [-1, 1]) B('metal', STEEL, x + s * (len / 2 - 0.08), y, z, 0.06, 0.25, 0.06);
    for (let i = 0; i < n; i++) B('paint', pick([0x1a1a1a, 0xd8a030, 0xb03a2a, 0x3a6aa0, 0xe8e0d0, 0x4a8a4a], i + n), x + ((i + 0.5) / n - 0.5) * len, y + 0.31, z - 0.02, 0.04, 0.2, 0.04);
  };
  const base = (k: number, top = 0.92, glass = false) => {
    B('wood', k, 0, 0, 0.01, w, top - 0.04, d - 0.02);
    B('gloss', 0x2c2a2a, 0, top - 0.04, 0, w, 0.04, d);
    const F = front(-hd + 0.02), n = scale(w, 0.65), st = w / n;
    for (let i = 0; i < n; i++) {
      const a = -hw + i * st;
      if (glass && i % 3 !== 1) {
        F.flat('metal', 0x8a8c90, a + 0.03, a + st - 0.03, 0.08, top - 0.08, 0.004);
        F.flat('glow', 0x4a5a66, a + 0.08, a + st - 0.08, 0.14, top - 0.14, 0.008);
        if (detail) for (let j = 0; j < 3; j++) for (let q = 0; q < 4; q++) { const x = a + 0.12 + q * ((st - 0.24) / 4); F.flat('gloss', pick(SPIRIT, i + j * 5), x, x + 0.07, 0.16 + j * 0.2, 0.32 + j * 0.2, 0.012); }
      } else {
        F.flat('wood', shade(k, 1.25), a + 0.04, a + st - 0.04, 0.1, top - 0.1, 0.004);
        if (detail) F.flat('metal', BRASS, a + st / 2 - 0.07, a + st / 2 + 0.07, top - 0.2, top - 0.18, 0.01);
      }
    }
  };
  const foot = (z: number, k: number) => {
    B('metal', k, 0, 0.2, z, w - 0.2, 0.045, 0.045);
    if (detail) for (let x = -hw + 0.5; x < hw - 0.3; x += 1.6) B('metal', k, x, 0.205, z + 0.06, 0.03, 0.03, 0.12);
  };
  const keg = (x: number, y: number, z: number, r = 0.2) => {
    C('metal', STEEL, x, y, z, r, 0.58);
    C('metal', 0x70747a, x, y + 0.58, z, r * 0.45, 0.03, r * 0.45, 8);
    if (detail) for (const q of [0.14, 0.4, 0.54]) C('metal', 0xc8ccd0, x, y + q, z, r + 0.012, 0.05);
  };
  const cask = (hh: number, r: number) => {
    const q = hh / 3, n = 14;
    C('wood', c, 0, 0, 0, r * 0.82, q, r, n); C('wood', c, 0, q, 0, r, q, r, n); C('wood', shade(c, 0.95), 0, 2 * q, 0, r, q, r * 0.82, n);
    for (const [y, rr] of detail ? [[0.06, 0.87], [0.33, 1.02], [0.64, 1.02], [0.9, 0.9]] : [[0.33, 1.02], [0.64, 1.02]]) C('metal', 0x5a5c60, 0, y * hh, 0, r * rr, 0.045, r * rr, n);
  };

  switch (what) {
    case 'counter': {
      B('paint', INK, 0, 0, 0.05, w - 0.08, 0.1, d - 0.2);
      B('wood', c, 0, 0.1, 0.03, w - 0.04, h - 0.15, d - 0.14);
      const F = front(0.03 - (d - 0.14) / 2), n = scale(w, 0.7), st = (w - 0.04) / n;
      if (detail) for (let i = 0; i < n; i++) F.flat('wood', shade(c, 1.3), -hw + 0.1 + i * st, -hw - 0.06 + (i + 1) * st, 0.2, h - 0.15, 0.005);
      B('wood', c2, 0, h - 0.05, 0, w, 0.05, d);
      foot(-hd + 0.0, BRASS);
      for (let i = 0, m = detail ? 4 : 2; i < m; i++) { C('gloss', pick(WINE, i), -hw + 0.4 + i * 0.16, h, 0.1, 0.038, 0.21, 0.038, 8); C('gloss', pick(WINE, i), -hw + 0.4 + i * 0.16, h + 0.21, 0.1, 0.016, 0.09, 0.014, 6); }
      B('paint', INK, hw - 0.45, h, 0.08, 0.05, 0.12, 0.05); B('gloss', INK, hw - 0.45, h + 0.1, 0.08, 0.3, 0.22, 0.04);
      break;
    }
    case 'stone': {
      B('paint', INK, 0, 0, 0.06, w - 0.12, 0.1, d - 0.26);
      S('gloss', shade(c, 0.8), 0, 0.08, 0.05, w - 0.06, h - 0.16, d - 0.2, 0.06);
      S('gloss', c, 0, h - 0.09, 0, w, 0.09, d, 0.08);
      front(0.05 - (d - 0.2) / 2).flat('glow', shade(c2 || WARM, 0.55), -hw + 0.1, hw - 0.1, h - 0.16, h - 0.1, 0.006);
      if (detail) {
        const F = front(0.05 - (d - 0.2) / 2);
        for (let x = -hw + 0.9; x < hw - 0.5; x += 1.2) F.flat('paint', shade(c, 0.65), x, x + 0.012, 0.14, h - 0.18, 0.004);
      }
      foot(-hd + 0.02, BRASS);
            if (detail) for (let x = -hw + 1; x < hw - 0.8; x += 2.4) for (let i = 0; i < 4; i++) { const k = pick(SPIRIT, (x | 0) * 9 + i); C('gloss', k, x + i * 0.14, h, hd - 0.12, 0.04, 0.18, 0.04, 8); C('gloss', k, x + i * 0.14, h + 0.18, hd - 0.12, 0.015, 0.08, 0.015, 6); }
      break;
    }
    case 'rustic': {
      B('paint', INK, 0, 0, 0.05, w - 0.08, 0.1, d - 0.2);
      B('wood', shade(c, 0.7), 0, 0.1, 0.03, w - 0.04, h - 0.18, d - 0.14);
      const F = front(0.03 - (d - 0.14) / 2);
      for (let i = 0; i < 6; i++) {
        const y = 0.1 + (i * (h - 0.18)) / 6, cut = -hw + w * (0.25 + ((i * 37) % 50) / 100);
        F.flat('wood', shade(c, 0.8 + ((i * 13) % 5) * 0.1), -hw + 0.02, cut, y, y + (h - 0.18) / 6 - 0.01, 0.005);
        F.flat('wood', shade(c, 0.75 + ((i * 7) % 6) * 0.1), cut, hw - 0.02, y, y + (h - 0.18) / 6 - 0.01, 0.005);
      }
      for (let n = scale(w, 1.5), i = 0; i <= n; i++) { const x = -hw + 0.08 + (i * (w - 0.16)) / n; B('metal', INK, x, 0.08, -hd + 0.09, 0.06, h - 0.16, 0.03); }
      B('wood', c2, 0, h - 0.08, 0, w, 0.08, d);
      foot(-hd, 0x3a3a3c);
      if (w > 3) taps(w * 0.18, h, hd - 0.14, 8);
      break;
    }
    case 'shelves': case 'screens': case 'taps': {
      base(c, 0.92, what === 'taps');
      const top = 0.92, z0 = hd - 0.04, F = front(z0);
      B('wood', shade(c, 0.75), 0, top, hd - 0.02, w, h - top, 0.04);
      const n = scale(w, what === 'screens' ? 2 : 1.5), st = w / n;
      for (let i = 0; i <= n; i++) B('wood', c, clampIn(-hw + i * st, hw - 0.04), top, hd - 0.17, 0.08, h - top, 0.3);
      B('wood', c, 0, h - 0.14, hd - 0.19, w, 0.14, 0.38);
      const span = h - 0.14 - top, levels = span > 1.3 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const a = -hw + i * st + 0.05, b = a + st - 0.1, mid = (a + b) / 2, zs = hd - 0.18;
        const glow = shade(c2 || 0xffb060, c2 ? 0.3 : 0.16);
        if (what === 'taps') {
          F.flat('metal', 0x6a6c70, a, b, top + 0.1, top + 0.62, 0.02);
          const m = Math.max(3, Math.floor((b - a) / 0.16));
          for (let j = 0; j < m; j++) { const x = a + ((j + 0.5) / m) * (b - a); B('metal', STEEL, x, top + 0.22, z0 - 0.06, 0.03, 0.06, 0.08); B('paint', pick(SPIRIT, i * 11 + j), x, top + 0.28, z0 - 0.09, 0.04, 0.22, 0.04); }
          F.flat('paint', 0x202422, a + 0.04, b - 0.04, top + 0.75, h - 0.2, 0.01);
          if (detail) for (let j = 0; j < 5; j++) F.flat('paint', 0xc8c8c0, mid - (b - a) * 0.3, mid + (b - a) * (0.1 + (j % 3) * 0.08), top + 0.82 + j * ((span - 0.9) / 5), top + 0.845 + j * ((span - 0.9) / 5), 0.014);
          continue;
        }
        F.flat('glow', glow, a, b, top + 0.02, h - 0.14, 0.005, 0.7, 1.1);
        const tv = what === 'screens' && [Math.floor((n - 1) / 3), Math.floor(n / 2), n - 1 - Math.floor((n - 1) / 3)].includes(i);
        const sw = Math.min(b - a - 0.1, 1.5), sh = Math.min(sw * 0.56, span - 0.5), sy = h - 0.2 - sh;
        if (tv) {
          B('paint', 0x101012, mid, sy, z0 - 0.1, sw, sh, 0.05);
          const T = front(z0 - 0.125);
          T.flat('glow', 0x5a4048, mid - sw / 2 + 0.03, mid + sw / 2 - 0.03, sy + 0.03, sy + sh - 0.03, 0.004, 1.2, 0.45);
          if (detail) T.flat('glow', 0x8a6040, mid - sw / 2 + 0.03, mid + sw / 2 - 0.03, sy + 0.03, sy + sh * 0.32, 0.008, 0.5, 1);
          if (sy - top > 0.34) row(a + 0.05, b - 0.05, top, zs - 0.1, i, false);
          continue;
        }
        for (let j = 0; j < levels; j++) {
          const y = top + (j * span) / levels;
          if (j) B('wood', shade(c, 1.2), mid, y - 0.04, zs, b - a, 0.04, 0.28);
          row(a + 0.04, b - 0.04, y, zs, i * 5 + j, !c2);
        }
      }
      break;
    }
    case 'low': base(c, h, true); if (h < 1.1) taps(0, h, 0.05, Math.max(3, Math.min(12, Math.floor(w / 0.3)))); break;
    case 'bins': {
      const deck = Math.min(1.0, h - 0.35);
      B('wood', shade(c, 0.6), 0, 0, hd - 0.03, w, deck, 0.06);
      B('wood', c, 0, 0, 0, w, 0.08, d);
      B('wood', shade(c, 1.3), 0, deck, 0, w, 0.05, d);
      const n = scale(w, 0.8), st = w / n;
      for (let i = 0; i <= n; i++) B('wood', c, clampIn(-hw + i * st, hw - 0.025), 0, 0, 0.05, deck, d - 0.02);
      const F = front(-hd + 0.08);
      for (let i = 0; i < n; i++) {
        const a = -hw + i * st + 0.03, b = a + st - 0.06, lo = 0.09, hi = deck - 0.01, z = -hd + 0.05;
        F.flat('paint', 0x120e0c, a, b, lo, hi, -0.02);
        for (const [p, q] of [[[a, lo], [b, hi]], [[a, hi], [b, lo]]]) {
          const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), ox = (-dy / l) * 0.02, oy = (dx / l) * 0.02;
          quadTo(M, 'wood', shade(c, 1.4), [p[0] - ox, p[1] - oy, z], [dx, dy, 0], [2 * ox, 2 * oy, 0]);
        }
        if (!detail) { F.flat('gloss', 0x3a2420, a + 0.1, b - 0.1, lo + 0.1, hi - 0.1, -0.01); continue; }
        const cols2 = 6, rows = 6;
        for (let u = 0; u < cols2; u++) for (let v = 0; v < rows; v++) {
          const fu = (u + 0.5) / cols2, fv = (v + 0.5) / rows;
          if (Math.abs(fu - fv) < 0.09 || Math.abs(fu + fv - 1) < 0.09) continue;
          const sector = (fu > fv ? 1 : 0) + (fu + fv > 1 ? 2 : 0);
          const x = a + fu * (b - a), y = lo + fv * (hi - lo);
          F.round('gloss', 0x3c4a34, x, y, 0.05, -0.012, false, 6);
          F.round('paint', pick(CAP, i * 4 + sector), x, y, 0.024, -0.006, false, 5);
        }
        for (let j = 0; j < 4; j++) bottle(a + ((j + 0.5) / 4) * (b - a), deck + 0.05, -0.02, pick(WINE, i * 4 + (j >> 1)), i * 4 + (j >> 1), true, 1.25);
      }
      break;
    }
    case 'cubbies': {
      B('wood', shade(c, 0.55), 0, 0, hd - 0.02, w, h, 0.04);
      front(hd - 0.04).flat('glow', shade(0xffb868, 0.09), -hw + 0.04, hw - 0.04, 0.1, h - 0.04, 0.003, 0.6, 1.4);
      const n = scale(w, 0.5), st = w / n, m = Math.max(3, Math.floor((h - 0.1) / 0.4)), sh = (h - 0.1) / m;
      B('wood', c, 0, 0, 0, w, 0.1, d);
      for (let i = 0; i <= n; i++) B('wood', c, clampIn(-hw + i * st, hw - 0.02), 0.1, 0, 0.04, h - 0.1, d - 0.04);
      for (let j = 1; j <= m; j++) B('wood', shade(c, 1.15), 0, 0.1 + j * sh - 0.035, 0, w, 0.035, d - 0.05);
      for (let j = 1; j <= m; j += detail ? 1 : 2) front(hd - 0.04).flat('glow', shade(0xffb868, 0.35), -hw + 0.05, hw - 0.05, 0.1 + j * sh - 0.07, 0.1 + j * sh - 0.04, 0.005);
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
        const y = 0.1 + j * sh, a = -hw + i * st;
        if (y + sh > 2.7) continue;
        if (!detail) { front(0).flat('gloss', pick(WINE, i + j), a + 0.08, a + st - 0.08, y, y + 0.25, 0); continue; }
        for (let q = 0; q < 3; q++) bottle(a + 0.12 + (q * (st - 0.24)) / 2, y, 0, pick(WINE, i * 3 + j * 11), i * 3 + j * 11);
      }
      break;
    }
    case 'trolley': {
      for (const i of [-1, 1]) for (const j of [-1, 1]) B('wood', c, i * (hw - 0.08), 0, j * (hd - 0.08), 0.07, h - 0.05, 0.07);
      B('wood', shade(c, 1.2), 0, h - 0.05, 0, w, 0.05, d); B('wood', c, 0, 0.18, 0, w - 0.14, 0.04, d - 0.14);
      for (const s of [-1, 1]) { B('wood', 0xb08a58, s * w * 0.22, 0.22, 0, 0.45, 0.3, 0.34); if (detail) for (let i = 0; i < 4; i++) for (let j = 0; j < (s > 0 ? 3 : 4); j++) C('gloss', s > 0 ? pick(WINE, i) : pick(CAP, i + j), s * w * 0.22 - 0.18 + i * 0.12, h, (j - 1.3) * 0.14, 0.04, s > 0 ? 0.3 : 0.11, 0.04, 6); }
      break;
    }
    case 'kegs': {
      const n = Math.max(1, Math.floor(w / 0.44));
      for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * w; keg(x, 0, 0); if (h > 1.1 && i === 0) keg(x, 0.61, 0); }
      break;
    }
    case 'barrel': cask(h, hw); break;
    case 'barrel_table': cask(h - 0.05, hw * 0.72); C('wood', c2 || shade(c, 1.25), 0, h - 0.05, 0, hw, 0.05, hw, 16); break;
    case 'plank_table':
      B('wood', c, 0, h - 0.06, 0, w, 0.06, d);
      if (detail) for (let i = 1; i < 4; i++) M.quad('wood', shade(c, 0.6), [-hw, h + 0.002, -hd + (i * d) / 4 + 0.005], [w, 0, 0], [0, 0, -0.01]);
      for (const i of [-1, 1]) for (const j of [-1, 1]) B('metal', INK, i * (hw - 0.06), 0, j * (hd - 0.06), 0.04, h - 0.06, 0.04);
      for (const s of [-1, 1]) { B('metal', INK, 0, 0.3, s * (hd - 0.06), w - 0.12, 0.03, 0.03); B('metal', INK, s * (hw - 0.06), 0.3, 0, 0.03, 0.03, d - 0.12); }
      break;
    case 'ledge': {
      B('wood', c, 0, h - 0.05, 0, w, 0.05, d);
      const n = scale(w, 1.3);
      for (let i = 0; i <= n; i++) { const x = -hw + 0.12 + (i * (w - 0.24)) / n; B('metal', INK, x, h - 0.4, hd - 0.02, 0.04, 0.36, 0.03); B('metal', INK, x, h - 0.08, 0.02, 0.04, 0.03, d - 0.08); if (detail) M.rod('metal', INK, [x, h - 0.36, hd - 0.03], [x, h - 0.07, -hd + 0.08], 0.025); }
      break;
    }
    case 'jukebox': {
      const r = hw, F = front(-hd);
      B('wood', 0x6a3020, 0, 0, 0.01, w, h - r, d - 0.02);
      F.flat('glow', 0xffa040, -hw + 0.04, hw - 0.04, 0.1, h - r, 0.004);
      F.round('glow', 0xffa040, 0, h - r, r - 0.04, 0.004, true, 10);
      B('wood', 0x6a3020, 0, h - r, 0.02, w * 0.9, r * 0.55, d - 0.04); B('wood', 0x6a3020, 0, h - r * 0.45, 0.02, w * 0.6, r * 0.4, d - 0.04);
      F.flat('wood', 0x4a2018, -hw + 0.13, hw - 0.13, 0.12, h - r, 0.008);
      F.round('glow', 0x602018, 0, h - r, r - 0.13, 0.008, true, 8);
      F.flat('glow', 0xc8a060, -hw * 0.45, hw * 0.45, 0.82, h - r - 0.04, 0.012);
      F.flat('fabric', 0x8a7a60, -hw * 0.5, hw * 0.5, 0.2, 0.72, 0.012);
      if (detail) for (let i = 0; i < 6; i++) F.flat('paint', 0x4a3a28, -hw * 0.5, hw * 0.5, 0.25 + i * 0.08, 0.27 + i * 0.08, 0.016);
      break;
    }
    case 'riser':
      B('wood', 0x2a2420, 0, 0, 0, w, h - 0.04, d); B('wood', 0x4a382a, 0, h - 0.04, 0, w + 0.02, 0.04, d + 0.02);
      front(-hd).flat('glow', shade(WARM, 0.6), -hw + 0.05, hw - 0.05, h - 0.08, h - 0.06, 0.014);
      break;
    case 'tub': {
      const n = detail ? 10 : 6, R = hw - 0.07, seat = 0.44;
      C('fabric', shade(c, 0.8), 0, 0.06, 0, R, seat - 0.14, R, 14);
      C('wood', 0x2a201a, 0, 0, 0, R * 0.9, 0.08, R * 0.9, 10);
      M.ball('fabric', shade(c, 1.08), 0, seat - 0.04, -0.04, R * 0.98, 0.08, R * 0.98, detail ? 12 : 8);
      const arc = Math.PI * 1.25, P = (i: number): [number, number, number] => { const a = Math.PI / 2 + (i / n - 0.5) * arc; return [Math.cos(a) * R, Math.sin(a) * R, 0.62 + (h - 0.62) * Math.sin((i / n) * Math.PI)]; };
      wrap(M, c, n, P, 0.075);
      break;
    }
    case 'bistro':
      C('metal', c2 || BRASS, 0, 0, 0, hw * 0.55, 0.03); C('metal', c2 || BRASS, 0, 0.03, 0, 0.035, h - 0.06, 0.035, 8);
      C('gloss', c || 0x2a2422, 0, h - 0.04, 0, hw, 0.04, hw, 18);
      break;
    case 'dome':
      M.box('metal', INK, 0, 0.2, 0, 0.015, Math.max(0.01, h - 0.2), 0.015, 'tb');
      C('metal', c, 0, 0.04, 0, hw, 0.14, hw * 0.55, 14); C('metal', c, 0, 0.18, 0, hw * 0.55, 0.06, 0.05, 14);
      disc(M, 'glow', lit, 0, 0.035, 0, hw * 0.95, detail ? 14 : 8);
      break;
    case 'globes': {
      M.box('metal', c, 0, 0.5, 0, 0.03, Math.max(0.01, h - 0.5), 0.03, 'tb');
      const n = detail ? 9 : 5;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4, rr = i ? hw * (0.4 + (i % 3) * 0.2) : 0, x = Math.cos(a) * rr, z = Math.sin(a) * rr, y = 0.14 + ((i * 5) % 4) * 0.12;
        if (i) M.rod('metal', c, [0, 0.62, 0], [x, y + 0.16, z], 0.015);
        C('metal', c, x, y + 0.13, z, 0.1, 0.05, 0.05, 8);
        M.ball('glow', shade(0xffe0b8, 0.62), x, y, z, 0.16, 0.16, 0.16, detail ? 12 : 6);
        if (!i) M.box('metal', c, 0, y, 0, 0.03, 0.62 - y, 0.03, 'tb');
      }
      break;
    }
    case 'festoon': {
      const n = Math.max(3, Math.round(w / (detail ? 0.6 : 1.2))), at = (i: number): V => [(i / n - 0.5) * w, 0.06 + (h - 0.06) * (2 * (i / n) - 1) ** 2, 0];
      for (let i = 0; i < n; i++) {
        const p = at(i), q = at(i + 1);
        M.quad('paint', INK, [q[0], q[1], 0], [p[0] - q[0], p[1] - q[1], 0], [0, 0.012, 0]);
        M.quad('paint', INK, p, [q[0] - p[0], q[1] - p[1], 0], [0, 0.012, 0]);
        if (i) M.ball('glow', c || WARM, p[0], p[1] - 0.05, 0, 0.045, 0.055, 0.045, 5);
      }
      break;
    }
    case 'arch': {
      const F = front(-hd + 0.03), r = Math.min(0.45, h * 0.4), top = h - r;
      for (const [m, k, e, o] of [['metal', c, 0, 0.01], ['metal', 0xc4c8c8, 0.07, 0.02]] as const) {
        F.flat(m, k, -hw + e, hw - e, e, top, o, 0.8, 1.1);
        F.flat(m, k, -hw + r, hw - r, top, h - e, o, 1.1, 1.2);
        for (const s of [-1, 1]) F.round(m, k, s * (hw - r), top, r - e, o, true, 12);
      }
      B('metal', c, 0, 0, 0.01, w, top, d - 0.02);
      break;
    }
    case 'tiles': {
      M.quad('gloss', c, [-hw, 0.012, hd], [w, 0, 0], [0, 0, -d]);
      const s = detail ? 0.3 : 0.6, nx = Math.max(1, Math.floor(w / s)), nz = Math.max(1, Math.floor(d / s));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = -hw + ((i + 0.5) * w) / nx, z = -hd + ((j + 0.5) * d) / nz, k = (Math.min(w / nx, d / nz)) * 0.42;
        M.quad('gloss', (i + j) % 2 ? c2 : 0x34464a, [x, 0.016, z + k], [k, 0, -k], [-k, 0, -k]);
        if (detail) M.quad('gloss', 0xc8b898, [x, 0.02, z + k * 0.35], [k * 0.35, 0, -k * 0.35], [-k * 0.35, 0, -k * 0.35]);
      }
      break;
    }
    case 'post':
      B('wood', c, 0, 0, 0, w, h, d);
      B('metal', INK, 0, 0, 0, w + 0.02, 0.18, d + 0.02);
      break;
    case 'beam':
      B('wood', c, 0, h - 0.3, 0, w, 0.3, d);
      for (const s of [-1, 1]) if (w > 2.5) brace(M, shade(c, 0.92), [s * (hw - 0.1), 0.05, 0], [s * (hw - 0.1 - (h - 0.3)), h - 0.28, 0], 0.14, d * 0.7);
      break;
    case 'grid': {
      const nx = scale(w, 1.8), nz = scale(d, 1.8), t = 0.24;
      for (let i = 0; i <= nx; i++) M.box('wood', c, clampIn(-hw + (i * w) / nx, hw - t / 2), 0, 0, t, h, d, 't');
      for (let j = 0; j <= nz; j++) M.box('wood', shade(c, 0.95), 0, 0.005, clampIn(-hd + (j * d) / nz, hd - t / 2), w, h - 0.005, t, 't');
      if (detail) for (let i = 0; i <= nx; i++) M.box('wood', shade(c, 1.25), clampIn(-hw + (i * w) / nx, hw - t / 2), -0.03, 0, t * 0.6, 0.03, d, 't');
      break;
    }
    case 'banquette': {
      const seat = 0.46, back = 0.16;
      B('wood', 0x4a3628, 0, 0, 0.03, w, 0.3, d - 0.1);
      B('fabric', shade(c, 0.8), 0, 0, hd - 0.04, w, h, 0.08);
      S('fabric', shade(c, 1.08), 0, 0.3, -0.06, w, seat - 0.3, d - 0.12);
      if (detail) {
        const n = Math.max(2, Math.round(w / 0.2));
        B('fabric', shade(c, 0.7), 0, seat - 0.04, hd - 0.1, w, h - seat, 0.08);
        for (let i = 0; i < n; i++) S('fabric', c, -hw + ((i + 0.5) * w) / n, seat - 0.04, hd - 0.13, w / n - 0.012, h - seat + 0.04, back - 0.02);
      } else B('fabric', c, 0, seat, hd - 0.12, w, h - seat, back);
      break;
    }
    default: { const never: never = what; return never; }
  }
  return true;
}

const clampIn = (x: number, m: number) => Math.max(-m, Math.min(m, x));

function quadTo(M: Mesher, m: Mat, c: number, p: V, e1: V, e2: V) {
  if (e1[0] * e2[1] - e1[1] * e2[0] < 0) M.quad(m, c, p, e1, e2); else M.quad(m, c, p, e2, e1);
}

function facing(M: Mesher, m: Mat, c: number, p: V, e1: V, e2: V, n: V) {
  const q = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
  if (q >= 0) M.quad(m, c, p, e1, e2); else M.quad(m, c, p, e2, e1);
}

function brace(M: Mesher, c: number, a: V, b: V, t: number, d: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ox = (-dy / l) * t * 0.5, oy = (dx / l) * t * 0.5;
  const p = (s: number, z: number): V => [a[0] + s * ox, a[1] + s * oy, z * d * 0.5], e: V = [dx, dy, 0], o: V = [2 * ox, 2 * oy, 0];
  facing(M, 'wood', c, p(-1, -1), o, e, [0, 0, -1]); facing(M, 'wood', c, p(-1, 1), o, e, [0, 0, 1]);
  facing(M, 'wood', c, p(1, -1), [0, 0, d], e, [ox, oy, 0]); facing(M, 'wood', c, p(-1, -1), [0, 0, d], e, [-ox, -oy, 0]);
}

function wrap(M: Mesher, c: number, n: number, at: (i: number) => [number, number, number], t: number) {
  const b = M.buf('fabric'), col = rgb(c), n0 = b.n, from = 0.1;
  const rings: [number, number, number, number][] = [[1, 0, 1, 0], [1, 0.93, 0.95, 0.3], [0.3, 1, 0.2, 1], [-0.5, 0.99, -0.4, 0.9], [-1, 0.9, -1, 0.1], [-1, 0.3, -1, 0]];
  for (let i = 0; i <= n; i++) {
    const [x, z, top] = at(i), l = Math.hypot(x, z), ux = x / l, uz = z / l;
    for (const [o, k, no, nu] of rings) {
      const s = Math.hypot(no, nu);
      M.vert(b, x + ux * o * t, from + (top - from) * k, z + uz * o * t, (ux * no) / s, nu / s, (uz * no) / s, i * 0.15, k, col, 0.75 + 0.3 * k);
    }
  }
  const R = rings.length;
  for (let i = 0; i < n; i++) for (let j = 0; j < R - 1; j++) { const a = n0 + i * R + j, e = a + R; b.idx.push(a, a + 1, e, e, a + 1, e + 1); }
  for (const i of [0, n]) {
    const [x, z, top] = at(i), l = Math.hypot(x, z), s = i ? 1 : -1, tx = (-z / l) * s, tz = (x / l) * s;
    facing(M, 'fabric', shade(c, 0.85), [x - (x / l) * t, from, z - (z / l) * t], [(x / l) * 2 * t, 0, (z / l) * 2 * t], [0, (top - from) * 0.9, 0], [tx, 0, tz]);
  }
}
