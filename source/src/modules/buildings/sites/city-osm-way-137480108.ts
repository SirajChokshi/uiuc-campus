
import * as D from './_city-0-kit.ts';
import { MODE, SURF, TRIM, at, pt2, shade, type City, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Reg, type Site, type Surf, type Wall, type Win } from './_api.ts';

const STONE: Surf = { s: SURF.dressed, c: 0xc9c1b0 };
const STONE_IN: Surf = { s: SURF.dressed, c: 0xbdb5a4 };
const INFILL: Surf = { s: SURF.plain, c: 0xcfd2d0 };
const FRAME: Surf = { s: SURF.plain, c: 0xdfe0dc };
const WHITE: Surf = { s: SURF.plain, c: 0xe9e8e1 };
const IRON: Surf = { s: SURF.metal, c: 0x26282a };
const LOUVER: Surf = { s: SURF.louver, c: 0x8a8378 };
const LOUVER_D: Surf = { s: SURF.louver, c: 0x4a4a48 };
const COPPER: Surf = { s: SURF.seam, c: 0x7d9a92 };
const LAMP: Surf = { s: SURF.lamp, c: 0xffc98a };
const PIPE: Surf = { s: SURF.metal, c: 0x5f6f6a };
const FOOT: Surf = { s: SURF.concrete, c: 0xa9a498 };
const BLIND: Surf = { s: SURF.plain, c: 0xb9bcb6 };
const BLOCK: Surf = { s: SURF.plain, c: 0x5d6a6c };
const MORTAR: Surf = { s: SURF.plain, c: 0x9a9c98 };
const DUCT: Surf = { s: SURF.metal, c: 0xa8aaa8 };

const LOW = 2.2, HIGH = 6.35, TALL = 2.8, GLASS = 2.1, BAR = 0.72, BELT = 5.42, UPPER = 9.55, COURSE = 1.12, DEPTH = 0.16, SEAT = -0.5;
const PROUD = 0.08, FOOTING = 0.16;
const JAMB = 0.08, OUTER = 1.32, HEAD = 0.62;

interface Bay { s: number; w: number; low?: 'glass' | 'louver' | 'vent' | 'none'; base?: 'glass' | 'block' | 'louver' | 'none'; key?: boolean; ac?: boolean | 'high'; rail?: boolean }
interface Hole { s0: number; s1: number; y0: number; y1: number }
interface Plan { wall: Wall; bays: Bay[]; pipe?: number; open: boolean; skin?: Hole; holes: Hole[] }

const plans = new WeakMap<Model, Plan[]>();

function even(s0: number, s1: number, n: number, w = 1.3): Bay[] {
  const p = (s1 - s0) / n;
  return Array.from({ length: n }, (_, i) => ({ s: s0 + (i + 0.5) * p, w }));
}

function layout(model: Model, wall: Wall, doors: Door[]): Plan {
  const e = wall.e, mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2, L = e.len;
  const door = doors.find((o) => o.wall === wall);
  let bays: Bay[] = [], pipe: number | undefined, open = true;
  if (e.nz < -0.9 && mz < 690) {
    bays = [-3.65, 0, 3.65].map((d, i) => ({ s: L / 2 + d, w: 1.95, low: i === 1 ? 'none' : 'glass', base: i === 1 ? 'none' : i === 0 ? 'louver' : 'glass', key: true, ac: i === 2 }));
  } else if (e.nz < -0.9 && mx < 136) {
    const c = L / 2 - 0.2;
    bays = [-3.85, -1.45, 1.45, 3.85].map((d) => ({ s: c + d, w: 1.3, base: 'block', rail: true }));
    bays[0].low = 'vent'; bays[0].base = 'louver';
    pipe = c;
  } else if (e.nz < -0.9) {
    bays = even(0.9, L - 0.3, 3, 1.3).map((b) => ({ ...b, base: 'block' }));
  } else if (Math.abs(e.nx) > 0.9 && mz < 696.5) {
    bays = even(0.95, L - 0.95, 2, 1.3).map((b, i) => ({ ...b, key: true, ac: i === 1, rail: i === 0, base: i === 0 ? 'block' : 'glass' }));
  } else if (Math.abs(e.nx) > 0.9 && mz < 701.5) {
    bays = [{ s: e.nx < 0 ? L / 2 : 3.2, w: 1.2, base: 'none', low: door ? 'none' : 'glass' }];
  } else if (e.nx < -0.9) {
    const d = door?.s ?? 8.5;
    bays = [
      { s: 2.2, w: 1.3, ac: 'high', base: 'block' }, { s: 4.7, w: 1.3, low: 'louver', base: 'block' }, { s: d, w: 1.3, low: 'none', base: 'none' },
      { s: d + 3.8, w: 1.3, base: 'block' }, { s: d + 6.3, w: 1.3, base: 'block' },
    ];
  } else if (L > 5) {
    open = false;
    for (const r of wall.runs) {
      const len = r.s1 - r.s0;
      if (r.hide > model.base || len < 2.6) continue;
      const n = Math.max(1, Math.round(len / 2.9));
      bays.push(...even(r.s0 + 0.2, r.s1 - 0.2, n, Math.min(1.3, len / n - 0.8)).map((b): Bay => ({ ...b, base: 'block' })));
    }
  }
  return { wall, bays, pipe, open, holes: [] };
}

const baseSpan = (b: Bay): [number, number] => { const h = b.w / 2 + (b.w > 1.6 ? 0.03 : 0.1); return [b.s - h, b.s + h]; };
const BASE0 = FOOTING, BASE1 = 0.98;

function arrange(city: City, model: Model, reg: Reg) {
  D.prepare(city, model, reg, { doors: (o) => o.main || o.wall.e.nx < -0.9 });
  const d = model.detail![0], B = model.masses[0].y0, doors = model.doors!.filter((o) => o.mass === 0);
  const out = d.walls.map((w) => layout(model, w, doors));
  for (const p of out) {
    const fit = (p.wall.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
    if (p.open) for (const b of p.bays) {
      const s0 = b.s - b.w / 2, s1 = b.s + b.w / 2;
      p.holes.push({ s0, s1, y0: B + HIGH, y1: B + HIGH + TALL });
      if (b.low !== 'none') p.holes.push({ s0, s1, y0: B + LOW, y1: B + LOW + TALL });
    }
    for (const o of doors) if (o.wall === p.wall && o.main) {
      o.seat = SEAT;
      p.holes.push({ s0: o.s - o.w / 2 - JAMB, s1: o.s + o.w / 2 + JAMB, y0: o.ground + o.rise, y1: B + LOW + TALL - HEAD });
    }
    for (const o of doors) if (o.wall === p.wall && (o.main || o.wall.e.nx < -0.9)) model.terraces = [...(model.terraces ?? []), { at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 2, hd: 1 }];
    if (p.holes.length) {
      p.skin = { s0: Math.min(...p.holes.map((h) => h.s0)), s1: Math.max(...p.holes.map((h) => h.s1)), y0: Math.min(...p.holes.map((h) => h.y0)), y1: Math.max(...p.holes.map((h) => h.y1)) };
      fit.cuts.push({ ...p.skin });
    }
  }
  plans.set(model, out);
}

const quad = (m: MeshBuf, p: P3[], x: number, y: number, z: number) => m.faceTo(p, x, y, z);
const front = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) => quad(m, [at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const side = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) => quad(m, [at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * k, 0, e.tz * k);

function reveal(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  side(m, e, s0, y0, y1, o0, o1, 1); side(m, e, s1, y0, y1, o0, o1, -1);
  flat(m, e, s0, s1, y1, o0, o1, -1); flat(m, e, s0, s1, y0, o0, o1, 1);
}

function block(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  front(m, e, s0, s1, y0, y1, o1);
  side(m, e, s0, y0, y1, o0, o1, -1); side(m, e, s1, y0, y1, o0, o1, 1);
  flat(m, e, s0, s1, y1, o0, o1, 1); flat(m, e, s0, s1, y0, o0, o1, -1);
}

function architrave(m: MeshBuf, e: Edge, c: number, inner: number, outer: number, y0: number, top: number, head: number, o0: number, o1: number) {
  front(m, e, c - outer, c - inner, y0, top, o1); front(m, e, c + inner, c + outer, y0, top, o1); front(m, e, c - outer, c + outer, top, head, o1);
  side(m, e, c - outer, y0, head, o0, o1, -1); side(m, e, c + outer, y0, head, o0, o1, 1);
  side(m, e, c - inner, y0, top, o0, o1, 1); side(m, e, c + inner, y0, top, o0, o1, -1);
  flat(m, e, c - inner, c + inner, top, o0, o1, -1); flat(m, e, c - outer, c + outer, head, o0, o1, 1);
}

function glass(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, n: number, cols: number, rows: number, frame = FRAME.c, bits: number = TRIM.rail, recess = 0.03, lift = 0.9) {
  const base = k.detail.style.win, w = Math.round((s1 - s0) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20;
  const win: Win = { ...base, mode: MODE.punched, floorH: h, w, h, sill: 0, recess, cols, rows, trim: 0x8a5040, trimBits: bits, frame, frameW: 0.06, group: 1, band: 0, glass: 0x3a4a52, lift, barred: true, uneven: 0 };
  const id = k.kit.id(`abl|${w}|${h}|${cols}|${rows}|${frame}|${bits}|${recess}|${lift}`, win);
  k.m.paint({ s: SURF.plain, c: frame }, id, s1 - s0).wall(e, s0, s1, y0, y1, (n % 40) * (s1 - s0), 0, o);
}

function opening(k: MassSite, p: Plan, b: Bay, y: number, kind: 'glass' | 'louver' | 'vent', n: number) {
  const { m, lod } = k, e = p.wall.e, s0 = b.s - b.w / 2, s1 = b.s + b.w / 2, top = y + TALL;
  const deep = p.open && lod === 0, o = deep ? -DEPTH : lod === 0 ? 0.025 : lod === 1 ? 0.04 : 0.08;
  const wall = p.wall.style.wall, wide = b.w > 1.6;
  const mid = y + (wide ? GLASS : 1.85), bar = y + (wide ? BAR : 0.82);
  if (deep) {
    m.paint({ s: wall.s, c: shade(wall.c, 0.85) });
    side(m, e, s0, y, top, o, 0, 1); side(m, e, s1, y, top, o, 0, -1); flat(m, e, s0, s1, top, o, 0, -1);
  }
  if (kind === 'vent') {
    front(m.paint({ s: SURF.plain, c: 0x2c2a28 }), e, s0, s1, y, top, o);
    if (lod === 0) {
      m.paint({ s: SURF.plain, c: 0x6e675e });
      for (let h = y + 0.1; h < top - 0.15; h += 0.2) quad(m, [at(e, s0 + 0.05, h, o + 0.1), at(e, s1 - 0.05, h, o + 0.1), at(e, s1 - 0.05, h + 0.14, o + 0.01), at(e, s0 + 0.05, h + 0.14, o + 0.01)], e.nx, 1, e.nz);
      front(m, e, s0, s0 + 0.06, y, top, o + 0.1); front(m, e, s1 - 0.06, s1, y, top, o + 0.1); front(m, e, s0, s1, top - 0.06, top, o + 0.1);
    }
  } else if (kind === 'louver') {
    front(m.paint(LOUVER), e, s0, s1, y + 0.75, top, o);
    glass(k, e, s0, s1, y, y + 0.75, o, n, 1, 1, FRAME.c, 0, deep ? 0.03 : 0.1);
  } else {
    glass(k, e, s0, s1, y, mid, o, n, wide ? 2 : 1, 1, FRAME.c, 0, deep ? 0.03 : 0.1);
    front(m.paint(INFILL), e, s0, s1, mid, top, o);
    const drop = [0, 0.55, 0, 0, 0.9, 0.35, 0, 0.7][(n * 5 + 3) % 8];
    if (drop && lod === 0) front(m.paint(BLIND), e, s0 + 0.06, (wide ? b.s : s1) - 0.06, mid - (mid - bar) * drop, mid - 0.04, o + 0.012);
    m.paint(FRAME);
    if (lod === 0) {
      const f = 0.06, t = o + 0.035;
      front(m, e, s0, s1, bar - 0.035, bar + 0.035, t); flat(m, e, s0, s1, bar - 0.035, o, t, -1);
      front(m, e, s0, s1, mid - 0.04, mid + 0.05, t); flat(m, e, s0, s1, mid - 0.04, o, t, -1);
      front(m, e, s0, s1, top - f, top, t);
      front(m, e, s0, s0 + f, mid + 0.05, top - f, t); front(m, e, s1 - f, s1, mid + 0.05, top - f, t);
      if (wide) { front(m, e, b.s - 0.05, b.s + 0.05, y, top - f, t); side(m, e, b.s - 0.05, y, top - f, o, t, -1); side(m, e, b.s + 0.05, y, top - f, o, t, 1); }
    } else if (p.open) front(m, e, s0, s1, bar - 0.04, bar + 0.04, o + 0.02);
  }
  if (lod === 0) {
    m.paint(STONE);
    block(m, e, s0 - 0.08, s1 + 0.08, y - 0.13, y, deep ? o : 0, 0.08);
  } else if (lod === 1) front(m.paint(STONE), e, s0 - 0.07, s1 + 0.07, y - 0.12, y, o + 0.02);
}

function farStrip(k: MassSite, p: Plan, b: Bay, y: number, n: number) {
  const e = p.wall.e, w = Math.round(b.w * 20) / 20, fh = HIGH - LOW, s0 = b.s - b.w / 2, s1 = b.s + b.w / 2, G = b.w > 1.6 ? GLASS : 1.85;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: fh, w, h: G, sill: 0, recess: 0.1, cols: 1, rows: 2, trim: 0x8a5040, trimBits: 0, frame: FRAME.c, frameW: 0.06, group: 1, band: 0, glass: 0x3a4a52, uneven: 0 };
  const id = k.kit.id(`ablfar|${w}`, win), rows = b.low === 'none' ? 1 : 2;
  k.m.paint(p.wall.style.wall, id, b.w).wall(e, s0, s1, y, y + (rows - 1) * fh + G, (n % 40) * b.w, 0, 0.08);
  for (let i = 0; i < rows; i++) front(k.m.paint(INFILL), e, s0, s1, y + i * fh + G, y + i * fh + TALL, 0.1);
}

function basement(k: MassSite, p: Plan, b: Bay, B: number, n: number) {
  const { m, lod } = k, e = p.wall.e, [s0, s1] = baseSpan(b), y0 = B + BASE0, y1 = B + BASE1;
  const o = lod === 0 ? 0.015 : 0.04, wall = p.wall.style.wall;
  if (lod === 0) reveal(m.paint({ s: wall.s, c: shade(wall.c, 0.85) }), e, s0, s1, y0, y1, o, PROUD);
  if (b.base === 'louver') front(m.paint(LOUVER_D), e, s0, s1, y0, y1, o);
  else if (b.base === 'block') {
    front(m.paint(BLOCK), e, s0, s1, y0, y1, o);
    if (lod === 0) {
      const f = o + 0.012, cols = 7, rows = 4;
      m.paint(MORTAR);
      for (let i = 1; i < cols; i++) { const s = s0 + ((s1 - s0) * i) / cols; front(m, e, s - 0.015, s + 0.015, y0, y1, f); }
      for (let j = 1; j < rows; j++) { const h = y0 + ((y1 - y0) * j) / rows; front(m, e, s0, s1, h - 0.015, h + 0.015, f); }
      m.paint(FRAME);
      front(m, e, s0, s1, y1 - 0.05, y1, f + 0.01); front(m, e, s0, s0 + 0.05, y0, y1, f + 0.01); front(m, e, s1 - 0.05, s1, y0, y1, f + 0.01);
    }
  } else glass(k, e, s0, s1, y0, y1, o, n, 2, 1, 0xc4c6c2, 0, 0.03, 0.5);
  if (lod === 0 && b.rail && k.fine) {
    m.paint(IRON);
    const a = s0 - 0.2, c = s1 + 0.2, out = 0.6, t = y1 + 0.1;
    for (const h of [t, t - 0.4]) {
      m.beam(at(e, a, h, out), at(e, c, h, out), 0.045);
      for (const s of [a, c]) { side(m, e, s, h - 0.022, h + 0.022, 0, out, 1); side(m, e, s, h - 0.022, h + 0.022, 0, out, -1); }
    }
    for (const s of [a, c]) m.beam(at(e, s, B - 0.3, out), at(e, s, t, out), 0.05);
  }
}

function keystone(k: MassSite, e: Edge, s: number, y0: number, y1: number) {
  const { m } = k, o = 0.06;
  m.paint(STONE);
  const A = (d: number): P3[] => [at(e, s - 0.12, y0, d), at(e, s + 0.12, y0, d), at(e, s + 0.16, y1, d), at(e, s - 0.16, y1, d)];
  const f = A(o), r = A(0);
  quad(m, f, e.nx, 0, e.nz);
  if (k.lod) return;
  quad(m, [r[0], f[0], f[3], r[3]], -e.tx, 0, -e.tz); quad(m, [r[1], f[1], f[2], r[2]], e.tx, 0, e.tz); quad(m, [r[0], r[1], f[1], f[0]], 0, -1, 0);
}

function lantern(m: MeshBuf, e: Edge, s: number, y: number) {
  block(m.paint(IRON), e, s - 0.06, s + 0.06, y - 0.05, y + 0.35, 0, 0.05);
  m.ebox(e, s - 0.08, s + 0.08, y + 0.02, y + 0.28, 0.1, 0.26);
  front(m.paint(LAMP), e, s - 0.05, s + 0.05, y + 0.06, y + 0.24, 0.27);
  m.paint(IRON).ebox(e, s - 0.1, s + 0.1, y + 0.28, y + 0.32, 0.08, 0.28);
}

function leaves(k: MassSite, o: Door, off: number) {
  const { m } = k, e = o.wall.e, y = o.ground + o.rise, lw = o.w / 2;
  for (let i = 0; i < 2; i++) {
    const a = o.s - o.w / 2 + i * lw;
    front(m.paint(WHITE), e, a + 0.005, a + lw - 0.005, y, y + o.h, off);
    const g0 = a + 0.13, g1 = a + lw - 0.13, h0 = y + o.h * 0.42, h1 = y + o.h - 0.14;
    glass(k, e, g0, g1, h0, h1, off + 0.01, 0, 2, 3, WHITE.c, 0, 0.02, 1.0);
    if (k.lod === 0) {
      block(m.paint({ s: SURF.plain, c: 0xd6d5cd }), e, g0 + 0.02, g1 - 0.02, y + 0.25, h0 - 0.15, off, off + 0.02);
      const pull = i ? a + 0.07 : a + lw - 0.07;
      block(m.paint({ s: SURF.metal, c: 0x8a7a58 }), e, pull - 0.02, pull + 0.02, y + 0.85, y + 1.2, off, off + 0.05);
    }
  }
  front(m.paint({ s: SURF.plain, c: 0x55534e }), e, o.s - 0.008, o.s + 0.008, y, y + o.h, off + 0.005);
}

function entrance(k: MassSite, o: Door, B: number) {
  const { m, lod } = k, e = o.wall.e, c = o.s, y = o.ground + o.rise, head = B + LOW + TALL, top = head - HEAD;
  const inner = o.w / 2 + JAMB, back = SEAT + 0.1;
  if (lod === 2) { front(m.paint(STONE), e, c - OUTER, c + OUTER, y, head, 0.08); front(m.paint({ s: SURF.plain, c: 0x6a6c6a }), e, c - inner, c + inner, y, top, 0.12); return; }
  if (lod === 1) {
    front(m.paint(STONE), e, c - OUTER, c + OUTER, y, head, 0.05);
    front(m.paint(WHITE), e, c - inner, c + inner, y, top, 0.08);
    leaves(k, o, 0.1);
    glass(k, e, c - o.w / 2 + 0.06, c + o.w / 2 - 0.06, y + o.h + 0.1, top - 0.1, 0.1, 0, 6, 1, WHITE.c, 0, 0.02, 2.6);
    return;
  }
  const lip = inner + 0.12, face = 0.08, neck = back + 0.2;
  m.paint(STONE_IN);
  side(m, e, c - inner, y, top, back, neck, 1); side(m, e, c + inner, y, top, back, neck, -1);
  flat(m, e, c - inner, c + inner, top, back, neck, -1);
  for (const d of [-1, 1]) quad(m, [at(e, c + d * inner, y, neck), at(e, c + d * lip, y, face), at(e, c + d * lip, top + 0.1, face), at(e, c + d * inner, top, neck)], e.nx - d * e.tx, 0, e.nz - d * e.tz);
  quad(m, [at(e, c - inner, top, neck), at(e, c + inner, top, neck), at(e, c + lip, top + 0.1, face), at(e, c - lip, top + 0.1, face)], e.nx, -1, e.nz);
  front(m.paint(WHITE), e, c - inner, c + inner, y, top, back + 0.07);
  leaves(k, o, back + 0.08);
  const t0 = y + o.h + 0.1;
  glass(k, e, c - o.w / 2 + 0.06, c + o.w / 2 - 0.06, t0, top - 0.1, back + 0.085, 0, 6, 1, WHITE.c, 0, 0.02, 2.6);
  block(m.paint(WHITE), e, c - inner, c + inner, t0 - 0.12, t0, back + 0.07, back + 0.13);
  m.paint(STONE);
  architrave(m, e, c, lip, OUTER, y, top + 0.1, head, 0, face);
  architrave(m, e, c, OUTER - 0.14, OUTER, y, head - 0.14, head, face, face + 0.07);
  architrave(m, e, c, lip, lip + 0.06, y, top + 0.1, top + 0.16, face, face + 0.03);
  m.paint({ s: SURF.dressed, c: 0x8f8878 });
  const ty = (top + 0.16 + head - 0.14) / 2;
  for (let i = 0; i < 18; i++) {
    if (i === 5) continue;
    const s = c - 0.63 + i * 0.07;
    front(m, e, s, s + 0.045, ty - 0.045, ty + 0.045, face + 0.006);
  }
  m.paint(STONE);
  for (const d of [-1, 1]) { const a = c + d * lip, b = c + d * (OUTER + 0.03); block(m, e, Math.min(a, b), Math.max(a, b), y, y + 0.28, 0, face + 0.1); }
  lantern(m, e, c - 1.95, y + 1.85); lantern(m, e, c + 1.95, y + 1.85);
}

function westDoor(k: MassSite, o: Door) {
  const { m, lod } = k, e = o.wall.e, c = o.s, y = o.ground + o.rise;
  if (lod === 2) return;
  leaves(k, o, 0.18);
  m.paint(WHITE); architrave(m, e, c, o.w / 2, o.w / 2 + 0.16, y, y + o.h, y + o.h + 0.16, 0, 0.22);
  const hw = 1.9, d = 2.4, hi = y + o.h + 1.15, lo = y + o.h + 0.4, hip = 0.7;
  const L0 = at(e, c - hw, lo, 0), L1 = at(e, c - hw, lo, d), R1 = at(e, c + hw, lo, d), R0 = at(e, c + hw, lo, 0);
  const T0 = at(e, c - hw + hip, hi, 0), T1 = at(e, c + hw - hip, hi, 0);
  m.paint(COPPER);
  quad(m, [T0, T1, R1, L1], e.nx, 2, e.nz);
  quad(m, [T0, L1, L0], -e.tx, 2, -e.tz); quad(m, [T1, R0, R1], e.tx, 2, e.tz);
  flat(m.paint({ s: SURF.plain, c: 0xc8c8c0 }), e, c - hw, c + hw, lo - 0.1, 0, d, -1);
  block(m.paint(WHITE), e, c - hw, c + hw, lo - 0.16, lo + 0.02, 0, d + 0.02);
  if (lod === 0) for (const s of [-1, 1]) m.paint(IRON).beam(at(e, c + s * (hw - 0.25), y + o.h - 0.6, 0), at(e, c + s * (hw - 0.25), lo - 0.1, d - 0.4), 0.05);
}

function flight(k: MassSite, o: Door) {
  const main = o.main, hw = main ? OUTER + 0.2 : 1.3;
  if (!main && o.wall.e.nx > -0.9) return;
  D.steps(k, o.wall, { s0: o.s - hw, s1: o.s + hw, top: o.ground + o.rise, ground: o.ground, out: main ? SEAT + 0.1 : 0, landing: main ? 1.1 : 1.4, tread: 0.32, nosing: true,
    rails: 'both', rail: main ? 'iron' : 'bars', railColor: main ? IRON : { s: SURF.plain, c: 0xc9a227 }, color: { s: SURF.concrete, c: 0xb9b4a8 } });
}

function plinth(k: MassSite, list: Plan[], B: number) {
  const { m } = k, ring = k.mass.poly[0], walls = k.detail.walls, wall = k.detail.style.wall;
  const brick: Surf = { s: wall.s, c: wall.c };
  const hidden = (i: number) => walls[i].runs.filter((r) => r.hide > B + 1).map((r): [number, number] => [r.s0, r.s1]);
  const doors = (i: number) => k.doors.filter((d) => d.wall === walls[i]).map((d): [number, number] => { const h = d.main ? OUTER : d.w / 2 + 0.2; return [d.s - h, d.s + h]; });
  const frac = (i: number, g: [number, number][]) => g.map(([a, b]): [number, number] => [a / walls[i].e.len, b / walls[i].e.len]);
  const solid = (i: number) => frac(i, [...hidden(i), ...doors(i)]);
  const holed = (i: number) => frac(i, [...hidden(i), ...doors(i), ...list[i].bays.filter((b) => b.base !== 'none').map(baseSpan)]);
  m.paint(FOOT).sweep(ring, [[PROUD + 0.01, B - 0.4], [PROUD + 0.01, B + FOOTING]], undefined, solid);
  m.paint(brick, 0, k.gr);
  m.sweep(ring, [[PROUD, B + FOOTING], [PROUD, B + BASE1]], undefined, holed);
  m.sweep(ring, [[PROUD, B + BASE1], [PROUD, B + COURSE], [0, B + COURSE + 0.1]], undefined, solid);
  for (let i = 0; i < walls.length; i++) for (const [a, b] of doors(i)) { side(m, walls[i].e, a, B - 0.4, B + COURSE, 0, PROUD, 1); side(m, walls[i].e, b, B - 0.4, B + COURSE, 0, PROUD, -1); }
}

function rooftop(k: MassSite, y: number) {
  const { m } = k;
  m.paint(DUCT);
  for (const [x, z] of [[128.2, 708.6], [127.6, 716.2], [146.8, 705.6], [142.6, 717.2], [151.2, 715.4], [141.2, 699.8]]) {
    m.box(x, y, z, 0.7, 0.45, 0.7);
    m.cyl(x, y + 0.45, z, 0.28, 0.42, 0.3, 6, false); m.cyl(x, y + 0.75, z, 0.42, 0.1, 0.22, 6, false);
  }
  m.box(134.2, y, 713.4, 2.6, 0.5, 0.6);
  m.box(133.2, y, 715.2, 0.6, 0.5, 3.0);
  m.box(154.2, y, 710.2, 1.2, 0.8, 1.4);
  m.paint(LOUVER_D).box(126.2, y, 706.4, 1.2, 0.6, 1.6);
}

function draw(k: MassSite) {
  const { m, lod, mass } = k;
  if (k.index !== 0) {
    if (lod === 2) return;
    for (const w of k.detail.walls) if (lod === 0 && Math.abs(w.e.nz) > 0.9) front(m.paint(LOUVER_D), w.e, w.e.len / 2 - 1.6, w.e.len / 2 + 1.6, mass.y0 + 1.2, mass.y0 + 2.6, 0.03 + lod * 0.03);
    if (mass.part === 1) {
      const [x0, z0] = [mass.poly[0].reduce((v, p) => Math.min(v, p[0]), Infinity), mass.poly[0].reduce((v, p) => Math.min(v, p[1]), Infinity)];
      const y = mass.y1, a = x0 + 3.2, b = a + 2.8, c = z0 + 2.4, d = c + 2.2, t = y + 1.4;
      m.paint({ s: SURF.plain, c: 0x9a9a96 });
      quad(m, [[a, t, c], [b, t, c], [b, t, d], [a, t, d]], 0, 1, 0);
      quad(m, [[a, y, c], [b, y, c], [b, t, c], [a, t, c]], 0, 0, -1); quad(m, [[a, y, d], [b, y, d], [b, t, d], [a, t, d]], 0, 0, 1);
      quad(m, [[a, y, c], [a, y, d], [a, t, d], [a, t, c]], -1, 0, 0); quad(m, [[b, y, c], [b, y, d], [b, t, d], [b, t, c]], 1, 0, 0);
    }
    return;
  }
  const B = mass.y0, list = plans.get(k.model);
  if (!list) return;
  const ring = mass.poly[0], walls = k.detail.walls;
  const skip = (y: number) => (i: number) => { let h = 0; for (const r of walls[i].runs) if (r.hide > y) h += r.s1 - r.s0; return h > walls[i].e.len * 0.5; };
  const course = (y: number, h: number, d: number) => {
    m.paint(STONE);
    if (lod === 0) m.sweep(ring, [[0, y], [d, y], [d, y + h], [0, y + h + 0.02]], skip(y));
    else m.sweep(ring, [[d + lod * 0.04, y], [d + lod * 0.04, y + h]], skip(y));
  };
  for (const o of k.doors) flight(k, o);
  course(B + BELT, 0.4, 0.05);
  course(B + UPPER, 0.24, 0.05);
  if (lod === 0) { plinth(k, list, B); rooftop(k, mass.y1); }
  else if (lod === 1) m.paint(FOOT).sweep(ring, [[0.03, B - 0.4], [0.03, B + FOOTING]], skip(B + 1));
  let n = 0;
  for (const p of list) {
    const e = p.wall.e, S = p.skin;
    if (S) {
      m.paint(p.wall.style.wall, 0, k.gr);
      if (lod === 0) m.cuts = { e, list: p.holes };
      m.wall(e, S.s0, S.s1, S.y0, S.y1, S.s0, S.y0 - B);
      m.cuts = null;
    }
    for (const b of p.bays) {
      n += 3;
      if (lod === 2) {
        const lo = b.low === 'none' ? HIGH : LOW;
        farStrip(k, p, b, B + lo, n);
        continue;
      }
      opening(k, p, b, B + HIGH, 'glass', n);
      if (b.low !== 'none') {
        opening(k, p, b, B + LOW, b.low ?? 'glass', n + 1);
        if (b.key && lod < 2) keystone(k, e, b.s, B + LOW + TALL, B + BELT);
        if (b.ac && lod === 0) {
          const s = b.s - b.w / 2 + 0.45, y = B + LOW + (b.ac === 'high' ? 1.85 - 0.48 : 0.08);
          m.paint({ s: SURF.plain, c: 0xc9c7bf }).ebox(e, s - 0.32, s + 0.32, y, y + 0.4, -DEPTH, 0.3);
          front(m.paint({ s: SURF.louver, c: 0x8d8d88 }), e, s - 0.27, s + 0.27, y + 0.05, y + 0.35, 0.31);
        }
      }
      if (b.base !== 'none' && lod < 2) basement(k, p, b, B, n + 2);
    }
    if (p.pipe !== undefined && lod < 2) {
      const [x, , z] = at(e, p.pipe, 0, 0.16), s = p.pipe, t = B + UPPER;
      m.paint(PIPE);
      if (lod === 1) { front(m, e, s - 0.07, s + 0.07, B, t, 0.16); continue; }
      m.cyl(x, B - 0.3, z, 0.075, 0.075, UPPER - 0.1, 6, false);
      m.cyl(x, t - 0.45, z, 0.08, 0.26, 0.4, 6, false); m.cyl(x, t - 0.05, z, 0.26, 0.26, 0.25, 6, true);
      m.cyl(x, B - 0.3, z, 0.1, 0.1, 1.5, 6, true);
      for (const h of [3.4, 5.0, 7.4]) block(m, e, s - 0.1, s + 0.1, B + h, B + h + 0.06, 0, 0.25);
    }
  }
  for (const o of k.doors) {
    if (o.main) entrance(k, o, B);
    else if (o.wall.e.nx < -0.9) westDoor(k, o);
  }
}

export default {
  id: 'osm:way/137480108',
  keepCorrections: true,
  style(st) { st.exact = true; st.bands = false; st.cornice = 0; st.plinthH = 0; },
  arrange,
  draw,
  collide(k) { if (k.index === 0) for (const o of k.doors) flight(k, o); },
} satisfies Site;
