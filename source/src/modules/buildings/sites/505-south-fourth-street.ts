
import { claimEntry, type EntryFit } from '../realism/mf-craft-entry2.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import * as Parts from '../realism/mf-parts.ts';
import { SiteKit, type KitWall } from '../realism/mf-site-kit.ts';
import { SURF, mixc, shade, type MassSite, type Model, type Site, type Surf, type Wall } from './_api.ts';
import { DARK, GLOW, Pen, bare, clamp, dim, hash, kept, noise, paint, rectAt, tint, wallAt, type R, type Tone, type V } from './_505-south-fourth-street-pen.ts';

const FH = 2.8, FL = [0.15, 2.95, 5.75], DECK = 8.6, TOP = 9.0, HOOD0 = 8.08, HOOD1 = 8.68, OUT = 1.75, FOOT = -1.5, DEPTH = 0.07, FIN = 0.16;
const FRAME = paint(0x3a302a), RAIL = paint(0x2c2725, SURF.metal), SLAB = paint(0x8a7566), HOOD = paint(0xa48e7c), ALU = paint(0xb4b6b6, SURF.metal);
const UNDER = paint(0x6f655c), JOIST = paint(0x5c534b), FLOOR = paint(0x8f8a82, SURF.concrete), PIPE = paint(0x6e625c), FENCE = paint(0x3b302d), CONC = paint(0x9d988f, SURF.concrete);
const VENT = paint(0x3a3431), STONE = paint(0xa89c8a, SURF.dressed);

interface Col extends R { door: boolean; n: number; seed: number }
interface Deck { s0: number; s1: number; out: number; fin: number; door: number; seed: number; n: number }
interface Face { cols: Col[]; decks: Deck[]; fins: number[]; pipes: number[]; packs: number[]; vents: number[]; slot: boolean; rank: number; seed: number; entry?: R; fit?: EntryFit; tone?: Tone }
let decks = 0;
const FLOOD = 7.1;
const faces = new WeakMap<Wall, Face>();

const column = (f: Face, s: number, w = 1.5, from = 0) => f.cols.push({ ...rectAt(s, FL[from] + 0.85, w, 1.35), door: false, n: 3 - from, seed: f.seed * 31 + f.cols.length * 5 });

function stack(f: Face, s0: number, s1: number, d: number, o: Partial<Deck> = {}) {
  const door = s0 + d, seed = f.seed * 13 + f.decks.length * 3;
  f.cols.push({ ...rectAt(door, FL[0] + 0.02, 1.8, 2.05), door: true, n: 3, seed });
  f.decks.push({ s0, s1, out: OUT, fin: 0, door, seed, n: decks++, ...o });
}
function pair(f: Face, c: number, half: number) {
  f.fins.push(c);
  stack(f, c - half, c - FIN, 1.6, { fin: 1 });
  stack(f, c + FIN, c + half, half - FIN - 1.6, { fin: -1 });
}

function plan(model: Model) {
  let seed = 1;
  decks = 0;
  const put = (x: number, z: number, fill: (f: Face, L: number) => void) => {
    const w = wallAt(model, x, z), f: Face = { cols: [], decks: [], fins: [], pipes: [], packs: [], vents: [], slot: false, rank: 0, seed: seed++ };
    fill(f, w.e.len);
    f.cols.sort((a, b) => a.s0 - b.s0);
    faces.set(w, f);
    return f;
  };
  for (const w of model.detail![0].walls) bare(w);
  put(-563.15, -506.95, (f, L) => {
    const c = L / 2;
    f.rank = 2;
    pair(f, c, 4.2);
    for (const sg of [-1, 1]) {
      for (const u of [5.9, 8.3]) column(f, c + sg * u);
      f.pipes.push(c + sg * 4.6);
      f.packs.push(c + sg * (sg < 0 ? FLOOD : 10.2));
    }
  });
  put(-572, -518.35, (f) => {
    f.rank = 2;
    f.packs.push(2.2); f.pipes.push(4.1); column(f, 5.3); f.vents.push(5.3);
    stack(f, 6.9, 10.7, 1.6);
    column(f, 12.2);
    column(f, 15.0);
  });
  put(-589.1, -517.9, (f) => { f.rank = 1; stack(f, 0.9, 4.5, 1.6, { out: 1.4 }); f.pipes.push(5.6); column(f, 6.9); column(f, 9.2); });
  put(-594.3, -506.45, (f, L) => {
    const c = L / 2;
    f.rank = 1;
    pair(f, c, 4.2);
    for (const sg of [-1, 1]) {
      for (const u of [5.9, 8.3]) column(f, c + sg * u);
      f.pipes.push(c + sg * 4.6);
    }
  });
  put(-568.65, -495.3, (f) => { stack(f, 1.1, 4.8, 2.1); column(f, 6.6); column(f, 9.0); f.pipes.push(5.35); f.packs.push(10.5); });
  put(-585.4, -495.25, (f) => {
    f.packs.push(2.2); f.pipes.push(4.1); column(f, 5.3); f.vents.push(5.3);
    stack(f, 7.2, 11.0, 1.6);
    column(f, 12.5);
    column(f, 15.3);
  });
  put(-575.6, -501.2, (f, L) => { f.slot = true; column(f, L / 2, 1.3); });
  const entry = put(-582.1, -512.55, (f, L) => { f.slot = true; column(f, L / 2, 1.3, 1); });
  for (const [x, z] of [[-576.75, -498.3], [-574.35, -498.2], [-580.65, -515.4], [-583.65, -515.25]]) put(x, z, (f, L) => { f.slot = true; column(f, L / 2, 1.2); });
  const d = model.doors?.[0];
  if (!d) return;
  const E = claimEntry(model, d, {
    at: d.wall.e.len / 2, rise: 0.12, manner: 'modern', trim: STONE,
    door: { kind: 'storefront', width: 1.0, height: 2.15, leaves: 1, sidelights: 0, fill: true, transom: { h: 0.4, whole: true, lights: 2 }, color: 0x5a4a3e, frame: 0x5a4a3e, metal: 0xc0c2c2, handle: 'pull', mid: 1.0 },
    recess: { depth: 0.8, width: 1.9, height: 2.65, soffit: paint(0xc8c2b6), floor: CONC, lights: 1, mat: true, surround: { kind: 'moulded', w: 0.18, d: 0.08, surf: STONE } },
    steps: { width: 2.1, landing: 0.5, risers: 1, rails: 'none', surf: CONC },
    canopy: { kind: 'metal', width: 2.5, depth: 0.9, thick: 0.34, gap: 0.2, surf: HOOD, soffit: paint(0xb8b2a8), lights: 1, text: '505', ink: 0x2e2622 },
    lamps: { kind: 'cylinder', h: 2.0, gap: 0.36, size: 0.9, glow: GLOW.c },
    fixture: 'none',
  });
  if (E) entry.fit = E;
  if (E?.recess) entry.entry = { s0: E.recess.s0, s1: E.recess.s1, y0: Math.min(E.recess.floor, E.recess.sill), y1: E.recess.top };
}

const span = (c: Col): R => ({ s0: c.s0, s1: c.s1, y0: c.y0, y1: c.y1 + (c.n - 1) * FH });

function toneOf(f: Face, c: number): Tone {
  return (f.tone ??= kept({
    pitch: f.rank === 2 ? 1.0 : f.rank ? 1.6 : 3, rows: f.rank === 2 ? [0.2, 0.7, 1.5, 3.4, 5.2, 6.8, 7.6, 8.2, 8.6] : f.rank ? [0.2, 1.0, 4.5, 7.4, 8.3] : [0.2, 1.0, 4.5, 8.2],
    cols: f.rank ? f.pipes.flatMap((p) => [p - 0.45, p, p + 0.45]) : [],
    at(s, y) {
      const broad = noise(s / 5, y / 3.5, f.seed) - 0.5;
      let k = 1.02 + broad * 0.12, t = 0.02 + broad * 0.12;
      const splash = clamp(1 - (y - 0.2) / (0.6 + 0.6 * noise(s / 1.5, 0.5, f.seed + 3)));
      k -= 0.08 * splash * splash; t += 0.12 * splash;
      const under = clamp(1 - (TOP - y) / (0.7 + 1.5 * noise(s / 1.6, 2.5, f.seed + 5)));
      k -= 0.16 * under * under; t += 0.2 * under;
      for (const p of f.pipes) {
        const wet = clamp(1 - Math.abs(s - p) / 0.45) * (0.55 + 0.45 * noise(p, y / 1.4, f.seed + 9));
        k -= 0.14 * wet; t += 0.18 * wet;
      }
      for (const w of f.cols) {
        if (w.door || s < w.s0 - 0.3 || s > w.s1 + 0.3 || hash(w.seed, 4) < 0.5) continue;
        for (let i = 0; i < w.n; i++) {
          const d = w.y0 + i * FH - y;
          if (d < -0.02 || d > 1.1) continue;
          const run = clamp(1 - Math.max(w.s0 - s, s - w.s1, 0) / 0.3) * (1 - Math.max(0, d) / 1.1) ** 1.5;
          k -= 0.07 * run; t += 0.1 * run;
        }
      }
      return tint(c, 0x4a3c30, t, k);
    },
  }));
}

const DRAPES = [0xe6e0d2, 0xc9b89a, 0xa8b4bc, 0xb98a78, 0xa9b49c, 0xd8c48a];
function curtains(g: Pen, r: R, seed: number, door: boolean) {
  const W = r.s1 - r.s0 - 0.1, c = shade(mixc(DRAPES[Math.floor(hash(seed, 25) * DRAPES.length)], 0x4a5258, 0.25), 0.8);
  for (const sg of [0, 1]) {
    if (door && sg !== (hash(seed, 22) < 0.5 ? 0 : 1)) continue;
    const w = W * ((door ? 0.3 : 0.14) + (door ? 0.15 : 0.2) * hash(seed, 26 + sg)), a = sg ? r.s1 - 0.05 - w : r.s0 + 0.05, n = g.close ? 6 : 1;
    g.folds(Array.from({ length: n + 1 }, (_, i) => a + (w * i) / n), r.y0 + 0.05, r.y1 - 0.05, -DEPTH + 0.006, (i, j) => shade(c, (n > 1 ? [0.86, 1.05][i % 2] : 1) * (j ? 0.85 : 1)));
  }
}

function windows(g: Pen, c: Col, wall: Surf, show: boolean) {
  const W = c.s1 - c.s0, H = c.y1 - c.y0;
  if (!g.near) {
    g.glaze(span(c), 0, { w: W, h: H, cols: 2, rows: 1, frame: FRAME.c, floorH: FH, sill: 0.3 }, wall, c.seed);
    return;
  }
  const host = CW.on(g.k, g.e);
  for (let i = 0; i < c.n; i++) {
    const r: R = { s0: c.s0, s1: c.s1, y0: c.y0 + i * FH, y1: c.y1 + i * FH }, seed = c.seed + i * 1.7, drape = hash(seed, 20) < 0.35;
    const drop = (p: number) => (drape || hash(seed, p + 3) < (c.door ? 0.6 : 0.35) ? 0 : 0.35 + 0.6 * hash(seed, p + 9));
    if (g.k.fine) {
      CW.window(host, r, {
        mount: 'open', depth: DEPTH, reveal: wall, frame: FRAME, frameW: c.door ? 0.06 : 0.04, sill: false, lit: 0.8, blindSurf: 0xe8e4da, plain: !show, blindKind: c.door ? 'vertical' : 'fine',
        lights: c.door ? [{ kind: 'slide', blinds: drop(0) }] : [{ kind: 'fixed', blinds: drop(0) }, { kind: 'fixed', blinds: drop(1) }], mullion: 0.05,
      });
      if (drape && show) curtains(g, r, seed, c.door);
    } else { g.reveal(wall, r, -DEPTH); g.glaze(r, -DEPTH, { w: W, h: H, cols: 2, rows: 1, frame: FRAME.c, fw: 0.045 }, FRAME, c.seed + i * 8); }
    if (c.door) continue;
    if (g.close) g.box(RAIL, r.s0 - 0.1, r.s1 + 0.1, r.y1, r.y1 + 0.06, 0, 0.02, 'k'); else g.rect(RAIL, r.s0 - 0.1, r.s1 + 0.1, r.y1, r.y1 + 0.06, 0.02);
    if (g.close) g.box(STONE, r.s0 - 0.06, r.s1 + 0.06, r.y0 - 0.08, r.y0, -DEPTH, 0.06, 'k'); else g.rect(STONE, r.s0 - 0.06, r.s1 + 0.06, r.y0 - 0.08, r.y0, 0.04);
  }
}

function guard(g: Pen, d: Deck, y: number, rank: number) {
  const a = d.s0 + (d.fin < 0 ? 0 : 0.06), b = d.s1 - (d.fin > 0 ? 0 : 0.06), o = d.out - 0.06;
  const path: V[] = [...(d.fin < 0 ? [] : [[a, y, 0] as V]), [a, y, o], [b, y, o], ...(d.fin > 0 ? [] : [[b, y, 0] as V])];
  if (g.near && rank) { craft.guard(craft.frame(g.k, g.e), path, { kind: 'picket', h: 1.02, gap: rank === 2 ? 0.12 : 0.14, pitch: 2.2, ends: 'butt', surf: RAIL }); return; }
  const step = g.close ? 0.14 : g.near ? 0.24 : 0.6, w = g.close ? 0.01 : g.near ? 0.013 : 0.025;
  for (let i = 0; i + 1 < path.length; i++) {
    const [p, q] = [path[i], path[i + 1]], along = p[2] === q[2], L = along ? q[0] - p[0] : Math.abs(q[2] - p[2]);
    const bar = (u0: number, u1: number, v0: number, v1: number) => {
      if (along) { g.rect(RAIL, p[0] + u0, p[0] + u1, y + v0, y + v1, o); return; }
      for (const dir of [-1, 1]) g.cheek(RAIL, p[0], y + v0, y + v1, u0, u1, dir);
    };
    bar(0, L, 0.98, 1.03); bar(0, L, 0.08, 0.12);
    const n = Math.round(L / step);
    for (let j = 1; j < n; j++) bar((L * j) / n - w, (L * j) / n + w, 0.1, 1.0);
  }
}

const POTS = [0x9a5a3c, 0x4a4c4e, 0xb8a888, 0x6a4a3a];
const FRONT: [craft.SeatKind, craft.TableKind, number][][] = [
  [['bistro', 'bistro', 0x3d5a78], ['folding', 'bistro', 0x8c3b32], ['cross', 'bistro', 0xc9bfa8]],
  [['slat', 'coffee', 0x4f6b55], ['lattice', 'bistro', 0xb08a3e], ['folding', 'coffee', 0x2f6f73]],
];
const PLANTERS = [[0, 2, -1.0, 1.25], [1, 1, 0.75, 1.3], [1, 2, 0.6, 0.5], [0, 1, -0.6, 0.45]];

function furnish(g: Pen, d: Deck, i: number, y: number, side: number) {
  if (d.n > 1) return;
  const a = d.door + side * 0.75, b = side > 0 ? d.s1 - 0.45 : d.s0 + 0.45, o0 = 0.42, o1 = d.out - 0.5;
  {
    const [kind, top, cloth] = FRONT[d.n][i], h = craft.frame(g.k, g.e), at = (u: number, v: number): V => [a + (b - a) * u, y, o0 + (o1 - o0) * v];
    if (top === 'coffee') {
      craft.seat(h, at(0.55, 0.05), { kind, width: 1.3, face: [0, 1], cloth: paint(cloth) });
      craft.table(h, at(0.55, 1), { kind: 'coffee', size: 0.35 });
    } else {
      craft.table(h, at(0.5, 0.5), { kind: 'bistro' });
      craft.seat(h, at(0.05, 0.5), { kind, face: [side, 0], cloth: paint(cloth) });
      craft.seat(h, at(0.95, 0.5), { kind, face: [-side, 0], cloth: paint(cloth) });
    }
  }
  PLANTERS.forEach(([n, st, u, o], j) => {
    if (n !== d.n || st !== i) return;
    const [x, wy, z] = g.P(g.e.len / 2 + u, y, o);
    g.m.paint(paint(POTS[j % 4])).cyl(x, wy, z, 0.16, 0.22, 0.4, g.close ? 10 : 6);
  });
}

const patio = (g: Pen, d: Deck) => Math.max(g.ground(d.s0, 1), g.ground(d.s1, 1), g.ground((d.s0 + d.s1) / 2, d.out)) + 0.04;

function soffit(g: Pen, s0: number, s1: number, y: number, out: number, rank: number) {
  g.flat(UNDER, s0, s1, y, 0, out, -1);
  if (!g.close || !rank) return;
  const n = Math.round((s1 - s0) / 0.8);
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; g.box(JOIST, s - 0.03, s + 0.03, y - 0.04, y, 0, out - 0.1, 'kt'); }
  g.box(JOIST, s0 + 0.05, s1 - 0.05, y - 0.06, y, out - 0.1, out - 0.04, 'kt');
}

function deck(g: Pen, d: Deck, rank: number, kw?: KitWall) {
  const { s0, s1, out, fin } = d, W = s1 - s0, skip = fin < 0 ? 'kl' : fin > 0 ? 'kr' : 'k';
  const hw = Math.min(W - 0.5, 3.0), a = fin < 0 ? s0 - FIN : fin > 0 ? s1 - hw : (s0 + s1 - hw) / 2, b = fin > 0 ? s1 + FIN : fin < 0 ? s0 + hw : a + hw, ho = fin ? out + 0.05 : out - 0.3;
  const posts = fin < 0 ? [s1 - 0.45] : fin > 0 ? [s0 + 0.45] : [s0 + 0.3, s1 - 0.3];
  if (g.lod === 2) {
    for (const y of FL.slice(1)) g.box(SLAB, s0, s1, y - 0.25, y, 0, out, 'klrt');
    g.box(HOOD, a, b, HOOD0, HOOD1, 0, ho, skip + 't');
    return;
  }
  const lit = Lights.frame(g.k, g.e);
  FL.forEach((fl, i) => {
    const y = i ? fl : patio(g, d);
    if (i) {
      if (rank && g.close) {
        g.boards(SLAB, s0, s1, y - 0.26, y, out);
        if (fin >= 0) g.cheek(SLAB, s0, y - 0.26, y, 0, out, -1);
        if (fin <= 0) g.cheek(SLAB, s1, y - 0.26, y, 0, out, 1);
      } else g.box(SLAB, s0, s1, y - 0.26, y, 0, out, skip + 'tb');
      g.flat(FLOOR, s0, s1, y, 0, out, 1);
      soffit(g, s0, s1, y - 0.26, out, rank);
    } else {
      g.box(CONC, s0, s1, -0.6, y, 0, out, skip + 'b');
      if (g.near && fl - y > 0.1) g.box(dim(CONC, 0.95), d.door - 1.0, d.door + 1.0, y, fl - 0.02, 0, 0.4, 'kb');
    }
    guard(g, d, y, rank);
    const side = d.door - s0 <= s1 - d.door ? 1 : -1, ls = fin ? (fin > 0 ? s1 - 0.3 : s0 + 0.3) : d.door - side * 1.25;
    if (rank && kw) Parts.sconce(kw, ls, fl + 1.95, { kind: 'box', size: 0.9, glow: GLOW.c, over: true });
    else g.lamp(RAIL, ls, fl + 1.95);
    if (g.near) {
      Lights.wash(lit, ls, fl + 1.95, 0.4, { color: GLOW.c, range: 2.8, intensity: 2.2 });
      furnish(g, d, i, y, side);
    }
  });
  for (const s of posts) g.box(RAIL, s - 0.05, s + 0.05, -0.5, FL[2] - 0.26, out - 0.32, out - 0.22, g.near ? 'tb' : 'ktb');
  if (rank && g.close) {
    g.boards(HOOD, a, b, HOOD0, HOOD1, ho);
    if (fin >= 0) g.cheek(HOOD, a, HOOD0, HOOD1, -0.05, ho, -1);
    if (fin <= 0) g.cheek(HOOD, b, HOOD0, HOOD1, -0.05, ho, 1);
  } else g.box(HOOD, a, b, HOOD0, HOOD1, -0.05, ho, skip + 'b');
  soffit(g, a, b, HOOD0, ho, rank);
  if (g.near) g.box(JOIST, a - (fin < 0 ? 0 : 0.03), b + (fin > 0 ? 0 : 0.03), HOOD1 - 0.03, HOOD1 + 0.04, -0.05, ho + 0.03, skip);
}

function fittings(g: Pen, E: EntryFit) {
  const D = E.door;
  if (!g.near || !D) return;
  const x = (D.s1 + E.s1) / 2, y = E.floor, o = D.o, z = o + 0.06;
  g.box(ALU, x - 0.12, x + 0.12, y + 1.15, y + 1.6, o - 0.05, z);
  g.rect(DARK, x - 0.09, x + 0.09, y + 1.19, y + 1.56, z + 0.005);
  g.rect(paint(0x8fb8c8, SURF.lamp), x - 0.065, x + 0.065, y + 1.43, y + 1.52, z + 0.01);
  if (g.close) for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) g.rect(ALU, x - 0.06 + i * 0.043, x - 0.027 + i * 0.043, y + 1.23 + j * 0.045, y + 1.263 + j * 0.045, z + 0.01);
  g.box(ALU, D.a, D.b, y, y + 0.04, o - 0.02, o + 0.2, 'b');
  g.box(ALU, D.a + 0.1, D.a + 0.45, D.head - 0.14, D.head - 0.06, o - 0.03, o + 0.06);
  g.box(ALU, D.a + 0.4, D.a + 0.65, D.head - 0.06, D.head - 0.035, o, o + 0.08);
  Lights.downlight(Lights.frame(g.k, g.e), (E.s0 + E.s1) / 2, E.top - 0.1, -0.3, { color: GLOW.c, range: 4, spread: 100, intensity: 1.8, back: 1.2 });
}

function wallpack(g: Pen, s: number, y: number) {
  if (!g.near) return;
  g.box(RAIL, s - 0.2, s + 0.2, y, y + 0.2, 0, 0.26);
  g.box(GLOW, s - 0.16, s + 0.16, y - 0.1, y, 0.04, 0.23, 't');
  Lights.downlight(Lights.frame(g.k, g.e), s, y - 0.1, 0.4, { color: GLOW.c, range: 5, spread: 100, intensity: 1.4 });
}

function screen(g: Pen) {
  const s = 0.35, y = g.ground(s, 1.5);
  g.box(FENCE, s - 0.04, s + 0.04, y - 0.3, y + 1.9, 0.1, 3.0, 'b');
  if (!g.near) return;
  for (const o of [0.15, 1.55, 2.95]) g.box(dim(FENCE, 0.85), s - 0.07, s + 0.07, y - 0.3, y + 1.95, o - 0.05, o + 0.05, 'b');
  if (g.close) for (let o = 0.3; o < 2.9; o += 0.15) for (const k of [-1, 1]) g.cheek(dim(FENCE, 0.55), s + k * 0.045, y, y + 1.9, o, o + 0.018, k);
}

function build(k: MassSite) {
  const wall = k.detail.style.wall, kit = k.lod === 0 ? new SiteKit(k) : undefined;
  for (const w of k.detail.walls) {
    const f = faces.get(w);
    if (!f) continue;
    const g = new Pen(k, w.e), L = w.e.len, kw = kit?.walls.find((q) => q.raw === w);
    const holes: R[] = g.near ? f.cols.flatMap((c) => Array.from({ length: c.n }, (_, i) => ({ s0: c.s0, s1: c.s1, y0: c.y0 + i * FH, y1: c.y1 + i * FH }))) : f.cols.map(span);
    if (f.entry) {
      const tone = toneOf(f, wall.c), cut = Math.max(FL[1] + 0.5, f.entry.y1 + 0.05);
      g.skin(wall, 0, L, FOOT, () => cut, [f.entry], 0, tone, k.gr);
      g.skin(wall, 0, L, cut, () => TOP, holes, 0, tone, k.gr);
    } else g.skin(wall, 0, L, FOOT, () => TOP, holes, 0, toneOf(f, wall.c), g.lod < 2 ? k.gr : 0);
    for (const c of f.cols) windows(g, c, wall, f.rank === 2);
    if (f.fit) fittings(g, f.fit);
    for (const d of f.decks) deck(g, d, f.rank, kw);
    for (const s of f.fins) {
      g.box(wall, s - FIN, s + FIN, -0.6, HOOD0, 0, OUT, 'ktb');
    }
    for (const s of f.pipes) if (kw) Parts.downspout(kw, s, { y0: g.ground(s), y1: DECK + 0.05, kind: 'box', hopper: true, surf: PIPE, over: true });
    for (const s of f.packs) wallpack(g, s, f.seed === 1 && s < L / 2 ? 3.6 : 5.6);
    for (const s of f.vents) for (const y of FL) for (const u of [-0.3, 0, 0.3]) g.vent(VENT, s + u, y + 2.55);
    if (f.slot && g.lod < 2) {
      const y = g.ground(L / 2) + 0.2;
      for (const [a, b] of f.entry ? [[0, f.entry.s0 - 0.14], [f.entry.s1 + 0.14, L]] : [[0, L]]) g.box(dim(CONC, 0.75), a, b, -0.8, y, 0, 0.04, 'klrb');
    }
    if (f.seed === 1) {
      g.light(L / 2 + 2.0, FL[1] + 0.6, 2.4, 20, 10);
      g.light(L / 2 - FLOOD, 2.8, 1.8, 14, 10);
      g.box(paint(0xe4e2dc), L - 0.75, L - 0.4, 2.5, 2.7, 0, 0.02);
      g.letters('505', L - 0.575, 2.6, 0.3, 0.12, 0.02, 0x222222, 0xe4e2dc);
    }
    if (f.seed === 2) screen(g);
  }
  roof(k);
}

function roof(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, Y = k.model.base + DECK;
  const unit = (x: number, z: number) => {
    m.paint(paint(0x55585a, SURF.louver)).box(x, Y, z, 0.8, 0.85, 0.8);
    if (k.lod) return;
    m.paint(paint(0xa2a29e)).box(x, Y + 0.8, z, 0.84, 0.08, 0.84);
    m.paint(DARK).box(x, Y + 0.88, z, 0.5, 0.015, 0.5, 1, 0, 1);
  };
  for (const [x, z] of [[-587, -510], [-587, -504], [-573, -510], [-573, -505]]) for (let i = 0; i < 3; i++) unit(x + (i - 1) * 1.3, z);
  m.paint(paint(0x8a8c8c)).box(-580.5, Y, -509.5, 1.0, 0.4, 1.0);
  if (k.lod) return;
  for (const [x, z] of [[-578, -513], [-580, -502], [-590, -514], [-567, -500]]) {
    m.paint(paint(0x9a9c9c, SURF.metal)).cyl(x, Y, z, 0.07, 0.07, 0.5, 6);
    m.paint(DARK).cyl(x, Y + 0.5, z, 0.11, 0.11, 0.06, 6);
  }
}

function collide(k: MassSite) {
  for (const w of k.detail.walls) {
    const f = faces.get(w);
    if (!f) continue;
    const g = new Pen(k, w.e);
    for (const d of f.decks) {
      g.box(UNDER, d.s0, d.s1, FL[1] - 0.26, FL[1] + 1, 0, d.out);
      g.box(UNDER, d.s0, d.s1, -0.6, 1.15, 0, d.out);
    }
    for (const s of f.fins) g.box(UNDER, s - FIN, s + FIN, -0.6, 3, 0, OUT);
    if (f.seed === 2) screen(g);
  }
}

export default { id: 'osm:way/522707696', noPosters: true, arrange(_c, model) { plan(model); }, draw: build, collide } satisfies Site;
