import { fitOf } from '../fixes/foellinger-kit.ts';
import { AED, pavilion, platform, PORCH, portico, surround, type Look } from './_clark-hall-front.ts';
import { arc, box, DARK, Fr, FRAME, frameAt, front, GRANITE, lantern, mid, PIPE, poly, rail, rel, ribbon, slab, tone, WHITE, WHITE_DIM, type Pen, type Q } from './_clark-hall-kit.ts';
import * as G from './_clark-hall-plan.ts';
import { declareExits } from './_declared-doors.ts';
import { MODE, ROOM, SURF, TRIM, type City, type Door, type MassSite, type Model, type Site, type Wall, type Win } from './_api.ts';

const { C } = G;
type Draw = (P: Pen, k: MassSite) => void;
interface Built { draws: Draw[]; solids: Draw[] }
const built = new WeakMap<Model, Built>();

const CORNICE: Q[] = [[0, 0], [0.06, 0], [0.06, 0.3], [0.12, 0.34], [0.12, 0.44], [0.2, 0.5], [0.42, 0.56], [0.42, 0.7], [0.5, 0.76], [0.5, 0.85], [0, 0.85]];
const CORNICE_LO: Q[] = [[0, 0], [0.08, 0], [0.1, 0.45], [0.5, 0.6], [0.5, 0.85], [0, 0.85]];

function arrange(city: City, m: Model) {
  const q = m.masses[0], d = m.detail?.[0];
  if (!d || m.masses.length !== 1 || Math.abs(q.box.maxX - G.XP) > 0.05) return;
  const base = m.base, st = d.style;
  const L: Look = { brick: st.wall, stone: st.trim, roof: st.roof };
  const B: Built = { draws: [], solids: [] };
  built.set(m, B);
  d.roof = G.roofPlan(d.roof, base);
  d.elements = []; d.gables = undefined;
  const ground = (x: number, z: number) => city.groundY(x, z) - base;

  const ids = new Map<string, { id: number; win: Win }>();
  const glaze = (w: number, h: number, cols: number, rows: number, pad: number, o: Partial<Win> = {}) => {
    const key = JSON.stringify([w, h, cols, rows, pad, o]);
    let g = ids.get(key);
    if (!g) {
      const win: Win = { ...st.win, mode: MODE.punched, w, h, cols, rows, sill: pad, floorH: h + 2 * pad, recess: 0.16, deep: true, trimBits: TRIM.rail, frame: FRAME, frameW: 0.06, glass: 0x2e3a40, group: 1, lift: 0, fit: 0, uneven: 0, barred: true, lit: 0.45, room: ROOM.home, band: 0, base, ...o };
      ids.set(key, (g = { id: city.addStyle(win), win }));
    }
    return g;
  };
  let count = 0;
  const wallAt = (x: number, z: number, nx: number, nz: number): Wall | undefined => d.walls.find(({ e }) => {
    if (e.nx * nx + e.nz * nz < 0.99) return false;
    const s = (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz, o = (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
    return Math.abs(o) < 0.05 && s > -0.01 && s < e.len + 0.01;
  });
  const sOf = (w: Wall, x: number, z: number) => (x - w.e.a[0]) * w.e.tx + (z - w.e.a[1]) * w.e.tz;

  const row = (x: number, z: number, nx: number, nz: number, n: number, pitch: number, w: number, [h0, h1]: [number, number], rows: number, sill = true, head = true, dress = true) => {
    const wall = wallAt(x, z, nx, nz);
    if (!wall) return;
    const pad = 0.08, g = glaze(w, +(h1 - h0).toFixed(3), 4, rows, pad, rows < 4 ? { trimBits: 0 } : {});
    const bw = n > 1 ? pitch : w + 0.4, s = sOf(wall, x, z), a = s - (n * bw) / 2, y0 = base + h0 - pad, y1 = y0 + g.win.floorH;
    const fit = fitOf(wall), s1 = a + n * bw;
    fit.cuts.push({ s0: a, s1, y0, y1 });
    fit.panels.push({ src: {}, index: count++ * 3, s0: a, s1, y0, y1, wall: L.brick, depth: 0, win: g.win, id: g.id, rows: 1, n, bw, a, base: y0, pattern: 'punched', blank: false });
    fit.cuts.push({ s0: a, s1, y0: y1, y1: y1 + 0.1, coat: L.brick, blank: true });
    if (!dress) return;
    const frames = Array.from({ length: n }, (_, i) => new Fr(wall.e, a + (i + 0.5) * bw, base));
    B.draws.push((P) => { for (const F of frames) surround(P, F, L, w, h0, h1, sill, head); });
  };
  const stackOf = (x: number, z: number, nx: number, nz: number, n: number, pitch: number, court: boolean, skipLow = false, cellar = false) => {
    if (!skipLow) row(x, z, nx, nz, n, pitch, court ? 1.3 : 1.4, court ? G.LOW_C : G.LOW, 6);
    row(x, z, nx, nz, n, pitch, 1.3, G.MID, 4);
    row(x, z, nx, nz, n, pitch, 1.3, G.TOP, 4, false);
    if (cellar && !skipLow) row(x, z, nx, nz, n, pitch, 1.2, [0.15, 0.85], 2, false, false);
  };
  const pipe = (x: number, z: number, nx: number, nz: number) => {
    const F = frameAt(x, z, nx, nz, base), g = ground(x + nx, z + nz), top = G.EAVE - G.CORNICE;
    B.draws.push((P) => {
      if (!P.q) return;
      const b = P.b.paint(PIPE);
      if (P.q === 1) { mid(b, F, 0.06, g, top, 0.14); return; }
      box(b, F, -0.055, 0.055, g - 0.3, top - 0.5, 0.1, 0.2, 3);
      box(b, F, -0.16, 0.16, top - 0.42, top - 0.1, 0, 0.3);
      box(b, F, -0.09, 0.09, top - 0.55, top - 0.42, 0.05, 0.24);
      box(b, F, -0.05, 0.05, top - 0.1, top + 0.55, 0.1, 0.22, 3);
      for (let h = 1.5; h < top - 1; h += 2.2) box(b, F, -0.07, 0.07, h, h + 0.06, 0, 0.215);
    });
  };

  const doors = (m.doors ?? []).map((o: Door) => {
    o.kind = 'store'; o.ramp = false; o.cols = undefined;
    const F = new Fr(o.wall.e, o.s, base);
    return { o, F, fl: o.ground + o.rise - base, g: o.ground - base };
  });

  const front0 = frameAt(G.XP, C, 1, 0, base);
  for (const k of [-1, 1]) {
    const zc = C + k * (G.EAST[0] + G.EAST[5]) / 2;
    stackOf(G.XE, zc, 1, 0, 6, G.BAY, false);
    pipe(G.XE, C + k * (G.EAST[1] + G.BAY / 2), 1, 0);
    pipe(G.XE, C + k * (G.EAST[4] + G.BAY / 2), 1, 0);
    const pz = C + k * G.PBAY;
    row(G.XP, pz, 1, 0, 1, 0, 1.4, G.LOW, 6);
    row(G.XP, pz, 1, 0, 1, 0, 1.3, G.MID, 4, false);
    row(G.XP, pz, 1, 0, 1, 0, 1.3, G.PWIN, 4, false, false);
  }
  row(G.XP, C, 1, 0, 1, 0, 1.3, G.PWIN, 4, false, false);
  row(G.XP, C, 1, 0, 1, 0, AED.w, [AED.h0, AED.h1], 4, false, false, false);
  B.draws.push((P) => pavilion(P, front0, L));

  const xm = (G.XE + G.XJ) / 2;
  for (const k of [-1, 1]) stackOf(xm, C + k * G.HALF, 0, k, 3, 3.6, true);

  for (const k of [-1, 1]) {
    stackOf(G.XW, C + k * (G.INNER[0] + G.INNER[1]) / 2, -1, 0, 2, 3.1, true);
    stackOf(G.XJ, C + k * (G.OUTER[0] + G.OUTER[1]) / 2, -1, 0, 2, 3.1, true);
    stackOf((G.WING[0] + G.WING[3]) / 2, C + k * G.WH, 0, k, 4, 3.1, true);
    pipe(G.XW - 2.7, C + k * G.WH, 0, k);
    pipe(G.XW - 11.95, C + k * G.WH, 0, k);
  }
  for (const k of [-1, 1]) stackOf(G.XT, C + k * 3.8, -1, 0, 1, 0, true, false, true);
  stackOf(G.XT, C, -1, 0, 1, 0, true, true);

  const ring = q.poly[0];
  const course = (h0: number, h1: number, o: number, look: typeof L.stone, gaps?: (i: number) => [number, number][] | undefined, skip?: (i: number) => boolean) =>
    B.draws.push((P) => {
      const b = P.b.paint(look), y0 = base + h0, y1 = base + h1;
      if (P.q === 0) b.sweep(ring, [[0.04, y0], [0.04, y1]], skip, gaps);
      else if (P.q === 1) b.sweep(ring, [[o, y0], [o, y1], [0, y1]], skip, gaps);
      else b.sweep(ring, [[0, y0], [o, y0], [o, y1 - 0.03], [0, y1]], skip, gaps);
    });
  const edgeOf = (i: number) => d.walls.find((w) => w.i === i && !w.ring);
  const pavEdge = (i: number) => { const w = edgeOf(i); return !!w && Math.min(w.e.a[0], w.e.b[0]) > G.XE - 0.01 && Math.max(w.e.a[0], w.e.b[0]) > G.XE + 0.01; };
  const eastEdge = (i: number) => pavEdge(i) || (edgeOf(i)?.e.nx ?? 0) > 0.9;
  course(G.BELT[0], G.BELT[1], 0.08, L.stone);
  course(G.TOP[0] - 0.14, G.TOP[0], 0.06, L.stone, undefined, pavEdge);
  course(G.TABLE - 0.2, G.TABLE, 0.09, tone(L.brick, 0.95), (i) => {
    const w = edgeOf(i);
    return w ? doors.filter((D) => D.o.wall === w).map((D): [number, number] => [(D.o.s - 1) / w.e.len, (D.o.s + 1) / w.e.len]) : undefined;
  }, eastEdge);

  const E = G.HALF;
  const T = G.wound([[G.XE, C - E], [G.XJ, C - E], [G.XJ, C - G.WH], [G.XT, C - G.WH], [G.XT, C + G.WH], [G.XJ, C + G.WH], [G.XJ, C + E], [G.XE, C + E]]);
  const c0 = base + G.EAVE - G.CORNICE;
  B.draws.push((P) => {
    const b = P.b.paint(WHITE);
    const prof: Q[] = P.q >= 2 ? CORNICE : P.q ? CORNICE_LO : [[0.1, 0], [0.5, 0.6], [0.5, 0.85]];
    b.sweep(T, prof.map(([o, h]): [number, number] => [o, c0 + h]));
    for (const k of [-1, 1]) {
      const F = frameAt(G.XW, C + (k * (G.WH + G.JOG)) / 2, -1, 0, base), hw = (G.JOG - G.WH) / 2;
      box(b, F, -hw, hw, G.EAVE - G.CORNICE, G.EAVE - G.CORNICE + 0.5, 0, G.XW - G.XJ + 0.07, 2);
    }
  });

  const lit = glaze(1, 0.5, 1, 1, 0, { trimBits: 0, lit: 1, room: ROOM.hall, lift: 0.9 });
  const glass = (k: MassSite, F: Fr) => (a: number, c: number, h0: number, h1: number, o: number) => k.pane(F.e, F.s0 + a, F.s0 + c, base + h0, base + h1, o, lit.win);
  for (const { o, F, fl, g } of doors) {
    if (o.main) {
      const e = o.wall.e;
      declareExits(m, [{ id: 'front', at: o.src.at, off: 0.17, leaves: 1, color: WHITE.c, hinge: e.nz * e.tx - e.nx * e.tz > 0 ? 1 : -1 }]);
      B.draws.push((P, k) => { platform(P, F, fl, g); portico(P, F, fl, o.w, o.h, glass(k, F)); });
      B.solids.push((P) => {
        platform(P, F, fl, g, true);
        for (const s of [-1, 1]) box(P.b, F, s * PORCH.col - 0.22, s * PORCH.col + 0.22, fl, fl + 3, PORCH.out - 0.22, PORCH.out + 0.22, 3);
      });
      continue;
    }
    const arched = Math.abs(o.wall.e.nz) > 0.9;
    const [fx, fz] = F.xz(0, 2.6), foot = Math.min(g, ground(fx, fz));
    B.draws.push((P, k) => entry(P, F, fl, foot, o.w, o.h, arched, glass(k, F)));
    B.solids.push((P) => stoop(P, F, fl, foot, true));
  }

  const stack = (x: number, z: number, sx: number, sz: number, top: number) => B.draws.push((P) => chimney(P, L, x, z, sx, sz, base + G.EAVE, base + top));
  for (const k of [-1, 1]) {
    stack(G.RX + 1.9, C + k * 5.8, 2.4, 1.1, 19.6);
    stack(G.RX + 1.9, C + k * (G.EAST[2] + G.BAY / 2), 2.4, 1.1, 19.6);
    const F = frameAt(G.XW, C + k * G.BREAST, -1, 0, base), hw = G.BREAST_HW;
    B.draws.push((P) => {
      const b = P.b.paint(L.brick);
      mid(b, F, hw, -1.5, G.EAVE - G.CORNICE, 0.3);
      if (P.q) { b.paint(L.stone); mid(b, F, hw + 0.08, G.BELT[0], G.BELT[1], 0.38); mid(b, F, hw + 0.06, G.TOP[0] - 0.14, G.TOP[0], 0.36); mid(b.paint(tone(L.brick, 0.95)), F, hw + 0.09, G.TABLE - 0.2, G.TABLE, 0.39); }
      chimney(P, L, G.XW + 0.75, C + k * G.BREAST, 1.5, 2 * hw, base + G.EAVE - 0.1, base + 19.7);
    });
    B.solids.push((P) => mid(P.b, F, hw, -1.5, 4, 0.3));
  }
  stack(G.RX - 16.2, C, 1.4, 2.4, 20.4);
  B.draws.push((P) => {
    const x = G.RX - 3.6, z = C + 7.6, b = P.b;
    b.paint(L.roof).box(x, base + G.EAVE, z, 3, 3.5, 3);
    b.paint(tone(L.roof, 1.05)).box(x, base + G.EAVE + 3.5, z, 3.2, 0.12, 3.2, 1, 0, 0);
    if (P.q) b.paint({ c: 0x4a4038, s: SURF.louver }).box(x, base + G.EAVE + 3.62, z, 2.4, 0.06, 2.4);
  });

  const dg = glaze(0.95, 1.35, 4, 4, 0.05, { base: undefined });
  let nd = 0;
  const dormer = (x: number, z: number, nx: number, nz: number) => {
    const F = frameAt(x, z, nx, nz, base), h = G.mainRoof(x, z), i = nd++;
    B.draws.push((P) => drawDormer(P, F, L, h, (a, c, h0, o) => P.b.paint(WHITE, dg.id, c - a).wall(F.e, a, c, base + h0, base + h0 + dg.win.floorH, (i % 13) * (c - a), 0, o)));
  };
  const IN = 0.9;
  for (const k of [-1, 1]) {
    for (let i = 0; i < 5; i++) dormer(G.RE - IN, C + k * (G.EAST[i] + 0.55 - 0.1 * i), 1, 0);
    for (const t of [...G.INNER, ...G.OUTER]) if (k < 0 || t !== G.INNER[0]) dormer(G.RW + IN, C + k * t, -1, 0);
    for (const x of G.WING.slice(0, 3)) dormer(x, C + k * (G.RWG - IN), 0, k);
    dormer(G.RT + IN, C + k * 1.6, -1, 0);
    dormer(G.RX, C + k * (G.HALF + G.OVER - IN), 0, k);
  }
}

function chimney(P: Pen, L: Look, x: number, z: number, sx: number, sz: number, y0: number, y1: number) {
  const b = P.b.paint(L.brick);
  if (P.q === 0) { b.box(x, y0, z, sx, y1 - y0, sz); return; }
  b.box(x, y0, z, sx, y1 - y0 - 0.5, sz, 1, 0, 3);
  b.box(x, y1 - 0.5, z, sx + 0.1, 0.2, sz + 0.1, 1, 0, 0);
  b.box(x, y1 - 0.3, z, sx + 0.2, 0.3, sz + 0.2, 1, 0, 0);
  if (P.q >= 2) b.paint(DARK).box(x, y1, z, sx - 0.5, 0.02, sz - 0.5);
}

function drawDormer(P: Pen, F: Fr, L: Look, h: number, win: (a: number, c: number, h0: number, o: number) => void) {
  const b = P.b, hw = 0.78, H = 1.75, top = h + H, rise = 0.4, ow = 0.94, R = (ow * ow + rise * rise) / (2 * rise), cy = top + rise - R;
  const back = -(H + rise + 0.4) / G.PITCH;
  const n = P.q >= 2 ? 8 : P.q ? 4 : 2, a0 = Math.atan2(top - cy, ow);
  const curve = arc(0, cy, R, a0, Math.PI - a0, n);
  b.paint(L.roof);
  for (const k of [-1, 1]) poly(b, F, [[k * hw, h - 0.2, 0], [k * hw, h - 0.2, back], [k * hw, top, back], [k * hw, top, 0]], k, 0, 0);
  const lip = P.q ? 0.12 : 0;
  for (let i = 0; i < n; i++) {
    const [u0, y0] = curve[i], [u1, y1] = curve[i + 1];
    poly(b, F, [[u0, y0 + 0.02, lip], [u1, y1 + 0.02, lip], [u1, y1 + 0.02, back], [u0, y0 + 0.02, back]], (u0 + u1) / 2, 1, 0);
  }
  b.paint(WHITE);
  front(b, F, -hw, hw, h - 0.2, top, 0.01);
  slab(b, F, curve, lip - 0.04, lip - 0.04, true);
  if (P.q) {
    box(b, F, -ow, ow, top - 0.14, top, back, lip);
    ribbon(b, F, arc(0, cy, R - 0.12, a0, Math.PI - a0, n), curve, 0, lip + 0.02, false);
  }
  if (P.q >= 2) {
    slab(b.paint(WHITE_DIM), F, arc(0, cy, R - 0.2, a0 + 0.07, Math.PI - a0 - 0.07, n), lip - 0.03, lip - 0.03, true);
    b.paint(WHITE);
    for (const k of [-1, 1]) box(b, F, k > 0 ? hw - 0.16 : -hw - 0.03, k > 0 ? hw + 0.03 : -hw + 0.16, h - 0.1, top - 0.14, -0.12, 0.06, 3);
    box(b, F, -0.58, 0.58, h + 0.02, h + 0.1, 0, 0.1);
    for (const s of [-1, 1]) rel(b, F, s > 0 ? 0.475 : -0.55, s > 0 ? 0.55 : -0.475, h + 0.1, top - 0.14, 0.07);
    rel(b, F, -0.475, 0.475, h + 1.45, top - 0.14, 0.07);
  }
  win(-0.525, 0.525, h + 0.05, 0.025);
}

const TREAD = 0.32, LAND = 1.2, SHW = 0.95;
function stoop(P: Pen, F: Fr, fl: number, g: number, solid = false) {
  const b = P.b.paint(GRANITE), n = Math.max(1, Math.ceil((fl - g) / 0.17)), r = (fl - g) / n, end = LAND + n * TREAD;
  box(b, F, -SHW, SHW, g - 0.8, fl, 0, LAND, 1);
  if (solid) { poly(b, F, [[-SHW, fl, LAND], [SHW, fl, LAND], [SHW, g, end], [-SHW, g, end]], 0, 1, 0); return; }
  for (let i = 1; i < n; i++) box(b, F, -SHW, SHW, g - 0.8, fl - i * r, LAND + (i - 1) * TREAD, LAND + i * TREAD, 1);
  if (P.q && fl - g > 0.4) for (const s of [-1, 1]) rail(P, F, [[s * (SHW - 0.08), fl, 0.5], [s * (SHW - 0.08), fl, LAND], [s * (SHW - 0.08), g + r, end - TREAD]]);
}

type Glass = (a: number, c: number, h0: number, h1: number, o: number) => void;
function entry(P: Pen, F: Fr, fl: number, g: number, w: number, h: number, arched: boolean, glass: Glass) {
  const b = P.b, hw = w / 2, head = fl + h;
  stoop(P, F, fl, g);
  b.paint(WHITE);
  if (arched) {
    const R = hw + 0.12, sp = head + 0.05, D = 0.4, n = P.q >= 2 ? 12 : 6;
    const inner = arc(0, sp, R, 0, Math.PI, n);
    slab(b, F, inner, 0.04, 0.04, true);
    for (const s of [-1, 1]) {
      const [a, c] = s > 0 ? [hw, R + 0.22] : [-R - 0.22, -hw];
      rel(b, F, a, c, fl, sp, D);
      if (P.q) rel(b, F, a - 0.06, c + 0.06, sp - 0.12, sp, D + 0.06);
    }
    ribbon(b, F, inner, arc(0, sp, R + 0.22, 0, Math.PI, n), 0, D, false);
    rel(b, F, -hw, hw, head, sp + 0.08, 0.2);
    if (P.q) {
      slab(b, F, [[-0.1, sp + R - 0.04], [0.1, sp + R - 0.04], [0.15, sp + R + 0.34], [-0.15, sp + R + 0.34]], 0, D + 0.06, true);
      const fr = R - 0.1;
      glass(-fr, fr, sp + 0.08, sp + fr, 0.06);
      b.paint(WHITE);
      const fan = arc(0, sp + 0.08, fr, 0, Math.PI, n, fr - 0.08);
      const h2 = n / 2;
      slab(b, F, [...fan.slice(0, h2 + 1), [fr, sp + fr]], 0.08, 0.08);
      slab(b, F, [...fan.slice(h2), [-fr, sp + fr]], 0.08, 0.08);
      if (P.q >= 2) for (const t of [0.63, 1.26, 1.88, 2.51]) b.beam(F.p(0, sp + 0.08, 0.1), F.p(Math.cos(t) * fr, sp + 0.08 + Math.sin(t) * (fr - 0.08), 0.1), 0.04);
    }
  } else {
    for (const s of [-1, 1]) rel(b, F, s > 0 ? hw : -hw - 0.28, s > 0 ? hw + 0.28 : -hw, fl, head + 0.1, 0.2);
    mid(b, F, hw + 0.28, head, head + 0.45, 0.22);
    mid(b, F, hw + 0.42, head + 0.45, head + 0.6, 0.4);
    slab(b, F, [[-hw - 0.42, head + 0.6], [hw + 0.42, head + 0.6], [0, head + 1.15]], 0, 0.4, true);
  }
  if (P.q) lantern(P, F, arched ? (F.e.tx < 0 ? 1.2 : -1.2) : 1.25, fl + 1.8);
}

const penOf = (k: MassSite): Pen => ({ b: k.m, q: k.lod >= 2 ? 0 : k.lod === 1 ? 1 : k.close ? 3 : 2 });

export default {
  id: 'osm:way/138062541',
  style(st) {
    st.win = { ...st.win, mode: MODE.none };
    st.pattern = 'none'; st.bays = undefined;
    st.ground = st.top = st.second = undefined;
    st.bands = false; st.cornice = 0; st.plinthH = 0; st.overhang = 0;
    st.feat = new Set(['no_cornice', 'no_sign', 'no_clutter', 'no_hvac']);
  },
  arrange,
  draw(k) { for (const f of built.get(k.model)?.draws ?? []) f(penOf(k), k); },
  collide(k) { for (const f of built.get(k.model)?.solids ?? []) f({ b: k.m, q: 1 }, k); },
} satisfies Site;
