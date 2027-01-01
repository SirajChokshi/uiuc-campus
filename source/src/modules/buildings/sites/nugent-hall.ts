import { ALL, B, L, R, T } from '../realism/facades-mesh.ts';
import { MODE, ROOM, SURF, TRIM, at, pt2, type Door, type MeshBuf, type Model, type Site, type Style, type Surf, type Win } from './_api.ts';
import { Hall, Ink, dim, fitOf, hash, less, surf, win, type Rect, type Side, type Span } from './_nugent-hall-kit.ts';

const BRICK = surf(0xa65c3a, SURF.brick);
const STONE = surf(0xe6dcc8, SURF.dressed);
const STONE_J = surf(0xb3a891, SURF.dressed);
const BRICK_J = dim(BRICK, 0.72);
const ALU = surf(0xc9cdcf), ALU_D = surf(0x8d9396);
const SPANDREL = surf(0xd3d8da);
const COPING = surf(0xc4c8ca);
const WHITE = surf(0xe8e6e0);
const DARK = surf(0x2c2f31, SURF.metal);
const LAMP = surf(0xfff0d8, SURF.lamp);
const LOUVER = surf(0x8f9497, SURF.louver);
const GLASS = 0x3c4e58, CURTAIN = 0x4f6f70;

const G = 3.8;
const SILL = 0.82, TALL = 1.78, GSILL = 1.12;
const JAMB = 0.19, JD = 0.075, LINTEL = 0.4, LD = 0.13, COURSE = 0.15, CD = 0.105;
const TSILL = 0.5, TTALL = 2.05, PROUD = 0.07;

type Kind = 'pair' | 'one';
interface Bays { k: Kind; at: number[]; top?: number }
interface Elev {
  bays: Bays[];
  slots?: Span[];
  behind?: Span;
  lobby?: { wins: [number, number][];   banded?: boolean };
  apart?: boolean;
}

const seq = (a: number, step: number, n: number) => Array.from({ length: n }, (_, i) => a + i * step);
const pair = (...at: number[]): Bays => ({ k: 'pair', at });
const ones = (a: number, step: number, n: number): Bays => ({ k: 'one', at: seq(a, step, n) });
const N: Span = [0, -1], S: Span = [0, 1], E: Span = [1, 0], W: Span = [-1, 0];

const ELEVS: [number, Span, Span, Elev][] = [
  [0, S, [-813, 412.2], { bays: [pair(-822.75, -817.55), pair(-809.35, -804.15)], slots: [[-815.05, -811.85]],
    lobby: { wins: [[-816.75, 2.1], [-813.45, 3.0], [-809.75, 2.3], [-806.75, 2.3], [-803.75, 2.3]] } }],
  [0, S, [-832, 411.8], { bays: [pair(-836.2, -830.6)] }],
  [0, S, [-845, 409], { bays: [pair(-848.1, -842.5)] }],
  [0, N, [-845, 393.8], { bays: [ones(-854.9, 3.45, 7)],
    lobby: { banded: true, wins: seq(-854.9, 3.45, 7).map((x): [number, number] => [x, 2.6]) } }],
  [0, N, [-827, 394.8], { bays: [ones(-827.45, 3.84, 1)], lobby: { banded: true, wins: [[-827.4, 1.6]] } }],
  [0, N, [-813, 397], { bays: [ones(-822.8, 3.84, 6)],
    lobby: { banded: true, wins: seq(-815.6, 3.84, 4).map((x): [number, number] => [x, 2.8]) } }],
  [0, W, [-865, 407], { bays: [ones(405.5, 3.84, 2)], lobby: { wins: [] } }],
  [3, W, [-865.4, 440], { bays: [ones(414.4, 3.6, 3), pair(429.2, 434.97, 440.73, 446.5), ones(455.1, 3.84, 2)], slots: [[423.3, 426.3], [449.6, 452.6]] }],
  [3, E, [-851, 440], { bays: [pair(415.2, 420.6), ones(425.6, 3.7, 3), ones(443.6, 3.84, 3), pair(456.6, 462.2)], slots: [[435.6, 440.0]] }],
  [2, S, [-760, 407.5], { bays: [ones(-786.6, 3.62, 14)], apart: true }],
  [2, N, [-760, 393.4], { bays: [ones(-789.3, 3.84, 14)], apart: true }],
];

const plans = new WeakMap<Model, Hall>();

function bare(st: Style, wall: Surf, trim: Surf = STONE) {
  st.exact = true; st.wall = wall; st.trim = trim; st.trimGiven = true;
  st.win = { ...st.win, mode: MODE.none }; st.pattern = 'none'; st.bays = undefined;
  st.ground = undefined; st.top = undefined; st.second = undefined;
  st.floors = Math.max(1, st.floors); st.bands = false; st.cornice = 0; st.plinthH = 0;
  st.feat.delete('lintel'); st.feat.add('no_sign'); st.feat.add('no_clutter');
}

export default {
  id: 'osm:way/265726376',
  arrange(city, m, reg) {
    const H = new Hall(city, m, reg);
    build(H);
    H.settle();
    plans.set(m, H);
  },
  draw(k) {
    const list = plans.get(k.model)?.draws.get(k.index);
    if (!list) return;
    if (!k.lod) tidyDoors(k.m, k.doors);
    const g = new Ink(k);
    for (const f of list) f(g);
    k.m.style = 0; k.m.bay = 0;
  },
  collide(k) { for (const f of plans.get(k.model)?.solids.get(k.index) ?? []) f(k); },
} satisfies Site;

function build(H: Hall) {
  for (const o of H.m.doors ?? []) {
    if (o.kind === 'garage') { o.color = 0xd8d4c8; continue; }
    o.kind = 'store'; o.color = 0xc4c8ca;
    if (o.src.treatment === 'recessed') o.src = { ...o.src, treatment: 'flush' };
  }
  const storeys = new Map<number, [number, number]>();
  for (const p of [0, 2, 3]) {
    const st = H.m.detail![H.index(p)].style;
    storeys.set(p, [st.floors, st.floorH]);
  }
  for (const p of [0, 1, 2, 3, 4, 6, 8, 9, 10, 11]) {
    H.restyle(p, (st) => { bare(st, p === 1 ? STONE : p >= 9 ? dim(SPANDREL, 0.9) : BRICK); if (p === 1) st.parapet = 0; });
    for (const f of H.walls(p)) { const fit = fitOf(f.w); fit.cuts = []; fit.panels = []; fit.bands = []; }
  }
  for (const p of [5, 7]) { H.restyle(p, (st) => bare(st, STONE)); H.walls(p); }
  for (const p of [13, 14, 15, 16]) H.walls(p);

  const done = new Set<Side>();
  for (const [p, [nx, nz], [x, z], el] of ELEVS) {
    const f = H.find(p, nx, nz, x, z), [n, fh] = storeys.get(p)!;
    elevation(f, n, fh, el);
    done.add(f);
  }
  for (const [x, z] of [[-795, 394.7], [-799, 397], [-800.6, 397]] as Span[]) {
    const f = H.find(x < -800 ? 0 : 2, 0, -1, x, z), [n, fh] = storeys.get(f.q.part)!;
    done.add(f);
    if (f.len > 1.5) slot(f, 0.05, f.len - 0.05, n, fh, true, 0.6); else f.coat(0, f.len, 0, f.crown, SPANDREL);
  }
  for (const f of H.sides) {
    const s = storeys.get(f.q.part);
    if (!s || done.has(f) || !f.shown) continue;
    const [n, fh] = s, lobby = f.q.part === 0 && ((f.e.a[1] < 398.5 && f.e.a[0] < -824) || f.e.a[0] < -864);
    elevation(f, n, fh, { bays: [], lobby: lobby ? { wins: [] } : undefined, apart: f.q.part === 2 });
  }
  corner(H);
  for (const p of [9, 10, 11]) for (const f of H.sides) if (f.q.part === p && f.shown) {
    const [n, fh] = storeys.get(p === 10 ? 2 : 0)!;
    for (const [a, b] of f.open(6)) slot(f, a, b, n, fh, p === 11, p === 11 ? 0.5 : 4.2, f.top);
  }
  towers(H);
  lounges(H);
  for (const f of H.sides) for (const o of f.doors) entrance(f, o);
}


const room = (w: number, fh: number, sill: number, o: Partial<Win> = {}) => win({
  w, h: TALL, sill, floorH: fh, cols: w > 1.2 ? 2 : 1, rows: w > 1.2 ? 2 : 1, trimBits: TRIM.surround | TRIM.sill | (w > 1.2 ? 0 : TRIM.transom), trim: STONE.c, frame: 0xd6d8d8, frameW: 0.06, glass: GLASS, recess: 0.15, ...o,
});

function elevation(f: Side, n: number, fh: number, el: Elev) {
  const up = G + n * fh;
  const slots = (el.slots ?? []).map(([a, b]) => f.span(a, b));
  const lobby: Span | undefined = el.lobby ? [0, f.len] : undefined, banded = !!el.lobby?.banded;
  f.coat(0, f.len, up, f.crown, STONE);
  if (lobby) { f.coat(0, f.len, banded ? 3.1 : 0, G, STONE); if (banded) f.coat(0, f.len, 0, 0.5, STONE); }
  for (const [a, b] of slots) slot(f, a, b, n, fh, !lobby, lobby ? G : 0.5, f.crown - 0.35);
  if (el.behind) slots.push(f.span(...el.behind));

  const doorGaps = f.doors.map((o): Span => [o.s - o.w / 2 - 0.5, o.s + o.w / 2 + 0.5]);
  const tops: Rect[] = [], drops: Span[] = [], grounds: Rect[] = [];

  for (const run of el.bays) {
    const cs = run.at.map((t) => f.s(t)).sort((a, b) => a - b);
    const w = run.k === 'pair' ? 1.05 : 1.35, off = 0.93;
    const lights = (c: number) => (run.k === 'pair' ? [c - off, c + off] : [c]);
    const half = (run.k === 'pair' ? off : 0) + w / 2;
    const step = cs.length > 1 ? cs[1] - cs[0] : 0;
    const even = cs.every((c, i) => !i || Math.abs(c - cs[i - 1] - step) < 0.02);
    const bw = run.k === 'pair' ? 2 * off : even && step > w + 0.4 && cs[0] - step / 2 > 0.02 && cs[cs.length - 1] + step / 2 < f.len - 0.02 ? step : w + 0.5;
    const per = run.k === 'pair' ? 2 : 1;

    const W1 = room(w, fh, SILL);
    const lay = (list: number[], h: number, rows: number, X: Win) => {
      if (run.k === 'one' && Math.abs(bw - step) < 1e-6 && list.length > 1) {
        let i = 0;
        while (i < list.length) {
          let j = i + 1;
          while (j < list.length && Math.abs(list[j] - list[j - 1] - step) < 0.02) j++;
          f.panel(list[i] - bw / 2, bw, j - i, h, rows, X, BRICK); i = j;
        }
      } else for (const c of list) f.panel(c - (per * bw) / 2, bw, per, h, rows, X, BRICK);
    };
    const fit = cs.filter((c) => c - (per * bw) / 2 >= 0 && c + (per * bw) / 2 <= f.len && f.seen(c - half, c + half) < G + SILL - 0.2);
    lay(fit, G, n, W1);
    const low = lobby ? [] : cs.filter((c) => c - (per * bw) / 2 >= 0 && c + (per * bw) / 2 <= f.len && f.seen(c - half, c + half) < 0.5 && f.ground(c - half, c + half) < GSILL - 0.3 && !doorGaps.some(([a, b]) => c + half + 0.3 > a && c - half - 0.3 < b));
    lay(low, 0.4, 1, room(w, G - 0.4, GSILL - 0.4));

    const dress = (g: Ink, c: number, lo: number) => {
      const hi = lo + TALL;
      g.paint(STONE);
      if (g.lod > 1) { if (run.k === 'pair') g.flat(c - half - 0.3, c + half + 0.3, hi, hi + LINTEL, 0.08); return; }
      for (const x of lights(c)) {
        g.block(x - w / 2 - JAMB, x - w / 2, lo, hi, JD, L | R);
        g.block(x + w / 2, x + w / 2 + JAMB, lo, hi, JD, L | R);
      }
      const a = Math.max(0.05, c - half - JAMB - 0.26), b = Math.min(f.len - 0.05, c + half + JAMB + 0.26);
      if (g.lod) g.flat(a, b, hi, hi + LINTEL, 0.06);
      else {
        const y0 = g.y(hi), y1 = g.y(hi + LINTEL);
        g.P.run(a, b, g.fine ? [[0, y0], [LD - 0.012, y0], [LD, y0 + 0.012], [LD, y1 - 0.02], [LD - 0.015, y1], [0, y1 + 0.015]] : [[0, y0], [LD, y0], [LD, y1], [0, y1]]);
        if (g.fine) { g.paint(STONE_J); for (const x of run.k === 'pair' ? [c] : [c - w / 2, c + w / 2]) g.seamV(x, hi + 0.01, hi + LINTEL - 0.02, LD); g.paint(STONE); }
      }
      if (el.apart) {
        const p = c - half - JAMB - 0.2, q = c + half + JAMB + 0.2;
        g.course(p, q, lo - COURSE, lo + 0.005, CD);
        g.block(c - half - JAMB + 0.05, c + half + JAMB - 0.05, lo - COURSE - 0.14, lo - COURSE, 0.03, L | R | B);
      }
    };
    f.draw((g) => {
      for (const c of fit) for (let r = 0; r < n; r++) dress(g, c, G + r * fh + SILL);
      for (const c of low) dress(g, c, GSILL);
    });

    const tw = run.top ?? (run.k === 'pair' ? 2.25 : Math.min(3.05, (step || 3.84) - 0.75));
    const cols = run.k === 'pair' ? 2 : 3;
    const X = win({ mode: MODE.ribbon, w: tw / cols, h: TTALL, sill: TSILL, floorH: fh + 0.2, rows: 3, frame: 0xc3c8ca, frameW: 0.06, glass: GLASS, recess: 0.16, trim: STONE.c });
    const tcs = run.k === 'pair' ? cs.flatMap((c) => [c - 1.42, c + 1.42]) : cs;
    for (const c of tcs) {
      const a = c - tw / 2, b = c + tw / 2;
      if (a < 0.3 || b > f.len - 0.3) continue;
      f.panel(a, tw / cols, cols, up, 1, X, STONE);
      tops.push({ s0: a, s1: b, h0: up + TSILL, h1: up + TSILL + TTALL });
    }
    cs.forEach((c, i) => {
      const edge = (run.k === 'pair' ? 1.42 : 0) + tw / 2;
      if (i === 0) drops.push([c - edge - 0.55, c - edge]);
      const nx = cs[i + 1];
      if (nx === undefined) drops.push([c + edge, c + edge + 0.55]);
      else drops.push([c + edge, Math.min(nx - edge, c + edge + 0.7)]);
    });
  }

  if (lobby && el.lobby) {
    const lo = 0.5, tall = 2.6;
    for (const [t, w] of el.lobby.wins) {
      const c = f.s(t);
      if (c - w / 2 < 0.2 || c + w / 2 > f.len - 0.2 || f.doors.some((o) => Math.abs(o.s - c) < o.w / 2 + w / 2 + 1.3)) continue;
      lobbyWin(f, c, w, lo, tall, banded ? BRICK : STONE);
      grounds.push({ s0: c - w / 2, s1: c + w / 2, h0: lo, h1: lo + tall });
    }
  }

  const courses: number[] = el.apart ? [] : seq(G + SILL, fh, n);
  f.draw((g) => {
    if (g.lod < 2) {
      g.paint(STONE);
      for (const h of courses) for (const [a, b] of f.open(h)) for (const [p, q] of less(a, b, slots)) g.course(...f.wrap(p, q, CD), h - COURSE, h + 0.005, CD);
    }
    if (g.lod < 2) {
      g.paint(STONE);
      for (const [a, b] of f.open(0.3)) for (const [p, q] of less(a, b, [...doorGaps.map(([x, y]): Span => [x + 0.35, y - 0.35]), ...(lobby ? [lobby] : [])])) {
        const [x0, x1] = f.wrap(p, q, 0.06);
        g.block(x0, x1, -1.2, 0.5, 0.06, L | R | T);
        if (g.fine) { g.paint(STONE_J); for (let s = p + 1.2; s < q - 0.3; s += 1.5) g.seamV(s, -0.5, 0.5, 0.06); g.paint(STONE); }
      }
    }
    if (g.lod === 0) {
      g.paint(BRICK_J);
      if (g.fine) for (let r = 0; r <= n; r++) {
        const h = r < n ? G + r * fh + SILL - 0.75 : up - 0.5;
        if (h < G + 0.05 || (r === n && courses.length)) continue;
        for (const [a, b] of f.open(h)) for (const [p, q] of less(a, b, slots)) g.seamH(h, p, q, 0, 0.05);
      }
      for (const [a, b] of f.open(up + 1)) for (const [p, q] of less(a, b, slots)) {
        const [x0, x1] = f.wrap(p, q, PROUD), hi = f.crown - 0.2;
        g.paint(STONE);
        g.around(x0, x1, up, hi, tops, PROUD);
        g.P.ring(x0, x1, g.y(up), g.y(hi), PROUD, 0, 0, false, 0.9, 0.75, B | (p > 0.01 ? L : 0) | (q < f.len - 0.01 ? R : 0), 0.7);
        const mine = tops.filter((r) => r.s0 >= p && r.s1 <= q);
        for (const [d0, d1] of drops) if (d0 >= p - 0.6 && d1 <= q + 0.6) {
          const u = d0 - p < 0.7 ? x0 : d0, v = q - d1 < 0.7 ? x1 : d1;
          g.block(u, v, up - 0.42, up, PROUD, L | R | B);
        }
        if (g.fine) {
          g.paint(STONE_J);
          const h0 = up + TSILL, h1 = h0 + TTALL, gaps = mine.map((r): Span => [r.s0, r.s1]);
          for (const [u, v] of less(x0, x1, gaps)) { g.seamH(h0, u, v, PROUD); g.seamH(h1, u, v, PROUD); if (!mine.length) g.seamH((h0 + h1) / 2, u, v, PROUD); }
          if (mine.length) for (const r of mine) for (const s of [r.s0, r.s1]) { g.seamV(s, up, h0, PROUD); g.seamV(s, h1, hi, PROUD); }
          else for (let s = p + 1.2; s < q - 0.4; s += 1.2) g.seamV(s, up, hi, PROUD);
          if (g.cut) for (const r of mine) {
            const k = hash(r.s0, f.i * 31 + f.w.i);
            if (k > 0.3) continue;
            const c = r.s1 - r.s0 > 2.6 ? 3 : 2, cw = (r.s1 - r.s0) / c, j = Math.floor(k * 97) % c, u = r.s0 + j * cw + 0.07, v = u + cw - 0.14;
            const back = -0.1, out = back + 0.16, y0 = g.y(h0 + 0.1), y1 = g.y(h0 + TTALL / 3 - 0.05), t = 0.045;
            const lean = (y: number) => out + ((back - out) * (y - y0)) / (y1 - y0);
            const bit = (p: number, q: number, a0: number, a1: number, e = 0) => g.P.quad([p, a0, lean(a0) + e, q, a0, lean(a0) + e, q, a1, lean(a1) + e, p, a1, lean(a1) + e], 0, 0.3, 1, 0.95);
            g.paint(surf(0x5d6f78, SURF.glass)); bit(u, v, y0, y1);
            g.paint(ALU); bit(u, v, y0, y0 + t, 0.01); bit(u, v, y1 - t, y1, 0.01); bit(u, u + t, y0 + t, y1 - t, 0.01); bit(v - t, v, y0 + t, y1 - t, 0.01);
            g.paint(DARK).P.quad([u, y0, back, v, y0, back, v, y0, out, u, y0, out], 0, -1, 0, 0.6);
          }
        }
      }
      if (lobby) for (const [a, b] of f.open(1.5, lobby[0], lobby[1])) {
        const [x0, x1] = f.wrap(a, b, PROUD);
        const holes = [...grounds, ...f.doors.map((o) => entryHole(f, o))];
        g.paint(STONE);
        if (banded) {
          for (const [u, v] of less(x0, x1, holes.filter((r) => r.h0 < 0).map((r): Span => [r.s0, r.s1]))) g.block(u, v, -1.2, 0.5, PROUD, L | R | T);
          g.block(x0, x1, 3.1, G - 0.25, PROUD, L | R | T | B);
          for (const r of grounds) g.block(r.s0 - 0.45, r.s0, G - 0.25, G + 0.15, PROUD, L | R | T);
          continue;
        }
        g.around(x0, x1, -1.2, G, holes, PROUD);
        g.P.ring(x0, x1, g.y(-1.2), g.y(G), PROUD, 0, 0, false, 0.9, 0.75, T);
        for (const [u, v] of less(x0, x1, holes.map((r): Span => [r.s0, r.s1]))) if (v - u > 0.45 && v - u < 1.2) g.block(u, v, G, G + 0.4, PROUD, L | R | T);
        for (const o of f.doors) if (wide(o)) { const r = entryHole(f, o); g.block(r.s0, r.s0 + 0.6, G, G + 0.4, PROUD, L | R | T); }
        if (g.fine) {
          g.paint(STONE_J);
          for (const h of [0.5, 1.8, 3.1]) for (const [u, v] of less(x0, x1, holes.filter((r) => r.h0 <= h + 0.01 && r.h1 >= h - 0.01).map((r): Span => [r.s0, r.s1]))) g.seamH(h, u, v, PROUD);
          for (const r of holes) for (const s of [r.s0, r.s1]) { g.seamV(s, r.h1, G, PROUD); if (r.h0 > 0) g.seamV(s, -0.5, r.h0, PROUD); }
          for (const [u, v] of less(x0, x1, holes.map((r): Span => [r.s0, r.s1]))) { const c = Math.floor((v - u) / 1.3); for (let i = 1; i <= c; i++) g.seamV(u + ((v - u) * i) / (c + 1), -0.5, G, PROUD); }
        }
      }
    } else if (g.lod === 1) {
      g.paint(STONE);
      for (const [d0, d1] of drops) g.flat(Math.max(0, d0), Math.min(f.len, d1), up - 0.42, up, 0.04);
    }
  });
}

function lobbyWin(f: Side, c: number, w: number, lo: number, tall: number, wall: Surf) {
  const cols = Math.max(1, Math.round(w / 1.2)), a = c - w / 2;
  f.panel(a, w / cols, cols, 0, 1, win({ mode: MODE.ribbon, w: w / cols, h: tall, sill: lo, floorH: G, rows: 1, room: ROOM.hall, lit: 0.8, frame: 0xc3c8ca, frameW: 0.06, glass: GLASS, recess: 0.14, trim: STONE.c }), wall);
  f.draw((g) => {
    if (g.lod > 1) return;
    g.paint(ALU);
    if (g.cut) g.rail(lo + 0.8, 0.07, a + 0.05, a + w - 0.05, -0.08, -0.14); else g.flat(a, a + w, lo + 0.77, lo + 0.83, g.lod ? 0.04 : 0.01);
  });
}


function slot(f: Side, a: number, b: number, n: number, fh: number, ground: boolean, from: number, to = f.crown - 0.35) {
  const W = b - a;
  if (W < 0.5) { f.coat(a, b, 0, f.crown, SPANDREL); return; }
  const cols = W > 3.6 ? 4 : W > 2.4 ? 3 : W > 1.4 ? 2 : 1, bw = W / cols;
  const rows = Math.min(n + 1, Math.floor((to - G) / fh + 0.15));
  const sp = 0.5, X = win({ mode: MODE.curtain, w: bw, h: fh - sp - 0.05, sill: sp, floorH: fh, room: ROOM.hall, lit: 0.85, frame: ALU.c, frameW: 0.04, glass: CURTAIN, recess: 0.05, deep: false, cut: 0 });
  f.coat(a, b, from > G ? from : 0, to, SPANDREL);
  if (rows > 0) f.panel(a, bw, cols, G, rows, X, SPANDREL);
  let end = Math.min(G + rows * fh, to);
  const rest = to - 0.2 - end;
  if (ground) f.panel(a, bw, cols, 0, 1, { ...X, floorH: G, sill: Math.max(0.5, from), h: G - Math.max(0.5, from) - 0.05 }, SPANDREL);
  const lines = seq(G, fh, rows + 1).filter((h) => h < to - 0.2);
  if (ground) lines.unshift(0);
  if (rest > 1.6) { f.panel(a, bw, cols, end, 1, { ...X, floorH: rest, h: rest - sp - 0.05 }, SPANDREL); end += rest; }
  f.draw((g) => {
    if (g.lod > 1) return;
    const sp0 = 0.1, lo = from, bands: Span[] = [];
    for (const h of lines) bands.push([Math.max(h, lo - 0.01) - (h === lo ? 0 : 0.1), Math.min(to, h + sp + 0.04)]);
    bands.push([Math.min(end - 0.1, to - 0.14), to]);
    bands.sort((p, q) => p[0] - q[0]);
    const merged: Span[] = [];
    for (const [p, q] of bands) { const last = merged[merged.length - 1]; if (last && p < last[1] + 0.3) last[1] = Math.max(last[1], q); else merged.push([p, q]); }
    g.paint(SPANDREL);
    const [x0, x1] = f.wrap(a, b, sp0);
    for (const [p, q] of merged) g.bar(x0, x1, p, q, sp0, 0, ALL);
    if (g.lod) return;
    g.paint(ALU);
    const cuts = seq(a, bw, cols + 1).map((s) => Math.min(b - 0.045, Math.max(a + 0.045, s)));
    for (const [p, q] of less(lo, to, merged)) {
      for (const s of cuts) g.bar(s - 0.045, s + 0.045, p, q, 0.14, 0, L | R);
      if (q - p < 1.4) continue;
      for (let i = 0; i < cols; i++) for (const v of [p + 0.47, p + 0.97]) g.bar(cuts[i] + 0.045, cuts[i + 1] - 0.045, v - 0.035, v + 0.035, 0.11, 0, T | B);
      if (cols === 3 && g.fine) g.P.frame(cuts[1] + 0.045, cuts[2] - 0.045, g.y(p + 0.505), g.y(p + 0.935), 0.05, 0.08, 0, 1, ALL, 0.05, false);
    }
    if (ground) g.paint(STONE).block(...f.wrap(a, b, 0.12), -1.2, 0.5, 0.12, L | R | T);
  });
}

function corner(H: Hall) {
  const fh = 3.125, up = G + 3 * fh, BOX = 7.0, OUT = 0.3;
  const north = H.find(8, 0, -1, -861, 393.6), west = H.find(8, -1, 0, -865.8, 398);
  const [n0, n1] = north.span(-865.8, -865.8 + BOX), [w0, w1] = west.span(393.6, 393.6 + BOX);
  elevation(north, 3, fh, { bays: [{ k: 'one', at: [-857.65], top: 1.5 }], behind: [-865.8, -865.8 + BOX] });
  elevation(west, 3, fh, { bays: [{ k: 'one', at: [402.05], top: 1.9 }], behind: [393.6, 393.6 + BOX] });
  for (const f of H.sides) if (f.q.part === 8 && f !== north && f !== west) f.coat(0, f.len, up, f.crown, STONE);

  const crown = G + 4 * fh + 0.5;
  for (const [f, a, b, left] of [[north, n0, n1, false], [west, w0, w1, true]] as [Side, number, number, boolean][]) {
    const sp = 0.55, cols = 4, bw = (b - a + OUT) / cols;
    const X = win({ mode: MODE.curtain, w: bw, h: fh - sp, sill: sp, floorH: fh, rows: 3, room: ROOM.hall, lit: 0.85, frame: ALU.c, frameW: 0.045, glass: CURTAIN, recess: 0.05, deep: false, cut: 0 });
    const id = H.id({ ...X, base: H.base });
    f.draw((g) => {
      const e = f.e, s0 = left ? a - OUT : a, s1 = left ? b : b + OUT, y0 = g.y(G), y1 = g.y(G + 4 * fh), m = g.k.m;
      m.paint(SPANDREL, id, (s1 - s0) / cols).wall(e, s0, s1, y0, y1, left ? 0 : bw * cols, 0, OUT);
      g.paint(SPANDREL).flat(s0, s1, G + 4 * fh, crown, OUT);
      const edge = left ? s1 : s0, dir = left ? 1 : -1, yc = g.y(crown);
      g.P.quad([edge, y0, 0, edge, y0, OUT, edge, yc, OUT, edge, yc, 0], dir, 0, 0, 0.85);
      g.P.quad([s0, y0, 0, s1, y0, 0, s1, y0, OUT, s0, y0, OUT], 0, -1, 0, 0.7);
      g.paint(COPING);
      g.P.quad([s0, yc, -0.4, s1, yc, -0.4, s1, yc, OUT, s0, yc, OUT], 0, 1, 0);
      if (g.lod > 1) return;
      const cuts = seq(s0, bw, cols + 1).map((s) => Math.min(s1 - 0.045, Math.max(s0 + 0.045, s)));
      for (let r = 0; r <= 4; r++) {
        const h = G + r * fh, p = h + sp + 0.04, q = h + fh - 0.05;
        g.paint(SPANDREL).bar(left ? s0 - 0.1 : s0, left ? s1 : s1 + 0.1, r ? h - 0.05 : h, r < 4 ? p : crown, OUT + 0.1, OUT, ALL);
        if (g.lod || r === 4) continue;
        g.paint(ALU);
        for (const s of cuts) g.bar(s - 0.045, s + 0.045, p, q, OUT + 0.14, OUT, L | R);
        for (let i = 0; i < cols; i++) for (let j = 1; j < 3; j++) { const v = h + sp + ((fh - sp) * j) / 3; g.bar(cuts[i] + 0.045, cuts[i + 1] - 0.045, v - 0.035, v + 0.035, OUT + 0.11, OUT, T | B); }
      }
    });
  }
  const pn = H.find(1, 0, -1, -861, 393.6), pw = H.find(1, -1, 0, -865.8, 398);
  for (const [f, list] of [[pn, [[-862.3, 5.4], [-857.9, 2.2]]], [pw, [[397.1, 5.4], [401.9, 2.4]]]] as [Side, [number, number][]][]) {
    const holes: Rect[] = [];
    for (const [t, w] of list) {
      const c = f.s(t);
      lobbyWin(f, c, w, 0.5, 2.6, STONE);
      holes.push({ s0: c - w / 2, s1: c + w / 2, h0: 0.5, h1: 3.1 });
    }
    f.draw((g) => {
      if (g.lod) return;
      const [x0, x1] = f.wrap(0, f.len, PROUD);
      g.paint(STONE).around(x0, x1, -1.2, G, holes, PROUD);
      if (!g.fine) return;
      g.paint(STONE_J);
      for (const h of [0.5, 1.8, 3.1]) for (const [u, v] of less(x0, x1, holes.map((r): Span => [r.s0, r.s1]))) g.seamH(h, u, v, PROUD);
      for (const r of holes) for (const s of [r.s0, r.s1]) { g.seamV(s, 3.1, G, PROUD); g.seamV(s, -0.5, 0.5, PROUD); }
    });
  }
}


function louver(g: Ink, c: number, w: number, h0: number, h1: number, twin = false) {
  const a = c - w / 2, b = c + w / 2;
  g.paint(LOUVER).flat(a, b, h0, h1, g.lod ? 0.05 : 0.03);
  if (g.lod) return;
  g.paint(ALU_D);
  g.P.frame(a - 0.06, b + 0.06, g.y(h0 - 0.06), g.y(h1 + 0.06), 0.08, 0.08, 0.03);
  if (twin) g.post(c, 0.08, h0, h1, 0.08, 0.03);
  if (g.fine) for (let h = h0 + 0.12; h < h1 - 0.05; h += 0.14) g.P.quad([a, g.y(h), 0.07, b, g.y(h), 0.07, b, g.y(h + 0.08), 0.03, a, g.y(h + 0.08), 0.03], 0, 0.5, 1, 0.9);
}

function towers(H: Hall) {
  for (const f of H.sides) {
    const p = f.q.part;
    if (p === 4 || p === 6) f.draw((g) => {
      if (g.lod > 1) return;
      if (g.fine) {
        g.paint(BRICK_J);
        for (let h = G + 3.15; h < f.top - 1; h += 3.15) for (const [a, b] of f.open(h)) g.seamH(h, a, b, 0, 0.05);
        if (f.len > 5) for (const s of [0.9, f.len - 0.9]) { const lo = Math.max(f.foot, f.seen(s - 0.1, s + 0.1)); if (lo < f.top - 1) g.seamV(s, lo, f.top, 0, 0.05); }
      }
      const drop = (s: number) => g.paint(STONE).bar(s - 0.3, s + 0.3, f.top - 0.45, f.top, 0.1, 0, L | R | B);
      if (p === 4 && f.e.nx < -0.9) { louver(g, f.s(403.2), 1.3, 18.6, 20.0); louver(g, f.s(409.6), 1.7, 18.6, 20.0); }
      if (p === 4 && f.e.nz > 0.9) { drop(f.len * 0.3); drop(f.len * 0.7); }
      if (p === 6 && f.e.nx > 0.9) {
        louver(g, f.s(400.4), 2.3, 15.9, 18.0, true); drop(f.s(401.5)); drop(f.s(406.5));
        if (!g.lod) { const c = f.s(405.6); g.paint(surf(0x8a8580)).block(c - 0.5, c + 0.5, 13.7, 15.8, 0.04); g.paint(DARK).P.frame(c - 0.56, c + 0.56, g.y(13.7), g.y(15.86), 0.06, 0.07, 0, 1, L | R | T); }
      }
      if (p === 6 && f.e.nz < -0.9) drop(f.len / 2);
    });
    if (p === 5 || p === 7) {
      f.coat(0, f.len, f.top - 0.14, f.top, COPING);
      f.draw((g) => {
        if (g.lod > 1) return;
        const y = g.y(f.foot);
        g.paint(STONE).P.quad([0, y, 0, f.len, y, 0, f.len - 0.1, y - 0.16, -0.1, 0.1, y - 0.16, -0.1], 0, -0.3, 1, 0.95);
        if (!g.fine) return;
        g.paint(STONE_J); const c = Math.round(f.len / 1.5); for (let i = 1; i < c; i++) g.seamV((f.len * i) / c, f.foot, f.top - 0.14, 0);
      });
    }
  }
}


function lounges(H: Hall) {
  for (const p of [13, 15]) {
    H.restyle(p, (st) => { st.win = { ...st.win, room: ROOM.hall, lit: 0.9, glass: 0x46585a, frame: 0xc3c8ca }; });
    for (const f of H.sides) if (f.q.part === p && f.shown && f.len > 2) f.draw((g) => {
      if (g.lod) return;
      const [a, b] = f.wrap(0, f.len, 0.1);
      g.paint(STONE).block(a, b, -1, 0.45, 0.1, L | R | T);
      g.paint(ALU).bar(0, f.len, 0.45, 0.55, 0.09, 0, T); g.bar(0, f.len, 3.54, 3.7, 0.09, 0, B);
      for (const s of [0.05, f.len - 0.05]) g.bar(s - 0.05, s + 0.05, 0.55, 3.54, 0.09, 0, L | R);
      if (g.fine) { g.paint(STONE_J); for (let s = 1.6; s < f.len - 0.5; s += 1.6) g.seamV(s, -0.4, 0.45, 0.1); }
    });
  }
  for (const p of [14, 16]) for (const f of H.sides) if (f.q.part === p && f.shown && f.len > 1) f.coat(0, f.len, f.top - 0.16, f.top, COPING);
  for (const p of [14, 16]) for (const f of H.sides) if (f.q.part === p && f.shown && f.len > 1) f.draw((g) => {
    if (g.fine) {
      g.paint(dim(WHITE, 0.72));
      const c = Math.round(f.len / 2.4);
      for (let i = 1; i < c; i++) g.seamV((f.len * i) / c, f.foot + 0.06, f.top - 0.16, 0, 0.018);
      for (let s = 2; s < f.len - 1.5; s += 4.8) {
        const [x, z] = f.xz(s, -0.8);
        g.k.m.paint(LAMP).box(x, g.y(f.foot) - 0.02, z, 0.22, 0.02, 0.22, 1, 0, 2);
      }
    }
  });
  for (const k of H.m.columns ?? []) H.on(k.mass, (g) => {
    if (g.lod) return;
    for (const s of k.at) {
      const [x, z] = pt2(k.wall.e, s, k.out), top = k.y0 + k.h;
      g.k.m.paint(WHITE).cyl(x, k.y0 - 0.6, z, k.r + 0.012, k.r + 0.012, k.h + 0.6, 20, false);
      g.k.m.paint(dim(WHITE, 0.85)).cyl(x, top - 0.08, z, k.r + 0.03, k.r + 0.03, 0.08, 20, false);
      g.k.m.paint(STONE).cyl(x, k.y0 - 0.6, z, k.r + 0.05, k.r + 0.05, 0.75, 20);
    }
  });
}


const wide = (o: Door) => o.w > 1.5 && o.kind !== 'garage';
function entryHole(f: Side, o: Door): Rect {
  const y = o.ground + o.rise - f.H.base, half = o.w / 2 + (wide(o) ? 0.74 : 0.12);
  return { s0: o.s - half, s1: o.s + half, h0: -1.2, h1: y + o.h + (wide(o) ? 0.16 : 0.12) };
}

const F = surf(0xc6cacb);
function tidyDoors(m: MeshBuf, doors: Door[]) {
  const list = doors.filter((o) => o.kind !== 'garage');
  if (!list.length) return;
  const top = Math.max(...list.map((o) => o.ground + o.rise + o.h)) + 0.12;
  for (let i = 0; i < m.nv; i++) {
    const v = i * 10, j = i * 4, h = m.f[v + 1];
    if (h > top || m.f[v + 9]) continue;
    const slab = m.c[j + 3] === SURF.concrete, jamb = m.c[j] === 0x2c && m.c[j + 1] === 0x2e && m.c[j + 2] === 0x30;
    if (!slab && !jamb) continue;
    for (const o of list) {
      const e = o.wall.e, y = o.ground + o.rise, dx = m.f[v] - e.a[0], dz = m.f[v + 2] - e.a[1], d = dx * e.nx + dz * e.nz, s = Math.abs(dx * e.tx + dz * e.tz - o.s);
      if (d < -0.01) continue;
      if (slab && d < 0.61 && h > y - 1.01 && h < y + 0.07 && s < o.w / 2 + 0.31) { if (h > y) m.f[v + 1] = y; break; }
      if (jamb && d < 0.17 && h > y - 0.01 && h < y + o.h + 0.11 && s < o.w / 2 + 0.11) { m.c[j] = F.c >> 16; m.c[j + 1] = (F.c >> 8) & 255; m.c[j + 2] = F.c & 255; break; }
    }
  }
}

function entrance(f: Side, o: Door) {
  const y = o.ground + o.rise - f.H.base, a = o.s - o.w / 2, b = o.s + o.w / 2, head = y + o.h;
  if (o.kind === 'garage') {
    f.draw((g) => { if (!g.lod) g.paint(STONE).course(a - 0.3, b + 0.3, head + 0.15, head + 0.45, 0.2); });
    return;
  }
  const R0 = entryHole(f, o), big = wide(o), roomy = R0.s0 > 0.1 && R0.s1 < f.len - 0.1;
  const X = win({ mode: MODE.punched, w: 0.6, h: o.h, sill: 0.1, floorH: 3.4, room: ROOM.hall, lit: 0.9, frame: 0xc4c8ca, frameW: 0.05, glass: GLASS, recess: 0.03, deep: false, cut: 0, base: f.H.base });
  const side = big && roomy ? f.H.id(X) : 0;
  const hood = side > 0 && f.e.nz < -0.9;
  if (hood) canopy(f, o);
  f.draw((g) => {
    if (g.lod > 1) return;
    const m = g.k.m, e = f.e;
    if (side) {
      for (const s0 of [a - 0.72, b + 0.12]) m.paint(F, side, 0.6).wall(e, s0, s0 + 0.6, g.y(y), g.y(head), 0, 0.1, 0.1);
      g.paint(F);
      if (g.lod) return;
      g.bar(a - 0.78, a - 0.68, y - 0.3, head + 0.18, 0.2, 0, L | R | T);
      g.bar(b + 0.68, b + 0.78, y - 0.3, head + 0.18, 0.2, 0, L | R | T);
      g.bar(a - 0.68, b + 0.68, head, head + 0.18, 0.2, 0, T | B);
      for (const s of [a - 0.06, b + 0.06]) g.bar(s - 0.07, s + 0.07, y - 0.3, head, 0.2, 0.1, L | R);
      for (const [p, q] of [[a - 0.68, a - 0.13], [b + 0.13, b + 0.68]]) g.bar(p, q, y - 0.3, y + 0.24, 0.17, 0.1, T);
    } else if (g.lod) return;
    g.paint(F);
    const n = big ? 2 : 1, lw = o.w / n;
    for (let i = 0; i < n; i++) {
      const p = a + i * lw;
      g.P.frame(p, p + lw, g.y(y - 0.1), g.y(head), 0.11, 0.15, 0.1, 1, ALL, 0.38);
      g.bar(p + 0.11, p + lw - 0.11, y + 0.945, y + 1.095, 0.15, 0.1, T | B);
      const hx = i ? p + 0.16 : p + lw - 0.16;
      g.paint(surf(0xa4a8aa, SURF.metal)).block(hx - 0.025, hx + 0.025, y + 0.75, y + 1.45, 0.22, ALL, 0.15);
      g.paint(F);
    }
    if (!side) {
      g.bar(a - 0.12, a, y - 0.3, head + 0.12, 0.19, 0, L | R); g.bar(b, b + 0.12, y - 0.3, head + 0.12, 0.19, 0, L | R);
      g.bar(a, b, head, head + 0.12, 0.19, 0, B);
      g.paint(STONE); g.course(Math.max(0, a - 0.3), Math.min(f.len, b + 0.3), head + 0.12, head + 0.45, 0.22);
    }
    const edge = side ? 0.78 : 0.12;
    const lamps = side ? [a - edge - 0.4, b + edge + 0.4] : [b + edge + 0.4 < f.len - 0.2 ? b + edge + 0.4 : a - edge - 0.4];
    for (const s of lamps) {
      if (s < 0.15 || s > f.len - 0.15) continue;
      g.paint(ALU_D).block(s - 0.09, s + 0.09, y + 1.7, y + 2.4, PROUD + 0.04);
      g.paint(LAMP).block(s - 0.065, s + 0.065, y + 1.75, y + 2.35, PROUD + 0.12, ALL, PROUD + 0.04, 0.02);
    }
    const r = b + edge + 0.4 < f.len - 0.2 ? b + edge + 0.4 : a - edge - 0.4;
    if (g.fine && r > 0.15) { g.paint(DARK).block(r - 0.08, r + 0.08, y + 1.2, y + 1.45, PROUD + 0.05); g.paint(surf(0x3a6a50, SURF.lamp)).flat(r - 0.03, r + 0.03, y + 1.36, y + 1.39, PROUD + 0.056); }
    if (o.main && g.fine) {
      const [x, , z] = at(e, b + edge + 0.1, 0, 0.9), gy = g.k.groundY(x, z);
      m.paint(surf(0xb4b8ba, SURF.metal)).box(x, gy - 0.2, z, 0.13, 1.2, 0.13, e.tx, e.tz);
      m.paint(DARK).box(x, gy + 0.82, z, 0.15, 0.14, 0.15, e.tx, e.tz);
    }
  });
}

const hoodOf = (f: Side, o: Door) => ({ a: Math.max(0.1, o.s - 3.2), b: Math.min(f.len - 0.1, o.s + 3.2), d: 2.6, h: 3.15, posts: [o.s - 2.6, Math.min(f.len - 0.6, o.s + 2.6)] });
function canopy(f: Side, o: Door) {
  const { a, b, d, h, posts } = hoodOf(f, o);
  f.draw((g) => {
    if (g.lod > 1) return;
    const m = g.k.m, e = f.e;
    m.paint(WHITE).ebox(e, a, b, g.y(h), g.y(h + 0.4), 0, d, 0);
    m.paint(COPING).ebox(e, a - 0.04, b + 0.04, g.y(h + 0.4), g.y(h + 0.48), 0, d + 0.04, 0);
    for (const s of posts) {
      const [x, z] = f.xz(s, d - 0.4);
      m.paint(WHITE).cyl(x, g.y(-0.8), z, 0.16, 0.16, h + 0.8, g.lod ? 8 : 20, false);
    }
    if (g.fine) { const [x, z] = f.xz(o.s, 1.2); m.paint(LAMP).box(x, g.y(h) - 0.02, z, 0.3, 0.02, 0.3, e.tx, e.tz, 2); }
  });
  f.H.solid(f.i, (k) => {
    for (const s of posts) { const [x, z] = f.xz(s, d - 0.4); k.m.box(x, f.H.base - 0.8, z, 0.3, h + 0.8, 0.3, 1, 0); }
  });
}
