import type { KitDoor, KitWall, KitWindow, SiteKit } from '../realism/mf-site-kit.ts';
import { craftDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import * as P from '../realism/mf-parts.ts';
import { hash, hideDoorLamp, isCol, paint, part, type Brush, type P2 } from '../realism/mf-parts-core.ts';
import { SURF, type P3, type Surf } from './_api.ts';
import { ALL, B, CONCRETE, GLOW, IRON, L, R, SOIL, STEEL, T, each, ground, ledge, on, seat } from './_208-east-white-street-kit.ts';

export const WHITE = paint(0xe9e7e0), DECK = paint(0x9c978e, SURF.concrete), SOFFIT = paint(0xcfcac0);

export function wallAc(g: Brush, s: number, y: number, o = 0, sf = paint(0xb7b0a2, SURF.metal)) {
  if (g.lod > 1) return;
  g.use(sf);
  if (!g.hi) { g.front(s - 0.32, s + 0.32, y - 0.2, y + 0.2, o + 0.06); return; }
  g.box(s - 0.33, s + 0.33, y - 0.21, y + 0.21, o, o + 0.1, 0.01);
  g.use(sf, 0.55).front(s - 0.28, s + 0.28, y - 0.16, y + 0.16, o + 0.106);
  if (g.close) g.use(IRON).box(s - 0.36, s + 0.36, y - 0.24, y - 0.21, o, o + 0.12, 0, L | R | T | B);
  if (g.close) { g.use(sf, 0.95); for (let i = 0; i < 5; i++) g.rail(y - 0.12 + i * 0.06, 0.025, s - 0.28, s + 0.28, o + 0.125, o + 0.1, 1, true); }
}

export function lamp(g: Brush, s: number, y: number, o = 0, sf = IRON) {
  if (!g.hi) return;
  g.use(sf).box(s - 0.08, s + 0.08, y - 0.14, y + 0.14, o, o + 0.04, 0, L | R | T | B);
  g.use(GLOW).box(s - 0.055, s + 0.055, y - 0.1, y + 0.1, o + 0.04, o + 0.12, 0, L | R);
  if (g.close) { g.use(sf); g.box(s - 0.07, s + 0.07, y + 0.1, y + 0.13, o + 0.04, o + 0.14, 0); g.box(s - 0.065, s + 0.065, y - 0.12, y - 0.1, o + 0.04, o + 0.13, 0, L | R | B); }
}

export function leaf(g: Brush, s: number, y: number, o: number, sf: Surf, trim: Surf = WHITE, w = 0.92, h = 2.05) {
  if (g.lod > 1) return;
  const a = s - w / 2, b = s + w / 2;
  g.use(sf).front(a, b, y, y + h, o + 0.02);
  if (!g.hi) return;
  g.use(trim).frame(a - 0.08, b + 0.08, y, y + h + 0.08, 0.08, o + 0.07, o, 1, L | R | T);
  if (!g.close) return;
  g.use(sf, 0.88);
  for (const [p, q] of [[0.25, 0.9], [1.15, 1.85]]) for (const [l, r] of [[0.13, w / 2 - 0.05], [w / 2 + 0.05, w - 0.13]]) g.box(a + l, a + r, y + p, y + q, o + 0.02, o + 0.035, 0);
  g.use(STEEL).box(b - 0.14, b - 0.08, y + 0.98, y + 1.04, o + 0.02, o + 0.08, 0);
}

export function deck(g: Brush, a: number, b: number, y: number, o0: number, o1: number, sf: Surf, t = 0.22, top?: Surf) {
  if (g.lod > 1) return;
  g.use(sf).block(a, b, y - t, y, o0, o1, 0, 1, ALL);
  if (top && g.hi) g.use(top).q([a, y + 0.008, o0], [b, y + 0.008, o0], [b, y + 0.008, o1 - 0.02], [a, y + 0.008, o1 - 0.02], [0, 1, 0]);
}

export function guard(g: Brush, a: number, b: number, y0: number, y1: number, o: number, sf: Surf, cap: Surf = sf, boards = 0) {
  g.use(sf);
  if (g.lod > 1) { g.front(a, b, y0, y1, o); return; }
  if (!g.hi) { g.block(a, b, y0, y1, o - 0.12, o, 0, 1, T); return; }
  g.cube(a, b, y0, y1 - 0.05, o - 0.12, o, 0, L | R | B);
  g.use(cap).cube(a - 0.02, b + 0.02, y1 - 0.06, y1, o - 0.15, o + 0.03, 0.008, ALL);
  if (boards && g.close) { g.use(sf, 0.7); for (let s = a + boards; s < b - 0.05; s += boards) g.front(s - 0.01, s + 0.01, y0 + 0.02, y1 - 0.07, o + 0.006); }
}

export function fin(g: Brush, s: number, t: number, y0: number, y1: number, o0: number, o1: number, sf: Surf) {
  g.use(sf);
  if (g.lod > 1) { g.front(s - t / 2, s + t / 2, y0, y1, o1); return; }
  g.block(s - t / 2, s + t / 2, y0, y1, o0, o1, 0.01, 1, L | R | T | B);
}

export function stack(w: KitWall, wins: KitWindow[], y0: number, y1: number, sf: Surf, edge?: Surf) {
  if (!wins.length) return;
  const v = [...wins].sort((p, q) => p.y0 - q.y0), a = v[0].s0, b = v[0].s1, o = v[0].o;
  part(w, [a, b, y0, y1, 0, 0.05], { over: true, o }, (g) => {
    if (g.lod > 1) return;
    let y = y0;
    g.use(sf);
    for (const q of [...v, { y0: y1, y1 }]) {
      if (q.y0 - y > 0.03) { if (g.hi) g.box(a, b, y, q.y0, 0, 0.035, 0, L | R | T | B); else g.front(a, b, y, q.y0, 0.03); }
      y = q.y1;
    }
    if (edge && g.hi) { g.use(edge); g.post(a - 0.04, 0.08, y0, y1, 0.06, 0); g.post(b + 0.04, 0.08, y0, y1, 0.06, 0); }
  });
}

export function columns(wins: KitWindow[]): KitWindow[][] {
  const m = new Map<number, KitWindow[]>();
  for (const v of wins) { const c = Math.round(v.s * 5); (m.get(c) ?? m.set(c, []).get(c)!).push(v); }
  return [...m.values()];
}

export function rowlock(name: string, w: KitWall, v: KitWindow, sf: Surf, head?: Surf) {
  each(name, w, v, (g, W, H) => {
    g.use(sf, 0.9);
    if (!g.hi) { g.front(-0.05, W + 0.05, -0.1, 0, 0.03); return; }
    ledge(g, -0.06, W + 0.06, -0.12, 0.01, 0.08, 0.05);
    if (head) g.use(head).box(-0.1, W + 0.1, H, H + 0.05, 0, 0.03, 0, B | L | R);
  });
}

export function sash(name: string, w: KitWall, v: KitWindow, sf: Surf, at = 0.5) {
  if (w.kit.lod > 0) return;
  each(name, w, v, (g, W, H) => {
    g.use(sf).rail(H * at, 0.05, 0, W, 0.05, -0.02, 1, !g.close);
    if (!g.close) return;
    g.post(0.03, 0.06, 0, H, 0.04, -0.02); g.post(W - 0.03, 0.06, 0, H, 0.04, -0.02);
    g.rail(0.035, 0.07, 0.06, W - 0.06, 0.04, -0.02); g.rail(H - 0.03, 0.06, 0.06, W - 0.06, 0.05, -0.02);
  }, seat(w, v));
}

export function eave(w: KitWall, sf: Surf, d = 0.35, h = 0.22, a = -d, b = w.length + d, y = w.top, under = SOFFIT) {
  on(w, (g) => {
    if (g.lod > 1) return;
    g.use(sf).block(a, b, y - h * 0.7, y + h * 0.3, 0, d, 0, 1, L | R | T);
    g.use(under).q([a, y - h * 0.7, 0], [b, y - h * 0.7, 0], [b, y - h * 0.7, d], [a, y - h * 0.7, d], [0, -1, 0], 0.6, 0.9);
  });
}

export function coping(k: SiteKit, sf: Surf, h = 0.14) {
  for (const w of k.walls) on(w, (g) => { if (g.lod < 2) g.use(sf).box(-0.04, w.length + 0.04, w.crown - h, w.crown + 0.04, -0.3, 0.04, 0); });
}

export function rake(g: Brush, pts: P2[], sf: Surf, h = 0.22, d = 0.2) {
  if (g.lod > 1) return;
  g.use(sf);
  for (let i = 0; i + 1 < pts.length; i++) g.bar([pts[i][0], pts[i][1], d / 2], [pts[i + 1][0], pts[i + 1][1], d / 2], d, h, 1, true);
}

export function entry(k: SiteKit, w: KitWall, d: KitDoor, num: string, o: { door?: DoorOpts; trim?: Surf; hood?: 'gable' | 'shed' | 'flat' | 'metal'; roof?: Surf; side?: number; depth?: number; pad?: boolean } = {}) {
  const trim = o.trim ?? WHITE, sg = o.side ?? 1, x = sg > 0 ? d.s1 + 0.45 : d.s0 - 0.45;
  hideDoorLamp(w, d.s0 - 1.2, d.s1 + 1.2, d.floor - 0.5, d.y1 + 1, 3);
  craftDoor(w, d, { frame: trim, casing: 'plain', casingColor: trim, casingW: 0.08, over: true, ...o.door });
  const end = P.stoop(w, d, { rails: 'both', railSurf: IRON });
  if (o.hood === 'metal') P.canopy(w, d.s0 - 0.5, d.s1 + 0.5, d.y1 + 0.3, { kind: 'metal', depth: o.depth ?? 1, thick: 0.16, surf: o.roof ?? trim, rods: false, lights: true, over: true, o: d.o });
  else if (o.hood) P.doorHood(w, d, { kind: o.hood, width: d.s1 - d.s0 + 0.9, depth: o.depth ?? 0.9, gap: 0.25, surf: trim, roofSurf: o.roof, over: true, o: d.o });
  const g0 = ground(k, w, d.s, d.o + 1);
  part(w, [d.s0, d.s1, d.floor, d.y1, 0, 1], { over: true, o: d.o }, (g) => {
    lamp(g, x, d.floor + 1.95);
    if (!end && o.pad !== false && g.lod < 2) g.use(CONCRETE).block(d.s0 - 0.5, d.s1 + 0.5, Math.min(g0, d.floor) - 0.4, Math.max(d.floor, g0 + 0.03), 0, 1.1, 0.01, 1, L | R | T);
  });
  w.sign(num, x, d.floor + 1.55, 0.5, 0.22, { o: d.o + 0.03, fg: '#f2f0ea', bg: '#2e2c2a' });
  P.intercom(w, x, d.floor + 1.2, { o: d.o });
  w.castLight(d.s, d.y1 + 0.1, d.o + 0.8, { intensity: 1.6, range: 8 });
}

export function gardenWall(k: SiteKit, w: KitWall, a: number, b: number, h: number, sf: Surf, o = -0.15, cap: Surf = CONCRETE, t = 0.3) {
  const g0 = ground(k, w, (a + b) / 2, 0.5), lo = Math.min(ground(k, w, a), ground(k, w, b), g0) - 0.5;
  on(w, (g) => {
    g.use(sf).cube(a, b, lo, g0 + h, o - t / 2, o + t / 2, 0, L | R);
    g.use(cap).cube(a - 0.03, b + 0.03, g0 + h, g0 + h + 0.08, o - t / 2 - 0.03, o + t / 2 + 0.03, 0.01);
  }, (g) => g.solid(a, b, lo, g0 + h, o - t / 2, o + t / 2));
}

export function screen(g: Brush, a: number, b: number, y0: number, y1: number, o: number, sf: Surf, pitch = 0.16) {
  if (g.lod > 1) return;
  g.use(sf);
  if (!g.close) { g.cube(a, b, y0 + 0.1, y1, o - 0.05, o, 0, L | R | T); return; }
  for (let s = a; s < b - 0.02; s += pitch) g.use(sf, 0.9 + hash(s, 4) * 0.2).cube(s, Math.min(b, s + pitch - 0.025), y0 + 0.1, y1, o - 0.04, o, 0, L | R | T);
  g.use(sf, 0.8);
  for (const y of [y0 + 0.3, y1 - 0.3]) g.box(a, b, y, y + 0.08, o - 0.09, o - 0.04, 0);
  for (const s of [a, b - 0.1, (a + b) / 2]) g.cube(s, s + 0.1, y0 - 0.3, y1 + 0.03, o - 0.12, o + 0.02, 0, L | R | T);
}

export function vents(k: SiteKit, pts: [number, number][]) {
  if (k.lod > 0 || k.walls.some(isCol)) return;
  pts.forEach(([x, z], i) => P.roofVent(k, x, z, { kind: i % 3 ? 'stack' : 'mushroom' }));
}

export function board(w: KitWall, text: string, s: number, y: number, W = 1.4, H = 1.0, o = 0, phone = '217.356.8750') {
  const a = s - W / 2, b = s + W / 2, lo = y - H / 2, hi = y + H / 2, f = H * 0.2, t = H * 0.16;
  on(w, (g) => {
    g.use(IRON).box(a - 0.03, b + 0.03, lo - 0.03, hi + 0.03, o, o + 0.05, 0);
    if (g.hi) { g.use(WHITE).front(a, b, hi - t, hi, o + 0.056); g.use(paint(0x3f7a4a)).front(a, b, hi - t, hi - t + 0.04, o + 0.062); }
  });
  w.sign(text, s, y + (f - t) / 2, W, H - f - t, { o: o + 0.06, fg: '#f4f4f0', bg: '#1f5a3c' });
  w.sign(phone, s, lo + f / 2, W, f, { o: o + 0.06, fg: '#222222', bg: '#f0f0ec' });
}

export function gableRake(k: SiteKit, w: KitWall, sf: Surf, d = 0.3, h = 0.2) {
  if (k.lod > 1) return;
  const at = (s: number) => { const p = w.at(s, 0, -0.3); return k.roofAt(p[0], p[2]); };
  const L0 = w.length, y0 = at(0.1), y1 = at(0.6), z0 = at(L0 - 0.1), z1 = at(L0 - 0.6), kl = (y1 - y0) / 0.5, kr = (z0 - z1) / 0.5;
  const yl = y0 - kl * 0.1, yr = z0 + kr * 0.1;
  if (Math.abs(kl - kr) < 0.05) return;
  const m = (yr - kr * L0 - yl) / (kl - kr), ym = yl + kl * m;
  if (m < 0.5 || m > L0 - 0.5) return;
  const pts: P2[] = [[-d, yl - kl * d], [m, ym], [L0 + d, yr + kr * d]];
  on(w, (g) => {
    g.use(sf);
    for (let i = 0; i < 2; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      g.q([a[0], a[1] - h, d], [b[0], b[1] - h, d], [b[0], b[1] + 0.03, d], [a[0], a[1] + 0.03, d], [0, 0, 1]);
      g.q([a[0], a[1] - h, 0], [b[0], b[1] - h, 0], [b[0], b[1] - h, d], [a[0], a[1] - h, d], [0, -1, 0], 0.6, 0.9);
    }
  });
}

export function jsm(w: KitWall, s: number, y: number, o = 0) {
  const W = 0.65, H = 0.42;
  on(w, (g) => {
    g.use(WHITE).box(s - W, s + W, y - H, y + H, o, o + 0.05, 0);
    g.use(paint(0x3a3d40)).front(s - W, s + W, y + 0.02, y + H, o + 0.056);
    if (g.lod < 2) g.use(paint(0x62a83a)).disc(s, y + 0.1, o + 0.05, o + 0.07, 0.27, 14);
  });
  w.sign('JSM', s, y + 0.1, 0.4, 0.2, { o: o + 0.08, fg: '#ffffff', bg: '#62a83a' });
  w.sign('217.352.3560', s, y - 0.29, 1.1, 0.18, { o: o + 0.06, fg: '#333333', bg: '#e9e7e0' });
}

export function condenser(g: Brush, s: number, y: number, o: number) {
  g.use(CONCRETE).cube(s - 0.5, s + 0.5, y - 0.3, y + 0.08, o - 0.48, o + 0.48, 0, L | R | T);
  g.use(paint(0x4c5052, SURF.louver)).cube(s - 0.4, s + 0.4, y + 0.08, y + 0.92, o - 0.38, o + 0.38, 0.01, L | R);
  g.use(paint(0x3a3c3e, SURF.metal)).cube(s - 0.42, s + 0.42, y + 0.92, y + 0.97, o - 0.4, o + 0.4, 0, ALL);
  if (g.close) { g.use(IRON).cyl(s, o, y + 0.97, y + 0.985, 0.3, 12); g.use(STEEL).bar([s + 0.3, y + 0.25, o - 0.38], [s + 0.3, y + 0.3, 0], 0.05); }
}

export function pot(g: Brush, s: number, y: number, o: number, r = 0.28, h = 0.45, sf = paint(0x5a5550, SURF.concrete)) {
  if (g.lod > 1) return;
  g.use(sf).cyl(s, o, y, y + h, r * 0.75, g.close ? 12 : 8, r, false);
  g.use(SOIL).cyl(s, o, y + h - 0.04, y + h - 0.02, r * 0.97, 8);
}

export function mat(g: Brush, s: number, y: number, o: number, w = 0.9) {
  if (g.close) g.use(paint(0x3a3430, SURF.plain)).box(s - w / 2, s + w / 2, y, y + 0.015, o + 0.22, o + 0.75, 0, L | R | T);
}

export function furnish(w: KitWall, a: number, b: number, o0: number, o1: number, y: number, chance = 0.6, seed?: number) {
  if (w.kit.lod === 0 && !isCol(w)) craft.furnish(w, a, b, o0, o1, y, { kind: 'balcony', chance, seed, over: true, solid: false });
}

export type { P3 };
