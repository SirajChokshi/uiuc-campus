
import type { Atlas } from '../atlas.ts';
import type { Item } from '../furnish.ts';
import { shade, type Mesher } from '../mesher.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { goodsSheet, type Cell } from './swap-goods-art.ts';
import { dress, under, type Trade } from './swap-goods-bench.ts';
import { load, type Load } from './swap-goods-loads.ts';
import { Pen, rnd } from './swap-goods-pen.ts';

type Fitted = Item & { fix?: string };
const PIECES = new Set(['rack', 'table', 'bench', 'stock', 'sacks', 'load', 'shelving']);
const BLUE = 0x2c5596, ORANGE = 0xd8661e, LEGS = 0x4a5058, TOP = 0xb08a5e;

const HOLDS: Record<Trade, Load[]> = {
  general: ['cartons', 'cartons', 'wrapped', 'mixed', 'totes', 'crate', 'drums', 'pails', 'hard'],
  gear: ['hard', 'hard', 'crate', 'totes', 'cartons', 'mixed', 'rolls', 'wrapped'],
  chem: ['hazard', 'hazard', 'drums', 'drums', 'pails', 'cartons'],
  museum: ['files', 'files', 'totes', 'crate', 'cartons', 'files'],
  linen: ['totes', 'cartons', 'wrapped', 'paper', 'rolls'],
  electric: ['cartons', 'rolls', 'totes', 'hard', 'mixed'],
  glass: ['crate', 'crate', 'cartons', 'pails'],
  masonry: ['sacks', 'sacks', 'pails', 'cartons'],
  wood: ['sheets', 'sheets', 'crate', 'cartons', 'pails', 'mixed'],
  metal: ['crate', 'crate', 'drums', 'units', 'totes', 'cartons', 'pails'],
  maker: ['totes', 'totes', 'cartons', 'mixed', 'crate', 'rolls'],
  packing: ['cartons', 'cartons', 'cartons', 'wrapped', 'wrapped', 'cases', 'mixed', 'paper', 'rolls', 'totes'],
  food: ['cases', 'cases', 'cases', 'wrapped', 'sacks', 'cartons', 'pails', 'totes'],
  farm: ['sacks', 'sacks', 'sacks', 'pails', 'drums', 'crate', 'totes', 'rolls', 'cartons'],
  archive: ['files', 'files', 'files', 'books', 'books', 'paper', 'totes'],
  cores: ['cores', 'cores', 'cores', 'cores', 'crate', 'files'],
  care: ['medical', 'medical', 'medical', 'wrapped', 'paper', 'totes', 'cartons'],
  sport: ['totes', 'totes', 'cartons', 'crate', 'mixed', 'rolls'],
};

const WORDS: [RegExp, Trade][] = [
  [/drill (core|cutting)|well cutting|rock core|core (storage|repositor)|geologic.*core/, 'cores'],
  [/archaeolog|archeolog|paleo|coal ball|specimen|artifact|curation|natural history collection/, 'museum'],
  [/chemical|hazmat|hazardous|special materials/, 'chem'],
  [/archive|librar|collection|records|curation|artifact|repositor|museum|\bbooks?\b|press\b|publish/, 'archive'],
  [/agricult|agronom|\bfarm|dairy|\bfeed\b|\bseed|crop|horticult|livestock|cattle|beef|swine|poultry|grounds|turf|commodit|animal|plant science|greenhouse/, 'farm'],
  [/food|grocer|market|dry goods|kitchen|dining|catering|beverage|niemann|restaurant|bakery/, 'food'],
  [/hospital|clinic|medical|carle|health/, 'care'],
  [/hotel|hyatt|hilton|marriott|\binn\b|linen/, 'linen'],
  [/football|basketball|athlet|stadium|arena|soccer|baseball|recreation|fitness/, 'sport'],
  [/glass (co|fab|shop)|glaz/, 'glass'],
  [/masonry|bricklay/, 'masonry'],
  [/electrical (shop|trade|maint)|electrician/, 'electric'],
  [/wood|carpent|joiner|scene shop|cabinet|sculpt|lumber/, 'wood'],
  [/senior design|capstone|prototyp|maker|robot|electronic|design lab|design workshop|assembly|student project|formula/, 'maker'],
  [/machin(?!es and)|metal(?! (storage )?building)|weld|plumb|steel(?! building)|hvac|heating|\bauto|parts\b|engines?\b/, 'metal'],
  [/(field|research|laborator|lab|department|training|survey)[a-z ]*(and )?equipment|equipment storage|field equipment/, 'gear'],
  [/receiv|shipping|distribut|mail|parcel|post office|postal|stockroom|back.of.house|back room|retail|fulfil/, 'packing'],
];
const MOVING = /surplus|u-box|moving (and|&) storage/;
const FIELD = /survey|natural resource|field equipment|research support|engineering|fsi\b|fire|maintenance|facilit|physical plant|plant services|o&m|laborator|chemical|hazmat|hazardous|special materials|hardware|do it best|equipment|supply/;

export function tradeOf(f: Floor, r: PRoom, shop: boolean): Trade {
  const s = r.src, t = s.tenant ? f.tenant(s.tenant) : undefined;
  const own = `${s.name ?? ''} ${s.use ?? ''}`.toLowerCase();
  const host = `${t ? `${t.name} ${t.category ?? ''} ${t.subcategory ?? ''}` : `${f.b?.name ?? ''} ${f.L.name ?? ''}`}`.toLowerCase();
  const find = (x: string) => WORDS.find(([re]) => re.test(x))?.[1];
  const first = find(own);
  let got = MOVING.test(own) ? 'packing' : first && first !== 'packing' && first !== 'gear' ? first : MOVING.test(host) ? 'packing' : find(host) ?? first;
  if (shop) {
    if (got === 'gear' || got === 'chem' || got === 'museum' || got === 'linen') got = 'general';
    if (got === 'farm' && /metal/.test(host)) got = 'metal';
    if (got === 'farm' || got === 'care' || got === 'food' || got === 'sport' || got === 'packing') got = /machin|repair|equipment/.test(`${own} ${host}`) ? 'metal' : 'general';
    if (got === 'archive') got = 'general';
    return got ?? (/engineer|technolog|fabricat/.test(host) ? 'maker' : 'general');
  }
  if (got === 'glass' || got === 'masonry' || got === 'electric') return 'general';
  if (got) return got;
  if (/survey|isgs|laborator|research/.test(`${own} ${host}`)) return 'gear';
  return FIELD.test(`${own} ${host}`) ? 'general' : 'packing';
}

export function restock(f: Floor, items: Item[]) {
  const by = new Map<number, Fitted[]>();
  for (const it of items as Fitted[]) {
    if (it.model || !it.fix?.startsWith('work:') || !PIECES.has(it.fix.slice(5))) continue;
    const l = by.get(it.room); if (l) l.push(it); else by.set(it.room, [it]);
  }
  for (const [i, list] of by) {
    const r = f.plan.rooms[i];
    if (!r) continue;
    const shop = r.kind === 'workshop' && !list.some((it) => it.fix === 'work:rack') && !/warehouse|storage|barn/.test(String(r.src.kind));
    const trade = tradeOf(f, r, shop);
    list.forEach((it, n) => { it.fix = `swap:${it.fix!.slice(5)}:${trade}`; it.tint = (n * 5 + i) % 12; });
  }
}

function rack(P: Pen, trade: Trade, w: number, h: number, d: number) {
  const hw = w / 2, hd = d / 2, levels = Math.max(2, Math.round(h / 1.45)), step = h / levels, per = w > 2 ? 2 : 1, slot = (w - 0.1) / per;
  for (const a of [-1, 1]) for (const b of [-1, 1]) P.box(BLUE, a * (hw - 0.045), 0, b * (hd - 0.045), 0.09, h, 0.09);
  if (P.fine) for (const a of [-1, 1]) for (let j = 0; j < levels; j++) P.rod(BLUE, [a * (hw - 0.045), j * step + 0.15, j % 2 ? hd - 0.08 : -hd + 0.08], [a * (hw - 0.045), (j + 1) * step - 0.15, j % 2 ? -hd + 0.08 : hd - 0.08], 0.04);
  const holds = HOLDS[trade];
  let last: Load | undefined;
  for (let j = 0; j < levels; j++) {
    const y = j * step;
    if (j) for (const b of [-1, 1]) P.box(ORANGE, 0, y - 0.12, b * (hd - 0.03), w - 0.18, 0.12, 0.05, 'paint', '');
    for (let i = 0; i < per; i++) {
      if (P.r() < 0.1) continue;
      let kind = P.of(holds);
      if (kind === last) kind = P.of(holds);
      last = kind;
      load(P, kind, -hw + 0.05 + (i + 0.5) * slot, y, slot - 0.12, (step - 0.22) * P.in(0.7, 1), d - 0.1);
    }
  }
}

const legs = (P: Pen, w: number, d: number, c: number, top: number, s: number, inset: number) => {
  for (const a of [-1, 1]) for (const b of [-1, 1]) P.box(c, a * (w / 2 - inset - s / 2), 0, b * (d / 2 - inset - s / 2), s, top, s, 'paint', 'tb');
};

function table(P: Pen, trade: Trade, v: number, w: number, h: number, d: number) {
  legs(P, w, d, LEGS, h - 0.07, 0.08, 0.08);
  P.box(TOP, 0, h - 0.07, 0, w, 0.07, d, 'wood', '');
  P.box(0x6a6e72, 0, 0.2, 0, w - 0.3, 0.03, d - 0.3, 'paint', '');
  under(P, trade, -w / 4, 0.23, d - 0.4);
  if (w > 2.2 && v % 2) P.pack(trade === 'archive' || trade === 'museum' ? 'archive' : trade === 'care' ? 'white2' : 'card2', w / 4 + 0.1, 0.23, 0.05, 0.45, 0.3, 0.4);
  dress(P, trade, v, h, w - 0.24, d - 0.2);
}

function bench(P: Pen, trade: Trade, v: number, w: number, h: number, d: number) {
  const top = 0.92, hw = w / 2, hd = d / 2;
  legs(P, w, d, LEGS, top - 0.06, 0.06, 0.04);
  P.box(TOP, 0, top - 0.06, 0, w, 0.06, d, 'wood', '');
  P.box(0x6a6e72, 0, 0.18, 0, w - 0.12, 0.03, d - 0.14, 'paint', '');
  P.box(0x5a6470, hw - 0.4, 0.3, 0, 0.6, top - 0.36, d - 0.12, 'paint', '');
  for (let j = 0; j < 3; j++) P.M.quad('paint', 0x7a8490, [hw - 0.13, 0.34 + j * 0.17, -(d - 0.12) / 2 - 0.004], [-0.54, 0, 0], [0, 0.14, 0]);
  if (h > 1.3) {
    P.box(0xb89a74, 0, top, hd - 0.03, w, h - top, 0.03, 'paint', '');
    for (const s of [-1, 1]) P.box(LEGS, s * (hw - 0.03), top, hd - 0.06, 0.05, h - top, 0.05, 'paint', 'tb');
    if (P.fine) for (let i = 0; i < 7; i++) {
      const x = -hw + 0.25 + (i * (w - 0.5)) / 6, len = 0.18 + rnd(v * 9 + i) * 0.2, y = h - 0.2 - len;
      P.box(i % 3 ? 0x3a3e44 : 0xa8322a, x, y, hd - 0.06, 0.035, len, 0.025); P.box(0x6a6e72, x, h - 0.24, hd - 0.065, 0.11, 0.045, 0.035, 'metal');
    }
    if (P.fine) {
      P.box(LEGS, 0, h - 0.04, hd - 0.2, w - 0.2, 0.04, 0.3, 'paint', '');
      P.M.quad('glow', 0xfff2dc, [-hw + 0.15, h - 0.045, hd - 0.3], [w - 0.3, 0, 0], [0, 0, 0.16]);
    }
  }
  P.pack('card2', -0.4, 0.21, 0, 0.5, 0.3, 0.4);
  dress(P, trade, v, top, w - 0.16, d - 0.2, 0, -0.04);
}

function stock(P: Pen, trade: Trade, v: number, w: number, h: number, d: number) {
  const hw = w / 2, hd = d / 2, gap = (h - 0.5) / 3;
  for (const s of [-1, 0, 1]) {
    P.box(BLUE, s * (hw - 0.3), 0, hd - 0.06, 0.1, h, 0.1);
    for (let j = 0; j < 4; j++) P.box(ORANGE, s * (hw - 0.3), 0.15 + j * gap, 0, 0.06, 0.06, d, 'paint', '');
  }
  for (let j = 0; j < 4; j++) {
    const y = 0.21 + j * gap, kind = (j + v) % 4, timber = trade === 'wood' ? kind !== 3 : trade === 'metal' ? kind === 3 : kind % 2 === 0;
    if (timber && kind < 2) {
      const n = Math.floor((d - 0.2) / 0.1), rows = 3 + Math.floor(P.r() * 3);
      for (let q = 0; q < rows; q++) {
        const m = q === rows - 1 ? n - 2 : n, Y = y + q * 0.04;
        for (let i = 0; i < m;) {
          const one = P.fine && (i === 0 || q === rows - 1 || (q === rows - 2 && i >= n - 2)), k = one ? 1 : !P.fine ? m : q === rows - 2 ? n - 2 - i : m - i;
          const L = w - P.in(0.05, 0.4);
          P.box(shade(0xc8a478, P.in(0.88, 1.08)), (w - L) / 2 - 0.05, Y, -hd + 0.1 + (i + (k - 1) / 2) * 0.1, L, 0.038, k * 0.1 - 0.008, 'wood', q ? 'b' : '');
          i += k;
        }
      }
    } else if (timber) {
      const n = (P.fine ? 8 : 3) + Math.floor(P.r() * (P.fine ? 6 : 1)), t = P.fine ? 0.02 : 0.06;
      for (let q = 0; q < n; q++) P.box(q % 2 ? 0xd0b088 : 0xbc9a70, 0, y + q * t, -0.05, w - 0.16, t - 0.001, d - 0.16, 'wood', q ? 'b' : '');
    } else {
      const [c, r] = P.of([[0x8a8e92, 0.03], [0x6a6e72, 0.045], [0xe4e2dc, 0.04], [0xb87333, 0.03], [0x3a3d42, 0.035]] as const);
      const n = Math.min(8, Math.floor((d - 0.2) / (r * 2.1))), rows = Math.min(n, P.fine ? 3 : 1);
      for (let q = 0; q < rows; q++) for (let i = 0; i < n - q; i++) {
        const L = w - P.in(0.1, 0.35);
        P.roll(c, (w - L) / 2 - 0.05, y + r + q * r * 1.75, -hd + 0.08 + (i + q / 2) * r * 2.1, r, L, 6, 0x26282a, c === 0xe4e2dc ? 'paint' : 'metal');
      }
    }
  }
}

function shelving(P: Pen, trade: Trade, w: number, h: number, d: number) {
  const n = Math.max(3, Math.round(h / 0.5)), step = (h - 0.12) / n, frame = 0x7c8288;
  legs(P, w, d, frame, h, 0.04, 0);
  P.box(shade(frame, 0.55), 0, 0.1, d / 2 - 0.02, w - 0.06, h - 0.12, 0.02, 'paint', 'tb');
  const cells: Cell[] = trade === 'archive' ? ['archive', 'books'] : trade === 'museum' ? ['archive'] : trade === 'food' ? ['case1', 'case2', 'card'] : trade === 'care' ? ['white2', 'white'] : ['card', 'card2', 'card4', 'case3'];
  for (let j = 0; j < n; j++) {
    const y = 0.1 + j * step, m = Math.max(1, Math.floor((w - 0.1) / 0.42)), cw = (w - 0.1) / m;
    P.box(frame, 0, y, 0, w, 0.035, d, 'paint', '');
    for (let i = 0; i < m; i++) if (P.r() > 0.1) P.pack(P.of(cells), -w / 2 + 0.05 + (i + 0.5) * cw, y + 0.035, 0, cw - 0.04, Math.min(step - 0.08, P.in(0.22, 0.38)), Math.min(0.45, d - 0.1));
  }
}

export function drawStocked(M: Mesher, it: Fitted, atlas: Pick<Atlas, 'add'>, fine = true, scale = 1): boolean {
  if (!it.fix?.startsWith('swap:')) return false;
  const [, piece, tr] = it.fix.split(':'), trade = (Object.hasOwn(HOLDS, tr) ? tr : 'general') as Trade, { w, h, d } = it, v = Math.abs(it.tint);
  const P = new Pen(M, fine, goodsSheet(atlas, scale), v * 31 + Math.round(h * 10));
  switch (piece) {
    case 'rack': rack(P, trade, w, h, d); break;
    case 'table': table(P, trade, v, w, h, d); break;
    case 'bench': bench(P, trade, v, w, h, d); break;
    case 'stock': stock(P, trade, v, w, h, d); break;
    case 'sacks': load(P, 'sacks', 0, 0, w, h, d); break;
    case 'load': load(P, P.of(HOLDS[trade]), 0, 0, w, h, d); break;
    case 'shelving': shelving(P, trade, w, h, d); break;
    default: return false;
  }
  return true;
}
