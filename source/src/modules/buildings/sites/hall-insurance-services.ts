import { site, type KitWall, type Surf, type P3, type XZ, SiteKit } from '../realism/mf-site-kit.ts';
import { SURF, at, shade, mixc } from './_api.ts';
import { craftDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import { hideDoorLamp } from '../realism/mf-parts-core.ts';
import { carve } from '../realism/mf-craft-windows-core.ts';
import { SIGN_GLOW } from '../realism/mf-craft-signs-glow.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as P from '../realism/mf-parts.ts';
import * as R from '../realism/mf-craft-rails.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';


const CLEAR = 0.2;
const DOOR = 6.0, SPLIT = 3.8, RISE = 1.1, RETURN = 1.2, BRONZE = 0x4a3c32, RED = 0xb81d3c, GREY = 0x6a6b69;

function cabinet(k: SiteKit, w: KitWall, c: number, y: number, W: number, H: number) {
  const D = 0.16, ink = paint(0x2b2b2b);
  w.box(ink, c - W / 2, c + W / 2, y - H / 2, y + H / 2, 0, D, OVER);
  if (k.lod === 2) { w.face(paint(0xeeece6), [c - W / 2 + 0.05, c + W / 2 - 0.05, y - H / 2 + 0.05, y + H / 2 - 0.05], D + 0.02, OVER); return; }
  const a = art(k, w, D, true);
  a.fill(rect(c - W / 2 + 0.05, c + W / 2 - 0.05, y - H / 2 + 0.05, y + H / 2 - 0.05), 0xf3f1ea);
  const opt = { face: 'serifBold' as const, h: H * 0.38, w: W - 0.4 };
  const m = Signs.measure('HallInsurance', opt);
  a.text('HallInsurance', c, y + H * 0.1, { ...opt, color: [...'HallInsurance'].map((_, i) => (i ? GREY : RED)) });
  const sub = { face: 'serif' as const, h: H * 0.12, track: 0.4 };
  const sw = Signs.measure('SERVICES', sub).w;
  a.text('SERVICES', c + m.w / 2 - sw / 2, y - H * 0.28, { ...sub, color: 0x1c1c1c, keep: 0.08 });
}

function stucco(c: number, seed: number, top: number, foot: number, holes: Hole[], amount = 1) {
  const dirt = mixc(c, 0x6e6454, 0.55), warm = mixc(c, 0xd8c8a0, 0.5);
  return (s: number, y: number) => {
    let t = mixc(c, warm, 0.6 * noise(s / 5, y / 3, seed));
    t = shade(t, 0.985 + 0.03 * noise(s / 1.3, y / 1.1, seed + 1));
    const run = noise(s / 0.45, 0.5, seed + 3), broad = noise(s / 4, 2, seed + 4);
    let d = 0.5 * ramp(0.5, 0.9, run) * ramp(0.35, 0.7, broad) * ramp(top - 0.6 - 1.6 * run, top, y);
    d = Math.max(d, 0.2 * ramp(top - 0.5, top, y));
    for (const [a, b, y0] of holes) {
      if (y > y0 || y < y0 - 1.4 || s < a - 0.2 || s > b + 0.2) continue;
      const edge = Math.max(ramp(0.3, 0, Math.abs(s - a)), ramp(0.3, 0, Math.abs(s - b)), 0.45 * ramp(0.4, 0.8, run));
      d = Math.max(d, 0.55 * edge * ramp(y0 - 0.5 - 0.8 * run, y0, y));
    }
    d = Math.max(d, 0.55 * ramp(foot + 0.35 + 0.4 * noise(s / 1.5, 0, seed + 6), foot, y));
    return mixc(t, dirt, Math.min(1, d * amount));
  };
}

function wash(k: SiteKit, w: KitWall, c: Surf, a: number, b: number, y0: number, y1: number, holes: Hole[], tone: (s: number, y: number) => number, cell: number, o: number) {
  if (k.raw.col) return;
  if (!deep(k)) { w.face(c, [a, b, y0, y1], o, OVER); return; }
  const cut = (p: number, q: number, more: number[]) => {
    const n = Math.max(1, Math.round((q - p) / cell)), xs = more.filter((x) => x > p + 0.02 && x < q - 0.02), all = [p, q, ...xs];
    for (let i = 1; i < n; i++) { const x = p + ((q - p) * i) / n; if (!xs.some((h) => Math.abs(h - x) < cell * 0.4)) all.push(x); }
    return all.sort((m, n2) => m - n2).filter((x, i, l) => !i || x - l[i - 1] > 0.01);
  };
  const hs = holes.filter((h) => h[1] > a && h[0] < b && h[3] > y0 && h[2] < y1);
  const xs = cut(a, b, hs.flatMap((h) => [h[0], h[1]])), ys = cut(y0, y1, hs.flatMap((h) => [h[2], h[3]])), W = xs.length;
  const g = sheet(k, w, c), id: number[] = [];
  ys.forEach((y, j) => xs.forEach((x, i) => id.push(g.v(x, y, o, tone(x, y), j === ys.length - 1 && i === W - 1 ? 0.004 : 0))));
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < W - 1; i++) {
    const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
    if (hs.some((h) => x > h[0] && x < h[1] && y > h[2] && y < h[3])) continue;
    const n = j * W + i;
    g.q(id[n], id[n + 1], id[n + W + 1], id[n + W]);
  }
}

function worn(k: SiteKit, w: KitWall, c: Surf, a: number, b: number, o0: number, o1: number, y: number, mid: number) {
  if (!deep(k) || k.raw.col) return;
  const g = sheet(k, w, c), nx = Math.max(2, Math.round((b - a) / 0.3)), nz = Math.max(2, Math.round((o1 - o0) / 0.25)), id: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const u = a + ((b - a) * i) / nx, o = o0 + ((o1 - o0) * j) / nz;
    const edge = Math.min(u - a, b - u, o1 - o);
    const f = 0.97 + 0.08 * noise(u * 2.5, o * 2.5, 7) - 0.12 * ramp(0.6, 0.1, Math.abs(u - mid)) - 0.1 * ramp(0.25, 0, edge) - 0.08 * ramp(0.2, 0, o - o0);
    id.push(g.v(u, y + 0.005, o, shade(c.c, f), i === nx && j === nz ? 0.004 : 0, 1, 0, u, o));
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const p = j * (nx + 1) + i; g.q(id[p + nx + 1], id[p + nx + 2], id[p + 1], id[p]); }
}

function bayWin(k: SiteKit, w: KitWall, rev: Surf, c: number, y0: number, W: number, H: number, bars: number[], cols = 1, drop: number[] = []) {
  const a = c - W / 2, b = c + W / 2, y1 = y0 + H, fr = paint(BRONZE);
  if (!deep(k)) { glass(w, a, b, y0, y1, 0.02, hex(BRONZE), true); return 0.03; }
  const D = 0.14;
  open(k, w, a, b, y0, y1);
  reveal(k, w, rev, a, b, y0, y1, D + 0.02);
  glass(w, a, b, y0, y1, -D, hex(BRONZE), true);
  const f = 0.07, o0 = -D - 0.01, o1 = -D + 0.06;
  w.box(fr, a, b, y0, y0 + f, o0, o1, OVER);
  w.box(fr, a, b, y1 - f, y1, o0, o1, OVER);
  w.box(fr, a, a + f, y0 + f, y1 - f, o0, o1, OVER);
  w.box(fr, b - f, b, y0 + f, y1 - f, o0, o1, OVER);
  const st = (W - 2 * f) / cols;
  for (let i = 1; i < cols; i++) { const u = a + f + i * st; w.box(fr, u - 0.04, u + 0.04, y0 + f, y1 - f, o0, o1 - 0.005, OVER); }
  for (let i = 0; i < cols; i++) {
    const p = a + f + i * st + (i ? 0.04 : 0), q = a + f + (i + 1) * st - (i < cols - 1 ? 0.04 : 0);
    for (const y of bars) w.box(fr, p, q, y - 0.035, y + 0.035, o0, o1 - 0.012, OVER);
    const dr = drop[i] ?? 0;
    if (dr) {
      const top = y1 - f, lo = top - (H - 2 * f) * dr, bl = paint(0xcfc8b4);
      w.face(bl, [p, q, lo, top], -D + 0.012, OVER);
      if (k.close) for (let y = lo + 0.06; y < top; y += 0.06) w.face(k.shade(bl, 0.86), [p, q, y, y + 0.01], -D + 0.018, OVER);
    }
  }
  return -D;
}

function bib(k: SiteKit, w: KitWall, s: number, y: number) {
  if (k.lod) return;
  const br = paint(0xa8843e, SURF.metal);
  w.box(paint(0x8a8478), s - 0.06, s + 0.06, y - 0.06, y + 0.06, 0, 0.02, OVER);
  w.beam(br, [s, y, 0], [s, y, 0.12], 0.035, OVER);
  w.beam(br, [s, y + 0.01, 0.11], [s, y - 0.07, 0.13], 0.03, OVER);
  w.box(paint(0x2f6a4a), s - 0.04, s + 0.04, y + 0.05, y + 0.065, 0.04, 0.12, OVER);
}

export default site({
  id: 'osm:way/546424243',
  far: true,
  noPosters: true,
  build(k) {
    const e0 = k.wall('E', 0), l0 = k.wall('E', 1), n0 = k.wall('N', 0), s0 = k.wall('S', 1);
    if (!e0 || !l0 || !n0 || !s0) return;
    for (const q of k.walls) strip(k, q);
    hideDoorLamp(e0, 0, e0.length, -1, 4.5, 5);
    for (const q of [e0, l0]) wipe(k, q, -0.1, q.length + 0.1);
    const e = span(e0, [-1396.8 + CLEAR, -52.3], [-1396.8 + CLEAR, -62.4]), n = plane(n0);
    const wall = paint(0xe6dcc0), front = paint(0xe4d4b0), trim = paint(0xebe2ca), roof = paint(0x3b3a3c, SURF.shingle);
    const base = paint(0xb3aa96, SURF.concrete), conc = paint(0xb0aba0, SURF.concrete), bronze = paint(BRONZE, SURF.metal);
    const T = e0.top, LOW = l0.top, L = e.length, TOP = T + RISE, LTOP = LOW + 0.5, PIER = 0.26;
    const cell = k.close ? 0.36 : 1.1;

    skin(k, e, CLEAR, front, 0, SPLIT, LTOP, [], [true, false]);
    skin(k, e, CLEAR, front, SPLIT, L, TOP, [DOOR]);
    if (k.lod < 2) for (const [a, b, t] of [[-0.012, 0.5, LTOP], [SPLIT - 0.012, SPLIT + 0.5, TOP], [L - 0.5, L + 0.012, TOP]]) e.box(front, a, b, -0.9, t - 0.1, -CLEAR - 0.4, 0.1, { over: true, under: false, back: true });
    const at2 = (u: number, o: number): XZ => { const p = e.at(u, 0, o); return [p[0], p[2]]; };
    const back = -CLEAR - RETURN;
    const U = (x: number, f: number, t: number): XZ[] => [at2(SPLIT - x, back - x), at2(SPLIT - x, f), at2(L + x, f), at2(L + x, back - x), at2(L - t, back - x), at2(L - t, -CLEAR - 0.3), at2(SPLIT + t, -CLEAR - 0.3), at2(SPLIT + t, back - x)];
    k.prism(front, U(0, -0.01, 0.35), T - 0.3, TOP, OVER);
    k.prism(trim, U(0.1, PIER + 0.12, 0.45), TOP, TOP + 0.16, { over: true, under: true });
    if (k.lod < 2) k.prism(k.shade(trim, 0.93), U(0.05, PIER + 0.06, 0.4), TOP - 0.1, TOP, { over: true, under: true });
    e.box(front, 0, SPLIT, LOW - 0.3, LTOP, -CLEAR - 0.3, -0.01, { over: true, back: true });
    e.box(trim, -0.1, SPLIT, LTOP, LTOP + 0.14, -CLEAR - 0.4, PIER + 0.1, { over: true, under: true });

    {
      const x0 = -1414.0, z0 = -62.6, x1 = -1396.8 - RETURN, z1 = -55.9, i = 1.3, y0 = T, y1 = T + 0.85, A = x0 + i, Cn = z0 + i, S = z1 - i;
      k.quad(roof, [[x0, y0, z0], [x1, y0, z0], [x1, y1, Cn], [A, y1, Cn]], [0, 1, -0.5]);
      k.quad(roof, [[x0, y0, z1], [x1, y0, z1], [x1, y1, S], [A, y1, S]], [0, 1, 0.5]);
      k.quad(roof, [[x0, y0, z0], [x0, y0, z1], [A, y1, S], [A, y1, Cn]], [-0.5, 1, 0]);
      k.quad(front, [[x1, y0, z0 + 0.2], [x1, y0, z1], [x1, y1, S], [x1, y1, Cn]], [1, 0, 0]);
      k.quad(roof, [[x1, y0, z0], [x1, y0, z0 + 0.2], [x1, y0 + 0.13, z0 + 0.2]], [1, 0, 0]);
      k.quad(paint(0x46454a, SURF.membrane), [[A, y1, Cn], [x1, y1, Cn], [x1, y1, S], [A, y1, S]], [0, 1, 0]);
    }
    k.box(paint(0xc9c8c2, SURF.membrane), -1400.7, -54.2, LOW, LOW + 0.03, 7.2, 3.8);

    const piers: [number, number][] = [[0, 0.62], [SPLIT, SPLIT + 0.6], [7.6, 8.1], [L - 0.6, L]];
    const F = 0;
    const splash = (a: number, b: number, y1: number, o: number) => { if (deep(k)) wash(k, e, base, a, b, -0.3, y1, [], (u, y) => shade(mixc(base.c, 0x6a604e, 0.5 * ramp(0.35, -0.15, y) * (0.6 + 0.6 * noise(u * 3, 0, 2))), 0.97 + 0.06 * noise(u * 4, y * 4, 5)), k.close ? 0.25 : 0.6, o + 0.005); };
    for (const [a, b] of piers) {
      const top = a < SPLIT ? LTOP : TOP, neck = a < SPLIT ? 0.45 : 0.62;
      e.box(front, a, b, -0.9, top - 0.1, 0, PIER, { solid: true, over: true, under: false });
      if (k.lod < 2) {
        const p = a - (a ? 0.03 : 0), q = b + (b < L ? 0.03 : 0);
        e.box(base, p, q, -0.9, F + 0.45, 0, PIER + 0.04, { over: true, under: false });
        splash(p, q, F + 0.45, PIER + 0.04);
        e.box(trim, a - (a ? 0.04 : 0), b + (b < L ? 0.04 : 0), top - neck, top - neck + 0.12, 0, PIER + 0.05, OVER);
        e.box(k.shade(front, 1.05), a - (a ? 0.02 : 0), b + (b < L ? 0.02 : 0), top - neck + 0.12, top - 0.1, 0, PIER + 0.025, OVER);
      }
      if (deep(k)) wash(k, e, front, a, b, F + 0.45, top - neck, [], stucco(front.c, 3, top - neck, F + 0.45, []), cell, PIER + 0.005);
      if (!k.lod && a >= SPLIT) e.box(k.shade(front, 0.95), a + 0.16, b - 0.16, 3.4, top - 0.95, PIER, PIER + 0.016, { over: true, under: false });
    }
    const bays: [number, number][] = [0, 1, 2].map((i) => [piers[i][1], piers[i + 1][0]]);
    const field = k.shade(front, 0.95), fh: Hole[] = [];
    const head = (a: number) => (a < SPLIT ? LTOP - 0.5 : TOP - 0.75);
    for (const [a, b] of bays) {
      if (k.lod < 2) e.box(front, a, b, head(a), (a < SPLIT ? LTOP : TOP) - 0.1, 0, PIER - 0.06, OVER);
      if (!k.lod) e.box(trim, a, b, head(a) - 0.08, head(a), 0, PIER - 0.1, OVER);
    }
    const frameWin = (c: number, y0: number, W: number, H: number, bars: number[], cols = 1, drop: number[] = []) => {
      fh.push([c - W / 2, c + W / 2, y0, y0 + H]);
      const g = bayWin(k, e, field, c, y0, W, H, bars, cols, drop);
      if (k.lod < 2) {
        e.box(trim, c - W / 2 - 0.08, c + W / 2 + 0.08, y0 - 0.09, y0, 0, 0.08, OVER);
        if (!k.lod) {
          const t = 0.09, s = k.shade(front, 1.05);
          e.box(s, c - W / 2 - t, c - W / 2, y0, y0 + H, 0, 0.03, { over: true, under: false });
          e.box(s, c + W / 2, c + W / 2 + t, y0, y0 + H, 0, 0.03, { over: true, under: false });
          e.box(s, c - W / 2 - t, c + W / 2 + t, y0 + H, y0 + H + 0.12, 0, 0.04, OVER);
        }
      }
      return g;
    };
    [0, 2].forEach((i, j) => {
      const [a, b] = bays[i], c = (a + b) / 2;
      if (k.lod < 2) e.box(base, a, b, -0.9, F + 0.3, 0, 0.05, { over: true, under: false });
      splash(a, b, F + 0.3, 0.05);
      const g = frameWin(c, F + 0.55, 1.15, 2.25, [F + 2.3]) + 0.01;
      if (j) frameWin(c, 3.95, 1.15, 1.95, [4.92], 1, [0.55]);
      if (deep(k)) {
        if (j) { emblem(k, e, PHOME, c, F + 1.2, g); emblem(k, e, VINYL, c, F + 2.0, g); }
        else { emblem(k, e, PBIZ, c - 0.08, F + 1.45, g); emblem(k, e, NOTE, c + 0.28, F + 0.85, g); }
      } else if (k.lod < 2) e.face(paint(j ? 0xc8c8b8 : 0x24364f), [c - 0.32, c + 0.32, F + 0.9, F + 1.7], g + 0.01, OVER);
    });
    {
      const [a, b] = bays[1], c = DOOR, W = 2.8;
      fh.push([c - W / 2, c + W / 2, -1, F + 2.75]);
      const D = deep(k) ? 0.25 : 0;
      open(k, e, c - W / 2, c + W / 2, F, F + 2.75);
      reveal(k, e, field, c - W / 2, c + W / 2, F, F + 2.75, D + 0.02);
      const fit = craftDoor(e, { s0: c - W / 2, s1: c + W / 2, y0: F, y1: F + 2.75 }, { kind: 'storefront', inside: true, handle: 'pull', latch: 'right', over: true, solid: false, o: -D, color: BRONZE, leaves: 1, width: 1.0, run: [c - W / 2, c + W / 2], transom: { h: 0.45, whole: true, lights: 1 }, base: 0.35, baseColor: BRONZE, closer: true, kick: 0x8a7a66, mid: 1.0, threshold: false });
      const g = fit ? fit.glass + (deep(k) ? 0 : 0.06) : 0.02;
      e.box(conc, a, b, -0.9, F, -0.3, PIER + 0.6, { over: true, under: false });
      worn(k, e, conc, a, b, -0.25, PIER + 0.6, F, c);
      if (deep(k) && fit) {
        const p = art(k, e, g + 0.006);
        p.text('711', c, F + 2.45, { face: 'serifBold', h: 0.2, color: 0xf6f3ea });
        emblem(k, e, HOURS, fit.s, F + 1.7, g + 0.008);
        p.fill(rect(c + 0.8, c + 1.24, F + 1.1, F + 1.4), 0xf1efe8);
        p.text('OPEN', c + 1.02, F + 1.25, { face: 'serifBold', w: 0.34, color: RED });
        const nick = paint(0xc4c0b6, SURF.metal), lx = fit.b - 0.06;
        e.face(nick, oval(lx, F + 1.45, 0.035, 0.035, 12), g + 0.1, { depth: 0.1, over: true });
        e.face(paint(0x111111), [lx - 0.004, lx + 0.004, F + 1.435, F + 1.465], g + 0.105, OVER);
        e.box(paint(0x6a5c4e, SURF.metal), fit.a + 0.12, fit.a + 0.46, fit.head - 0.13, fit.head - 0.05, g, g + 0.11, OVER);
        e.beam(nick, [fit.a + 0.2, fit.head - 0.06, g + 0.1], [fit.a + 0.5, fit.head + 0.02, g + 0.14], 0.018, OVER);
      }
      if (!k.lod) {
        const s = k.shade(front, 1.05);
        e.box(s, c - W / 2 - 0.1, c - W / 2, F, F + 2.75, 0, 0.035, { over: true, under: false });
        e.box(s, c + W / 2, c + W / 2 + 0.1, F, F + 2.75, 0, 0.035, { over: true, under: false });
        e.box(s, c - W / 2 - 0.1, c + W / 2 + 0.1, F + 2.75, F + 2.85, 0, 0.045, OVER);
      }
      cabinet(k, e, c, 3.42, 2.9, 0.76);
      e.castLight(c, 2.0, 2.5, { intensity: 1.0, range: 10 });
      Lights.downlight(e, c, 2.9, 0.7, { range: 5, spread: 100, intensity: 1.3, back: 1 });
      frameWin(c, 4.2, 2.1, 1.75, [5.07], 2, [0.45, 0.7]);
      for (const i of [1, 2]) {
        const u = (piers[i][0] + piers[i][1]) / 2;
        P.sconce(e, u, F + 2.35, { kind: 'cylinder', size: 1.15, surf: bronze, glow: 0xffc27a, o: PIER, over: true });
        Lights.wash(e, u, F + 2.2, PIER + 0.3, { shape: 'down', range: 4.5, spread: 90, intensity: 1.4, back: 1 });
        Lights.wash(e, u, F + 2.5, PIER + 0.3, { shape: 'up', range: 3, spread: 70, intensity: 1.0, back: 1 });
      }
    }
    if (deep(k)) for (const [a, b] of bays) wash(k, e, front, a, b, F + 0.3, head(a) - 0.08, fh, stucco(front.c, 5, head(a) - 0.08, F + 0.3, fh), cell, 0.006);

    const soft = paint(0xdcd2b8), holes = new Map<KitWall, Hole[]>();
    const hole = (q: KitWall, h: Hole) => holes.set(q, [...(holes.get(q) ?? []), h]);
    const sash = (q: KitWall, c: number, y0: number, drop: number, more: CW.WindowOpts = {}, W = 0.9, H = 1.55) => {
      hole(q, [c - W / 2, c + W / 2, y0, y0 + H]);
      sunkWin(k, q, c, y0, W, H, { kind: 'hung', lights: [drop ? { blinds: drop } : {}], blindSurf: 0xcfc8b4, frame: 0xe2dccb, frameW: 0.05, depth: 0.12, reveal: wall, ...more });
      if (!k.lod) q.box(soft, c - W / 2 - 0.04, c + W / 2 + 0.04, y0 - 0.05, y0, 0, 0.05, OVER);
      if (!k.lod) {
        const t = 0.035;
        for (const u of [c - W / 2 - t, c + W / 2]) q.box(soft, u, u + t, y0, y0 + H, -0.02, 0.018, { over: true, under: false });
        q.box(soft, c - W / 2 - t, c + W / 2 + t, y0 + H, y0 + H + t, -0.02, 0.018, OVER);
      }
    };
    const N = n.length;
    for (const q0 of k.walls.filter((q) => q !== e0 && q !== l0)) {
      const q = q0 === n0 ? n : plane(q0), len = q.length, wing = q0.mass === 0, top = q0.top;
      const a = q0 === n0 ? RETURN : 0, b = wing && q0 !== n0 && q0.at(len)[0] > -1397 ? len - RETURN : len;
      if (wing) {
        const ext = (u: number) => (q0.at(u)[0] < -1413.7 ? 0.2 : 0);
        q.box(trim, a - ext(a), b + ext(b), T - 0.22, T, 0, 0.2, OVER);
        if (k.lod < 2 && q0 === n0) q.box(front, RETURN - 0.35, RETURN + 0.02, T - 0.26, T, -0.1, 0.015, OVER);
        else if (k.lod < 2 && b < len) q.box(front, b - 0.02, b + 0.35, T - 0.26, T, -0.1, 0.015, OVER);
      } else {
        q.box(trim, a - 0.06, b + (q0 === s0 ? 0 : 0.06), LOW - 0.14, LOW + 0.08, -0.3, 0.06, { back: true, over: true });
      }
      const g = ground(k, q, len / 2), rear = wing && len > 9, c = rear ? 4.75 : len / 2;
      const over = rear && len > 16;
      const gap: [number, number][] = rear ? [[c - 2.1, c - 0.9], ...(over ? [[9.5, len] as [number, number]] : [])] : [];
      if (k.lod < 2) plinth(q, base, g + 0.22, gap, 0.03);
      if (k.lod < 2 && (q0 === n0 || q0 === s0)) q.box(base, q0 === n0 ? -CLEAR : len - 0.4, q0 === n0 ? 0.4 : len + CLEAR, -0.9, g + 0.22, 0, 0.035, { over: true, under: false });
      if (deep(k) && k.close) for (const [p, r] of gap.length ? [[0, gap[0][0]], [gap[0][1], over ? 9.5 : len]] : [[0, len]]) wash(k, q, base, p, r, g - 0.2, g + 0.22, [], (u, y) => mixc(base.c, 0x6a604e, 0.45 * ramp(g + 0.22, g - 0.1, y) * (0.5 + 0.7 * noise(u * 2, 0, 8))), 0.5, 0.035);

      if (q0 === n0) {
        [[0.14, 0.5], [0.47, 0.38], [0.63, 0.6], [0.76, 0.25]].forEach(([f, d]) => sash(n, f * N, 4.15, d));
        sash(n, 0.14 * N, 1.0, 0); sash(n, 0.4 * N, 1.0, 0.2);
        cabinet(k, n, 0.3 * N, 3.45, 3.0, 0.85);
        P.downspout(n, 0.555 * N, { y0: g, y1: T - 0.22, out: 0.2, surf: trim });
        if (!k.lod) {
          const u = 1.3, y = 1.75;
          n.box(paint(0x9a9c9c), u - 0.2, u + 0.2, y - 0.28, y + 0.28, 0, 0.015, OVER);
          const p = art(k, n, 0.015);
          p.fill(rect(u - 0.19, u + 0.19, y - 0.27, y + 0.27), 0xe4e3de);
          p.fill(rect(u - 0.17, u + 0.17, y + 0.12, y + 0.25), 0x9c2a2a);
          p.text(['PRIVATE', 'PARKING'], u, y - 0.03, { face: 'condensed', w: 0.3, color: 0x2a2a2a, lead: 1.4 });
        }
        n.castLight(0.3 * N, 3.2, 2.0, { intensity: 0.6, range: 8 });
      } else if (rear) {
        sash(q, c - 2.2, 4.1, 0.4, { ac: true });
        sash(q, c + 2.0, 4.2, 0, { kind: 'slide', lights: [{ blinds: 0.5 }, {}], blindKind: 'vertical' }, 1.5, 1.3);
        sash(q, c + 3.4, 1.5, 0, { kind: 'fixed', lights: [{ fill: 'frosted' }] }, 0.7, 0.9);
        const d = c - 1.5, y = g + 0.17;
        hole(q, [d - 0.52, d + 0.52, y, y + 2.2]);
        sunkDoor(k, q, wall, d - 0.52, d + 0.52, y, y + 2.2, 0.12, { kind: 'steel', color: 0x8a7c66, frame: 0x6e6452, leaves: 1, handle: 'lever', closer: true, kick: true, layout: [{ h: 0.25, cols: 1, glass: true }, { h: 0.75, cols: 1, flush: true }] });
        q.box(conc, d - 0.9, d + 0.9, -0.6, y, 0, 1.2, { solid: true, over: true, under: false });
        worn(k, q, conc, d - 0.9, d + 0.9, 0, 1.2, y, d);
        if (k.lod < 2) {
          q.box(paint(0x5a5248), d - 0.8, d + 0.8, y + 2.45, y + 2.55, 0, 0.9, OVER);
          if (!k.lod) for (const u of [d - 0.7, d + 0.7]) q.beam(paint(0x3a3530), [u, y + 2.55, 0.8], [u, y + 3.1, 0], 0.025, OVER);
          R.handrail(q, [[d + 0.85, y, 0.1], [d + 0.85, y, 1.15]], { surf: R.FINISH.iron, fill: 'mid', ext: 0, ends: 'post', over: true });
        }
        wallPack(k, q, d, y + 2.85); Lights.downlight(q, d, y + 2.4, 0.5, { range: 5 });
        service(k, q, c + 0.8, g, 2, T - 0.45);
        P.vent(q, c - 3.6, g + 2.6, { kind: 'hood', width: 0.4, h: 0.4 });
        bib(k, q, c + 2.2, g + 0.6);
        P.downspout(q, 0.5, { y0: g, y1: T - 0.22, out: 0.2, surf: trim });
        if (over) { sash(q, 11.4, 4.1, 0.5); cabinet(k, q, 14.3, 5.0, 2.6, 0.75); }
      } else if (q0 === s0) {
        const u = c - 1.0, fr = paint(0xe2dccb);
        q.box(fr, u - 0.6, u + 0.6, 0.95, 2.6, 0, 0.04, OVER);
        q.face(paint(0x2c3236, SURF.glass), [u - 0.52, u + 0.52, 1.03, 2.52], 0.05, OVER);
        if (k.lod < 2) {
          q.face(paint(0xcfc8b4), [u - 0.52, u + 0.52, 1.6, 2.52], 0.056, OVER);
          q.box(fr, u - 0.52, u + 0.52, 1.75, 1.81, 0.04, 0.07, OVER);
          q.box(soft, u - 0.65, u + 0.65, 0.9, 0.96, 0, 0.09, OVER);
        }
      } else if (wing) {
        sash(q, c - 1.1, 4.1, 0.7);
        sash(q, c + 1.2, 4.4, 0, { kind: 'awning', lights: [{}], ajar: 1 }, 0.8, 1.0);
        sash(q, c - 0.6, 1.1, 0, { kind: 'fixed', lights: [{ fill: 'glass' }, { fill: 'glass' }], transom: 0.35 }, 1.6, 1.5);
        P.vent(q, c + 1.6, g + 2.5, { kind: 'louvre', width: 0.6, h: 0.5 });
        bib(k, q, c + 1.3, g + 0.6);
        if (!k.lod) { q.box(paint(0x8e908e), c + 2.0, c + 2.4, g + 1.2, g + 1.7, 0, 0.14, OVER); q.box(paint(0x9a9c9a), c + 2.18, c + 2.22, g, g + 1.2, 0.02, 0.06, OVER); }
        P.downspout(q, len - 0.4, { y0: g, y1: T - 0.22, out: 0.2, surf: trim });
      } else {
        P.vent(q, c, g + 2.3, { kind: 'louvre', width: 0.6, h: 0.5 });
        P.meter(q, c + 0.8, g + 0.7, { kind: 'gas', ground: g });
      }
      const hs = holes.get(q) ?? [];
      if (deep(k)) {
        const tone = stucco(wall.c, Math.round(len * 3), top - 0.2, g + 0.22, hs, q0 === n0 ? 0.8 : 1.1);
        wash(k, q, wall, 0, over ? 9.5 : len, g + 0.22, top, hs, tone, cell, 0.006);
        if (over) wash(k, q, wall, 9.5, len, LOW, top, hs, tone, cell, 0.006);
      }
    }

    if (k.lod < 2) {
      P.roofVent(k, -1410.5, -59.5, { kind: 'mushroom', y: T + 0.85 });
      if (!k.lod) P.roofVent(k, -1407, -59, { kind: 'stack', y: T + 0.85 });
      if (!k.lod) P.condenser(k, -1401.5, -54.2, { y: LOW + 0.03 });
    }
  },
});

const PHOME = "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OQA0ADAANgApAB8ALAAyADwASgBQAEsAUwBYAFQAXABZAFgAaABiAGEAaQBkAGMAdABtAGwAfgB3AHsAfwB8AHYAhgCNAIcAjwCTAJAAgwCGAIcAbABuAHQAWABbAFwAWQBNAEwAZQBmAFYAVgBmAF4AXQBgAGUAgQCCAHIAcgCCAHgAdQB6AIEAjgCVAJEAkwCeAJsApQCtAKcAsACyALEAtAC8ALcAxQDJAMYA4QDfANIA8ADxAO4A+QABAfoA4ADqAO4A0ADGAMkAvQC1ALoAswC2AL8A/wAJAfgAKQEKAQkBDQERAQ4BEwEXARYBLQErASUBNwE4ATQBOQE8AToBLAEzATQBGgEbAR0BEAESARUBIQEeARkBMQE2ATIBPwFCAUMBRgFKAUcBOwE+AUUBWQFSAVEBWgFUAVMBYAFeAV0BZAFpAWcBdQF5AXcBigGEAYMBgwGOAYoBfwGAAYwBcwF4AYABjQGCAYYBdwFyAXUBWQFfAWABSgFNAU4BTAFWAVUBcQFuAWEBiAF6AYEBkAGJAXsBiQF9AXwBcAFoAW8BbgFoAWEBSQFXAVgBVwFJAU8BPAE/AUABQQEwATsBBAEUARgBFQEUARABAQELAQwBBQEGAf4ABQEIAQcB5wDkAO0A5wDcANgA8wD9APYA4gDRAOwAwwDBANQA1ADLAMMA2gDXAMcA1wDeAM4AwAC+AMoAsQCzAL8AswCxALIArwCrAK4ApgCgAKQAlACbAJ0AlgCcAKIArACXAJYAigCOAJEAkQCLAIoAeQBnAHAAXwBXAFoASQBRAFIASABKAEsAMgA3ADwAHQAhACIABgARABIAEgAJAAYAAwAEAAUAAwABAAIAAwEcAQ8BSAF2AS4BnQGZAZ4BDwAKAAIADAAQAAcAGgAMAA8AHAAbACMAJAAtACoAHwAiACwANAA5ADcASgBPAFAAUwBbAFgAYQBrAGgAaQBsAGQAaABvAG4AdgB3AH4AhQCMAI0AhwCIAIMAXABtAGAAXQBNAFkAVgBVAGUAcgBxAIEAnQCVAJQAtAC7ALwA0gDPAOEA7gDqAPAA7gDvAOAAtgC1AL0ABAEJAf8AEQEXARMBJQEjAS0BNAEzATcBNAE1ASwBHQEkARoBGgEUARUBMgEeASEBTAFFAT4BUQFcAVkBWgFdAVQBZAFtAWkBdQGLAXkBgwGUAY4BfwGMAZoBmgGRAYcBfgGCAY0BfgFyAXcBVgFMAU4BYQFjAXEBjwF7AXoBaAFiAWEBSAFJAVgBRQFEATsBFAEMARABBwEGAQUB2ADkAOcA0wDUAMEAzgDHANcAqQC5AL4AqACxAL8AmwCgAJ0AogCqAJYAkQCSAIsAZwBXAF8ASQBNAFEASwBMAEgAQwA2ADwAGwAfACkACwAJABIAAgAEAAMAcAGFAXYBBwAKAAwAHwAMABoAKQAjABsAHwAsADYARwBPAEoAbgBpAGgAbgBsAGkAdgB+AH8AiAB9AIMAYABdAFwAWQBcAF0AVQBdAGUAcQB1AIEAxgDQAM0AtgC9AL8AGAEJAQQBGgEkASEBIQEUARoBMgEhATEBPgFAAUwBYAFaAVkBYAFdAVoBpAGLAXUBlAGTAY4BjAGTAZoBdwGCAX4BTgFeAVYBYwF/AXEBcAFiAWgBWAFQAUgBRAFBATsB+wAMARQBAAEIAQUB6ADcAOcAxwDMANoAvgDAAKkAqACvALEAoACmAJ0AlgCqAKwAiQCLAJIARQBIAEwAPABFAEMAHAAjACgAEgANAAsACwABAAMALgEiATABDwAMAAoAIgAfABoAPAA2ACwAPgBPAEcAaABrAG8AhQB/AH4AbQB0AHUAdQBgAG0AzQC/AL0AFAEEAfsAMQEhASQBQAFLAUwBWQFcAV8BdQFtAaQBoQGaAZMBfgF0AXIBXgFgAVYBawF/AWMBcAFQAWIBSAEwAUEBCQEYASkB4wAIAQAB9gDcAOgAzADWANoAvwC4AKgApgCrAJ0AkgCZAIkATABNAEUATQBDAEUAHAAoAC8ADQABAAsAfQGVAYUBDgAPAAIAGgAeACIANwAyADQAAABTAE8AagBvAGsAhQCGAH8AegB1AHQAvQDGAM0AJAEsATEBTgFMAUsBWwFfAVwBbQFkAaQBpAGhAZMBeAF0AX4BYwFWAWABYAFrAWMBcAFIAVABHAEDAQoBAAH1AOMA9gDoAPMA4wDmANoAqgCoALgAqwCvAJ0AmQB5AIkATQBJAEMAOwAgAC8AIAABAA0AFAAOAAAAIgAeAB0AMAA1ADkAAABbAFMAagBzAG8AjQCGAIUAdAB9AHoA5QDNANAALAE1ATEBSwFKAU4BZAFfAaQBkwGUAaQBeAFzAXQBgAF/AWsBLgEwAUgBCgEpARwB5gDjAPUA/AD9APMArwCoAJ0ADwFnAHkARgBJAFIADwEBACAAIQAUAAAAFAAhAB0ANQA+ADkAAABqAFsAhACMAIUAfQCIAHoA0ADgAOUAPgExATUBRgFNAUoBXwFbAaQBpAGjAaEBawFzAYABdgFIAXAB1gDUAOMA8wDyAPwArACqALgAUgBOAEYAZwAPASAAJAAhAAAAAAA+ADUAAABzAGoAgACMAIQAjgB6AIgA4ADvAOUANQE9AT4BWwFNAaQBmgGHAX8B7AD8APIAuAC5AKwATgA7AEYAKQEiARwBLQAkAAAANQAtAAAAAACAAHMAiACUAI4A7wACAeUAQAE+AT0BTQFGAaQBiAGHAZEB8gDrAOwAqQCsALkAVwA7AE4AngGZAZUBTwA+AAAAAACMAIAAlQCOAJQAAgH7AOUAPQE8AUABkQGPAYgB7ADrAOIAwADCAKkAIAA7AFcAjwCMAAAAmwCUAJMADAH7AAIBOQE/ATwBegGIAY8B0wDRAOIAowCpAMIAIABXAGcAngCPAAAAjwCeAJMADAECAQEBOQFCAT8BewGPAZABxADRANMAwgDIAKMApQCeAAAA+QALAQEBRgFCAaQBlgGJAZABwQDEANMAyACZAKMArQClAAAAQgE5AaQBfQGJAZYB1ADWAMsADwF5AJkAsACtAAAAOQE3AaQBlgGeAX0B2gDWAOMAmQDIAA8BsgCwAAAANwEzAaQB6QDmAPUADwHIANkAtACyAAAAMwEtAaQB9QD0AOkAuwC0AAAALQEjAaQB2QDpAPQAxQC7AAAAIwEdAaQB9AD3ANkAAACkAcUAHQEbAaQBDwHZAPcApAHJAMUAGwEXAaQBDwH3AAMBpAHPAMkAFwERAaQBIgEpATABpAHhAM8AEQENAaQBhQFwAX0BpAHqAOEADQELAaQBlQF9AZ4BpAHwAOoACwH5AKQBnQGeAaIB+QDwAKQBowGlAaIBpAGSAYsBpAGlAaMBlAGSAaQBPwA6ADMAMQA9AD8APQAxADgAPwAzADEAnwCYAKEAmACfAJoA2wDVAN0AKAEmASoBZQFqAWwBbAFmAWUBoAGcAZgBlwGfAaABnwGXAZsBoAGYAZcBLwEgAR8BIAEvAScB2MOcAAAAAAAhACEAAADTcgAA//+XCgp5EBNno/UdrIH1HWejFkSz0TZqo342amejG3Vno416o34AgLPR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QgBJAEsARwBDAEAARgBCAEEAQwBHAD8ARgBAAEcAPgBBAEEAPQBAAD0AQQA+AB0AIAAfACMAHwAgACMAKAAmACIAJAAnACEAHAAeABwAIAAdACYAHwAjABwAIQAgACUAKAAjACIAIQAeACcAKAAlAB4AJAAiACcAJQAiAAoADQALAAkABwAGAAYAAwAFAAYADAAJAAQAAwAGAAoACQAMAAYABwAEAAwADQAKAAcACAAEAAgACgALAAsABAAIABMAEQAOABcAGgAZABgAFgAbAA4AEAATAA8ADgARABgAFAAWABQAEQATABEAEgAPABUAFAAYABQAFQARABkADwASABgAGgAVABIAFwAZABoAFwAVAC0ALAArACwAKgApAC4ALwAwAC4ALAAtADAAKgAsADAALAAuADYAOwA8ADQANwA4ADMAOQA6ADwAMgA2ADgANQA0ADMAMQA5ADUANgAyADQAMQAzADQANQAyADIAMQA0AFEATgBQAE8ATQBMAFEAUgBTAFEATwBOAFMATQBPAFMATwBRAFcAVQBYAFcAVgBUAFoAWwBZAF0AYABeAF0AXABfAFQAVQBXAF8AYABdAFgAWgBXAFoAXABdAFkAVwBaAF0AWwBaAGIAZABlAGcAbABqAGkAaABrAGYAYQBjAGEAZABiAGsAbABpAGYAZABhAGcAaQBsAGcAZABmAGYAaQBnAAIAhQBIAAEA1QDWANUAAQAAAHgAdQB3AHAAcgBxAG0AbgBwAHEAbwBtAHQAdQB4AHUAcgBwAG0AcABxAHUAdAByAHMAbwBxAHgAdgB0AHMAdgBvAHYAcwB0AH4AewB9AHwAegB5AH4AfwCAAH4AfAB7AIAAegB8AIAAfAB+AIQAggCBAIQAiACGAIsAjQCKAIsAjACOAIgAhwCJAIEAgwCEAI4AjQCLAIYAggCEAIoAiACLAIcAiACEAIkAiwCIAJIAlACTAI8AkACSAJMAkQCPAJcAmQCaAJcAlACSAI8AkgCTAJYAlwCaAJcAlgCUAJUAkQCTAJoAmACWAJUAmACRAJgAlQCWAKAAnQCfAJ4AnACbAKAAoQCiAKAAngCdAKAAogCcAJwAngCgAKgApQCnAKYApACjAKgAqQCqAKgApgClAKgAqgCkAKQApgCoALAAtQC2AK4AsQCyAK0AswC0ALYArACwALIArwCuAK0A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XgB/AGgAbwCNAJAAjwBfAFwAZQCPAGgAfwBZAFwAVwCPAH8AggBXAFUAWQCFAIIAfwBbAFkAVgCFAIYAggBWAGAAWwCJAIYAhQBgAGIAWwCFAIMAiQB3AGIAcACAAIkAgwBwAIAAdwCDAHcAgAAxAEoAMgBKADEASQC4ALUAugCwAK0ArgCtAK8ArAC3ALkAswC0ALUAuACtALAArwC4ALkAtwC2ALQAuACuALEAsAC3ALYAuACxALIAsACyALQAtgC0ALIAsQDUANYA0gDWANcA0gDdAN4A4gDRANMA1QDOANEA1QDSANAA1ADiAOMA3QDYANUA0wDVANQAzgDYANkA1QDQAM4A1ADeANkA2ADbANcA1gDeAN0A2QDbAOEA1wDcAN0A4wDcAOEA2wDjAOEA3ADGAL4AvQC+AL8AuwDHAMgAwADHAMYAzADJAMoAzQDHAL8AvgDAAL8AxwDCAMoAyQDGAMcAvgDJAMUAwgC9AMUAxgC9AMIAxQCXAJUAnQClAKkAqgCpAKQAqwClAJsAmgCcAJoAmwCXAJYAlQCrAKoAqQClAKIAmwCWAJcAmgCiAKUAqgCaAJwAlgCqAKMAogCgAJYAnACfAKIAowCcAJ8AoACjAKAAnwDBAKYApwCSAHgAkQB4AGwAcQB6AHQAbgBuAGwAkwCZALwAqADaAOcA5gDfAOUA5wDlAN8A4ADDAKYAwQBsAHgAkgCUAHoAbgCZAMsAvADmAOQA2gDnANoA3wChAKYAwwCSAJMAbACUAJkAegDkAMsA2gDDAMQAoQBuAJMAlADPANoAywCZAJ4AoQCYAJkAlADEAM8AywChAMQAywCeAJkAmAChAMsAmQCaf1oAAAAAAAgABADaKACA2igQk74zAIC+MxCT31kAgN9ZEJPEZACAxGQQkwIAAQAAAAEAAgADAAYABQAEAAUABgAHABoaGgAAAAAAEAAMAIpyXGbCczlgA3aOa/V4wVwlfMdsF3/5XViBTmmQgixjZJtcZpycOWDdno5rz6HBXP+kx2zxp/ldMqpOaWqrLGMDAAAAAQAAAAQAAgAEAAcABgAHAAMABQADAAQAAAAEAAMABwALAAgACQAIAAwACgAMAA8ADgAPAAsADQALAAwACAAMAAsADwA=";
const PBIZ = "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BAEUAQUBHQEQARkBBgEPAQ4BDgH/AAYB/gD3APEA0QDaANsA1ADZAOEA8ADSANQAwADIAMsAXwA/ABEAGwAYAAwAAgAEAAUAAAACAAMAFAACAAAAFgEVASABNAExASoB5AAnAS8BIgEmAS0BAgAUAB0AIwAaAB4AKAAlABsALAAqACMAFAA8ADgALAAuAC8ANwA6ACwASgBPAEAATgBeAFUAaABjAFMAiQB/AH4AjACZAJQArACqALcAIAHQAM0ArwCdAKsAwgC2ALwApACrAKAAlwCAAIkAigCFAIEAgwCEAHkAdwB4AHAAbgBjAGgAegByAGQAggBiAGwAWABgAGkAPQBFAEoARwBLAFQAQQBCADQAMgBfABkApwCmALkAkwCoAKUAkACXAKIAuwC+ANUAzADRANcA5QDmAOwA/gD1APQABwEWAREBEgEXAQoB9wD+AAMBGwEUAQQB5AACARAB+AD/AA4B6wDxAPcA0QDbAOMA1ADhAO8AvgDLANUAGwAcABgABQADAAIAOAETAAAAMwEwASABKgE1ATQBLQEjASIBIgAdABQAKgAfABoAGwAgACgAIwAiAC0ALAAvADcAXgBdAFUAUwBdAGgAfACIAH4AnQCXAJYAqwCfAKAAiQCWAJcAgQCRAIoAbgB4AIAAaABwAG4AZAB5AHoAaQBZAFgAUwBXAE8ARwBEAEsAMgA0AEIAGQAcACUAtQC5AKYAogCjAJAA1QC6ALsA5QDsAO0A/gD0APMAFwESAREB/gAYAQMBBAEcARsBDgH5APgA5wDrAPcA5wDXAOMA1ADvAPAA3gDFANUAAwARAD8AJAABAAMAOAEfARMAOAEzASABNgE0ATUBLQAiABQAJwAgAB8AQAA6ADcAXgBnAF0AbwCIAHwAlgCfAKsAkQCSAIoAcAB4AG4AhACBAHoAVwBYAE8APQBEAEcAXwAyADkAGQAlADIAzgDDAMwAkwCeAKgA8wDtAOwAMAEXAREBGAETAQMBJAEdARsB7wDnAPcA4wDrAOcAAgHkAMUAPwArAAMAKwAkAAMAIAEfATgBNQE3ATYBKgAnAB8ANwA9AEAAXABnAF4AFACMAIgAlgCrAJ0AngCSAJEAgAB2AG4AgQB7AHoARwBFAD0AOQBJAF8AqACyAKUA9ADtAPMAIQEaARMBIwEkARsB8ADvAPgA9wD4AO8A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GwAfAB4AKAApACcAJgAkACgAHQAgAB8AJwAmACgAIAAhAB8AIQAkACYAIwAkACEAfwCDAIQAfwB8AIEAeQBvAHMAdwB4AHAAewB6AHQAfgCCAIAAfgB3AHYAcAB2AHcAgQCDAH8AdgCFAH4AeQB8AH8AggB+AIUAcwB8AHkAgAB9AH4AbQBvAHkAgAB6AH0AeQB2AG0AegB7AH0AcABtAHYAeAB7AHQAdABwAHgAOQBEAEAAOwA4ADoAMgAsACsANQAvAC0ANwA8ADYAPwBCAEMAMgAzACwAPwA+AEIAOgAzADIAPAA+AD8AOgA4ADMAPAA3AD4AOgBBADsANQA3ADYAOQA7AEEANgAvADUAQQBEADkALQA5ADUAQAA1ADkAkACYAJQAkgCPAJEAigCHAIYAjACJAIgAlwCTAJYAigCLAIcAjQCTAJcAkQCLAIoAjQCOAJMAkQCPAIsAjACOAI0AkQCVAJIAjQCJAIwAkACSAJUAiACQAIwAlQCYAJAAlACMAJAAowCrAKcApQCiAKQAnQCaAJkAnwCcAJsAqgCmAKkAnQCeAJoAoACmAKoApACeAJ0AoAChAKYApACiAJ4AnwChAKAApACoAKUAoACcAJ8AowClAKgAmwCjAJ8AqACrAKMApwCfAKMAUQBFAFYASgBSAEYAUQBJAEUAUQBSAEoASgBJAFEAWQBXAGAAWgBdAFgAZgBoAGcAZQBpAGoAaQBjAGwAYABbAFkAXgBdAFoAaQBlAGMAXABZAFsAXABeAFoAZgBlAGoAWgBZAFwAagBoAGYAXwBeAFwAZwBkAGYAYQBeAF8AYgBkAGcAXwBiAGEAZwBhAGIAEgAWABkABQADAAIACgAGAAUAAwAFAAYAAgAEAAUAEAAXABMACwAKABUAEgAYABQAEQANABYACAAEAAIABgAHAAMAAgAAAAgAAQADAAcADQAIAAAABwAJAAEADQARAAgACQAOAAEAEgARABYADAAOAAkAGQAYABIAEwAOAAwAFAAPABIADAAQABMAFAAKAA8AFQAXABAABQAPAAoAEAALABUACgALAAYATwBQAFQASwBIAEwATABPAEsAVABTAE8ATABQAE8AVQBHAE4AMAAuADEAPQA0ADAAMQBNAD0AcQBuAGsAcgB1AHEATQBVAHIATQAxAEcAMQA9ADAAcQBrAHIARwBVAE0AawBNAHIAarPZAAAAAABtAF8AqyovLKsqfzuxLS8ssS1/OywzLywsM387UTVvO8I1LyzSNZE0qDiOM7g4fzspOT8sPTsvLD07fztoQLkwyUBDLulAkzUKQSw6/kIqMQ1DLyxfQ6k4j0P2NkBEUy6xRHs5k0WfO6NFBzCzRRY3tkZwLNhH3Dk5SHY3SUi7MYlI5S4zTX87pE0TLglQHyw5UH8721BkLk5S/yteUmQu/1LnL/9SfzuTVMAs9lWWLwVWfztQWy8sUFt/O2deLyxnXgI1Z15bOXdeHjOZXw4z/GCTNfxg2TgdYV87TmEvLF9ibjOiY+w5I2QkNnRkLyytaC8sk2svLKNrfzs0bIYvhWxqMUZtZzd2bWc3WW56Maludi8ab287K28vLAByLyyqdi8sqnZ/O854bzs/eS8sUHmRNCV8jjM2fH87p3w/LLt+Lyy7fn87BoRIMPiEXDpZhfEsHIf4N02H5S6uh0s5IYn/KzGJWzliiYQuoomfO8KJyzHCiQQ21ot9OgeMgi25jMsxuYwENsORLyzDkX872ZRTLtmUDjPZlFI12ZRbOY+XHjOPl0I1YZgvLGGYQy5hmGs5YZh/OycAKQAqACQAIgAlACQAIAAhACAAJAAjACcAKwAoACEAIgAkACoAKwAnACYAJAAlACYAKQAnACUAKQAmAFkAXwBbAFkAVwBeAFUAUQBTAFgAXQBaAFgAXABgAF4AXwBZAGAAXQBYAFUAVwBZAFYAWABaAFMAVwBVAFoAUgBWAFQAUQBVAFIAVABWAFQAUgBRAAEAAgADAAIAAQAAAAgABQAEAAgACQAGAAkADQAKAAkACwAMAAQABwAIAAwADQAJAAYABQAIAAgACwAJACwALgAxADEALwAsADQAOAA1ADMAMgA3ADcANgA6ADIALwAxAC0ALAAvADcAMgA2ADIAMwAvAC8AMAAtADcAOQAzADUALQAwADQAMwA5ADAANAA1ADkAOAA0AEMARQBGAEMAPwA+ADsAPgA/AD4AOwA8AEIAQwBGAEMAQgA/AD0AOwA/AEYARABCAD8AQAA9AEQAQQBCAEQAPQBAAEAAQQBEAEsASQBIAEwAUABNAEwATgBPAEsARwBKAE8AUABMAEgARwBLAEsATgBMAEwASQBLAGYAawBsAGUAZwBoAGMAaQBqAGwAYgBmAGUAZABnAGMAYQBpAGUAZgBiAGQAYQBjAGQAZQBiAGIAYQBkABkAFgAbABYADwATAA8AEgAOABQAEQAQABcAHAAYABwAGgAdAA8AFgASABwAFwAaABMAGwAWABgAEQAXABsAHwAZABEAFAAXAB8AHgAZABAAFQAUABUAGQAeABAAGQAVAKqYigAAAAAABAACAJIkbhuSJHoeeZ5uG3meeh4BAAIAAwACAAEAAAA=";
const VINYL = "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QQBKAE0ATQBLAEEAUgBWAFMAUQBOAFUAVQBOAFQATgBLAE0AQgBBAEsAVQBXAFEATgBRAEsASwBMAEIAUgBRAFcAUwBCAEwAVwBWAFIATABSAFMAXgBoAGkAYQBqAGsAXwBmAGcAXgBZAGgAawBaAGEAZwBgAF8AXwBZAF4AYABhAFoAWgBZAF8AXwBgAFoAbgB4AHkAcQB6AHsAbwB0AHUAbgBsAHgAewBtAHEAdQBwAG8AbwBsAG4AcABxAG0AbQBsAG8AbwBwAG0AGgAcABYAGwAYAB0AEwAQABEAEAASAA8AGwAcABoAFwAYABsAEAATABIAGgAZABsAEQAUABMAGwAZABcAFAAVABMAFQAXABkAFwAVABQAOAA6ADwANAA4ADwAOwA9ADkAPQA+ADkARwBIAE8AQAA8ADoAPAA7ADQAOQA3ADsATwBQAEcAOgA/AEAANwA0ADsAPwBDAEAARAA+AD0ASABDAD8ARABJAD4ASABFAEMARgBJAEQASABHAEUAUABJAEYARgBHAFAAlgCdAJ8AkQCWAJ8AngCiAJkAogCjAJkAsACyALQApQCfAJ0AnwCeAJEAmQCUAJ4AtAC1ALAAnQCkAKUAlACRAJ4ApACoAKUAqQCjAKIAsgCoAKQAqQCzAKMAsgCrAKgArgCzAKkAsgCwAKsAtQCzAK4ArgCwALUAWwBcAGIAYgBdAFsAZABlAGMAYwBiAGQAYgBjAF0ALgAvADEAKgAhACUAIgAjAB4ALAAtACQALAArADAAJQAvAC4AJAAjACwALgAqACUAIwAiACwAKwAhACoAKwAsACIAIgAhACsACQAEAAMAAQACAAMAAgAAAAUACQAMAA0ADAALAA4ACQAIAAQAAgABAAAADgANAAwADQAIAAkAAwAEAAEADQAKAAgABwABAAQABgAIAAoABAAGAAcACgAHAAYAhgCPAIMAhACCAI4AfQByAIAAfwCBAHMAhgCJAI8AjgCIAIQAfQB2AHIAcwB3AH8AhQCJAIYAhwCEAIgAfgB2AH0AfAB/AHcAiACJAIcAdwB2AHwAhQCHAIkAfgB8AHYAfgCHAIUAhQB8AH4A6wDuAPsA5wDeAOMA5gDgAN8A6ADkAOAA4ADmAOgA8QD9APUA+wD+APAA3wDeAOYA7ADkAOgA3gDnAOYA9QDkAOwA6wDnAOMA9QDsAPEA4wDuAOsA/gD9APEA+wDwAOsA8QDwAP4ANgFBAUABMQEtAToBLgEiASQBIgEuASoBLwEjASUBMAEpASYBMwE8ATUBNwE/AT4BPgEzATcBJAEtAS4BMwE1ASkBPgE8ATMBLQExAS4BKQEwATMBMgExAToBJgEjATABOgFBATIBIwEvATABQQE2ATIBJQE0AS8BNAE2AUABQAEvATQBCgEIAQcBDAENAQ4BDAEJAQsBDgEIAQoBDAEKAQkBDgEKAQwBGAEeAR8BGwEgASEBGQEcAR0BGAETAR4BIQEUARsBHQEaARkBGQETARgBGgEbARQBFAETARkBGQEaARQBAAHzAPIA6gDyAPMAAQEDAQUB+gDtAPcA8wD2AOoA9gD5APgAAAEGAQQB8gAGAQAB9wADAQEB/wAAAQQBAQH6APcABAECAf8A9ADtAPoAAgH8AP8A6QDtAPQA+AD8AAIB9ADyAOkA+AD5APwA6gDpAPIA+ADvAPYA7wDqAPYAdgFuAW0BagFtAW4BdwF5AXoBcAFrAXMBcAFtAWUBbwFsAWoBdAF1AXEBdgF7AXgBbQF7AXYBcwF5AXcBagFuAW8BdAF2AXgBcwF3AXABeAF1AXQBaAFrAXABcQFyAXQBZQFoAXABbwFyAXEBagFlAW0BcQFsAW8B3ADbAOIA4gDZAOUA1ADIANcAugC2AMQAuwDBALcAzgDTANAA4gDbANkA1ADNAMgAxAC/ALoAwgDBALsA4gDhANwA1QDNANQAwAC6AL8AwADCALsA4QDdANwA1QDOAM0AuwC6AMAA3QDaANwA0ADMAM4AxQDCAMAA3QDYANoAxQDJAMIA1gDYAN0AzADJAMUA0wDYANYA0ADJAMwA0wDVANgAzgDVANMASQFPAUYBTgFFAVIBTgFPAUkBTgFIAUUBSQFIAU4BEQEPARABFwEVARIBEgEWARcBEAESAREBFQERARIBQgFEAUMBOAE9ASgBOwFEAUIBKAEsATgBOwEnAUQBKwE4ASwBOQEnATsBKwE5ATgBOQErAScBaQFfAWMBXAFbAWQBVQFUAWEBVgFXAVMBXQFZAVgBXwFpAWYBYwFnAWkBYQFaAVUBXAFdAVgBZgFiAV8BVgFVAVoBWAFXAVwBZgFgAWIBWgFbAVYBXgFiAWABWwFcAVYBYAFZAV4BVwFWAVwBWQFdAV4BSwFHAUoBTAFQAU0BTQFQAVEBSgFMAUsBTQFLAUwB";
const HOURS = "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jQCKAJQAgQBvAGUAXwB0AGcAbwB0AIAAggBuAGsAZABzAGcAdABkAGYAbgCCAHMAdABmAHEAcgCEAJIAgAB6AHIAcQCGAJIAhABxAH8AegCUAJIAhgCKAIEAegCGAIEAlAC8ALkAxgC0AK0ApACcAKQArQCZAJwArQChAJoApwCwAK4AoQC1AL0AvwC+AMkAyACkALEAtACtAKcAmQCaAJkApwCxALkAtAChAKcAsAC5ALwAtAC1AK4AsAC+ALwAxgC4AK4AtQDGAMkAvgC/ALgAtQC9AL4AyADIAL8AvQA2AC8AQQAqACEAHgAuAB8ALQAmABwAHQAcACYAIAArACAAJgA1ADkALAA7AEYAQwA4ADYAQQAeAC8AKgAnACYAHQAsACAAKwAvADYAKgAdAB8AJwArADUALABBAEUAOAAfAC4AJwA7ADkANQA8ADgARQA3AC4ALQBDADkAOwBFAEYAPAAtADwANwA6AEYAOwA6ADcAPAA8AEYAOgBOAEoATQBKAE4ASQBcAF0AVgBNAFUAXABcAE4ATQBWAE4AXABjAFMAVABEAEIARwA0ACQAMwA0ADAAJQBTAGIAVwBiAFMAYwAlACQANABXAEQAUwBEADAANABHAFMARAA0AEIARACgAKIAqwCVAJcAogBwAH0AeQB5AGkAcAB4AG0AaAB8AHUAbQBtAHgAfACRAJgAjwCbAKAArACgAJUAogCJAHkAfQBoAGkAeACDAHUAfABpAHkAeACPAHUAgwB9AIwAiQCDAJEAjwCVAIkAjACbAJgAkQCMAJcAlQClAJgAmwCrAK8AoACsAKUAmwCvAKwAoADCALYAwQDCAMAAtwDKANYAywDKAMwA0wC3ALYAwgDTANYAygDKAMAAwgDCAMwAygCqALIAqACfAJ0AqgCTAIUAkACHAHYAewCIAH4AdwCWAJ4AiwCjALMApgCzAKMAqQCoAJ8AqgCTAJAAnQB3AHYAiACmAJ4AowCeAJYAowCdAJ8AkwCLAI4AlgCHAIUAkwCLAH4AjgB7AIUAhwB+AIgAjgCHAIgAdgAPABAAEwALAAkADAACAAQACAAIAAUAAgADAAEABgAGAAcAAwAOABIADQARABUAFAALAAwAEAAEAAkACAAAAAIABQAFAAYAAQAJAAsACAABAAAABQAQAA8ACwAKAAcABgATABUADwANAAcACgAVABEADwAKAA4ADQAOABEAFAAUABIADgAaABYAGAAZACgAKQAaACMAIgAbABcAFgApABcAGQAiABsAGgAbABkAFwAWABoAGwA/ADEAPQA+AFkAWgA/AFIAUABAADIAMQBaADIAPgBQAEAAPwBAAD4AMgAxAD8AQABsAGEAYABgAGoAbADOAMcAzQDDANEA0gDFAM8A0ADEAMcAzgDDALoA0QDQALsAxQC6AMMAxwDEALsAugC7AMQAxQC6AMcAxAABAQQBDgERAQoBAQEZARYBEQEOARUBGQEBAQ4BEQEZAREBDgHyAP0A9ADzAPUA/gDjAOEA6wDrAO4A4wDtAPoA+wDrAPUA7gD7AOYA7QD1APMA7gDsAO0A5gD+AP0A8wDmAOIA7AD9APIA8wDvAOwA4gDvAPIA9AD0AOwA7wA6ATkBRAEzASwBJQEfASUBLAEbAR8BLAEgAR0BKQEvAS0BIAE2ATsBQQFAAUkBRgElATIBMwEsASkBGwEdARsBKQEyATkBMwEgASkBLwE5AToBMwE2AS0BLwFAAToBRAE3AS0BNgFEAUkBQAFBATcBNgE7AUABRgFGAUEBOwFsAW0BeAFlAWABVgFeAVEBUgFhAVkBVQFRAV4BYQFvAXkBcQFvAXoBeQF4AX0BcAFhAVUBUQFpAVkBYQFpAW8BcQFgAV4BUgFmAVkBaQFSAVYBYAFxAWYBaQFWAWQBZQF0AXoBbwFsAWUBZAF1AXoBdAFkAW0BbAF9AXoBdQF4AXABbAF1AXABfQECAQMBDAEMAQ0BAgEXARgBFAEMARMBFwEXAQ0BDAEUAQ0BFwHkANwA2wDbAOUA5AAIAfgABgEHASYBJwEIASMBIQEJAfkA+AAnAfkABwEhAQkBCAEJAQcB+QD4AAgBCQFPAVgBXAFUAVABXwEwAT0BPwEwATwBPQE/ATEBMAFKAVoBSwFcAV0BTwFUAUUBUAFFAT8BPQE/AT4BMQFPAVQBWAFHAT8BRQFLATEBPgFFAVQBRwE+AUoBSwFUAU8BRwFOAVoBSgFOAU8BXQFdAVoBTgF3AWsBagFqAXYBdwFnAXMBaAFnAWMBbgFbAVcBYgFTAUwBQwFMAU0BQgFyAXMBZwFCAUMBTAFuAXIBZwFDAUgBUwFiAW4BYwFIAVcBUwFjAVsBYgFXAVsBUwHwAOcA6QDfANkA3QDgAN4A2gDoAPEA6gDxAOcA8ADaANkA3wDoAOcA8QDaAN8A4ADgAOcA6ADnAOAA3wAkASoBNAEaARIBHgH8AAABCwH2APwACwEFAfcA9gAQAQ8B/wAcAS4BIgEoASsBOAEkAR4BKgEaAQsBAAELAQUB9gAAARIBGgH/APcABQEeASQBGgEFARAB/wA0ASsBJAEcAQ8BEAE0ATgBKwEiAQ8BHAE4ATUBKAEoAS4BHAE1AS4BKAGHAYoBjAGJAYgBjgF7AX8BgQF7AX4BfwGBAXwBewGEAYsBhQGHAYkBigGJAYIBiAGCAYEBfwGBAYABfAGMAY0BhwGDAYEBggGFAXwBgAGCAYkBgwGAAYQBhQGJAYcBgwGGAYsBhAGGAYcBjQGNAYsBhgGdAaQBoQGeAZ8BogGaAZQBmwGUAZIBjwGXAZEBlgGYAZMBkAGZAZwBlQGcAaABowGaAZsBnwGUAZoBkgGYAZUBkwGcAZkBoAGfAZ4BmgGVAZgBmQGiAaQBngGQAZcBmAGkAZ0BngGQAZEBlwGhAZcBnQGWAZ0BlwE=";
const NOTE = "j8L1vZqZGb4zmpk2AwAAAPD09AAAAAAAHAAmAAAAAAAAAP//ERG7uxERZuaZGTMzmRm7O5kZzEyZGVVVmRlmZpkZ7m6ZGf9/mRmIiJkZmZmZGSKiEJHMTBCRVVUQkf9/EJGIiDKzMzMys7s7MrNmZjKz7m4ys5mZMrMioru7u7u7u2bmzMwAAMzM//8JAAIAAAAOAAYABQAPAAgABwAQAAoACQARAAwACwAAAAQABQADAAEAAgACAAEAAAAFABMADgAPABQACAAJABUAEAARABYADAAAAAUABgAZAAEAAwAaAAQAAAATAA8ADgAVABEAEAAAAAYABwAZABsAAQAaABIABAATABQADwAVABYAEQAAAAcACAAYABsAGQATABIAGgAAAAgACQAaABsAGAAKAAIACQAUABMAGgALAAIACgAVABQAGgAMAAIACwAaABgAFQANAAIADAAYABYAFQAXAAIADQAYABcAFgAXABgAAgBKai8AAAAAAAQAAgAREbu7ERFm5ru7u7u7u2bmAQACAAMAAgABAAAAiIiIAAAAAAAUAAoAmRkzM5kZuzuZGcxMmRlVVZkZZmaZGe5umRn/f5kZiIiZGZmZmRkiohCRzEwQkVVVEJH/fxCRiIgyszMzMrO7OzKzZmYys+5uMrOZmTKzIqIBAA4ADwAOAAEAAAADAAoACwAKAAMAAgAFABAAEQAQAAUABAAMAAcABgAHAAwADQASAAkACAAJABIAEwA=";


const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const OVER = { over: true };
const SOLID = { solid: true };

const ground = (k: SiteKit, w: KitWall, s: number, o = 0.4) => { const p = w.at(s, 0, o); return k.groundAt(p[0], p[2]); };

const glass = (w: KitWall, s0: number, s1: number, y0: number, y1: number, o = 0.02, frame = '#2a2b2d', over = false) =>
  w.pane(s0, s1, y0, y1, o, { frame, shape: 'punched', over });

function glazing(k: SiteKit, w: KitWall, s0: number, s1: number, y0: number, y1: number, o: number, frame: Surf, pitch = 1.3, transom = 0, over = false) {
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), step = (s1 - s0) / n, f = hex(frame.c), opt = { over };
  const group = k.lod ? 3 : 2;
  for (let i = 0; i < n; i += group) glass(w, s0 + i * step, Math.min(s1, s0 + (i + group) * step), y0, y1, o, f, over);
  if (k.lod) return;
  const t = 0.035, d = o + 0.07;
  w.box(frame, s0, s1, y0, y0 + 0.1, o, d, opt);
  w.box(frame, s0, s1, y1 - 0.08, y1, o, d, opt);
  if (transom) w.box(frame, s0, s1, transom - t, transom + t, o, d - 0.01, opt);
  for (let i = 0; i <= n; i++) {
    const s = s0 + i * step;
    w.box(frame, Math.max(s0, s - t), Math.min(s1, s + t), y0 + 0.1, y1 - 0.08, o, d, opt);
  }
}

function hung(k: SiteKit, w: KitWall, s: number, y0: number, W: number, H: number, trim: Surf, frame: Surf, o = 0, over = false) {
  const a = s - W / 2, b = s + W / 2, y1 = y0 + H, opt = { over };
  glass(w, a, b, y0, y1, o + 0.02, hex(frame.c), over);
  if (k.lod) return;
  const c = 0.1, d = o + 0.12, m = y0 + H / 2;
  w.box(trim, a - c, a, y0, y1, o, d, opt);
  w.box(trim, b, b + c, y0, y1, o, d, opt);
  w.box(trim, a - c - 0.02, b + c + 0.02, y1, y1 + 0.13, o, d + 0.02, opt);
  w.box(trim, a - c - 0.06, b + c + 0.06, y0 - 0.08, y0, o, d + 0.06, opt);
  w.box(frame, a, b, m - 0.03, m + 0.03, o + 0.02, o + 0.07, opt);
  if (k.close) {
    w.box(frame, a, b, y0, y0 + 0.06, o + 0.02, o + 0.06, opt);
    w.box(frame, a, b, y1 - 0.05, y1, o + 0.02, o + 0.07, opt);
    w.box(trim, a - c, b + c, y0 - 0.2, y0 - 0.08, o, o + 0.05, opt);
  }
}

function plinth(w: KitWall, c: Surf, top: number, gaps: [number, number][] = [], o = 0.06) {
  const cuts = [...gaps, ...w.doors.map((d): [number, number] => [d.s0 - 0.15, d.s1 + 0.15]), ...w.storefronts.map((f): [number, number] => [f.s0, f.s1])].sort((p, q) => p[0] - q[0]);
  let s = 0;
  for (const [a, b] of [...cuts, [w.length, w.length]]) {
    if (a - s > 0.05) w.box(c, s, a, -0.4, top, 0, o, { under: false });
    s = Math.max(s, b);
  }
}

function wallPack(k: SiteKit, w: KitWall, s: number, y: number, o = 0, over = false) {
  if (k.lod) return;
  const opt = { over };
  w.box(paint(0x3a3530, SURF.metal), s - 0.17, s + 0.17, y - 0.12, y + 0.14, o, o + 0.2, opt);
  w.box(paint(0xffe2b8, SURF.lamp), s - 0.13, s + 0.13, y - 0.15, y - 0.12, o + 0.04, o + 0.18, opt);
  w.face(paint(0xffe2b8, SURF.lamp), [s - 0.12, s + 0.12, y - 0.09, y + 0.02], o + 0.21, opt);
}

function awning(k: SiteKit, w: KitWall, s0: number, s1: number, y: number, D: number, drop: number, c: Surf, o = 0, over = false) {
  const opt = { over }, v = 0.25, lo = y - drop, out = o + D, under = k.shade(c, 0.6);
  const top: P3[] = [[s0, y, o], [s1, y, o], [s1, lo, out], [s0, lo, out]];
  w.quad(c, top, [0, 1, 0.6], opt);
  w.quad(under, top.map(([s, h, d]): P3 => [s, h - 0.02, d]), [0, -1, -0.6], opt);
  w.face(c, [s0, s1, lo - v, lo], out, { over, twoSided: true });
  if (k.lod) return;
  for (const [s, dir] of [[s0, -1], [s1, 1]]) {
    const side: P3[] = [[s, y, o], [s, lo, out], [s, lo - v, out], [s, lo - v, o]];
    w.quad(c, side, [dir, 0, 0], opt);
    w.quad(under, side.map(([q, h, d]): P3 => [q - dir * 0.01, h, d]), [-dir, 0, 0], opt);
  }
}

function wide(k: SiteKit, w: KitWall, s: number, y0: number, W: number, H: number, n: number, frame: Surf, reveal: Surf, o = 0, over = false) {
  const a = s - W / 2, b = s + W / 2, y1 = y0 + H, opt = { over };
  glass(w, a, b, y0, y1, o + 0.02, hex(frame.c), over);
  if (k.lod) return;
  const c = 0.12, d = o + 0.16, t = 0.06;
  w.box(reveal, a - c, a, y0, y1, o, d, opt);
  w.box(reveal, b, b + c, y0, y1, o, d, opt);
  w.box(reveal, a - c, b + c, y1, y1 + c, o, d, opt);
  w.box(reveal, a - c - 0.05, b + c + 0.05, y0 - 0.1, y0, o, d + 0.06, opt);
  w.box(frame, a, b, y0, y0 + t, o + 0.02, o + 0.08, opt);
  w.box(frame, a, b, y1 - t, y1, o + 0.02, o + 0.08, opt);
  w.box(frame, a, a + t, y0 + t, y1 - t, o + 0.02, o + 0.08, opt);
  w.box(frame, b - t, b, y0 + t, y1 - t, o + 0.02, o + 0.08, opt);
  for (let i = 1; i < n; i++) { const q = a + (W * i) / n; w.box(frame, q - 0.04, q + 0.04, y0 + t, y1 - t, o + 0.02, o + 0.09, opt); }
}

function hood(k: SiteKit, w: KitWall, s0: number, s1: number, y: number, D: number, drop: number, c: Surf, o = 0, over = false) {
  const opt = { over }, lo = y - drop, out = o + D, v = 0.12;
  const top: P3[] = [[s0, y, o], [s1, y, o], [s1, lo, out], [s0, lo, out]];
  w.quad(c, top, [0, 1, 0.8], opt);
  w.face(c, [s0, s1, lo - v, lo], out, { over, twoSided: true });
  if (k.lod) return;
  const under = k.shade(c, 0.55);
  w.quad(under, top.map(([s, h, d]): P3 => [s, h - 0.03, d]), [0, -1, -0.8], opt);
  for (const [s, dir] of [[s0, -1], [s1, 1]]) {
    const side: P3[] = [[s, y, o], [s, lo, out], [s, lo - v, out], [s, lo - v, o]];
    w.quad(k.shade(c, 0.9), side, [dir, 0, 0], opt);
    w.quad(under, side.map(([q, h, d]): P3 => [q - dir * 0.02, h, d]), [-dir, 0, 0], opt);
  }
  if (k.close) for (let s = s0 + 0.4; s < s1 - 0.2; s += 0.4) w.beam(k.shade(c, 0.85), [s, y + 0.01, o], [s, lo + 0.01, out], 0.03, opt);
}

function rail(k: SiteKit, w: KitWall, s0: number, o0: number, s1: number, o1: number, y: number, c: Surf, pitch = 0.3, H = 0.95, over = false) {
  const opt = { over };
  w.beam(c, [s0, y + H, o0], [s1, y + H, o1], 0.07, opt);
  if (k.lod) return;
  w.beam(c, [s0, y + 0.1, o0], [s1, y + 0.1, o1], 0.05, opt);
  const n = Math.max(1, Math.round(Math.hypot(s1 - s0, o1 - o0) / (k.close ? pitch : pitch * 1.6))), alt = k.shade(c, 0.92);
  const alongS = Math.abs(s1 - s0) > Math.abs(o1 - o0), hs = alongS ? 0.025 : 0.018, ho = alongS ? 0.018 : 0.025;
  for (let i = 1; i < n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, o = o0 + ((o1 - o0) * i) / n;
    w.box(i % 3 ? c : alt, s - hs, s + hs, y + 0.1, y + H, o - ho, o + ho, { over, under: false });
  }
}

function sash(k: SiteKit, w: KitWall, s: number, y0: number, W: number, H: number, trim: Surf, frame: Surf = trim) {
  const a = s - W / 2, b = s + W / 2, y1 = y0 + H;
  glass(w, a, b, y0, y1, 0.02, hex(frame.c));
  if (k.lod) return;
  const c = 0.1;
  w.box(trim, a - c, b + c, y1, y1 + 0.12, 0, 0.1);
  w.box(trim, a - c - 0.04, b + c + 0.04, y0 - 0.07, y0, 0, 0.14);
  w.box(trim, a - c, a, y0, y1, 0, 0.08, { under: false });
  w.box(trim, b, b + c, y0, y1, 0, 0.08, { under: false });
  w.face(frame, [a, b, y0 + H / 2 - 0.03, y0 + H / 2 + 0.03], 0.04);
}

function corners(k: SiteKit, w: KitWall, c: Surf, y0 = 0.5) {
  if (k.lod) return;
  for (const u of [0, w.length - 0.13]) w.box(c, u, u + 0.13, y0, w.top, 0, 0.04, { under: false });
}

function plane(w: KitWall, d = 0): KitWall {
  const e = w.raw.e, mv = (p: XZ): XZ => [p[0] + e.nx * d, p[1] + e.nz * d];
  return Object.assign(Object.create(Object.getPrototypeOf(w)) as KitWall, w, { raw: { ...w.raw, e: { ...e, a: mv(e.a), b: mv(e.b) } }, keep: [], storefronts: [] });
}
const deep = (k: SiteKit) => k.lod === 0 && k.fine;
function open(k: SiteKit, w: KitWall, s0: number, s1: number, y0: number, y1: number, reach = 0.2) {
  if (!deep(k) || k.raw.col) return;
  const B = k.raw.model.base;
  carve(k.raw.m, w.raw.e, { s0, s1, y0: y0 + B, y1: y1 + B }, -0.7, reach);
}
function reveal(k: SiteKit, w: KitWall, c: Surf, s0: number, s1: number, y0: number, y1: number, D: number, sill = true) {
  if (!deep(k)) return;
  const side = k.shade(c, 0.86), head = k.shade(c, 0.7);
  w.quad(side, [[s0, y0, 0], [s0, y0, -D], [s0, y1, -D], [s0, y1, 0]], [1, 0, 0], OVER);
  w.quad(side, [[s1, y0, 0], [s1, y0, -D], [s1, y1, -D], [s1, y1, 0]], [-1, 0, 0], OVER);
  w.quad(head, [[s0, y1, 0], [s1, y1, 0], [s1, y1, -D], [s0, y1, -D]], [0, -1, 0], OVER);
  if (sill) w.quad(c, [[s0, y0, 0], [s1, y0, 0], [s1, y0, -D], [s0, y0, -D]], [0, 1, 0], OVER);
}
function sunkDoor(k: SiteKit, w: KitWall, c: Surf, s0: number, s1: number, y0: number, y1: number, D: number, opts: DoorOpts) {
  const d = deep(k) ? D : 0;
  open(k, w, s0, s1, y0, y1);
  reveal(k, w, c, s0, s1, y0, y1, d + 0.02);
  const fit = craftDoor(w, { s0, s1, y0, y1 }, { kind: 'storefront', inside: true, handle: 'pull', over: true, solid: false, ...opts, o: -d });
  return fit ? fit.glass + (deep(k) ? 0 : 0.06) : 0.02;
}
function sunkWin(k: SiteKit, w: KitWall, c: number, y0: number, W: number, H: number, opts: CW.WindowOpts = {}) {
  const D = opts.depth ?? 0.16;
  CW.window(w, CW.centred(c, y0, W, H), { frame: 0x262524, depth: D, sill: false, over: true, ...opts });
  return deep(k) ? -D : 0.035;
}

type Pt = [number, number];
const oval = (x: number, y: number, rx: number, ry = rx, n = 20): Pt[] => Array.from({ length: n }, (_, i): Pt => [x + rx * Math.cos((i / n) * 2 * Math.PI), y + ry * Math.sin((i / n) * 2 * Math.PI)]);
function blob(p: Pt[], n = 3): Pt[] {
  const out: Pt[] = [], L = p.length;
  for (let i = 0; i < L; i++) {
    const [a, b, c, d] = [p[(i + L - 1) % L], p[i], p[(i + 1) % L], p[(i + 2) % L]];
    for (let j = 0; j < n; j++) {
      const t = j / n, f = (i2: number) => 0.5 * (2 * b[i2] + (c[i2] - a[i2]) * t + (2 * a[i2] - 5 * b[i2] + 4 * c[i2] - d[i2]) * t * t + (3 * b[i2] - a[i2] - 3 * c[i2] + d[i2]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}
const put = (p: Pt[], x: number, y: number, s: number, sy = s): Pt[] => p.map(([a, b]): Pt => [x + a * s, y + b * sy]);
const rect = (x0: number, x1: number, y0: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
function art(k: SiteKit, w: KitWall, o: number, lit = false) {
  let i = 0;
  const step = deep(k) ? 0.004 : 0.012;
  const next = () => o + step * i++;
  return {
    fill: (p: Pt[], color: number, holes?: Pt[][]) => { Signs.shape(w, p, { color, o: next(), lit, over: true, holes }); },
    text: (t: Signs.Text, x: number, y: number, opts: Signs.LetterOpts) => { Signs.lettering(w, t, x, y, { style: 'flat', o: next(), lit, over: true, ...opts }); },
    get o() { return o + step * i; },
  };
}

function service(k: SiteKit, w: KitWall, s: number, g: number, n: number, top: number) {
  if (k.lod) return;
  const st = paint(0xa4a7a8), dk = paint(0x8c8f90), W = n * 0.3, a = s - W / 2;
  w.box(dk, a - 0.03, a + W + 0.03, g + 1.05, g + 1.2, 0, 0.1);
  for (let i = 0; i < n; i++) {
    const c = a + 0.15 + i * 0.3;
    w.box(st, c - 0.12, c + 0.12, g + 1.2, g + 1.62, 0, 0.09);
    w.face(paint(0x7d878b), oval(c, g + 1.43, 0.085, 0.085, 12), 0.18, { depth: 0.09 });
    if (k.close) w.box(dk, c - 0.015, c + 0.015, g - 0.1, g + 1.05, 0.02, 0.05, { under: false });
  }
  const r = a + W + 0.22;
  w.box(st, r - 0.13, r + 0.13, g + 1.0, g + 1.6, 0, 0.13);
  w.box(dk, a + W, r - 0.13, g + 1.1, g + 1.15, 0.03, 0.08);
  w.box(st, r - 0.025, r + 0.025, g + 1.6, top, 0.03, 0.08);
  w.box(dk, r - 0.06, r + 0.06, top, top + 0.12, 0, 0.14);
  if (k.close) for (let y = g + 2.6; y < top - 0.2; y += 1.2) w.box(dk, r - 0.04, r + 0.04, y, y + 0.03, 0, 0.09);
}

function strip(k: SiteKit, w: KitWall, s0 = 0, s1 = w.length, y0 = -1, y1 = w.crown - 0.05, wide = 0.8) {
  const m = k.raw.m;
  if (k.raw.col || !m?.f || k.lod > 1) return;
  const { f, idx } = m, e = w.raw.e, B = k.raw.model.base;
  const cx = e.a[0] + e.tx * e.len / 2, cz = e.a[1] + e.tz * e.len / 2, R2 = e.len / 2 + 2;
  for (let t = 0; t < m.ni; t += 3) {
    const a = idx[t] * 10;
    if (Math.abs(f[a] - cx) > R2 || Math.abs(f[a + 2] - cz) > R2) continue;
    let lo = 1e9, hi = -1e9, out = -1e9, ok = true;
    for (let j = 0; j < 3 && ok; j++) {
      const i = idx[t + j] * 10, dx = f[i] - e.a[0], dz = f[i + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, y = f[i + 1] - B;
      ok = o > -0.03 && o < 1.2 && s > s0 - 0.01 && s < s1 + 0.01 && y > y0 && y < y1;
      lo = Math.min(lo, s); hi = Math.max(hi, s); out = Math.max(out, o);
    }
    if (ok && out > 0.015 && hi - lo < wide) idx[t + 1] = idx[t + 2] = idx[t];
  }
}

function fade(k: SiteKit, w: KitWall, c: Surf, s0: number, s1: number, y0: number, y1: number, lo: number, hi: number, o = 0.008) {
  if (k.lod || k.raw.col || s1 - s0 < 0.02) return;
  const m = k.raw.m, n0 = m.nv, mid = (y0 + y1) / 2 + k.raw.model.base;
  if (!w.quad(c, [[s0, y0, o], [s1, y0, o], [s1, y1, o], [s0, y1, o]], [0, 0, 1], OVER)) return;
  for (let i = n0; i < m.nv; i++) {
    const t = m.f[i * 10 + 1] < mid ? lo : hi;
    m.c[i * 4] = (t >> 16) & 255; m.c[i * 4 + 1] = (t >> 8) & 255; m.c[i * 4 + 2] = t & 255;
  }
}
function grime(k: SiteKit, w: KitWall, c: Surf, s0: number, s1: number, y: number, H = 0.7, gaps: [number, number][] = [], o = 0.008, dark = 0.8) {
  let u = s0;
  for (const [a, b] of [...gaps, [s1, s1]]) {
    fade(k, w, c, u, Math.min(a, s1), y - 0.4, y, shade(c.c, dark), shade(c.c, dark), o);
    fade(k, w, c, u, Math.min(a, s1), y, y + H, shade(c.c, dark), c.c, o);
    u = Math.max(u, b);
  }
}

function skin(k: SiteKit, q: KitWall, d: number, c: Surf, a: number, b: number, top: number, doors: number[] = [], ends: [boolean, boolean] = [true, true]) {
  if (!d) return;
  q.face(c, [a, b, -0.9, top], 0, OVER);
  if (ends[0]) q.quad(c, [[a, -0.9, -d], [a, -0.9, 0], [a, top, 0], [a, top, -d]], [-1, 0, 0], OVER);
  if (ends[1]) q.quad(c, [[b, -0.9, -d], [b, -0.9, 0], [b, top, 0], [b, top, -d]], [1, 0, 0], OVER);
  q.quad(c, [[a, top, -d], [b, top, -d], [b, top, 0], [a, top, 0]], [0, 1, 0], OVER);
  if (!k.raw.col) return;
  let u = a;
  for (const [g0, g1] of [...doors.map((x): [number, number] => [x - 1.2, x + 1.2]), [b, b]]) {
    if (g0 - u > 0.05) q.box(c, u, g0, -0.5, 3, -d, 0, { solid: true, over: true });
    u = g1;
  }
}

const hash1 = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function wear(k: SiteKit, w: KitWall, c: Surf, s0: number, s1: number, y0: number, y1: number, seed: number, count = 5) {
  if (k.lod) return;
  for (let i = 0; i < count; i++) {
    const r = (j: number) => hash1(seed * 31 + i * 7 + j);
    const W = 1.6 + r(1) * 3.2, H = 0.8 + r(2) * 1.8;
    if (s1 - s0 < W + 0.4 || y1 - y0 < H + 0.2) continue;
    const a = s0 + 0.2 + r(3) * (s1 - s0 - W - 0.4), y = y0 + r(4) * (y1 - y0 - H);
    const t = r(5) < 0.5 ? shade(c.c, 0.95) : shade(c.c, 1.04);
    w.face(paint(t, c.s), [a, a + W, y, y + H], 0.006, OVER);
    if (r(6) < 0.6) w.face(paint(t, c.s), [a + W * 0.3, a + W * 0.8, y + H, Math.min(y1, y + H + 0.5)], 0.006, OVER);
  }
  for (let i = 0; i < count; i++) {
    const r = (j: number) => hash1(seed * 17 + i * 11 + j + 50);
    const u = s0 + 0.5 + r(1) * (s1 - s0 - 3), W = 1.2 + r(2) * 1.6, H = 0.8 + r(3) * 1.4;
    fade(k, w, c, u, u + W, Math.max(y0, y1 - H), y1, c.c, shade(c.c, 0.92), 0.011);
  }
}
function infilled(k: SiteKit, w: KitWall, c: Surf, s: number, y0: number, W: number, H: number, lintel: Surf) {
  if (k.lod) return;
  w.box(k.shade(c, 0.93), s - W / 2, s + W / 2, y0, y0 + H, 0, 0.02, { over: true, under: false });
  w.box(lintel, s - W / 2 - 0.1, s + W / 2 + 0.1, y0 + H, y0 + H + 0.18, 0, 0.04, OVER);
  w.box(lintel, s - W / 2 - 0.06, s + W / 2 + 0.06, y0 - 0.08, y0, 0, 0.06, OVER);
}

function wipe(k: SiteKit, w: KitWall, s0: number, s1: number, y0 = -1.5, y1 = 4.5, reach = 2.5) {
  const m = k.raw.m;
  if (k.raw.col || !m?.f) return;
  const { f, idx } = m, e = w.raw.e, B = k.raw.model.base;
  for (let t = 0; t < m.ni; t += 3) {
    let out = -1e9, ok = true;
    for (let j = 0; j < 3 && ok; j++) {
      const i = idx[t + j] * 10, dx = f[i] - e.a[0], dz = f[i + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, y = f[i + 1] - B;
      ok = o > -0.8 && o < reach && s > s0 && s < s1 && y > y0 && y < y1;
      out = Math.max(out, o);
    }
    if (ok && out > 0.005) idx[t + 1] = idx[t + 2] = idx[t];
  }
}

const baked = new Map<string, DataView>();
function bytesOf(src: string): DataView {
  let v = baked.get(src);
  if (!v) {
    const bin = atob(src), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    baked.set(src, (v = new DataView(u.buffer)));
  }
  return v;
}
function pen(k: SiteKit, w: KitWall, glow = false) {
  const m = k.raw.m, e = w.raw.e, B = k.raw.model.base, flip = -e.tz * e.nx + e.tx * e.nz < 0;
  m.paint({ c: 0xffffff, s: glow ? SURF.lamp : SURF.plain }, glow ? SIGN_GLOW : 0, 0);
  return {
    m,
    v: (s: number, y: number, o: number, r: number, g: number, b: number, ns = 0, ny = 0, no = 1) => {
      const i = m.v(e.a[0] + e.tx * s + e.nx * o, y + B, e.a[1] + e.tz * s + e.nz * o, e.tx * ns + e.nx * no, ny, e.tz * ns + e.nz * no, s, y);
      m.c[i * 4] = r; m.c[i * 4 + 1] = g; m.c[i * 4 + 2] = b;
      return i;
    },
    t: (a: number, b: number, c: number) => { if (flip) m.tri(a, c, b); else m.tri(a, b, c); },
  };
}
function picture(k: SiteKit, w: KitWall, src: string, s0: number, s1: number, y0: number, y1: number, o: number, glow = false) {
  if (k.raw.col) return;
  const d = bytesOf(src), nv = d.getUint32(0, true), nt = d.getUint32(4, true), p = pen(k, w, glow), n0 = p.m.nv;
  const C = 8 + nv * 4, I = C + nv * 3 + ((nv * 3) & 1), sx = (s1 - s0) / 65535, sy = (y1 - y0) / 65535;
  for (let i = 0; i < nv; i++) p.v(s0 + d.getUint16(8 + i * 4, true) * sx, y0 + d.getUint16(10 + i * 4, true) * sy, o, d.getUint8(C + i * 3), d.getUint8(C + i * 3 + 1), d.getUint8(C + i * 3 + 2));
  for (let i = 0; i < nt * 6; i += 6) p.t(n0 + d.getUint16(I + i, true), n0 + d.getUint16(I + i + 2, true), n0 + d.getUint16(I + i + 4, true));
}
function emblem(k: SiteKit, w: KitWall, src: string, s: number, y: number, o: number, glow = false, sx = 1, sy = sx, tint?: number) {
  if (k.raw.col) return;
  const d = bytesOf(src), x0 = d.getFloat32(0, true), y0 = d.getFloat32(4, true), q = d.getFloat32(8, true), parts = d.getUint32(12, true), p = pen(k, w, glow);
  let at0 = 16;
  for (let j = 0; j < parts; j++) {
    const c = tint ?? d.getUint32(at0, true), z = d.getFloat32(at0 + 4, true), nv = d.getUint16(at0 + 8, true), nt = d.getUint16(at0 + 10, true), n0 = p.m.nv;
    at0 += 12;
    for (let i = 0; i < nv; i++, at0 += 4) p.v(s + (x0 + d.getUint16(at0, true) * q) * sx, y + (y0 + d.getUint16(at0 + 2, true) * q) * sy, o + z, (c >> 16) & 255, (c >> 8) & 255, c & 255);
    for (let i = 0; i < nt; i++, at0 += 6) p.t(n0 + d.getUint16(at0, true), n0 + d.getUint16(at0 + 2, true), n0 + d.getUint16(at0 + 4, true));
  }
}
function returns(k: SiteKit, w: KitWall, rings: number[][], s: number, y: number, o0: number, o1: number, c: number) {
  if (k.raw.col) return;
  const p = pen(k, w), r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  for (const R0 of rings) for (let i = 0; i < R0.length; i += 2) {
    const j = (i + 2) % R0.length, ax = R0[i] + s, ay = R0[i + 1] + y, bx = R0[j] + s, by = R0[j + 1] + y, l = Math.hypot(bx - ax, by - ay);
    if (l < 1e-5) continue;
    const ns = (by - ay) / l, ny = (ax - bx) / l;
    const A = p.v(ax, ay, o0, r, g, b, ns, ny, 0), Bv = p.v(bx, by, o0, r, g, b, ns, ny, 0), C = p.v(bx, by, o1, r, g, b, ns, ny, 0), D = p.v(ax, ay, o1, r, g, b, ns, ny, 0);
    p.t(A, Bv, C); p.t(A, C, D);
  }
}

function noise(x: number, y: number, seed: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const h = (p: number, q: number) => hash1(p * 57.3 + q * 113.9 + seed * 7.1);
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}
const ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function sheet(k: SiteKit, w: KitWall, c: Surf, gr = 0) {
  const m = k.raw.m, e = w.raw.e, B = k.raw.model.base, flip = -e.tz * e.nx + e.tx * e.nz < 0;
  m.paint(c, 0, gr);
  return {
    m,
    v: (s: number, y: number, o: number, col: number, ns = 0, ny = 0, no = 1, u = s, t = y) => {
      m.col = col;
      const l = Math.hypot(ns, ny, no) || 1;
      return m.v(e.a[0] + e.tx * s + e.nx * o, y + B, e.a[1] + e.tz * s + e.nz * o, (e.tx * ns + e.nx * no) / l, ny / l, (e.tz * ns + e.nz * no) / l, u, t);
    },
    q: (a: number, b: number, c2: number, d: number) => { if (flip) m.q(a, d, c2, b); else m.q(a, b, c2, d); },
    t: (a: number, b: number, c2: number) => { if (flip) m.tri(a, c2, b); else m.tri(a, b, c2); },
  };
}

type Hole = [number, number, number, number];
function aged(k: SiteKit, w: KitWall, c: Surf, a: number, b: number, y0: number, y1: number, holes: Hole[], tone: (s: number, y: number) => number, cell = 0.5, o = 0) {
  if (k.raw.col) return;
  if (!deep(k)) { w.face(c, [a, b, y0, y1], o, OVER); return; }
  const cut = (p: number, q: number, more: number[]) => {
    const n = Math.max(1, Math.round((q - p) / cell)), xs = more.filter((x) => x > p + 0.02 && x < q - 0.02);
    const all = [p, q, ...xs];
    for (let i = 1; i < n; i++) { const x = p + ((q - p) * i) / n; if (!xs.some((h) => Math.abs(h - x) < cell * 0.4)) all.push(x); }
    return all.sort((m, n2) => m - n2).filter((x, i, l) => !i || x - l[i - 1] > 0.01);
  };
  const hs = holes.filter((h) => h[1] > a && h[0] < b && h[3] > y0 && h[2] < y1);
  const xs = cut(a, b, hs.flatMap((h) => [h[0], h[1]])), ys = cut(y0, y1, hs.flatMap((h) => [h[2], h[3]]));
  const g = sheet(k, w, c), id: number[] = [];
  for (const y of ys) for (const x of xs) id.push(tone(x, y));
  const W = xs.length;
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < W - 1; i++) {
    const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
    if (hs.some((h) => x > h[0] && x < h[1] && y > h[2] && y < h[3])) continue;
    const n = j * W + i;
    g.q(g.v(xs[i + 1], ys[j + 1], o, id[n + W + 1]), g.v(xs[i], ys[j + 1], o, id[n + W]), g.v(xs[i], ys[j], o, id[n]), g.v(xs[i + 1], ys[j], o, id[n + 1]));
  }
}

function span(w: KitWall, a: XZ, b: XZ): KitWall {
  const e = w.raw.e, len = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
  const sg = e.tx * e.nz - e.tz * e.nx > 0 ? 1 : -1;
  return Object.assign(Object.create(Object.getPrototypeOf(w)) as KitWall, w, { length: len, raw: { ...w.raw, e: { ...e, a, b, len, tx, tz, nx: -tz * sg, nz: tx * sg } }, keep: [], storefronts: [], doors: [], runs: [{ s0: 0, s1: len, y0: 0, ground: 0, clear: 20, street: false }] });
}
