import { makeRng } from '../../../core/load.ts';
import type { Atlas } from '../atlas.ts';
import { shopCladding } from '../v2/finishfix-wood.ts';
import type { Item } from '../furnish.ts';
import { Mesher, shade, type Mat, type UV } from '../mesher.ts';
import { Face } from '../ornament.ts';
import { drawStocked } from '../v2/swap-goods.ts';
import { brandById, type Brand, type Clad } from './brands.ts';
import { art, badgeColours, inkOn, luma, type ArtKind } from './brands-art.ts';
import { drawBar } from './barkit-draw.ts';
import { drawStock } from '../v2/stock-store.ts';
import { drawWare } from './wares-draw.ts';
import { drawEatery } from '../fix/eateries-draw.ts';
import { drawWork } from '../v2/work-models.ts';
import { drawShop } from '../v2/shops-draw.ts';
import { drawGear } from '../v2/rule-workshop-gear.ts';
import { drawTrade } from '../v2/wide-trade-gear.ts';
import { drawGalley } from '../v2/tpl-e-gear.ts';
import { drawStores } from '../v2/wide-store-gear.ts';
import { drawStore as drawHomeStore } from '../v2/wide-homestore-gear.ts';

const STEEL = 0xb4b8bc, INK = 0x26272b, WHITE = 0xeeeeea;
type V = [number, number, number];
export const PRODUCE = [0x5a9a3a, 0xc83a2a, 0xe8c040, 0x7a4a2a, 0xeee4cc, 0x8a3a6a, 0xe87a2a];

export const matOf = (k: Clad): Mat => (k === 'slat' || k === 'plank' || k === 'panel' ? 'wood' : k === 'steel' || k === 'ripple' ? 'metal' : k === 'tile' ? 'gloss' : k === 'brick' ? 'brick' : k === 'stone' ? 'stone' : k === 'hedge' ? 'fabric' : 'paint');
export const lit = (c: number, k = 0.75) => shade(c, k);

export function clad(F: Face, k: Clad, c: number, alt: number, a: number, b: number, y0: number, y1: number, off: number, fine = true) {
  const L = b - a, H = y1 - y0;
  if (L < 0.02 || H < 0.02) return;
  if (shopCladding(F, k, c, a, b, y0, y1, off)) return;
  const m = matOf(k);
  F.flat(m, c, a, b, y0, y1, off, 0.9, 1.05);
  const o2 = off + 0.004;
  const cols = (step: number, w: number, col: (i: number) => number, mm: Mat = m, every = 1) => {
    const n = Math.max(1, Math.round(L / (fine ? step : step * every)));
    for (let i = 0; i < n; i++) { const x = a + (i * L) / n; F.flat(mm, col(i), x, Math.min(b, x + (w > 0 ? w : (L / n) * -w)), y0, y1, o2); }
  };
  const rows = (step: number, h: number, col: number) => { for (let y = y0 + step; y < y1 - 0.02; y += fine ? step : step * 2) F.flat(m, col, a, b, y, y + h, o2 + 0.002); };
  switch (k) {
    case 'plain': case 'brick': break;
    case 'slat': cols(0.12, -0.35, () => shade(c, 0.6), m, 3); break;
    case 'plank': for (let y = y0, i = 0; y < y1 - 0.02; y += fine ? 0.16 : 0.4, i++) F.flat(m, shade(c, [0.9, 1.08, 0.97, 1.14][(i * 7 + 1) % 4]), a, b, y, Math.min(y1, y + (fine ? 0.152 : 0.39)), o2); break;
    case 'tile': rows(0.15, 0.012, shade(c, 0.78)); if (fine && L < 9) cols(0.3, 0.01, () => shade(c, 0.82)); break;
    case 'steel': cols(1.0, 0.015, () => shade(c, 0.7)); break;
    case 'ripple': cols(0.09, -0.45, () => shade(c, 0.72), m, 4); break;
    case 'stone': for (let y = y0, j = 0; y < y1 - 0.05 && fine; y += 0.18, j++) for (let x = a + (j % 2) * 0.2, i = 0; x < b - 0.1; x += 0.45, i++) F.flat(m, shade(c, [0.8, 1.2, 1, 1.35][(i * 3 + j) % 4]), x + 0.01, Math.min(b, x + 0.44), y + 0.01, Math.min(y1, y + 0.17), o2); break;
    case 'hedge': if (fine) for (let y = y0, j = 0; y < y1 - 0.1; y += 0.22, j++) for (let x = a, i = 0; x < b - 0.05; x += 0.24, i++) F.flat(m, shade(c, [0.75, 1.25, 1, 0.9, 1.4][(i * 7 + j * 3) % 5]), x, Math.min(b, x + 0.2 + ((i + j) % 2) * 0.08), y, Math.min(y1, y + 0.2), o2 + ((i * 5 + j) % 3) * 0.004); break;
    case 'stripe': if (H < 1.4) { F.flat('paint', alt, a, b, y0 + H * 0.45, y0 + H * 0.62, o2); F.flat('paint', alt, a, b, y0 + H * 0.72, y0 + H * 0.78, o2); } else cols(0.9, -0.5, () => alt, 'paint'); break;
    case 'panel': { const n = Math.max(1, Math.round(L / 0.8)), s = L / n; if (fine) for (let i = 0; i < n; i++) { const x = a + i * s; F.flat(m, shade(c, 0.8), x + 0.08, x + s - 0.08, y0 + 0.1, y1 - 0.1, o2); F.flat(m, shade(c, 1.12), x + 0.13, x + s - 0.13, y0 + 0.15, y1 - 0.15, o2 + 0.003); } break; }
    case 'grid': { const g = shade(c, 0.35); cols(0.6, 0.05, () => g, 'paint'); rows(0.6, 0.05, g); break; }
    case 'doodle': if (fine) { const R = makeRng(3, `${c}`); for (let i = 0; i < Math.min(60, L * H * 2); i++) { const x = a + R() * L, y = y0 + R() * H, s = 0.2 + R() * 0.6; F.flat('paint', [alt, shade(c, 1.3), shade(c, 0.7)][i % 3], x, Math.min(b, x + s), y, Math.min(y1, y + s * 0.6), o2 + (i % 3) * 0.003); } } break;
    default: { const never: never = k; return never; }
  }
}

export const FIX: Record<string, { s: [number, number, number]; k: string; seat?: boolean; ghost?: boolean }> = {
  counter: { s: [3, 1.0, 0.75], k: 'counter' }, line: { s: [5, 1.35, 0.95], k: 'serving_counter' }, dip: { s: [3, 1.3, 0.9], k: 'display_case' }, vitrine: { s: [1.4, 1.4, 0.75], k: 'display_case' },
  hood: { s: [3, 1.5, 0.65], k: 'kitchen_counter' }, backbar: { s: [3, 2.2, 0.5], k: 'back_bar' }, bar: { s: [5, 1.1, 0.7], k: 'bar_counter' },
  isle: { s: [7, 3, 4.4], k: 'bar_counter' }, kiosk: { s: [0.55, 1.75, 0.4], k: 'atm' }, pickup: { s: [1.6, 1.9, 0.45], k: 'shelf' }, locker: { s: [1.4, 1.95, 0.6], k: 'lockers' },
  soda: { s: [1.4, 1.7, 0.7], k: 'cooler' }, fridge: { s: [0.9, 2.0, 0.7], k: 'cooler' }, station: { s: [1.4, 1.0, 0.55], k: 'cabinet' }, robot: { s: [3, 2.4, 1.4], k: 'counter' },
  chair: { s: [0.44, 0.85, 0.46], k: 'chair', seat: true, ghost: true }, stool: { s: [0.38, 0.76, 0.38], k: 'stool', seat: true, ghost: true },
  table: { s: [0.75, 0.75, 0.75], k: 'cafe_table' }, long: { s: [2.4, 0.76, 0.9], k: 'table' }, high: { s: [0.7, 1.06, 0.7], k: 'high_table' }, longhigh: { s: [2.6, 1.06, 0.8], k: 'table' },
  booth: { s: [2.0, 1.15, 1.25], k: 'booth' }, settle: { s: [2.6, 1.0, 1.5], k: 'booth' }, ledge: { s: [2.4, 1.05, 0.4], k: 'table' }, lounge: { s: [0.85, 0.85, 0.85], k: 'armchair', seat: true },
  sofa: { s: [2, 0.85, 0.9], k: 'sofa', seat: true }, lowtable: { s: [1, 0.45, 0.6], k: 'coffee_table' },
  salad: { s: [3.6, 1.9, 0.95], k: 'cooler' },
  gondola: { s: [3.6, 1.6, 1.0], k: 'gondola' }, wallshelf: { s: [2.4, 2.1, 0.55], k: 'wall_shelf' }, cold: { s: [3.2, 2.3, 0.85], k: 'cooler' }, cap: { s: [1.2, 1.6, 0.6], k: 'wall_shelf' },
  lane: { s: [0.9, 1.0, 2.6], k: 'counter' }, selfcheck: { s: [1.1, 1.5, 0.7], k: 'counter' }, carts: { s: [0.65, 1.05, 2.0], k: 'rack' }, pile: { s: [1.6, 0.95, 1.0], k: 'display_table' },
  rack: { s: [1.5, 1.5, 0.6], k: 'clothes_rack' }, device: { s: [1.8, 0.92, 0.9], k: 'display_table' }, meet: { s: [1.6, 0.76, 0.8], k: 'desk' }, boxes: { s: [1.4, 1.4, 0.9], k: 'crates' },
  postbox: { s: [3, 2.1, 0.3], k: 'lockers' }, drop: { s: [0.6, 1.3, 0.55], k: 'cabinet' }, teller: { s: [1.3, 1.15, 0.8], k: 'reception' }, plinth: { s: [0.8, 1.0, 0.8], k: 'display_table' },
  queue: { s: [0.12, 0.95, 3], k: 'partition' }, rail: { s: [3, 1.0, 0.1], k: 'partition' }, produce: { s: [1.8, 1.0, 1.2], k: 'display_table' },
  love: { s: [3.6, 1.3, 0.4], k: 'statue' }, potstove: { s: [0.8, 2.0, 0.8], k: 'fireplace' }, pillar: { s: [0.7, 3.5, 0.7], k: 'pillar' },
  dj: { s: [2, 1.3, 0.9], k: 'counter' }, slots: { s: [0.7, 1.75, 0.7], k: 'arcade' }, host: { s: [0.8, 1.2, 0.55], k: 'lectern' },
  hearth: { s: [2.2, 2.6, 0.7], k: 'fireplace' }, pool: { s: [2.6, 0.85, 1.5], k: 'pool_table' },
  bull: { s: [1.2, 1.0, 1.2], k: 'display_table' },
  over: { s: [2.4, 0.6, 0.08], k: 'board', ghost: true },
};

export type Fixture = Item & { fix?: string };
export const fixSrc = (what: string, b: Brand) => `${what}@${b.id}`;
export const fixKey = (it: Fixture) => it.fix ?? '';

export function fixture(M: Mesher, it: Fixture, atlas: Pick<Atlas, 'add'>, detail = true, scale = 1): boolean {
  if (!it.fix) return false;
  if (drawGear(M, it, atlas, detail, scale)) return true;
  if (drawTrade(M, it, atlas, detail, scale)) return true;
  if (drawHomeStore(M, it, atlas, detail, scale)) return true;
  if (drawStock(M, it, atlas, detail, scale)) return true;
  if (drawWork(M, it, detail)) return true;
  if (drawShop(M, it, detail)) return true;
  if (drawGalley(M, it, detail)) return true;
  if (drawStores(M, it, atlas, detail, scale)) return true;
  if (drawEatery(M, it, detail) || drawWare(M, it, detail) || drawBar(M, it, detail)) return true;
  const [what, id, tag] = it.fix.split('@'), b = brandById(id), bare = tag === 'bare';
  if (!b && drawStocked(M, it, atlas, detail, scale)) return true;
  if (!b) return false;
  const { w, h, d, tint: t } = it, hw = w / 2, hd = d / 2, [c1, c2] = b.c, K = b.counter;
    const A = (k: ArtKind, o?: Parameters<typeof art>[3]) => art(atlas, b, k, { scale, ...o });
  const B = (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number) => M.box(m, c, x, y, z, bw, bh, bd, y < 0.01 ? 'b' : '');
  const C = (m: Mat, c: number, x: number, y: number, z: number, r: number, ch: number, r1 = r, n = 10) => M.cyl(m, c, x, y, z, r, ch, r1, detail ? n : 6);
  const F = (m: Mat, c: number, x: number, y: number, z: number, fw: number, fh: number, uv?: UV) => M.quad(m, c, [x + fw / 2, y, z], [-fw, 0, 0], [0, fh, 0], uv);
  const Bk = (m: Mat, c: number, x: number, y: number, z: number, fw: number, fh: number, uv?: UV) => M.quad(m, c, [x - fw / 2, y, z], [fw, 0, 0], [0, fh, 0], uv);
  const D = (uv: UV, x: number, y: number, z: number, fw: number, fh: number) => F('sign', 0xffffff, x, y, z, fw, fh, uv);
  const wood = (c: number): Mat => ((c >> 16) - (c & 255) > 35 && luma(c) < 0.75 && ((c >> 8) & 255) > (c & 255) ? 'wood' : 'paint');
  const body = (bw: number, top: number, bd: number, x = 0, z = 0) => {
    B(matOf(K.clad), K.c, x, 0.1, z + 0.02, bw - 0.04, top - 0.15, bd - 0.1);
    B('paint', INK, x, 0, z + 0.04, bw - 0.1, 0.1, bd - 0.18);
    clad(new Face(M, z + 0.02 - (bd - 0.1) / 2, -1), K.clad, K.c, inkOn(K.c, K.c === c1 ? c2 : c1), x - bw / 2 + 0.02, x + bw / 2 - 0.02, 0.1, top - 0.05, 0.003, detail);
    B(K.top === STEEL ? 'metal' : wood(K.top) === 'wood' ? 'wood' : 'gloss', K.top, x, top - 0.05, z, bw, 0.05, bd);
  };
  const till = (x: number, y: number, z = 0.05) => { B('paint', INK, x, y, z, 0.06, 0.16, 0.06); B('gloss', INK, x, y + 0.14, z, 0.36, 0.26, 0.04); F('glow', 0x5a7890, x, y + 0.17, z - 0.025, 0.3, 0.2); };
  const badge = (x: number, y: number, z: number, s: number) => D(A('round'), x, y, z, s, s);
  const legs = (lw: number, ld: number, lh: number, th = 0.04, m: Mat = 'metal', c = INK) => { for (const i of [-1, 1]) for (const j of [-1, 1]) B(m, c, (i * (lw - th)) / 2, 0, (j * (ld - th)) / 2, th, lh, th); };
  const stockC = b.stock ?? [0xd83a2a, 0xf2b81c, 0x2a6ac0, 0x3a9a4a, 0xee7a20, 0xf0e8d8];
  const st = (i: number) => stockC[Math.abs(Math.floor(i)) % stockC.length];
  const frontZ = -hd + 0.055;
  const barRun = (len: number) => {
    const led = b.has.has('led');
    body(len, 1.08, 0.65);
    if (led) { F('glow', lit(0xffb060), 0, 1.0, -0.33 + 0.055, len - 0.1, 0.03); F('glow', lit(0xffb060, 0.6), 0, 0.1, -0.33 + 0.055, len - 0.1, 0.03); }
    else B('metal', 0xb89248, 0, 0.2, -0.36, len - 0.2, 0.04, 0.04);
    if (detail) for (let x = -len / 2 + 0.8; x < len / 2 - 0.6; x += 2.6) { B('metal', STEEL, x, 1.08, 0.2, 0.7, 0.05, 0.1); for (let i = 0; i < 5; i++) B('paint', [c1, c2, 0xe8c040, 0x3a3a3a, 0x3a7a40][i], x - 0.28 + i * 0.14, 1.3, 0.2, 0.04, 0.18, 0.04); B('metal', STEEL, x, 1.08, 0.2, 0.08, 0.24, 0.08); B('metal', STEEL, x, 1.28, 0.2, 0.7, 0.06, 0.08); }
  };

  switch (what) {
    case 'counter': {
      body(w, h, d);
      const n = Math.max(1, Math.round(w / 1.8));
      if (!bare) for (let i = 0; i < n; i++) till(((i + 0.5) / n - 0.5) * w, h);
      if (b.has.has('frontchips')) { const uv = A('stock', { ground: 0x2a2a2a, ink: c1 }); D(uv, 0, 0.15, frontZ, w - 0.3, h - 0.3); }
      else if (w > 1.6) badge(w * 0.22, 0.3, frontZ, 0.5);
      if (b.p === 'coffee' && detail && !bare) { B('metal', STEEL, -w * 0.25, h, 0.15, 0.75, 0.45, 0.42); F('paint', c1, -w * 0.25, h + 0.25, -0.065, 0.75, 0.15); }
      if (detail && b.menu && !bare) for (let i = 0; i < 3; i++) C('paint', WHITE, w * 0.42 - i * 0.11, h, 0.15, 0.04, 0.25, 0.05, 8);
      break;
    }
    case 'line': {
      body(w, 0.92, d);
      const regs = Math.min(1.2, w * 0.25), pans = w - regs - 0.1, x0 = hw - 0.05;
      const n = Math.max(3, Math.floor(pans / 0.4)), pw = pans / n, back = b.has.has('wok');
      for (let i = 0; i < n; i++) for (let j = 0; j < (detail && !back ? 2 : 1); j++) {
        const x = x0 - (i + 0.5) * pw, z = back || !detail ? 0.08 : -0.05 + j * 0.28, col = i < n * 0.4 ? [0x8a4a2a, 0xe8dcc0, 0x3a2a20, 0xc89a60][i % 4] : PRODUCE[(i + j * 3) % 7];
        if (back && detail) { C('metal', STEEL, x, 0.92, z, pw * 0.45, 0.04, pw * 0.45, 8); C('paint', [0xd8782a, 0x8a4a24, 0xe8c070, 0x4a8a3a, 0xb8402a][i % 5], x, 0.95, z, pw * 0.38, 0.05, pw * 0.3, 8); }
        else B('paint', col, x, 0.92, z, pw - 0.05, 0.04, detail ? 0.24 : 0.5);
      }
      F('glass', 0xffffff, regs / 2, 0.92, -hd + 0.12, pans, 0.45); M.quad('glass', 0xffffff, [hw - 0.05, 1.37, -hd + 0.12], [-pans, 0, 0], [0, 0, 0.3]);
      B('metal', STEEL, regs / 2, 1.37, -hd + 0.12, pans, 0.03, 0.03); B('metal', STEEL, regs / 2, 0.84, -hd - 0.1, pans, 0.03, 0.2);
      for (const x of [hw - 0.06, hw - 0.04 - pans]) B('metal', STEEL, x, 0.92, -hd + 0.12, 0.03, 0.47, 0.03);
      if (!bare) till(-hw + regs / 2, 0.92);
      badge(0.3, 0.25, frontZ, 0.5);
      break;
    }
    case 'dip': case 'vitrine': {
      const dip = what === 'dip', top = 0.85;
      body(w, top, d);
      const n = Math.max(2, Math.floor(w / (dip ? 0.4 : 0.25)));
      const cols = !b.menu && b.stock ? stockC : dip ? [0xf4a0c0, 0xa8e0c0, 0x7a4a2a, 0xf4ecd0, 0xc8a0e0, 0xf8e080] : b.m === 'cookie' ? [0xc88a48, 0xf0a0c0, 0x6a3a20, 0xe8c8a0] : b.menu?.[1] === 'donut' ? [0xf08ab0, 0x6a3a20, 0xd8a050, 0xfff0f0] : [0xd09a50, 0x8a5a30, 0xe8c890, 0xc8d890];
      F('glass', 0xffffff, 0, top, -hd + 0.05, w - 0.04, h - top); M.quad('glass', 0xffffff, [hw, h, -hd + 0.05], [-w, 0, 0], [0, 0, d * 0.6]);
      for (const x of [-hw + 0.02, hw - 0.02]) B('metal', STEEL, x, top, -hd + 0.05, 0.03, h - top, 0.03);
      B('metal', STEEL, 0, h - 0.02, -hd + 0.05, w, 0.03, 0.03);
      const shelves = dip ? 1 : 2;
      for (let s = 0; s < shelves; s++) {
        const y = top + 0.02 + s * 0.24;
        if (s) B('metal', STEEL, 0, y - 0.015, -0.08, w - 0.1, 0.015, d * 0.55);
        for (let i = 0; i < n; i++) for (let j = 0; j < (detail ? 2 : 1); j++) B(b.menu ? 'paint' : 'gloss', cols[(i + s * 2 + j) % cols.length], -hw + ((i + 0.5) / n) * w, y, -hd + 0.2 + j * 0.26, (w / n) * (dip ? 0.85 : 0.6), dip ? 0.08 : 0.09, 0.2);
      }
      for (const x of [-hw + 0.01, hw - 0.01]) M.quad('glass', 0xffffff, [x, top, x > 0 ? hd - 0.2 : -hd + 0.05], [0, 0, (x > 0 ? -1 : 1) * (d - 0.25)], [0, h - top, 0]);
      break;
    }
    case 'hood': {
      B('metal', STEEL, 0, 0, 0, w, 0.9, d); F('metal', 0x80848a, 0, 0.05, -hd - 0.003, w - 0.1, 0.1);
      const n = Math.max(2, Math.floor(w / 0.9));
      for (let i = 0; i < n; i++) {
        const x = -hw + ((i + 0.5) / n) * w;
        F('metal', 0x8a8e94, x, 0.2, -hd - 0.003, 0.012, 0.65);
        if (b.p === 'coffee' || b.p === 'tea' || b.menu?.[1] === 'cup') { if (i % 2) { B('gloss', INK, x, 0.9, 0.05, 0.3, 0.45, 0.35); F('glow', 0x607080, x, 1.18, -0.13, 0.18, 0.1); } else for (let k = 0; k < 5; k++) C('gloss', [0xc8e0a0, 0x8a4a2a, 0xf0c0d0, 0xe8b050, 0xf4f0e8][k], x - 0.3 + k * 0.15, 0.9, 0.1, 0.05, 0.3, 0.03, 6); }
        else if (i % 3 === 0) { B('metal', 0x9a9ea4, x, 0.9, 0.08, w / n - 0.1, 0.5, d - 0.2); F('glow', lit(0xff8a30, 0.6), x, 1.05, 0.08 - (d - 0.2) / 2 - 0.004, w / n - 0.3, 0.18); }
        else if (detail) for (let k = 0; k < 3; k++) B(b.menu?.[1] === 'pizza' ? 'paint' : 'metal', b.menu?.[1] === 'pizza' ? (k ? 0xd8c0a0 : c1) : PRODUCE[(i + k) % 7], x - 0.25 + k * 0.25, 0.9, 0, 0.2, b.menu?.[1] === 'pizza' ? 0.3 : 0.12, 0.3);
      }
      break;
    }
    case 'backbar': {
      B('wood', shade(K.c, 0.8), 0, 0, 0, w, 0.95, d); B('wood', shade(K.c, 0.6), 0, 0.95, hd - 0.04, w, h - 0.95, 0.08);
      F('glow', lit(b.has.has('led') ? 0x8a70ff : 0xffb060, 0.35), 0, 1.05, hd - 0.085, w - 0.3, h - 1.2);
      for (const x of [-hw + 0.06, hw - 0.06]) B('wood', K.c, x, 0.95, 0.05, 0.12, h - 0.95, d - 0.1);
      bottles(w - 0.4, 1.1, h - 0.15); break;
    }
    case 'bar': barRun(w); break;
    case 'isle': {
      const led = b.has.has('led'), sub = (x: number, z: number, yaw: number, f: () => void) => { M.place(x, 0, z, yaw); f(); M.place(); };
      const ch = led ? 0.6 : 0.35;
      if (led) { M.soft('wood', 0x6a4a30, 0, 0, 0, w, 0.12, d, 0.9); }
      for (const [x, z, yaw, len] of [[0, -hd + 0.4, 0, w - ch * 2], [0, hd - 0.4, Math.PI, w - ch * 2], [hw - 0.4, 0, -Math.PI / 2, d - ch * 2], [-hw + 0.4, 0, Math.PI / 2, d - ch * 2]] as const) sub(x, z, yaw, () => barRun(len));
      for (const i of [-1, 1]) for (const j of [-1, 1]) sub(i * (hw - 0.4 - ch * 0.45), j * (hd - 0.4 - ch * 0.45), Math.atan2(-i, -j), () => { B('wood', K.c, 0, 0.1, 0, ch * 1.2, 0.93, 0.6); B('gloss', K.top, 0, 1.03, 0, ch * 1.3, 0.05, 0.66); });
      const tw = Math.max(1.4, w - 3.4), td = Math.max(0.7, d - 3.2);
      B('wood', shade(K.c, 0.7), 0, 0, 0, tw, 0.95, td); B('paint', INK, 0, 0.95, 0, tw - 0.5, 1.05, Math.max(0.15, td - 0.5));
      const faces = [[0, -td / 2, 0, tw], [0, td / 2, Math.PI, tw], [tw / 2, 0, -Math.PI / 2, td], [-tw / 2, 0, Math.PI / 2, td]] as const;
      const top = h - 0.35;
      for (const [x, z, yaw, len] of faces) sub(x, z, yaw, () => {
        F('glow', lit(led ? 0x6a80ff : 0xffa850, 0.45), 0, 1.05, 0.24, len - 0.5, 0.9);
        for (let s = 0; s < 2; s++) { const y = 1.1 + s * 0.42; B('wood', shade(K.c, 0.8), 0, y, 0.14, len - 0.4, 0.04, 0.22); pour(len - 0.6, y + 0.04, 0.14); }
        const n = Math.max(1, Math.floor(len / 1.4));
        for (let i = 0; i < n; i++) { const sx = ((i + 0.5) / n - 0.5) * len * 1.05, sw = Math.min(1.3, len / n); B('paint', 0x111111, sx, top - 0.8, -0.1, sw, sw * 0.57, 0.08); D(A(i % 2 ? 'tv2' : 'tv'), sx, top - 0.77, -0.145, sw - 0.06, sw * 0.57 - 0.06); }
      });
      for (const i of [-1, 1]) for (const j of [-1, 1]) B(led ? 'metal' : 'wood', led ? INK : shade(K.c, 0.8), i * (tw / 2 - 0.1), 0.95, j * (td / 2 - 0.1), 0.12, top - 0.95, 0.12);
      if (led) {
        const rx = hw + 0.3, rz = hd + 0.3, k = 1.3, y = top;
        const ring: [number, number][] = [[rx - k, -rz], [rx, -rz + k * 0.8], [rx, rz - k * 0.8], [rx - k, rz], [-rx + k, rz], [-rx, rz - k * 0.8], [-rx, -rz + k * 0.8], [-rx + k, -rz]];
        ring.forEach(([x0, z0], i) => {
          const [x1, z1] = ring[(i + 1) % 8], P = (f: number, yy: number): V => [x0 + (x1 - x0) * f, yy, z0 + (z1 - z0) * f];
          M.rod('metal', 0x8a8c94, P(0, y), P(1, y), 0.07); M.rod('metal', 0x8a8c94, P(0, y + 0.3), P(1, y + 0.3), 0.07);
          M.rod('glow', shade(c2, 1.0), P(0, y - 0.07), P(1, y - 0.07), 0.08); M.rod('glow', shade(0x3a6aff, 1), P(0, y + 0.37), P(1, y + 0.37), 0.05);
          const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / (detail ? 0.45 : 1)));
          for (let s = 0; s < n; s++) M.rod('metal', 0x8a8c94, P(s / n, y + (s % 2) * 0.3), P((s + 1) / n, y + ((s + 1) % 2) * 0.3), 0.035);
          const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
          M.rod('metal', INK, [mx, y + 0.15, mz], [mx * 0.4, y + 0.15, mz * 0.3], 0.06);
        });
        B('paint', 0x1a1a20, 0, top - 0.05, 0, tw + 0.2, 0.25, td + 0.2);
      } else {
        const cw = w - 0.5, cd = d - 0.5;
        B('wood', shade(K.c, 0.85), 0, top - 0.1, 0, tw + 0.3, 0.2, td + 0.3);
        M.box('wood', K.c, 0, top - 0.05, 0, cw, 0.3, cd);
        for (const [x, z, yaw, len] of [[0, -cd / 2, 0, cw], [0, cd / 2, Math.PI, cw], [cw / 2, 0, -Math.PI / 2, cd], [-cw / 2, 0, Math.PI / 2, cd]] as const) sub(x, z, yaw, () => {
          F('glow', lit(0xffc070, 0.8), 0, top - 0.04, -0.005, len, 0.04); F('paint', c2, 0, top + 0.18, -0.005, len, 0.04);
          for (let i = -1; i <= 1; i += len > 4 ? 1 : 2) { const uv = i ? A('neon', { text: i < 0 ? 'COLD ALE' : 'ON TAP', ground: 0x16120e, ink: i < 0 ? 0xffa030 : 0x50e080 }) : A('badge', { ground: c1, ink: c2 }); const sw = i ? 1.3 : 0.6; B('wood', 0x2a1a10, i * len * 0.28, top - 0.55 - (i ? 0 : 0.1), 0.05, sw + 0.06, (i ? 0.44 : 0.6) + 0.06, 0.06); D(uv, i * len * 0.28, top - 0.52 - (i ? 0 : 0.1), 0.015, sw, i ? 0.44 : 0.6); }
        });
      }
      break;
    }
    case 'kiosk': {
      B('paint', 0x3a3a3e, 0, 0, 0, 0.5, 0.04, d); B('paint', luma(c1) > 0.7 ? 0x3a3a3e : c1, 0, 0.04, 0.05, 0.3, 0.8, 0.14);
      B('gloss', 0xf0f0f0, 0, 0.8, 0.03, w, h - 0.8, 0.1); F('paint', 0x111111, 0, 0.84, -0.024, w - 0.06, h - 0.9);
      F('glow', shade(inkOn(0xffffff, c1), 0.7), 0, h - 0.28, -0.028, w - 0.12, 0.16);
      for (let i = 0; i < 6; i++) F('glow', lit(PRODUCE[(i * 2 + 1) % 5], 0.8), (i % 2 ? -0.11 : 0.11), 0.92 + Math.floor(i / 2) * 0.18, -0.028, 0.17, 0.13);
      break;
    }
    case 'pickup': {
      for (const x of [-hw + 0.02, hw - 0.02]) for (const z of [-hd + 0.02, hd - 0.02]) B('metal', STEEL, x, 0, z, 0.03, h, 0.03);
      for (let s = 0; s < 4; s++) {
        const y = 0.3 + s * 0.42; B('metal', STEEL, 0, y, 0, w, 0.03, d);
        for (let i = 0; i < 4; i++) if ((i + s + t) % 3) B('paint', (i + s) % 2 ? 0xc8a070 : c1, -hw + ((i + 0.5) / 4) * w, y + 0.03, 0, 0.24, 0.26, 0.18);
        for (let i = 1; i < 4; i++) B('metal', STEEL, -hw + (i / 4) * w, y, 0, 0.015, 0.42, d);
      }
      B('paint', c1, 0, h, 0, w, 0.3, 0.05); D(A('sign', { text: 'PICKUP' }), 0, h + 0.01, -0.03, 1.0, 0.28);
      break;
    }
    case 'locker': {
      B('paint', c1, 0, 0, 0, w, h, d);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) F(i === 1 && j > 1 && j < 4 ? 'glow' : 'gloss', i === 1 && j > 1 && j < 4 ? 0x8090a0 : 0x2a2a2c, -hw + ((i + 0.5) / 3) * w, 0.25 + j * 0.32, -hd - 0.004, w / 3 - 0.06, 0.27);
      break;
    }
    case 'soda': {
      body(w, 0.85, d);
      B('paint', c1 === 0xffffff ? INK : c1, 0, 0.85, 0.12, w - 0.1, h - 0.85, d - 0.26);
      F('metal', 0x3a3a3e, 0, 0.87, 0.12 - (d - 0.26) / 2 - 0.004, w - 0.2, 0.45);
      badge(-0.3, 1.34, 0.12 - (d - 0.26) / 2 - 0.005, 0.33); badge(0.3, 1.34, 0.12 - (d - 0.26) / 2 - 0.005, 0.33);
      for (let i = 0; i < 6; i++) B('gloss', [0xc8202a, 0x2a2a2a, 0xf08a20, 0x3a9a40, 0x6ac0e0, 0xe8e8e8][i], -0.5 + i * 0.2, 1.16, -0.14, 0.1, 0.14, 0.05);
      if (b.has.has('frosty')) for (const [i, c] of [[-1, 0xd02040], [1, 0x2080e0]] as const) B('glow', lit(c, 0.8), i * 0.3, h, 0.1, 0.4, 0.4, 0.35);
      break;
    }
    case 'fridge': {
      B('paint', INK, 0, 0, 0.05, w, h, d - 0.1); F('glow', 0x8a9098, 0, 0.25, -hd + 0.1 - 0.003, w - 0.12, h - 0.6);
      for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) F('paint', [0xc8202a, 0xf08a20, 0x3a9a40, 0x6ac0e0, 0x5a2a20][(j + t) % 5], -0.3 + i * 0.12, 0.3 + j * 0.27, -hd + 0.09, 0.08, 0.2);
      B('paint', c1, 0, h - 0.32, 0, w, 0.32, d);
      break;
    }
    case 'station': { body(w, 0.92, d); for (let i = 0; i < 5; i++) C(i < 2 ? 'metal' : 'paint', i < 2 ? 0x3a3a3a : i % 2 ? WHITE : c2, -hw + 0.2 + i * ((w - 0.4) / 4), 0.92, 0.05, i < 2 ? 0.1 : 0.06, i < 2 ? 0.4 : 0.25, i < 2 ? 0.1 : 0.07, 8); break; }
    case 'robot': {
      B('paint', 0x1c1c22, 0, 0, hd - 0.1, w, h, 0.2); B('wood', K.c, 0, 0, -0.3, w, 0.95, 0.7);
      F('glow', shade(0x8a50ff, 0.9), 0, h - 0.1, hd - 0.205, w, 0.06);
      for (const x of [-1, -0.5, 0.5, 1]) { B('gloss', 0x2a2a30, x, 0.95, 0.35, 0.42, 0.7, 0.4); F('glow', 0x5a90c0, x, 1.35, 0.145, 0.25, 0.18); }
      B('paint', 0x2a2a30, 0, 0, 0.35, w - 0.2, 0.95, 0.45);
      C('paint', INK, 0, 0.95, -0.15, 0.16, 0.2); M.rod('paint', INK, [0, 1.1, -0.15], [0.35, 1.75, -0.2], 0.13); M.rod('paint', INK, [0.35, 1.75, -0.2], [-0.25, 1.5, -0.35], 0.11); M.ball('paint', 0x3a3a3e, 0.35, 1.75, -0.2, 0.1); B('paint', 0xff7a1a, -0.25, 1.35, -0.35, 0.1, 0.15, 0.1);
      F('glass', 0xffffff, 0, 0.95, -hd + 0.02, w, 1.0);
      for (let i = 0; i < 4; i++) { C('paint', WHITE, -0.9 + i * 0.6, 0.95, -0.5, 0.04, 0.14, 0.05, 8); F('glow', 0x4080c0, -0.9 + i * 0.6, 0.75, -0.655, 0.2, 0.06); }
      break;
    }
    case 'chair': {
      const style = b.seat?.[2] ?? 'wood', c = b.has.has('mix') && t % 2 ? 0x3a9a4a : b.chair;
      const m: Mat = style === 'wood' ? 'wood' : style === 'pad' ? 'fabric' : style === 'metal' ? 'metal' : 'gloss';
      B(m, c, 0, 0.42, 0, w, style === 'pad' ? 0.08 : 0.04, d);
      const lm: Mat = style === 'wood' ? 'wood' : 'metal', lc = style === 'wood' || style === 'metal' ? c : INK;
      for (const i of [-1, 1]) { B(lm, lc, i * (hw - 0.03), 0, -hd + 0.03, 0.035, 0.42, 0.035); B(lm, lc, i * (hw - 0.03), 0, hd - 0.03, 0.035, h, 0.035); }
      if (style === 'wood' && detail) { B(m, c, 0, h - 0.12, hd - 0.03, w, 0.12, 0.04); for (const x of [-0.08, 0, 0.08]) B(m, c, x, 0.46, hd - 0.03, 0.03, h - 0.56, 0.025); }
      else B(m, c, 0, style === 'pad' ? 0.48 : 0.58, hd - 0.03, w, h - (style === 'pad' ? 0.48 : 0.58), style === 'pad' ? 0.07 : 0.04);
      break;
    }
    case 'stool': {
      const c = b.has.has('carved') ? 0x3a2418 : b.seat?.[0] ?? (luma(c1) > 0.7 ? INK : 0x2a2a2c), pub = ['island', 'pub', 'club'].includes(b.p);
      C(pub ? 'wood' : 'paint', pub ? 0x4a3022 : c, 0, h - 0.06, 0, 0.18, 0.06, 0.18, 10);
      for (const i of [-1, 1]) for (const j of [-1, 1]) M.rod('metal', INK, [i * 0.17, 0, j * 0.17], [i * 0.1, h - 0.06, j * 0.1], 0.03);
      if (detail) { B('metal', INK, 0, 0.28, 0.14, 0.3, 0.025, 0.025); B('metal', INK, 0, 0.28, -0.14, 0.3, 0.025, 0.025); }
      break;
    }
    case 'table': case 'high': {
      const top = b.p === 'island' || b.p === 'pub' || b.p === 'club' ? b.seat?.[1] ?? K.top : b.tabletop;
      if (what === 'high' || b.p === 'coffee') { C(wood(top), top, 0, h - 0.04, 0, hw, 0.04, hw, 14); } else B(wood(top), top, 0, h - 0.04, 0, w, 0.04, d);
      C('metal', INK, 0, 0, 0, 0.04, h - 0.04, 0.04, 6); C('metal', INK, 0, 0, 0, 0.24, 0.03, 0.24, 10);
      if (detail && (b.p === 'sit' || b.p === 'hotpot')) { C(b.p === 'hotpot' ? 'paint' : 'gloss', b.p === 'hotpot' ? WHITE : 0x1e1a18, 0.1, h, 0.05, 0.1, 0.1, 0.13, 8); C('paint', 0xd0602a, 0.1, h + 0.1, 0.05, 0.11, 0.005, 0.11, 8); }
      break;
    }
    case 'long': case 'longhigh': {
      const top = b.seat?.[1] ?? K.top;
      B(wood(top), top, 0, h - 0.06, 0, w, 0.06, d); legs(w - 0.2, d - 0.15, h - 0.06, 0.06, b.has.has('canopy') ? 'wood' : 'metal', b.has.has('canopy') ? 0x4a2e1c : INK);
      if (b.has.has('love')) M.quad('sign', 0xffffff, [-0.3, h + 0.003, 0.3], [0.6, 0, 0], [0, 0, -0.6], A('round'));
      else if (detail) B('paint', c1, 0, h, 0, 0.14, 0.12, 0.08);
      break;
    }
    case 'booth': {
      const c = b.seat?.[0] ?? (b.has.has('canopy') ? 0x6a4228 : shade(K.c, 0.9)), top = b.seat?.[1] ?? K.top, m: Mat = b.has.has('canopy') ? 'wood' : luma(c) < 0.6 && wood(c) === 'paint' ? 'gloss' : wood(c) === 'wood' ? 'wood' : 'fabric';
      const frame = shade(K.c === c1 ? 0x4a3a30 : K.c, 0.85);
      for (const s of [-1, 1]) {
        B('wood', frame, s * (hw - 0.27), 0, 0.03, 0.54, 0.32, d - 0.06);
        B(m, c, s * (hw - 0.3), 0.32, 0.03, 0.5, 0.14, d - 0.08);
        B('wood', frame, s * (hw - 0.04), 0, 0.03, 0.08, h, d - 0.06);
        B(m, c, s * (hw - 0.13), 0.46, 0.03, 0.12, h - 0.52, d - 0.1);
        if (b.id === 'merry-anns-diner') B('gloss', c2, s * (hw - 0.135), h - 0.25, 0.03, 0.13, 0.1, d - 0.1);
      }
      B(wood(top), top, 0, 0.72, 0.06, 0.75, 0.04, d - 0.15); B('metal', INK, 0, 0, 0.1, 0.1, 0.72, 0.1);
      if (detail) B('metal', STEEL, 0, 0.76, hd - 0.15, 0.14, 0.12, 0.08);
      break;
    }
    case 'settle': {
      const c = b.seat?.[0] ?? shade(K.c, 0.9), top = b.seat?.[1] ?? K.top;
      B('wood', 0x4a3a30, 0, 0, hd - 0.27, w, 0.32, 0.54); B('fabric', c, 0, 0.32, hd - 0.3, w, 0.14, 0.5); B('fabric', shade(c, 0.9), 0, 0.4, hd - 0.08, w, h - 0.4, 0.16); B('wood', 0x4a3a30, 0, 0, hd - 0.02, w, h, 0.04);
      const n = Math.max(1, Math.round(w / 1.3));
      for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * w; B(wood(top), top, x, 0.72, -hd + 0.4, 0.8, 0.04, 0.7); C('metal', INK, x, 0, -hd + 0.4, 0.04, 0.72, 0.04, 6); C('metal', INK, x, 0, -hd + 0.4, 0.2, 0.03, 0.2, 8); }
      break;
    }
    case 'ledge': B(wood(b.tabletop), b.tabletop, 0, h - 0.05, 0, w, 0.05, d); for (const s of [-1, 1]) B('metal', INK, s * (hw - 0.2), 0, hd - 0.05, 0.04, h - 0.05, 0.04); break;
    case 'lounge': case 'sofa': {
      const c = b.seat && ['bank', 'tech', 'show'].includes(b.p) ? b.chair : b.p === 'coffee' ? 0x7a4a2e : b.chair;
      M.soft('fabric', c, 0, 0.12, 0, w, 0.34, d, 0.06); M.soft('fabric', shade(c, 0.9), 0, 0.3, hd - 0.12, w, h - 0.3, 0.24, 0.06);
      for (const s of [-1, 1]) M.soft('fabric', shade(c, 0.95), s * (hw - 0.08), 0.12, 0, 0.16, 0.5, d, 0.05);
      legs(w - 0.1, d - 0.1, 0.12, 0.05, 'wood', 0x3a2a20);
      break;
    }
    case 'lowtable': C('wood', b.tabletop, 0, h - 0.05, 0, hd, 0.05, hd, 14); C('wood', shade(b.tabletop, 0.7), 0, 0, 0, 0.12, h - 0.05); break;
    case 'salad': {
      B('metal', STEEL, 0, 0, 0, w, 0.75, d); F('paint', c1, 0, 0.2, -hd - 0.004, w, 0.4);
      B('metal', 0xd8dce0, 0, 0.75, hd - 0.06, w, h - 0.75, 0.12); B('paint', c1, 0, h - 0.25, 0.1, w, 0.25, d - 0.2); M.quad('glow', 0xb0b0b0, [-hw + 0.05, h - 0.255, -0.2], [w - 0.1, 0, 0], [0, 0, 0.4]);
      const n = Math.floor(w / 0.36);
      [[0.75, -0.15, 0.55], [1.1, 0.2, 0.3], [1.38, 0.25, 0.25]].forEach(([y, z, dd], j) => {
        if (j) B('metal', STEEL, 0, y - 0.03, z, w - 0.05, 0.03, dd);
        for (let i = 0; i < n; i += detail ? 1 : 2) B('paint', [0x6aaa40, 0xe86a6a, 0xf4ecd8, 0xe8c050, 0xb83a30, 0x3a8a40, 0xf09030][(i * 2 + j) % 7], -hw + ((i + (detail ? 0.5 : 1)) / n) * w, y, z, (w / n) * (detail ? 0.9 : 1.9), 0.1, dd - 0.04);
      });
      break;
    }
    case 'gondola': case 'wallshelf': case 'cap': {
      const two = what === 'gondola', frame = b.id === 'target' || b.p === 'pharmacy' || b.p === 'show' || b.id === 'ebisu' ? 0xececea : b.p === 'grocery' ? 0x3a3a3c : 0xb8b8b4;
      const uv = A('stock', { ground: frame, ink: c1 });
      const sh = h - (what === 'cap' ? 0 : 0.05), z0 = two ? 0 : hd - 0.03;
      B('paint', frame, 0, 0, z0, w, h, 0.05); B('paint', shade(frame, 0.8), 0, 0, 0, w, 0.12, d);
      const segs = Math.max(1, Math.round(w / 2.4)), sw = w / segs;
      B('paint', shade(frame, 0.55), 0, 0.12, two ? 0 : 0.03, w - 0.01, sh - 0.17, d - 0.13);
      for (const s of two ? [-1, 1] : [-1]) for (let g = 0; g < segs; g++) (s < 0 ? F : Bk)('sign', 0xffffff, -hw + (g + 0.5) * sw, 0.12, s * (hd - 0.06), sw - 0.02, sh - 0.17, (g + t) % 2 ? [uv[2], uv[1], uv[0], uv[3]] : uv);
      B('paint', frame, 0, sh - 0.05, 0, w, 0.05, d);
      if (two) for (const e of [-1, 1]) B('paint', c1, e * hw, 0.12, 0, 0.06, sh - 0.12, d);
      else B('paint', c1, 0, what === 'cap' ? h - 0.35 : h, what === 'cap' ? 0 : hd - 0.2, w + (what === 'cap' ? 0.02 : 0), 0.3 + (what === 'cap' ? 0.05 : 0), what === 'cap' ? d + 0.02 : 0.08);
      break;
    }
    case 'cold': {
      const fr = b.p === 'quick' ? 0x4a4c50 : 0x1e1e20;
      B('paint', fr, 0, 0, 0.06, w, h, d - 0.12); B('paint', c1, 0, h - 0.3, 0.03, w, 0.3, d - 0.06);
      const n = Math.max(2, Math.round(w / 0.8)), dw = w / n;
      for (let i = 0; i < n; i++) {
        const x = -hw + (i + 0.5) * dw, z = -hd + 0.12 - 0.003;
        F('glow', 0x909aa4, x, 0.2, z, dw - 0.08, h - 0.58);
        for (let j = 0; j < 5; j++) {
          const y = 0.25 + j * ((h - 0.65) / 5), per = detail ? 5 : 1;
          for (let k = 0; k < per; k++) F('paint', [0xc8202a, 0x3a7ad0, 0xf0f0e8, 0xf0b020, 0x4aa060, 0xe8782a][(i * 3 + j + t + (k >> 2)) % 6], x + ((k + 0.5) / per - 0.5) * (dw - 0.14), y, z - 0.004, (dw - 0.14) / per - 0.03, (h - 0.65) / 5 - 0.08);
        }
        if (detail) F('metal', STEEL, x + dw / 2 - 0.1, 0.9, z - 0.01, 0.025, 0.6);
      }
      break;
    }
    case 'lane': {
      B(matOf(K.clad), K.c, 0, 0, 0, w - 0.1, 0.82, d - 0.1); B('gloss', K.top, 0, 0.82, 0, w, 0.05, d); B('paint', INK, 0, 0.87, 0.4, w - 0.3, 0.01, d * 0.55);
      till(0, 0.87, -0.7); B('metal', STEEL, -hw + 0.1, 0.87, -hd + 0.2, 0.05, 1.1, 0.05); B('paint', c1, -hw + 0.1, 1.95, -hd + 0.2, 0.35, 0.35, 0.08); F('glow', 0xb8b8b0, -hw + 0.1, 2.03, -hd + 0.155, 0.18, 0.18);
      break;
    }
    case 'selfcheck': {
      B('paint', 0xe6e6e4, 0, 0, 0.05, w, 0.85, d - 0.1); F('paint', c1, 0, 0.15, -hd + 0.095, w, 0.55);
      B('paint', INK, 0.2, 0.85, 0, 0.35, 0.03, 0.35); B('paint', INK, 0.2, 0.85, 0.22, 0.5, 0.55, 0.1); F('glow', lit(0xa0c0e0, 0.8), 0.2, 1.05, 0.165, 0.42, 0.3);
      B('paint', c1, -0.3, 0.85, 0, 0.4, 0.06, 0.45); B('metal', STEEL, hw - 0.08, 0.85, 0.25, 0.04, 1.1, 0.04); C('glow', 0x40c060, hw - 0.08, 1.95, 0.25, 0.05, 0.15);
      break;
    }
    case 'carts': {
      const n = detail ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const z = -hd + 0.45 + (i * (d - 0.9)) / (n - 1), c = b.id === 'target' ? 0xd01010 : c1;
        if (i === 0) { B('paint', c, 0, 0.5, z, w - 0.08, 0.45, 0.85); B('paint', shade(c, 0.6), 0, 0.95, z, w - 0.18, 0.005, 0.75); for (const s of [-1, 1]) B('metal', 0x6a6a6e, s * 0.22, 0.1, 0, 0.04, 0.04, d - 0.2); for (const e of [-1, 1]) for (const s of [-1, 1]) B('paint', INK, s * 0.22, 0, e * (hd - 0.2), 0.05, 0.12, 0.12); }
        B('paint', c, 0, 0.5, z + 0.4, w - 0.05, 0.47, 0.04); B('paint', shade(c, 1.1), 0, 1.0, z + 0.47, w, 0.05, 0.05); B('paint', c, 0, 0.12, z + 0.35, w - 0.2, 0.38, 0.03);
      }
      break;
    }
    case 'pile': {
      const top = b.p === 'show' ? WHITE : 0xb08a60;
      B(wood(top), top, 0, 0.72, 0, w, 0.05, d); legs(w - 0.1, d - 0.1, 0.72, 0.05); B(wood(top), shade(top, 0.9), 0, 0.2, 0, w - 0.15, 0.04, d - 0.15);
      for (let i = 0; i < 4; i++) for (let j = 0; j < (detail ? 2 : 1); j++) { const hh = 0.08 + ((i + j + t) % 3) * 0.08; B('fabric', st(i + j * 2 + t), -hw + ((i + 0.5) / 4) * w, 0.77, detail ? (j ? 0.23 : -0.23) : 0, (w / 4) * 0.8, hh, 0.36); if (detail) B('fabric', st(i + j + t + 1), -hw + ((i + 0.5) / 4) * w, 0.24, j ? 0.2 : -0.2, (w / 4) * 0.75, 0.15, 0.3); }
      break;
    }
    case 'rack': {
      for (const s of [-1, 1]) { B('metal', INK, s * (hw - 0.03), 0, 0, 0.03, h, 0.03); B('metal', INK, s * (hw - 0.03), 0, 0, 0.03, 0.03, d); }
      B('metal', INK, 0, h - 0.03, 0, w, 0.03, 0.03);
      const n = detail ? 14 : 5;
      for (let i = 0; i < n; i++) B('fabric', st(Math.floor((i * 3) / n) + t), -hw + 0.12 + (i * (w - 0.24)) / (n - 1), 0.7, 0, detail ? 0.06 : 0.22, 0.72, d - 0.08);
      break;
    }
    case 'device': {
      B(wood(b.tabletop), b.tabletop, 0, h - 0.1, 0, w, 0.1, d); B('paint', c1, 0, 0, 0, w - 0.6, h - 0.1, d - 0.4);
      for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const x = -hw + ((i + 0.5) / 4) * w; B('paint', 0x8a8a90, x, h, s * 0.25, 0.05, 0.08, 0.05); B('gloss', INK, x, h + 0.08, s * 0.25, i % 2 ? 0.1 : 0.26, i % 2 ? 0.17 : 0.18, 0.02); F('glow', [0x8aa0c0, 0xc090a0, 0x90b0a0][(i + t) % 3], x, h + 0.09, s * 0.25 - 0.013, i % 2 ? 0.085 : 0.24, i % 2 ? 0.15 : 0.16); }
      break;
    }
    case 'meet': { B(wood(b.tabletop), b.tabletop, 0, h - 0.05, 0, w, 0.05, d); legs(w - 0.1, d - 0.1, h - 0.05); B('gloss', INK, 0, h + 0.12, 0.15, 0.6, 0.38, 0.04); B('metal', STEEL, 0, h, 0.18, 0.06, 0.14, 0.06); Bk('glow', 0x6a88a8, 0, h + 0.15, 0.175, 0.54, 0.32); break; }
    case 'boxes': for (let i = 0; i < 6; i++) { const x = ((i % 3) - 1) * (w / 3); B('paint', shade(0xc09a68, 0.9 + (i % 2) * 0.15), x, 0, 0, w / 3 - 0.03, 0.5 + (i % 3) * 0.4, d); F('paint', c1, x, 0.2, -hd - 0.003, 0.3, 0.1); } break;
    case 'postbox': {
      B('metal', 0x9a9ea4, 0, 0, 0, w, h, d); F('paint', c1, 0, h - 0.3, -hd - 0.003, w, 0.3);
      const nx = Math.floor(w / (detail ? 0.2 : 0.5));
      for (let i = 0; i < nx; i++) for (let j = 0; j < 7; j++) F('metal', j < 2 ? 0x8a8e94 : 0xc8a860, -hw + ((i + 0.5) / nx) * w, 0.35 + j * 0.2, -hd - 0.003, w / nx - 0.02, 0.18);
      break;
    }
    case 'drop': B('paint', c2, 0, 0, 0, w, h, d); F('paint', 0x1a1a1a, 0, h - 0.35, -hd - 0.003, w - 0.2, 0.08); break;
    case 'teller': { body(w, 1.0, d); B('gloss', K.c, 0, 1.0, -hd + 0.15, w, 0.15, 0.3); till(0, 1.0, 0.15); badge(0, 0.3, frontZ, 0.5); break; }
    case 'plinth': { C('wood', 0xd8bc90, 0, 0, 0, hw, h, hw, 14); for (let i = 0; i < 4; i++) C('gloss', st(i + t), Math.cos(i * 1.6) * 0.18, h, Math.sin(i * 1.6) * 0.18, 0.07, 0.18 + i * 0.05, 0.07, 8); break; }
    case 'queue': { const n = Math.max(2, Math.round(d / 1.5) + 1); for (let i = 0; i < n; i++) { const z = -hd + 0.06 + (i * (d - 0.12)) / (n - 1); C('metal', INK, 0, 0, z, 0.03, h, 0.03, 6); C('metal', INK, 0, 0, z, 0.1, 0.03, 0.1, 8); } B('fabric', INK, 0, h - 0.12, 0, 0.015, 0.06, d - 0.1); break; }
    case 'rail': { B('wood', K.c, 0, 0, 0, w, 0.5, d); B('metal', INK, 0, h - 0.05, 0, w, 0.05, d); for (let x = -hw + 0.03; x <= hw; x += (w - 0.06) / Math.max(1, Math.round(w / 0.5))) B('metal', INK, x, 0.5, 0, 0.03, h - 0.55, 0.03); break; }
    case 'produce': {
      B('wood', 0x9a7448, 0, 0, 0, w, 0.65, d);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const x = (i - 1) * (w / 3), z = (j - 0.5) * (d / 2), c = PRODUCE[(i + j * 3 + t) % 7]; B('wood', 0xc8a070, x, 0.65, z, w / 3 - 0.04, 0.12, d / 2 - 0.04); if (detail) for (let q = 0; q < 6; q++) M.ball('paint', c, x + ((q % 3) - 1) * 0.16, 0.8, z + (q < 3 ? -0.12 : 0.12), 0.1, 0.1, 0.13, 6); else B('paint', c, x, 0.77, z, w / 3 - 0.1, 0.1, d / 2 - 0.1); }
      break;
    }
    case 'love': {
      const s = w / 4, c = c1, put = (i: number, x: number, y: number, bw: number, bh: number) => B('gloss', c, hw - (i + x + bw / 2) * s, y * h, 0, bw * s, bh * h, d);
      put(0, 0.1, 0, 0.28, 1); put(0, 0.1, 0, 0.8, 0.22);
      const ox = hw - 1.5 * s;
      for (let i = 0; i < 20; i++) { const a0 = (i / 20) * Math.PI * 2, a1 = ((i + 1) / 20) * Math.PI * 2; for (const z of [-0.1, 0, 0.1]) M.rod('gloss', c, [ox + Math.cos(a0) * s * 0.34, h / 2 + Math.sin(a0) * h * 0.4, z], [ox + Math.cos(a1) * s * 0.34, h / 2 + Math.sin(a1) * h * 0.4, z], 0.22); }
      for (const e of [-1, 1]) for (const z of [-0.1, 0, 0.1]) M.rod('gloss', c, [hw - 2.5 * s + e * s * 0.36, h - 0.05, z], [hw - 2.5 * s, 0.1, z], 0.22);
      put(3, 0.1, 0, 0.28, 1); put(3, 0.1, 0, 0.8, 0.2); put(3, 0.1, 0.4, 0.65, 0.2); put(3, 0.1, 0.8, 0.8, 0.2);
      break;
    }
    case 'potstove': { C('metal', 0x1e1e20, 0, 0.2, 0, 0.3, 0.15); M.ball('metal', 0x1e1e20, 0, 0.65, 0, 0.36, 0.38); C('metal', 0x1e1e20, 0, 0.9, 0, 0.25, 0.2, 0.15); C('metal', 0x1e1e20, 0, 1.1, 0.05, 0.08, h - 1.1); legs(0.5, 0.5, 0.25, 0.05); F('glow', lit(0xff7a20), 0, 0.5, -0.37, 0.16, 0.12); break; }
    case 'pillar': {
      B('paint', c1, 0, 0, 0, w, h, d);
      for (let i = 0; i < 4; i++) { M.place(0, 0, 0, (i * Math.PI) / 2); D(A('round'), 0, 1.5, -hd - 0.005, w - 0.1, w - 0.1); } M.place();
      break;
    }
    case 'dj': { B('paint', 0x141418, 0, 0, 0, w, 1.05, d); for (let i = 0; i < 12; i++) F('glow', lit(i % 2 ? c1 : c2 === c1 || luma(c2) > 0.8 ? 0xa040ff : c2), -hw + ((i + 0.5) / 12) * w, 0.1, -hd - 0.004, w / 12 - 0.05, 0.3 + ((i * 7) % 5) * 0.13); B('gloss', 0x2a2a30, 0, 1.05, 0, w * 0.7, 0.1, d * 0.6); F('glow', lit(0xffffff), 0, 1.0, -hd - 0.006, w, 0.04); break; }
    case 'slots': { B('gloss', 0x1e1e24, 0, 0, 0.05, w - 0.05, h, d - 0.1); B('gloss', 0x2a2a30, 0, 0.75, -0.1, w - 0.05, 0.12, d - 0.2); for (let i = 0; i < 9; i++) F('glow', lit([0xf0c030, 0xe04060, 0x40c0e0, 0x60d060][(i + t) % 4], 0.7), ((i % 3) - 1) * 0.16, 1.0 + Math.floor(i / 3) * 0.14, -hd + 0.096, 0.12, 0.11); F('glow', lit(c1), 0, h - 0.25, -hd + 0.096, w - 0.15, 0.18); break; }
    case 'host': { B('wood', K.c, 0, 0, 0, w, h, d); F('paint', c1, 0, 0.4, -hd - 0.004, w, 0.15); break; }
    case 'hearth': { B('stone', 0x4a4440, 0, 0, 0, w, h, d); F('paint', 0x111111, 0, 0.4, -hd - 0.004, w * 0.55, 0.8); for (let i = 0; i < 7; i++) F('glow', lit(i % 2 ? 0xff8a20 : 0xffb040), (i - 3) * 0.14, 0.45, -hd - 0.008, 0.1, 0.2 + ((i * 3) % 4) * 0.1); B('wood', 0x5a3a24, 0, 1.4, -0.08, w + 0.2, 0.12, d + 0.16); break; }
    case 'pool': { B('wood', 0x5a3420, 0, 0.62, 0, w, 0.2, d); B('fabric', 0x2a7a48, 0, 0.82, 0, w - 0.2, 0.01, d - 0.2); legs(w - 0.3, d - 0.3, 0.62, 0.18, 'wood', 0x4a2a1a); for (let i = 0; i < 6; i++) M.ball('gloss', PRODUCE[i], -0.6 + i * 0.2, 0.86, ((i * 7) % 5) * 0.15 - 0.3, 0.035, 0.035, 0.035, 6); break; }
    case 'bull': {
      for (const [y, r, s] of [[0, hw, 0.55], [0.55, hw * 0.68, 0.3], [0.85, hw * 0.38, 0.2]]) {
        C('gloss', 0xeeeeea, 0, y, 0, r, s, r, 14); C('gloss', c1, 0, y + s - 0.08, 0, r + 0.01, 0.08, r + 0.01, 14);
        const n = detail ? Math.round(r * 16) : 5;
        for (let i = 0; i < n; i++) B('paint', st(Math.floor(i / 3) + y * 4 + t), Math.cos((i / n) * 6.283) * (r - 0.14), y + s, Math.sin((i / n) * 6.283) * (r - 0.14), 0.14, 0.12 + (i % 2) * 0.06, 0.14);
      }
      break;
    }
    case 'over': {
      const s = b.signs ?? ['Welcome'];
      const uv = A('sign', { text: s[t % s.length] });
      const sh = 0.6, fw = Math.min(w - 0.04, (sh - 0.04) * 3.6);
      B('paint', badgeColours(b)[0], 0, 0, 0, w, sh, d);
      D(uv, 0, 0.02, -hd - 0.004, fw, sh - 0.04); Bk('sign', 0xffffff, 0, 0.02, hd + 0.004, fw, sh - 0.04, uv);
      for (const e of [-1, 1]) if (h > sh) M.box('metal', 0x6a6a6a, e * w * 0.4, sh, 0, 0.02, h - sh, 0.02, 'tb');
      break;
    }
    default: B('paint', c1, 0, 0, 0, w, h, d);
  }
  return true;

  function pour(len: number, y: number, z: number) {
    const n = Math.floor(len / (detail ? 0.13 : 0.4)), cols = [0xc87a2a, 0x3a7a4a, 0xd8d8c8, 0x6a2a1a, 0x8ab0d0, 0xe8c060];
    for (let i = 0; i < n; i++) { const x = -len / 2 + ((i + 0.5) / n) * len, c = cols[(i * 5 + ((y * 10) | 0)) % 6]; if (detail) { B('gloss', c, x, y, z, 0.08, 0.2, 0.08); B('gloss', c, x, y + 0.2, z, 0.03, 0.09, 0.03); } else F('gloss', c, x, y, z - 0.04, 0.25, 0.25); }
  }
  function bottles(len: number, y0: number, y1: number) {
    for (let y = y0; y < y1 - 0.3; y += 0.45) { B('wood', K.c, 0, y, hd - 0.2, len, 0.04, 0.25); pour(len - 0.1, y + 0.04, hd - 0.2); }
  }
}
