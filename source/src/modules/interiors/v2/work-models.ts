
import type { Item } from '../furnish.ts';
import { rgb, shade, type Mat, type Mesher } from '../mesher.ts';

type V = [number, number, number];
export type Fitted = Item & { fix?: string };

const PIECES = {
  rack: ['rack', [2.7, 3.2, 1.1]], shelving: ['shelf', [1.8, 2.1, 0.6]], archive: ['shelf', [1.8, 2.1, 0.6]], load: ['crates', [1.2, 1.2, 1.0]],
  sacks: ['crates', [1.2, 1.1, 1.0]], drums: ['crates', [1.3, 0.9, 0.65]], bench: ['workbench', [2.0, 1.9, 0.8]], table: ['workbench', [2.4, 0.92, 1.2]],
  chest: ['cabinet', [1.1, 1.05, 0.6]], saw: ['machine', [1.8, 0.95, 1.3]], drill: ['machine', [0.6, 1.75, 0.8]], lathe: ['machine', [2.0, 1.4, 0.8]],
  stock: ['rack', [2.6, 2.0, 0.8]], tires: ['shelf', [2.4, 1.9, 0.7]], lift: ['machine', [3.6, 3.4, 2.2]], mail: ['workbench', [1.8, 1.8, 0.9]],
  stall: ['partition', [1.25, 1.5, 2.6]], pen: ['partition', [3.6, 1.4, 3.4]], hay: ['hay_stack', [2.0, 1.2, 1.0]],
} satisfies Record<string, [string, V]>;
export type Piece = keyof typeof PIECES;
export const PIECE_NAMES = Object.keys(PIECES) as Piece[];
export const sizeOf = (p: Piece): V => PIECES[p][1] as V;

export function built(p: Piece, room: number, x: number, z: number, yaw: number, size: V = sizeOf(p), tint = 0): Fitted {
  const [w, h, d] = size;
  const it: Fitted = { kind: PIECES[p][0], src: p, x, z, y: 0, yaw, w, h, d, solid: true, tint, room, fix: `work:${p}` };
  if (p === 'lift') it.parts = [-1, 1].map((s) => [s * (w / 2 - 0.2), 0, 0.4, h, 0.5]);
  return it;
}
export const pieceOf = (it: Fitted): Piece | undefined => (it.fix?.startsWith('work:') ? (it.fix.slice(5) as Piece) : undefined);

const CARD = [0xb48c5c, 0xa67e50, 0xc09a6a, 0x9c7a52], PALLET = 0xa88860, BLUE = 0x2c5596, ORANGE = 0xd8661e, GREY = 0x7c8288, DARK = 0x2e3134;
const STRAW = 0xc6a65c, IRON = 0x8e9498, CONCRETE = 0xa4a29c, TOP = 0xb08a5e, RED = 0xa8322a;
const rnd = (i: number) => { let h = Math.imul(i + 17, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

function roller(M: Mesher, m: Mat, col: number, x: number, y: number, z: number, r: number, len: number, n = 10, hub?: number) {
  const b = M.buf(m), C = rgb(col), n0 = b.n, P = (i: number) => [Math.cos((i / n) * Math.PI * 2), Math.sin((i / n) * Math.PI * 2)];
  for (let i = 0; i <= n; i++) {
    const [u, v] = P(i);
    M.vert(b, x - len / 2, y + u * r, z + v * r, 0, u, v, i / n, 0, C);
    M.vert(b, x + len / 2, y + u * r, z + v * r, 0, u, v, i / n, len, C);
    if (i) { const q = n0 + i * 2; b.idx.push(q - 2, q, q - 1, q, q + 1, q - 1); }
  }
  for (const s of [-1, 1]) for (const [rad, c, off] of hub === undefined ? [[r, col, 0]] : [[r, col, 0], [r * 0.55, hub, 0.005]]) {
    const K = rgb(c), e = x + s * (len / 2 + off), c0 = M.vert(b, e, y, z, s, 0, 0, 0, 0, K);
    for (let i = 0; i <= n; i++) {
      const [u, v] = P(s * i);
      M.vert(b, e, y + u * rad, z + v * rad, s, 0, 0, u * rad, v * rad, K);
      if (i) b.idx.push(c0, c0 + i, c0 + i + 1);
    }
  }
}

export function drawWork(M: Mesher, it: Fitted, fine = true): boolean {
  const p = pieceOf(it);
  if (!p || !Object.hasOwn(PIECES, p)) return false;
  const { w, h, d } = it, t = Math.abs(it.tint), hw = w / 2, hd = d / 2, R = (i: number) => rnd(t * 97 + i);
  const B = (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number, skip = y < 0.01 ? 'b' : '') => M.box(m, c, x, y, z, bw, bh, bd, skip);
  const F = (m: Mat, c: number, x: number, y: number, z: number, fw: number, fh: number) => M.quad(m, c, [x + fw / 2, y, z], [-fw, 0, 0], [0, fh, 0]);
  const T = (m: Mat, c: number, x: number, y: number, z: number, tw: number, td: number) => M.quad(m, c, [x - tw / 2, y, z + td / 2], [tw, 0, 0], [0, 0, -td]);
  const C = (m: Mat, c: number, x: number, y: number, z: number, r: number, ch: number, n = 10) => M.cyl(m, c, x, y, z, r, ch, r, fine ? n : 6);
  const legs = (c: number, top: number, s = 0.06, inset = 0.04) => { for (const a of [-1, 1]) for (const b of [-1, 1]) B('paint', c, a * (hw - inset - s / 2), 0, b * (hd - inset - s / 2), s, top, s, 'tb'); };
  const load = (x: number, y: number, lw: number, lh: number, ld: number, k: number) => {
    B('paint', PALLET, x, y, 0, lw, 0.12, ld, 'b');
    const v = R(k), c = v < 0.12 ? 0xc8ccd0 : v < 0.2 ? 0x6d8090 : CARD[Math.floor(R(k + 50) * 4)], body = lh - 0.12;
    if (fine && v > 0.5 && body > 0.6) {
      B('paint', c, x, y + 0.12, 0, lw - 0.06, body * 0.55, ld - 0.06, 'b');
      B('paint', shade(c, 1.08), x - lw * 0.22, y + 0.12 + body * 0.55, 0, lw * 0.46, body * 0.45, ld - 0.1, 'b');
      B('paint', shade(c, 0.94), x + lw * 0.25, y + 0.12 + body * 0.55, 0.02, lw * 0.4, body * 0.3, ld - 0.16, 'b');
    } else {
      B('paint', c, x, y + 0.12, 0, lw - 0.06, body, ld - 0.06, 'b');
      if (fine) F('paint', shade(c, 0.8), x, y + 0.12 + body * 0.5, -(ld - 0.06) / 2 - 0.004, lw - 0.06, 0.02);
    }
    if (fine) F('paint', 0xece8dc, x + lw * 0.2, y + 0.12 + body * 0.22, -(ld - 0.06) / 2 - 0.006, 0.2, 0.14);
  };

  switch (p) {
    case 'rack': {
      const levels = Math.max(2, Math.round(h / 1.45)), step = h / levels, per = w > 2 ? 2 : 1, slot = (w - 0.1) / per;
      for (const a of [-1, 1]) for (const b of [-1, 1]) B('paint', BLUE, a * (hw - 0.045), 0, b * (hd - 0.045), 0.09, h, 0.09, 'b');
      if (fine) for (const a of [-1, 1]) for (let j = 0; j < levels; j++) M.rod('paint', BLUE, [a * (hw - 0.045), j * step + 0.15, j % 2 ? hd - 0.08 : -hd + 0.08], [a * (hw - 0.045), (j + 1) * step - 0.15, j % 2 ? -hd + 0.08 : hd - 0.08], 0.04);
      for (let j = 0; j < levels; j++) {
        const y = j ? j * step : 0;
        if (j) for (const b of [-1, 1]) B('paint', ORANGE, 0, y - 0.12, b * (hd - 0.03), w - 0.18, 0.12, 0.05);
        for (let i = 0; i < per; i++) {
          const k = j * 3 + i;
          if (R(k + 20) < 0.12) continue;
          load(-hw + 0.05 + (i + 0.5) * slot, y, slot - 0.14, (step - 0.25) * (0.72 + R(k + 30) * 0.28), d - 0.12, k);
        }
      }
      return true;
    }
    case 'shelving': case 'archive': {
      const n = Math.max(3, Math.round(h / 0.5)), step = (h - 0.12) / n, frame = p === 'archive' ? 0x9a9c98 : GREY;
      legs(frame, h, 0.04, 0);
      B('paint', shade(frame, 0.55), 0, 0.1, hd - 0.02, w - 0.06, h - 0.12, 0.02, 'tb');
      for (let j = 0; j < n; j++) {
        const y = 0.1 + j * step;
        B('paint', frame, 0, y, 0, w, 0.035, d);
        const m = p === 'archive' ? 5 : fine ? 4 : 2, cw = (w - 0.1) / m;
        for (let i = 0; i < m; i++) {
          const k = j * 7 + i, v = R(k);
          if (v < 0.1) continue;
          const c = p === 'archive' ? (v < 0.7 ? 0xcfc6ae : 0x8e98a0) : j === 1 && t % 2 ? [0x3d6a9a, 0xa8443a, 0x4c7a58][t % 3] : CARD[Math.floor(R(k + 40) * 4)];
          const bh = (step - 0.08) * (p === 'archive' ? 0.8 : 0.55 + R(k + 60) * 0.4), x = -hw + 0.05 + (i + 0.5) * cw;
          B('paint', c, x, y + 0.035, 0, cw - 0.05, bh, d - 0.12, 'b');
          if (fine && (p === 'archive' || v > 0.7)) F('paint', 0xf0ece0, x, y + 0.035 + bh * 0.4, -(d - 0.12) / 2 - 0.004, cw * 0.4, bh * 0.25);
        }
      }
      return true;
    }
    case 'load': load(0, 0, w, h, d, 1); return true;
    case 'sacks': {
      B('paint', PALLET, 0, 0, 0, w, 0.12, d);
      const n = Math.max(2, Math.round((h - 0.12) / 0.16)), s = (h - 0.12) / n, c = [0xd8ccb0, 0xc4b08a, 0xb8c0a8][t % 3];
      for (let j = 0; j < n; j++) for (const q of [-1, 1]) {
        const turn = j % 2 === 1;
        B('fabric', shade(c, 0.92 + R(j * 2 + q + 1) * 0.12), turn ? (q * w) / 4 : 0, 0.12 + j * s, turn ? 0 : (q * d) / 4, (turn ? w / 2 : w) - 0.05, s - 0.01, (turn ? d : d / 2) - 0.05, 'b');
      }
      return true;
    }
    case 'drums':
      for (const s of [-1, 1]) {
        const c = [0x2f5a8a, 0x3f6a4a, 0x8a3a30, 0x55595e][(t + (s > 0 ? 1 : 0)) % 4];
        C('paint', c, (s * w) / 4, 0, 0, 0.29, h);
        if (fine) for (const y of [0.3, 0.6]) C('paint', shade(c, 0.8), (s * w) / 4, y * h, 0, 0.3, 0.03);
      }
      return true;
    case 'bench': {
      const top = 0.92;
      legs(0x4a5058, top - 0.06);
      B('wood', TOP, 0, top - 0.06, 0, w, 0.06, d);
      B('paint', 0x6a6e72, 0, 0.18, 0, w - 0.12, 0.03, d - 0.14);
      B('paint', 0x5a6470, hw - 0.4, 0.3, 0, 0.6, top - 0.36, d - 0.12);
      for (let j = 0; j < 3; j++) F('paint', 0x7a8490, hw - 0.4, 0.34 + j * 0.17, -(d - 0.12) / 2 - 0.004, 0.54, 0.14);
      if (h > 1.3) {
        B('paint', 0xb89a74, 0, top, hd - 0.03, w, h - top, 0.03);
        for (const s of [-1, 1]) B('paint', 0x4a5058, s * (hw - 0.03), top, hd - 0.06, 0.05, h - top, 0.05, 'tb');
        if (fine) {
          for (let i = 0; i < 7; i++) {
            const x = -hw + 0.25 + (i * (w - 0.5)) / 6, len = 0.18 + R(i) * 0.22, y = h - 0.2 - len;
            F('paint', i % 3 ? 0x3a3e44 : RED, x, y, hd - 0.05, 0.04, len);
            F('paint', 0x3a3e44, x, h - 0.24, hd - 0.052, 0.12, 0.05);
          }
          B('paint', 0x4a5058, 0, h - 0.04, hd - 0.2, w - 0.2, 0.04, 0.3);
          M.quad('glow', 0xfff2dc, [-hw + 0.15, h - 0.045, hd - 0.3], [w - 0.3, 0, 0], [0, 0, 0.16]);
        }
      }
      B('paint', 0x3c5a78, -hw + 0.3, top, -hd + 0.15, 0.18, 0.16, 0.26, 'b');
      if (t % 2) B('paint', RED, 0.3, top, 0.05, 0.5, 0.22, 0.24, 'b'); else B('wood', 0xc8a878, 0.2, top, 0, 0.8, 0.05, 0.3, 'b');
      B('paint', CARD[t % 4], -0.4, 0.21, 0, 0.5, 0.3, 0.4, 'b');
      return true;
    }
    case 'table':
      legs(0x4a5058, h - 0.07, 0.08, 0.08);
      B('wood', TOP, 0, h - 0.07, 0, w, 0.07, d);
      B('paint', 0x6a6e72, 0, 0.2, 0, w - 0.3, 0.03, d - 0.3);
      B('paint', CARD[(t + 1) % 4], -w / 4, 0.23, 0, 0.6, 0.35, 0.5, 'b');
      if (t % 3 === 0) { B('wood', 0xd0b088, -0.3, h, 0, 1.3, 0.04, 0.7, 'b'); B('paint', 0xc8a020, 0.75, h, 0.2, 0.22, 0.2, 0.1, 'b'); }
      else if (t % 3 === 1) { B('paint', CARD[0], -0.5, h, 0.1, 0.55, 0.35, 0.45, 'b'); B('paint', CARD[2], 0.3, h, -0.15, 0.45, 0.25, 0.4, 'b'); }
      else { B('paint', 0x8a9096, 0, h, 0, 1.2, 0.08, 0.5, 'b'); B('paint', RED, 0.85, h, -0.25, 0.4, 0.2, 0.22, 'b'); }
      return true;
    case 'chest': {
      const c = [RED, 0x2e4e7e, 0x3a3d42][t % 3];
      B('paint', c, 0, 0.1, 0, w, h - 0.14, d);
      B('paint', DARK, 0, h - 0.04, 0, w, 0.04, d);
      for (const a of [-1, 1]) for (const b of [-1, 1]) B('paint', DARK, a * (hw - 0.08), 0, b * (hd - 0.08), 0.06, 0.1, 0.08);
      for (let j = 0; j < (fine ? 5 : 2); j++) F('paint', 0xc0c4c8, 0, 0.3 + j * ((h - 0.4) / (fine ? 5 : 2)), -hd - 0.004, w - 0.12, 0.025);
      return true;
    }
    case 'saw':
      B('paint', 0x6c7a70, -0.2, 0, 0, 0.8, h - 0.06, 0.7);
      B('paint', 0xb4b8ba, 0, h - 0.06, 0, w, 0.06, d);
      for (const s of [-1, 1]) B('paint', 0x6c7a70, hw - 0.1, 0, s * (hd - 0.15), 0.05, h - 0.06, 0.05, 'tb');
      B('paint', DARK, 0.35, h, 0, 0.06, 0.07, d, 'b');
      B('paint', 0xd8a020, -0.2, h + 0.06, 0.05, 0.06, 0.05, 0.35);
      F('paint', RED, -0.4, h - 0.3, -0.354, 0.1, 0.1);
      return true;
    case 'drill':
      B('paint', 0x4e6a5c, 0, 0, 0.05, w * 0.8, 0.08, d * 0.85);
      C('paint', IRON, 0, 0.08, hd - 0.15, 0.05, h - 0.4, 8);
      B('paint', 0x4e6a5c, 0, 0.95, -0.05, 0.4, 0.05, 0.4);
      B('paint', 0x4e6a5c, 0, 0.95, 0.15, 0.1, 0.05, 0.25);
      B('paint', 0x4e6a5c, 0, h - 0.4, 0, 0.26, 0.3, d * 0.9);
      B('paint', 0x3a4a42, 0, h - 0.1, 0, 0.3, 0.1, d);
      B('paint', IRON, 0, h - 0.55, -hd + 0.15, 0.04, 0.15, 0.04);
      return true;
    case 'lathe':
      for (const s of [-1, 1]) B('paint', 0x5c6e80, s * (hw - 0.3), 0, 0, 0.5, 0.8, d * 0.8);
      B('paint', 0x4a5a6a, 0, 0.75, 0, w, 0.1, d);
      B('paint', IRON, 0, 0.85, 0, w - 0.1, 0.12, 0.35, 'b');
      B('paint', 0x5c6e80, -hw + 0.3, 0.97, 0, 0.55, h - 0.97, 0.5, 'b');
      roller(M, 'paint', 0xa0a4a8, -hw + 0.65, 1.18, 0, 0.13, 0.14, fine ? 10 : 6);
      B('paint', 0x5c6e80, 0.2, 0.97, 0, 0.4, 0.15, 0.45, 'b');
      B('paint', 0x5c6e80, hw - 0.3, 0.97, 0, 0.3, 0.3, 0.25, 'b');
      F('paint', DARK, -hw + 0.3, 1.05, -0.254, 0.35, 0.2);
      return true;
    case 'stock':
      for (const s of [-1, 0, 1]) {
        B('paint', BLUE, s * (hw - 0.3), 0, hd - 0.06, 0.1, h, 0.1);
        for (let j = 0; j < 4; j++) B('paint', ORANGE, s * (hw - 0.3), 0.15 + j * ((h - 0.5) / 3), 0, 0.06, 0.06, d);
      }
      for (let j = 0; j < 4; j++) {
        const y = 0.21 + j * ((h - 0.5) / 3);
        if ((j + t) % 2) B('wood', 0xc4a074, 0, y, -0.03, w, 0.2, d - 0.2, 'b');
        else for (let i = 0; i < 3; i++) B('paint', i % 2 ? 0x8a8e92 : 0x6a6e72, 0, y, -hd + 0.12 + i * 0.18, w - 0.1, 0.12, 0.12, 'b');
      }
      return true;
    case 'tires':
      legs(GREY, h, 0.05, 0);
      for (let j = 0; j < 2; j++) {
        const y = 0.2 + j * 0.9;
        for (const s of [-1, 1]) B('paint', ORANGE, 0, y, s * 0.2, w, 0.05, 0.05);
        const n = Math.floor((w - 0.15) / 0.28);
        for (let i = 0; i < n; i++) if (R(i + j * 20) > 0.15) roller(M, 'paint', 0x26272a, -hw + 0.22 + i * 0.28, y + 0.33, 0, 0.32, 0.22, fine ? 10 : 6, fine ? 0x121314 : undefined);
      }
      return true;
    case 'lift': {
      const c = 0x2f5f9a;
      for (const s of [-1, 1]) {
        const x = s * (hw - 0.2);
        B('paint', DARK, x, 0, 0, 0.45, 0.03, 0.5);
        B('paint', c, x, 0.03, 0, 0.3, h - 0.03, 0.32);
        B('paint', 0x3a3e44, x - s * 0.2, 0.1, 0, 0.12, 0.6, 0.4);
        for (const e of [-1, 1]) {
          M.rod('paint', 0x3a3e44, [x - s * 0.25, 0.14, e * 0.15], [s * 0.75, 0.14, e * (hd - 0.1)], 0.1);
          C('paint', DARK, s * 0.75, 0.18, e * (hd - 0.1), 0.08, 0.05, 8);
        }
      }
      B('paint', c, 0, h - 0.15, 0, w - 0.5, 0.12, 0.15);
      B('paint', 0xd8d8d4, hw - 0.2, 1.1, -0.25, 0.22, 0.4, 0.18);
      return true;
    }
    case 'mail': {
      legs(GREY, 0.9);
      B('paint', 0xc8c4b8, 0, 0.9, 0, w, 0.05, d);
      B('paint', 0x8c9094, 0, 0.95, hd - 0.17, w, h - 0.95, 0.34);
      F('paint', 0x3a3c40, 0, 1.05, hd - 0.344, w - 0.1, h - 1.1);
      const rows = fine ? 5 : 3, cols = fine ? 8 : 4, rh = (h - 1.1) / rows, cw = (w - 0.1) / cols;
      for (let j = 0; j < rows; j++) {
        F('paint', 0xa8acb0, 0, 1.05 + j * rh, hd - 0.348, w - 0.1, 0.02);
        for (let i = 0; i < cols; i++) {
          const x = -hw + 0.05 + i * cw;
          if (!j) F('paint', 0xa8acb0, x, 1.05, hd - 0.348, 0.015, h - 1.1);
          if (R(i + j * 9) > 0.4) F('paint', R(i * 3 + j) > 0.7 ? 0xc8a878 : 0xeeeae0, x + cw / 2, 1.07 + j * rh, hd - 0.346, cw * 0.7, rh * 0.4);
        }
      }
      B('paint', 0xe8e6e0, -0.4, 0.95, -0.15, 0.6, 0.14, 0.3, 'b');
      B('paint', 0x3d6a9a, 0.4, 0.1, 0, 0.6, 0.5, 0.45);
      return true;
    }
    case 'stall': {
      const g = -hd + 0.6;
      B('paint', CONCRETE, 0, 0, -hd + 0.3, w, 0.2, 0.6);
      B('paint', shade(CONCRETE, 0.95), 0, 0.2, -hd + 0.05, w, 0.25, 0.1, 'b');
      B('paint', CONCRETE, 0, 0.2, g - 0.05, w, 0.25, 0.1, 'b');
      T('fabric', shade(STRAW, 0.85 + R(1) * 0.2), 0, 0.32, -hd + 0.3, w, 0.4);
      B('paint', shade(CONCRETE, 0.9), 0, 0, (g + hd) / 2, w, 0.12, hd - g);
      T('fabric', t % 2 ? 0xb8a070 : 0xa89468, 0, 0.125, (g + hd) / 2, w - 0.1, hd - g - 0.15);
      B('paint', IRON, -hw + 0.03, 0.4, g, 0.06, h - 0.4, 0.06, 'b');
      B('paint', IRON, 0, h - 0.06, g, w, 0.06, 0.06);
      B('paint', IRON, 0, 0.6, g, w, 0.05, 0.05);
      for (const s of [-0.14, 0.14]) B('paint', 0xc8a040, s, 0.65, g, 0.04, h - 0.71, 0.04, 'tb');
      const e = hd - 0.3;
      B('paint', IRON, -hw + 0.03, 1.05, (g + e) / 2, 0.05, 0.05, e - g);
      B('paint', IRON, -hw + 0.03, 0.12, e, 0.05, 0.93, 0.05, 'tb');
      if (fine) B('paint', IRON, -hw + 0.03, 0.55, (g + e) / 2, 0.04, 0.04, e - g);
      return true;
    }
    case 'pen': {
      T('fabric', shade(0xb89c64, 0.9 + R(2) * 0.15), 0, 0.02, 0.2, w - 0.1, d - 0.5);
      B('paint', CONCRETE, 0, 0, -hd + 0.25, w, 0.45, 0.5);
      T('fabric', 0x9a8a50, 0, 0.455, -hd + 0.25, w - 0.2, 0.32);
      const rails = fine ? 4 : 3;
      for (let j = 0; j < rails; j++) {
        const y = 0.35 + (j * (h - 0.4)) / (rails - 1);
        if (y > 0.6) B('paint', IRON, 0, y, -hd + 0.5, w, 0.05, 0.05);
        B('paint', IRON, 0, y, hd - 0.03, w, 0.05, 0.05);
        for (const s of [-1, 1]) B('paint', IRON, s * (hw - 0.03), y, 0.25, 0.05, 0.05, d - 0.5);
      }
      for (const a of [-1, 1]) for (const z of [-hd + 0.5, hd - 0.04]) B('paint', 0x5a6066, a * (hw - 0.04), 0, z, 0.08, h, 0.08);
      if (t % 2) B('fabric', STRAW, hw - 0.8, 0, hd - 0.5, 0.95, 0.38, 0.48);
      else B('paint', 0x6a7076, -hw + 0.6, 0, hd - 0.4, 0.8, 0.55, 0.5);
      return true;
    }
    case 'hay': {
      const n = Math.max(1, Math.floor(h / 0.38 + 0.01));
      for (let j = 0; j < n; j++) {
        const across = j % 2 === 1, m = across ? 4 : 2;
        for (let i = 0; i < m; i++) for (const s of across ? [0] : [-1, 1]) {
          const bw = w / m, x = -hw + (i + 0.5) * bw, z = (s * d) / 4, bd = across ? d : d / 2;
          B('fabric', shade(STRAW, 0.86 + R(i + j * 5 + s) * 0.2), x, j * 0.38, z, bw - 0.02, 0.38, bd - 0.02, 'b');
        }
      }
      return true;
    }
    default: { const never: never = p; return never; }
  }
}
