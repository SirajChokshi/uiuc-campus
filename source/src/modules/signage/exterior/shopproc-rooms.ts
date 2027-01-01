import { VARIANTS, type Scene } from '../style.ts';
import { linear, mixHex, type RGB } from '../util.ts';
import { SCENES } from './shopproc-code.ts';

export const PLAIN = 0, STOCK = 1, PANEL = 2, CLOTH = 3;
export const SOLID = 0, LEGS = 1, HUNG = 2, ROUND = 3, CHAIR = 4, STOOL = 5;

export interface Surf {
  c: string; alt?: string; mode?: number; glow?: number;
  pu?: number; pv?: number; fu?: number; fv?: number;
  v0?: number; v1?: number;
  vary?: number;
  x?: number;
  zone?: number; wall?: string;
}

export interface Piece {
  s: Surf;
  fx?: number; ox?: number;
  fw?: number; w?: number;
  pitch?: number; fill?: number;
  fz?: number; oz?: number; fd?: number; d: number;
  y0: number; y1: number;
  edge?: number;
  cut?: number;
  g?: number;
}

export interface Room {
  depth: number; lamps: number; day?: number; gloss?: number;
  floor: string; tile?: number; plank?: number;
  ceil: string; grid?: number;
  lamp: string;
  lights: [number, number, number, number];
  pool?: number;
  door?: boolean;
  back: Surf; backLow?: Surf; split?: number;
  side?: Surf; sideLow?: Surf; sideSplit?: number;
  pieces: Piece[];
}

const plain = (c: string, o: Partial<Surf> = {}): Surf => ({ c, mode: PLAIN, ...o });
const counter = (c: string, top = '#cfc8bc', pu = 0): Surf => ({ c, alt: top, mode: PLAIN, pu, x: 0.05 });
const stock = (c: string, alt: string, o: Partial<Surf> = {}): Surf => ({ c, alt, mode: STOCK, pu: 0.16, pv: 0.38, fu: 0.86, fv: 0.72, v0: 0.12, v1: 2.0, vary: 0.5, x: 1.2, ...o });
const panel = (c: string, alt: string, o: Partial<Surf> = {}): Surf => ({ c, alt, mode: PANEL, pu: 2.4, pv: 0, fu: 0.5, fv: 0.05, v0: 1.3, v1: 2.0, vary: 0.3, x: 0, ...o });
const menu = (c: string, alt = '#d8d2c4', glow = 0.5): Surf => panel(c, alt, { pu: 0.95, pv: 0.09, fu: 0.92, fv: 0.04, v0: 2.05, v1: 2.65, vary: 0.25, glow, zone: 2.4 });
const zoned = (s: Surf, wall: string, zone = 3.6): Surf => ({ ...s, zone, wall });
const frames = (c: string, alt: string, pu = 2.6): Surf => panel(c, mixHex(alt, '#6a625a', 0.5), { pu: pu * 1.2, fu: 0.26, fv: 0.035, v0: 1.4, v1: 2.0, vary: 0.6 });
const slats = (c: string, pu = 0.12): Surf => plain(c, { pu });
const bottles = (c: string, glow: number): Surf => stock(c, '#8a5a2c', { pu: 0.11, pv: 0.4, fu: 0.6, fv: 0.7, v0: 1.15, v1: 2.35, vary: 0.6, x: 1.5, glow });
const cooler = (c = '#2a2c2e'): Surf => stock(c, '#b9b3a6', { pu: 0.1, pv: 0.36, fu: 0.8, fv: 0.7, v0: 0.2, v1: 2.0, vary: 0.8, x: 0.75, glow: 0.7, wall: '#a8a49c' });
const books = (c: string, v1 = 2.1): Surf => stock(c, '#8e8274', { pu: 0.06, pv: 0.34, fu: 0.96, fv: 0.78, v0: 0.1, v1, vary: 0.85, x: 0.9 });
const clothes = (c: string, alt: string, v0 = 0.9, v1 = 1.9): Surf => ({ c, alt, mode: CLOTH, pu: 0.11, pv: 1.1, fu: 0.85, fv: 0.6, v0, v1, vary: 0.5, x: 2.0 });

const row = (s: Surf, pitch: number, w: number, o: Partial<Piece> & { d: number; y0: number; y1: number }): Piece => ({ s, pitch, w, edge: 0.5, fill: 1, ...o });
const span = (s: Surf, o: Partial<Piece> & { d: number; y0: number; y1: number }): Piece => ({ s, fw: 0.36, ...o });
const along = (s: Surf, right: boolean, w: number, o: Partial<Piece> & { y0: number; y1: number }): Piece => ({ s, fx: right ? 1 : 0, ox: right ? -w : w, w, fz: 0.55, fd: 0.32, d: 0, ...o });

const chair = (c: string, pitch: number, o: Partial<Piece>): Piece => row(plain(c), pitch, 0.22, { d: 0.22, y0: 0, y1: 0.9, cut: CHAIR, ...o });
function tables(top: string, seat: string, at: Partial<Piece>, g: number, pitch = 1.9, fill = 0.88): Piece[] {
  const o = { ...at, g, fill }, dz = (k: number) => (at.oz ?? 0) + k;
  return [
    row(plain(top), pitch, 0.42, { ...o, d: 0.36, y0: 0.71, y1: 0.76 }),
    row(plain('#2b2927'), pitch, 0.035, { ...o, d: 0.035, y0: 0, y1: 0.71 }),
    chair(seat, pitch, { ...o, ox: -0.1, oz: dz(-0.52) }),
    chair(seat, pitch, { ...o, ox: 0.12, oz: dz(0.52) }),
  ];
}
function booths(top: string, seat: string, at: Partial<Piece>, g: number): Piece[] {
  const o = { ...at, g, fill: 0.9, edge: 0.9 }, p = 2.6, c = mixHex(seat, '#4a4440', 0.4);
  return [
    row(plain(top), p, 0.36, { ...o, d: 0.55, y0: 0.71, y1: 0.77 }),
    row(plain('#2b2927'), p, 0.05, { ...o, d: 0.05, y0: 0, y1: 0.71 }),
    row(plain(c), p, 0.14, { ...o, ox: -0.8, d: 0.55, y0: 0, y1: 1.1 }),
    row(plain(c), p, 0.14, { ...o, ox: 0.8, d: 0.55, y0: 0, y1: 1.1 }),
  ];
}
const pendants = (c: string, at: Partial<Piece>, g: number, pitch = 1.9, fill = 0.88, y = 1.95, w = 0.14): Piece[] => [
  row(plain(mixHex(c, '#ffffff', 0.4), { glow: 1.3 }), pitch, w, { ...at, g, fill, d: w, y0: y, y1: y + w * 1.3, cut: ROUND }),
  row(plain('#1c1b1a'), pitch, 0.006, { ...at, g, fill, d: 0.006, y0: y + w * 1.2, y1: 20 }),
];
function bar(front: Surf, at: Partial<Piece>, o: Partial<Piece> = {}, top?: Surf): Piece[] {
  const out = [span(front, { ...at, d: 0.35, y0: 0, y1: 1.0, ...o })];
  if (top) out.push(row(top, 1.7, 0.28, { ...at, d: 0.2, y0: 1.0, y1: 1.32, fill: 0.6, edge: 1.6, g: 9 }));
  return out;
}
const display = (c: string, goods: string, at: Partial<Piece>, o: Partial<Piece> = {}): Piece[] => [
  span(counter(c), { ...at, d: 0.38, y0: 0, y1: 0.75, ...o }),
  span(stock('#5a5048', goods, { pu: 0.14, pv: 0.25, fu: 0.8, fv: 0.5, v0: 0.75, v1: 1.25, vary: 0.3, x: 1.0, glow: 0.45 }), { ...at, d: 0.34, y0: 0.75, y1: 1.25, ...o }),
];
const aisles = (s: Surf, pitch: number, h: number, fz = 0.58, fd = 0.24): Piece => row(s, pitch, 0.45, { fz, fd, d: 0, y0: 0, y1: h, edge: 1.2 });
const stools = (c: string, at: Partial<Piece>): Piece => row(plain(c), 0.75, 0.18, { ...at, d: 0.18, y0: 0, y1: 0.78, cut: STOOL, edge: 1.2, fill: 0.9 });

const WARM = '#ffc08a', SOFT = '#ffd6ae', NEUTRAL = '#ffe9d2', COOL = '#eef2ff';
const CANS: Room['lights'] = [2.2, 2.2, 0.09, 0.09], TROFFER: Room['lights'] = [2.4, 2.4, 0.3, 0.6], STRIP: Room['lights'] = [2.4, 3.0, 0.06, 1.1];
const near = { oz: 1.5 }, rear = { fz: 1, oz: -1.7 }, before = { fz: 1, oz: -2.35 };

type Make = (v: number) => Room;
const one = <T,>(v: number, a: T[]) => a[v % a.length];

const MAKE: Record<Scene, Make> = {
  dining: (v) => {
    const wall = one(v, ['#8c7a66', '#5d6a5e', '#a39480']), wood = one(v, ['#5a3d2a', '#4a3528', '#7a5a3e']), seat = one(v, ['#6b3a2c', '#3e3a36', '#7d6a4c']);
    return { depth: 11, lamps: 0.85, floor: '#5e4634', tile: 0.18, plank: 1, gloss: 0.25, ceil: '#4a423b', lamp: WARM, lights: CANS, pool: 0.8,
      back: frames(wall, '#6e5a48'), backLow: slats(wood, 0.3), split: 1.0,
      pieces: [...tables(wood, seat, near, 1), ...pendants('#ffd9a8', near, 1), ...booths(wood, seat, { fz: 0.5 }, 2), ...bar(counter(wood, '#3a3632', 0.6), rear)] };
  },
  spice: (v) => {
    const wall = one(v, ['#94745c', '#8a7c60']), wood = '#4e3424', seat = one(v, ['#6e2f26', '#3f5a52']);
    return { depth: 10, lamps: 0.9, floor: '#6a5444', tile: 0.4, gloss: 0.2, ceil: '#6a5a4a', lamp: WARM, lights: CANS, pool: 0.7,
      back: frames(wall, '#a07a40', 2.2), backLow: plain(wood, { pu: 0.8 }), split: 0.95,
      pieces: [...tables('#6a4a32', seat, near, 1), ...pendants('#ffc890', near, 1, 2.1, 0.85, 2.0, 0.17), ...booths('#6a4a32', seat, { fz: 0.52 }, 2), ...bar(counter(wood), rear)] };
  },
  asian: (v) => {
    const wall = one(v, ['#b3a48c', '#4a443e', '#9c8c74']), wood = one(v, ['#a07c56', '#6e4c32', '#8a6444']);
    return { depth: 10, lamps: 0.9, floor: '#4e4640', tile: 0.6, gloss: 0.3, ceil: '#3a3530', lamp: WARM, lights: CANS, pool: 0.8,
      back: zoned(slats(wood, 0.1), wall, 3), door: true, side: frames(wall, '#c8bca4', 2.4), sideLow: plain('#4a3a2c'), sideSplit: 0.9,
      pieces: [...tables(wood, '#3a302a', near, 1, 2.0), ...tables(wood, '#3a302a', { fz: 0.45, fx: 0.6 }, 2, 2.1, 0.7), ...pendants('#ffe0b0', near, 1, 2.0, 0.85, 2.05, 0.18), ...bar(counter(slats(wood).c, '#c8b090', 0.1), { fz: 1, oz: -2.0 }), stools('#3a302a', { fz: 1, oz: -2.7 })] };
  },
  grill: (v) => {
    const wall = one(v, ['#a89880', '#7c5a48', '#b0a898']), wood = one(v, ['#6a3e2a', '#3e302a', '#8a6a4a']), seat = one(v, ['#5e2e26', '#2f2c2a', '#6a5040']);
    return { depth: 11, lamps: 1.0, floor: '#7a6e62', tile: 0.5, gloss: 0.35, ceil: '#8a847a', grid: 0.6, lamp: SOFT, lights: [2.4, 2.4, 0.3, 0.3], pool: 0.5,
      back: menu(wall, '#3a3430', 0.35), backLow: plain('#8a8884'), split: 1.1, side: frames(wall, '#7a4a3a', 3), sideLow: plain(wood, { pu: 1.2 }), sideSplit: 1.0,
      pieces: [...booths('#7a5a40', seat, { oz: 2.6 }, 1), ...tables('#7a5a40', seat, { fz: 0.5 }, 2), ...bar(counter(wood, '#b8b0a4', 0.8), rear, {}, plain('#2a2a2a'))] };
  },
  cafe: (v) => {
    const wall = one(v, ['#b8ab98', '#6e5a4c', '#8e9488']), wood = one(v, ['#8a6444', '#5e4430', '#a08060']);
    return { depth: 10, lamps: 0.95, floor: one(v, ['#6e5440', '#6a6660', '#7a6450']), tile: v === 1 ? 1.2 : 0.16, plank: v === 1 ? 0 : 1, gloss: 0.3, ceil: '#3e3a36', lamp: WARM, lights: CANS, pool: 0.8,
      back: menu(wall, '#2e302e', 0.12), backLow: zoned(stock(wood, '#a89880', { pu: 0.12, pv: 0.36, fu: 0.7, v0: 1.1, v1: 1.85, vary: 0.35 }), wall), split: 1.95, side: frames(wall, '#8a7058', 2.8),
      pieces: [...tables(wood, '#3a3430', near, 1, 1.9), ...pendants('#ffd6a0', near, 1, 1.9, 0.85, 2.0, 0.12), ...tables(wood, '#3a3430', { fz: 0.45, fx: 0.62 }, 2, 2.0, 0.7), ...display(wood, '#a08060', { fz: 1, oz: -2.0 }, { fx: 0.4, fw: 0.16 }), span(counter(wood, '#d0c8bc', 0.15), { fx: 0.68, fw: 0.12, fz: 1, oz: -2.0, d: 0.38, y0: 0, y1: 1.0 }), { s: plain('#8a8a88'), fx: 0.68, w: 0.4, fz: 1, oz: -2.0, d: 0.25, y0: 1.0, y1: 1.45 }] };
  },
  fastfood: (v) => {
    const wall = one(v, ['#bdb6aa', '#a8a49c', '#c0b4a0']), seat = one(v, ['#8a3a30', '#4a5a6a', '#8a6a3a']);
    return { depth: 11, lamps: 1.15, floor: '#8a847a', tile: 0.45, gloss: 0.4, ceil: '#b0aca4', grid: 0.6, lamp: NEUTRAL, lights: TROFFER, pool: 0.35,
      back: menu(wall, '#cfc6b4', 0.6), backLow: plain('#9a9a98', { pu: 0.6 }), split: 1.9, side: frames(wall, seat, 3.2), sideLow: slats('#7a5c44'), sideSplit: 1.1,
      pieces: [...booths('#a89070', seat, { oz: 2.6 }, 1), ...tables('#a89070', '#4a4642', { fz: 0.5 }, 2), ...bar(counter('#6a5a4c', '#c8c4bc', 0.9), rear, {}, plain('#26282a'))] };
  },
  griddle: (v) => {
    const wall = one(v, ['#86685a', '#b0a898']), seat = one(v, ['#3a3634', '#7a3a2c']);
    return { depth: 11, lamps: 1.05, floor: '#6e6a64', tile: 1.0, gloss: 0.4, ceil: '#34322f', lamp: SOFT, lights: STRIP, pool: 0.5,
      back: menu('#3a3836', '#d8ccb8', 0.55), backLow: plain('#8e8e8c', { pu: 0.5 }), split: 1.9, side: frames(wall, '#3a3430', 3), sideLow: plain('#3a3634', { pu: 0.2 }), sideSplit: 1.0,
      pieces: [...tables('#8a6a4c', seat, near, 1, 2.0), ...pendants('#ffdcb0', near, 1, 2.0, 0.85, 2.1, 0.13), ...bar(counter('#5a4636', '#b0aca4', 0.12), { fz: 1, oz: -2.0 }, {}, plain('#2a2a2a')), ...booths('#8a6a4c', seat, { fz: 0.48 }, 2)] };
  },
  counter: (v) => {
    const wall = one(v, ['#c4bcae', '#a8b0a0', '#b8a48c']), wood = one(v, ['#a08060', '#7a6048', '#8a8a84']);
    return { depth: 10, lamps: 1.1, floor: '#7e7a72', tile: 0.8, gloss: 0.4, ceil: '#4a4844', lamp: SOFT, lights: STRIP, pool: 0.45,
      back: menu(wall, '#3a3c3a', 0.3), backLow: plain('#c8c4bc', { pu: 0.15 }), split: 1.9, side: frames(wall, '#7a8a6a', 3.4), sideLow: slats(wood), sideSplit: 1.0,
      pieces: [...tables(wood, '#3e3c3a', near, 1, 2.0), ...tables(wood, '#3e3c3a', { fz: 0.45, fx: 0.6 }, 2, 2.1, 0.7), ...pendants('#ffe2bc', near, 1, 2.0, 0.85, 2.1, 0.12), ...display(wood, '#8a8468', { fz: 1, oz: -2.2 }, { fw: 0.34 })] };
  },
  pizzeria: (v) => {
    const wall = one(v, ['#866456', '#b8ac98']), seat = one(v, ['#6a2e28', '#3e4a3a']);
    return { depth: 11, lamps: 1.0, floor: '#6e5e52', tile: 0.3, gloss: 0.3, ceil: '#4a4440', lamp: WARM, lights: CANS, pool: 0.6,
      back: menu(wall, '#d8ccb4', 0.45), backLow: plain('#a09c94', { pu: 0.4 }), split: 1.9, side: frames(wall, '#5a4a3a', 2.8), sideLow: plain('#5a3e2c', { pu: 0.6 }), sideSplit: 1.0,
      pieces: [...booths('#8a6a50', seat, { oz: 2.6 }, 1), ...pendants('#ffd6a0', { oz: 2.6 }, 1, 2.6, 0.9, 2.0).map((q) => ({ ...q, edge: 0.9 })), ...display('#6a4a36', '#c09050', { fz: 1, oz: -2.2 }, { fw: 0.34 }), span(plain('#8c8c8a'), { fx: 0.6, fw: 0.15, fz: 1, oz: -0.5, d: 0.45, y0: 0.6, y1: 1.7 })] };
  },
  bar: (v) => {
    const wall = one(v, ['#5a4034', '#2a2830', '#4a4440']), wood = one(v, ['#4a3020', '#26242a', '#3e2e26']), lamp = one(v, ['#ffa860', '#c8a0ff', '#ffb070']);
    return { depth: 12, lamps: one(v, [0.6, 0.4, 0.55]), day: one(v, [0.7, 0.45, 0.65]), floor: '#3e3028', tile: 0.16, plank: 1, gloss: 0.35, ceil: '#262220', lamp, lights: [2.4, 2.4, 0.06, 0.06], pool: 1,
      back: zoned(bottles('#2a201a', 0.8), wall, 4.5), backLow: plain(wood), split: 1.1, side: v === 1 ? plain(wall) : panel(wall, '#70767e', { pu: 4.5, fu: 0.24, fv: 0.04, v0: 1.95, v1: 2.55, glow: 0.3, vary: 0.6 }), sideLow: plain(wood, { pu: 0.5 }), sideSplit: 1.1,
      pieces: [span(counter(wood, '#6a4a34', 0.8), { ...rear, d: 0.35, y0: 0, y1: 1.08, fw: 0.38 }), stools('#2a2420', before), ...pendants(v === 1 ? '#d8c0ff' : '#ffc888', rear, 3, 1.8, 1, 2.05, 0.11),
        row(plain(wood), 2.4, 0.32, { oz: 1.6, d: 0.32, y0: 1.02, y1: 1.07, g: 1, fill: 0.75 }), row(plain('#1e1c1a'), 2.4, 0.04, { oz: 1.6, d: 0.04, y0: 0, y1: 1.02, g: 1, fill: 0.75 }),
        row(plain('#3a2c24'), 2.4, 0.18, { ox: -0.5, oz: 1.6, d: 0.18, y0: 0, y1: 0.78, g: 1, fill: 0.75, cut: STOOL }), row(plain('#3a2c24'), 2.4, 0.18, { ox: 0.5, oz: 1.5, d: 0.18, y0: 0, y1: 0.78, g: 1, fill: 0.75, cut: STOOL }), ...booths(wood, '#4a2a22', { fz: 0.45 }, 2)] };
  },
  bakery: (v) => {
    const wall = one(v, ['#c8bcae', '#c8b0a8']);
    return { depth: 9, lamps: 1.1, floor: '#8a8076', tile: 0.3, gloss: 0.35, ceil: '#b8b2a8', lamp: SOFT, lights: CANS, pool: 0.5,
      back: menu(wall, '#3a3634', 0.2), backLow: zoned(stock('#8a7058', '#b08858', { pu: 0.2, pv: 0.36, fv: 0.5, v0: 1.0, v1: 1.9, vary: 0.25 }), wall), split: 1.95, side: frames(wall, '#a08a70', 3),
      pieces: [...tables('#b0a090', '#5a5048', near, 1, 2.2, 0.7), ...tables('#b0a090', '#5a5048', { fz: 0.42, fx: 0.62 }, 2, 2.4, 0.6), ...pendants('#ffe4c0', near, 1, 2.2, 0.7, 2.05, 0.15), ...display('#a89880', '#c09860', { fz: 0.68 }, { fw: 0.36 })] };
  },
  boba: (v) => {
    const wall = one(v, ['#c8c0b4', '#b8c0b8', '#ccb8b4']), wood = '#b09878';
    return { depth: 9, lamps: 1.15, floor: '#9a948a', tile: 0.6, gloss: 0.4, ceil: '#c0bcb4', lamp: NEUTRAL, lights: CANS, pool: 0.4,
      back: menu(wall, '#e0d8cc', 0.55), backLow: zoned(stock('#a89880', '#b8a890', { pu: 0.14, pv: 0.4, fu: 0.7, v0: 1.1, v1: 1.9, vary: 0.4 }), wall), split: 1.95, side: frames(wall, one(v, ['#a08870', '#80988a', '#b08890']), 2.6),
      pieces: [...tables(wood, one(v, ['#8a7a68', '#6a7a70', '#a08080']), near, 1, 2.0, 0.75), ...pendants('#fff0dc', near, 1, 2.0, 0.75, 2.1, 0.16), ...tables(wood, '#6a625a', { fz: 0.45, fx: 0.62 }, 2, 2.2, 0.6), ...(v === 2 ? display('#b8a8a0', '#c8a8a0', { fz: 1, oz: -2.0 }) : bar(counter(wood, '#d8d4cc', 0.1), { fz: 1, oz: -2.0 }, {}, plain('#8a8a88')))] };
  },
  shelves: (v) => {
    const goods = stock('#8e8c88', one(v, ['#a8a49c', '#8a7a68']), { vary: v ? 0.8 : 0.55, wall: '#b0aca4' });
    return { depth: 13, lamps: 1.2, floor: '#a09c94', tile: 0.3, gloss: 0.45, ceil: '#b4b2ac', grid: 0.6, lamp: COOL, lights: TROFFER, pool: 0.3,
      back: cooler(), side: goods, sideLow: goods, split: 0,
      pieces: [aisles({ ...goods, v1: 1.5 }, 2.6, 1.5), span(counter('#6a6a68', '#b0aca4'), { fx: 0.2, fw: 0.1, oz: 2.0, d: 0.4, y0: 0, y1: 1.0 }), { s: plain('#26282a'), fx: 0.2, w: 0.2, oz: 2.0, d: 0.15, y0: 1.0, y1: 1.35 }] };
  },
  market: (v) => {
    const goods = stock('#7e7a74', one(v, ['#9a8a74', '#8e8a80']), { vary: 0.8, wall: '#a8a49c' });
    return { depth: 14, lamps: 1.15, floor: '#948e84', tile: 0.6, gloss: 0.45, ceil: '#5a5854', lamp: NEUTRAL, lights: STRIP, pool: 0.35,
      back: cooler(), side: goods,
      pieces: [row(stock('#6a5440', one(v, ['#7a8058', '#98705a']), { pu: 0.12, pv: 0.3, fu: 0.95, fv: 0.8, v0: 0.6, v1: 0.9, vary: 0.5, x: 0.6 }), 3.0, 0.8, { oz: 2.2, d: 0.6, y0: 0, y1: 0.9, edge: 1 }), aisles({ ...goods, v1: 1.7 }, 2.8, 1.7, 0.66, 0.2)] };
  },
  goods: (v) => {
    const wall = one(v, ['#a8a296', '#b8ac9c']), s = stock(one(v, ['#6e6a64', '#7a6048']), '#8a8070', { pu: v ? 0.22 : 0.14, pv: 0.42, fu: v ? 0.65 : 0.85, vary: 0.5 });
    return { depth: 11, lamps: 1.0, floor: one(v, ['#7a766e', '#7a6048']), tile: v ? 0.16 : 0.6, plank: v, gloss: 0.3, ceil: v ? '#4a4642' : '#a8a49c', grid: v ? 0 : 0.6, lamp: v ? SOFT : NEUTRAL, lights: v ? CANS : TROFFER, pool: 0.45,
      back: { ...s, v1: 2.2 }, side: s,
      pieces: [row(plain('#7a6048'), 2.8, 0.7, { oz: 2.2, d: 0.45, y0: 0, y1: 0.8, cut: LEGS, g: 1, edge: 1 }), row(stock('#5a4a3c', '#9a8a78', { pu: 0.25, pv: 0.3, fu: 0.6, v0: 0.8, v1: 1.1 }), 2.8, 0.55, { oz: 2.2, d: 0.3, y0: 0.8, y1: 1.05, g: 1, edge: 1, cut: HUNG }), aisles({ ...s, v1: 1.4 }, 3.0, 1.4, 0.62, 0.18)] };
  },
  books: (v) => {
    const wood = one(v, ['#6a4c36', '#8a7058']);
    return { depth: 11, lamps: 1.0, floor: '#6e5844', tile: 0.16, plank: 1, gloss: 0.25, ceil: '#a8a296', lamp: SOFT, lights: CANS, pool: 0.5,
      back: books(wood, 2.4), side: books(wood, 2.3),
      pieces: [row(plain(wood), 2.8, 0.75, { oz: 2.0, d: 0.5, y0: 0, y1: 0.8, cut: LEGS, g: 1, edge: 1 }), row(books(wood), 2.8, 0.6, { oz: 2.0, d: 0.35, y0: 0.8, y1: 0.95, g: 1, edge: 1 }), aisles(books(wood, 1.6), 2.6, 1.6, 0.62, 0.2)] };
  },
  apparel: (v) => {
    const wall = one(v, ['#c4beb4', '#a8a8a8']), alt = one(v, ['#9a8c80', '#6a7088']);
    const rack = (at: Partial<Piece>, g: number): Piece[] => [
      row(plain(alt), 2.3, 0.65, { ...at, g, d: 0.25, y0: 0.8, y1: 1.45, cut: HUNG, edge: 0.9, fill: 0.85 }),
      row(plain('#3a3a3a'), 2.3, 0.7, { ...at, g, d: 0.02, y0: 0, y1: 1.5, cut: LEGS, edge: 0.9, fill: 0.85 }),
    ];
    return { depth: 12, lamps: 1.15, floor: one(v, ['#9a8670', '#8a8884']), tile: v ? 0.8 : 0.18, plank: v ? 0 : 1, gloss: 0.35, ceil: v ? '#3e3e40' : '#bcb8b0', lamp: NEUTRAL, lights: v ? STRIP : CANS, pool: 0.6,
      back: clothes(wall, alt, 0.5, 2.6), side: clothes(wall, alt, 0.8, 1.9),
      pieces: [row(plain('#a89880'), 3.2, 0.7, { oz: 1.8, d: 0.45, y0: 0, y1: 0.8, cut: LEGS, g: 1, edge: 1 }), row(stock('#6a645e', alt, { pu: 0.4, pv: 0.2, fu: 0.8, fv: 0.9, v0: 0.8, v1: 1.0 }), 3.2, 0.6, { oz: 1.8, d: 0.35, y0: 0.8, y1: 0.98, g: 1, edge: 1 }), ...rack({ fz: 0.42 }, 2), ...rack({ fz: 0.62, fx: 0.6 }, 3), ...rack({ fz: 0.8 }, 4)] };
  },
  tech: (v) => {
    const wall = one(v, ['#c8c8c6', '#b4b8bc']);
    const screens = panel(wall, '#8a96a6', { pu: 2.4, fu: 0.45, fv: 0.03, v0: 1.3, v1: 1.95, glow: 0.4, vary: 0.3 });
    const desk = (at: Partial<Piece>, g: number): Piece[] => [
      row(plain('#b8a080'), 3.0, 0.5, { ...at, g, d: 1.0, y0: 0, y1: 0.9, cut: LEGS, edge: 1.2 }),
      row(plain('#3a3e46', { glow: 0.2 }), 3.0, 0.16, { ...at, g, d: 0.02, y0: 0.9, y1: 1.12, edge: 1.2 }),
    ];
    return { depth: 11, lamps: 1.2, floor: '#a4a29e', tile: 0.8, gloss: 0.5, ceil: '#c4c4c2', lamp: COOL, lights: STRIP, pool: 0.35,
      back: screens, backLow: stock('#b0b0ae', '#8a8c90', { pu: 0.2, pv: 0.3, fu: 0.6, v0: 0.5, v1: 1.1, vary: 0.3 }), split: 1.2,
      pieces: [...desk({ fz: 0.35 }, 1), ...desk({ fz: 0.65, ox: 1.5 }, 2), span(counter('#8a8a8a', '#d0d0cc'), { ...rear, fw: 0.25, d: 0.35, y0: 0, y1: 1 })] };
  },
  salon: (v) => {
    const wall = one(v, ['#c0b6ac', '#a8aaa4']), seat = one(v, ['#3a3634', '#8a7a70']);
    const mirrors = panel(wall, '#8e9498', { pu: 1.8, fu: 0.45, fv: 0.05, v0: 1.0, v1: 2.1, glow: 0.25, vary: 0.1, x: v ? 0.4 : 0 });
    return { depth: 10, lamps: 1.1, floor: '#8a7a68', tile: 0.18, plank: 1, gloss: 0.4, ceil: '#bcb8b0', lamp: NEUTRAL, lights: CANS, pool: 0.5,
      back: zoned(stock('#8a8078', '#a89a90', { pu: 0.1, pv: 0.36, fu: 0.6, v0: 1.0, v1: 2.1, vary: 0.35 }), wall, 1.8), door: true, backLow: plain('#d0ccc4', { pu: 0.6 }), split: 0.95, side: mirrors,
      pieces: [span(counter('#b8b0a4', '#e0dcd4', 0.1), { fx: 0.72, fw: 0.14, oz: 2.6, d: 0.35, y0: 0, y1: 1.05 }), row(plain(seat), 1.8, 0.28, { fz: 0.5, ox: 0.9, d: 0.28, y0: 0, y1: 1.1, cut: CHAIR, g: 3, edge: 1.2 }),
        row(plain(seat), 1.8, 0.28, { fz: 0.75, d: 0.28, y0: 0, y1: 1.1, cut: CHAIR, g: 2, edge: 1.2 }), ...pendants('#fff0dc', { oz: 2.6 }, 5, 2.4, 1, 2.15, 0.13)] };
  },
  barber: (v) => {
    const wall = one(v, ['#6e6a62', '#4a4644']), seat = one(v, ['#5a2a24', '#2a2a2a']);
    return { depth: 10, lamps: 0.95, floor: one(v, ['#6a6660', '#4e4a46']), tile: 0.3, gloss: 0.4, ceil: '#3a3836', lamp: SOFT, lights: CANS, pool: 0.6,
      back: v ? frames(wall, '#a09888', 1.2) : panel(wall, '#7a8084', { pu: 1.8, fu: 0.45, v0: 1.1, v1: 2.1, glow: 0.2, vary: 0.1 }), backLow: plain('#4a3a2e', { pu: 0.5 }), split: 1.0,
      pieces: [row(plain(seat), 1.8, 0.3, { fz: 0.6, d: 0.3, y0: 0, y1: 1.2, cut: CHAIR, g: 2, edge: 1 }), row(plain(seat), 1.8, 0.3, { fz: 0.82, d: 0.3, y0: 0, y1: 1.2, cut: CHAIR, g: 4, edge: 1 }), span(counter('#4a3a2e', '#8a847a', 0.6), { fx: 0.75, fw: 0.12, oz: 2.4, d: 0.35, y0: 0, y1: 1.05 }), along(plain('#3e3630'), false, 0.3, { fz: 0.3, fd: 0.12, y0: 0, y1: 0.8 }), ...pendants('#ffdcb0', { fz: 0.6 }, 2, 1.8, 1, 2.1, 0.13)] };
  },
  office: (v) => {
    const wall = one(v, ['#b8b6b0', '#b4aea4']);
    const desks = (at: Partial<Piece>, g: number): Piece[] => [
      row(plain('#a89880'), 2.6, 0.75, { ...at, g, d: 0.4, y0: 0, y1: 0.75, cut: LEGS, edge: 0.8, fill: 0.85 }),
      row(plain('#2a2c30', { glow: 0.12 }), 2.6, 0.28, { ...at, oz: (at.oz ?? 0) + 0.2, g, d: 0.03, y0: 0.85, y1: 1.2, edge: 0.8, fill: 0.85 }),
      chair('#34363a', 2.6, { ...at, oz: (at.oz ?? 0) - 0.6, g, w: 0.25, y1: 1.05, edge: 0.8, fill: 0.85 }),
    ];
    return { depth: 11, lamps: 1.05, floor: '#6e6e6c', tile: 0.5, gloss: 0.1, ceil: '#b8b8b4', grid: 0.6, lamp: COOL, lights: TROFFER, pool: 0.35,
      back: panel(wall, '#7e868c', { pu: 3.6, fu: 0.28, fv: 0.06, v0: 0, v1: 2.15, vary: 0.2 }), side: frames(wall, '#7a848c', 3.6),
      pieces: [span(counter(one(v, ['#8a8074', '#7a8088']), '#d0ccc4'), { fx: 0.65, fw: 0.18, oz: 3.2, d: 0.4, y0: 0, y1: 1.08 }), ...desks({ fz: 0.58 }, 1), ...desks({ fz: 0.82, ox: 1.3 }, 2), row(plain('#7a7e84'), 2.6, 0.8, { fz: 0.7, d: 0.04, y0: 0, y1: 1.25, edge: 0.8, fill: 0.6, g: 3 })] };
  },
  lobby: () => ({ depth: 10, lamps: 0.95, floor: '#8e867a', tile: 0.8, gloss: 0.55, ceil: '#b0aaa0', lamp: SOFT, lights: CANS, pool: 0.6,
    back: zoned(slats('#7a6048', 0.14), '#a8a092', 2.6), door: true, side: frames('#a8a092', '#6e6458', 3.5), sideLow: plain('#6a5a4c', { pu: 1.2 }), sideSplit: 0.9,
    pieces: [span(counter('#5a4a3e', '#d0c8bc', 0.9), { fx: 0.6, fw: 0.18, fz: 0.75, d: 0.4, y0: 0, y1: 1.08 }), row(plain('#6e665c'), 4.5, 0.9, { fx: 0.4, fz: 0.42, d: 0.4, y0: 0.1, y1: 0.45, g: 1, edge: 0.8 }), row(plain('#6e665c'), 4.5, 0.9, { fx: 0.4, fz: 0.42, oz: 0.35, d: 0.1, y0: 0.45, y1: 0.85, g: 1, edge: 0.8 }), row(plain('#4a3a2e'), 4.5, 0.5, { fx: 0.4, fz: 0.42, oz: -1.1, d: 0.3, y0: 0, y1: 0.42, g: 1, edge: 0.8, cut: LEGS }), ...pendants('#ffe0b8', { fx: 0.4, fz: 0.42 }, 1, 4.5, 1, 2.3, 0.25).map((q) => ({ ...q, edge: 0.8 }))] }),
  gym: (v) => {
    const wall = one(v, ['#8a8c8e', '#6e6a66']);
    return { depth: 13, lamps: 1.05, floor: '#3e3e40', tile: 1.0, gloss: 0.15, ceil: '#3a3a3c', lamp: COOL, lights: STRIP, pool: 0.4,
      back: panel(wall, '#80888c', { pu: 3, fu: 0.9, fv: 0.03, v0: 0.4, v1: 2.3, glow: 0.12, vary: 0.05 }), side: frames(wall, one(v, ['#8a4a3a', '#4a5a70']), 4),
      pieces: [row(plain('#2a2a2c'), 1.5, 0.4, { oz: 2.4, d: 0.9, y0: 0, y1: 0.22, g: 1 }), row(plain('#2e2e30'), 1.5, 0.35, { oz: 1.7, d: 0.06, y0: 0.2, y1: 1.35, g: 1, cut: LEGS }), row(plain('#2a2a2c'), 1.5, 0.4, { fz: 0.55, d: 0.9, y0: 0, y1: 0.22, g: 2 }), row(plain('#2e2e30'), 1.5, 0.35, { fz: 0.55, oz: -0.7, d: 0.06, y0: 0.2, y1: 1.35, g: 2, cut: LEGS }), row(plain('#4a4a4c'), 3.0, 0.25, { fz: 0.82, d: 0.3, y0: 0, y1: 1.6, g: 3, fill: 0.8 })] };
  },
  laundry: () => {
    const wash = panel('#c8c8c4', '#3a3e42', { pu: 0.75, fu: 0.6, fv: 0.06, v0: 0.25, v1: 0.7, vary: 0.05, x: 0.5 });
    const dry = panel('#b8b8b4', '#3a3e42', { pu: 0.8, fu: 0.6, fv: 0.06, v0: 1.15, v1: 1.63, vary: 0.05, x: 0.5 });
    return { depth: 10, lamps: 1.15, floor: '#a09c94', tile: 0.3, gloss: 0.4, ceil: '#b8b8b4', grid: 0.6, lamp: COOL, lights: TROFFER, pool: 0.3,
      back: dry, backLow: { ...dry, v0: 0.3, v1: 0.78 }, split: 1.0, side: plain('#b0b8bc'), sideLow: wash, sideSplit: 1.0,
      pieces: [row(wash, 3.4, 0.4, { fz: 0.55, fd: 0.2, d: 0, y0: 0, y1: 0.95, edge: 1.2 }), row(plain('#b8b4ac'), 3.4, 0.45, { oz: 2.0, d: 0.8, y0: 0, y1: 0.9, cut: LEGS, ox: 1.7, edge: 1 })] };
  },
  flowers: () => ({ depth: 9, lamps: 1.05, floor: '#7e766a', tile: 0.4, gloss: 0.3, ceil: '#a8a498', lamp: SOFT, lights: CANS, pool: 0.5,
    back: stock('#3a3e3a', '#6e7e58', { pu: 0.22, pv: 0.55, fu: 0.75, fv: 0.65, v0: 0.2, v1: 2.1, vary: 0.7, x: 0.9, glow: 0.35 }), side: stock('#a8a090', '#66744f', { pu: 0.3, pv: 0.6, fu: 0.7, fv: 0.6, v0: 0.5, v1: 2.2, vary: 0.4 }),
    pieces: [row(plain('#8a7058'), 2.6, 0.7, { oz: 1.8, d: 0.45, y0: 0, y1: 0.75, cut: LEGS, g: 1 }), row(plain('#62704c'), 2.6, 0.65, { oz: 1.8, d: 0.4, y0: 0.75, y1: 1.2, cut: HUNG, g: 1 }), row(plain('#8a7058'), 2.6, 0.7, { fz: 0.6, ox: 1.3, d: 0.45, y0: 0, y1: 0.8, cut: LEGS, g: 2 }), row(plain('#7a6a50'), 2.6, 0.65, { fz: 0.6, ox: 1.3, d: 0.4, y0: 0.8, y1: 1.25, cut: HUNG, g: 2 })] }),
  garage: (v) => MAKE.office(v),
};

export function allRooms(): Room[] {
  return SCENES.flatMap((s) => Array.from({ length: VARIANTS[s] }, (_, v) => MAKE[s](v)));
}

