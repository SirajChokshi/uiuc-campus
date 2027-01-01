import { makeRng } from '../../core/load.ts';
import type { Item } from './furnish.ts';
import { madeByEntry } from './model-entries/_found.ts';
import { Mesher, shade, type Mat, type UV } from './mesher.ts';
import { sportModel } from './sportmodels.ts';

const WOOD = [0x9a7048, 0x6e4a30, 0xb08a5e, 0x5a3c2a, 0x8a6a50], CLOTH = [0x3f5a73, 0x7a4a3a, 0x4f6b55, 0x8c7a62, 0x5b5470, 0xa0663a], BRIGHT = [0xa83a32, 0x2f5d9a, 0xd0a23a, 0x3d7a55, 0x7a4a8a, 0xd8d2c4, 0xc8683a, 0x3a8a8a, 0x2a2e36];
const pick = (a: number[], t: number) => a[Math.abs(t) % a.length];
const DARK = 0x2c2d30, STEEL = 0xa8acb0, WHITE = 0xe6e4de;

export type Decal = (name: string) => UV;

export function model(M: Mesher, it: Item, decal: Decal, detail = true) {
  if (sportModel(M, it, detail)) return;
  if (madeByEntry(M, it, detail, decal)) return;
  const { w, h, d, tint: t } = it, wood = pick(WOOD, t), cloth = pick(CLOTH, t), hw = w / 2, hd = d / 2;
  const R = makeRng(t, it.kind);
  const B = (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number) => M.box(m, c, x, y, z, bw, bh, bd, y < 0.01 ? 'b' : '');
  const S = (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number, r = 0.05) => (detail ? M.soft(m, c, x, y, z, bw, bh, bd, r) : M.box(m, c, x, y, z, bw, bh, bd, 'b'));
  const Cy = (m: Mat, c: number, x: number, y: number, z: number, r: number, ch: number, r1 = r, n = 10) => M.cyl(m, c, x, y, z, r, ch, r1, detail ? n : Math.min(n, 6));
  const F = (m: Mat, c: number, x: number, y: number, z: number, fw: number, fh: number, uv?: UV) => M.quad(m, c, [x + fw / 2, y, z], [-fw, 0, 0], [0, fh, 0], uv);
  const D = (name: string, x: number, y: number, z: number, fw: number, fh: number, c = 0xffffff) => F('sign', c, x, y, z, fw, fh, decal(name));
  const legs = (lw: number, ld: number, lh: number, th = 0.05, m: Mat = 'wood', c = wood) => { for (const i of [-1, 1]) for (const j of [-1, 1]) B(m, c, (i * (lw - th)) / 2, 0, (j * (ld - th)) / 2, th, lh, th); };
  const books = (x0: number, x1: number, y: number, z: number, mh = 0.28, back = false) => {
    if (!detail) { if (back) M.quad('paint', pick(BRIGHT, (t + y * 10) | 0), [x0, y, z], [x1 - x0, 0, 0], [0, mh, 0], undefined, 0.7); else F('paint', pick(BRIGHT, (t + y * 7) | 0), (x0 + x1) / 2, y, z, x1 - x0, mh); return; }
    for (let x = x0; x < x1 - 0.03;) {
      const bw = Math.min(0.035 + R() * 0.05, x1 - x), bh = mh * (0.7 + R() * 0.3), c = shade(pick(BRIGHT, (R() * 99) | 0), 0.7 + R() * 0.5);
      if (R() > 0.06) { if (back) M.quad('paint', c, [x, y, z], [bw * 0.94, 0, 0], [0, bh, 0]); else F('paint', c, x + bw / 2, y, z, bw * 0.94, bh); }
      x += bw;
    }
  };
  const goods = (y: number, z: number, gw: number, gh: number, back = false) => {
    const n = Math.max(2, Math.round(gw / (detail ? 0.16 : 0.6)));
    for (let i = 0; i < n; i++) {
      const x = -gw / 2 + ((i + 0.5) / n) * gw, c = pick(BRIGHT, Math.floor(i / 3) * 7 + ((y * 13) | 0) + t), ph = gh * 0.8;
      if (detail) B('paint', c, x, y, z + (back ? -0.1 : 0.1), (gw / n) * 0.82, ph, 0.2); else if (back) M.quad('paint', c, [x - gw / n / 2, y, z], [gw / n, 0, 0], [0, ph, 0]); else F('paint', c, x, y, z, gw / n, ph);
    }
  };
  const frame = (name: string, c = shade(wood, 0.8)) => { B('wood', c, 0, 0, 0, w, h, d * 0.8); D(name, 0, h * 0.06, -d * 0.4 - 0.004, w * 0.92, h * 0.88); };
  const drawers = (n: number, m = 1, dh = h, c = wood) => {
    for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) {
      const cw = w / m, ch = dh / n, x = -hw + (i + 0.5) * cw;
      F('wood', shade(c, 0.88), x, j * ch + 0.015, -hd - 0.003, cw - 0.04, ch - 0.03);
      if (detail) F('metal', 0xb0a080, x, (j + 0.55) * ch, -hd - 0.006, Math.min(0.14, cw * 0.4), 0.02);
    }
  };
  const upholster = () => {
    S('fabric', shade(cloth, 0.85), 0, 0.1, 0, w, 0.28, d);
    S('fabric', cloth, 0, 0.3, hd - 0.11, w, h - 0.3, 0.22, 0.07);
    for (const i of [-1, 1]) S('fabric', shade(cloth, 0.95), i * (hw - 0.09), 0.25, -0.02, 0.18, 0.37, d - 0.04, 0.06);
    const n = Math.max(1, Math.round((w - 0.36) / 0.8)), cw = (w - 0.36) / n;
    for (let i = 0; i < n; i++) S('fabric', shade(cloth, 1.08), -hw + 0.18 + (i + 0.5) * cw, 0.36, -0.1, cw - 0.02, 0.12, d - 0.28);
    legs(w - 0.1, d - 0.1, 0.1, 0.05, 'wood', 0x3a2a20);
  };
  const pc = (x: number, y: number, z: number) => {
    B('gloss', DARK, x, y + 0.12, z + 0.1, 0.56, 0.34, 0.03); D('screen' + (t % 2), x, y + 0.14, z + 0.083, 0.52, 0.3);
    B('metal', DARK, x, y, z + 0.12, 0.06, 0.14, 0.05); B('paint', 0x3a3a3e, x, y, z - 0.1, 0.42, 0.02, 0.14);
  };

  switch (it.kind) {
    case 'chair': {
      const c = t % 3 ? pick([0x3c5a80, 0x6a6e74, 0xb5562e, 0x4a4a4a], t) : wood;
      if (detail) legs(w - 0.06, d - 0.08, 0.43, 0.03, 'metal', 0x55585c); else B('metal', 0x55585c, 0, 0, 0, w - 0.1, 0.43, 0.04);
      B('paint', c, 0, 0.43, 0, w, 0.04, d - 0.04); B('paint', c, 0, 0.55, hd - 0.04, w - 0.04, h - 0.55, 0.03);
      if (detail) for (const i of [-1, 1]) B('metal', 0x55585c, i * (hw - 0.05), 0.45, hd - 0.05, 0.025, 0.12, 0.025);
      break;
    }
    case 'office_chair': {
      const c = t % 2 ? 0x34363c : 0x2f3d55;
      if (detail) for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5; M.rod('metal', DARK, [0, 0.08, 0], [Math.cos(a) * 0.28, 0.04, Math.sin(a) * 0.28], 0.04); }
      Cy('metal', STEEL, 0, 0.05, 0, 0.03, 0.38);
      S('fabric', c, 0, 0.43, 0, 0.5, 0.08, 0.48, 0.03);
      M.rod('fabric', c, [0, 0.48, 0.22], [0, 0.6, 0.26], 0.08);
      S('fabric', c, 0, 0.58, 0.26, 0.46, h - 0.58, 0.07, 0.03);
      if (detail) for (const i of [-1, 1]) { B('paint', DARK, i * 0.28, 0.66, 0, 0.06, 0.03, 0.28); B('paint', DARK, i * 0.28, 0.46, 0.02, 0.03, 0.2, 0.04); }
      break;
    }
    case 'stool': Cy('metal', DARK, 0, 0, 0, 0.19, 0.02); Cy('metal', STEEL, 0, 0, 0, 0.03, h - 0.06, 0.03, 6); Cy('gloss', t % 2 ? 0x7a2e28 : 0x3a302a, 0, h - 0.07, 0, hw, 0.07); break;
    case 'armchair': case 'sofa': upholster(); break;
    case 'bench': B('wood', wood, 0, h - 0.06, 0, w, 0.06, d); for (const i of [-1, 1]) B('metal', DARK, i * (hw - 0.2), 0, 0, 0.06, h - 0.06, d - 0.08); break;
    case 'booth':
      B('wood', wood, 0, 0.72, 0, w - 0.1, 0.04, 0.75); B('metal', DARK, 0, 0, 0, 0.1, 0.72, 0.1);
      for (const i of [-1, 1]) { B('wood', shade(wood, 0.7), 0, 0, i * (hd - 0.27), w, 0.3, 0.54); S('gloss', 0x7a2a26, 0, 0.3, i * (hd - 0.28), w, 0.16, 0.52); S('gloss', 0x7a2a26, 0, 0.4, i * (hd - 0.08), w, h - 0.4, 0.16); }
      break;
    case 'seat_row': {
      const n = Math.max(1, Math.round(w / 0.57)), c = pick([0x7a2c30, 0x2e4a6e, 0x40503e], t);
      B('fabric', c, 0, 0.4, 0.02, w - 0.06, 0.1, 0.45); B('fabric', shade(c, 0.9), 0, 0.3, 0.27, w - 0.06, h - 0.3, 0.1); B('metal', DARK, 0, 0, 0.15, w - 0.2, 0.4, 0.08);
      if (detail) for (let i = 0; i <= n; i++) { const x = -hw + 0.03 + (i / n) * (w - 0.06); B('wood', wood, x, 0.6, 0.02, 0.06, 0.05, 0.42); if (i < n) B('wood', 0xa88a66, x + w / n / 2, 0.7, -hd + 0.12, 0.36, 0.02, 0.24); }
      break;
    }
    case 'pew': B('wood', 0x6a4428, 0, 0.42, 0, w, 0.05, d - 0.1); B('wood', 0x6a4428, 0, 0.3, hd - 0.06, w, h - 0.3, 0.05); for (const i of [-1, 1]) B('wood', 0x5a3820, i * (hw - 0.04), 0, 0, 0.07, h, d); break;
    case 'bleachers': {
      const n = Math.max(3, Math.round(h / 0.4));
      for (let i = 0; i < n; i++) { const z = -hd + ((i + 0.5) / n) * d, y = ((i + 1) / n) * h; B('concrete', 0x8a8a88, 0, 0, z, w, y - 0.08, d / n); B('paint', i % 2 ? 0x2a4470 : 0xc0582a, 0, y - 0.08, z, w, 0.08, 0.3); }
      break;
    }
    case 'student_desk': B('wood', 0xb89a70, 0, h - 0.03, 0, w, 0.03, d); legs(w - 0.05, d - 0.05, h - 0.03, 0.03, 'metal', 0x606468); if (detail && t % 2) B('paint', WHITE, 0.1, h, 0, 0.2, 0.01, 0.28); break;
    case 'desk': B('wood', wood, 0, h - 0.04, 0, w, 0.04, d); B('wood', shade(wood, 0.85), -hw + 0.22, 0, 0, 0.42, h - 0.04, d - 0.08); B('wood', shade(wood, 0.85), hw - 0.03, 0, 0, 0.04, h - 0.04, d - 0.08); B('wood', shade(wood, 0.8), 0.2, 0.35, hd - 0.08, w - 0.5, h - 0.4, 0.02);
      for (let i = 0; i < 3; i++) F('wood', shade(wood, 1.05), -hw + 0.22, 0.05 + i * 0.22, -hd + 0.036, 0.36, 0.19); break;
    case 'cubicle':
      B('fabric', 0x6c7480, 0, 0, hd - 0.03, w, h, 0.06); B('fabric', 0x6c7480, -hw + 0.03, 0, 0, 0.06, h, d); B('fabric', 0x6c7480, hw - 0.03, 0, hd * 0.4, 0.06, h, d * 0.6);
      B('wood', 0xb8a890, 0, 0.71, hd - 0.4, w - 0.12, 0.04, 0.7); B('metal', 0x707478, hw - 0.3, 0, hd - 0.4, 0.4, 0.71, 0.6);
      pc(0, 0.75, hd - 0.4); break;
    case 'exercise_bike':
      B('metal', DARK, 0, 0, 0, 0.1, 0.08, d); for (const i of [-1, 1]) B('metal', DARK, 0, 0, i * (hd - 0.1), w, 0.06, 0.08);
      B('paint', 0x50555c, 0, 0.08, -hd * 0.35, 0.16, 0.5, 0.55); M.rod('metal', STEEL, [0, 0.08, hd * 0.3], [0, h * 0.68, hd * 0.55], 0.06);
      S('gloss', DARK, 0, h * 0.68, hd * 0.55, 0.24, 0.07, 0.28); M.rod('metal', STEEL, [0, 0.5, -hd * 0.4], [0, h, -hd * 0.55], 0.06); B('gloss', DARK, 0, h - 0.04, -hd * 0.55, w, 0.04, 0.08); break;
    case 'computer': pc(0, 0, 0); break;
    case 'table': B('wood', wood, 0, h - 0.04, 0, w, 0.04, d); legs(w - 0.1, d - 0.1, h - 0.04, 0.06);
      if (detail) for (const i of [-1, 1]) Cy('gloss', WHITE, i * w * 0.25, h, i * 0.15, 0.12, 0.015, 0.13, 8); break;
    case 'cafe_table': case 'high_table': case 'round_table': {
      const r = Math.min(hw, hd);
      if (it.kind === 'round_table') { Cy('fabric', 0xe8e2d6, 0, 0.15, 0, r, h - 0.15, r * 0.98, 16); Cy('gloss', 0xc8b080, 0, h, 0, 0.06, 0.25); }
      else { Cy('wood', wood, 0, h - 0.035, 0, r, 0.035, r, 14); Cy('metal', DARK, 0, 0, 0, 0.035, h - 0.03, 0.035, 6); Cy('metal', DARK, 0, 0, 0, r * 0.6, 0.02); if (detail) Cy('gloss', WHITE, r * 0.3, h, 0.1, 0.035, 0.1, 0.045, 6); }
      break;
    }
    case 'conference_table': S('wood', 0x6a4630, 0, h - 0.05, 0, w, 0.05, d, 0.2); for (const i of [-1, 1]) B('wood', 0x4a3022, i * w * 0.28, 0, 0, 0.12, h - 0.05, d * 0.5); break;
    case 'reading_table': B('wood', 0x6e4a30, 0, h - 0.05, 0, w, 0.05, d); legs(w - 0.2, d - 0.2, h - 0.05, 0.1, 'wood', 0x5a3c28);
      for (const i of [-1, 1]) { Cy('metal', 0xb08a40, i * w * 0.22, h, 0, 0.02, 0.35, 0.02, 6); B('gloss', 0x2e6a44, i * w * 0.22, h + 0.33, 0, 0.36, 0.09, 0.16); M.quad('glow', 0xffe0a0, [i * w * 0.22 - 0.16, h + 0.328, -0.06], [0.32, 0, 0], [0, 0, 0.12]); } break;
    case 'coffee_table': S('wood', wood, 0, h - 0.05, 0, w, 0.05, d, 0.04); legs(w - 0.08, d - 0.08, h - 0.05); B('paint', pick(BRIGHT, t), 0.2, h, 0, 0.25, 0.04, 0.2); break;
    case 'lectern': B('wood', wood, 0, 0, 0, w * 0.8, h - 0.1, d * 0.8); B('wood', shade(wood, 1.15), 0, h - 0.1, 0, w, 0.08, d); F('paint', 0x1f3a68, 0, h * 0.5, -d * 0.4 - 0.003, 0.25, 0.3); break;
    case 'instructor': { const top = Math.min(0.95, h); B('wood', 0x7a5a40, 0, 0, 0, w, top, d - 0.1); B('gloss', 0x3a3a3a, 0, top, 0, w + 0.04, 0.04, d - 0.06);
      B('gloss', DARK, 0.3, top + 0.12, 0.05, 0.5, 0.3, 0.03); M.quad('glow', 0x6a88b0, [0.07, top + 0.14, 0.068], [0.46, 0, 0], [0, 0.26, 0]); B('metal', DARK, 0.3, top, 0.04, 0.05, 0.14, 0.05); break; }
    case 'reception': case 'counter': case 'serving_counter': case 'bar_counter': {
      const top = it.kind === 'serving_counter' ? 0.92 : h, body = it.kind === 'bar_counter' ? 0x4a2c1c : wood;
      B(it.kind === 'serving_counter' ? 'metal' : 'wood', it.kind === 'serving_counter' ? STEEL : body, 0, 0, 0, w - 0.06, top - 0.05, d - 0.1);
      F('paint', shade(body, 0.7), 0, 0, -hd + 0.047, w - 0.06, 0.1);
      B('gloss', it.kind === 'bar_counter' ? 0x5a3420 : 0xd8d4cc, 0, top - 0.05, 0, w, 0.05, d);
      if (it.kind === 'reception') { F('paint', 0x1f3a68, 0, 0.45, -hd + 0.047, w * 0.6, 0.3); B('gloss', DARK, -0.4, top, 0.05, 0.5, 0.3, 0.03); }
      else if (it.kind === 'counter') { B('gloss', DARK, w * 0.25, top, 0, 0.35, 0.3, 0.3); B('glow', 0x7aa0c0, w * 0.25, top + 0.3, -0.05, 0.25, 0.1, 0.02); B('metal', STEEL, -w * 0.25, top, 0.1, 0.5, 0.38, 0.4); for (let i = 0; i < 4; i++) Cy('paint', 0xe8dcc8, -0.1 + i * 0.1, top, -0.15, 0.035, 0.12, 0.045, 6); }
      else if (it.kind === 'serving_counter') { const n = Math.floor(w / 0.5); for (let i = 0; i < n; i++) B('paint', pick([0xc86a30, 0x6a9a3a, 0xe0c070, 0x8a3a28], i + t), -hw + (i + 0.5) * (w / n), top, 0, w / n - 0.08, 0.02, d * 0.5);
        for (const i of [-1, 1]) B('metal', STEEL, i * (hw - 0.1), top, -0.25, 0.03, 0.45, 0.03); B('glass', 0xa0c0d0, 0, top + 0.15, -0.25, w - 0.2, 0.28, 0.01); }
      else { B('metal', 0xb89a50, 0, 0.2, -hd - 0.08, w, 0.04, 0.04); for (let i = 0; i < 5; i++) Cy('metal', 0xc0a060, -0.6 + i * 0.25, top, 0.1, 0.02, 0.3, 0.02, 6); }
      break;
    }
    case 'back_bar': B('wood', 0x4a2c1c, 0, 0, 0, w, 0.9, d); B('wood', 0x3a2418, 0, 0.9, hd - 0.04, w, h - 0.9, 0.08); F('glow', 0x6a4a28, 0, 1.0, hd - 0.085, w - 0.2, h - 1.2);
      for (let j = 0; j < 3; j++) { B('wood', 0x4a2c1c, 0, 1.0 + j * 0.38, 0.08, w, 0.03, 0.28); for (let i = 0; i < (detail ? 14 : 6); i++) Cy('gloss', pick(BRIGHT, i * 3 + j), -hw + 0.15 + (i / ((detail ? 14 : 6) - 1)) * (w - 0.3), 1.03 + j * 0.38, 0.06, 0.04, 0.26, 0.02, 5); } break;
    case 'bookshelf': case 'stacks': {
      const two = it.kind === 'stacks', c = two ? 0x5c6066 : wood, m: Mat = two ? 'metal' : 'wood', n = 5;
      B(m, shade(c, 0.6), 0, 0, two ? 0 : hd - 0.02, w, h, 0.03);
      for (const i of [-1, 1]) B(m, c, i * (hw - 0.02), 0, 0, 0.04, h, d);
      for (let j = 0; j <= n; j++) { const y = 0.05 + (j / n) * (h - 0.08); B(m, c, 0, y, 0, w - 0.06, 0.03, d - 0.02); if (j < n) { books(-hw + 0.05, hw - 0.05, y + 0.03, -hd + 0.04); if (two) books(-hw + 0.05, hw - 0.05, y + 0.03, hd - 0.04, 0.28, true); } }
      break;
    }
    case 'gondola': case 'wall_shelf': {
      const two = it.kind === 'gondola', n = 4;
      B('paint', 0xc8c8c4, 0, 0, two ? 0 : hd - 0.03, w, h, 0.05);
      for (let j = 0; j < n; j++) { const y = (j / n) * h; B('paint', 0xa8a8a4, 0, y, 0, w, 0.08, d); goods(y + 0.08, -hd + 0.03, w - 0.05, (h / n) * 0.75); if (two) goods(y + 0.08, hd - 0.03, w - 0.05, (h / n) * 0.75, true); }
      break;
    }
    case 'display_table': B('wood', wood, 0, 0, 0, w, h, d); for (let i = 0; i < 6; i++) B('fabric', pick(BRIGHT, i + t), ((i % 3) - 1) * w * 0.3, h, (i < 3 ? -1 : 1) * d * 0.22, w * 0.24, 0.08 + (i % 2) * 0.06, d * 0.32); break;
    case 'clothes_rack': Cy('metal', STEEL, -hw, 0, 0, 0.02, h); Cy('metal', STEEL, hw, 0, 0, 0.02, h); B('metal', STEEL, 0, h - 0.03, 0, w, 0.03, 0.03); for (let i = 0; i < 10; i++) B('fabric', pick(BRIGHT, (i >> 1) + t), -hw + 0.15 + (i * (w - 0.3)) / 9, h - 0.85, 0, 0.07, 0.8, d); break;
    case 'cooler': B('paint', DARK, 0, 0, 0.1, w, h, d - 0.2); F('glow', 0xb8c4cc, 0, 0.25, -hd + 0.195, w - 0.1, h - 0.5);
      for (let j = 0; j < 5; j++) books(-hw + 0.08, hw - 0.08, 0.32 + j * 0.3, -hd + 0.15, 0.22);
      for (let i = 0; i <= 3; i++) B('metal', 0x55585c, -hw + 0.03 + (i * (w - 0.06)) / 3, 0.2, -hd + 0.1, 0.05, h - 0.2, 0.2); B('paint', DARK, 0, h - 0.2, -hd + 0.1, w, 0.2, 0.2); F('glow', 0x3a70b0, 0, h - 0.17, -hd - 0.002, w - 0.1, 0.14); break;
    case 'cabinet': B('metal', 0x9a9a94, 0, 0, 0, w, h, d); for (let i = 0; i < 4; i++) { F('metal', 0xaaa9a2, 0, 0.03 + (i * h) / 4, -hd - 0.003, w - 0.05, h / 4 - 0.04); F('paint', DARK, 0, ((i + 0.7) * h) / 4, -hd - 0.006, 0.14, 0.025); } break;
    case 'lockers': case 'mailboxes': {
      const mail = it.kind === 'mailboxes', nx = Math.round(w / (mail ? 0.2 : 0.32)), ny = mail ? 6 : 2, c = mail ? 0xa89878 : pick([0x2e4a70, 0x8a8c90, 0xa85a30], t);
      B('metal', shade(c, 0.6), 0, 0, 0, w, h, d);
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = -hw + ((i + 0.5) * w) / nx, y = (j * h) / ny; F('metal', c, x, y + 0.01, -hd - 0.003, w / nx - 0.02, h / ny - 0.02); if (!mail) F('paint', DARK, x + 0.08, y + h / ny / 2, -hd - 0.006, 0.03, 0.1); }
      break;
    }
    case 'shelf': case 'rack': {
      const big = it.kind === 'rack', n = big ? 3 : 4;
      legs(w, d, h, big ? 0.1 : 0.04, 'metal', big ? 0x2a4a8a : 0x707478);
      for (let j = 0; j < n; j++) { const y = 0.15 + (j * (h - 0.2)) / n; B('metal', big ? 0xd06a20 : 0x808488, 0, y - 0.06, 0, w, 0.06, d);
        for (let x = -hw + 0.1; x < hw - 0.4;) { const bw = Math.min((big ? 1.1 : 0.35) + R() * 0.3, hw - x - 0.05); if (R() > 0.15) B('paint', shade(0xb08a5a, 0.8 + R() * 0.3), x + bw / 2, y, 0, bw - 0.05, (h / n) * (0.5 + R() * 0.3), d * 0.8); x += bw; } }
      break;
    }
    case 'crates': B('wood', 0xa08058, 0, 0, 0, w, 0.12, d); B('paint', 0xb08a5a, 0, 0.12, 0, w * 0.9, h * 0.45, d * 0.9); B('paint', 0xa07c50, -w * 0.15, 0.12 + h * 0.45, 0, w * 0.55, h * 0.55 - 0.12, d * 0.8); break;
    case 'machine': B('metal', pick([0x7a848a, 0x6a7a6a, 0x9a9688], t), 0, 0, 0, w, h * 0.7, d); Cy('metal', 0x8a8e90, -w * 0.25, h * 0.7, 0, d * 0.3, h * 0.3); for (let i = 0; i < 6; i++) F('paint', DARK, w * 0.2, 0.4 + i * 0.12, -hd - 0.003, w * 0.35, 0.05); F('glow', 0x50d070, -w * 0.3, h * 0.5, -hd - 0.003, 0.08, 0.08); break;
    case 'server_rack': B('metal', DARK, 0, 0, 0, w, h, d); if (detail) for (let i = 0; i < 12; i++) { F('paint', 0x404448, 0, 0.15 + i * 0.14, -hd - 0.003, w - 0.1, 0.1); F('glow', i % 3 ? 0x40c060 : 0x4080e0, -hw + 0.1 + (i % 4) * 0.05, 0.19 + i * 0.14, -hd - 0.006, 0.03, 0.02); } break;
    case 'workbench': B('wood', 0xa88860, 0, h - 0.06, 0, w, 0.06, d); legs(w - 0.05, d - 0.05, h - 0.06, 0.07, 'metal', 0x505860); B('wood', 0x8a7050, 0, 0.2, 0, w - 0.1, 0.03, d - 0.1); B('metal', 0xa83a32, 0.5, h, 0.15, 0.5, 0.25, 0.25); break;
    case 'lab_bench': B('paint', 0xc8ccc8, 0, 0, 0, w - 0.08, h - 0.04, d - 0.1); B('gloss', 0x26282a, 0, h - 0.04, 0, w, 0.04, d); B('metal', 0xd0d0d0, 0, h + 0.5, 0, w - 0.4, 0.03, 0.3);
      for (const i of [-1, 0, 1]) B('metal', STEEL, i * (hw - 0.25), h, 0, 0.04, 0.5, 0.25);
      if (detail) for (let i = 0; i < 6; i++) { const x = -hw + 0.4 + (i * (w - 0.8)) / 5, z = i % 2 ? 0.35 : -0.35; if (i % 3) Cy('gloss', pick([0xd8e4e8, 0x7aa8c8, 0xc8a060], i), x, h, z, 0.05, 0.16, 0.04, 6); else B('gloss', WHITE, x, h, z, 0.18, 0.35, 0.22); Cy('gloss', 0x8a5a30, x, h + 0.53, 0, 0.04, 0.18, 0.03, 6); }
      break;
    case 'fume_hood': B('paint', 0xd8d8d4, 0, 0, 0, w, h, d); F('gloss', 0x30383c, 0, 0.95, -hd - 0.003, w - 0.25, 0.75); F('glass', 0xb0c8d0, 0, 1.3, -hd - 0.01, w - 0.25, 0.4); F('glow', 0xe0e8ff, 0, 1.64, -hd - 0.006, w - 0.4, 0.04); break;
    case 'printer': B('gloss', 0xd8d8d4, 0, 0, 0, w, 0.85, d); B('paint', 0x444448, 0, 0.85, 0.05, w - 0.1, 0.12, d - 0.15); B('gloss', 0xc8c8c4, 0, 0.97, 0, w, 0.12, d); F('glow', 0x5080c0, 0.15, 0.9, -hd - 0.003, 0.2, 0.12); break;
    case 'vending': case 'atm': case 'arcade': {
      B('gloss', it.kind === 'atm' ? 0x5a6068 : pick([0x8a2a2a, 0x2a3a7a, 0x333338], t), 0, 0, 0, w, h, d);
      if (it.kind === 'vending') { D('vending', -0.1, 0.7, -hd - 0.004, w * 0.65, 1.05); F('paint', 0x111111, -0.1, 0.2, -hd - 0.004, w * 0.6, 0.25); }
      else { D(it.kind === 'atm' ? 'screen0' : 'screen1', 0, h * 0.58, -hd - 0.004, w * 0.7, h * 0.25); B('paint', DARK, 0, h * 0.5, -hd - 0.1, w * 0.8, 0.05, 0.2); if (it.kind === 'arcade') F('glow', pick([0xff6040, 0x40c0ff, 0xffc040], t), 0, h - 0.2, -hd - 0.004, w - 0.1, 0.15); }
      break;
    }
    case 'trash': Cy('paint', 0x50545a, 0, 0, 0, hw * 0.85, h, hw); Cy('paint', 0x222222, 0, h, 0, hw * 0.7, 0.005); break;
    case 'fountain': B('metal', STEEL, 0, 0, 0, w, h * 0.7, d); B('metal', 0x707478, 0, h * 0.7, -0.02, w * 0.8, 0.01, d * 0.7); break;
    case 'plant': Cy('paint', pick([0xa85a38, 0xd8d4cc, 0x40444a], t), 0, 0, 0, hw * 0.55, 0.4, hw * 0.75); Cy('wood', 0x5a4030, 0, 0.4, 0, 0.02, h * 0.4, 0.02, 5);
      for (let i = 0; i < (detail ? 7 : 3); i++) { const a = i * 2.4, rr = i ? hw * 0.55 : 0; M.ball('fabric', shade(0x3e6a30, 0.8 + (i % 3) * 0.2), Math.cos(a) * rr, h * (0.5 + (i % 4) * 0.12), Math.sin(a) * rr, hw * 0.6, hw * 0.45, hw * 0.6, detail ? 6 : 4); } break;
    case 'lamp': Cy('metal', DARK, 0, 0, 0, 0.14, 0.02); Cy('metal', DARK, 0, 0, 0, 0.015, h - 0.3, 0.015, 5); Cy('glow', 0xd8b888, 0, h - 0.32, 0, hw, 0.32, hw * 0.7); break;
    case 'rug': { const c = pick([0x7a3a34, 0x3a4a6a, 0x8a7a60, 0x4a6a5a], t); M.quad('fabric', c, [-hw, 0.012, hd], [w, 0, 0], [0, 0, -d]); M.quad('fabric', shade(c, 1.35), [-hw + 0.12, 0.016, hd - 0.12], [w - 0.24, 0, 0], [0, 0, -(d - 0.24)]); M.quad('fabric', c, [-hw + 0.3, 0.02, hd - 0.3], [w - 0.6, 0, 0], [0, 0, -(d - 0.6)]); break; }
    case 'mat': M.quad('fabric', 0x3a3a3c, [-hw, 0.012, hd], [w, 0, 0], [0, 0, -d]); break;
    case 'bed': case 'twin_bed': case 'hospital_bed': {
      const hosp = it.kind === 'hospital_bed';
      if (hosp) legs(w - 0.1, d - 0.1, 0.5, 0.05, 'metal', STEEL); else { B('wood', wood, 0, 0.05, 0, w, 0.28, d); B('wood', shade(wood, 0.9), 0, 0, hd - 0.04, w, h, 0.08); }
      const y = hosp ? 0.5 : 0.33;
      S('fabric', 0xe8e6e0, 0, y, -0.03, w - 0.04, 0.22, d - 0.1);
      S('fabric', hosp ? 0x8aa8c0 : cloth, 0, y + 0.02, -0.33, w, 0.23, d - 0.68);
      const n = w > 1.2 ? 2 : 1; for (let i = 0; i < n; i++) S('fabric', 0xf0eee8, ((i + 0.5) / n - 0.5) * w, y + 0.2, hd - 0.35, w / n - 0.2, 0.12, 0.4);
      break;
    }
    case 'nightstand': B('wood', wood, 0, 0, 0, w, h, d); drawers(2); Cy('gloss', 0xc8c0b0, 0, h, 0.05, 0.07, 0.22, 0.04, 8); Cy('glow', 0xc8a878, 0, h + 0.22, 0.05, 0.14, 0.2, 0.1); break;
    case 'dresser': B('wood', wood, 0, 0, 0, w, h, d); drawers(3, 2); break;
    case 'wardrobe': B('wood', wood, 0, 0, 0, w, h, d); drawers(1, 2); break;
    case 'tv': B('wood', shade(wood, 0.8), 0, 0, 0, w, 0.5, d); B('gloss', 0x111114, 0, 0.58, 0.05, Math.min(1.3, w * 0.9), h - 0.6, 0.05); B('paint', DARK, 0, 0.5, 0.05, 0.3, 0.08, 0.15); break;
    case 'kitchen_counter': {
      const c = pick([0xd8d4c8, 0x7a8a80, 0x9a7650, 0x4a5468], t);
      B('wood', c, 0, 0, 0.02, w, h - 0.04, d - 0.04); B('floor_terrazzo', 0xb8b4ac, 0, h - 0.04, 0, w, 0.04, d);
      const n = Math.max(1, Math.round(w / 0.6));
      for (let i = 0; i < n; i++) { const x = -hw + ((i + 0.5) * w) / n; F('wood', shade(c, 0.9), x, 0.1, -hd + 0.037, w / n - 0.04, h - 0.2); F('metal', STEEL, x + w / n / 3, h - 0.3, -hd + 0.034, 0.015, 0.12); }
      B('metal', STEEL, 0, h, 0, 0.5, 0.008, 0.38); M.rod('metal', STEEL, [0, h, 0.24], [0, h + 0.28, 0.2], 0.025); M.rod('metal', STEEL, [0, h + 0.28, 0.2], [0, h + 0.25, 0.06], 0.025);
      if (detail) { B('wood', c, 0, 1.5, hd - 0.17, w, 0.7, 0.34); Cy('gloss', 0x222222, hw - 0.3, h, 0.15, 0.08, 0.3, 0.08, 8); }
      break;
    }
    case 'fridge': B('metal', t % 2 ? 0xb0b4b8 : 0xd8d8d4, 0, 0, 0, w, h, d); F('paint', DARK, 0, h * 0.65, -hd - 0.003, w, 0.015); B('metal', 0x606468, -hw + 0.08, h * 0.4, -hd - 0.02, 0.03, 0.35, 0.03); break;
    case 'stove': B('metal', 0xb0b4b8, 0, 0, 0, w, 0.9, d); F('gloss', 0x18181a, 0, 0.25, -hd - 0.003, w * 0.75, 0.4); B('gloss', 0x18181a, 0, 0.9, 0, w, 0.02, d); B('metal', 0xb0b4b8, 0, 0.92, hd - 0.04, w, 0.12, 0.08); if (detail) for (let i = 0; i < 4; i++) Cy('metal', 0x444444, (i % 2 ? 0.18 : -0.18), 0.92, i < 2 ? -0.15 : 0.13, 0.09, 0.01); break;
    case 'washer': B('gloss', WHITE, 0, 0, 0, w, h, d); F('gloss', 0x30343a, 0, 0.3, -hd - 0.003, 0.38, 0.38); F('paint', 0x8a8e94, 0, 0.8, -hd - 0.003, w - 0.06, 0.1); break;
    case 'prep_table': B('metal', STEEL, 0, h - 0.05, 0, w, 0.05, d); legs(w - 0.05, d - 0.05, h, 0.04, 'metal', STEEL); B('metal', STEEL, 0, 0.25, 0, w - 0.1, 0.03, d - 0.1); B('wood', 0xc8a878, 0.3, h, 0, 0.5, 0.03, 0.35); Cy('metal', 0xc0c0c0, -0.5, h, 0, 0.15, 0.2); break;
    case 'toilet': case 'stall': {
      const z = it.kind === 'stall' ? hd - 0.4 : 0;
      Cy('gloss', WHITE, 0, 0, z - 0.08, 0.12, 0.4, 0.2); Cy('gloss', 0xf4f4f0, 0, 0.4, z - 0.08, 0.2, 0.03); B('gloss', WHITE, 0, 0.4, z + 0.25, 0.42, 0.38, 0.18);
      if (it.kind === 'stall') { const c = pick([0x8a8c90, 0x5a6a80, 0xa89a88], t % 3); B('paint', c, -hw + 0.015, 0.3, 0, 0.03, h - 0.3, d); B('paint', c, hw - 0.015, 0.3, 0, 0.03, h - 0.3, d); B('paint', shade(c, 1.05), 0.1, 0.3, -hd + 0.02, w - 0.3, h - 0.35, 0.03); }
      break;
    }
    case 'sink': case 'vanity': {
      const n = Math.max(1, Math.round(w / 0.8));
      B('wood', wood, 0, 0.2, 0.02, w, h - 0.3, d - 0.06); B('gloss', WHITE, 0, h - 0.1, 0, w, 0.06, d);
      for (let i = 0; i < n; i++) { const x = -hw + ((i + 0.5) * w) / n; Cy('gloss', 0xa8b0b4, x, h - 0.04, -0.03, 0.17, 0.005); B('metal', STEEL, x, h - 0.04, hd - 0.08, 0.03, 0.15, 0.03); B('metal', STEEL, x, h + 0.1, hd - 0.14, 0.03, 0.03, 0.14); }
      break;
    }
    case 'shower': B('gloss', WHITE, 0, 0, 0, w, 0.1, d); B('floor_tile', 0xd0d4d4, hw - 0.02, 0, 0, 0.04, h, d); B('floor_tile', 0xd0d4d4, -hw + 0.02, 0, 0, 0.04, h, d); F('glass', 0xb0c8d0, 0, 0.1, -hd, w, h - 0.2); B('metal', STEEL, 0, h - 0.1, -hd, w, 0.03, 0.03); break;
    case 'bathtub': B('gloss', WHITE, 0, 0, 0, w, h, d); M.quad('gloss', 0xb8c4c8, [-hw + 0.1, h + 0.003, hd - 0.1], [w - 0.2, 0, 0], [0, 0, -(d - 0.2)]); B('fabric', cloth, hw - 0.3, h, -hd + 0.02, 0.5, 1.5, 0.02); break;
    case 'exam_table': B('paint', 0xc8c4b8, 0, 0, 0, w - 0.1, 0.7, d - 0.2); S('gloss', 0x4a6a80, 0, 0.7, 0, w, 0.15, d); M.quad('paint', 0xf0f0f0, [-0.25, 0.853, hd - 0.1], [0.5, 0, 0], [0, 0, -(d - 0.2)]); break;
    case 'salon_chair': Cy('metal', STEEL, 0, 0, 0, 0.3, 0.03); Cy('metal', STEEL, 0, 0, 0, 0.06, 0.45); S('gloss', 0x2a2220, 0, 0.45, 0, 0.52, 0.12, 0.52); S('gloss', 0x2a2220, 0, 0.55, 0.27, 0.5, 0.55, 0.1); break;
    case 'treadmill': B('paint', DARK, 0, 0.05, 0, w - 0.15, 0.15, d); for (const i of [-1, 1]) M.rod('metal', 0x707478, [i * 0.38, 0.15, -hd + 0.2], [i * 0.38, 1.2, -hd + 0.4], 0.06); B('paint', 0x40444a, 0, 1.15, -hd + 0.4, w, 0.25, 0.2); M.quad('glow', 0x4080c0, [-0.15, 1.22, -hd + 0.503], [0.3, 0, 0], [0, 0.12, 0]); break;
    case 'weights': B('metal', DARK, 0, 0, 0, w, 0.05, d); legs(w, d, 0.8, 0.05, 'metal', DARK); for (const y of [0.45, 0.8]) { B('metal', 0x505458, 0, y, 0, w, 0.04, 0.4); for (let i = 0; i < 8; i++) B('metal', 0x222222, -hw + 0.15 + (i * (w - 0.3)) / 7, y + 0.04, 0, 0.16, 0.12, 0.3); } break;
    case 'squat_rack': legs(w - 0.2, d - 0.2, h, 0.07, 'metal', 0x8a2a22); for (const i of [-1, 1]) B('metal', 0x8a2a22, i * (hw - 0.135), h - 0.07, 0, 0.07, 0.07, d - 0.2); B('metal', STEEL, 0, 1.4, -hd + 0.05, 2.1, 0.03, 0.03); for (const i of [-1, 1]) B('paint', 0x1a1a1a, i * 0.85, 1.2, -hd + 0.05, 0.08, 0.42, 0.42); break;
    case 'weight_bench': S('gloss', 0x222224, 0, h - 0.1, 0, 0.32, 0.1, d); for (const i of [-1, 1]) B('metal', 0x505458, 0, 0, i * (hd - 0.2), w, h - 0.1, 0.05); break;
    case 'hoop': B('paint', 0x1f3a68, 0, 0, hd - 0.5, 1.0, 1.8, 1.0); M.rod('metal', DARK, [0, 1.6, hd - 0.5], [0, 3.3, -hd + 0.6], 0.14); B('gloss', 0xe8ecf0, 0, 2.9, -hd + 0.6, 1.8, 1.05, 0.04); F('paint', 0xc85a20, 0, 3.05, -hd + 0.575, 0.6, 0.45); F('gloss', 0xe8ecf0, 0, 3.1, -hd + 0.572, 0.5, 0.35); Cy('metal', 0xd85a20, 0, 3.03, -hd + 0.32, 0.24, 0.03, 0.24, 10); Cy('fabric', 0xf0f0f0, 0, 2.65, -hd + 0.32, 0.14, 0.38, 0.23, 8); break;
    case 'court': {
      const L = (x: number, z: number, lw: number, ld: number, c = 0xf0f0e8) => M.quad('paint', c, [x - lw / 2, 0.01, z + ld / 2], [lw, 0, 0], [0, 0, -ld]);
      const e = 0.07; L(0, -hd, w, e); L(0, hd, w, e); L(-hw, 0, e, d); L(hw, 0, e, d); L(0, 0, e, d);
      for (const i of [-1, 1]) { M.quad('paint', 0x2a4470, [i * (hw - w * 0.1) - w * 0.1, 0.007, d * 0.16], [w * 0.2, 0, 0], [0, 0, -d * 0.32]); }
      for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, b2 = ((i + 1) / 24) * Math.PI * 2, r = Math.min(1.8, hd / 3); M.quad('paint', 0xf0f0e8, [Math.cos(a) * r, 0.01, Math.sin(a) * r], [(Math.cos(b2) - Math.cos(a)) * r, 0, (Math.sin(b2) - Math.sin(a)) * r], [Math.cos(a) * e, 0, Math.sin(a) * e]); }
      break;
    }
    case 'bay': for (const i of [-1, 1]) M.quad('paint', 0xd8d8d0, [i * hw - 0.05, 0.01, hd], [0.1, 0, 0], [0, 0, -d]); break;
    case 'parked_car': break;
    case 'column': B('concrete', 0xa8a6a0, 0, 0, 0, w, h, d); B('paint', 0xd0a020, 0, 0, 0, w + 0.02, 0.9, d + 0.02); break;
    case 'pool_table': B('wood', 0x4a2c1c, 0, 0.55, 0, w, h - 0.55, d); B('fabric', 0x2a6a48, 0, h, 0, w - 0.25, 0.005, d - 0.25); legs(w - 0.3, d - 0.3, 0.55, 0.15); if (detail) for (let i = 0; i < 7; i++) M.ball('gloss', pick(BRIGHT, i), (R() - 0.5) * 1.8, h + 0.03, (R() - 0.5) * 0.9, 0.03, 0.03, 0.03, 5); break;
    case 'ping_pong': B('paint', 0x2a4a80, 0, 0.73, 0, w, 0.03, d); legs(w - 0.6, d - 0.4, 0.73, 0.05, 'metal', DARK); B('paint', 0xe0e0e0, 0, 0.76, 0, 0.01, 0.15, d); break;
    case 'piano': B('gloss', 0x1e1612, 0, 0, 0.1, w, h, d - 0.2); B('gloss', 0x1e1612, 0, 0.62, -hd + 0.12, w, 0.1, 0.25); B('gloss', 0xf0eee8, 0, 0.72, -hd + 0.1, w - 0.2, 0.02, 0.18); for (const i of [-1, 1]) B('gloss', 0x1e1612, i * (hw - 0.05), 0, -hd + 0.1, 0.06, 0.62, 0.06); break;
    case 'altar': B('stone', 0xd8d0c0, 0, 0, 0, w, h, d); B('fabric', 0xf0ece0, 0, h, 0, w + 0.05, 0.02, d + 0.05); F('fabric', 0x7a2a30, 0, h - 0.6, -hd - 0.004, 0.6, 0.6); for (const i of [-1, 1]) { Cy('paint', WHITE, i * 0.8, h, 0, 0.03, 0.3, 0.03, 6); M.ball('glow', 0xffc060, i * 0.8, h + 0.34, 0, 0.025, 0.04, 0.025, 4); } break;
    case 'stage': B('wood', 0x3a2a22, 0, 0, 0, w, h, d); B('fabric', 0x6a1a20, 0, h, hd - 0.15, w, 2.4, 0.1); for (const i of [-1, 1]) B('fabric', 0x8a2028, i * (hw - 0.5), h, -hd + 0.3, 1, 2.4, 0.15); break;
    case 'display_case': B('paint', 0x3a3a3c, 0, 0, 0, w, 0.8, d); B('glass', 0xc0d0d8, 0, 0.8, 0, w - 0.02, h - 0.8, d - 0.02); for (let i = 0; i < 3; i++) Cy('gloss', pick([0xb08840, 0x8a5a40, 0x6a8aa0], i + t), (i - 1) * w * 0.28, 0.8, 0, 0.08, 0.2 + i * 0.05, 0.05, 8); break;
    case 'statue': B('stone', 0xc8c4bc, 0, 0, 0, w, 0.8, d); M.ball('stone', pick([0xd8d0c0, 0x6a5a48], t), 0, 1.2, 0, 0.22, 0.42, 0.18); M.ball('stone', pick([0xd8d0c0, 0x6a5a48], t), 0, 1.65, 0, 0.13); break;
    case 'easel': for (const [x, z] of [[-0.3, -0.2], [0.3, -0.2], [0, 0.3]]) M.rod('wood', 0xb08a5e, [x, 0, z], [0, h, 0], 0.03); D('art' + (t % 6), 0, 0.8, -0.14, 0.6, 0.7); break;
    case 'fireplace': B('brick', 0x9a5a44, 0, 0, 0, w, h - 0.08, d); B('wood', wood, 0, h - 0.08, 0, w + 0.1, 0.08, d + 0.05); F('paint', 0x151210, 0, 0.1, -hd - 0.003, w * 0.55, 0.65); F('glow', 0xff8a30, 0, 0.12, -hd - 0.006, w * 0.3, 0.18); break;
    case 'whiteboard': frame('whiteboard', 0xb0b4b8); B('metal', STEEL, 0, 0, -0.04, w, 0.02, 0.06); break;
    case 'chalkboard': frame('chalk'); break;
    case 'screen': B('paint', DARK, 0, h - 0.08, 0, w, 0.08, d); D('slide', 0, 0, -0.01, w - 0.05, h - 0.08); break;
    case 'wall_tv': B('gloss', 0x111114, 0, 0, 0, w, h, d); D(t % 2 ? 'screen0' : 'tv', 0, 0.03, -hd - 0.004, w - 0.06, h - 0.06); break;
    case 'art': frame('art' + (Math.abs(t) % 6)); break;
    case 'poster': D('poster' + (Math.abs(t) % 4), 0, 0, -hd, w, h); break;
    case 'board': frame('board'); break;
    case 'menu': B('paint', DARK, 0, 0, 0, w, h, d); D('menu', 0, 0.02, -hd - 0.004, w - 0.04, h - 0.04); break;
    case 'mirror': B('metal', STEEL, 0, 0, 0, w, h, d * 0.6); F('metal', 0xe8eef2, 0, 0.02, -d * 0.3 - 0.003, w - 0.04, h - 0.04); break;
    case 'clock': B('paint', DARK, 0, 0, 0, w, h, d); D('clock', 0, 0.01, -hd - 0.003, w - 0.02, h - 0.02); break;
    case 'neon': { const c = pick([0xff3a6a, 0x30c0ff, 0xffa030, 0x60ff90], t); F('glow', c, 0, 0, 0, w, 0.04); F('glow', c, 0, h - 0.04, 0, w, 0.04); for (let i = 0; i < 6; i++) F('glow', c, -hw + 0.2 + (i * (w - 0.4)) / 5, 0.12, 0, 0.05, h - 0.24 - (i % 2) * 0.1); break; }
    case 'projector': Cy('metal', DARK, 0, 0.15, 0, 0.03, h - 0.15, 0.03, 6); B('gloss', 0xd0d0cc, 0, 0, 0, w, 0.15, d); F('glow', 0xc0d0ff, 0.1, 0.04, -hd - 0.003, 0.08, 0.08); break;
    case 'chandelier': Cy('metal', 0xb08a40, 0, 0.2, 0, 0.02, h - 0.2, 0.02, 5); Cy('metal', 0xb08a40, 0, 0.15, 0, hw, 0.05, hw, 12); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; Cy('glow', 0xffe0a8, Math.cos(a) * hw, 0.2, Math.sin(a) * hw, 0.04, 0.12, 0.03, 5); } break;
    case 'pillar':
      if (t % 2) {
        const r = hw * 0.8;
        B('paint', 0xcfc2a4, 0, 0, 0, w, 0.3, d); Cy('paint', 0xe2d6bc, 0, 0.3, 0, r * 1.15, 0.15, r, 14); Cy('paint', 0xe8dcc2, 0, 0.45, 0, r, h - 1.1, r * 0.9, 14);
        Cy('paint', 0xc8a860, 0, h - 0.65, 0, r * 0.92, 0.4, r * 1.25, 14); B('paint', 0xe2d6bc, 0, h - 0.25, 0, w + 0.1, 0.25, d + 0.1);
      } else { B('paint', 0xded6c4, 0, 0, 0, w, h, d); B('paint', 0x8a8478, 0, 0, 0, w + 0.02, 0.12, d + 0.02); }
      break;
    case 'aquarium':
      B('wood', 0x4a3020, 0, 0, 0, w, 0.8, d); B('glow', 0x1c4a6a, 0, 0.8, 0, w - 0.2, 0.75, d - 0.2); B('glass', 0x80b0d0, 0, 0.8, 0, w - 0.04, 0.78, d - 0.04); B('wood', 0x3a2418, 0, 1.56, 0, w, 0.14, d);
      for (const s of [-1, 1]) for (const e of [-1, 1]) B('metal', 0x202020, s * (hw - 0.02), 0.8, e * (hd - 0.02), 0.04, 0.76, 0.04);
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) M.ball('glow', i % 2 ? 0xff6a10 : 0x2060ff, (R() - 0.5) * (w - 0.5), 0.95 + R() * 0.5, s * (hd - 0.08), 0.06, 0.035, 0.015, 5);
      break;
    case 'signboard': F('paint', 0xddd8cc, 0, 0.7, -0.15, w, 0.85); M.quad('paint', 0xddd8cc, [-hw, 0.7, -0.14], [w, 0, 0], [0, 0.85, 0]); for (const x of [-0.3, 0.3]) M.rod('wood', 0x4a3020, [x, 0, -0.15], [x * 0.6, h, 0.05], 0.035); M.rod('wood', 0x4a3020, [0, 0, 0.3], [0, h, 0.05], 0.035); D('poster' + (t % 4), 0, 0.7, -0.16, w, 0.85); break;
    case 'curtain': { const n = Math.max(4, Math.round(w / 0.3)), s = w / n; for (let i = 0; i < n; i++) B('fabric', i % 2 ? 0x8a2830 : 0x6e1c24, -hw + (i + 0.5) * s, 0, i % 2 ? -d * 0.15 : d * 0.15, s, h, d * 0.6); break; }
    case 'serve_station':
      B('metal', STEEL, 0, 0, 0, w, 0.85, d); for (const s of [-1, 1]) {
        B('metal', 0xc4c6c8, s * hw / 2, 0.85, 0.1, hw - 0.06, 0.75, d - 0.2); F('paint', pick([0xd83a5a, 0x3c8a58, 0xe8a030, 0x6a4a3a], t + s), s * hw / 2, 1.35, -hd + 0.195, hw - 0.14, 0.2);
        for (const o of [-0.12, 0, 0.12]) B('gloss', WHITE, s * hw / 2 + o, 1.1, -hd + 0.16, 0.03, 0.18, 0.05);
        B('metal', DARK, s * hw / 2, 0.85, -hd + 0.1, hw - 0.2, 0.03, 0.18);
      }
      break;
    case 'alumni_photo': B('paint', 0x1c1a18, 0, 0, 0, w, h, d * 0.8); F('paint', 0xece8e0, 0, 0.04, -d * 0.4 - 0.003, w - 0.08, h - 0.08); D('photo' + (t % 6), 0, 0.12, -d * 0.4 - 0.007, w - 0.22, h - 0.24); B('metal', 0xb09a60, 0, -0.13, 0, 0.3, 0.07, 0.02); break;
    case 'partition': S('fabric', 0x8a8c90, 0, 0.08, 0, w, h - 0.08, d, 0.03); for (const s of [-1, 1]) B('metal', DARK, s * (hw - 0.3), 0, 0, 0.05, 0.08, 0.5); break;
    default: B('wood', wood, 0, 0, 0, w, h, d);
  }
}
