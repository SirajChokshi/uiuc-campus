
import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const SW: XZ = [-1576.1, -1542.2], SE: XZ = [-1548.6, -1542.0], NE: XZ = [-1548.3, -1571.9], NW: XZ = [-1575.9, -1572.1];
const SIDES = [edgeAB(SW, SE), edgeAB(SE, NE), edgeAB(NE, NW), edgeAB(NW, SW)];
const [S, E, N, W] = SIDES;
const WINS: [number, number, number, number, number, number][] = [[0,5.0,7.4,5,2.3,2.5],[0,5.0,7.4,5,6.6,2.4],[0,22.5,7.4,5,2.3,2.5],[0,22.5,7.4,5,6.6,2.4],[1,5.73,7.4,5,3.0,1.8],[1,5.73,7.4,5,7.2,1.8],[1,24.18,7.4,5,3.0,1.8],[1,24.18,7.4,5,7.2,1.8],[3,5.73,7.4,5,3.0,1.8],[3,5.73,7.4,5,7.2,1.8],[3,24.18,7.4,5,3.0,1.8],[3,24.18,7.4,5,7.2,1.8],[2,5.6,7.4,5,3.0,1.8],[2,5.6,7.4,5,7.2,1.8],[2,22.0,7.4,5,3.0,1.8],[2,22.0,7.4,5,7.2,1.8],[2,13.8,3.0,2,7.2,1.8]];

const ROOF: Surf = { s: SURF.shingle, c: 0x68845f };
const DECK: Surf = { s: SURF.membrane, c: 0x5d6a5c };
const STONE: Surf = { s: SURF.dressed, c: 0xd3c7aa };
const RUBBLE: Surf = { s: SURF.stone, c: 0xa89b80 };
const CREAM: Surf = { s: SURF.stucco, c: 0xd9c27c };
const RED: Surf = { s: SURF.plain, c: 0x8e3a2a };
const TRIM: Surf = { s: SURF.plain, c: 0xd8ccb2 };
const SOFFIT: Surf = { s: SURF.plain, c: 0x8a6a54 };
const OAK: Surf = { s: SURF.plain, c: 0xa88a70 };
const DARK: Surf = { s: SURF.plain, c: 0x2e3438 };
const CONC: Surf = { s: SURF.concrete, c: 0xb8b2a6 };
const dim = (p: Surf, f: number): Surf => ({ s: p.s, c: shade(p.c, f) });

const EAVE = 0.9, RUN = 8.6, RISE = 5.8, PITCH = RISE / RUN, DROP = -0.25;
const NOTCH = 3.5, DEEP = 2.6, BAY = 3.6, OUT = 1.1;
const FRAME = 0xd9cdb4;

const flat = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, sg: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * sg, 0, e.tz * sg);
const slab = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const face = (k: MassSite, e: Edge, p: [number, number][], o: number) => k.m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);

function pane(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, cols: number, rows: number, o: number, frame = FRAME) {
  const w = Math.round((b - a) * 10) / 10, h = Math.round((y1 - y0) * 10) / 10;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.1, cols, rows, trim: frame, trimBits: 0, frame, frameW: 0.07, band: 0, glass: 0x3c454c, group: 1, shutter: 0, uneven: 0, lift: 0.2 };
  k.m.paint({ s: SURF.plain, c: frame }, k.kit.id(`greg|${w}|${h}|${cols}|${rows}|${frame}`, win), b - a).wall(e, a, b, y0, y1, 0, 0, o);
}

function strip(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, d: number) {
  if (k.lod) flat(k, e, a, b, y0, y1, o + 0.06);
  else if (o === 0) k.m.relief(e, a, b, y0, y1, d, d < 0.1);
  else k.m.ebox(e, a, b, y0, y1, o - 0.02, o + d);
}

function ring(k: MassSite, e: Edge, c: number, y: number, r0: number, r1: number, o: number, n: number, a0 = 0, a1 = Math.PI) {
  const P = (r: number, t: number): [number, number] => [c + r * Math.cos(t), y + r * Math.sin(t)];
  for (let i = 0; i < n; i++) {
    const t0 = a0 + ((a1 - a0) * i) / n, t1 = a0 + ((a1 - a0) * (i + 1)) / n;
    face(k, e, r0 > 0 ? [P(r0, t0), P(r1, t0), P(r1, t1), P(r0, t1)] : [[c, y], P(r1, t0), P(r1, t1)], o);
  }
}

function gable(k: MassSite, e: Edge, c: number, g: number, y: number, rise: number, o: number, back: number, fan: boolean) {
  const m = k.m, lip = k.lod === 2 ? 0 : 0.35, p = rise / g, G = g + lip;
  m.paint(ROOF);
  for (const sg of [-1, 1]) {
    const lo = y - lip * p;
    m.faceTo([at(e, c + sg * G, lo, o + lip), at(e, c + sg * G, lo, o - back), at(e, c, y + rise, o - back), at(e, c, y + rise, o + lip)], e.tx * sg, 1, e.tz * sg);
  }
  m.paint(CREAM); face(k, e, [[c - g, y], [c + g, y], [c, y + rise]], o);
  if (k.lod === 2) return;
  m.paint(RED);
  const t = g > 2.5 ? 0.42 : 0.26;
  for (const sg of [-1, 1]) {
    face(k, e, [[c + sg * G, y - lip * p - t * 0.5], [c, y + rise - t * 0.5], [c, y + rise + 0.04], [c + sg * G, y - lip * p + 0.04]], o + lip + 0.01);
    face(k, e, [[c + sg * g, y], [c + sg * (g - t * 1.3), y], [c, y + rise - t * 1.3 * p], [c, y + rise]], o + 0.03);
    if (!k.lod) m.faceTo([at(e, c + sg * G, y - lip * p - t * 0.5, o + lip), at(e, c + sg * G, y - lip * p - t * 0.5, o), at(e, c, y + rise - t * 0.5, o), at(e, c, y + rise - t * 0.5, o + lip)], 0, -1, 0);
  }
  strip(k, e, c - g, c + g, y - t * 0.6, y + t * 0.4, o, 0.3);
  if (!k.lod) { m.paint(TRIM); flat(k, e, c - g, c + g, y - t * 0.9, y - t * 0.6, o + 0.2); }
  if (fan) {
    const r = g * 0.27, n = k.lod ? 5 : 10;
    m.paint(TRIM); ring(k, e, c, y + t * 0.5, r, r + 0.2, o + 0.04, n);
    m.paint(DARK); ring(k, e, c, y + t * 0.5, 0, r, o + 0.05, n);
    if (!k.lod) { m.paint(TRIM); flat(k, e, c - 0.04, c + 0.04, y + t * 0.5, y + t * 0.5 + r, o + 0.07); }
  }
}

function dormer(k: MassSite, e: Edge, c: number, y: number) {
  const m = k.m, g = 1.9, set = 1.1, foot = y + set * PITCH - 0.2, top = y + 2.3, back = 4.6;
  if (k.lod === 2) {
    m.paint(CREAM); face(k, e, [[c - g, top - 1], [c + g, top - 1], [c, top + 1.7]], -set);
    m.paint(ROOF);
    for (const sg of [-1, 1]) m.faceTo([at(e, c + sg * g, top - 1, -set), at(e, c, top + 1.7, -set - back), at(e, c, top + 1.7, -set)], e.tx * sg, 1, e.tz * sg);
    return;
  }
  m.paint(TRIM);
  flat(k, e, c - g, c + g, foot, top, -set);
  for (const sg of [-1, 1]) cheek(k, e, c + sg * g, foot, top, -set - back, -set, sg);
  pane(k, e, c - g + 0.3, c + g - 0.3, top - 1.25, top - 0.3, 2, 1, -set + 0.04);
  if (!k.lod) { m.paint(TRIM); flat(k, e, c - 0.1, c + 0.1, top - 1.25, top - 0.3, -set + 0.07); }
  gable(k, e, c, g, top, 1.75, -set, back, false);
}

function eave(k: MassSite, e: Edge, a: number, b: number, y: number, o = 0, brick?: Surf) {
  const m = k.m;
  m.paint(RED); flat(k, e, a, b, y + DROP - 0.22, y + DROP + 0.03, o + EAVE);
  m.paint(SOFFIT); slab(k, e, a, b, y + DROP - 0.22, o, o + EAVE, -1);
  if (brick) { m.paint(dim(brick, 0.82)); strip(k, e, a + (a < 0 ? EAVE : 0), b - (b > e.len ? EAVE : 0), y - 0.85, y + DROP - 0.2, o, 0.08); }
}

function roof(k: MassSite, y: number, brick: Surf) {
  const m = k.m;
  SIDES.forEach((e, i) => {
    const L = e.len, c = L / 2;
    const P = (s: number, d: number): P3 => at(e, s, y + (d < 0 ? (DROP * -d) / EAVE : d * PITCH), -d);
    const F = (p: P3[]) => m.faceTo(p, e.nx, 1.4, e.nz);
    m.paint(ROOF);
    if (k.lod === 2) { F([P(-EAVE, -EAVE), P(L + EAVE, -EAVE), P(L - RUN, RUN), P(RUN, RUN)]); if (i % 2) gable(k, e, c, NOTCH + 0.15, y + 0.1, 4.1, -DEEP + 0.1, 6.5, true); return; }
    if (i % 2 === 0) {
      F([P(-EAVE, -EAVE), P(L + EAVE, -EAVE), P(L, 0), P(0, 0)]);
      F([P(0, 0), P(L, 0), P(L - RUN, RUN), P(RUN, RUN)]);
      eave(k, e, -EAVE, L + EAVE, y, 0, brick);
    } else {
      const a = c - NOTCH, b = c + NOTCH;
      F([P(-EAVE, -EAVE), P(a, -EAVE), P(a, 0), P(0, 0)]);
      F([P(b, -EAVE), P(L + EAVE, -EAVE), P(L, 0), P(b, 0)]);
      F([P(0, 0), P(a, 0), P(a, DEEP), P(DEEP, DEEP)]);
      F([P(b, 0), P(L, 0), P(L - DEEP, DEEP), P(b, DEEP)]);
      F([P(DEEP, DEEP), P(L - DEEP, DEEP), P(L - RUN, RUN), P(RUN, RUN)]);
      m.paint(brick);
      for (const [s, sg] of [[a, 1], [b, -1]]) m.faceTo([at(e, s, y, 0), at(e, s, y, -DEEP), at(e, s, y + DEEP * PITCH, -DEEP)], e.tx * sg, 0, e.tz * sg);
      eave(k, e, -EAVE, a, y, 0, brick); eave(k, e, b, L + EAVE, y, 0, brick);
      m.paint(RED);
      for (const [s, sg] of [[a, 1], [b, -1]]) m.faceTo([at(e, s, y + DROP - 0.22, 0), at(e, s, y + DROP - 0.22, EAVE), at(e, s, y + DROP, EAVE), at(e, s, y, 0)], e.tx * sg, 0, e.tz * sg);
      gable(k, e, c, NOTCH + 0.15, y + 0.1, 4.1, -DEEP + 0.1, 6.5, true);
      m.paint(brick); flat(k, e, a, b, y - 0.1, y + 0.1, -DEEP + 0.1);
    }
  });
  m.paint(DECK).faceTo(SIDES.map((e) => at(e, RUN, y + RISE, -RUN)), 0, 1, 0);
  for (const e of SIDES) {
    if (k.lod === 2 && e !== S) continue;
    const c = e.len / 2, off = e === N ? 6.4 : e === S ? 7.6 : 8.6;
    dormer(k, e, c - off, y); dormer(k, e, c + off, y);
  }
  for (const du of [-3.7, 3.7]) for (const dv of [-4.6, 4.6]) {
    const [x, z] = pt2(S, S.len / 2 + du, -(E.len / 2 + dv));
    m.paint(brick).box(x, y + RISE - 0.3, z, 2.2, 1.4, 1.2, S.tx, S.tz);
    if (k.lod < 2) m.paint(dim(brick, 0.85)).box(x, y + RISE + 0.85, z, 2.4, 0.3, 1.4, S.tx, S.tz, 0);
    if (!k.lod) m.paint(DARK).box(x, y + RISE + 1.15, z, 1.7, 0.03, 0.7, S.tx, S.tz);
  }
}

function doorOn(k: MassSite, e: Edge): { d: Door; s: number } | undefined {
  const d = k.doors.find((q) => q.wall.e.nx * e.nx + q.wall.e.nz * e.nz > 0.9);
  if (!d) return;
  const q = pt2(d.wall.e, d.s);
  return { d, s: (q[0] - e.a[0]) * e.tx + (q[1] - e.a[1]) * e.tz };
}

function courses(k: MassSite, e: Edge, a: number, b: number, o = 0) {
  const y = k.model.base;
  if (k.lod === 2) return;
  k.m.paint(STONE);
  strip(k, e, a, b, y + 5.75, y + 6.0, o, 0.1);
  if (k.lod < 2) strip(k, e, a, b, y + 1.3, y + 1.5, o, 0.1);
}

function dress(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, base = k.model.base;
  for (const [i, c, w, n, lo, h] of WINS) {
    const e = SIDES[i], a = c - w / 2, b = c + w / 2, y0 = base + lo, y1 = y0 + h - 0.06;
    m.paint(STONE);
    strip(k, e, a - 0.15, b + 0.15, y0 - 0.18, y0, 0, 0.14);
    strip(k, e, a - 0.15, b + 0.15, y1, y1 + 0.3, 0, 0.07);
    if (!k.lod) {
      m.paint(TRIM);
      for (let j = 1; j < n; j++) { const x = a + (w * j) / n; m.ebox(e, x - 0.11, x + 0.11, y0, y1, -0.24, -0.04, 3); }
    }
    if (lo < 4) {
      const cnt = n > 2 ? 3 : 1;
      for (let j = 0; j < cnt; j++) {
        const x = a + (w * (j + 0.5)) / cnt;
        m.paint(DARK); flat(k, e, x - 0.65, x + 0.65, base + 0.35, base + 1.1, 0.04);
        if (!k.lod) { m.paint(TRIM); flat(k, e, x - 0.04, x + 0.04, base + 0.35, base + 1.1, 0.06); flat(k, e, x - 0.72, x + 0.72, base + 1.1, base + 1.18, 0.06); }
      }
    }
  }
}

const ARCH = 2.3, SPRING = 3.2, CAP = 6.25;

function entrance(k: MassSite, y: number, brick: Surf) {
  const q = doorOn(k, S);
  if (!q) return;
  const { d, s: c } = q, m = k.m, base = k.model.base, foot = d.ground + d.rise, sp = base + SPRING, cap = base + CAP;
  const a = c - BAY, b = c + BAY, l = c - ARCH, r = c + ARCH;
  if (k.col) { m.ebox(S, a, l, base - 0.5, cap, 0, OUT); m.ebox(S, r, b, base - 0.5, cap, 0, OUT); return; }
  if (k.lod === 2) {
    m.paint(RUBBLE).ebox(S, a, b, base - 0.6, cap, 0, OUT, 3);
    m.paint(brick).ebox(S, a, b, cap, y, 0, OUT, 3);
    m.paint(DARK); face(k, S, [[l, foot], [r, foot], [r, sp + 1], [c, sp + ARCH], [l, sp + 1]], OUT + 0.05);
    flat(k, S, c - 1.8, c + 1.8, base + 6.6, base + 8.9, OUT + 0.05);
    gable(k, S, c, BAY + 0.4, y, 4.0, OUT, 7.5, true);
    return;
  }
  const n = k.lod ? 8 : 14;
  m.paint(RUBBLE);
  flat(k, S, a, l, base - 0.6, cap, OUT); flat(k, S, r, b, base - 0.6, cap, OUT);
  for (let i = 0; i < n; i++) {
    const t0 = (Math.PI * i) / n, t1 = (Math.PI * (i + 1)) / n;
    const s0 = c + ARCH * Math.cos(t1), s1 = c + ARCH * Math.cos(t0), h0 = sp + ARCH * Math.sin(t1), h1 = sp + ARCH * Math.sin(t0);
    m.wall(S, s0, s1, h0, cap, s0, h0, OUT, cap, h1);
  }
  cheek(k, S, a, base - 0.6, cap, 0, OUT, -1); cheek(k, S, b, base - 0.6, cap, 0, OUT, 1);
  m.paint(brick);
  flat(k, S, a, b, cap, y, OUT);
  cheek(k, S, a, cap, y, 0, OUT, -1); cheek(k, S, b, cap, y, 0, OUT, 1);
  m.paint(dim(RUBBLE, 0.8));
  cheek(k, S, l, base - 0.6, sp, 0, OUT, 1); cheek(k, S, r, base - 0.6, sp, 0, OUT, -1);
  for (let i = 0; i < n; i++) {
    const t0 = (Math.PI * i) / n, t1 = (Math.PI * (i + 1)) / n, tm = (t0 + t1) / 2;
    const A = (t: number, o: number) => at(S, c + ARCH * Math.cos(t), sp + ARCH * Math.sin(t), o);
    m.faceTo([A(t0, 0), A(t1, 0), A(t1, OUT), A(t0, OUT)], -S.tx * Math.cos(tm), -Math.sin(tm), -S.tz * Math.cos(tm));
  }
  const hw = d.w / 2, head = foot + d.h;
  m.paint(OAK);
  flat(k, S, l, c - hw, foot - 0.3, sp, 0.04); flat(k, S, c + hw, r, foot - 0.3, sp, 0.04); flat(k, S, c - hw, c + hw, head, sp, 0.04);
  m.paint(DARK); ring(k, S, c, sp, 0, ARCH, 0.04, n);
  m.paint(CONC); slab(k, S, l, r, foot + 0.02, 0, OUT + 0.6, 1);
  gable(k, S, c, BAY + 0.4, y + 0.05, 4.0, OUT, 7.5, true);
  m.paint(brick); flat(k, S, a, b, y - 0.1, y + 0.05, OUT);
  for (const sg of [-1, 1]) {
    const x0 = sg < 0 ? l + 0.25 : c + hw + 0.25, x1 = sg < 0 ? c - hw - 0.25 : r - 0.25;
    pane(k, S, x0, x1, foot + 1.0, head - 0.1, 1, 1, 0.07, OAK.c);
    if (!k.lod) { m.paint(RED); flat(k, S, x0 + 0.1, x1 - 0.1, foot + 0.25, foot + 0.8, 0.06); }
  }
  pane(k, S, c - hw, c + hw, head + 0.1, sp, 2, 1, 0.07, OAK.c);
  m.paint(OAK);
  flat(k, S, l, r, sp - 0.06, sp + 0.1, 0.1);
  for (const x of [-hw, 0, hw]) flat(k, S, c + x - 0.07, c + x + 0.07, sp, sp + Math.sqrt(ARCH * ARCH - x * x), 0.1);
  const bar = 1.0, half = Math.sqrt(ARCH * ARCH - bar * bar);
  flat(k, S, c - half, c + half, sp + bar, sp + bar + 0.1, 0.1);
  m.paint(dim(RUBBLE, 1.12)); ring(k, S, c, sp, ARCH, ARCH + 0.6, OUT + 0.04, n);
  if (!k.lod) {
    m.paint(dim(RUBBLE, 0.7));
    for (let i = 1; i < n; i++) { const t = (Math.PI * i) / n; ring(k, S, c, sp, ARCH, ARCH + 0.6, OUT + 0.05, 1, t - 0.008, t + 0.008); }
  }
  m.paint(STONE);
  strip(k, S, a - 0.1, b + 0.1, cap - 0.1, cap + 0.15, OUT, 0.14);
  if (!k.lod) for (const [x, sg] of [[a, -1], [b, 1]]) m.ebox(S, Math.min(x, x + sg * 0.14), Math.max(x, x + sg * 0.14), cap - 0.1, cap + 0.15, 0, OUT);
  pair(k, S, c, OUT, 6.45);
  m.paint(dim(brick, 0.78)); ring(k, S, c, base + 6.9, 2.75, 3.0, OUT + 0.03, k.lod ? 4 : 8, Math.PI * 0.3, Math.PI * 0.7);
  m.paint(RED); strip(k, S, a - 0.35, b + 0.35, y - 0.45, y - 0.1, OUT, 0.4);
  if (!k.lod) {
    m.paint(TRIM);
    for (let x = a + 0.3; x < b; x += 0.75) m.ebox(S, x - 0.08, x + 0.08, y - 0.75, y - 0.45, OUT, OUT + 0.25, 2);
  }
}

function pair(k: MassSite, e: Edge, c: number, o: number, sill = 6.6) {
  const y0 = k.model.base + sill, y1 = y0 + 2.3;
  k.m.paint(STONE); strip(k, e, c - 1.95, c + 1.95, y1, y1 + 0.28, o, 0.08);
  for (const sg of [-1, 1]) {
    const x = c + sg * 1.1;
    pane(k, e, x - 0.65, x + 0.65, y0, y1, 1, 2, o + 0.04);
    k.m.paint(STONE);
    if (sill > 6.5) strip(k, e, x - 0.8, x + 0.8, y0 - 0.18, y0, o, 0.14);
  }
}

function sideBay(k: MassSite, e: Edge, brick: Surf) {
  const m = k.m, c = e.len / 2, a = c - NOTCH, b = c + NOTCH, base = k.model.base, o = -DEEP;
  const q = doorOn(k, e);
  const foot = q ? q.d.ground + q.d.rise : base;
  if (k.col) { for (const sg of [-1, 1]) m.ebox(e, c + sg * 1.6 - 0.1, c + sg * 1.6 + 0.1, foot, base + 4, -0.5, -0.3); return; }
  if (k.lod === 2) { m.paint(DARK); flat(k, e, c - 1.8, c + 1.8, base + 6.6, base + 8.9, o + 0.05); return; }
  m.paint(brick);
  cheek(k, e, a + 0.02, base - 0.6, k.mass.y1, o, 0, 1); cheek(k, e, b - 0.02, base - 0.6, k.mass.y1, o, 0, -1);
  pair(k, e, c, o);
  const hi = base + 5.0, lo = base + 4.1, out = 0.3;
  m.paint({ s: SURF.shingle, c: 0x8d9488 }).faceTo([at(e, a, lo, out), at(e, b, lo, out), at(e, b, hi, o), at(e, a, hi, o)], e.nx, 2, e.nz);
  m.paint(TRIM); flat(k, e, a, b, lo - 0.25, lo, out);
  m.paint(SOFFIT); slab(k, e, a, b, lo - 0.25, o, out, -1);
  m.paint(TRIM);
  for (const [x, sg] of [[a, -1], [b, 1]]) m.faceTo([at(e, x, lo - 0.25, 0), at(e, x, lo - 0.25, out), at(e, x, lo, out), at(e, x, lo + ((hi - lo) * out) / (out - o), 0)], e.tx * sg, 0, e.tz * sg);
  for (const sg of [-1, 1]) { const [x, z] = pt2(e, c + sg * 1.6, -0.4); m.box(x, foot - 0.3, z, 0.2, lo - 0.25 - foot + 0.3, 0.2, e.tx, e.tz, 3); }
  m.paint(CONC); slab(k, e, a, b, foot + 0.02, o, 0.2, 1);
  m.paint(STONE); strip(k, e, a, b, base + 5.75, base + 6.0, o, 0.1);
  if (q) {
    const hw = q.d.w / 2, head = foot + q.d.h;
    for (const sg of [-1, 1]) pane(k, e, c + sg * (hw + 0.75) - 0.5, c + sg * (hw + 0.75) + 0.5, foot + 0.8, head, 1, 1, o + 0.04);
    pane(k, e, c - hw, c + hw, head + 0.15, head + 0.75, 2, 1, o + 0.04);
    m.paint(STONE); strip(k, e, c - hw - 1.4, c + hw + 1.4, head + 0.75, head + 1.0, o, 0.08);
  }
}

function draw(k: MassSite) {
  const y = k.mass.y1, brick = k.detail.style.wall;
  roof(k, y, brick);
  entrance(k, y, brick);
  sideBay(k, E, brick); sideBay(k, W, brick);
  for (const e of [E, W]) { courses(k, e, 0, e.len / 2 - NOTCH); courses(k, e, e.len / 2 + NOTCH, e.len); }
  courses(k, N, 0, N.len);
  const c = doorOn(k, S)?.s ?? S.len / 2;
  courses(k, S, 0, c - BAY); courses(k, S, c + BAY, S.len);
  dress(k);
}

function collide(k: MassSite) {
  entrance(k, k.mass.y1, k.detail.style.wall);
  sideBay(k, E, k.detail.style.wall); sideBay(k, W, k.detail.style.wall);
}

export default {
  id: 'osm:way/245487808',
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', cornice: true, bands: true });
    for (const d of model.detail!) d.roof = { ...d.roof, faces: [], walls: [], flat: [], ridges: [], eaves: [] };
  },
  draw,
  collide,
} satisfies Site;
