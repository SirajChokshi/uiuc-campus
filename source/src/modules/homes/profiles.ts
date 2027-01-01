import type { Building, Home } from '../../core/data.ts';
import type { HomeExtras, HomeStyle } from './api.ts';
import { Placer, type Palette, type Plan, type Profile } from './plan.ts';

const T = 0.06;
const X = (model: string, o: object = {}) => ({ model, ...o });


const healeyPal: Palette = {
  wall: '#dcd9d2', accent: '#a5684c', floor: '#b0a596', trim: '#f0eee8', ceiling: '#ecebe6',
  wood: '#4a3a30', wood2: '#a07a55', fabric: '#94553a', fabric2: '#d6a441', bedding: '#8d9196', bedding2: '#c4743a',
  metal: '#6b6f73', cabinet: '#e8e5de', counter: '#cfcac0', lamp: '#ffd2a0', curtain: '#a9adb0', rug: ['#7a3a30', '#cdbb98', '#3c4c60', '#b07a45'],
};

function healey(W: number, D: number, o: Partial<Palette> = {}): Plan {
  const pal = { ...healeyPal, ...o }, p = new Placer(W, D);
  const bx = Math.max(3.7, W * 0.4);
  const bz = D - 2.5;
  const door = W - 1.0;
  const lx = bx + T, lw = W - lx;

  const bedZ = 1.75;
  p.on('w', bedZ, 'bed', 1.45, 2.05, 0.6, { act: 'sleep', use: [2.55, bedZ] });
  p.on('w', bedZ - 1.05, 'nightstand', 0.45, 0.4, 0.58);
  p.on('w', bedZ + 1.05, 'nightstand', 0.45, 0.4, 0.58, { v: 1 });
  p.put('rug', 1.7, bedZ, 'e', 2.6, 2.0, 0.01, { v: 0 });
  p.on('w', bedZ, 'art', 1.1, 0.04, 0.7, { y: 1.35, v: 0 });
  p.put('prop', bx - 1.65, 0.3, 's', 0.36, 0.32, 0.5, X('backpack', { solid: false }));
  p.on('n', bx - 0.75, 'desk', 1.25, 0.62, 0.75, { act: 'desk', use: [bx - 0.75, 1.45] });
  p.put('chair', bx - 0.75, 0.95, 'n', 0.5, 0.5, 0.9, { solid: false });
  p.on('e', 2.3, 'wardrobe', 1.2, 0.6, 2.05, { line: bx - T, act: 'wardrobe' });
  p.on('s', 0.75, 'dresser', 1.1, 0.5, 0.85, { line: bz - T });
  p.on('s', 0.75, 'mirror', 0.7, 0.04, 0.9, { line: bz - T, y: 1.25 });
  p.put('laundry', 1.6, bz - 0.4, 'n', 0.42, 0.42, 0.55);
  p.on('w', bz - 1.2, 'guitar', 0.4, 0.3, 1.05);
  p.put('clothes', 2.5, bedZ + 1.2, 'e', 0.6, 0.5, 0.08);
  p.on('e', 1.0, 'poster', 0.6, 0.02, 0.85, { line: bx - T, y: 1.3, v: 1 });
  p.on('w', bedZ, 'stringlights', 3.0, 0.05, 0.3, { y: 2.35 });

  p.on('w', bz + 1.25, 'tub', 1.6, 0.78, 0.55, { act: 'shower' });
  p.on('s', bx - 0.45, 'toilet', 0.45, 0.7, 0.8);
  p.on('s', bx - 1.3, 'vanity', 0.7, 0.5, 0.85);
  p.on('n', 1.4, 'washer', 0.65, 0.65, 1.8, { line: bz + T });
  p.on('s', 1.5, 'prop', 0.67, 0.14, 0.63, X('towel_rack', { y: 0.7, off: 0.005 }));

  const cx = lx + lw / 2;
  p.on('w', 1.7, 'sofa', 2.1, 0.92, 0.85, { line: lx, act: 'sit', use: [lx + 0.9, 3.2] });
  p.on('w', 1.7, 'art', 1.5, 0.04, 0.8, { line: lx, y: 1.3, v: 1 });
  p.put('rug', cx + 0.1, 1.75, 'e', 2.8, Math.min(2.6, lw - 1.6), 0.01, { v: 1 });
  p.put('coffee', lx + 1.75, 1.7, 'e', 1.1, 0.58, 0.44);
  p.on('e', 1.95, 'tvstand', 1.6, 0.45, 0.55, { act: 'tv' });
  p.on('e', 3.5, 'records', 0.9, 0.42, 0.75, { act: 'music' });
  p.put('floorlamp', lx + 0.35, 0.35, 's', 0.4, 0.4, 1.6);
  p.on('w', D - 1.15, 'prop', 0.37, 0.34, 0.65, X('waste', { line: lx }));
  p.put('plant', W - 0.4, 0.4, 's', 0.55, 0.55, 1.5, { act: 'plant' });
  p.put('armchair', cx + 0.2, 3.25, 'n', 0.8, 0.8, 0.85);
  p.on('e', 4.8, 'roomdoor', 0.85, 0.06, 2.05, { solid: false, act: 'knock', v: 0 });
  p.on('e', 6.0, 'roomdoor', 0.85, 0.06, 2.05, { solid: false, act: 'knock', v: 1 });
  p.put('ceilingfan', cx, 2.0, 's', 1.2, 1.2, 0.4, { y: 2.4, solid: false });

  const kw = Math.min(2.6, door - 1.65 - lx - 0.85);
  p.on('s', lx + 0.42, 'fridge', 0.78, 0.72, 1.85, { act: 'fridge', v: 1 });
  p.on('s', lx + 0.85 + kw / 2, 'kitchen', kw, 0.64, 0.92, { act: 'cook', v: 1, use: [lx + 0.85 + kw * 0.35, D - 1.1] });
  p.put('dining', lx + 1.5, D - 2.75, 's', 1.2, 0.8, 0.76);
  p.put('dchair', lx + 1.5, D - 3.35, 's', 0.45, 0.45, 0.9, { solid: false });
  p.put('dchair', lx + 0.7, D - 2.75, 'e', 0.45, 0.45, 0.9, { solid: false });
  p.put('pendant', lx + 1.5, D - 2.75, 's', 0.4, 0.4, 0.6, { y: 2.2, solid: false });

  p.on('s', door - 1.05, 'keyrack', 0.8, 0.3, 0.9, { act: 'travel' });
  p.put('mat', door, D - 0.45, 'n', 1.0, 0.6, 0.01);
  p.put('shoes', W - 0.6, D - 1.3, 'n', 0.5, 0.35, 0.12);
  p.on('s', door + 0.72, 'switch', 0.08, 0.02, 0.12, { y: 1.15, act: 'lights', use: [door + 0.6, D - 0.5] });
  p.on('w', 3.3, 'clock', 0.35, 0.05, 0.35, { line: lx, y: 1.9 });

  return {
    style: 'healey', w: W, d: D, h: 2.8, pal, wall: 'paint', accent: ['n'], accentKind: 'paint',
    zones: [
      { x0: 0, z0: 0, x1: bx, z1: bz, floor: 'plank', name: 'Bedroom' },
      { x0: 0, z0: bz, x1: bx, z1: D, floor: 'tile', name: 'Bathroom', light: 0.9 },
      { x0: bx, z0: 0, x1: W, z1: D - 2.0, floor: 'plank', name: 'Living room' },
      { x0: bx, z0: D - 2.0, x1: W, z1: D, floor: 'tile', name: 'Kitchen' },
    ],
    walls: [
      { x0: bx, z0: 0, x1: bx, z1: D, gaps: [[bz - 1.25, bz - 0.25]] },
      { x0: 0, z0: bz, x1: bx, z1: bz, gaps: [[bx - 1.3, bx - 0.35]] },
    ],
    wins: [
      { side: 'n', at: 1.3, w: 1.1, sill: 0.85, top: 2.3, kind: 'sash' },
      { side: 'n', at: cx - 1.05, w: 1.1, sill: 0.9, top: 2.2, kind: 'sash' },
      { side: 'n', at: cx + 1.05, w: 1.1, sill: 0.9, top: 2.2, kind: 'sash' },
    ],
    door, spawn: [door - 0.5, D - 2.0], items: p.items,
  };
}


const westonPal: Palette = {
  wall: '#dcd2ba', accent: '#dcd2ba', floor: '#6a4434', trim: '#3b3633', ceiling: '#eceae4',
  wood: '#a8713f', wood2: '#96643a', fabric: '#e84a27', fabric2: '#2a2c30', bedding: '#1f3a68', bedding2: '#e8742c',
  metal: '#1f2022', cabinet: '#a8713f', counter: '#cfc6b4', lamp: '#ffe0a8', curtain: '#e8e6e0', rug: ['#2c3e5c', '#c8643a', '#d8d2c4', '#5d6d7e'],
};

function weston(W: number, D: number, o: Partial<Palette> = {}): Plan {
  const pal = { ...westonPal, ...o }, p = new Placer(W, D);
  const door = W / 2, cw = (W - 1.3) / 2, cd = 0.75, desk = 0.95, bed = D - cd - 1.8;
  p.on('w', desk, 'desk', 1.07, 0.61, 0.76, { act: 'desk', v: 1, use: [1.25, desk] });
  p.put('chair', 0.85, desk, 'w', 0.5, 0.5, 0.85, { solid: false });
  const mid = (desk + 0.54 + bed - 1.05) / 2;
  p.on('w', mid, 'bookshelf', 0.76, 0.31, 0.91, X('bookshelf'));
  p.on('e', mid, 'bookshelf', 0.76, 0.31, 0.91, X('bookshelf', { v: 1 }));
  p.on('e', desk, 'desk', 1.07, 0.61, 0.76, { v: 4, act: 'music', use: [W - 1.25, desk] });
  p.put('chair', W - 0.85, desk, 'e', 0.5, 0.5, 0.85, { solid: false });
  p.on('n', W / 2, 'hvac', 1.1, 0.25, 0.7);
  p.put('microfridge', W / 2, 0.62, 's', 0.52, 0.52, 1.25, { act: 'fridge' });

  p.on('w', bed, 'twin', 2.1, 1.04, 0.97, { act: 'sleep', v: 0 });
  p.on('e', bed, 'twin', 2.1, 1.04, 0.97, { v: 1 });
  p.on('w', bed, 'banner', 1.3, 0.02, 0.7, { y: 1.45 });
  p.on('w', mid, 'poster', 0.55, 0.02, 0.78, X('poster', { y: 1.35, v: 0 }));
  p.on('e', bed, 'poster', 0.55, 0.02, 0.78, { y: 1.4, v: 1 });
  p.on('w', bed, 'stringlights', 2.4, 0.05, 0.3, { y: 2.2 });
  p.put('rug', W / 2, bed, 's', W - 2.3, 1.9, 0.01, { v: 2 });

  p.put('wardrobe', cw / 2, D - cd / 2, 'n', cw - 0.02, cd - 0.02, 2.45, { act: 'wardrobe', v: 1 });
  p.put('wardrobe', W - cw / 2, D - cd / 2, 'n', cw - 0.02, cd - 0.02, 2.45, { v: 1 });
  p.put('keyrack', cw + 0.07, D - 0.4, 'e', 0.5, 0.1, 0.45, { y: 1.3, act: 'travel', v: 1, solid: false, use: [door - 0.3, D - 0.9] });
  p.put('switch', W - cw - 0.03, D - 0.3, 'w', 0.08, 0.02, 0.12, { y: 1.15, act: 'lights', use: [door + 0.3, D - 0.9] });
  return {
    style: 'weston', w: W, d: D, h: 2.55, pal, wall: 'block', accent: [], accentKind: 'block',
    zones: [{ x0: 0, z0: 0, x1: W, z1: D, floor: 'vinyl', name: 'Room' }],
    walls: [],
    wins: [{ side: 'n', at: W / 2, w: W - 0.6, sill: 0.85, top: 2.35, kind: 'slider' }],
    door, spawn: [door, bed], items: p.items,
  };
}


const johnPal: Palette = {
  wall: '#d3d2cc', accent: '#3d4f5c', floor: '#a39482', trim: '#f2f2f0', ceiling: '#eeeeec',
  wood: '#4a403a', wood2: '#b89c78', fabric: '#4f5b67', fabric2: '#2f8a85', bedding: '#e4e1da', bedding2: '#2f6c75',
  metal: '#3a3d41', cabinet: '#4a5660', counter: '#dcd9d2', lamp: '#ffd6a5', curtain: '#8d959b', rug: ['#bdb7ac', '#3a4248', '#2f8a85', '#d98c4a'],
};

function john(W: number, D: number, o: Partial<Palette> = {}): Plan {
  const pal = { ...johnPal, ...o }, p = new Placer(W, D);
  const lx = 3.3, bx = W - 3.6, bz = 5.0, wz = D - 3.0;
  const cx = (lx + bx) / 2, door = lx + 0.85;

  p.on('w', 1.3, 'bed', 1.4, 2.0, 0.6, { v: 0 });
  p.on('w', 0.32, 'nightstand', 0.4, 0.38, 0.55, { v: 1 });
  p.on('w', 2.8, 'desk', 1.1, 0.58, 0.75, { v: 2 });
  p.put('chair', 0.95, 2.8, 'w', 0.5, 0.5, 0.9, { solid: false });
  p.on('s', 0.8, 'wardrobe', 1.2, 0.6, 2.1, { line: wz - T, v: 2 });
  p.on('w', 1.3, 'poster', 0.6, 0.02, 0.85, { y: 1.4, v: 2 });
  p.on('n', 2.0, 'washer', 0.65, 0.65, 1.8, { line: wz + T });
  p.on('w', wz + 0.95, 'tub', 1.7, 0.78, 0.55, { act: 'shower' });
  p.on('s', 0.6, 'toilet', 0.45, 0.7, 0.8);
  p.on('s', 1.8, 'vanity', 0.8, 0.5, 0.85, { v: 0 });
  p.on('s', 2.7, 'prop', 0.67, 0.14, 0.63, X('towel_rack', { y: 0.7, off: 0.005 }));

  p.put('rug', cx, 1.9, 'e', 2.7, 2.3, 0.01, { v: 3 });
  p.on('w', 1.75, 'sectional', 2.4, 0.92, 0.82, { line: lx + T, act: 'sit', use: [lx + 1.3, 3.25] });
  p.put('coffee', lx + 1.85, 1.75, 'e', 0.9, 0.9, 0.4, { v: 1 });
  p.on('e', 1.75, 'tvwall', 1.9, 0.4, 0.5, { line: bx - T, act: 'tv' });
  p.on('w', 1.75, 'art', 1.6, 0.04, 0.8, { line: lx + T, y: 1.3, v: 2 });
  p.put('floorlamp', lx + 0.35, 0.3, 's', 0.36, 0.36, 1.7, { v: 1 });
  p.put('plant', bx - 0.4, 0.4, 's', 0.5, 0.5, 1.6, { v: 1, act: 'plant' });

  p.on('s', bx - 0.5, 'fridge', 0.78, 0.72, 1.9, { act: 'fridge', v: 1 });
  p.on('s', bx - 1.95, 'kitchen', 2.0, 0.64, 0.92, { act: 'cook', v: 1 });
  p.put('dining', cx + 0.6, 5.3, 'e', 1.2, 0.8, 0.76);
  p.put('dchair', cx, 5.3, 'e', 0.45, 0.45, 0.9, { solid: false });
  p.put('dchair', cx + 1.22, 5.3, 'w', 0.45, 0.45, 0.9, { solid: false });
  p.put('pendant', cx + 0.6, 5.3, 's', 0.3, 0.3, 0.7, { y: 1.95, solid: false, v: 1 });
  p.on('w', 4.95, 'keyrack', 0.9, 0.3, 0.9, { line: lx + T, act: 'travel', v: 2 });
  p.put('mat', door, D - 0.45, 'n', 1.0, 0.6, 0.01, { v: 1 });
  p.on('s', door + 0.75, 'switch', 0.08, 0.02, 0.12, { y: 1.15, act: 'lights', use: [door + 0.7, D - 0.8] });

  const bedZ = 1.9;
  p.on('e', bedZ, 'bed', 1.55, 2.05, 0.62, { act: 'sleep', v: 1, use: [W - 2.5, bedZ] });
  p.on('e', bedZ - 1.08, 'nightstand', 0.45, 0.4, 0.55, { v: 2 });
  p.on('e', bedZ + 1.08, 'nightstand', 0.45, 0.4, 0.55, { v: 1 });
  p.on('e', bedZ, 'art', 1.4, 0.04, 0.6, { y: 1.45, v: 3 });
  p.put('rug', W - 1.6, bedZ, 'w', 2.6, 2.0, 0.01, { v: 3 });
  p.on('w', 1.3, 'desk', 1.2, 0.6, 0.75, { line: bx + T, act: 'desk', v: 0, use: [bx + 1.15, 2.3] });
  p.put('chair', bx + 1.0, 1.3, 'w', 0.55, 0.55, 1.0, { solid: false, v: 1 });
  p.on('s', W - 0.75, 'wardrobe', 1.3, 0.6, 2.2, { line: bz - T, act: 'wardrobe', v: 2, use: [W - 0.9, bz - 1.15] });
  p.on('w', 2.75, 'dresser', 0.9, 0.48, 0.8, { line: bx + T, v: 2 });
  p.on('e', bz + 0.8, 'speaker', 0.9, 0.4, 0.7, { act: 'music' });
  p.put('yogamat', bx + 1.4, D - 0.7, 's', 1.7, 0.62, 0.01, { act: 'workout', use: [bx + 1.4, D - 0.7] });
  p.on('n', bx + 1.4, 'bookshelf', 1.2, 0.35, 1.2, { line: bz + T });
  p.put('beanbag', W - 0.5, D - 0.6, 'w', 0.95, 0.9, 0.7, X('beanbag'));
  p.on('e', D - 1.05, 'prop', 0.37, 0.34, 0.65, X('waste', { line: bx - T }));

  return {
    style: 'john', w: W, d: D, h: 2.6, pal, wall: 'paint', accent: ['e'], accentKind: 'paint',
    zones: [
      { x0: lx, z0: 0, x1: bx, z1: 4.4, floor: 'plank', name: 'Living room' },
      { x0: lx, z0: 4.4, x1: bx, z1: D, floor: 'plank', name: 'Kitchen' },
      { x0: 0, z0: 0, x1: lx, z1: wz, floor: 'plank', name: 'Bedroom 2' },
      { x0: 0, z0: wz, x1: lx, z1: D, floor: 'tile', name: 'Bathroom', light: 0.9 },
      { x0: bx, z0: 0, x1: W, z1: bz, floor: 'plank', name: 'Bedroom' },
      { x0: bx, z0: bz, x1: W, z1: D, floor: 'plank', name: 'Nook' },
    ],
    walls: [
      { x0: lx, z0: 0, x1: lx, z1: D, gaps: [[3.2, 4.2], [wz + 0.9, wz + 1.9]] },
      { x0: 0, z0: wz, x1: lx, z1: wz },
      { x0: bx, z0: 0, x1: bx, z1: D, gaps: [[3.6, 4.6], [bz + 0.6, bz + 1.7]] },
      { x0: bx, z0: bz, x1: W, z1: bz },
    ],
    wins: [
      { side: 'n', at: lx / 2 + 0.3, w: 1.4, sill: 0.85, top: 2.2, kind: 'slider' },
      { side: 'n', at: cx, w: 2.4, sill: 0.05, top: 2.2, kind: 'wide' },
      { side: 'n', at: bx + 1.9, w: 1.6, sill: 0.85, top: 2.2, kind: 'slider' },
    ],
    door, spawn: [door + 0.7, D - 1.6], items: p.items,
  };
}

function compact(base: Plan, W: number, D: number): Plan {
  const p = new Placer(W, D), door = W - 0.8;
  p.on('w', 1.1, 'twin', 2.0, 1.0, 0.6, { act: 'sleep' });
  p.on('n', W - 0.8, 'desk', 1.1, 0.55, 0.75, { act: 'desk', use: [W - 0.8, 1.1] });
  p.on('w', D - 0.6, 'wardrobe', 0.9, 0.55, 1.9, { act: 'wardrobe' });
  p.on('s', 1.2, 'microfridge', 0.55, 0.55, 1.3, { act: 'fridge' });
  p.on('e', D / 2 - 0.1, 'speaker', 0.7, 0.35, 0.7, { act: 'music' });
  p.on('e', D - 0.9, 'keyrack', 0.5, 0.12, 0.5, { y: 1.2, act: 'travel', v: 1 });
  p.put('rug', W / 2, D / 2, 's', 1.4, 1.4, 0.01, { v: 2 });
  return { ...base, w: W, d: D, zones: [{ x0: 0, z0: 0, x1: W, z1: D, floor: base.zones[0].floor, name: 'Room' }], walls: [], wins: [{ side: 'n', at: W / 2 - 0.6, w: 1.0, sill: 1, top: 2.2, kind: 'sash' }], door, spawn: [door, D - 1.1], items: p.items };
}

const sized = (fn: typeof healey, min: [number, number], max: [number, number]) => (w: number, d: number, pal?: Partial<Palette>) =>
  w < min[0] - 1e-6 || d < min[1] - 1e-6 ? compact(fn(min[0], min[1], pal), Math.max(w, 3.4), Math.max(d, 3.6)) : fn(Math.min(w, max[0]), Math.min(d, max[1]), pal);

export const COMPACT: [number, number][] = [[4.2, 4.4], [3.4, 3.6]];

export const PROFILES: Record<HomeStyle, Profile> = {
  healey: {
    style: 'healey', tagline: 'A shared three-bedroom just off Fifth Street.', color: '#d08a2c',
    sizes: [[9.8, 8.4], [9.4, 8.3]],
    provenance: { status: 'inferred', sources: [] },
    snacks: [
      { name: "Leftover Mia Za's", heal: 30, line: 'Cold noodles still count as dinner.' },
      { name: 'Greek yogurt', heal: 12, stamina: 10 },
      { name: 'Iced coffee', heal: 5, stamina: 40, line: 'That should get you through the afternoon.' },
    ].map((s) => ({ line: '', ...s })),
    meal: 'Pasta with garlic bread',
    music: ['jazz', 'folk', 'lofi'],
    build: sized(healey, [9.4, 8.3], [11, 9.5]),
  },
  weston: {
    style: 'weston', tagline: 'A double room in Ikenberry North.', color: '#e84a27',
    sizes: [[3.9, 6.2]],
    provenance: { status: 'inferred', sources: [] },
    snacks: [
      { name: 'Cup of ramen', heal: 20, line: 'Three minutes in the microwave. A classic.' },
      { name: 'Granola bar', heal: 10, stamina: 10, line: '' },
      { name: 'Energy drink', heal: 5, stamina: 50, line: 'Sleep is for after finals.' },
    ],
    meal: 'Microwave burrito',
    music: ['lofi', 'hiphop', 'rock'],
    build: sized(weston, [3.8, 6.2], [4.6, 7]),
  },
  john: {
    style: 'john', tagline: 'A furnished two-bedroom on the corner of Third and John.', color: '#2f9c95',
    sizes: [[11.6, 7.8]],
    provenance: { status: 'inferred', sources: [] },
    snacks: [
      { name: "Leftover Papa Del's pizza", heal: 30, line: 'Pan pizza, breakfast of champions.' },
      { name: 'Protein shake', heal: 15, stamina: 20, line: '' },
      { name: 'Sparkling water', heal: 5, stamina: 15, line: '' },
    ],
    meal: 'Chicken stir-fry',
    music: ['house', 'hiphop', 'synth'],
    build: sized(john, [11.6, 7.8], [12.5, 9]),
  },
};

export function knownStyle(h: Home & HomeExtras, b: Building | undefined): HomeStyle | null {
  if (h.style && Object.hasOwn(PROFILES, h.style)) return h.style;
  const s = `${h.id} ${h.name} ${h.address} ${h.interiorId} ${b?.name ?? ''} ${b?.address ?? ''}`.toLowerCase().replace(/_/g, ' ');
  if (s.includes('weston') || b?.id === 'osm:relation/1860883') return 'weston';
  if (s.includes('healey') || b?.id === 'osm:way/245487839') return 'healey';
  if (/\bjohn\b/.test(s) || b?.id === 'osm:relation/12324536') return 'john';
  return null;
}

export function styleOf(h: Home & HomeExtras, b: Building | undefined, index: number): HomeStyle {
  return knownStyle(h, b) ?? (b?.kind === 'dorm' ? 'weston' : (['healey', 'weston', 'john'] as const)[index % 3]);
}
