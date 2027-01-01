import { craftDoor } from '../realism/mf-craft-doors.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import { ALL, B, L, R, T, paint, type Brush } from '../realism/mf-parts-core.ts';
import type { KitWall, SiteKit, Surf } from '../realism/mf-site-kit.ts';
import { SURF } from './_api.ts';

export interface Look { siding: Surf; roof: Surf; trim: Surf; rail: Surf; soffit: Surf; deck: Surf; pale: Surf; glow: Surf }

export function look(k: SiteKit, w: KitWall): Look {
  return {
    siding: w.finish, roof: k.masses.find((q) => q.index === w.mass)!.roofFinish,
    trim: paint(0x3f3e3e), rail: paint(0x3a3d40), soffit: paint(0x7c776f), deck: paint(0x8f8b84, SURF.concrete),
    pale: paint(0xcfc6b6), glow: paint(0xffd29a, SURF.lamp),
  };
}

export function slope(k: SiteKit, w: KitWall, s: number) {
  const [x, , z] = w.at(s, 0, -2);
  return Math.max(0.2, (k.roofAt(x, z) - w.top) / 2);
}

export function gable(g: Brush, p: Look, c: number, half: number, y: number, rise: number, o: number, back: number, closed = true) {
  const pitch = rise / half, peak = y + rise;
  g.use(p.siding).poly([[c - half, y], [c + half, y], [c, peak]], o);
  const far = g.lod > 1, e = far ? 0 : 0.22, f = o + (far ? 0 : 0.25), t = 0.2;
  const drop = e * pitch;
  for (const d of [-1, 1]) {
    const x = c + d * (half + e), lift = 0.04;
    g.use(p.roof).quad([x, y - drop + lift, f, c, peak + lift, f, c, peak + lift, -back, x, y - drop + lift, -back], d * pitch, 1, 0);
    if (far) continue;
    g.use(p.trim);
    g.quad([x, y - drop - t, f, c, peak - t, f, c, peak + lift, f, x, y - drop + lift, f], 0, 0, 1);
    g.quad([x, y - drop - t, f, c, peak - t, f, c, peak - t, o, x, y - drop - t, o], -d * pitch, -1, 0, 0.7);
    const end = o > 0.1 ? 0 : -0.4;
    g.quad([x, y - drop - t, f, x, y - drop - t, end, x, y - drop + lift, end, x, y - drop + lift, f], d, 0, 0, 0.9);
    if (g.hi) g.quad([x, y - drop - t, f, x, y - drop - t, end, c + d * half, y - drop - t, end, c + d * half, y - drop - t, f], 0, -1, 0, 0.7);
    if (o > 0.1) g.use(p.siding).quad([c + d * half, y - drop - t, o, c + d * half, y - drop - t, 0, c + d * half, y, 0, c + d * half, y, o], d, 0, 0);
  }
  if (closed && !far) g.use(p.trim).box(c - half - 0.05, c + half + 0.05, y - 0.22, y + 0.02, o - 0.2, o + 0.08, 0, g.hi ? ALL : B);
}

const PICKET = paint(0x5a5c5e);

export function guard(g: Brush, p: Look, s0: number, s1: number, y: number, o: number, h = 1.05, rear = false) {
  const lo = y + 0.1, hi = y + h - 0.05;
  g.use(p.rail);
  if (!g.close) {
    g.front(s0, s1, hi - 0.02, y + h + 0.02, o + 0.01);
    g.use(p.rail, 1.7).front(s0, s1, lo, hi - 0.02, o);
    g.use(p.rail);
    return;
  }
  g.block(s0, s1, hi, y + h + 0.005, o - 0.03, o + 0.03, 0, 1, T | B);
  g.block(s0, s1, lo, lo + 0.035, o - 0.02, o + 0.02, 0, 1, T);
  const n = Math.round((s1 - s0) / (rear ? 0.4 : 0.13));
  g.use(PICKET);
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; g.front(s - 0.014, s + 0.014, lo + 0.035, hi, o); }
  g.use(p.rail);
  const posts = Math.max(1, Math.round((s1 - s0) / 1.6));
  for (let i = 1; i < posts; i++) g.post(s0 + ((s1 - s0) * i) / posts, 0.045, y, hi, o + 0.025, o - 0.025);
}

export function sconce(g: Brush, p: Look, s: number, y: number) {
  const o = 0.13, q = Math.PI / 4;
  if (!g.close) {
    g.use(p.glow).front(s - 0.06, s + 0.06, y - 0.1, y + 0.1, o);
    g.use(p.rail).front(s - 0.08, s + 0.08, y + 0.1, y + 0.16, o + 0.01);
    return;
  }
  g.use(p.rail).front(s - 0.05, s + 0.05, y - 0.13, y + 0.13, 0.015);
  g.quad([s - 0.015, y, 0, s + 0.015, y, 0, s + 0.015, y, o, s - 0.015, y, o], 0, -1, 0);
  g.lathe(s, o, [[0, y - 0.17], [0.07, y - 0.1]], 4, 1, true, q);
  g.lathe(s, o, [[0.12, y + 0.1], [0, y + 0.2]], 4, 1, true, q);
  for (const d of [-1, 1]) g.front(s + d * 0.06 - 0.008, s + d * 0.06 + 0.008, y - 0.1, y + 0.1, o + 0.075);
  g.use(p.glow).lathe(s, o, [[0.065, y - 0.1], [0.095, y + 0.1]], 4, 1, true, q);
}

type Piece =
  | ['seat', craft.SeatKind, number, number, number, number, number?, number?]
  | ['table', craft.TableKind, number, number, number?]
  | ['extra', craft.ExtraKind, number, number, number?]
  | ['towel', number, number, number]
  | ['line', number, number]
  | ['lights']
  | ['totes', number, number, number]
  | ['umbrella', number, number, number];
const WHITE = 0xe4e2da, IRON = 0x34363a;
const seat = (k: craft.SeatKind, x: number, o: number, fx: number, fo: number, c?: number, w?: number): Piece => ['seat', k, x, o, fx, fo, c, w];
const SETS: Piece[][] = [
  [seat('folding', -0.65, 1.0, 1, 0.2, WHITE), ['table', 'square', 0, 1.0, 0.3], seat('folding', 0.65, 1.0, -1, 0.2, WHITE)],
  [seat('lounge', 0, 0.55, 0, 1, 0xd8d0bc, 1.6), ['table', 'coffee', 0, 1.2], ['lights']],
  [['extra', 'bike', 0.3, 0.2, 0xb03a30], ['towel', -0.9, 0.7, 0x4a6494]],
  [seat('lounge', -0.6, 0.9, 0.3, 1, WHITE), seat('lounge', 0.6, 0.9, -0.3, 1, WHITE)],
  [['extra', 'grill', 0.9, 1.0], ['extra', 'cooler', 0.1, 0.4, 0x2f5f9a], seat('folding', -0.8, 1.0, 0.6, 1, 0x5f8a68)],
  [['line', 0, 0xc8964e], ['towel', 1.2, 0.6, 0x4f8c94]],
  [seat('rocker', -0.6, 0.9, 0.6, 1), seat('lounge', 0.7, 0.9, -0.6, 1, 0x6a7a6a)],
  [],
  [['umbrella', 1.1, 1.1, 0x8e4a40], ['table', 'square', 0.3, 0.9], seat('slat', -0.5, 0.9, 1, 0.1)],
  [['totes', 1.0, 0.5, 0x6f7f8f], ['totes', 0.2, 0.6, 0x4a6a50], ['extra', 'cooler', -0.7, 0.8, 0xa8322c]],
  [seat('folding', -0.5, 0.9, 0.2, 1, IRON), seat('folding', 0.5, 1.0, -0.3, 1, IRON), ['towel', -1.2, 0.6, 0xb05a48]],
  [seat('lounger', 0, 1.0, 1, 0, 0x7f8c99), ['extra', 'cooler', 1.1, 0.4]],
  [seat('lounge', -0.7, 0.95, 1, 0.3, 0xa8a08a), ['table', 'round', 0.3, 0.9]],
  [['towel', -0.6, 0.9, 0xdedbd2], ['towel', 0.4, 0.6, 0x5f8a68], seat('folding', 1.0, 0.7, -0.5, 1, 0x4a6494)],
];
const ORDER = [0, 5, 3, 7, 1, 10, 2, 8, 13, 6, 7, 11, 4, 12, 9, 0, 1, 13, 6, 9, 10, 5, 3, 7, 12, 4, 11, 5];

function furnish(g: Brush, c: number, y: number, front: number, roof: number, half: number, i: number) {
  const w = g.w, base = { solid: false, over: true };
  for (const it of SETS[ORDER[i % ORDER.length]]) {
    switch (it[0]) {
      case 'seat': {
        const [, kind, x, o, fx, fo, col, width] = it, l = Math.hypot(fx, fo), soft = kind === 'lounge' || kind === 'lounger' || kind === 'folding';
        if (g.close) craft.seat(w, [c + x, y, o], { ...base, kind, face: [fx / l, fo / l], width, ...(col === undefined ? {} : soft ? { cloth: paint(col) } : { surf: paint(col) }) });
        break;
      }
      case 'table': if (g.close) craft.table(w, [c + it[2], y, it[3]], { ...base, kind: it[1], size: it[4] ?? (it[1] === 'bistro' ? 0.3 : 0.4) }); break;
      case 'extra': if (g.close) craft.extra(w, [c + it[2], y, it[3]], it[1], { ...base, ...(it[4] === undefined ? {} : { surf: paint(it[4]) }) }); break;
      case 'towel': {
        const s = c + it[1], a = s - it[2] / 2, b = s + it[2] / 2, t = y + 1.07;
        g.use(paint(it[3])).front(a, b, t - 0.7, t, front + 0.05, 0.8, 1);
        g.quad([a, t, front + 0.05, b, t, front + 0.05, b, t, front - 0.05, a, t, front - 0.05], 0, 1, 0);
        g.use(paint(0xe4e0d6)).front(a, b, t - 0.6, t - 0.52, front + 0.06);
        break;
      }
      case 'line': {
        const t = roof - 0.6, o = 0.8;
        g.use(paint(0xcfcfcf)).front(c - 1.1, c + 1.1, t - 0.01, t + 0.01, o);
        for (const d of [-1.1, 1.1]) g.front(c + d - 0.01, c + d + 0.01, t, roof, o);
        g.use(paint(it[2])).front(c - 1.0, c - 0.4, t - 0.8, t, o + 0.01, 0.8, 1);
        g.use(paint(0xe6e4de)).front(c - 0.3, c + 0.2, t - 0.65, t, o + 0.01, 0.8, 1);
        g.use(paint(0x4a5a78)).front(c + 0.35, c + 0.95, t - 0.75, t, o + 0.01, 0.8, 1);
        break;
      }
      case 'lights': {
        if (!g.close) break;
        const o = front - 0.12, n = 12;
        for (let j = 0; j < n; j++) {
          const s = c - half + (2 * half * (j + 0.5)) / n, u = ((j % 4) + 0.5) / 4, h = roof - 0.08 - 0.8 * u * (1 - u);
          g.use(paint(0xffc98a, SURF.lamp)).front(s - 0.035, s + 0.035, h - 0.07, h, o);
        }
        break;
      }
      case 'totes': {
        const s = c + it[1], o = it[2];
        g.use(paint(it[3])).cube(s - 0.35, s + 0.35, y, y + 0.36, o - 0.22, o + 0.22, 0, L | R | T);
        g.use(paint(0x8a8478)).cube(s - 0.3, s + 0.32, y + 0.36, y + 0.7, o - 0.2, o + 0.2, 0, L | R | T);
        break;
      }
      case 'umbrella': {
        const s = c + it[1], o = it[2];
        g.use(paint(IRON)).cyl(s, o, y, y + 0.08, 0.2, 6);
        g.use(paint(0x8a7a66)).bar([s, y, o], [s, y + 2.2, o], 0.035);
        g.use(paint(it[3])).lathe(s, o, [[0.02, y + 1.15], [0.14, y + 1.3], [0.09, y + 1.7], [0.02, y + 2.2]], 8);
        break;
      }
      default: { const never: never = it; return never; }
    }
  }
}

export function stack(g: Brush, p: Look, c: number, half: number, floors: number[], top: number, D: number, rise: number, back: number, i: number, split = 0) {
  const a = c - half, b = c + half, t = 0.15, y0 = floors[0] - 0.2, far = g.lod > 1;
  g.use(p.siding);
  if (far) {
    g.quad([a, y0, D, a, top, D, a, top, 0, a, y0, 0], -1, 0, 0);
    g.quad([b, y0, D, b, top, D, b, top, 0, b, y0, 0], 1, 0, 0);
  } else {
    g.quad([a, y0, D - 0.05, a, y0, 0, a, top, 0, a, top, D - 0.05], -1, 0, 0);
    g.quad([b, y0, D - 0.05, b, y0, 0, b, top, 0, b, top, D - 0.05], 1, 0, 0);
    g.use(p.siding, 0.9);
    g.quad([a + t, y0, D - 0.05, a + t, y0, 0, a + t, top, 0, a + t, top, D - 0.05], 1, 0, 0, 0.9, 0.6);
    g.quad([b - t, y0, D - 0.05, b - t, y0, 0, b - t, top, 0, b - t, top, D - 0.05], -1, 0, 0, 0.9, 0.6);
    g.use(p.trim);
    g.block(a - 0.01, a + t + 0.01, y0 - 0.01, top, D - 0.05, D + 0.02, 0, 1, g.hi ? L | R | B : 0);
    g.block(b - t - 0.01, b + 0.01, y0 - 0.01, top, D - 0.05, D + 0.02, 0, 1, g.hi ? L | R | B : 0);
  }
  floors.forEach((f, j) => {
    g.use(p.pale);
    if (far) { g.front(a, b, f - 0.2, f + 0.05, D); g.use(p.rail).front(a, b, f + 0.9, f + 1.1, D); return; }
    g.block(a + t, b - t, f - 0.1, f + 0.05, D - 0.2, D, 0, 1, g.hi ? T : 0);
    g.use(p.trim).front(a + t, b - t, f - 0.2, f - 0.1, D - 0.03);
    if (g.hi) g.quad([a + t, f - 0.1, D - 0.03, b - t, f - 0.1, D - 0.03, b - t, f - 0.1, D, a + t, f - 0.1, D], 0, -1, 0);
    g.use(p.soffit);
    const l = f === floors[0] ? a : a + t, r = f === floors[0] ? b : b - t;
    g.quad([l, f - 0.2, 0, r, f - 0.2, 0, r, f - 0.2, D - 0.03, l, f - 0.2, D - 0.03], 0, -1, 0, 0.8, 1);
    joists(g, p, a + t, b - t, f - 0.2, D - 0.1);
    g.use(p.deck).quad([a + t, f + 0.05, 0, b - t, f + 0.05, 0, b - t, f + 0.05, D - 0.2, a + t, f + 0.05, D - 0.2], 0, 1, 0, 0.6, 0.95);
    if (split) { guard(g, p, a + t, c - split, f + 0.05, D - 0.08); guard(g, p, c + split, b - t, f + 0.05, D - 0.08); return; }
    guard(g, p, a + t, b - t, f + 0.05, D - 0.08);
    if (g.hi) {
      sconce(g, p, c - 0.51, f + 1.95);
      furnish(g, c + 0.85, f + 0.05, D - 0.08, j + 1 < floors.length ? floors[j + 1] - 0.2 : top - 0.2, 1.4, i * 2 + j);
    }
  });
  if (split) {
    g.use(p.siding).front(c - split, c + split, y0, top, D + 0.01);
    if (!far) {
      g.use(p.siding, 0.9);
      g.quad([c - split, y0, D + 0.01, c - split, y0, 0, c - split, top, 0, c - split, top, D + 0.01], -1, 0, 0, 0.9, 0.6);
      g.quad([c + split, y0, D + 0.01, c + split, y0, 0, c + split, top, 0, c + split, top, D + 0.01], 1, 0, 0, 0.9, 0.6);
    }
  }
  if (!far) { g.use(p.soffit).quad([a, top - 0.2, 0, b, top - 0.2, 0, b, top - 0.2, D, a, top - 0.2, D], 0, -1, 0, 0.8, 1); joists(g, p, a + t, b - t, top - 0.2, D - 0.2); }
  gable(g, p, c, half, top, rise, D, back);
}

function joists(g: Brush, p: Look, a: number, b: number, y: number, D: number) {
  if (!g.hi) return;
  const n = 4;
  g.use(p.soffit, 0.78);
  for (let i = 1; i < n; i++) {
    const s = a + ((b - a) * i) / n, lo = y - 0.1;
    g.quad([s - 0.04, lo, 0, s + 0.04, lo, 0, s + 0.04, lo, D, s - 0.04, lo, D], 0, -1, 0, 0.8);
    if (g.close) for (const d of [-1, 1]) g.quad([s + d * 0.04, lo, 0, s + d * 0.04, lo, D, s + d * 0.04, y, D, s + d * 0.04, y, 0], d, 0, 0, 0.8);
  }
}

export function band(g: Brush, p: Look, s0: number, s1: number, y: number) {
  if (!g.hi) { g.use(p.trim).front(s0, s1, y - 0.22, y + 0.06, 0.07); return; }
  g.use(p.trim).box(s0, s1, y - 0.22, y + 0.06, 0, 0.07, 0, ALL);
}

export function spout(g: Brush, p: Look, s: number, y0: number, y1: number) {
  if (g.lod > 1) return;
  g.use(p.pale);
  if (!g.hi) { g.front(s - 0.06, s + 0.06, y0, y1, 0.1); return; }
  g.post(s, 0.09, y0 + 0.2, y1 - 0.5, 0.16, 0.08);
  g.bar([s, y1 - 0.5, 0.12], [s, y1 - 0.15, 0.42], 0.09);
  g.bar([s, y0 + 0.22, 0.12], [s, y0 + 0.06, 0.36], 0.09);
}

export function entrances(w: KitWall) {
  if (w.kit.col || w.kit.lod > 1) return;
  for (const d of w.doors) {
    const W = d.s1 - d.s0;
    if (W > 1.1 && W < 1.3 && !d.main) craftDoor(w, d, { kind: 'french', leaves: 1, lights: [1, 1], sidelights: [0.25, 0], inside: true, color: 0x34373a, frame: 0x2a2c2f, handle: 'lever', metal: 0xa9adb0, solid: false });
    else if (W > 1.3 && W < 1.7 && !d.main) craftDoor(w, d, { kind: 'french', leaves: 2, lights: [1, 1], color: 0x34373a, frame: 0x2a2c2f, handle: 'lever', metal: 0xa9adb0, solid: false });
    else craftDoor(w, d, { kind: 'storefront', color: 0x2a2c2f, mid: 1.0, bottom: 0.25, handle: 'pull', closer: true, solid: false });
  }
}

export function gableVent(g: Brush, p: Look, c: number, y: number) {
  if (g.lod > 1) return;
  g.use(p.pale).box(c - 0.45, c + 0.45, y - 0.4, y + 0.4, 0, 0.05, 0);
  g.use(paint(0x8d877c, SURF.louver)).front(c - 0.36, c + 0.36, y - 0.31, y + 0.31, 0.065);
}

export function corners(g: Brush, p: Look, len: number, y0: number, y1: number) {
  if (g.lod > 1) return;
  g.use(p.pale);
  if (!g.hi) return;
  g.front(0, 0.16, y0, y1, 0.02); g.front(len - 0.16, len, y0, y1, 0.02);
}
