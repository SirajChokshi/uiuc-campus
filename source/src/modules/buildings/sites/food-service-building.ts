

import { craftDoor } from '../realism/mf-craft-doors.ts';
import { bareEntry } from './_food-service-building-bare.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import { handrail as grip } from '../realism/mf-craft-rails.ts';
import * as Kit from '../realism/mf-parts.ts';
import { site } from '../realism/mf-site-kit.ts';
import { SURF, at, edgeAB, pt2, type P3, type City, type Detail, type Door, type Edge, type Model, type Reg, type Surf, type Wall, type Win } from './_api.ts';
import { bollard, cubeBench, dishLamp, lounge, openBench, picnic, planter, readerPost, seatRun, sideTable, skylight } from './_food-service-building-court.ts';
import { ALU, CLAD, CLAD_C, CONC, IRON, SOFFIT, STONE, TAG, WHITE, bars, cladding, curtain, downlight, handrail, lantern, pier, SPANDREL } from './_food-service-building-facade.ts';
import { FLOOR, NORTH, court as sunkenCourt, inCourt, northEntry } from './_food-service-building-sunken.ts';
import { ALL, B, CAPPED, L, Pen, Plan, R, T, cheekOf, clearDoor, dim, doors as assembly, finish, fitOf, frame, host, paint, pane, reader, restyle, bare, sillOf, spans, type R4 } from './_food-service-building-kit.ts';

const EAVE = 8.3, ROOF = 8.9, FOOT = -2.6;
const FWD_E = 3.7, FWD_W = 3.6, FWD = 0.85, LOW = 0.4, EXT = 1.0;
const PIERS = [3.2, 13.6, 26.4, 37.0, 47.6, 58.3], P0 = 4.5, P1 = 5.55, HW = 0.45;
const REC0 = 14.6, REC1 = 25.15;
const OVER = 2.75, OVER1 = 36.6, LEG = 2.85, SILL2 = 3.1;
const STEEL = paint(0x5f6468, SURF.metal), LEAF = paint(0xc9cdcf), ID = 'osm:way/899305029';
const BOARD = 22.2;
const PATIO = 22;
const HOOD = { depth: 1.1, thick: 0.14, surf: paint(0x8d9296, SURF.metal), under: SOFFIT, o: 0.06, over: true };
const plans = new WeakMap<Model, Plan>();

const find = (d: Detail, nx: number, nz: number, x: number, z: number) => d.walls.find((w) => w.e.nx * nx + w.e.nz * nz > 0.9 && Math.hypot(w.e.a[0] - x, w.e.a[1] - z) < 0.6);

function arrange(city: City, m: Model, reg: Reg) {
  const D = m.detail!;
  if (m.masses.length < 4 || m.masses.slice(0, 4).some((q, i) => q.part !== i)) return;
  const base = m.base, P = new Plan(m.masses.length), win: Win = { ...D[0].style.win };
  const N = find(D[0], 0, -1, 505.58, -316.3), E = find(D[0], 1, 0, 506.27, -244.45), S = find(D[0], 0, 1, 445.88, -246.8), W = find(D[0], -1, 0, 445.6, -276.9);
  const NW = find(D[0], -1, 0, 445.17, -315.7), N2 = find(D[0], 0, -1, 445.3, -305.5), S2 = find(D[0], 0, 1, 439.45, -276.9), J = find(D[0], -1, 0, 481, -246.8), S3 = find(D[0], 0, 1, 481, -244.5) ?? find(D[0], 0, 1, 492.5, -244.48);

  const raised = !!J && J.e.len > 10, link = raised ? m.masses.findIndex((q, i) => i > 3 && q.kind === 'connector') : 3;
  if (link < 0 || !D[link]) return;
  const LOB = find(D[3], 0, 1, 491.7, -221.1), CW = raised ? J : find(D[3], -1, 0, 481.4, -244.45), LW = find(D[3], -1, 0, 491.6, -225.6), LS = find(D[link], 0, 1, 484.1, -225.5), LE = find(D[3], 1, 0, 506.5, -221.2);
  if (!N || !E || !S || !W || !NW || !N2 || !S2 || !J || !S3 || !LOB || !CW || !LW || !LS || !LE) return;
  const doors = (w: Wall) => m.doors!.filter((o) => o.wall === w);

  const sunk = raised, low = FLOOR - base, grade = (x: number, z: number) => city.geo.grade(x, z);
  if (sunk) for (const o of [...doors(N), ...doors(CW), ...doors(S).filter((o) => inCourt(...pt2(S.e, o.s, 1)))]) {
    o.ground = FLOOR; o.rise = 0; o.ramp = false;
    bareEntry(m, o);
  }
  const HEAD_N = sunk ? low + 2.35 + 0.13 + 0.81 : 3.05;
  const hole = (o: Door, pad = 0.0): R4 => { const y = sillOf(o, base); return [o.s - o.w / 2 - pad, o.s + o.w / 2 + pad, FOOT, y + o.h + pad]; };
  const gy = (e: Edge, s: number, o = 0.6) => { const [x, z] = pt2(e, s, o); return city.groundY(x, z) - base; };
  const cut = (w: Wall, q: R4) => fitOf(w).cuts.push({ s0: q[0], s1: q[1], y0: base + q[2], y1: base + q[3] });

  m.columns = [];
  Object.assign(CLAD, finish(ID, 'cast_stone_smooth', paint(CLAD_C, SURF.dressed)));
  const WING = dim(CLAD, 0.97), BRICK = finish(ID, 'brick_wirecut', paint(0x96503e, SURF.brick));
  restyle(D[0], reg, (st) => bare(st, CLAD, ALU));
  restyle(D[1], reg, (st) => { bare(st, WHITE, WHITE); });
  restyle(D[2], reg, (st) => bare(st, WING, ALU));
  restyle(D[3], reg, (st, w) => bare(st, w === CW ? CLAD : BRICK, WHITE));
  if (raised) restyle(D[link], reg, (st) => bare(st, BRICK, WHITE));
  for (const i of [0, 1, 2, 3, link]) for (const w of D[i].walls) w.fit = undefined;
  for (let i = 4; i < D.length; i++) if (i !== link) restyle(D[i], reg, (st) => { st.wall = paint(0xa9aaa6, SURF.metal); st.deck = st.roof = paint(0x6c6a44, SURF.foliage); st.feat.add('no_cornice'); });

  const opening = (w: Wall, o: Door): R4 => {
    const y = sillOf(o, base), a = o.s - o.w / 2, b = o.s + o.w / 2;
    if (w === NW) return [o.s - 1.35, o.s + 1.35, y, y + 3.1];
    if (w === S) return [a - 0.06, b + 0.06, y, y + o.h + 0.06];
    if (w === CW) return [a - 0.06, b + 0.06, y, sunk ? y + o.h + 0.06 : 2.5];
    return [a, b, y, y + o.h];
  };
  const gap = (w: Wall, o: Door): R4 => { const q = opening(w, o); return [q[0], q[1], FOOT, q[3]]; };

  const dress = (i: number, w: Wall) => P.add(i, w.e, (g) => {
    for (const o of doors(w)) {
      clearDoor(g, o);
      const y = sillOf(o, base), a = o.s - o.w / 2, b = o.s + o.w / 2, q = opening(w, o);
      if (w === LOB) continue;
      if (w === N && sunk) {
        for (let k = 0; k < 2; k++) assembly(g, a + (k * o.w) / 2, a + ((k + 1) * o.w) / 2, y, HEAD_N, LEAF, { leaves: 2, height: 2.35, transom: 0.81, stile: 0.1, mid: 1.0, frameW: 0.06, depth: 0.11, keep: true, closer: false, handle: 'pull', threshold: false });
        reader(g, b + 0.2, y + 1.15, 0.15);
      } else if (w === N) {
        const lw = o.w / 3;
        for (let k = 0; k < 3; k++) {
          assembly(g, a + k * lw, a + (k + 1) * lw, y, 3.05, LEAF, { leaves: 1, height: 2.3, transom: 3.05 - y - 2.3 - 0.13, stile: 0.12, mid: 1.0, frameW: 0.06, depth: 0.11, keep: k > 0, closer: false, handle: 'pull' });
        }
        reader(g, b + 0.05, y + 1.15, 0.15);
      } else if (w === NW) {
        assembly(g, q[0], q[1], y, q[3], LEAF, { inside: false, leaves: 2, width: 1.9, run: [q[0], q[1]], sideRows: 1, height: 2.3, transom: { h: 0.67, lights: 2 }, mid: 1.0, threshold: true, handle: 'pull', closer: false });
        reader(g, q[1] + 0.2, y + 1.15, 0.06);
        for (const s of [q[0] - 0.5, q[1] + 0.5]) lantern(g, s, y + 2.2, 0.06);
      } else if (w === S || w === CW) {
        const th = q[3] - (y + o.h) - 0.13;
        assembly(g, q[0], q[1], y, q[3], LEAF, { leaves: w === S ? 1 : 2, mid: 1.0, ...(th > 0.15 ? { transom: th } : {}), ...(sunk ? { threshold: false } : {}) });
        reader(g, q[1] + (sunk ? 0.2 : 0.05), y + 1.15, 0.14);
      } else if (i === 2 && w.e.nx > 0.9) assembly(g, a - 0.06, b + 0.06, y, y + o.h, LEAF, { kind: 'steel', leaves: 1, handle: 'lever' });
      else if (o.leaf === 'glass' && i !== 2) assembly(g, a, b, y, y + o.h, LEAF, { leaves: o.w < 1.5 ? 1 : 2, ...(o.h > 2.5 ? { transom: o.h - 2.35 } : {}) });
      else if (g.lod < 2) {
        Garage.serviceDoor(Garage.frame(g.k, w), o, { kind: i === 2 && o.leaf === 'glass' ? 'louvre' : 'lite', surf: STEEL, lamp: false, reader: true });
        if (o.rise < 0.08) g.use(CONC).blk(a - 0.2, b + 0.2, y - 1, y + 0.02, 0, 0.5, L | R | T);
      }
    }
  });
  for (const i of [0, 2, 3]) for (const w of D[i].walls) if (doors(w).length) dress(i, w);

  const e = N.e, len = e.len, entry = doors(N)[0];
  const top = EAVE - 0.12, sill = 0.3;
  const eastEnd = 1.3, westEnd = len - 0.8, cheek = REC1 + 1.2, knee = 2.7, EDGE = 4.8 + EXT;
  P.solid(0, e, 0, REC0, FOOT, EAVE, 0, FWD_E);
  P.solid(0, e, REC1, OVER1, FOOT, EAVE, 0, LOW);
  P.solid(0, e, OVER1, len, FOOT, EAVE, 0, FWD);
  P.solid(0, e, REC1, cheek, FOOT, OVER, LEG, FWD_W);
  P.solid(0, e, OVER1 - 0.8, OVER1, FOOT, OVER, LEG, FWD_W);
  const approach = sunk ? [] : [15.3].map((s) => [1.0, 4.4].map((o): [number, number, number] => [s, gy(e, s, o), o]));
  if (entry) for (const [[s, y]] of approach) P.solid(0, e, s - 0.04, s + 0.04, y - 0.5, y + 0.95, 1.0, 4.4);
  if (entry && sunk) {
    northEntry(P, e, base, grade, [NORTH.s0 + 0.35, NORTH.s1 - 0.35]);
  }
  const upper = { y0: knee + 0.02, y1: top, plinth: false, lines: [knee + 0.5, top - 0.55] };
  const front = { y1: top, band: [2.95, 3.3] as [number, number], lines: [3.75, top - 0.55] };
  P.add(0, e, (g) => {
    cladding(g, win, 0, eastEnd, FOOT, EAVE, FWD_E, [], [], { col: 0.65, ends: R, seed: 1 });
    cladding(g, win, westEnd, len, FOOT, EAVE, FWD, [], [], { col: 0.8, ends: L, seed: 2 });
    cladding(g, win, eastEnd, REC0, FOOT, knee, FWD_E, [], [], { col: 1.22, len: 1.3, grid: true, seed: 5, ends: T });
    curtain(g, win, { ...upper, s0: eastEnd, s1: REC0 - 0.1, o: FWD_E - 0.12, seed: 1 });
    g.use(ALU).blk(REC0 - 0.2, REC0 - 0.04, knee, top, FWD_E - 0.2, FWD_E - 0.04, R);
    curtain(g, win, { s0: cheek, s1: OVER1 - 0.8, y0: sill, y1: OVER, o: LOW - 0.14, seed: 11 });
    for (const [a, b] of [[REC1, cheek], [OVER1 - 0.8, OVER1]]) {
      cladding(g, win, a, b, FOOT, OVER, LOW, [], [], { col: 1.2, ends: L | R, seed: 3 });
      cladding(g, win, a, b, FOOT, OVER, FWD_W, [], [], { col: 1.2, seed: 3 });
      g.use(CLAD).back(a, b, FOOT, OVER, LEG, 0.95);
      g.side(a, FOOT, OVER, LEG, FWD_W, -1); g.side(b, FOOT, OVER, LEG, FWD_W, 1);
    }
    cladding(g, win, REC1, cheek, OVER, EAVE, FWD_W, [], [], { col: 1.2, ends: R, seed: 3 });
    g.use(SPANDREL).front(cheek, OVER1, OVER, SILL2, FWD_W - 0.12);
    g.use(ALU).blk(cheek, OVER1, OVER, OVER + 0.08, FWD_W - 0.14, FWD_W - 0.02, B | T); g.blk(cheek, OVER1, SILL2 - 0.04, SILL2 + 0.04, FWD_W - 0.14, FWD_W - 0.02, B | T);
    curtain(g, win, { s0: cheek, s1: OVER1 - 0.1, y0: SILL2, y1: top, o: FWD_W - 0.12, plinth: false, seed: 12, lines: [3.75, top - 0.55] });
    g.use(ALU).blk(OVER1 - 0.2, OVER1 - 0.04, OVER, top, FWD_W - 0.2, FWD_W - 0.04, R);
    g.use(SOFFIT).flat(REC1, OVER1, OVER, 0, FWD_W, -1, 0.9, 1);
    g.use(CLAD).blk(cheek, OVER1, top, EAVE, 0, FWD_W - 0.1, B);
    for (const t of [0.3, 0.7]) downlight(g, REC1 + (OVER1 - REC1) * t, OVER, 1.65);
    curtain(g, win, { ...front, s0: OVER1, s1: westEnd, y0: sill, o: FWD - 0.12, seed: 2 });
    g.use(CLAD).blk(eastEnd, REC0, top, EAVE, 0, FWD_E - 0.1, B); g.blk(OVER1, westEnd, top, EAVE, 0, FWD - 0.1, B);
    const run = { y1: top, o: 0.03, band: [3.55, 3.85] as [number, number], frost: [3.05, 3.55] as [number, number], depth: 0.12, lines: [4.35, top - 0.55] };
    if (entry) {
      const y = sillOf(entry, base), h: R4 = [entry.s - entry.w / 2, entry.s + entry.w / 2, FOOT, HEAD_N], lo = y + 0.14;
      curtain(g, win, { ...run, y0: lo, s0: REC0, s1: h[0], seed: 3, pitch: 1.02 });
      curtain(g, win, { ...run, y0: lo, s0: h[0], s1: h[1], holes: [h], seed: 5, pitch: entry.w / (sunk ? 4 : 3) });
      if (sunk) {
        curtain(g, win, { ...run, y0: lo, s0: h[1], s1: NORTH.s1, seed: 7, pitch: 1.2 });
        curtain(g, win, { ...run, y0: 0.35, s0: NORTH.s1, s1: BOARD, seed: 9, pitch: 1.2 });
      } else curtain(g, win, { ...run, y0: lo, s0: h[1], s1: BOARD, seed: 7, pitch: 1.2 });
      curtain(g, win, { ...run, y0: 3.05, s0: BOARD, s1: REC1, seed: 8, pitch: 0.98, plinth: false });
      cladding(g, win, BOARD, REC1, FOOT, 3.05, 0.04, [], [], { col: 0.98, len: 1.5, grid: true, seed: 6, ends: L | T });
      if (g.hi) g.use(ALU).blk(BOARD, REC1, 2.98, 3.05, 0.03, 0.15, B | T);
    } else curtain(g, win, { ...run, s0: REC0, s1: REC1, y0: 0.2, seed: 3 });
    g.use(CLAD).front(REC0, REC1, top, EAVE, 0.05);
    g.k.castLight(at(e, 19, base + 3.2, 4.4), { color: 0xffcc90, intensity: 15, range: 20 });
    g.k.castLight(at(e, 42, base + 3.2, 4.2), { color: 0xffcc90, intensity: 15, range: 20 });
    if (entry) for (const r of approach) handrail(g, r);
  });
  P.add(0, cheekOf(e, REC1, 0, FWD_W, -1), (g) => {
    cladding(g, win, 0, LOW, FOOT, OVER, 0.005, [], [], { col: 0.9, seed: 4 });
    cladding(g, win, LEG, FWD_W, FOOT, OVER, 0.005, [], [], { col: 0.9, seed: 4 });
    cladding(g, win, 0, FWD_W, OVER, EAVE, 0.005, [[0.8, 1.25, 4.2, 6.2], [2.1, 2.55, 4.2, 6.2]], [], { col: 0.9, seed: 4 });
  });
  P.add(0, cheekOf(e, OVER1, FWD - 0.15, FWD_W, 1), (g) => {
    const l = FWD_W - FWD + 0.15;
    g.use(SPANDREL).front(0, l, OVER, SILL2, -0.12);
    g.use(ALU).blk(0, l, OVER, OVER + 0.08, -0.14, -0.02, B | T); g.blk(0, l, SILL2 - 0.04, SILL2 + 0.04, -0.14, -0.02, B | T);
    curtain(g, win, { s0: 0.1, s1: l, y0: SILL2, y1: top, o: -0.12, plinth: false, seed: 10, pitch: 0.95, lines: [3.75, top - 0.55] });
    g.use(CLAD).front(0.1, l, top, EAVE, -0.1);
  });
  P.add(0, cheekOf(e, len, 0, FWD, 1), (g) => {
    curtain(g, win, { ...front, s0: 0.05, s1: FWD, y0: sill, o: -0.12, seed: 9 });
    g.use(CLAD).front(0, FWD, top, EAVE, -0.1);
  });
  P.add(0, cheekOf(e, REC0, 0, FWD_E, 1), (g) => {
    const turn = 2.5;
    cladding(g, win, 0, turn, FOOT, knee, 0, [], [], { col: 1.25, len: 1.3, grid: true, seed: 9, ends: T });
    curtain(g, win, { ...upper, s0: 0.1, s1: turn, o: -0.12, seed: 4, pitch: 0.8 });
    g.use(CLAD).front(0.1, turn, top, EAVE, -0.1);
    cladding(g, win, turn, FWD_E, FOOT, EAVE, 0, [], [], { col: 0.6, ends: L, seed: 7 });
  });
  P.add(0, e, (g) => {
    g.use(SOFFIT).flat(-0.02, len + 1.32, EAVE - 0.02, 0, EDGE, -1, 0.95, 1);
    if (g.close) {
      g.use(paint(0xc9c6bf));
      for (let s = 1.5; s < len; s += 1.5) g.flat(s - 0.008, s + 0.008, EAVE - 0.03, s < REC0 ? FWD_E : s < REC1 ? 0 : s < OVER1 ? FWD_W : FWD, EDGE - 0.05, -1);
    }
    for (let i = 2; i < PIERS.length - 1; i++) for (const t of [0.3, 0.7]) downlight(g, PIERS[i] + (PIERS[i + 1] - PIERS[i]) * t, EAVE - 0.02, i === 2 ? 4.2 : 2.8);
    for (const o of [1.2, 3.0]) for (const s of [17.4, 18.2, 21.6, 22.4]) downlight(g, s, EAVE - 0.02, o);
    downlight(g, 20, EAVE - 0.02, 4.8);
    for (const s of PIERS) pier(g, s, P0, P1, HW, FOOT, EAVE - 0.02);
  });
  for (const s of PIERS) P.solid(0, e, s - HW, s + HW, FOOT, EAVE, P0, P1);

  const rail = (a: number, b: number, o: number) => {
    const pts: [number, number, number][] = [[a, gy(e, a, o), o], [b, gy(e, b, o), o]];
    P.add(0, e, (g) => handrail(g, pts));
    P.solid(0, e, a, b, FOOT, 1.0, o - 0.05, o + 0.05);
  };
  rail(PIERS[0] + 0.7, PIERS[1] - 0.7, P1 - 0.3);
  for (let i = 2; i < 5; i++) rail(PIERS[i] + 0.7, PIERS[i + 1] - 0.7, P1 - 0.3);
  const bench = (s: number, o: number, l: number) => { const y = Math.max(gy(e, s - l / 2, o), gy(e, s + l / 2, o)); P.add(0, frame(...pt2(e, s, o), Math.PI), (g) => { if (g.lod < 2) openBench(g, l, y); }); P.solid(0, e, s - l / 2, s + l / 2, y - 0.5, y + 0.47, o - 0.36, o + 0.36); };
  bench(25.4, 7.3, 5.2);

  const court = { o: 0.02, band: [2.7, 3.0] as [number, number], lines: [3.45, top - 0.55] };
  const slotsOn = (w: Wall, a: number, b: number, step: number, lo: number, hi: number, wd = 0.9, drop = 0): R4[] => {
    const n = Math.max(1, Math.floor((b - a) / step)), out: R4[] = [];
    for (let i = 0; i < n; i++) { const c = a + ((i + 0.5) * (b - a)) / n; const d = i % 2 ? drop : 0, q: R4 = [c - wd / 2, c + wd / 2, lo - d, hi - d]; cut(w, q); out.push(q); }
    return out;
  };
  const cladWall = (i: number, w: Wall, a: number, b: number, slots: R4[], seed: number, o: { surf?: Surf; col?: number; len?: number; grid?: boolean; y0?: number; y1?: number; plain?: boolean } = {}, more: R4[] = []) => {
    const holes = [...doors(w).map((d) => (w === NW ? gap(w, d) : hole(d, 0.1))), ...more].filter((h) => h[1] > a && h[0] < b);
    P.add(i, w.e, (g) => cladding(g, win, a, b, o.y0 ?? FOOT, o.y1 ?? EAVE, 0.06, slots, holes, { seed, ends: (a > 0.01 ? L : 0) | (b < w.e.len - 0.01 ? R : 0), ...o }));
  };
  cladWall(0, NW, 0, NW.e.len, slotsOn(NW, 3.7, 9.7, 2.0, 4.1, 7.0, 0.75), 11);
  P.add(0, E.e, (g) => cladding(g, win, E.e.len, E.e.len + FWD_E, FOOT, EAVE, 0.0, [], [], { col: 0.8, seed: 13 }));
  cladWall(0, N2, 0, N2.e.len, slotsOn(N2, 0.3, 5.7, 1.8, 4.0, 5.9, 1.15, 0.35), 14);
  cladWall(0, S2, 0, S2.e.len, slotsOn(S2, 0.6, 5.5, 2.4, 4.0, 6.6), 15);
  const corner = W.e.len - 5.4;
  cladWall(0, W, 0, corner, slotsOn(W, 1, corner - 0.6, 3.6, 4.2, 6.8, 0.9, 1.1), 16, { plain: true });
  P.add(0, W.e, (g) => curtain(g, win, { s0: corner, s1: W.e.len, y0: 0.9, y1: top, ...court, seed: 4 }));

  const cd = doors(S)[0], split = cd ? cd.s + 1.3 : 10.8, split0 = cd ? cd.s - 1.3 : 8.2;
  P.add(0, S.e, (g) => {
    curtain(g, win, { s0: 0, s1: split0, y0: 0.9, y1: top, ...court, seed: 2 });
    const sillC = sunk ? low + 0.3 : -0.35;
    curtain(g, win, { s0: split0, s1: split, y0: sunk ? sillC : 0.9, y1: top, ...court, holes: cd ? [gap(S, cd)] : [], seed: 3, pitch: 1.3 });
    curtain(g, win, { s0: split, s1: S.e.len, y0: sillC, y1: top, ...court, seed: 5 });
    g.use(SOFFIT).flat(0, S.e.len, EAVE - 0.02, 0, 2.3, -1, 0.85, 1);
    for (let s = 3; s < S.e.len; s += 5.5) downlight(g, s, EAVE - 0.02, 1.2);
  });
  if (raised) {
    P.add(0, J.e, (g) => curtain(g, win, { s0: 0, s1: J.e.len - 0.4, y0: sunk ? low + 0.3 : -0.35, y1: top, ...court, holes: doors(J).map((o) => gap(J, o)), seed: 6, ...(sunk && { lowRows: [low + 2.51] }) }));
    for (const w of D[0].walls) if (w !== J && w !== E && w.e.a[1] > -247 && w.e.a[0] > 480) P.add(0, w.e, (g) => {
      for (const q of w.runs) cladding(g, win, q.s0, q.s1, q.hide > m.masses[0].y0 ? q.hide - base - 0.1 : FOOT, EAVE, 0.05, [], [], { col: 1.5, len: 3, grid: true });
    });
  } else P.add(0, J.e, (g) => curtain(g, win, { s0: 0, s1: J.e.len, y0: sunk ? low + 0.3 : -0.35, y1: top, ...court, seed: 6 }));
  if (!raised) P.add(0, S3.e, (g) => {
    cladding(g, win, 0, S3.e.len, 5.5, EAVE, 0.05, [], [], { col: 1.5, len: 3, grid: true });
    g.use(CLAD).blk(0, 0.6, FOOT, 5.6, -0.1, 0.08, L);
  });


  const EL = E.e.len, link0 = 45.5, link1 = 49.8;
  const E0 = 0.8, E1 = link0 - 0.6, bayE = (E1 - E0) / 38, d0 = E0 + PATIO * bayE, d1 = d0 + bayE, HEAD = 6.6;
  const dy = gy(E.e, (d0 + d1) / 2, 0.5) + 0.03;
  P.add(0, E.e, (g) => {
    const run = { y0: dy + 0.05, y1: HEAD, o: 0.02, pitch: bayE, depth: 0.08, tall: true, frame: LEAF };
    curtain(g, win, { ...run, s0: E0, s1: d0, seed: 7 });
    curtain(g, win, { ...run, s0: d1, s1: E1, seed: 3 });
    const th = dy + 2.4;
    assembly(g, d0, d1, dy, th, LEAF, { leaves: 1, frameW: 0.06, threshold: true, handle: 'pull', closer: false, keep: true });
    curtain(g, win, { ...run, s0: d0, s1: d1, y0: th, plinth: false, rows: [th + 0.5], seed: 5 });
    cladding(g, win, 0, link0, HEAD, EAVE, 0.14, [], [], { col: bayE, len: 3, grid: true, ends: B | R, seed: 20, joint: 0.018 });
    cladding(g, win, 0, E0, FOOT, HEAD, 0.14, [], [], { ends: R });
    cladding(g, win, E1, link0, FOOT, HEAD, 0.14, [], [], { ends: L | R });
  });
  cladWall(0, E, link1, EL, slotsOn(E, link1 + 3, EL - 1.5, 4.2, 3.6, 6.6), 21, { plain: true });

  for (const w of D[1].walls) {
    let r = w.e, l = r.len;
    if (r.nx < -0.9 && r.a[0] < 441) continue;
    const out = r.nx < -0.9 && r.a[0] < 480 ? 1.3 : 0;
    if (out) {
      const ext0 = r.a[1] < -300 ? EXT : 0, ext1 = r.a[1] < -300 ? 0 : 0.2;
      P.add(1, r, (g) => {
        g.use(WHITE).blk(-ext0, r.len + ext1, EAVE, ROOF, 0, out, L | R);
        g.use(SOFFIT).flat(-ext0, r.len + ext1, EAVE, 0, out, -1, 0.85, 1);
        g.use(D[1].style.deck).flat(-ext0, r.len + ext1, ROOF, 0, out, 1);
      });
      r = edgeAB(pt2(r, -ext0, out), pt2(r, r.len + ext1, out)); l = r.len;
    } else if (r.nz < -0.9 && l > 50) {
      const q = r;
      P.add(1, q, (g) => { g.use(WHITE).blk(0, q.len, EAVE, ROOF, 0, EXT, L); g.use(D[1].style.deck).flat(0, q.len, ROOF, 0, EXT, 1); });
      r = edgeAB(pt2(r, 0, EXT), pt2(r, l + 1.3, EXT)); l = r.len;
    } else if (r.nx > 0.9 && r.a[0] > 500) { r = edgeAB(r.a, pt2(r, l + EXT)); l = r.len; }
    else if (r.nz > 0.9 && Math.abs(r.a[0] - 445.9) < 0.3) { r = edgeAB(pt2(r, -1.3), r.b); l = r.len; }
    P.add(1, r, (g) => {
      if (g.lod > 1) return;
      g.use(WHITE);
      if (!g.hi) { g.run(0, l, [[0, EAVE + 0.42], [0.08, EAVE + 0.45], [0.08, ROOF + 0.04], [-0.3, ROOF + 0.04]], false); return; }
      g.run(-0.04, l + 0.04, [[0, EAVE - 0.03], [0.05, EAVE], [0.05, EAVE + 0.36], [0.02, EAVE + 0.38], [0.02, EAVE + 0.42], [0.09, EAVE + 0.44], [0.09, ROOF + 0.05], [-0.35, ROOF + 0.07], [-0.35, ROOF]], false);
      if (g.close) { g.use(paint(0xa9a8a2)); for (let s = 3; s < l - 0.5; s += 3) g.front(s - 0.01, s + 0.01, EAVE, EAVE + 0.36, 0.055); }
    });
  }
  for (const [x, z] of [[452, -302], [475, -302.2], [487, -302], [483.6, -294], [468.8, -283.8], [487, -280.8], [475, -273.2], [485.8, -272.8], [462.8, -259.3], [484, -262.2]]) P.add(1, frame(x, z), (g) => { if (g.hi) skylight(g, ROOF, 0.85); });
  P.parts.push((k) => {
    for (const [x, z, w, d] of [[500.5, -310, 3.2, 2], [447.5, -303.5, 2.4, 1.6], [451.5, -287.5, 2.4, 1.6], [463, -276, 2.6, 1.6], [497, -272.5, 2.4, 1.6], [453.5, -269, 2.2, 1.4]]) Kit.rooftopUnit(k, x, z, { y: ROOF, width: w, depth: d, h: 1.05, solid: false });
    for (const [x, z] of [[470, -296], [480, -268], [492, -288]]) Kit.roofVent(k, x, z, { y: ROOF });
    for (const z of [-296, -288]) Kit.rooftopUnit(k, 431.5, z, { y: 10.5, width: 3, depth: 2.2, h: 1.3, solid: false });
  });

  for (const w of D[2].walls) {
    const l = w.e.len, H = 10.5;
    for (const r of w.runs) {
      if (r.hide > m.masses[2].y0) { P.add(2, w.e, (g) => cladding(g, win, r.s0, r.s1, ROOF - 0.1, H, 0.05, [], [], { surf: WING, col: 1.8, len: 2, grid: true })); continue; }
      const span = r.s1 - r.s0, n = Math.floor(span / 4.2), slots: R4[] = [], more: R4[] = [];
      for (let i = 0; i < n; i++) {
        const c = r.s0 + ((i + 0.5) * span) / n, d = i % 3 === 1 ? 0.5 : 0, hw = i % 3 === 2 ? 1.1 : 0.7, q: R4 = [c - hw, c + hw, 6.4 - d * 0.6, 8.9 - d * 0.6];
        cut(w, q); slots.push(q);
      }
      if (w.e.nz > 0.9) {
        const dock = Garage.recess(city, m, { wall: w, s: 3.2 }, { width: 3.0, h: 3.0, rise: 0, depth: 0.18 });
        if (dock) {
          more.push([1.7, 4.7, FOOT, dock.y + 3.0]);
          P.add(2, w.e, (g) => { Garage.garageDoor(Garage.frame(g.k, w), dock, { kind: 'rollup', lamp: true, bollards: true, solid: false }); });
        }
      }
      cladWall(2, w, r.s0, r.s1, slots, 30 + w.i, { surf: WING, col: 1.2, len: 2.6, y1: H, plain: w.e.nz > -0.9 }, more);
      P.part(w, (q) => {
        for (const d of q.doors) if (d.s > r.s0 && d.s < r.s1) {
          if (r.s1 - r.s0 > 6) { Kit.canopy(q, d.s - 1.1, d.s + 1.1, d.y1 + 0.35, HOOD); Kit.stoop(q, d, { surf: CONC }); }
          if (r.s1 - r.s0 <= 6) Kit.sconce(q, d.s, d.y1 + 0.4, { kind: 'box', o: 0.06 });
        }
      });
    }
    P.add(2, w.e, (g) => { if (g.lod < 2) g.use(WHITE).run(-0.05, l + 0.05, [[0, H - 0.3], [0.14, H - 0.3], [0.14, H + 0.08], [-0.3, H + 0.08], [-0.3, H]], false); });
  }
  P.part(W, (q) => { for (const d of q.doors) Kit.canopy(q, d.s - 1.1, d.s + 1.1, d.y1 + 0.35, HOOD); });
  for (const w of [S, CW]) {
    P.part(w, (q) => { for (const d of q.doors) Kit.stoop(q, d, { surf: CONC, rails: 'none' }); });
    for (const o of doors(w)) {
      if (o.rise < 0.25) continue;
      const top = sillOf(o, base) + 0.02, rise = o.rise, n = Math.ceil(rise / 0.17 - 1e-6), r = rise / n, land = 1.27, end = land + (n - 0.5) * 0.32;
      const hw = (o.w + 1.3) / 2 - 0.1;
      P.add(o.mass, w.e, (g) => {
        for (const s of [o.s - hw, o.s + hw]) {
          const run: [number, number, number][] = [[s, top, 0.35], [s, top, land], [s, top - (n - 1) * r, end]];
          if (g.close) grip(host(g), run, { fill: 'low', ends: ['down', 'loop'], ext: [0.1, 0.2], surf: IRON }); else bars(g, run, 0.9);
        }
      });
    }
  }

  const side = doors(NW)[0];
  if (side && side.rise > 0.2) {
    const f = N2.e, W = f.len, y = sillOf(side, base) + 0.01, D = 6.9, TREAD = 0.42, PAVE = paint(0xd4d2cc, SURF.concrete);
    const low = Math.min(gy(f, 0.5, D + 1.6), gy(f, W, D + 1.6)), n = Math.max(2, Math.ceil((y - low) / 0.16)), r = (y - low) / n;
    const west = 3.3, wl = gy(f, W + 1.4, 6), wn = Math.max(1, Math.ceil((y - wl) / 0.16)), wr = (y - wl) / wn;
    const [cx, cz] = pt2(f, W / 2, D / 2);
    m.terraces = [...(m.terraces ?? []), { at: [cx, cz], tx: f.tx, tz: f.tz, hw: W / 2, hd: D / 2 }];
    const end = D + (n - 1) * TREAD, wend = W + (wn - 1) * TREAD;
    P.add(0, f, (g) => {
      if (g.lod > 1) return;
      g.use(PAVE).blk(-0.1, W, FOOT, y, -0.1, D, R | T);
      for (let k = 1; k < n; k++) g.blk(0, W, FOOT, y - k * r, D + (k - 1) * TREAD, D + k * TREAD, L | R | T);
      for (let k = 1; k < wn; k++) g.blk(W + (k - 1) * TREAD, W + k * TREAD, FOOT, y - k * wr, west, D, L | R | T);
      if (g.close) {
        g.use(PAVE, 0.78);
        for (let s = 1.95; s < W - 0.5; s += 1.95) g.flat(s - 0.012, s + 0.012, y + 0.006, 0, D);
        for (let o = 1.75; o < D - 0.5; o += 1.75) g.flat(0, W, y + 0.006, o - 0.012, o + 0.012);
      }
      for (const s of [0.35, W - 0.35]) {
        const run: [number, number, number][] = [[s, y, D - 0.5], [s, y, D], [s, y - (n - 1) * r, end]];
        if (g.close) grip(host(g), run, { fill: 'low', ends: ['down', 'loop'], ext: [0.1, 0.25], surf: IRON }); else bars(g, run, 0.9);
      }
    });
    P.solid(0, f, 0, W, FOOT, y, 0, D);
    P.block(0, f, (g) => {
      g.ramp(0, W, y, low, D, end + TREAD);
      g.quad([W, y, west, W, y, D, wend + TREAD, wl, D, wend + TREAD, wl, west], 0.3, 1, 0);
    });
  }

  const CH = m.masses[3].y1 - base;
  if (!raised) P.add(3, CW.e, (g) => curtain(g, win, { s0: 0.3, s1: CW.e.len - 0.4, y0: -0.1, y1: CH - 0.35, o: 0.03, band: [2.6, 2.9], holes: doors(CW).map((o) => gap(CW, o)), seed: 8 }));
  const ld = doors(LOB)[0], ly = ld ? sillOf(ld, base) : 2.22, mid = ld ? ld.s : 6.7;
  const DH = 2.95, TR = 0.25, fw = 0.06, ltop = ly + DH + 0.13 + TR;
  const UNDER = Math.min(ltop, CH - 0.5), CROWN_Y = CH + 0.12;
  const fascia = (g: Pen, a: number, b: number, lo: number, hi = CROWN_Y) => {
    const H = hi - lo, at = (t: number) => lo + t * H;
    g.use(WHITE);
    if (!g.hi) { g.run(a, b, [[0, lo], [0.1, lo], [0.1, hi], [-0.3, hi]], false); return; }
    g.run(a, b, [[0, lo], [0.04, lo], [0.04, at(0.4)], [0.09, at(0.42)], [0.09, at(0.56)], [0.16, at(0.6)], [0.16, at(0.72)], [0.08, at(0.74)], [0.08, hi - 0.06], [0.13, hi - 0.06], [0.13, hi + 0.05], [-0.3, hi + 0.05]], false);
  };
  for (const i of raised ? [3, link] : [3]) for (const w of D[i].walls) if (w.runs.some((r) => r.hide < m.masses[i].y1 - 0.4)) P.add(i, w.e, (g) => {
    if (g.lod > 1) return;
    const h = m.masses[i].y1 - base;
    if (raised && i === 3) { fascia(g, -0.1, w.e.len + 0.1, UNDER); return; }
    g.use(WHITE).run(-0.06, w.e.len + 0.06, [[0, h - 0.32], [0.1, h - 0.32], [0.1, h + 0.06], [-0.3, h + 0.06], [-0.3, h]], false);
  });
  {
    const c = [[493.9, -221.1], [494.1, -205.5], [502.9, -205.6], [502.7, -221.2]] as [number, number][];
    const r = edgeAB(c[1], c[2]), deep = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]), gr = gy(r, r.len / 2, -7);
    const F = 0.04, w = 0.48, crown = UNDER + 1.1;
    const posts = [-F, r.len + F - w].flatMap((a) => [F, -deep / 2 + w / 2, -deep + 0.6 + w].map((o) => [a, a + w, o - w, o]));
    for (let i = 0; i < 3; i++) {
      const q = edgeAB(c[i], c[i + 1]);
      P.add(3, q, (g) => fascia(g, i ? -0.1 : -0.2, q.len + (i < 2 ? 0.1 : 0.2), UNDER, crown));
    }
    P.add(3, r, (g) => {
      g.use(SOFFIT).flat(0, r.len, UNDER, -deep, 0, -1);
      g.use(WHITE).flat(0, r.len, crown + 0.02, -deep, 0, 1);
      for (const [a, b, o0, o1] of posts) g.free(a, b, gr - 0.6, UNDER, o0, o1, L | R);
      if (!g.hi) return;
      if (g.close) { g.use(paint(0xc9c6bf)); for (let o = -1.5; o > -deep; o -= 1.5) g.flat(0, r.len, UNDER - 0.008, o - 0.008, o + 0.008, -1); }
      for (const o of [-2.8, -6.4, -10.0, -13.2]) for (const s of [2.6, 6.2]) downlight(g, s, UNDER, o);
    });
    for (const [a, b, o0, o1] of posts) P.solid(3, r, a, b, gr - 0.6, UNDER, o0, o1);
  }

  if (ld) bareEntry(m, ld);
  const u = 0.88, gapL = 0.42, V = 1.05, half = 3.95, va = mid - half, vb = mid + half;
  const pairW = 2 * u, off = u + 2 * fw + gapL + u / 2, reach = half - off - u / 2 - 2 * fw;
  P.add(3, LOB.e, (g) => {
    const look = { kind: 'storefront' as const, color: WHITE, frame: WHITE, frameW: fw, height: DH, transom: TR, sideRows: 1, stile: 0.09, bottom: 0.22, o: V - 0.1, threshold: true, handle: 'pull' as const, metal: 0x9a9ea1, closer: false, base: 0.1, keep: true };
    const spot = { e: LOB.e, s0: mid - 1, s1: mid + 1, y0: ly, y1: ltop };
    const joint = off - u / 2;
    craftDoor(g.k, spot, { ...look, leaves: 2, width: pairW, at: mid, sidelights: gapL, transom: { h: TR, lights: 1 } });
    craftDoor(g.k, spot, { ...look, leaves: 1, width: u, at: mid - off, latch: 'right', run: [va, mid - joint + fw], bay: reach / 2 });
    craftDoor(g.k, spot, { ...look, leaves: 1, width: u, at: mid + off, latch: 'left', run: [mid + joint - fw, vb], bay: reach });
    g.use(WHITE);
    for (const s of [va - 0.02, vb - 0.08]) g.free(s, s + 0.1, ly - 0.3, UNDER, V - 0.12, V + 0.01, L | R);
    g.blk(va, vb, ltop - fw, UNDER + 0.03, V - 0.1, V + 0.005, 0);
    if (UNDER > ltop + 0.01) g.blk(va, vb, ltop, UNDER, 0, V, L | R);
  });
  for (const [s, d] of [[va, -1], [vb, 1]]) P.add(3, cheekOf(LOB.e, s, 0, V, d), (g) => {
    curtain(g, win, { s0: 0, s1: V - 0.02, y0: ly, y1: ltop, o: -0.1, frame: WHITE, depth: 0.1, plinth: false, seed: 9, rows: [ly + DH + 0.035], pitch: 1.2 });
    g.use(WHITE).blk(0, V, ly - 0.3, ly + 0.14, -0.1, 0.005, 0);
  });
  P.solid(3, LOB.e, va, vb, ly - 0.5, UNDER, 0, V);
  const brickWin = (w: Wall, cs: number[]) => {
    for (const c of cs) {
      const q: R4 = [c - 0.4, c + 0.4, 3.0, 4.4]; cut(w, q);
      P.add(w === LS ? link : 3, w.e, (g) => {
        pane(g, TAG, win, q[0], q[1], q[2], q[3], g.hi ? -0.09 : 0.03, { frame: 0xe8e7e2, lit: 1.0, trimBits: g.hi ? CAPPED : 0 });
        if (!g.hi) return;
        g.use(dim(BRICK, 1.25)).ring(q[0], q[1], q[2], q[3], 0, 0, -0.09, true, 1, 0.9, ALL, 0.95);
        g.use(WHITE).frame(q[0], q[1], q[2], q[3], 0.08, -0.04, -0.09);
        g.use(STONE).flat(q[0], q[1], q[2] + 0.005, -0.09, 0);
      });
      const r = { s0: q[0], s1: q[1], y0: q[2], y1: q[3] };
      P.part(w, (k) => { Kit.sill(k, r, { kind: 'stone', h: 0.09, d: 0.06, ext: 0.05, surf: STONE }); Kit.lintel(k, r, { kind: 'steel', h: 0.08, d: 0.02, ext: 0.08, surf: dim(BRICK, 0.7) }); });
    }
  };
  brickWin(LOB, [1.1, 2.3, 11.9, 13.4]); brickWin(LS, [2.2, 4.2, 6.0]);
  for (const [x, z] of [[494.9, -215.6], [494.9, -214.5], [501.9, -215.6], [501.9, -214.5], [495.0, -211.6], [501.9, -211.6]]) {
    const f = frame(x, z), y = city.groundY(x, z) - base;
    P.add(3, f, (g) => { if (g.lod < 2) cubeBench(g, y); }); P.solid(3, f, -0.36, 0.36, y - 0.3, y + 0.46, -0.36, 0.36);
  }

  const G = (x: number, z: number) => (sunk && inCourt(x, z) ? low : city.groundY(x, z) - base + (x > 450.5 && x < 481.6 && z > -242.3 && z < -230.9 ? 0.08 : 0)), world = frame(0, 0);
  if (sunk) sunkenCourt(P, base, grade);
  const seat = (pts: [number, number][]) => {
    const run = pts.map(([x, z]): P3 => [x, G(x, z), z]);
    P.add(0, world, (g) => { if (g.lod < 2) seatRun(g, run); });
    for (let i = 0; i + 1 < pts.length; i++) {
      const f = edgeAB(pts[i], pts[i + 1]), y0 = run[i][1], y1 = run[i + 1][1];
      P.solid(0, f, 0, f.len, Math.min(y0, y1) - 0.5, Math.max(y0, y1) + 0.47, -0.27, 0.27);
    }
  };
  seat([[461.4, -236.8], [463.0, -237.5], [469.4, -237.7], [471.6, -239.0]]);
  const clear = (z: number) => (sunk ? Math.min(z, -238.2) : z);
  seat([[456.6, -240.6], [458.4, -238.8], [458.6, clear(-237.0)]]);
  const put = (x: number, z: number, a: number, f: (g: Pen, y: number) => void, r = 0, h = 0.7, d = r, i = 0) => {
    const fr = frame(x, z, a), y = G(x, z);
    P.add(i, fr, (g) => { if (g.hi || (g.lod < 2 && f !== bollard && f !== dishLamp)) f(g, y); });
    if (r) P.solid(i, fr, -r, r, y - 0.5, y + h, -d, d);
  };
  const OR = 0xe8701c, NV = 0x24385c;
  put(463.9, -238.8, 1.9, (g, y) => lounge(g, y, OR), 0.4); put(465.9, -239.0, -1.3, (g, y) => lounge(g, y, OR), 0.4);
  put(464.9, -240.1, 0.2, (g, y) => lounge(g, y, NV), 0.4); put(464.9, -238.9, 0, sideTable);
  if (sunk) { put(474.6, -235.6, -1.2, (g, y) => lounge(g, y, OR), 0.4); put(473.6, -237.0, 1.2, (g, y) => lounge(g, y, NV), 0.4); }
  else { put(471.6, -236.6, -1.2, (g, y) => lounge(g, y, OR), 0.4); put(469.4, -236.5, 1.6, (g, y) => lounge(g, y, NV), 0.4); }
  put(sunk ? 471.2 : 472.6, -240.6, -0.6, (g, y) => lounge(g, y, NV), 0.4);
  for (const [x, z] of [[512.6, -256.5], [516.6, -260.5], [512.8, -264], [516.8, -270.5], [512.8, -274.5], [516.4, -279.5], [512.6, -282]]) put(x, z, Math.PI / 2, picnic, 1.05, 0.76, 0.88);
  for (const [x, z] of [[510.6, -260.5], [510.6, -278.5], [519.2, -265]]) put(x, z, 0, dishLamp, 0.08, 3);
  for (const [x, z] of sunk ? [[459.2, -243.6], [464.6, -243.6], [471.0, -243.6], [477.4, -243.6], [461.0, -234.4], [467.6, -234.4], [475.6, -234.4]] : [[459.4, -242.0], [462.8, -242.2], [470.0, -242.0], [473.6, -242.0], [461.0, -234.4], [468.4, -234.4], [476.6, -234.4]]) put(x, z, 0, bollard);
  put(501.3, -219.4, 0, readerPost, 0.1, 1.2, 0.1, 3);
  for (const [x0, x1, z0, z1] of [[502.95, 506.5, -221.0, -219.6], [485.6, 491.4, -225.4, -223.9]]) {
    const y = G((x0 + x1) / 2, (z0 + z1) / 2);
    P.add(3, world, (g) => { if (g.lod < 2) planter(g, x0, x1, z0, z1, y); });
    P.solid(3, world, x0, x1, y - 0.4, y + 0.42, z0, z1);
  }

  plans.set(m, P);
}

export default site({
  id: ID,
  build(k) { plans.get(k.raw.model)?.build(k); },
  arrange,
  *draw(k) { const p = plans.get(k.model); if (!p?.draws[k.index].length) return; const g = new Pen(k); for (const f of p.draws[k.index]) { f(g); yield; } },
  collide(k) { const p = plans.get(k.model); if (!p?.solids[k.index].length) return; const g = new Pen(k); for (const f of p.solids[k.index]) f(g); },
});
