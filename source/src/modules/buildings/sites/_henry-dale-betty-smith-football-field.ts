import type { KitWall, P3, SiteKit, Surf } from '../realism/mf-site-kit.ts';
import { T, type Brush } from '../realism/mf-parts-core.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { draw as rawDraw } from '../realism/mf-craft-signs-draw.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import { blockI as markI } from '../fixes/emblem.ts';
import { SURF, type Door, type MassSite } from './_api.ts';
import { cube, glow, hash, host, level, metal, paint, wallOf, world } from './_henry-dale-betty-smith-football-kit.ts';

const NAVY = paint(0x16284a), ORANGE = 0xe8621c;

export function blockI(s: number, y: number, h: number, d = 0): [number, number][] {
  const r = markI(d);
  return [...r, ...[...r].reverse().map(([a, b]): [number, number] => [-a, b])].map(([a, b]): [number, number] => [s + a * h, y + b * h]);
}

function line(w: KitWall, words: [string, number][], s: number, base: number, width: number, o: Signs.LetterOpts) {
  const at1 = words.map(([t, f]) => Signs.measure(t, { ...o, h: f }).w), gap = 0.42;
  const cap = width / (at1.reduce((a, b) => a + b, 0) + gap * (words.length - 1));
  let x = s - width / 2;
  words.forEach(([t, f], i) => {
    const len = at1[i] * cap;
    Signs.lettering(w, t, x + len / 2, base + (cap * f) / 2, { ...o, h: cap * f });
    x += len + gap * cap;
  });
}

export function lettering(k: SiteKit, brick: Surf, clad: Surf) {
  const S = wallOf(k, 0, 'S');
  if (S) {
    const o: Signs.LetterOpts = { face: 'bold', h: 1.45, w: 24.5, stretch: 1.05, track: 0.04 };
    const { w } = Signs.measure('SMITH FOOTBALL CENTER', o);
    Signs.lettering(S, 'SMITH FOOTBALL CENTER', 0.8 + w / 2, 9.95, { ...o, style: 'channel', depth: 0.1, gap: 0.04, o: 0.05, color: 0xffffff, side: 0xd0d0cc, on: clad, lit: true, keep: 1 });
  }
  const N = k.masses.find((m) => m.part === 0)?.walls.find((w) => w.side === 'N' && Math.abs(w.at(0)[0] + 553) < 0.5);
  if (N && k.lod < 2) {
    const o: Signs.LetterOpts = { face: 'bold', stretch: 0.78, track: 0.06, color: 0xe6e2d8, side: 0xb4b0a8, depth: 0.025, gap: 0.02, on: brick, shadow: false, keep: 0.2 };
    line(N, [['HENRY DALE', 1], ['AND', 0.7], ['BETTY SMITH', 1]], 3.85, 4.25, 6.0, o);
    Signs.lettering(N, 'FOOTBALL CENTER', 3.85, 3.97, { ...o, h: 0.21, w: 3.7, track: 0.3, justify: true, stretch: 0.95 });
  }
}

export function cables(k: SiteKit, path: P3[], solid = true) {
  if (k.lod > 1) return;
  const H = 1.07, steel = metal(0xaeb2b6), wire = metal(0x9a9ea2);
  world(k, (g) => {
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / (g.hi ? 1.7 : 3.4)));
      const at = (t: number, up: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + up, a[2] + (b[2] - a[2]) * t];
      g.use(steel);
      if (g.close) g.bar(at(0, H), at(1, H), 0.07, 0.025);
      else if (g.hi) g.bar(at(0, H), at(1, H), 0.07, 0.04);
      else both(g, at(0, H - 0.04), at(1, H - 0.04), 0.07);
      for (let j = i ? 1 : 0; j <= n; j++) {
        const p = at(j / n, 0), q = at(j / n, H);
        if (g.hi) g.bar(p, q, 0.05, 0.05);
        else g.strip(p[0], p[1], q[1], p[2], 0.07, -(b[2] - a[2]) / len, (b[0] - a[0]) / len);
        if (g.close) cube(g, p[0] - 0.07, p[2] - 0.07, p[0] + 0.07, p[2] + 0.07, p[1], p[1] + 0.015, 0);
      }
      g.use(wire);
      const m = g.close ? 9 : g.hi ? 5 : 1, t = g.close ? 0.012 : g.hi ? 0.02 : 0.04;
      for (let j = 0; j < m; j++) { const up = 0.1 + ((H - 0.1) * j) / m; both(g, at(0, up), at(1, up), t); }
    }
  }, solid ? (g) => {
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      g.solid(Math.min(a[0], b[0]) - 0.04, Math.max(a[0], b[0]) + 0.04, Math.min(a[1], b[1]), Math.max(a[1], b[1]) + H, Math.min(a[2], b[2]) - 0.04, Math.max(a[2], b[2]) + 0.04);
    }
  } : undefined);
}

export function balustrade(k: SiteKit, path: P3[]) {
  if (k.lod > 1) return;
  const H = 1.07, steel = paint(0xc4c8ca), post = paint(0xb0b4b6);
  world(k, (g) => {
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1], len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(len / (g.hi ? 1.5 : 3)));
      const at = (t: number, up: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + up, a[2] + (b[2] - a[2]) * t];
      const nx = -(b[2] - a[2]) / len, nz = (b[0] - a[0]) / len;
      g.use(steel);
      if (g.hi) g.bar(at(0, H), at(1, H), 0.07, g.close ? 0.05 : 0.08);
      else both(g, at(0, H - 0.06), at(1, H - 0.06), 0.12);
      g.use(post);
      if (g.hi) for (const up of [0.12, 0.55]) g.bar(at(0, up), at(1, up), 0.05, g.close ? 0.05 : 0.07);
      for (let j = i ? 1 : 0; j <= n; j++) {
        const p = at(j / n, 0);
        if (g.close) g.bar(p, at(j / n, H), 0.06, 0.06);
        else g.strip(p[0], p[1], p[1] + H, p[2], g.hi ? 0.09 : 0.12, nx, nz);
      }
    }
  }, (g) => {
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      g.solid(Math.min(a[0], b[0]) - 0.04, Math.max(a[0], b[0]) + 0.04, a[1], a[1] + H, Math.min(a[2], b[2]) - 0.04, Math.max(a[2], b[2]) + 0.04);
    }
  });
}

function both(g: Brush, a: P3, b: P3, t: number) {
  const nx = -(b[2] - a[2]), nz = b[0] - a[0], p = [a[0], a[1], a[2], b[0], b[1], b[2], b[0], b[1] + t, b[2], a[0], a[1] + t, a[2]];
  g.quad(p, nx, 0, nz); g.quad(p, -nx, 0, -nz);
}

export function stair(k: SiteKit, brick: Surf, stone: Surf) {
  const wx = -636.2, x0 = -635.9, x1 = -631.72, top = 5, n = 13, run = 0.32;
  const foot = 862.0, a = foot + n * run, b = a + 1.3, head = b + n * run, end = 871.8;
  const y0 = k.groundAt(-633.8, foot - 0.3), half = (top - y0) / 2, mid = y0 + half, lip = mid + 0.1, n0 = foot - 0.3;
  const conc = paint(0xb8b4ab, SURF.dressed);
  const wall: [number, number][] = [[n0, -0.6], [end, -0.6], [end, top], [head, top], [b, lip], [n0, lip]];
  const body = (d: number): [number, number][] => [[foot, -0.6], [end, -0.6], [end, top - d], [head, top - d], [b, mid - d], [a, mid - d], [foot, y0 - d]];
  world(k, (g) => {
    g.use(brick).cheek(wall, wx, x0, 1, true);
    g.use(stone);
    const edge: [number, number][] = [[n0 - 0.05, lip], [b, lip], [head, top], [end, top]];
    for (let i = 0; i < 3; i++) {
      const [p, q] = [edge[i], edge[i + 1]];
      g.cheek([[p[0], p[1] - 0.14], [q[0], q[1] - 0.14], [q[0], q[1] + 0.04], [p[0], p[1] + 0.04]], wx - 0.06, x0 + 0.04, 1, true);
    }
    cube(g, wx - 0.04, n0 - 0.04, x0 + 0.03, end, -0.6, 0.45, 0);
    if (g.hi) {
      cube(g, wx - 0.03, n0 - 0.03, wx, end, 0.85, 1.0, 0);
      g.use(brick, 0.78);
      const zc = b + ((4.2 - lip) / (top - lip)) * (head - b);
      cube(g, wx - 0.02, zc, wx, end, 3.8, 4.02, 0);
    }
    g.use(conc, 0.92);
    if (!g.hi) { g.cheek(body(0.02), x0, x1, 1, true); return; }
    g.cheek(body(0.3), x0, x1, 1, true);
    g.use(conc);
    for (let i = 0; i < n; i++) {
      const r = (half * (i + 1)) / n;
      step(g, x0, x1, foot + run * i, foot + run * (i + 1), y0 + r, -1);
      step(g, x0, x1, b + run * i, b + run * (i + 1), mid + r, -1);
    }
    level(g, x0, a, x1, b, mid);
    level(g, x0, head, x1, end, top);
  }, (g) => {
    g.cheek(wall, wx, x0, 1, true);
    g.cheek(body(0), x0, x1, 1, true);
    g.solid(wx, x0, lip, lip + 1.1, n0, b);
    for (let i = 0; i < 4; i++) { const z = b + ((head - b) * i) / 4; g.solid(wx, x0, mid, lip + ((top - lip) * (i + 1)) / 4 + 1.1, z, z + (head - b) / 4); }
    g.solid(wx, x0, top, top + 1.1, head, end);
  });
  if (k.lod > 1) return;
  const gx = wx + 0.15;
  cables(k, [[gx, lip + 0.04, n0 + 0.1], [gx, lip + 0.04, b], [gx, top + 0.04, head], [gx, top + 0.04, end]], false);
  if (k.lod === 0) {
    const H = host(k), steel = metal(0xb0b4b8);
    const path = (x: number): P3[] => [[x, y0, foot], [x, mid, a], [x, mid, b], [x, top, head]];
    craft.handrail(H, path(-631.98), { surf: steel, wall: -0.14 });
    craft.handrail(H, path(-633.9), { surf: steel, fill: 'none' });
  }
}

function step(g: Brush, a: number, b: number, z0: number, z1: number, y: number, face: number) {
  const z = face > 0 ? z1 : z0;
  level(g, a, z0, b, z1, y);
  g.quad([a, y - 0.3, z, b, y - 0.3, z, b, y, z, a, y, z], 0, 0, face, 0.6, 0.9);
}

export function gate(k: MassSite, d: Door) {
  const seat = d.seat ?? 0, [a, b] = d.room ?? [d.s - 0.65, d.s + 0.65], y0 = d.ground + d.rise - k.model.base, y1 = 3.4, o = seat + 0.02;
  rawDraw(Signs.frame(k, d.wall.e), [a, b, y0, y1, seat, 0], {}, (g) => {
    g.use(paint(0x15171a)).front(a, b, y0 - 0.2, y1, o);
    g.use(paint(0xa8a49c, SURF.dressed)).block(a, b, -0.5, y0, seat, 0.01, 0, 0.9, T);
    g.use(paint(0x2a4480)).box(a + 0.04, b - 0.04, y0, y0 + 0.95, o, o + 0.03, 0.005);
    g.use(metal(0xb9bdc1));
    g.frame(a, b, y0, y1, 0.06, o + 0.06, o);
    g.rail(y0 + 2.3, 0.06, a, b, o + 0.06, o, 1, !g.close);
    g.rail(y0 + 0.97, 0.05, a, b, o + 0.06, o, 1, !g.close);
    if (g.hi) for (let s = a + 0.14; s < b - 0.1; s += 0.12) g.post(s, 0.025, y0 + 0.97, y1 - 0.05, o + 0.05, o, 1, !g.close);
    const tall = (h: number, e = 0) => blockI(0, 0, h, e).map(([u, v]): [number, number] => [d.s + u * 0.78, y0 + 1.55 + v]);
    g.use(paint(0xf0eee8)).sheet(tall(0.95, 0.03), o + 0.075);
    g.use(paint(0xd8501a)).sheet(tall(0.95), o + 0.085);
  });
}

export function barriers(k: SiteKit) {
  if (k.lod > 1) return;
  const z = 880.6, len = 2.5, pitch = 2.62, H = 1.05;
  const gaps = [[-631, -628.2], [-608.5, -605.7], [-588.9, -586.1], [-566.5, -563.7]];
  const spots: [number, number][] = [];
  for (let x = -640; x + len < -545; x += pitch) {
    if (gaps.some(([p, q]) => x + len > p && x < q)) continue;
    spots.push([x, k.groundAt(x + len / 2, z)]);
  }
  const tube = metal(0x8e9296), bag = paint(0xd8b52a);
  world(k, (g) => {
    spots.forEach(([x, y], i) => {
      const c = x + len / 2, lo = y + 0.14, hi = y + H;
      g.use(NAVY, 0.95 + 0.1 * hash(i, 4));
      g.front(x, x + len, lo, hi, z + 0.02, 0.8, 1);
      g.quad([x, lo, z - 0.02, x + len, lo, z - 0.02, x + len, hi, z - 0.02, x, hi, z - 0.02], 0, 0, -1);
      if (i % 2 === 0) {
        if (g.hi) g.use(paint(0xf0eee8)).sheet(blockI(c, y + 0.6, 0.62, 0.04), z + 0.026);
        g.use(paint(ORANGE)).sheet(blockI(c, y + 0.6, 0.62), z + 0.032);
      } else if (g.close) Signs.lettering(g, 'ILLINOIS', c, y + 0.6, { face: 'italic', h: 0.3, w: 2.0, stretch: 1.1, style: 'flat', color: ORANGE, o: z + 0.022 });
      else g.use(paint(0xa04a2a)).front(c - 0.9, c + 0.9, y + 0.5, y + 0.7, z + 0.03);
      if (!g.hi) return;
      g.use(tube);
      if (g.close) {
        g.bar([x, hi + 0.02, z], [x + len, hi + 0.02, z], 0.04);
        g.bar([x, lo, z], [x + len, lo, z], 0.035);
      } else g.front(x, x + len, hi, hi + 0.04, z + 0.03);
      for (const e of [x, x + len]) {
        g.use(tube);
        if (g.close) { g.bar([e, y + 0.02, z], [e, hi + 0.04, z], 0.04); g.bar([e, y + 0.02, z - 0.3], [e, y + 0.02, z + 0.3], 0.04); }
        else g.front(e - 0.02, e + 0.02, y, hi + 0.04, z + 0.03);
      }
      if (i % 3 !== 1) { g.use(bag, 0.9 + 0.15 * hash(i, 8)); cube(g, x - 0.3, z + 0.12, x + 0.2, z + 0.36, y - 0.02, y + 0.13, 0.04); }
    });
  }, (g) => { for (const [x, y] of spots) g.solid(x, x + len, y - 0.2, y + H, z - 0.05, z + 0.05); });
}
