import type { Atlas } from '../atlas.ts';
import { art, badgeColours } from '../gen/brands-art.ts';
import { brandById, familyOf, type Brand } from '../gen/brands.ts';
import type { Item } from '../furnish.ts';
import { Mesher, shade } from '../mesher.ts';
import { shared } from './adopt-on.ts';
import { GLOW_MAT, cell, type Family } from './stock-atlas.ts';
import { lineAt, zonesOf } from './stock-depts.ts';
import { bin, serve, stand, tanks } from './stock-displays.ts';
import { aisle, body, carcass, cooler, drawGoods, gadgets, hangers, legs, shelving, showcase, table } from './stock-draw.ts';
import { builder, drawKit } from './stock-kit.ts';
import { doors, sashes, sets, timber, workbench } from './stock-trades-draw.ts';
import { banner, greens, sacks } from './stock-market.ts';
import type { Cat } from './stock-retail.ts';
import { RANGES, drawFixture, face, laneLight, words } from './stock-fixtures.ts';
import { drawCampus } from './stock-campus-draw.ts';
import { drawCare } from './stock-care-draw.ts';
import { levels, priceTags, rangeOf, stockRun } from './stock-retail-draw.ts';
import { INK, Pen, STEEL, WHITE, isWood, mute } from './stock-pen.ts';
import { CLOTH, MARKET, folds, inCase, isLine, onTable, shelve, type Line } from './stock-goods.ts';

const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;
const OAK = 0xa87c50;

export function gondola(p: Pen, l: Line, v: number, w: number, h: number, d: number, frame: number, accent: number, two: boolean, head = false, ends = false, range: readonly Cat[] | undefined = rangeOf(l)) {
  const end = two && ends && w > 1.6 ? 0.3 : 0, full = w;
  w -= end * 2;
  const hw = w / 2, hd = d / 2, back = two ? 0 : hd - 0.03, top = head ? h - 0.3 : h, depth = two ? hd - 0.03 : d - 0.06;
  p.box(shade(frame, 0.6), 0, 0, 0, full, 0.14, d);
  p.box(shade(frame, 0.88), 0, 0.14, back, w, top - 0.14, 0.05);
  const bays = Math.max(1, Math.round(w / 1.2)), bw = w / bays;
  for (let i = 0; i <= bays; i++) p.box(shade(frame, 0.7), -hw + 0.025 + (i * (w - 0.05)) / bays, 0.14, back, 0.05, top - 0.14, 0.1);
  if (end) for (const e of [-1, 1]) { p.box(shade(frame, 0.88), e * (hw - 0.02), 0.14, 0, 0.04, top - 0.14, d - 0.06); if (!MARKET.has(l)) p.box(accent, e * (hw - 0.02), top, 0, 0.06, 0.18, d - 0.06); }
  if (head) p.box(accent, 0, top, 0, w + 0.02, 0.3, d + 0.02);
  else if (!two) p.box(accent, 0, h, hd - 0.06, w, MARKET.has(l) ? 0.14 : 0.25, 0.08);
  if (range) {
    const back0 = two ? -0.03 : hd - 0.06;
    for (const q of two ? [0, 2] : [0]) {
      p.side(q);
      const secs = Math.max(1, Math.round(w / 2.4)), sw = w / secs;
      for (let k = 0; k < secs; k++) p.sub(span(k, secs, w), 0, 0, () => {
        levels(range, v * 2 + k + q * 3, 0.14, top).forEach(({ y, room, cat }, i) => {
          const dd = Math.max(0.15, Math.min(depth, 0.46) - i * 0.015), z = back0 - dd;
          if (i) { p.box(frame, 0, y - 0.03, z + dd / 2, sw - 0.03, 0.03, dd); priceTags(p, sw - 0.06, y, z - 0.004, i + v + k); }
          stockRun(p, cat, v * 53 + i * 7 + k * 101 + q * 211, sw - 0.06, y, z, dd, room);
        });
      });
    }
    if (end) for (const q of [1, 3]) {
      p.side(q);
      const z = -full / 2;
      levels(range, v + q, 0.14, top).forEach(({ y, room, cat }, i) => {
        if (i) { p.box(frame, 0, y - 0.03, z + end / 2, d - 0.08, 0.03, end); priceTags(p, d - 0.1, y, z - 0.004, i + q); }
        stockRun(p, cat, v * 17 + i * 5 + q, d - 0.12, y, z, end, room);
      });
    }
    p.side(0);
    return;
  }
  const rows = Math.max(3, Math.round((top - 0.14) / (l === 'remedies' || l === 'beauty' || l === 'herb' ? 0.32 : 0.37))), step = (top - 0.14) / rows;
  const pegged = l === 'tools' || l === 'plumbing' || (l === 'pets' && v % 3 === 1);
  for (const q of two ? [0, 2] : [0]) {
    p.side(q);
    for (let i = 0; i < rows; i++) {
      const y = 0.14 + i * step, dd = Math.min(depth, 0.5) - i * 0.025, z = (two ? -0.03 : hd - 0.06) - dd;
      const hang = pegged && i >= rows - 2;
      if (i && !hang) { p.box(frame, 0, y - 0.03, z + dd / 2, w - 0.04, 0.03, dd); p.tags(w - 0.06, y, z - 0.004, i + v); }
      for (let k = 0; k < bays; k++) {
        const x = span(k, bays, w);
        if (hang) {
          const zz = z + dd - 0.04, n = Math.max(1, Math.round(bw / 0.5));
          for (let j = 0; j < n; j++) {
            const xx = x + span(j, n, bw - 0.08), s = (bw - 0.08) / n;
            if (l === 'pets') p.pic(cell('leashes', v + i + j + k), xx, y + 0.02, zz, s, step - 0.05);
            else if ((i + j + k + v) % 2) p.pic(cell('pegs', v + i + j + k), xx, y + 0.02, zz, s, step - 0.05);
            else p.facing(cell('tool', v + i * 3 + j + k), xx, y + 0.06, zz - 0.04, s - 0.04, step - 0.12, 0.05, 4);
          }
        } else p.sub(x, 0, 0, () => shelve(p, l, v * 13 + i * 3 + k + q * 7, bw - 0.08, y, z, dd, step + (i === rows - 1 && !head ? 0.04 : -0.03), false, true));
      }
    }
  }
  if (end) for (const q of [1, 3]) {
    p.side(q);
    const z = -full / 2;
    for (let i = 0; i < rows; i++) {
      const y = 0.14 + i * step;
      if (i) { p.box(frame, 0, y - 0.03, z + end / 2, d - 0.08, 0.03, end); p.tags(d - 0.1, y, z - 0.004, i + q); }
      shelve(p, l, v * 17 + i * 5 + q, d - 0.12, y, z, end, step - 0.03, false, true);
    }
  }
  p.side(0);
}

function breadRack(p: Pen, v: number, w: number, h: number, d: number) {
  const { ys, step } = carcass(p, 0x9a7048, w, h, d, d / 2, 5, 0.3);
  ys.forEach((y, j) => {
    if ((j + v) % 4 === 3) { shelve(p, 'bread', v + j, w - 0.12, y, -d / 2 + 0.04, d - 0.1, step - 0.03, false, true); return; }
    const n = Math.max(2, Math.floor((w - 0.1) / 0.17)), long = (j + v) % 2 === 0;
    for (let i = 0; i < n; i++) p.lump(p.of([WHITE, 0xe8d0b8, 0xfff0e0], j + v, 1), span(i, n, w - 0.1), y + 0.06, 0, long ? 0.06 : 0.075, 0.065, long ? Math.min(0.2, d / 2 - 0.06) : 0.09, cell('crust'), 6);
  });
}

function chiller(p: Pen, f: Family, v: number, w: number, h: number, d: number, accent: number) {
  const hw = w / 2, hd = d / 2;
  p.box(0x34363a, 0, 0, 0, w, 0.7, d); p.plain(mute(accent, 0.4), 0, 0.3, -hd - 0.004, w, 0.06);
  p.box(0xc8ccd0, 0, 0.7, hd - 0.05, w, h - 0.7, 0.1, 'metal');
  p.box(0x34363a, 0, h - 0.25, 0.1, w, 0.25, d - 0.2);
  p.M.quad('glow', 0xa0a0a0, [-hw + 0.05, h - 0.255, -hd + 0.25], [w - 0.1, 0, 0], [0, 0, 0.2]);
  for (const s of [-1, 1]) p.box(0x34363a, s * (hw - 0.02), 0.7, 0.05, 0.04, h - 0.95, d - 0.1);
  const n = Math.max(2, Math.round(w / 0.4)), rows = Math.max(2, Math.round((h - 0.95) / 0.36));
  for (let j = 0; j < rows; j++) {
    const y = 0.72 + j * ((h - 1.0) / rows), dd = d - 0.2 - j * 0.12, z = hd - 0.1 - dd;
    p.box(STEEL, 0, y - 0.02, z + dd / 2, w - 0.08, 0.02, dd, 'metal');
    p.tags(w - 0.1, y, z - 0.004, j);
    for (let i = 0; i < n; i++) p.lean(cell(f, v + j + Math.floor(i / 2)), span(i, n, w - 0.1), y + 0.01, z + 0.02, (w - 0.1) / n - 0.03, 0.2, Math.min(0.3, dd - 0.05), 0xb0b0b0, GLOW_MAT);
  }
}
function bunker(p: Pen, f: Family, v: number, w: number, h: number, d: number, accent: number) {
  p.box(0x2a2c30, 0, 0, 0, w - 0.08, 0.1, d - 0.08); p.box(0xd4d4d0, 0, 0.1, 0, w, h - 0.22, d);
  for (const q of [0, 2]) { p.side(q); p.plain(mute(accent, 0.4), 0, h - 0.4, -d / 2 - 0.004, w, 0.06); }
  p.side(0);
  p.box(STEEL, 0, h - 0.12, 0, w, 0.04, d, 'metal');
  const n = Math.max(2, Math.round(w / 0.42));
  for (let i = 0; i < n; i++) for (const e of [-1, 1]) {
    const uv = cell(f, v + Math.floor(i / 2) + (e > 0 ? 1 : 0)), x = span(i, n, w - 0.1), tw = (w - 0.1) / n - 0.03;
    p.tray(uv, x, h - 0.08, e * d * 0.23, tw, 0.05, d * 0.42);
    p.flat(uv, x, h - 0.027, e * d * 0.23, tw, d * 0.42, 0xb8b8b8, GLOW_MAT);
  }
  for (const q of [0, 2]) {
    p.side(q);
    p.plain(WHITE, 0, h, -d / 2 + 0.02, w - 0.04, 0.22, 'glass');
    p.box(STEEL, 0, h + 0.22, -d / 2 + 0.02, w, 0.02, 0.025, 'metal');
    for (let i = 0; i < n; i += 2) p.lean(cell('white'), span(i, n, w - 0.1), h - 0.02, -d * 0.3, 0.09, 0.06, 0.02, 0xf0f0f0);
  }
  p.side(0);
  for (const e of [-1, 1]) for (const s of [-1, 1]) p.box(STEEL, e * (w / 2 - 0.02), h, s * (d / 2 - 0.02), 0.025, 0.22, 0.025, 'metal');
  for (const e of [-1, 1]) { p.box(STEEL, 0, h - 0.08, e * (d / 2 - 0.02), w, 0.08, 0.04, 'metal'); p.box(STEEL, e * (w / 2 - 0.02), h - 0.08, 0, 0.04, 0.08, d, 'metal'); }
}
function serveCase(p: Pen, l: Line, v: number, w: number, h: number, d: number, b: Brand) {
  const K = b.counter, top = Math.min(0.85, h - 0.35), hw = w / 2, hd = d / 2, f: Family = l === 'meat' ? 'meat' : l === 'deli' ? 'deli' : l === 'chocolate' ? 'chocolates' : 'pastry';
  body(p, K.c, w, top, d, 0xc8ccd0);
  const n = Math.max(2, Math.round(w / 0.4));
  p.box(STEEL, 0, top + 0.22, 0, w - 0.1, 0.015, d * 0.5, 'metal');
  for (let i = 0; i < n; i++) {
    const x = span(i, n, w - 0.1), s = (w - 0.1) / n - 0.03;
    p.lean(cell(f, v + i), x, top + 0.01, -hd + 0.1, s, 0.1, d * 0.6);
    p.tray(cell(f, v + i + 2), x, top + 0.235, 0, s, 0.02, d * 0.46);
  }
  p.M.quad('glass', WHITE, [hw, top, -hd + 0.03], [-w, 0, 0], [0, h - top, 0.15]);
  p.M.quad('glass', WHITE, [hw, h, -hd + 0.18], [-w, 0, 0], [0, 0, d - 0.3]);
  for (const x of [-hw + 0.02, hw - 0.02]) p.rod(STEEL, [x, top, -hd + 0.03], [x, h, -hd + 0.18], 0.03);
  p.box(STEEL, 0, h - 0.02, -hd + 0.18, w, 0.03, 0.03, 'metal');
  p.box(0xa8a090, 0, h - 0.05, -hd + 0.22, w - 0.1, 0.015, 0.02, 'glow');
}
function produce(p: Pen, v: number, w: number, d: number) {
  p.box(0x7a5a3a, 0, 0, 0, w - 0.1, 0.7, d - 0.1, 'wood');
  const F = [0xa82a24, 0xd8802a, 0x7a9a3a, 0xd8b840, 0x9a7a50, 0x4a2a44];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const x = span(i, 3, w), z = span(j, 2, d), k = (i + j * 3 + v) % 6, cw = w / 3 - 0.04, cd = d / 2 - 0.04;
    p.box(0xb08a5a, x, 0.7, z, cw, 0.12, cd, 'wood');
    p.flat(cell('fruit', k), x, 0.823, z, cw - 0.04, cd - 0.04);
    if (p.fine) for (let q = 0; q < 8; q++) p.lump(shade(F[k], 0.9 + (q % 3) * 0.08), x + ((q % 4) - 1.5) * cw * 0.2, 0.85, z + (q < 4 ? -0.2 : 0.2) * cd, 0.045, 0.042, 0.045, undefined, 6);
  }
}
function clothes(b: Brand) { return (b.stock ?? CLOTH).map((c) => mute(c, 0.2)); }
function rack(p: Pen, v: number, w: number, h: number, d: number, cols: number[]) {
  for (const s of [-1, 1]) { p.tube(INK, [s * (w / 2 - 0.03), 0, 0], [s * (w / 2 - 0.03), h, 0], 0.016); p.box(INK, s * (w / 2 - 0.03), 0, 0, 0.03, 0.03, d, 'metal'); }
  p.tube(INK, [-w / 2 + 0.03, h - 0.02, 0], [w / 2 - 0.03, h - 0.02, 0], 0.016);
  hangers(p, w - 0.2, h - 0.02, d, v, cols);
}
function pile(p: Pen, l: Line, v: number, w: number, d: number, b: Brand) {
  const top = b.p === 'show' ? 0xe8e8e4 : OAK;
  p.wood(top, 0, 0.72, 0, w, 0.05, d); legs(p, INK, w - 0.1, d - 0.1, 0.72, 0.04); p.wood(shade(top, 0.9), 0, 0.2, 0, w - 0.15, 0.04, d - 0.15);
  if (l === 'cloth') {
    const cols = clothes(b);
    for (let i = 0; i < 4; i++) for (const e of [-1, 1]) {
      const x = span(i, 4, w - 0.06);
      folds(p, x, 0.77, e * d * 0.23, (w / 4) * 0.8, 0.12 + ((i + v + e) % 3) * 0.05, d * 0.36, p.of(cols, i + v + (e > 0 ? 2 : 0)), i);
      if (p.fine) folds(p, x, 0.24, e * d * 0.2, (w / 4) * 0.75, 0.15, d * 0.3, p.of(cols, i + v + 1), i + 1);
    }
  } else if (l === 'devices') gadgets(p, w - 0.1, 0.77, d - 0.1, v);
  else {
    onTable(p, l, v, w - 0.1, 0.77, d - 0.1);
    if (p.fine && l === 'bread') for (let i = 0; i < 4; i++) p.pack(cell('bakery', i + v), span(i, 4, w - 0.2), 0.24, 0, 0.3, 0.18, 0.3, { back: true });
  }
}
const SHOPKIT: Record<string, [Line, boolean]> = { meds: ['remedies', true], medwall: ['remedies', false], care: ['beauty', true], carewall: ['beauty', false], pets: ['pets', true] };

const HEALTH: Cat[][] = [['pain', 'cold', 'stomach'], ['vitamins', 'aid', 'pain'], ['hair', 'body', 'deo'], ['aid', 'stomach', 'cold'], ['oral', 'rinse', 'deo'], ['cold', 'vitamins', 'aid'], ['tissue', 'clean', 'kitchen']];
const BEAUTY: Cat[][] = [['skin', 'makeup', 'body'], ['hair', 'body', 'skin'], ['makeup', 'skin', 'deo']];
const DRUG: Record<string, Cat[][]> = { meds: HEALTH, medwall: HEALTH, care: BEAUTY, carewall: BEAUTY };

export function drawStock(M: Mesher, it: Item & { fix?: string }, atlas: Pick<Atlas, 'add'>, fine = true, scale = 1): boolean {
  if (!it.fix || !shared('stock')) return false;
  if (it.fix.startsWith('stock:') || it.fix.startsWith('shop:')) {
    const [who, what, a, b, text] = it.fix.split(':'), { w, h, d } = it, v = Math.abs(it.tint) % 12, m = new Mesher(), p = new Pen(m, fine, v + 5);
    if (who === 'shop') {
      const k = SHOPKIT[what], c = parseInt(a.split(',')[0], 16);
      if (k) gondola(p, k[0], v, w, h, d, what === 'pets' ? 0x8c8e90 : 0xe6e6e2, c, k[1] || !!text, !k[1] && w < 1.5 && !text, what === 'pets', b === 'rx' ? ['rx'] : DRUG[what]?.[v % DRUG[what].length]);
      else if (!drawKit(p, what, v, w, h, d, c)) return false;
    } else {
      if (!isLine(a)) return false;
      const c = parseInt(b, 16);
      switch (what) {
        case 'run': case 'runwall': {
          const [range, fr] = (text ?? '').split('|');
          p.cheap = fr?.endsWith('!') ?? false;
          gondola(p, a, v, w, h, d, fr ? parseInt(fr, 16) : 0xe6e6e2, c, what === 'run', false, false, RANGES[range] ?? rangeOf(a));
          break;
        }
        case 'gondola': case 'wall': {
          const [range, say] = (text ?? '').split('|');
          gondola(p, a, v, w, h, d, MARKET.has(a) ? 0x4a4a4c : a === 'beauty' ? 0xe8e4e2 : 0x8c8e90, mute(c, 0.3), what === 'gondola', false, true, RANGES[range]);
          if (!say) break;
          const two = what === 'gondola', sw = two ? d - 0.08 : Math.min(w - 0.2, 1.2), sh = two ? 0.16 : 0.23, uv = words(atlas, say, mute(c, 0.3), sw / sh, scale);
          for (const q of two ? (w > 1.6 ? [1, 3] : []) : [0]) { p.side(q); face(p, uv, 0, h + 0.01, two ? -w / 2 + 0.285 : d / 2 - 0.104, sw, sh); }
          p.side(0);
          break;
        }
        case 'bench': workbench(p, v, w, d); break;
        case 'sets': sets(p, v, w, h, d, c); break;
        case 'doors': case 'doorwall': doors(p, v, w, h, d, what === 'doorwall'); break;
        case 'sashes': sashes(p, v, w, d); break;
        case 'timber': timber(p, v, w, d); break;
        case 'left': for (let i = 0; i < 3; i++) p.pack(cell('carton', i), i === 2 ? -0.25 : span(i, 2, w), i === 2 ? 0.4 : 0, 0, w / 2 - 0.04, 0.4, d, { back: true }); break;
        case 'sacks': sacks(p, a, v, w, d); break;
        case 'greens': greens(p, v, w, d); break;
        case 'banner': banner(p, atlas, text ?? '', w, h, d, c, scale); break;
        case 'aisle': aisle(p, a, v, w, h, d, c); break;
        case 'shelf': shelving(p, a, v, w, h, d, c); break;
        case 'cabinet': return drawGoods(M, { ...it, fix: `cabinet~crafts~${b}~${a}` }, fine);
        case 'case': showcase(p, a, v, w, Math.min(h, 1.05), d, c); break;
        case 'table': table(p, a, v, w, h, d, c); break;
        case 'chiller': chiller(p, a === 'deli' ? 'deli' : a === 'garden' ? 'fruit' : 'meat', v, w, Math.max(h, 1.8), d, c); break;
        case 'bunker': bunker(p, a === 'deli' ? 'deli' : 'meat', v, w, Math.min(h, 0.95), d, c); break;
        case 'stand': stand(p, a, v, w, h, d, c); break;
        case 'bin': bin(p, a, v, w, d, c); break;
        case 'tanks': tanks(p, v, w, h, d, false); break;
        case 'till': return drawGoods(M, { ...it, fix: `till~crafts~${b}~${a}` }, fine);
        case 'serve': serve(p, a, v, w, d, c); break;
        case 'cooler': cooler(p, a, v, w, h, d, c); break;
        default: if (!drawFixture(p, what, a, v, w, h, d, c, text ?? '', atlas, scale) && !drawCampus(p, what, v, w, h, d, c, text ?? '', atlas, scale) && !drawCare(p, what, v, w, h, d, c, text ?? '', atlas, scale)) return false;
      }
    }
    M.add(m);
    return true;
  }
  if (it.fix.endsWith('~builder')) {
    const [what, , hex] = it.fix.split('~');
    if (what === 'boards' || what === 'samples') {
      const m = new Mesher(), v = Math.abs(it.tint) % 12;
      builder(new Pen(m, fine, v + 2), what === 'boards', v, it.w, it.h, it.d, parseInt(hex, 16));
      M.add(m);
      return true;
    }
  }
  if (it.fix.startsWith('island~') && /~(gifts|mystic)$/.test(it.fix)) {
    const [, , hex, tag] = it.fix.split('~'), m = new Mesher(), v = Math.abs(it.tint) % 12;
    stand(new Pen(m, fine, v + 2), tag as Line, v, it.w, it.h, it.d, parseInt(hex, 16));
    M.add(m);
    return true;
  }
  return drawGoods(M, it, fine) || drawStore(M, it, atlas, fine, scale);
}

export function drawStore(M: Mesher, it: Item & { fix?: string }, atlas: Pick<Atlas, 'add'>, fine = true, scale = 1): boolean {
  if (!it.fix?.includes('@')) return false;
  const [what, id, tag] = it.fix.split('@'), b = brandById(id);
  if (!b) return false;
  if (b.p === 'show' && !tag && !zonesOf(b).length) return false;
  const { w, h, d } = it, v = Math.abs(it.tint) % 12, shop = familyOf(b) === 'shop';
  const l: Line = tag && isLine(tag) ? tag : b.p === 'grocery' && what === 'pile' ? 'bread' : lineAt(b, v);
  const m = new Mesher(), p = new Pen(m, fine, v + 3);
  const frame = b.id === 'target' || b.p === 'pharmacy' || b.p === 'show' || b.p === 'tech' ? 0xe6e6e2 : b.p === 'grocery' ? 0x4a4a4c : 0xb0b2b0;
  switch (what) {
    case 'gondola': case 'wallshelf': case 'cap':
      if (!shop) return false;
      if (l === 'bread' && what === 'wallshelf') { breadRack(p, v, w, h, d); break; }
      gondola(p, l, v, w, h, d, frame, b.c[0], what === 'gondola', what === 'cap', false, b.p === 'pharmacy' && l === 'stationery' ? ['cards', 'office'] : b.id === 'fannie-may' ? ['sweets'] : undefined);
      break;
    case 'lane': {
      const K = b.counter, hw = w / 2, hd = d / 2;
      p.wood(K.c, 0, 0, 0, w - 0.1, 0.82, d - 0.1); p.box(K.top, 0, 0.82, 0, w, 0.05, d, 'gloss'); p.box(INK, 0, 0.87, 0.4, w - 0.3, 0.01, d * 0.55);
      p.box(INK, 0, 0.87, -0.7, 0.06, 0.16, 0.06); p.box(INK, 0, 1.01, -0.7, 0.36, 0.26, 0.04, 'gloss');
      p.glow(cell('laptop', 1), 0, 1.04, -0.725, 0.31, 0.2, 0.6);
      m.quad(GLOW_MAT, WHITE, [-0.155, 1.04, -0.675], [0.31, 0, 0], [0, 0.2, 0], cell('laptop', 1), 0.6);
      laneLight(p, atlas, b.c[0], tag || String(v + 1), -hw + 0.2, 0.87, -hd + 0.2, scale);
      break;
    }
    case 'cold': cooler(p, tag && isLine(tag) ? tag : 'drinks', v, w, h, d, 0x26282c, b.c[0]); break;
    case 'fridge': cooler(p, 'drinks', v, w, h, d, 0x26282c, b.c[0]); break;
    case 'chiller': chiller(p, l === 'meat' ? 'meat' : l === 'deli' ? 'deli' : 'fruit', v, w, h, d, b.c[0]); break;
    case 'bunker': bunker(p, l === 'deli' ? 'deli' : 'meat', v, w, h, d, b.c[0]); break;
    case 'dip': case 'vitrine':
      if (!shop) return false;
      if (l === 'bread' || l === 'deli' || l === 'meat' || l === 'chocolate' || b.p === 'grocery') serveCase(p, l, v, w, h, d, b);
      else showcase(p, b.id === 'pawn-king' ? 'jewelry' : l, v, w, Math.min(h, 1.05), d, b.counter.c);
      break;
    case 'rack': rack(p, v, w, h, d, clothes(b)); break;
    case 'pile': pile(p, b.p === 'bigbox' && !tag ? 'cloth' : l, v, w, d, b); break;
    case 'produce': produce(p, v, w, d); break;
    case 'device':
      p.box(b.tabletop, 0, h - 0.08, 0, w, 0.08, d, isWood(b.tabletop) ? 'wood' : 'gloss');
      p.box(b.c[0], 0, 0, 0, w - 0.6, h - 0.08, d - 0.4);
      gadgets(p, w - 0.1, h, d - 0.1, v);
      break;
    case 'plinth':
      p.cyl(0xd8bc90, 0, 0, 0, w / 2, h, w / 2, 20, 'wood');
      if (b.p === 'apparel') inCase(p, 'cloth', v, w * 0.6, h, w * 0.6, 0.3); else onTable(p, l, v, w * 0.62, h, w * 0.62);
      break;
    case 'bull':
      for (const [y, r, s] of [[0, w / 2, 0.55], [0.55, w * 0.34, 0.3], [0.85, w * 0.19, 0.2]]) {
        p.cyl(0xeeeeea, 0, y, 0, r, s, r, 20, 'gloss'); p.cyl(b.c[0], 0, y + s - 0.08, 0, r + 0.01, 0.08, r + 0.01, 20, 'gloss');
        const n = Math.max(4, Math.round(r * 22));
        for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; p.sub(Math.cos(a) * (r - 0.1), Math.sin(a) * (r - 0.1), -a - Math.PI / 2, () => p.pack(cell(y ? 'cosmetic' : 'snack', Math.floor(i / 3) + v), 0, y + s, 0, 0.12, 0.16, 0.08)); }
      }
      break;
    case 'boxes':
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2 + ((i + j + v) % 3); k++) p.pack(cell('carton', i + j + k), span(i, 3, w), k * 0.34, span(j, 2, d), w / 3 - 0.02, 0.335, d / 2 - 0.02, { back: true });
      break;
    case 'over': {
      if (!tag) return false;
      const uv = art(atlas, b, 'sign', { scale, text: tag }), sh = 0.6, fw = Math.min(w - 0.04, (sh - 0.04) * 3.6);
      p.box(badgeColours(b)[0], 0, 0, 0, w, sh, d);
      p.pic(uv, 0, 0.02, -d / 2 - 0.004, fw, sh - 0.04, WHITE, 'sign', 1, 1);
      m.quad('sign', WHITE, [-fw / 2, 0.02, d / 2 + 0.004], [fw, 0, 0], [0, sh - 0.04, 0], uv);
      for (const e of [-1, 1]) if (h > sh) m.box('metal', 0x6a6a6a, e * w * 0.4, sh, 0, 0.02, h - sh, 0.02, 'tb');
      break;
    }
    default: return false;
  }
  M.add(m);
  return true;
}
