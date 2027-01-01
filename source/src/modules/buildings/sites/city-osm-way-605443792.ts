
import { MODE, SURF, TRIM, at, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const NUM = '2109';
const DIGITS: Record<string, number[]> = {"0":[46,78,42,91,29,81,31,76,42,91,30,99,25,84,29,81,30,99,16,99,21,84,25,84,16,99,4,91,17,81,21,84,4,91,0,78,15,76,17,81,0,78,0,22,15,24,15,76,0,22,4,9,17,19,15,24,4,9,16,1,21,16,17,19,16,1,30,1,25,16,21,16,30,1,42,9,29,19,25,16,42,9,46,22,31,24,29,19,46,22,46,78,31,76,31,24],"1":[11,68,21,81,31,104,1,80,21,81,18,0,34,0,31,104],"2":[14,76,17,82,6,93,1,83,17,82,21,84,18,100,6,93,21,84,26,84,31,99,18,100,26,84,29,82,42,91,31,99,29,82,31,77,46,78,42,91,31,77,29,72,44,67,46,78,29,72,0,12,15,9,44,67,0,12,0,0,15,15,15,9,0,0,46,0,46,15,15,15],"9":[2,15,7,6,18,17,14,23,7,6,19,0,22,15,18,17,19,0,32,2,26,16,22,15,32,2,43,10,29,19,26,16,43,10,46,22,31,24,29,19,46,22,46,70,31,70,31,24,0,56,6,41,18,52,15,59,6,41,23,34,23,50,18,52,23,34,40,41,28,52,23,50,40,41,46,56,31,59,28,52,46,56,46,78,31,76,31,59,46,78,40,94,28,82,31,76,40,94,23,101,23,84,28,82,23,101,6,94,18,82,23,84,6,94,0,78,15,76,18,82,0,78,0,56,15,59,15,76]};

const pl = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const PANEL = pl(0xc2c8ca), WHITE = pl(0xe0e1dc), FRAME = pl(0x3a3833), POST = pl(0x34373a), RAKE = pl(0x3c4046);
const SOFFIT = pl(0x77765f), UNDER = pl(0x8d8c84), SLAB = pl(0xb3afa5, SURF.concrete), DECK = pl(0xa09e96);
const LEAF = pl(0x4d5154), PLATE = pl(0x26282a), AC = pl(0xcfd0cc), GRILLE = pl(0x8b8e8e), VENT = pl(0xc4c6c4);
let NW = 3.7;
const ND = 1.9, OUT = 0.35;
const OV = 1.0, OG = 1.4;
const GH = 1.35, SILL = 0.35, DROP = 0.55;

let m: MeshBuf, lod = 0, fine = false, E: Edge, Y = 0, H = 0, FH = 0, K: MassSite;
const use = (s: Surf, k = 1) => { m.paint(s); if (k !== 1) m.col = shade(s.c, k); };
const P = (s: number, y: number, o: number): P3 => at(E, s, Y + y, o);
const face = (a: number, b: number, y0: number, y1: number, o: number, y1b = y1, y0b = y0) => m.wall(E, a, b, Y + y0, Y + y1, a, y0, o, Y + y1b, Y + y0b);
const flat = (a: number, b: number, y: number, o0: number, o1: number, up = 1) => m.faceTo([P(a, y, o0), P(b, y, o0), P(b, y, o1), P(a, y, o1)], 0, up, 0);
const side = (s: number, y0: number, y1: number, o0: number, o1: number, g: number) => m.faceTo([P(s, y0, o0), P(s, y0, o1), P(s, y1, o1), P(s, y1, o0)], E.tx * g, 0, E.tz * g);
const FR = 1, TP = 2, BT = 4, LF = 8, RT = 16, BK = 32;
function bx(a: number, b: number, y0: number, y1: number, o0: number, o1: number, f = 31) {
  if (f & FR) face(a, b, y0, y1, o1);
  if (f & TP) flat(a, b, y1, o0, o1);
  if (f & BT) flat(a, b, y0, o0, o1, -1);
  if (f & LF) side(a, y0, y1, o0, o1, -1);
  if (f & RT) side(b, y0, y1, o0, o1, 1);
  if (f & BK) m.faceTo([P(a, y0, o0), P(b, y0, o0), P(b, y1, o0), P(a, y1, o0)], -E.nx, 0, -E.nz);
}
const isEnd = (w: Wall, ws: Wall[]) => w.e.len < Math.max(...ws.map((o) => o.e.len)) - 3;
const notchW = (ws: Wall[]) => Math.min(4.1, Math.max(3.6, ws.find((w) => isEnd(w, ws))!.e.len * 0.275));
const notch = (w: Wall, ws: Wall[]) => (isEnd(w, ws) ? notchW(ws) : ND);
const off = () => (lod === 2 ? 0.06 : 0.02);

function glass(a: number, n: number, bw: number, j0: number, j1: number, o: number, fill: Surf, h = GH, sill = SILL, cols = 1, top = j1 * FH) {
  const win: Win = { ...K.detail.style.win, mode: MODE.punched, floorH: FH, w: bw, h, sill, recess: 0.06, cols, rows: 2, trim: FRAME.c, trimBits: TRIM.spandrel, frame: FRAME.c, frameW: 0.06, band: 0, group: 1, accent: fill.c, uneven: 0, glass: 0x3a4448, lit: 0.5 };
  const id = K.kit.id(`os3|${bw}|${FH}|${h}|${sill}|${cols}|${fill.c}`, win);
  m.paint(fill, id, bw).wall(E, a, a + n * bw, Y + j0 * FH, Y + top, 0, j0 * FH, o);
}

function strip(c: number, n: number, bw: number, top: number, j0 = 0, fill = PANEL, h = GH, sill = SILL) {
  const a = c - (n * bw) / 2, b = c + (n * bw) / 2, o = off(), head = Math.min(top, 3 * FH);
  glass(a, n, bw, j0, 3, o, fill, h, sill, 1, head);
  if (top > head + 0.02 && lod < 2) { use(fill); face(a, b, head, top, o); }
  if (lod) return;
  use(FRAME);
  const f = fine ? FR | LF | RT : FR, g = fine ? FR | TP : FR;
  for (let i = 0; i <= n; i++) bx(a + i * bw - 0.045, a + i * bw + 0.045, j0 * FH, top, o, o + 0.05, f);
  for (let j = j0; j < 3; j++) for (const y of [j * FH + sill, j * FH + sill + h]) bx(a, b, y - 0.035, y + 0.035, o, o + 0.04, g);
  if (top > head + 0.1) bx(a, b, top - 0.07, top, o, o + 0.04, FR);
}

function cooler(c: number, y: number) {
  use(AC); bx(c - 0.3, c + 0.3, y, y + 0.38, 0.02, 0.32, FR | TP | LF | RT | (fine ? BT : 0));
  use(GRILLE); face(c - 0.25, c + 0.25, y + 0.06, y + 0.32, 0.33);
}

function railFront(a: number, b: number, y: number, o: number) {
  use(WHITE);
  if (lod === 2) { face(a, b, y - 0.15, y + 0.45, o); return; }
  bx(a, b, y + 0.94, y + 1.0, o - 0.05, o + 0.01, fine ? FR | TP | BK : FR);
  if (!lod) face(a, b, y - 0.12, y - 0.07, o);
  const n = Math.round((b - a) / (lod ? 0.6 : fine ? 0.15 : 0.2)), t = lod ? 0.05 : fine ? 0.018 : 0.024;
  for (let i = 0; i < n; i++) { const s = a + ((i + 0.5) / n) * (b - a); face(s - t, s + t, y - 0.2, y + 0.95, o); }
}
function railSide(s: number, o0: number, o1: number, y: number, g: number) {
  use(WHITE);
  if (lod === 2) { side(s, y - 0.15, y + 0.45, o0, o1, g); return; }
  side(s, y + 0.94, y + 1.0, o0, o1, g);
  if (!lod) { side(s, y - 0.12, y - 0.07, o0, o1, g); if (fine) flat(s - 0.03, s + 0.03, y + 1.0, o0, o1); }
  const n = Math.round((o1 - o0) / (lod ? 0.6 : fine ? 0.15 : 0.2)), t = lod ? 0.05 : fine ? 0.018 : 0.024;
  for (let i = 0; i < n; i++) { const o = o0 + ((i + 0.5) / n) * (o1 - o0); side(s, y - 0.2, y + 0.95, o - t, o + t, g); }
}

function corner(d: number, under: (s: number) => number) {
  const c0 = d > 0 ? 0 : E.len, S = (u: number) => c0 + d * u;
  const span = (u0: number, u1: number): [number, number] => (d > 0 ? [S(u0), S(u1)] : [S(u1), S(u0)]);
  const wall = K.detail.style.wall, [a, b] = span(0, NW), back = -ND, ceil = under(S(NW));
  use(wall); face(a, b, -1, under(a), back, under(b));
  use(SOFFIT); m.faceTo([P(a, under(a), back), P(b, under(b), back), P(b, under(b), 0), P(a, under(a), 0)], 0, -1, 0);
  use(wall, 0.95); side(S(NW), -1, ceil, back, 0, -d);

  const [w0, w1] = span(NW - 3.45, NW - 1.45);
  if (lod === 2) glass(w0, 1, 2, 0, 3, back + off(), PANEL, 1.4, 0.75, 2);
  else { use(PANEL); face(w0, w1, 0.1, 2 * FH + 2.1, back + off()); glass(w0 + 0.35, 1, 1.3, 0, 3, back + off() + 0.015, PANEL, 1.4, 0.65, 2); }

  const [r0, r1] = span(0, NW);
  for (let j = 1; j < 3; j++) {
    const y = j * FH + 0.1;
    if (lod < 2) {
      use(DECK); flat(r0, r1, y, back, OUT);
      use(UNDER); bx(r0, r1, y - 0.16, y, back, OUT, BT | FR | (d > 0 ? LF : RT));
    }
    railFront(r0, r1, y, OUT + 0.02);
    railSide(S(-0.02), back, OUT + 0.02, y, -d);
  }
  if (lod === 2) return;
  use(SLAB); bx(a, b, -0.8, 0.06, back, 0.1, FR | TP | (d > 0 ? LF : RT));

  const [p0, p1] = span(0.9, 1.02), pt = under(S(0.96));
  use(POST); bx(p0, p1, -0.5, pt, OUT - 0.14, OUT - 0.02, lod ? FR | (d > 0 ? LF : RT) : FR | LF | RT | BK);
  if (!lod) m.beam(P(S(0.96), pt - 1.0, OUT - 0.08), P(S(0.96), pt, OG - 0.15), 0.08);

  const [q0, q1] = span(NW - 1.2, NW - 0.3);
  for (let j = 0; j < 3; j++) {
    const y = j * FH + 0.1;
    if (j) {
      use(WHITE, 0.85); face(q0 - 0.06, q1 + 0.06, y, y + 2.08, back + 0.02);
      use(LEAF); face(q0, q1, y, y + 2.02, back + 0.035);
      if (fine) { use(FRAME); for (let i = 1; i < 6; i++) { const s = q0 + (0.9 * i) / 6; face(s - 0.012, s + 0.012, y + 1.0, y + 1.95, back + 0.05); } }
    }
    if (!lod) {
      use(FRAME);
      const g0 = w0 + 0.35, g1 = w1 - 0.35, f = j * FH;
      face(g0 - 0.04, g0 + 0.03, f + 0.1, f + 2.1, back + 0.05); face(g1 - 0.03, g1 + 0.04, f + 0.1, f + 2.1, back + 0.05);
      face(g0, g1, f + 2.02, f + 2.09, back + 0.05); face(g0, g1, f + 0.62, f + 0.68, back + 0.05);
      if (!j) { face(w0 - 0.04, w0 + 0.03, 0.1, 2 * FH + 2.1, back + 0.05); face(w1 - 0.03, w1 + 0.04, 0.1, 2 * FH + 2.1, back + 0.05); face(w0, w1, 2 * FH + 2.06, 2 * FH + 2.13, back + 0.05); }
    }
  }
}

function plate(c: number, y: number) {
  const h = 0.14, pitch = 0.175, hh = (pitch * NUM.length) / 2 + 0.03;
  use(PLATE); bx(c - 0.09, c + 0.09, y - hh, y + hh, 0, 0.03, fine ? FR | LF | RT : FR);
  use(WHITE);
  const u = h / 100;
  for (let i = 0; i < NUM.length; i++) {
    const q = DIGITS[NUM[i]] ?? [], a = c - 23 * u, b = y + ((NUM.length - 1) / 2 - i) * pitch - h / 2;
    const V = (j: number) => m.v(...P(a + q[j] * u, b + q[j + 1] * u, 0.042), E.nx, 0, E.nz, 0, 0);
    for (let j = 0; j < q.length; j += 8) m.q(V(j), V(j + 2), V(j + 4), V(j + 6));
  }
}

function stoop(door: Door) {
  const y = door.ground + door.rise - Y, g = door.ground - Y, hw = 1.35, a = door.s - hw, b = door.s + hw;
  const land = 1.3, n = Math.max(1, Math.round(door.rise / 0.16)), tr = 0.32, end = land + (n - 1) * tr;
  if (K.col) {
    m.ebox(E, a, b, Y + g - 0.6, Y + y, 0, land);
    for (let i = 1; i < n; i++) m.ebox(E, a, b, Y + g - 0.6, Y + y - (door.rise * i) / n, land + (i - 1) * tr, land + i * tr);
    return;
  }
  if (lod === 2) return;
  use(SLAB);
  bx(a, b, g - 0.6, y, 0, land, FR | TP | LF | RT);
  for (let i = 1; i < n; i++) bx(a, b, g - 0.6, y - (door.rise * i) / n, land + (i - 1) * tr, land + i * tr, FR | TP | LF | RT);
  use(WHITE);
  for (const [s, dir] of [[a + 0.06, -1], [b - 0.06, 1]] as const) {
    const top = (o: number) => (o <= land ? y : y - (door.rise * (o - land)) / Math.max(0.01, end - land)) + 0.95;
    const band = (o0: number, o1: number, dy: number, t: number) => {
      const q = [P(s, top(o0) + dy - t, o0), P(s, top(o1) + dy - t, o1), P(s, top(o1) + dy, o1), P(s, top(o0) + dy, o0)];
      m.faceTo(q, E.tx * dir, 0, E.tz * dir);
      if (!lod) m.faceTo(q, -E.tx * dir, 0, -E.tz * dir);
    };
    band(0.05, land, 0, 0.06);
    if (n > 1) band(land, end, 0, 0.06);
    if (lod) continue;
    band(0.05, land, -0.8, 0.04);
    if (fine) flat(s - 0.03, s + 0.03, y + 0.95, 0.05, land);
    const k = Math.round(end / (fine ? 0.16 : 0.28));
    for (let i = 0; i <= k; i++) {
      const o = 0.08 + ((end - 0.12) * i) / k, t = i === 0 || i === k ? 0.03 : 0.016;
      const lo = o <= land ? y + 0.12 : top(o) - 1.05;
      side(s, lo, top(o), o - t, o + t, dir); side(s, lo, top(o), o - t, o + t, -dir);
    }
  }
}

function longSide(door: Door | undefined, ceil: number, seed: number) {
  const c = door ? door.s : E.len / 2, bw = 1.4, gap = 1.7, mid = gap + 1.5 * bw;
  strip(c - mid, 3, bw, ceil); strip(c + mid, 3, bw, ceil);
  strip(c, 1, 1.1, ceil, 1, WHITE, 1.5, 0.6);
  if (lod === 2) return;
  if (door) {
    stoop(door);
    const y = door.ground + door.rise - Y, head = y + door.h;
    if (!lod) {
      use(WHITE);
      bx(door.s - 0.6, door.s - 0.52, y, FH + 0.6, 0, 0.08, FR | LF | RT); bx(door.s + 0.52, door.s + 0.6, y, FH + 0.6, 0, 0.08, FR | LF | RT);
      face(door.s - 0.55, door.s + 0.55, head, FH + 0.6, 0.075);
    }
  }
  if (lod) return;
  for (const [j, d] of [[0, -1], [1, -1], [2, -1], [0, 1], [2, 1]]) cooler(c + (seed % 2 ? -d : d) * (gap + bw / 2), j * FH + SILL + 0.04);
  use(K.detail.style.wall, 0.85);
  for (const s of [ND + 0.15, E.len - ND - 0.15]) bx(s - 0.05, s + 0.05, 0, ceil, 0, 0.09, FR | LF | RT);
}

interface Roof { rise: number; pitch: number; ceil: number; mid: number }
function roofOf(k: MassSite): Roof {
  const R = k.detail.roof, ws = k.detail.walls, half = ws.find((w) => isEnd(w, ws))!.e.len / 2, rise = R.top - R.eave, pitch = rise / half;
  return { rise, pitch, ceil: H - DROP, mid: H - DROP + NW * pitch };
}

function endSide(r: Roof) {
  const L = E.len, c = L / 2, pitch = r.rise / c, wall = K.detail.style.wall;
  const roofY = (s: number) => H + (c - Math.abs(s - c)) * pitch;
  const under = (s: number) => r.ceil + Math.max(0, Math.min(NW, c - Math.abs(s - c))) * pitch;
  const kink = NW;
  use(wall);
  face(NW, c, H - 0.02, under(NW) + 0.05, 0, under(c) + 0.05); face(c, L - NW, H - 0.02, under(c) + 0.05, 0, under(L - NW) + 0.05);
  const ew = Math.round(L * 1.6) / 20;
  for (const d of [-1, 1]) strip(c + d * (ew / 2 + 0.2), 1, ew, r.mid, 0, PANEL, 1.45, 0.55);
  if (!lod) plate(c, FH + 1.1);
  corner(1, under); corner(-1, under);

  const low = [-OV, 0, kink, c, L - kink, L, L + OV];
  for (let i = 0; i + 1 < low.length; i++) {
    const a = low[i], b = low[i + 1], ya = under(a), yb = under(b), ta = roofY(a), tb = roofY(b);
    use(wall); face(a, b, ya, ta, OG, tb, yb);
    if (lod < 2) { use(RAKE); face(a, b, ta - 0.22, ta + 0.03, OG + 0.03, tb + 0.03, tb - 0.22); }
    use(SOFFIT); m.faceTo([P(a, ya, 0), P(b, yb, 0), P(b, yb, OG), P(a, ya, OG)], 0, -1, 0);
  }
  if (lod === 2) {
    use(K.detail.style.roof);
    for (const [a, b] of [[-OV, c], [c, L + OV]]) m.faceTo([P(a, roofY(a), -0.05), P(b, roofY(b), -0.05), P(b, roofY(b), OG), P(a, roofY(a), OG)], 0, 1, 0);
  }
  if (lod < 2) {
    use(pl(shade(wall.c, 0.6), SURF.louver));
    face(c - 0.3, c + 0.3, H + r.rise - 1.25, H + r.rise - 0.35, OG + 0.02);
  }
}

function eave(r: Roof) {
  const a = -OG, b = E.len + OG, top = H - OV * r.pitch, low = r.ceil;
  use(RAKE); face(a, b, low, top + 0.02, OV);
  if (lod === 2) { use(K.detail.style.roof); m.faceTo([P(0, H, -0.05), P(E.len, H, -0.05), P(E.len, top, OV), P(0, top, OV)], 0, 1, 0); return; }
  use(SOFFIT); m.faceTo([P(0, r.ceil, 0), P(E.len, r.ceil, 0), P(E.len, low, OV), P(0, low, OV)], 0, -1, 0);
}

function overhangs(ws: Wall[], y: number, rise: number) {
  const half = ws.find((w) => isEnd(w, ws))!.e.len / 2, out: { q: P3[]; rake: boolean; inner: boolean }[] = [];
  for (const w of ws) {
    const e = w.e, end = isEnd(w, ws), c = e.len / 2, k = rise / (end ? c : half);
    const add = (a: number, b: number, ya: number, yb: number, drop: number, o: number) => {
      const i = (drop / o) * 0.06 - 0.004;
      out.push({ q: [at(e, a, ya + i, -0.06), at(e, b, yb + i, -0.06), at(e, b, yb - drop, o), at(e, a, ya - drop, o)], rake: end, inner: true });
    };
    if (end) { add(-OV, c, y - OV * k, y + rise, 0, OG); add(c, e.len + OV, y + rise, y - OV * k, 0, OG); }
    else add(0, e.len, y, y, OV * k, OV);
  }
  return out;
}

function vents() {
  if (lod === 2) return;
  const R = K.detail.roof, ws = K.detail.walls, w = ws.find((q) => !isEnd(q, ws))!, e = w.e, half = ws.find((q) => isEnd(q, ws))!.e.len / 2;
  use(VENT);
  const vent = (s: number, o: number, size: number, h: number) => {
    const [x, z] = pt2(e, s, o), y = R.heightAt(x, z);
    m.box(x, y - 0.15, z, size, h + 0.15, size, e.tx, e.tz);
  };
  for (const t of [0.27, 0.73]) {
    const s = e.len * t;
    vent(s, -half + 0.8, 0.6, 0.55); vent(s + 0.8, -half - 0.8, 0.55, 0.5);
    if (lod) continue;
    vent(s - 0.7, -half - 1.3, 0.5, 0.45); vent(s, -half * 0.45, 0.4, 0.3); vent(s, -half * 1.55, 0.4, 0.3);
  }
}

function begin(k: MassSite) {
  K = k; m = k.m; lod = k.lod; fine = k.close; Y = k.mass.y0; H = k.mass.y1 - Y;
  FH = Math.round(((H - DROP + 0.2) / 3) * 20) / 20; NW = notchW(k.detail.walls);
}

export default {
  id: 'osm:way/605443792',
  style(st) { st.plinthH = 0; st.cornice = 0; st.bands = false; st.feat = new Set(['no_clutter', 'no_porch', 'no_sign']); },
  arrange(city, model, reg) {
    const d = model.detail![0], q = model.masses[0];
    if (d.walls.length !== 4) return;
    D.prepare(city, model, reg, { doors: 'all', noSteps: 'all', noLamp: 'all', noSign: true });
    d.roof = { ...d.roof, eaves: overhangs(d.walls, q.y1, d.roof.top - d.roof.eave), walls: [] };
    for (const w of d.walls) {
      const n = notch(w, d.walls);
      const fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
      for (const [s0, s1] of [[0, n], [w.e.len - n, w.e.len]]) {
        fit.cuts.push({ s0, s1, y0: -1e4, y1: q.y1 + 0.01 });
        fit.portals.push({ s0, s1, top: q.y1, arch: false, trim: false, vault: 0 });
      }
    }
  },
  draw(k) {
    const ws = k.detail.walls;
    if (k.index !== 0 || ws.length !== 4) return;
    begin(k);
    const r = roofOf(k);
    ws.forEach((w, i) => {
      E = w.e;
      if (isEnd(w, ws)) endSide(r);
      else { longSide(k.doors.find((o) => o.wall === w), r.ceil, i); eave(r); }
    });
    vents();
  },
  collide(k) {
    const ws = k.detail.walls;
    if (k.index !== 0 || ws.length !== 4) return;
    begin(k);
    const q = k.mass;
    for (const o of k.doors) { E = o.wall.e; stoop(o); }
    for (const w of ws) if (isEnd(w, ws)) for (const [a, b, s] of [[0, NW, NW], [w.e.len - NW, w.e.len, w.e.len - NW - 0.2]]) {
      k.m.ebox(w.e, a, b, q.foot - 1.5, q.y1, -ND - 0.2, -ND);
      k.m.ebox(w.e, s, s + 0.2, q.foot - 1.5, q.y1, -ND, 0);
      k.m.ebox(w.e, a, b, q.y0 - 1, q.y0 + 0.06, -ND, 0);
    }
  },
} satisfies Site;
