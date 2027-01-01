import type { Item } from '../furnish.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import { FOOD, type Food } from './tpl-e-food.ts';
import { Pen } from './tpl-e-pen.ts';

const GALLEY = {
  hood: ['board', [3, 0.9, 1.1]],
  oven: ['stove', [1.0, 1.8, 0.9]],
  fryer: ['stove', [0.45, 1.15, 0.8]],
  griddle: ['stove', [0.95, 1.15, 0.8]],
  reachin: ['fridge', [1.35, 2.05, 0.8]],
  walkin: ['fridge', [2.6, 2.6, 2.2]],
  dish: ['sink', [2.4, 1.9, 0.75]],
  hand: ['sink', [0.45, 1.2, 0.4]],
  pans: ['shelf', [0.55, 1.75, 0.7]],
  ice: ['fridge', [0.75, 1.75, 0.8]],
} satisfies Record<string, [string, [number, number, number]]>;
type Galley = keyof typeof GALLEY;
export type Gear = Galley | Food;
export const GEAR: Record<Gear, readonly [string, [number, number, number], ...unknown[]]> = { ...GALLEY, ...FOOD };
export type Fitted = Item & { fix?: string };

const STEEL = 0x9a9ea4, DARK = 0x74787e, DEEP = 0x44474c, IRON = 0x26272a, WHITE = 0xcfd0cc;

export function drawGalley(M: Mesher, it: Fitted, fine = true): boolean {
  if (!it.fix?.startsWith('tple:')) return false;
  const name = it.fix.slice(5) as Gear, { w, h, d, tint } = it, hw = w / 2, hd = d / 2;
  if (Object.hasOwn(FOOD, name)) { FOOD[name as Food][2](new Pen(M, fine, tint), w, h, d); return true; }
  const what = name as Galley;
  const B = (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number) => M.box(m, c, x, y, z, bw, bh, bd, y < 0.01 ? 'b' : '');
  const S = (c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number) => B('metal', c, x, y, z, bw, bh, bd);
  const F = (m: Mat, c: number, x: number, y: number, z: number, fw: number, fh: number) => M.quad(m, c, [x + fw / 2, y, z], [-fw, 0, 0], [0, fh, 0]);
  const T = (m: Mat, c: number, x: number, y: number, z: number, fw: number, fd: number) => M.quad(m, c, [x - fw / 2, y, z + fd / 2], [fw, 0, 0], [0, 0, -fd]);
  const C = (m: Mat, c: number, x: number, y: number, z: number, r: number, ch: number, r1 = r) => M.cyl(m, c, x, y, z, r, ch, r1, fine ? 10 : 6);
  const legs = (top: number, inset = 0.06) => { for (const i of [-1, 1]) for (const j of [-1, 1]) S(DARK, i * (hw - inset), 0, j * (hd - inset), 0.04, top, 0.04); };
  const base = (top: number, doors: number) => {
    legs(0.15);
    S(STEEL, 0, 0.15, 0.02, w - 0.02, top - 0.15, d - 0.04);
    for (let i = 0; i < doors; i++) {
      const x = -hw + ((i + 0.5) / doors) * w;
      F('metal', DEEP, x, 0.2, -hd + 0.037, w / doors - 0.06, top - 0.42);
      F('metal', shade(STEEL, 0.92), x, 0.215, -hd + 0.034, w / doors - 0.09, top - 0.45);
      if (fine) S(DEEP, x, top - 0.3, -hd + 0.02, Math.min(0.3, w / doors - 0.15), 0.025, 0.03);
    }
  };
  switch (what) {
    case 'hood': {
      const top = Math.min(h, 0.6), slope = top - 0.25, back = d * 0.4, dark = 0xa9adb2;
      B('gloss', 0xb6babe, 0, 0, 0, w, 0.25, d);
      M.quad('gloss', dark, [hw, 0.25, -hd], [-w, 0, 0], [0, slope, back]);
      M.quad('gloss', dark, [-hw, 0.25, hd], [w, 0, 0], [0, slope, 0]);
      M.quad('gloss', dark, [hw, 0.25, hd], [0, 0, back - d], [0, slope, 0]);
      M.quad('gloss', dark, [-hw, 0.25, -hd + back], [0, 0, d - back], [0, slope, 0]);
      for (const s of [-1, 1]) {
        const b = M.buf('gloss'), i = b.n;
        M.quad('gloss', dark, [s * hw, 0.25, -hd], [0, 0, back], [0, slope, back]);
        b.pos.splice((i + 3) * 3, 3, ...b.pos.slice((i + 2) * 3, (i + 3) * 3));
        for (let v = i; v < i + 4; v++) { b.nor[v * 3] = s; b.nor[v * 3 + 1] = 0; b.nor[v * 3 + 2] = 0; }
        if (s > 0) b.idx.splice(-6, 6, i, i + 2, i + 1);
        else b.idx.splice(-6, 6, i, i + 1, i + 2);
      }
      T('gloss', 0xa0a4a8, 0, top, back / 2, w, d - back);
      if (h > top + 0.05) B('gloss', 0x9a9ea3, 0, top, hd - 0.3, Math.min(0.8, w * 0.5), h - top, 0.45);
      M.quad('gloss', 0x6c7076, [-hw + 0.08, -0.004, -hd + 0.08], [w - 0.16, 0, 0], [0, 0, d - 0.16]);
      M.quad('glow', 0x8a8070, [-hw + 0.3, -0.008, -hd + 0.14], [w - 0.6, 0, 0], [0, 0, 0.08]);
      if (fine) for (let x = -hw + 0.5; x < hw - 0.3; x += 0.5) { F('gloss', DARK, x, 0.02, -hd - 0.003, 0.012, 0.21); M.quad('gloss', DARK, [x, -0.008, -hd + 0.3], [0.02, 0, 0], [0, 0, d - 0.4]); }
      break;
    }
    case 'oven':
      legs(0.5);
      S(STEEL, 0, 0.5, 0.02, w, h - 0.5, d - 0.04);
      for (const y of [0.6, 1.22]) {
        F('metal', DEEP, -0.08, y, -hd + 0.037, w - 0.3, 0.48);
        F('gloss', 0x3a2a1c, -0.08, y + 0.1, -hd + 0.034, w - 0.48, 0.28);
        S(DARK, w / 2 - 0.3, y + 0.1, -hd + 0.02, 0.03, 0.28, 0.04);
        F('glow', 0x903020, hw - 0.1, y + 0.3, -hd + 0.036, 0.08, 0.05);
      }
      break;
    case 'fryer':
      base(0.9, 1);
      S(DARK, 0, 0.9, hd - 0.06, w - 0.02, h - 0.9, 0.12);
      T('gloss', 0x6a4a18, 0, 0.905, -0.05, w - 0.12, d - 0.3);
      for (const x of [-0.09, 0.09]) { S(DEEP, x, 0.9, -0.05, 0.15, 0.1, 0.32); B('gloss', IRON, x, 0.98, -hd + 0.02, 0.03, 0.03, 0.2); }
      break;
    case 'griddle':
      base(0.88, 2);
      S(DARK, 0, 0.88, hd - 0.05, w - 0.02, h - 0.88, 0.1);
      B('gloss', IRON, 0, 0.88, -0.03, w - 0.08, 0.04, d - 0.2);
      for (const s of [-1, 1]) S(DARK, s * (hw - 0.03), 0.88, 0, 0.02, 0.12, d - 0.2);
      if (fine) for (let i = 0; i < 4; i++) B('gloss', IRON, -hw + 0.15 + (i * (w - 0.3)) / 3, 0.79, -hd + 0.02, 0.05, 0.05, 0.04);
      break;
    case 'reachin': {
      legs(0.12);
      S(STEEL, 0, 0.12, 0.03, w, h - 0.12, d - 0.06);
      F('metal', DEEP, 0, h - 0.28, -hd + 0.057, w - 0.1, 0.22);
      if (fine) for (let i = 0; i < 4; i++) F('metal', DARK, 0, h - 0.25 + i * 0.05, -hd + 0.054, w - 0.4, 0.02);
      F('glow', 0x2a6a50, hw - 0.14, h - 0.2, -hd + 0.05, 0.08, 0.04);
      const n = w > 1 ? 2 : 1, dw = w / n;
      for (let i = 0; i < n; i++) {
        const x = -hw + (i + 0.5) * dw, side = n === 2 && i === 0 ? 1 : -1;
        S(shade(STEEL, 1.05), x, 0.16, -hd + 0.04, dw - 0.03, h - 0.48, 0.04);
        S(DEEP, x + side * (dw / 2 - 0.09), 0.85, -hd + 0.005, 0.03, 0.5, 0.04);
      }
      break;
    }
    case 'walkin': {
      B('paint', WHITE, 0, 0, 0, w, h, d);
      const x = -hw + 0.75;
      F('metal', DEEP, x, 0.02, -hd - 0.004, 1.02, 2.06);
      S(STEEL, x, 0.05, -hd - 0.02, 0.92, 1.98, 0.04);
      F('metal', DARK, x, 0.08, -hd - 0.044, 0.86, 0.4);
      S(DEEP, x + 0.34, 1.0, -hd - 0.07, 0.05, 0.22, 0.06);
      for (const y of [0.4, 1.6]) S(DEEP, x - 0.44, y, -hd - 0.05, 0.12, 0.08, 0.03);
      B('gloss', IRON, x + 0.85, 1.5, -hd - 0.02, 0.22, 0.16, 0.04);
      F('glow', 0x903020, x + 0.85, 1.55, -hd - 0.044, 0.12, 0.05);
      if (fine) for (let s = -hw + 1.9; s < hw - 0.2; s += 1.1) F('paint', 0xc8c8c4, s, 0, -hd - 0.003, 0.015, h);
      break;
    }
    case 'dish': {
      legs(0.86);
      S(DARK, 0, 0.25, 0, w - 0.1, 0.03, d - 0.12);
      S(STEEL, 0, 0.86, 0, w, 0.05, d);
      S(STEEL, 0, 0.91, hd - 0.02, w, 0.3, 0.04);
      const mx = hw - 0.4;
      S(STEEL, mx, 0.91, 0, 0.65, 0.6, 0.65);
      S(DARK, mx, 1.51, 0.1, 0.5, 0.12, 0.4);
      S(DEEP, mx, 1.2, -0.36, 0.6, 0.03, 0.03);
      F('glow', 0x2a6a50, mx, 0.7, -hd + 0.014, 0.1, 0.05);
      S(STEEL, mx, 0.6, 0, 0.65, 0.26, d - 0.04);
      const run = w - 0.9, n = Math.max(1, Math.min(3, Math.floor(run / 0.5)));
      for (let i = 0; i < n; i++) {
        const x = -hw + 0.35 + i * 0.52;
        if (x > mx - 0.55) break;
        S(DARK, x, 0.6, -0.03, 0.46, 0.26, 0.5);
        T('metal', DEEP, x, 0.914, -0.03, 0.44, 0.46);
        if (i === 1 || n === 1) { S(DARK, x, 1.0, hd - 0.08, 0.03, 0.55, 0.03); S(DARK, x, 1.52, hd - 0.22, 0.03, 0.03, 0.3); }
      }
      S(STEEL, -0.4, 1.62, hd - 0.2, w - 0.9, 0.03, 0.4);
      for (const x of [-hw + 0.1, mx - 0.45]) S(DARK, x, 0.91, hd - 0.04, 0.04, 0.71, 0.04);
      F('metal', DEEP, mx, 0.95, -0.329, 0.6, 0.02);
      F('gloss', IRON, mx, 0.66, -hd + 0.018, 0.3, 0.12);
      for (let x = -hw + 0.3, i = 0; x < mx - 0.6; x += 0.6, i++) {
        if ((i + tint) % 2) B('gloss', 0x3a6a9a, x, 1.65, hd - 0.2, 0.45, 0.16, 0.38);
        else C('gloss', 0xd8d8d2, x, 1.65, hd - 0.2, 0.13, 0.2);
      }
      break;
    }
    case 'hand':
      S(STEEL, 0, 0.72, 0, w, 0.16, d);
      T('metal', DEEP, 0, 0.884, -0.02, w - 0.1, d - 0.12);
      S(STEEL, 0, 0.88, hd - 0.02, w, h - 0.88, 0.04);
      S(DARK, 0, 0.95, hd - 0.1, 0.03, 0.03, 0.14);
      break;
    case 'pans':
      for (const i of [-1, 1]) for (const j of [-1, 1]) S(DARK, i * (hw - 0.02), 0.1, j * (hd - 0.02), 0.03, h - 0.1, 0.03);
      S(DARK, 0, 0.1, 0, w, 0.03, d); S(DARK, 0, h - 0.03, 0, w, 0.03, d);
      for (const i of [-1, 1]) for (const j of [-1, 1]) B('gloss', IRON, i * (hw - 0.05), 0, j * (hd - 0.05), 0.05, 0.1, 0.08);
      for (let y = 0.3, i = 0; y < h - 0.15; y += fine ? 0.16 : 0.32, i++) if ((i + tint) % 4) { S(STEEL, 0, y, 0, w - 0.08, 0.02, d - 0.06); if (fine && (i + tint) % 3 === 0) T('paint', 0xb07a40, 0, y + 0.024, 0, w - 0.16, d - 0.14); }
      break;
    case 'ice':
      legs(0.15);
      B('gloss', 0x9aa0a6, 0, 0.15, 0, w, 0.95, d);
      F('gloss', 0x6a7076, 0, 0.75, -hd - 0.004, w - 0.12, 0.3);
      S(STEEL, 0, 1.1, 0.03, w, h - 1.1, d - 0.06);
      F('metal', DEEP, 0, 1.2, -hd + 0.056, w - 0.2, 0.3);
      break;
    default: { const never: never = what; return never; }
  }
  return true;
}
