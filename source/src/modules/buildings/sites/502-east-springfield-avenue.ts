import * as CW from '../realism/mf-craft-windows.ts';
import * as Parts from '../realism/mf-parts.ts';
import { B, L, R, T, hideDoorLamp, paint, type Brush } from '../realism/mf-parts-core.ts';
import { site, type KitWall, type SiteKit, type Surf } from '../realism/mf-site-kit.ts';
import { SURF, type P3 } from './_api.ts';
import { band, corners, entrances, gable, gableVent, guard, look, sconce, slope, spout, stack, type Look } from './_502-east-springfield-avenue-kit.ts';

const BAYS = [6.1, 13.5, 21.3, 28.6, 36.0, 43.8, 51.2];
const PAIRS = [9.8, 32.3, 47.5];
const REAR = [-40.3, -25.3, 0, 25.0, 40.0];
const D = 1.7, HALF = 2.6;
const GAL = 1.4, TURN = 4.3;
const over = { over: true };
const draw = (w: KitWall, f: (g: Brush) => void, solid?: (g: Brush) => void) => Parts.part(w, [0, w.length, 0, w.top, 0, 0.1], over, f, solid);

export default site({
  id: 'osm:way/513186963',
  far: true,
  arrange(_city, m) {
    const look = { frame: 0xe8e6e0, glass: 0x3e4a52, sill: false as const, depth: 0.1, frameW: 0.06, blinds: 0.3, lit: 0.4 };
    m.detail?.forEach((d, i) => {
      for (const w of d.walls) {
        const e = w.e, put = (s: number, f: number, W: number, H: number, sill: number, n: number) =>
          CW.place(m, w, CW.centred(s, f * 3 + sill, W, H), { ...look, lights: n, kind: 'fixed' }, i);
        if (Math.abs(e.nx) > 0.9) {
          if (i > 0) { if (e.nx * (e.a[0] - m.c[0]) < 0) continue; for (const f of [0, 1, 2]) for (const o of [-1.6, 1.6]) put(e.len / 2 + o, f, 0.8, 1.05, 1.1, 1); continue; }
          for (const v of [13.1, 2.4]) for (const f of [0, 1, 2]) put(e.nx > 0 ? e.len - v : v, f, 1.1, 1.4, 0.9, 2);
        }
      }
    });
  },
  build(k) { build(k); },
});

function build(k: SiteKit) {
    for (let i = 0; i < k.raw.model.masses.length; i++) CW.drawPlaced({ ...k.raw, index: i });
    const S = k.wall('S', 0), N = k.wall('N', 0);
    if (!S || !N) return;
    const p = look(k, S), Y = k.raw.model.base;
    const C = S.length / 2, top = S.top, floors = S.storeys.slice(1, 3), f1 = floors[0];
    const m = slope(k, S, C), back = (rise: number) => Math.min(7.4, rise / m + 0.3);
    const both = (l: number[]) => [...l.map((d) => C - d).reverse(), ...l.map((d) => C + d)];
    const bays = both(BAYS);
    const portals = S.raw.fit?.portals ?? [];

    hideDoorLamp(S, 0, S.length, 1, 2.6);
    entrances(S);
    draw(S, (g) => {
      band(g, p, 0, S.length, f1);
      corners(g, p, S.length, f1, top);
      for (const c of both(PAIRS)) gable(g, p, c, 5.6, top, 3.0, 0.02, back(3.0), false);
      stack(g, p, C, HALF, floors, top, 1.0, 1.5, back(1.5), 0, 0.3);
      bays.forEach((c, i) => stack(g, p, c, HALF, floors, top, D, 1.5, back(1.5), i));
      for (const d of [-39.9, -21.3, 17.4, 39.9]) spout(g, p, C + d, 0, top);
      if (g.hi) for (const d of S.doors) if (!d.main) sconce(g, p, d.s1 + 0.4, d.floor + 1.95);
      for (const q of portals) passage(g, p, q.s0, q.s1, q.top - Y, q.vault);
    });
    Parts.meter(S, 1.1, 1.3, { count: 2 });
    Parts.mailbox(S, C + 2.3, 1.15, { cols: 5, rows: 4 });
    Parts.intercom(S, C + 1.3, 1.35);
    for (const x of [C - 1.35, C + 1.35]) Parts.lantern(S, x, 2.0, { size: 0.9, surf: p.rail, over: true });
    S.castLight(C, 2.4, 1.0, { intensity: 1.5, range: 10 });
    for (const q of portals.filter((q) => C - q.s1 < 20)) S.castLight((q.s0 + q.s1) / 2, 2.2, -3, { color: 0xfff0dc, intensity: 2.5, range: 12 });
    Parts.houseNumber(S, '502', C + 2.3, 2.0, { h: 0.22 });

    entrances(N);
    const eave = top - GAL * PITCH;
    draw(N, (g) => {
      band(g, p, 0, N.length, f1);
      canopy(g, p, N.length, top);
      for (const d of REAR) {
        const big = d === 0, rise = big ? 3.0 : 1.7;
        gable(g, p, C - d, big ? 5.6 : 3.4, eave, rise, GAL, back(rise), false);
      }
      for (const d of [-52.5, -11.8, 11.8, 52.5]) gable(g, p, C - d, 1.8, eave, 0.9, GAL, back(0.9), false);
      for (const f of floors) gallery(g, p, N.length, f);
      if (g.lod < 2) for (const q of N.raw.fit?.portals ?? []) g.use(p.trim).box(q.s0 - 0.2, q.s1 + 0.2, q.top - Y - 0.05, f1, 0, 0.1, 0);
    });

    for (const w of k.walls) {
      if (w.side !== 'E' && w.side !== 'W') continue;
      if (w.mass !== 0) { draw(w, (g) => wingRoof(g, { ...p, roof: look(k, w).roof }, w.length, top, 1.5, 2.6)); continue; }
      draw(w, (g) => {
        for (const r of w.runs) band(g, p, r.s0, r.s1, f1);
        corners(g, p, w.length, f1, top);
        if (w.length > 10) { gableVent(g, p, w.length / 2, top + 1.3); rake(g, p, w.length, top, 3.3, w.side === 'W' ? -1 : 1); }
        if (w.length > 10) for (const f of floors) turn(g, p, w.side === 'W' ? 0 : w.length - TURN, w.side === 'W' ? TURN : w.length, f, w.side === 'W' ? -1 : 1);
      });
    }
    const rail = paint(0xa9adb0, SURF.metal);
    for (const [a, b, o] of [[-5.5, -0.4, 1.6], [3.6, 8.4, 1.6], [15.1, 21.2, 2.9]]) {
      const gy = (s: number) => { const [x, , z] = S.at(s, 0, o); return k.groundAt(x, z); };
      const path: P3[] = [[a, gy(a), o], [b, gy(b), o]];
      if (k.lod < 2) draw(S, (g) => pipe(g, rail, path), (g) => g.solid(a, b, path[0][1] - 0.2, path[0][1] + 0.95, o - 0.03, o + 0.03));
    }
}

const PITCH = 0.3;

function canopy(g: Brush, p: Look, len: number, top: number) {
  const m = 3.3 / 7.5, o = GAL + 0.15, t = 0.2, a = -o, b = len + o;
  const Y = (q: number) => top + 0.08 - (q > 0 ? q * PITCH : q * m);
  const slopeQ = (s0: number, s1: number, q0: number, q1: number, k: number) => {
    g.use(p.roof).quad([s0, Y(q1), q1, s1, Y(q1), q1, s1, Y(q0), q0, s0, Y(q0), q0], 0, 1, k);
    if (g.lod < 2) g.use(p.soffit).quad([s0, Y(q1) - t, q1, s1, Y(q1) - t, q1, s1, Y(q0) - t, q0, s0, Y(q0) - t, q0], 0, -1, -k, 0.8);
  };
  slopeQ(a, b, -0.3, 0, m); slopeQ(a, b, 0, o, PITCH);
  g.use(p.trim).front(a, b, Y(o) - t, Y(o), o);
  for (const [s, w, d] of [[a, 0, -1], [b, len, 1]]) {
    slopeQ(Math.min(s, w), Math.max(s, w), -TURN, -0.3, m);
    g.use(p.trim);
    for (const [q0, q1] of [[-TURN, 0], [0, o]]) g.quad([s, Y(q0) - t, q0, s, Y(q1) - t, q1, s, Y(q1), q1, s, Y(q0), q0], d, 0, 0);
  }
  if (g.lod > 1) return;
  g.use(p.trim).front(a, b, Y(o) - t - 0.1, Y(o) - t, GAL);
  const n = Math.round(len / 7.5);
  g.use(p.pale, 0.8);
  for (let i = 0; i <= n; i++) g.post(i === 0 ? -GAL + 0.08 : i === n ? len + GAL - 0.08 : (len * i) / n, 0.12, 3, Y(o) - t, GAL - 0.02, GAL - 0.14);
}

function gallery(g: Brush, p: Look, len: number, f: number) {
  const a = -GAL, b = len + GAL;
  g.use(p.pale);
  if (g.lod > 1) { g.front(a, b, f - 0.15, f + 0.05, GAL); return; }
  g.block(a, b, f - 0.15, f + 0.05, 0, GAL, 0, 1, L | R | B | T);
  guard(g, p, a + 0.06, b - 0.06, f + 0.05, GAL - 0.06, 1.05, true);
}

function turn(g: Brush, p: Look, a: number, b: number, f: number, end: number) {
  g.use(p.pale);
  if (g.lod > 1) { g.front(a, b, f - 0.15, f + 0.05, GAL); return; }
  g.block(a, b, f - 0.15, f + 0.05, 0, GAL, 0, 1, B | T);
  guard(g, p, end < 0 ? a - GAL + 0.06 : a, end < 0 ? b : b + GAL - 0.06, f + 0.05, GAL - 0.06, 1.05, true);
}

function rake(g: Brush, p: Look, len: number, y: number, rise: number, north: number) {
  if (g.lod > 1) return;
  const c = len / 2, m = rise / c, o = 0.48, t = 0.3;
  for (const d of [-1, 1]) {
    const r = d === north ? c - TURN : c + 0.4, x = c + d * r, lo = y + (c - r) * m + 0.06, hi = y + rise + 0.06;
    g.use(p.roof).quad([x, lo, o, c, hi, o, c, hi, -0.3, x, lo, -0.3], d * m, 1, 0);
    g.use(p.trim).quad([x, lo - t, o, c, hi - t, o, c, hi, o, x, lo, o], 0, 0, 1);
    g.quad([x, lo - t, o, c, hi - t, o, c, hi - t, 0, x, lo - t, 0], -d * m, -1, 0, 0.7);
    g.quad([x, lo - t, o, x, lo - t, 0, x, lo, 0, x, lo, o], d, 0, 0);
  }
}

function wingRoof(g: Brush, p: Look, len: number, y: number, rise: number, deep: number) {
  if (g.lod > 1) return;
  const c = len / 2, m = rise / c, e = 0.3, o = 0.32, t = 0.22, hi = y + rise + 0.05, lo = y + 0.05 - e * m;
  for (const d of [-1, 1]) {
    const x = c + d * (c + e), w = c + d * c;
    g.use(p.roof).quad([x, lo, o, c, hi, o, c, hi, -deep, x, lo, -deep], d * m, 1, 0);
    g.use(p.trim);
    g.quad([x, lo - t, o, c, hi - t, o, c, hi, o, x, lo, o], 0, 0, 1);
    g.quad([x, lo - t, o, c, hi - t, o, c, hi - t, 0, x, lo - t, 0], -d * m, -1, 0, 0.7);
    g.quad([x, lo - t, o, x, lo - t, -deep, x, lo, -deep, x, lo, o], d, 0, 0, 0.9);
    g.quad([x, lo - t, 0, x, lo - t, -deep, w, lo - t, -deep, w, lo - t, 0], 0, -1, 0, 0.7);
  }
}

function passage(g: Brush, p: Look, a: number, b: number, y: number, len: number) {
  if (g.lod > 1) return;
  g.use(p.trim).box(a - 0.25, b + 0.25, y - 0.05, y + 0.3, 0, 0.1, 0);
  if (!g.hi) return;
  for (const s of [a - 0.25, b]) g.box(s, s + 0.25, -0.2, y - 0.05, 0, 0.08, 0, L | R);
  g.use(p.soffit, 0.8);
  for (let o = -1.5; o > -len + 1; o -= 3) g.cube(a, b, y - 0.14, y, o - 0.12, o + 0.12, 0, B);
  g.use(p.glow);
  for (const o of [-3, -6, -9, -12]) g.quad([(a + b) / 2 - 0.6, y - 0.02, o - 0.12, (a + b) / 2 + 0.6, y - 0.02, o - 0.12, (a + b) / 2 + 0.6, y - 0.02, o + 0.12, (a + b) / 2 - 0.6, y - 0.02, o + 0.12], 0, -1, 0);
}

function pipe(g: Brush, s: Surf, [a, b]: P3[]) {
  g.use(s);
  const up = (q: P3, h: number): P3 => [q[0], q[1] + h, q[2]];
  for (const h of [0.92, 0.48]) {
    if (g.hi) g.bar(up(a, h), up(b, h), 0.045); else g.bar(up(a, h), up(b, h), 0.05);
  }
  const n = Math.round((b[0] - a[0]) / 1.5);
  for (let i = 0; i <= n; i++) {
    const q: P3 = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, a[2]];
    if (g.hi) g.bar(up(q, -0.05), up(q, 0.92), 0.045); else g.bar(q, up(q, 0.92), 0.05);
  }
}
