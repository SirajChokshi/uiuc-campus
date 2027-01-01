import type { Goods, Wared } from '../gen/wares.ts';
import { Mesher, shade, type UV } from '../mesher.ts';
import { GLOW_MAT, GOODS_MAT, cell, part, type Family } from './stock-atlas.ts';
import { drawGear } from './stock-gear.ts';
import { floorLamps, pendant, sconces } from './stock-lights.ts';
import { INK, Pen, STEEL, WHITE, isWood, mixc } from './stock-pen.ts';
import { CLOTH, bottle, flowers, inCase, isLine, onTable, packed, shelve, type Line } from './stock-goods.ts';
import { levels, priceTags, rowsIn, stockRun } from './stock-retail-draw.ts';

const BRASS = 0xb89450;
const lit = (c: number, k = 0.7) => shade(c, k);
const span = (i: number, n: number, w: number) => ((i + 0.5) / n - 0.5) * w;

export function legs(p: Pen, c: number, w: number, d: number, h: number, t = 0.05) {
  for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(c, (i * (w - t)) / 2, 0, (j * (d - t)) / 2, t, h, t, isWood(c) ? 'wood' : 'metal');
}
export function body(p: Pen, c: number, w: number, h: number, d: number, top = 0xd8d0c0) {
  p.box(INK, 0, 0, 0.02, w - 0.08, 0.1, d - 0.1);
  p.wood(c, 0, 0.1, 0.01, w - 0.03, h - 0.14, d - 0.06);
  if (p.fine && h > 0.45) {
    const n = Math.max(1, Math.round(w / 0.6)), s = (w - 0.1) / n;
    for (let i = 0; i < n; i++) p.plain(shade(c, 0.82), span(i, n, w - 0.1), 0.18, -d / 2 + 0.037, s - 0.08, h - 0.3, isWood(c) ? 'wood' : 'paint');
  }
  p.box(top, 0, h - 0.04, 0, w, 0.04, d, isWood(top) ? 'wood' : 'gloss');
}
export function carcass(p: Pen, c: number, w: number, h: number, d: number, back: number, rows: number, base = 0.12, lid = true) {
  const z = back - d / 2, step = (h - base - (lid ? 0.04 : 0)) / rows, ys: number[] = [];
  p.wood(shade(c, 0.78), 0, 0, back - 0.015, w, h, 0.03);
  for (const s of [-1, 1]) p.wood(c, s * (w / 2 - 0.02), 0, z, 0.04, h, d);
  p.wood(c, 0, 0, z, w - 0.08, base, d);
  for (let i = 0; i < rows; i++) { const y = base + i * step; if (i) p.wood(c, 0, y - 0.03, z + 0.01, w - 0.08, 0.03, d - 0.04); ys.push(y); }
  if (lid) p.wood(c, 0, h - 0.04, z, w, 0.04, d);
  return { ys, step: step - 0.03 };
}
function till(p: Pen, x: number, y: number, z: number, w = 0.38, h = 0.26) {
  p.box(INK, x, y, z, 0.16, 0.02, 0.14);
  p.box(0x3a3c40, x, y, z, 0.05, 0.14, 0.05);
  p.box(INK, x, y + 0.1, z, w, h, 0.03, 'gloss');
  p.M.quad(GLOW_MAT, WHITE, [x - w / 2 + 0.015, y + 0.115, z + 0.018], [w - 0.03, 0, 0], [0, h - 0.03, 0], cell('laptop', 1), 0.6);
}
export function gadget(p: Pen, x: number, y: number, z: number, k: number, kind: 'laptop' | 'phone' | 'tablet') {
  if (kind === 'laptop') {
    p.box(0xc4c8cc, x, y, z, 0.32, 0.014, 0.22, 'metal');
    p.M.quad('paint', 0x2a2c30, [x - 0.13, y + 0.016, z + 0.08], [0.26, 0, 0], [0, 0, -0.1]);
    p.lean(cell('white'), x, y + 0.012, z + 0.112, 0.32, 0.21, 0.05, 0xa8acb0);
    p.lean(cell('white'), x, y + 0.012, z + 0.108, 0.32, 0.21, 0.05, 0x1a1a1c);
    p.lean(cell('laptop', k), x, y + 0.024, z + 0.106, 0.3, 0.186, 0.044, 0xd0d0d0, GLOW_MAT);
    return;
  }
  const [w, h] = kind === 'phone' ? [0.076, 0.155] : [0.25, 0.17];
  p.box(0xd8d8d4, x, y, z + 0.02, 0.06, 0.012, 0.08, 'gloss');
  p.box(0xc8c8c4, x, y, z + 0.03, 0.03, 0.08, 0.02, 'gloss');
  p.lean(cell('white'), x, y + 0.04, z - 0.005, w, h, 0.05, 0x6a6c70);
  p.lean(kind === 'phone' ? cell('phone', k) : cell('tv', k), x, y + 0.042, z - 0.009, w - 0.004, h - 0.004, 0.049, 0xd0d0d0, GLOW_MAT);
}
export function gadgets(p: Pen, w: number, y: number, d: number, v: number) {
  const n = Math.max(2, Math.round(w / 0.45));
  for (const q of d > 0.55 ? [0, 2] : [0]) {
    p.side(q);
    for (let i = 0; i < n; i++) {
      const x = span(i, n, w), z = d > 0.55 ? -d / 4 : 0, k = (i + q + v) % 3;
      if (k === 0) gadget(p, x, y, z, i + v + q, 'laptop');
      else if (k === 1) for (const e of [-1, 1]) gadget(p, x + e * 0.09, y, z, i * 2 + e + v, 'phone');
      else gadget(p, x, y, z, i + v + q, 'tablet');
    }
  }
  p.side(0);
}

const rowsFor = (l: Line, h: number) => {
  const pitch = l === 'remedies' || l === 'beauty' || l === 'candles' || l === 'locks' || l === 'music' || l === 'pipes' || l === 'tobacco' || l === 'trading' ? 0.31 : l === 'machines' || l === 'moving' || l === 'flowers' ? 0.46 : l === 'yarn' || l === 'refill' || l === 'paint' ? 0.33 : 0.38;
  return Math.max(2, Math.round(h / pitch));
};
const TAGGED = new Set<Line>(['remedies', 'beauty', 'cartons', 'locks', 'auto', 'devices', 'liquor', 'beer', 'drinks', 'general', 'dairy', 'frozen', 'paint', 'bulbs', 'gear', 'music', 'pipes', 'tobacco', 'video', 'bottles', 'refill', 'tea', 'coffee', 'olive', 'trading', 'games', 'comics']);
const SHALLOW = new Set<Line>(['jewelry', 'coins', 'cards', 'trading', 'frames', 'devices', 'video']);

export function showcase(p: Pen, l: Line, v: number, w: number, h: number, d: number, c: number) {
  const low = SHALLOW.has(l), H = Math.min(h * 0.5, low ? 0.28 : 0.42), base = h - H, hw = w / 2, hd = d / 2;
  body(p, c, w, base, d, low ? 0x3a3c48 : 0x6a6a70);
  p.M.quad('fabric', low ? 0x55566a : l === 'pipes' ? 0xc8c0b4 : l === 'tobacco' ? 0x7a5a3e : 0x8a8884, [-hw + 0.02, base + 0.002, hd - 0.02], [w - 0.04, 0, 0], [0, 0, -(d - 0.04)]);
  inCase(p, l, v, w - 0.1, base + 0.004, d - 0.1, H);
  for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(STEEL, i * (hw - 0.01), base, j * (hd - 0.01), 0.018, H, 0.018, 'metal');
  for (const j of [-1, 1]) p.box(STEEL, 0, h - 0.012, j * (hd - 0.01), w, 0.012, 0.018, 'metal');
  for (const i of [-1, 1]) p.box(STEEL, i * (hw - 0.01), h - 0.012, 0, 0.018, 0.012, d, 'metal');
  p.box(lit(0xfff2d8, 0.6), 0, h - 0.035, -hd + 0.035, w - 0.08, 0.012, 0.015, 'glow');
  p.M.box('glass', WHITE, 0, base, 0, w - 0.01, H - 0.005, d - 0.01, 'b');
}
export function shelving(p: Pen, l: Line, v: number, w: number, h: number, d: number, c: number) {
  const range = packed(l);
  if (range) {
    const { ys, step } = carcass(p, c, w, h, d, d / 2, rowsIn(range, h - 0.16));
    ys.forEach((y, i) => { stockRun(p, range[(v + (i > ys.length / 2 ? 1 : 0)) % range.length], v * 31 + i * 7, w - 0.12, y, -d / 2 + 0.02, d - 0.06, step); priceTags(p, w - 0.1, y, -d / 2 + 0.026, i + v); });
    return;
  }
  const { ys, step } = carcass(p, c, w, h, d, d / 2, rowsFor(l, h - 0.16));
  ys.forEach((y, i) => {
    shelve(p, l, v * 7 + i, w - 0.12, y, -d / 2 + 0.02, d - 0.06, step);
    if (TAGGED.has(l)) p.tags(w - 0.1, y, -d / 2 + 0.026, i + v);
  });
}
export function aisle(p: Pen, l: Line, v: number, w: number, h: number, d: number, c: number) {
  p.wood(shade(c, 0.85), 0, 0, 0, w, 0.12, d);
  p.wood(shade(c, 0.75), 0, 0.12, 0, w, h - 0.12, 0.05);
  for (const s of [-1, 1]) p.wood(c, s * (w / 2 - 0.02), 0.12, 0, 0.04, h - 0.12, 0.12);
  const range = packed(l);
  if (range) {
    for (const q of [0, 2]) {
      p.side(q);
      levels(range, v + q, 0.12, h).forEach(({ y, room, cat }, i) => {
        const dd = Math.max(0.15, d / 2 - 0.03 - i * 0.012), z = -0.025 - dd;
        if (i) p.wood(c, 0, y - 0.03, z + dd / 2, w - 0.06, 0.03, dd);
        stockRun(p, cat, v * 31 + i * 7 + q, w - 0.1, y, z, dd, room);
        priceTags(p, w - 0.08, y, z - 0.004, i + q);
      });
    }
    p.side(0);
    return;
  }
  const rows = rowsFor(l, h - 0.12), step = (h - 0.12) / rows;
  p.most = 7;
  for (const q of [0, 2]) {
    p.side(q);
    for (let i = 0; i < rows; i++) {
      const y = 0.12 + i * step, dd = d / 2 - 0.03 - i * 0.02, z = -0.025 - dd;
      if (i) p.wood(c, 0, y - 0.03, z + dd / 2, w - 0.06, 0.03, dd);
      shelve(p, l, v * 11 + i + q * 5, w - 0.1, y, z, dd, step + (i === rows - 1 ? 0.05 : -0.03));
      if (TAGGED.has(l)) p.tags(w - 0.08, y, z - 0.004, i + q);
    }
  }
  p.side(0);
}
export function table(p: Pen, l: Line, v: number, w: number, h: number, d: number, c: number) {
  const top = Math.min(h, 0.8), open = l === 'devices' || l === 'video' || l === 'plants' || l === 'flowers' || l === 'machines' || l === 'bread' || l === 'cloth' || l === 'fabric' || l === 'deli';
  if (open) {
    legs(p, shade(c, 0.8), w - 0.06, d - 0.06, top);
    p.wood(c, 0, top - 0.05, 0, w, 0.05, d);
    if (l !== 'devices' && l !== 'video') {
      p.wood(c, 0, 0.2, 0, w - 0.1, 0.03, d - 0.1);
      if (p.fine && (l === 'cloth' || l === 'fabric' || l === 'plants' || l === 'flowers')) onTable(p, l === 'flowers' ? 'plants' : l, v + 3, w - 0.2, 0.23, d - 0.2, 0.4);
      if (p.fine && l === 'bread') for (let i = 0; i < 3; i++) p.pack(cell('bakery', i + v), span(i, 3, w - 0.2), 0.23, 0, 0.3, 0.18, 0.3, { back: true });
    }
  } else body(p, c, w, top, d, shade(c, 1.12));
  if (l === 'devices' || l === 'video') gadgets(p, w - 0.1, top, d - 0.1, v);
  else if (l === 'machines') {
    const n = Math.max(1, Math.floor(w / 0.75));
    for (let i = 0; i < n; i++) {
      const x = span(i, n, w), m = p.of([0xe8e6e0, 0xd8d0c0, 0x8aa8b4, 0xa85a54], i + v), S = (a: number, b: number, sw: number, sh: number, sd: number) => p.M.soft('gloss', m, x + a, top + b, 0, sw, sh, sd, 0.03);
      S(0, 0, 0.44, 0.08, 0.2); S(0.14, 0.07, 0.12, 0.24, 0.14); S(0, 0.23, 0.4, 0.1, 0.14); S(-0.16, 0.15, 0.09, 0.12, 0.13);
      p.cyl(STEEL, x - 0.16, top + 0.08, 0, 0.006, 0.08, 0.006, 4, 'metal');
      p.tube(0x6a6a70, [x + 0.2, top + 0.27, 0], [x + 0.23, top + 0.27, 0], 0.045, 'gloss', 10);
      p.cyl(0xa83a3a, x + 0.08, top + 0.33, 0, 0.018, 0.05, 0.018, 8);
    }
  } else onTable(p, l, v, w - 0.1, top, d - 0.1);
}

export function cooler(p: Pen, l: Line, v: number, w: number, h: number, d: number, c = 0x2a2c30, head = c) {
  const hw = w / 2, hd = d / 2, base = 0.22, cap = 0.24, inner = h - base - cap;
  p.box(c, 0, 0, hd - 0.03, w, h, 0.06); p.box(c, 0, 0, 0, w, base, d); p.box(head, 0, h - cap, 0, w, cap, d);
  for (const s of [-1, 1]) p.box(c, s * (hw - 0.03), base, 0, 0.06, inner, d);
  p.plain(lit(0xc8d4dc, 0.42), 0, base, hd - 0.065, w - 0.12, inner, 'glow');
  if (p.fine) for (let i = 0; i < 3; i++) p.plain(0x141416, 0, 0.05 + i * 0.05, -hd - 0.003, w - 0.2, 0.02);
  const n = Math.max(1, Math.round(w / 0.75)), s = (w - 0.06) / n, rows = l === 'flowers' ? 3 : Math.max(3, Math.round(inner / (l === 'frozen' ? 0.4 : 0.34))), step = inner / rows;
  for (let j = 0; j < rows; j++) {
    const y = base + j * step;
    if (j) { p.box(0x8a9096, 0, y - 0.02, 0.04, w - 0.12, 0.02, d - 0.24, 'metal'); p.tags(w - 0.14, y, -hd + 0.155, j); }
    for (let i = 0; i < n; i++) {
      const x = span(i, n, w - 0.06);
      if (l === 'flowers') { for (const e of [-1, 1]) flowers(p, x + e * s * 0.23, y, -0.08, Math.min(step * 0.92, 0.52), v * 13 + i * 3 + j * 7 + e); continue; }
      if (l === 'meat' || l === 'deli') {
        for (const e of [-1, 1]) { p.box(0x2a2a2e, x + e * s * 0.22, y, -0.1, s * 0.4, 0.08, 0.3); p.lean(cell(l, v + i + j + e), x + e * s * 0.22, y + 0.01, -hd + 0.18, s * 0.4, step * 0.6, 0.25, 0xd8d8d8, GLOW_MAT); }
        continue;
      }
      p.sub(x, 0, 0, () => shelve(p, l, v * 17 + i * 5 + j, s - 0.1, y, -hd + 0.16, 0.4, step - 0.02, true));
    }
  }
  for (let i = 0; i <= n; i++) {
    const x = -hw + 0.03 + i * s;
    p.box(INK, x, base, -hd + 0.02, 0.05, inner, 0.04);
    if (i < n) {
      p.tube(STEEL, [x + 0.1, 0.85, -hd - 0.03], [x + 0.1, 1.35, -hd - 0.03], 0.013, 'metal', 6);
      for (const y of [0.88, 1.32]) p.box(STEEL, x + 0.1, y, -hd - 0.01, 0.02, 0.02, 0.04, 'metal');
    }
    if (i < n || i) p.box(lit(0xe8f0ff, 0.6), x + (i < n ? 0.035 : -0.035), base + 0.05, -hd + 0.06, 0.012, inner - 0.1, 0.012, 'glow');
  }
  p.plain(WHITE, 0, base, -hd + 0.02, w - 0.1, inner, 'glass');
}

export function hangers(p: Pen, w: number, y: number, d: number, v: number, cols: readonly number[] = CLOTH, long = false) {
  const n = Math.max(3, Math.floor(w / (p.fine ? 0.075 : 0.2))), gw = Math.min(0.6, d + 0.05);
  for (let i = 0; i < n; i++) {
    const grp = Math.floor((i / n) * 4) + v * 3, g = long ? 1 + (grp % 2) : p.n(grp, 1) % 3, H = g === 2 ? Math.min(1.05, y - 0.1) : 0.9, c = shade(p.of(cols, grp), 0.92 + (i % 3) * 0.06);
    p.sub(span(i, n, w), 0, Math.PI / 2 + (p.r(i, v) - 0.5) * 0.35, () => {
      p.pic(cell('garment', g), 0, y - H + 0.04, 0, gw, H, c);
      if (p.fine) p.pic(cell('garment', g), 0, y - H + 0.04, 0.025, gw * 0.98, H, shade(c, 0.85));
    });
  }
}

function books(p: Pen, f: Family, v: number, w: number, y: number, z: number, d: number, H: number) {
  const n = Math.max(1, Math.round(w / (H * 2.8))), s = w / n;
  p.box(0x3a302a, 0, y, z + 0.01, w, H * 0.72, d - 0.02);
  for (let i = 0; i < n; i++) p.pic(cell(f, v + i), span(i, n, w), y, z - d / 2 - 0.002, s, H);
}

const sample = (k: number): UV => (k % 3 === 0 ? cell('plank', k / 3) : k % 3 === 1 ? cell('tile', k / 3) : cell('carpet', k));
const RUGC = [0x7a2420, 0x26304e, 0xa05a2a, 0x5a2a3a, 0xcbb894, 0x8a8478];
const DRAPES = [0x8a4a40, 0xd8ccb0, 0x4a6074, 0x7a8468, 0xc0a070, 0x7a6a7a, 0xa8b4bc];

export function lamp(p: Pen, x: number, y: number, z: number, k: number) {
  const s = k % 4, glow = lit(p.of([0xffc070, 0xffd090, 0xffb860], k, 2), 0.8), metal = p.of([BRASS, 0x3a3a3c, 0xa8a8a8], k, 3);
  if (s === 0) {
    p.lathe(WHITE, x, y, z, [[0.06, 0], [0.1, 0.1], [0.09, 0.2], [0.035, 0.28], [0.02, 0.32]], { n: 12, uv: cell('glaze', p.n(k)) });
    p.cyl(glow, x, y + 0.32, z, 0.17, 0.22, 0.12, 14, 'glow');
  } else if (s === 1) {
    p.cyl(metal, x, y, z, 0.08, 0.02, 0.07, 12, 'metal'); p.tube(metal, [x, y, z], [x, y + 0.36, z], 0.012);
    p.cyl(glow, x, y + 0.3, z, 0.15, 0.2, 0.15, 14, 'glow');
  } else if (s === 2) {
    p.lathe(metal, x, y, z, [[0.08, 0], [0.07, 0.03], [0.025, 0.08], [0.02, 0.3]], { n: 10, m: 'metal' });
    p.lathe(glow, x, y, z, [[0.03, 0.28], [0.1, 0.32], [0.12, 0.4], [0.09, 0.48], [0.001, 0.52]], { n: 12, m: 'glow' });
  } else {
    p.cyl(0x2e4a3a, x, y, z, 0.07, 0.025, 0.06, 12, 'gloss'); p.tube(BRASS, [x, y, z + 0.04], [x, y + 0.34, z + 0.04], 0.01);
    p.tube(0x2e6a4a, [x - 0.13, y + 0.36, z], [x + 0.13, y + 0.36, z], 0.06, 'gloss', 10);
    p.box(glow, x, y + 0.295, z, 0.22, 0.02, 0.06, 'glow');
  }
}

const BARE = new Set<Line>(['hats', 'machines', 'devices', 'video', 'gear', 'frames', 'media', 'cloth', 'crafts']);

export function drawGoods(M: Mesher, it: Wared, fine = true): boolean {
  if (!it.fix?.includes('~')) return false;
  const [what, goods, hex, tag] = it.fix.split('~') as [string, Goods, string, string?];
  const l: Line = tag && isLine(tag) ? tag : isLine(goods) ? goods : 'crafts';
  const c = parseInt(hex, 16), { w, h, d } = it, hw = w / 2, hd = d / 2, v = Math.abs(it.tint) % 12;
  const m = new Mesher(), p = new Pen(m, fine, v + 1 + (c % 7));
  switch (what) {
    case 'till': {
      body(p, c, w, h, d);
      const n = Math.max(1, Math.round(w / 2.2));
      for (let i = 0; i < n; i++) {
        const x = span(i, n, w) + (n === 1 ? w * 0.12 : 0);
        till(p, x, h, 0.05);
        p.box(0x34363a, x - 0.35, h, -0.15, 0.08, 0.05, 0.15, 'gloss');
        p.flat(cell('phone', 3), x - 0.35, h + 0.052, -0.17, 0.06, 0.08, 0xa0a0a0, GLOW_MAT);
      }
      if (w > 1.7) p.sub(-hw + 0.35, 0.05, 0, () => {
        if (l === 'cartons' || l === 'moving') for (let i = 0; i < 2; i++) p.pack(cell('carton', i), 0, h + i * 0.2, 0.05, 0.34 - i * 0.06, 0.2, 0.28, { back: true });
        else if (l === 'print') for (let i = 0; i < 3; i++) p.pack(cell('paper', i), 0, h + i * 0.1, 0.05, 0.3, 0.1, 0.22, { back: true });
        else if (fine && !BARE.has(l)) onTable(p, l, v, 0.42, h, 0.4);
      });
      break;
    }
    case 'showcase': case 'casetill':
      showcase(p, l, v, w, h, d, c);
      if (what === 'casetill') till(p, hw - 0.35, h, 0.1, 0.34, 0.24);
      break;
    case 'cabinet': {
      const { ys, step } = carcass(p, c, w, h, d, hd, SHALLOW.has(l) ? 5 : 4, 0.45, true);
      const back = l === 'pipes' || l === 'tobacco' ? 0xa89a88 : SHALLOW.has(l) ? 0xc8c4bc : 0x8a847c;
      p.plain(back, 0, 0.45, hd - 0.035, w - 0.08, h - 0.49);
      ys.forEach((y, i) => {
        p.box(lit(0xfff0d8, 0.6), 0, y + step - 0.02, -hd + 0.06, w - 0.12, 0.012, 0.015, 'glow');
        shelve(p, l === 'pipes' && i < 1 ? 'tobacco' : l, v * 7 + i, w - 0.14, y, -hd + 0.04, d - 0.1, step);
      });
      p.plain(WHITE, 0, 0.45, -hd, w - 0.06, h - 0.49, 'glass');
      p.box(STEEL, 0, 0.45, -hd, 0.02, h - 0.49, 0.02, 'metal');
      break;
    }
    case 'shelving': shelving(p, l, v, w, h, d, c); break;
    case 'aisle': aisle(p, l, v, w, h, d, c); break;
    case 'island': table(p, l, v, w, h, d, c); break;
    case 'bins': {
      for (const i of [-1, 1]) for (const j of [-1, 1]) p.box(0x5a6068, i * (hw - 0.025), 0, j * (hd - 0.025), 0.05, h, 0.05, 'metal');
      const step = (h - 0.15) / 4;
      for (let i = 0; i < 4; i++) {
        const y = 0.15 + i * step;
        p.box(0x8a8e94, 0, y - 0.04, 0, w, 0.04, d, 'metal');
        shelve(p, l === 'print' ? 'print' : i % 2 ? 'moving' : l, v * 5 + i, w - 0.14, y, -hd, d - 0.04, step - 0.05);
      }
      break;
    }
    case 'holds': { const { ys, step } = carcass(p, c, w, h, d, hd, 5); ys.forEach((y, i) => books(p, 'books', v + i, w - 0.1, y, 0, d - 0.14, Math.min(step - 0.04, 0.28))); break; }
    case 'bookcart':
      for (const s of [-1, 1]) p.wood(c, s * (hw - 0.02), 0.08, 0, 0.04, h - 0.1, d);
      for (let i = 0; i < 2; i++) {
        const y = 0.2 + i * 0.42;
        p.wood(c, 0, y - 0.03, 0, w - 0.08, 0.03, d);
        books(p, 'books', v + i, w - 0.12, y, 0, d - 0.14, 0.27);
        p.side(2); books(p, 'books', v + i + 1, w - 0.12, y, 0, d - 0.14, 0.27); p.side(0);
      }
      break;
    case 'amps': {
      p.wood(c, 0, 0, 0, w, 0.12, d);
      const n = Math.max(1, Math.floor(w / 0.75));
      for (let i = 0; i < n; i++) {
        const x = span(i, n, w), ah = Math.min(h - 0.12, 0.48 + p.r(i) * 0.28), aw = w / n - 0.12, k = p.n(i) % 3;
        p.M.soft('fabric', k === 1 ? 0x8a7048 : 0x222224, x, 0.12, 0, aw, ah, 0.32, 0.02);
        p.pic(cell('grille', k), x, 0.13, -0.164, aw - 0.03, ah - 0.02);
        p.box(INK, x, 0.12 + ah, 0, 0.2, 0.025, 0.04);
      }
      break;
    }
    case 'crates': {
      if (l === 'plants' || l === 'flowers') { table(p, l, v, w, h, d, c); break; }
      legs(p, shade(c, 0.8), w - 0.1, d - 0.1, 0.62); p.wood(c, 0, 0.62, 0, w, 0.08, d); p.wood(c, 0, 0.7, 0, w, 0.34, 0.04);
      const n = Math.max(1, Math.floor(w / 0.38)), s = w / n;
      for (const q of [0, 2]) {
        p.side(q);
        p.wood(c, 0, 0.7, -hd + 0.02, w, 0.1, 0.04);
        for (let i = 0; i <= n; i++) p.wood(c, -hw + 0.015 + (i * (w - 0.03)) / n, 0.7, -hd / 2, 0.025, 0.14, hd - 0.04);
        for (let i = 0; i < n; i++) {
          const x = span(i, n, w), k = i + q * 9 + v * 4, a = Math.min(0.31, s - 0.06);
          p.box(0x2a2624, x, 0.7, -hd / 2 + 0.08, a, 0.27, hd - 0.3);
          p.M.quad(GOODS_MAT, WHITE, [x - a / 2, 0.973, -hd + 0.23], [0, 0, hd - 0.3], [a, 0, 0], part(cell('spines', k), 0, 0, 0.4, 1));
          p.lean(cell('cover', k + v), x, 0.7, -hd + 0.1, a, a, 0.1);
        }
      }
      p.side(0);
      break;
    }
    case 'sleeves': {
      const comic = l === 'comics' || goods === 'games', { ys, step } = carcass(p, c, w, h, d, hd, 5, 0.1);
      ys.forEach((y, i) => {
        if (comic) {
          const n = Math.max(1, Math.floor((w - 0.1) / 0.22)), H = Math.min(step - 0.03, 0.27);
          for (let j = 0; j < n; j++) p.lean(cell('comic', p.n(j, i)), span(j, n, w - 0.1), y, -hd + 0.06, 0.18, H, 0.08);
          p.wood(c, 0, y, -hd + 0.05, w - 0.08, 0.04, 0.015);
        } else if (i < 3) books(p, 'spines', v + i, w - 0.1, y, 0.02, d - 0.12, Math.min(step - 0.02, 0.31));
        else {
          const n = Math.max(1, Math.floor((w - 0.1) / 0.36)), a = Math.min(step - 0.03, 0.31);
          for (let j = 0; j < n; j++) p.lean(cell('cover', v * 3 + i * 5 + j), span(j, n, w - 0.1), y, -hd + 0.08, a, a, 0.06);
        }
      });
      break;
    }
    case 'keywall': {
      p.box(0x4a5464, 0, 0.8, hd - 0.02, w, h - 0.8, 0.04);
      body(p, c, w, 0.83, d);
      const mx = hw - 0.38;
      p.M.soft('gloss', 0x7a2a24, mx, 0.83, -0.01, 0.42, 0.14, 0.22, 0.03);
      p.M.soft('gloss', 0x7a2a24, mx + 0.06, 0.97, 0.04, 0.22, 0.16, 0.12, 0.03);
      p.tube(STEEL, [mx + 0.02, 1.04, -0.02], [mx + 0.02, 1.04, -0.04], 0.05, 'metal', 12);
      for (const e of [-0.1, 0.08]) p.box(STEEL, mx + e, 0.97, -0.08, 0.08, 0.05, 0.06, 'metal');
      p.tube(INK, [mx - 0.05, 0.92, -0.12], [mx - 0.05, 0.92, -hd - 0.08], 0.01, 'metal', 5);
      const nx = Math.max(1, Math.round((w - 0.1) / 0.5)), ny = Math.max(1, Math.round((h - 1.25) / 0.25)), sw = (w - 0.1) / nx, sh = (h - 1.25) / ny;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) p.pic(cell('keys', i + j + v), span(i, nx, w - 0.1), 1.2 + j * sh, hd - 0.05, sw, sh);
      if (w > 1.4) for (let i = 0; i < 4; i++) p.pack(cell('locks', i + v), -hw + 0.15 + i * 0.17, 0.83, 0, 0.14, 0.2, 0.05);
      break;
    }
    case 'framewall': {
      p.wood(c, 0, 0, hd - 0.02, w, h, 0.04); p.wood(c, 0, 0, 0, w, 0.75, d);
      p.plain(lit(0xf4f0e8, 0.42), 0, 0.85, hd - 0.044, w - 0.1, h - 0.95, 'glow');
      p.plain(0x9aa8b4, 0, 0.9, hd - 0.048, 0.3, h - 1.05, 'metal');
      const sp = (w - 0.5) / 2, nx = Math.max(1, Math.floor(sp / 0.17)), ny = Math.max(1, Math.floor((h - 1.1) / 0.15));
      for (const s of [-1, 1]) for (let j = 0; j < ny; j++) {
        const cx = s * (0.2 + sp / 2), y = 0.95 + j * ((h - 1.1) / ny);
        p.box(0xb8bcc0, cx, y, hd - 0.08, sp, 0.01, 0.07, 'gloss');
        for (let i = 0; i < nx; i++) p.pic(cell('specs', p.n(i + s * 9, j)), cx + span(i, nx, sp), y + 0.015, hd - 0.1, 0.14, 0.052);
      }
      break;
    }
    case 'decks': {
      p.wood(c, 0, 0, hd - 0.02, w, h, 0.04); p.wood(shade(c, 0.7), 0, 0, 0, w, 0.4, d);
      const n = Math.max(1, Math.floor(w / 0.28)), rows = h > 2 ? 2 : 1, L = Math.min(0.8, (h - 0.6) / rows - 0.05);
      for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
        const x = span(i, n, w), y = 0.55 + (j * (h - 0.55)) / rows;
        p.pic(cell('deck', p.n(i, j)), x, y, hd - 0.1, 0.22, L);
        p.box(STEEL, x, y + L * 0.7, hd - 0.07, 0.03, 0.03, 0.06, 'metal');
      }
      break;
    }
    case 'chips':
      p.wood(c, 0, 0, hd - 0.02, w, h, 0.04); p.wood(c, 0, 0, 0, w, 0.85, d);
      shelve(p, 'paint', v, w - 0.1, 0.85, -hd, d, 0.25);
      p.pic(cell('chips'), 0, 1.1, hd - 0.046, w - 0.1, h - 1.15, WHITE, GOODS_MAT, 0.95, 1);
      break;
    case 'screens': {
      p.wood(c, 0, 0, hd - 0.02, w, h, 0.04); body(p, shade(c, 0.85), w, 0.6, d, 0x5a5048);
      const tv = (x: number, y: number, tw: number, k: number) => {
        const th = tw * 0.5625;
        p.box(0x141416, x, y, hd - 0.07, tw, th, 0.04, 'gloss');
        p.glow(cell('tv', k), x, y + 0.012, hd - 0.094, tw - 0.024, th - 0.024, 0.85);
        p.pic(part(cell('tags'), 0, 0, 0.25, 1), x + tw * 0.3, y - 0.07, hd - 0.046, 0.16, 0.05);
      };
      const room = h - 0.85;
      if (v % 2 === 0 && w > 1.8) {
        const big = Math.min(w * 0.55, room / 0.5625);
        tv(-hw + 0.1 + big / 2, 0.8 + (room - big * 0.5625) / 2, big, v + 3);
        const sm = Math.min(w - big - 0.35, (room / 2 - 0.12) / 0.5625);
        if (sm > 0.3) for (let j = 0; j < 2; j++) tv(hw - 0.1 - sm / 2, 0.8 + j * (room / 2), sm, v + j);
      } else {
        const nx = Math.max(1, Math.round(w / 1.1)), tw = Math.min((w - 0.1) / nx - 0.1, (room / 2 - 0.12) / 0.5625);
        for (let j = 0; j < 2; j++) for (let i = 0; i < nx; i++) tv(span(i, nx, w - 0.1), 0.8 + j * (room / 2), tw, v + i * 2 + j);
      }
      shelve(p, 'devices', v, w - 0.2, 0.6, -hd + 0.02, 0.25, 0.2);
      break;
    }
    case 'samples': case 'boards': {
      const wall = what === 'boards';
      if (wall) p.wood(c, 0, 0, hd - 0.02, w, h, 0.04);
      else { p.wood(c, 0, 0, 0, w, 0.1, d); p.wood(c, 0, 0, 0, w, h, 0.1); }
      const n = Math.max(2, Math.round(w / 0.42)), s = (w - 0.1) / n, rows = wall ? 3 : 1;
      for (const q of wall ? [0] : [0, 2]) {
        p.side(q);
        for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
          const bh = wall ? (h - 0.2) / rows : h - 0.2;
          p.pic(sample(p.n(i + j * 7 + q * 5, 3)), span(i, n, w - 0.1), 0.12 + j * bh, wall ? hd - 0.046 : -0.056, s - 0.04, bh - 0.04);
        }
        if (!wall) for (let i = 0; i < 3; i++) {
          const z = -0.14 - i * ((hd - 0.2) / 3), bw = w - 0.2 - i * 0.1, bh = (h - 0.4) * (0.8 - i * 0.22);
          p.box(0x6a5a4a, 0, 0.1, z, bw, bh, 0.03);
          for (let j = 0; j < 3; j++) p.pic(cell(i % 2 ? 'tile' : 'plank', p.n(i + q * 3, 8)), span(j, 3, bw), 0.1, z - 0.018, bw / 3, bh);
        }
      }
      p.side(0);
      break;
    }
    case 'rugpile': {
      const n = fine ? 10 : 4, th = Math.min(h, 0.6) / n;
      let sw = w, sd = d, k = 0;
      for (let i = 0; i < n; i++) {
        k = p.n(i) % 6; sw = w - p.r(i, 1) * 0.12; sd = d - p.r(i, 2) * 0.1;
        p.box(RUGC[k], 0, i * th, 0, sw, th, sd, 'fabric');
        if (i % 2) p.box(mixc(RUGC[k], 0xd8c098, 0.5), 0, i * th + th * 0.35, 0, sw + 0.006, th * 0.3, sd * 0.96, 'fabric');
      }
      m.quad(GOODS_MAT, WHITE, [sw / 2, n * th + 0.003, sd / 2], [0, 0, -sd], [-sw, 0, 0], cell('rug', k));
      break;
    }
    case 'rugrack':
      for (const s of [-1, 1]) { p.wood(c, s * (hw - 0.04), 0, hd - 0.1, 0.08, h, 0.08); p.wood(c, s * (hw - 0.04), 0, 0, 0.08, 0.06, d); }
      p.wood(c, 0, h - 0.08, hd - 0.1, w, 0.08, 0.08);
      for (let i = 2; i >= 0; i--) {
        const z = hd - 0.16 - (2 - i) * 0.05, rw = w - 0.3 - (2 - i) * 0.3, rh = h - 0.2 - (2 - i) * 0.25, k = (v * 3 + i) % 6, x = 0.12 * i - 0.12;
        p.box(RUGC[k], x, h - 0.08 - rh, z + 0.012, rw, rh, 0.02, 'fabric');
        m.quad(GOODS_MAT, WHITE, [x + rw / 2, h - 0.08, z], [0, -rh, 0], [-rw, 0, 0], cell('rug', k));
        if (i === 2) m.quad(GOODS_MAT, WHITE, [x - rw / 2, h - 0.08, z + 0.025], [0, -rh, 0], [rw, 0, 0], cell('rug', k));
      }
      break;
    case 'curtains': case 'drapebay': {
      const wall = what === 'curtains';
      p.wood(c, 0, 0, 0, w, 0.08, d); p.box(0xe8e2d6, 0, 0.08, wall ? hd - 0.02 : 0, w - (wall ? 0 : 0.1), h - 0.08, 0.04);
      if (!wall) for (const s of [-1, 1]) p.wood(c, s * (hw - 0.03), 0, 0, 0.06, h, 0.1);
      for (const q of wall ? [0] : [0, 2]) {
        p.side(q);
        const zz = wall ? hd - 0.12 : -0.1, col = DRAPES[(v + q) % DRAPES.length], back = wall ? hd - 0.045 : -0.025;
        p.tube(BRASS, [-hw + 0.05, h - 0.1, zz], [hw - 0.05, h - 0.1, zz], 0.015);
        for (const s of [-1, 1]) {
          const f = fine ? 6 : 2, uv = cell('drape', v + q), x0 = s * (hw - 0.33) - 0.25;
          for (let i = 0; i < f; i++) {
            const a = x0 + (i * 0.5) / f, za = zz + (i % 2 ? 0.04 : -0.02), zb = zz + (i % 2 ? -0.02 : 0.04);
            m.quad(GOODS_MAT, col, [a + 0.5 / f, 0.1, zb], [-0.5 / f, 0, za - zb], [0, h - 0.2, 0], part(uv, i / f, 0, (i + 1) / f, 1), 0.85, 1);
          }
        }
        const bw = w - 1.25;
        if (bw > 0.2) {
          const bc = [0xd8ccb4, 0xb89870, 0xf0eee8][(v + q) % 3];
          p.plain(bc, 0, h * 0.4, back, bw, h * 0.6 - 0.15);
          if (fine) for (let y = h * 0.4; y < h - 0.2; y += 0.06) p.plain(shade(bc, 0.75), 0, y, back - 0.004, bw, 0.012);
        }
      }
      p.side(0);
      break;
    }
    case 'lamps': {
      p.box(0x8a6444, 0, 0.75, 0, w, 0.05, d, 'wood'); legs(p, 0x6a4a32, w - 0.1, d - 0.1, 0.75, 0.06);
      p.box(0x7a5a3c, 0, 0.2, 0, w - 0.16, 0.03, d - 0.16, 'wood');
      const n = Math.max(1, Math.floor(w / 0.38));
      for (let i = 0; i < n; i++) {
        lamp(p, span(i, n, w), 0.8, (i % 2 ? 0.18 : -0.18) * d, i + v * 3 + (i > 1 ? 1 : 0));
        if (fine) p.pack(cell(i % 2 ? 'carton' : 'bulb', i + v), span(i, n, w - 0.2), 0.23, 0, 0.26, 0.22, 0.24, { back: true });
      }
      break;
    }
    case 'bikewall':
      if (tag !== 'bare') return false;
      p.wood(c, 0, 0, hd - 0.02, w, h, 0.04);
      if (fine) for (let y = 0.2; y < h; y += 0.15) p.plain(shade(c, 0.6), 0, y, hd - 0.043, w, 0.012);
      for (const y of [0.75, 1.9]) for (const e of [-0.3, 0.3]) p.box(INK, e, y, hd / 2, 0.03, 0.03, hd, 'metal');
      break;
    case 'sconces': sconces(p, w, h, d, c, v); break;
    case 'floorlamps': floorLamps(p, w, h, d, c, v); break;
    case 'pendant': pendant(p, h, v); break;
    case 'flora': cooler(p, 'flowers', v, w, h, d, c); break;
    case 'beerwall': cooler(p, l === 'liquor' ? 'beer' : l, v, w, h, d); break;
    case 'cases': {
      const nx = Math.max(1, Math.round(w / 0.45)), nz = Math.max(1, Math.round(d / 0.34)), sw = w / nx, sd = d / nz, tall = Math.max(2, Math.floor(h / 0.2));
      const open = fine && v % 2 === 1 && h < 1.5;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = span(i, nx, w), z = span(j, nz, d), uv = cell('beercase', p.n(i)), n = tall - (j ? 0 : v % 2);
        p.pack(uv, x, 0, z, sw - 0.015, n * 0.2, sd - 0.015, { back: true });
        const sides: [number, number, number, boolean][] = [[0, x, sw, j === 0], [2, -x, sw, j === nz - 1], [1, -z, sd, i === 0], [3, z, sd, i === nx - 1]];
        for (const [q, u, s, out] of sides) {
          if (!out) continue;
          p.side(q);
          for (let k = 0; k < n; k++) p.pic(uv, u, k * 0.2, -(q % 2 ? hw : hd) + 0.004, s - 0.015, 0.195);
        }
        p.side(0);
      }
      if (open) for (let i = 0; i < 2; i++) for (let k = 0; k < 6; k++) bottle(p, span(k, 6, w - 0.1), (tall - 1) * 0.2, -hd + sd / 2 + (i - 0.5) * 0.13, 0.28, Math.floor(k / 3), true);
      break;
    }
    case 'plotter':
      for (const s of [-1, 1]) { p.box(0x4a4c50, s * (hw - 0.15), 0, 0, 0.07, h - 0.3, 0.1, 'metal'); p.box(0x4a4c50, s * (hw - 0.15), 0, 0, 0.08, 0.06, d, 'metal'); }
      m.soft('gloss', 0xd8d8d4, 0, h - 0.32, 0, w, 0.28, 0.45, 0.06);
      p.box(INK, -0.1, h - 0.05, 0.02, w - 0.4, 0.03, 0.28, 'gloss');
      p.glow(cell('laptop'), hw - 0.12, h - 0.2, -0.228, 0.12, 0.08);
      p.plain(0xf4f4f0, -0.1, 0.3, -0.23, w - 0.45, h - 0.5);
      p.pic(cell('poster', v), -0.1, 0.36, -0.234, w - 0.6, h - 0.68);
      break;
    case 'garments':
      for (const s of [-1, 1]) { p.tube(STEEL, [s * (hw - 0.04), 0, 0], [s * (hw - 0.04), h, 0], 0.02); p.box(STEEL, s * (hw - 0.04), 0, 0, 0.05, 0.04, d, 'metal'); }
      p.tube(STEEL, [-hw + 0.04, h - 0.03, 0], [hw - 0.04, h - 0.03, 0], 0.018);
      hangers(p, w - 0.2, h - 0.03, d - 0.1, v, [0xe8ecf0, 0xc8d8e8, 0xf0f0f0, 0xd8d0e0, 0x4a5468, 0x8a7a6a, 0xe8ecf0], true);
      break;
    default: if (!drawGear(p, what, goods, v, w, h, d, c)) return false;
  }
  M.add(m);
  return true;
}
