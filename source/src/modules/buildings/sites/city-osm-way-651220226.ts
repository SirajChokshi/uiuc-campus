import { MODE, SURF, at, edgeAB, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const ALU: Surf = { s: SURF.plain, c: 0xffffff };
const STONE: Surf = { s: SURF.plain, c: 0xd6d0c4 };
const INK: Surf = { s: SURF.plain, c: 0x34373b };
const SOFFIT: Surf = { s: SURF.plain, c: 0xfff8ea };
const PAVING: Surf = { s: SURF.concrete, c: 0xbdb9b1 };
const WHITE: Surf = { s: SURF.plain, c: 0xffffff };
const SPANDREL: Surf = { s: SURF.glass, c: 0x7f8f8a };
const RAIL: Surf = { s: SURF.plain, c: 0x1f2123 };
const ZN = -1082.5, ZS = -1051.1, XE = 798.3, XW = 777.4, XR = 783.6, ZR = -1078.2, C = 3.2, TOP = 9.0;
const TX = 774.0, TZ = -1076.7, TR = 2.65, TH = 9.3;
const SX = 777.1, SZ = -1085.6;

const inset = (e: Edge, d: number): Edge => { const p = at(e, 0, 0, -d), q = at(e, e.len, 0, -d); return edgeAB([p[0], p[2]], [q[0], q[2]]); };
const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const shelf = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const end = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, f: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * f, 0, e.tz * f);

function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d);
  else if (k.lod === 1) quad(k, e, s0, s1, y0, y1, d);
}
function sill(k: MassSite, e: Edge, s0: number, s1: number, y: number, back: number, out = 0.07) {
  k.m.paint(STONE);
  if (k.lod === 0) k.m.ebox(e, s0, s1, y - 0.1, y + 0.02, -back, out);
  else if (k.lod === 1) quad(k, e, s0, s1, y - 0.1, y + 0.02, out);
}
const glassOf = (k: MassSite, frame = ALU.c): Win => ({ ...k.detail.style.win, frame });

function soldiers(k: MassSite, e: Edge, s0: number, s1: number, y: number) {
  if (!k.close) return;
  const w = k.detail.style.wall;
  k.m.paint({ s: w.s, c: shade(w.c, 0.93) });
  quad(k, e, s0 - 0.08, s1 + 0.08, y, y + 0.22, 0.008);
  k.m.paint({ s: w.s, c: shade(w.c, 0.72) });
  for (let s = s0 - 0.08; s < s1 + 0.09; s += 0.085) quad(k, e, s, s + 0.01, y, y + 0.22, 0.012);
  quad(k, e, s0 - 0.08, s1 + 0.08, y + 0.22, y + 0.232, 0.012);
}

function group(k: MassSite, wall: Edge, s0: number, s1: number, y0: number, y1: number, bays: number, d: number) {
  const e = inset(wall, d), win = glassOf(k);
  if (k.lod === 2) { k.pane(e, s0, s1, y0, y1, 0.03, win, MODE.ribbon); return; }
  const w = (s1 - s0) / bays, yt = y1 - 0.6;
  for (let i = 0; i < bays; i++) {
    const a = s0 + i * w, b = a + w;
    k.pane(e, a, b, y0, y1, 0.02, win, MODE.punched);
  }
  k.m.paint(ALU);
  for (let i = 0; i <= bays; i++) {
    const s = s0 + i * w;
    if (i === 0) { if (k.lod === 0) bar(k, e, s, s + 0.08, y0, y1, 0.09); }
    else if (i === bays) { if (k.lod === 0) bar(k, e, s - 0.08, s, y0, y1, 0.09); }
    else bar(k, e, s - 0.13, s + 0.13, y0, y1, 0.12);
    if (k.lod === 0 && i < bays) {
      const flip = i % 2 === 1 && bays > 1, f = (t: number) => s + w * (flip ? 1 - t : t);
      for (const t of w > 2.2 ? [0.3, 0.72] : [0.36]) bar(k, e, f(t) - 0.03, f(t) + 0.03, y0, yt, 0.06);
      for (const t of w > 2.2 ? [0.3, 0.8] : [0.7]) bar(k, e, f(t) - 0.03, f(t) + 0.03, yt, y1, 0.06);
    }
  }
  bar(k, e, s0, s1, yt - 0.05, yt + 0.05, 0.08);
  if (k.lod === 0) { bar(k, e, s0, s1, y1 - 0.08, y1, 0.09); bar(k, e, s0, s1, y0, y0 + 0.08, 0.09); }
  sill(k, wall, s0 - 0.1, s1 + 0.1, y0, d, d ? 0.08 : 0.14);
}

function light(k: MassSite, wall: Edge, c: number, w: number, y0: number, y1: number, d = 0.22) {
  const e = inset(wall, d), s0 = c - w / 2, s1 = c + w / 2;
  k.pane(e, s0, s1, y0, y1, 0.02, glassOf(k), MODE.punched);
  if (k.lod === 2) return;
  k.m.paint(ALU);
  if (w > 1.4) bar(k, e, c - 0.04, c + 0.04, y0, y1, 0.07);
  if (k.lod === 0) {
    bar(k, e, s0, s0 + 0.06, y0, y1, 0.07); bar(k, e, s1 - 0.06, s1, y0, y1, 0.07);
    bar(k, e, s0, s1, y1 - 0.06, y1, 0.07); bar(k, e, s0, s1, y0, y0 + 0.06, 0.07);
  }
  sill(k, wall, s0 - 0.08, s1 + 0.08, y0, d);
  soldiers(k, wall, s0, s1, y1);
}

function arc(k: MassSite, e: Edge, cx: number, cy: number, rx: number, ry: number, t: number, a0: number, a1: number) {
  const n = k.lod === 0 ? 16 : 6, d = 0.05;
  const P = (i: number, r: number, o: number) => { const a = a0 + ((a1 - a0) * i) / n; return at(e, cx + Math.cos(a) * (rx - r), cy + Math.sin(a) * (ry - r), o); };
  for (let i = 0; i < n; i++) {
    k.m.faceTo([P(i, 0, d), P(i + 1, 0, d), P(i + 1, t, d), P(i, t, d)], e.nx, 0, e.nz);
    if (k.lod === 0) { const a = a0 + ((a1 - a0) * (i + 0.5)) / n; k.m.faceTo([P(i, 0, 0), P(i + 1, 0, 0), P(i + 1, 0, d), P(i, 0, d)], e.tx * Math.cos(a), Math.sin(a), e.tz * Math.cos(a)); }
  }
}
const T = 0.13;
const GLYPHS: Record<string, number[][]> = {
  E: [[0, 0, T, 1], [0, 0, 0.56, T], [0, 0.44, 0.5, 0.56], [0, 1 - T, 0.56, 1]],
  H: [[0, 0, T, 1], [0.66 - T, 0, 0.66, 1], [0, 0.44, 0.66, 0.56]],
};
function letters(k: MassSite, e: Edge, s: number, y: number, h: number) {
  k.m.paint(INK);
  let u = s;
  for (const ch of 'ECHO') {
    if (ch === 'C') arc(k, e, u + 0.4 * h, y + h / 2, 0.4 * h, h / 2, T * h, 0.7, 2 * Math.PI - 0.7);
    else if (ch === 'O') arc(k, e, u + 0.42 * h, y + h / 2, 0.42 * h, h / 2, T * h, 0, 2 * Math.PI);
    else for (const [a, b, c, d] of GLYPHS[ch]) bar(k, e, u + a * h, u + c * h, y + b * h, y + d * h, 0.05);
    u += (ch === 'E' ? 0.72 : ch === 'H' ? 0.84 : 0.94) * h;
  }
}

function flat(k: MassSite, x0: number, z0: number, x1: number, z1: number, y: number, up: number) {
  k.m.faceTo([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], 0, up, 0);
}

function flank(k: MassSite, F: Edge, s0: number, s1: number, y0: number, y1: number, lo: number, hi: number) {
  const win = glassOf(k), g0 = y0 + lo, g1 = y1 - hi;
  k.pane(F, s0, s1, g0, g1, 0.02, win, MODE.punched);
  if (k.lod === 2) return;
  k.m.paint(SPANDREL);
  if (lo > 0.05) quad(k, F, s0, s1, y0, g0, 0.02);
  if (hi > 0.05) quad(k, F, s0, s1, g1, y1, 0.02);
  k.m.paint(ALU);
  const m = (s0 + s1) / 2;
  bar(k, F, m - 0.03, m + 0.03, y0, y1, 0.06);
  if (k.lod > 0) return;
  bar(k, F, s0, s0 + 0.06, y0, y1, 0.07); bar(k, F, s1 - 0.06, s1, y0, y1, 0.07);
  for (const y of [y0, g0, g1, y1 - 0.06]) bar(k, F, s0, s1, y, y + 0.06, 0.07);
}

function monument(k: MassSite) {
  const g = k.groundY(SX, SZ), wall = k.detail.style.wall;
  if (k.col) { k.m.box(SX, g - 0.3, SZ, 2.6, 1.95, 0.4); return; }
  if (k.lod > 0) {
    for (const [surf, w, t, y0, y1] of [[wall, 1.15, 0.2, g - 0.3, g + 0.62], [WHITE, 1.3, 0.1, g + 0.62, g + 1.65]] as const) {
      k.m.paint(surf);
      for (const f of [-1, 1]) k.m.faceTo([[SX - w, y0, SZ + f * t], [SX + w, y0, SZ + f * t], [SX + w, y1, SZ + f * t], [SX - w, y1, SZ + f * t]], 0, 0, f);
      if (k.lod === 1) for (const f of [-1, 1]) k.m.faceTo([[SX + f * w, y0, SZ - t], [SX + f * w, y0, SZ + t], [SX + f * w, y1, SZ + t], [SX + f * w, y1, SZ - t]], f, 0, 0);
    }
    return;
  }
  k.m.paint(wall).box(SX, g - 0.3, SZ, 2.3, 0.85, 0.4);
  k.m.paint(STONE).box(SX, g + 0.55, SZ, 2.4, 0.08, 0.48);
  k.m.paint(WHITE).box(SX, g + 0.63, SZ, 2.6, 1.02, 0.16, 1, 0, 0);
  k.m.paint({ s: SURF.plain, c: 0xe2e1dc });
  for (const f of [-1, 1]) {
    const z = SZ + f * 0.09;
    for (const y of [g + 0.63, g + 1.6]) k.m.box(SX, y, z, 2.6, 0.05, 0.03, 1, 0, 0);
    for (const x of [-1.275, 1.275]) k.m.box(SX + x, g + 0.63, z, 0.05, 1.02, 0.03);
  }
  k.signs.push({ text: 'Carle', p: [SX + 0.6, g + 1.43, SZ - 0.09], nx: 0, nz: -1, w: 1.0, h: 0.26, fg: 0xb3203f, bg: WHITE.c, serif: false, lit: false });
  k.signs.push({ text: "Expanding Children's Hearing", lines: ["Expanding Children's Hearing", 'Opportunities (ECHO)', 'Carle Auditory Oral School'], p: [SX, g + 0.98, SZ - 0.09], nx: 0, nz: -1, w: 2.2, h: 0.56, fg: 0x3a3a3a, bg: WHITE.c, serif: false, lit: false });
}

const RAD = Math.PI / 180;
const ring = (a: number, r: number, y: number): P3 => [TX + Math.cos(a * RAD) * r, y, TZ + Math.sin(a * RAD) * r];
const HOLES: [number, number, number, number][] = [[262, 1.3, 5.9, 6.85], [226, 1.5, 2.6, 4.75], [210, 2.1, 7.05, 7.6], [168, 1.3, 4.6, 5.5]];
const span = (w: number) => w / TR / RAD / 2;

function band(k: MassSite, a0: number, a1: number, y0: number, y1: number, r: number, step: number) {
  if (a1 - a0 < 0.01 || y1 - y0 < 0.005) return;
  const n = Math.max(1, Math.ceil((a1 - a0) / step - 1e-6)), m = k.m, v0 = m.nv;
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, c = Math.cos(a * RAD), s = Math.sin(a * RAD), u = -a * RAD * r;
    m.v(TX + c * r, y0, TZ + s * r, c, 0, s, u, y0); m.v(TX + c * r, y1, TZ + s * r, c, 0, s, u, y1);
  }
  for (let i = 0; i < n; i++) { const p = v0 + i * 2; m.q(p + 2, p, p + 1, p + 3); }
}
function ledge(k: MassSite, a0: number, a1: number, y: number, r0: number, r1: number, up: number, step: number) {
  const n = Math.max(1, Math.ceil((a1 - a0) / step - 1e-6));
  for (let i = 0; i < n; i++) {
    const p = a0 + ((a1 - a0) * i) / n, q = a0 + ((a1 - a0) * (i + 1)) / n;
    k.m.faceTo([ring(p, r0, y), ring(q, r0, y), ring(q, r1, y), ring(p, r1, y)], 0, up, 0);
  }
}
function cheek(k: MassSite, a: number, y0: number, y1: number, r0: number, r1: number, f: number) {
  k.m.faceTo([ring(a, r0, y0), ring(a, r1, y0), ring(a, r1, y1), ring(a, r0, y1)], -Math.sin(a * RAD) * f, 0, Math.cos(a * RAD) * f);
}
function chord(a0: number, a1: number, r: number): Edge { const p = ring(a1, r, 0), q = ring(a0, r, 0); return edgeAB([p[0], p[2]], [q[0], q[2]]); }

function tower(k: MassSite) {
  const b = k.model.base, wall = k.detail.style.wall, win = glassOf(k), top = b + TH;
  if (k.col) { k.m.cyl(TX, b - 0.5, TZ, TR, TR, TH + 0.5, 12); return; }
  const step = k.lod === 0 ? 7.5 : k.lod === 1 ? 15 : 36;
  const A0 = 100, A1 = 390, inner = TR - 0.36;
  k.m.paint(wall);
  if (k.lod === 2) {
    band(k, 0, 360, b - 0.5, top, TR, step);
    for (const [a, w, y0, y1] of HOLES) { const e = chord(a - span(w), a + span(w), TR + 0.12); k.pane(e, 0, e.len, b + y0, b + y1, 0, win, MODE.punched); }
  } else {
    const cuts = [...new Set([A0, A1, ...HOLES.flatMap(([a, w]) => [a - span(w), a + span(w)])])].sort((p, q) => p - q);
    for (let i = 0; i < cuts.length - 1; i++) {
      const p = cuts[i], q = cuts[i + 1], mid = (p + q) / 2;
      let y = -0.5;
      for (const [, , y0, y1] of HOLES.filter(([a, w]) => Math.abs(mid - a) < span(w)).sort((u, v) => u[2] - v[2])) { band(k, p, q, b + y, b + y0, TR, step); y = y1; }
      band(k, p, q, b + y, top, TR, step);
    }
    for (const [a, w, h0, h1] of HOLES) {
      const p = a - span(w), q = a + span(w), y0 = b + h0, y1 = b + h1;
      k.m.paint(wall);
      cheek(k, p, y0, y1, inner - 0.1, TR, 1); cheek(k, q, y0, y1, inner - 0.1, TR, -1);
      ledge(k, p, q, y1, inner - 0.1, TR, -1, step);
      const parts = w > 1.6 ? 3 : 1;
      for (let i = 0; i < parts; i++) {
        const e = chord(p + ((q - p) * i) / parts, p + ((q - p) * (i + 1)) / parts, inner + 0.04);
        k.pane(e, -0.01, e.len + 0.01, y0, y1, 0, win, MODE.punched);
        if (k.lod > 0) continue;
        k.m.paint(ALU);
        bar(k, e, 0, 0.05, y0, y1, 0.05); bar(k, e, e.len - 0.05, e.len, y0, y1, 0.05);
        bar(k, e, 0, e.len, y1 - 0.05, y1, 0.05);
        if (h1 - h0 > 1.5) bar(k, e, e.len * 0.72 - 0.03, e.len * 0.72 + 0.03, y0, y1, 0.05);
      }
      k.m.paint(STONE);
      const x = 1.5;
      band(k, p - x, q + x, y0 - 0.1, y0 + 0.02, TR + 0.06, step);
      ledge(k, p - x, q + x, y0 + 0.02, inner - 0.1, TR + 0.06, 1, step);
      if (k.lod === 0) { ledge(k, p - x, q + x, y0 - 0.1, TR, TR + 0.06, -1, step); cheek(k, p - x, y0 - 0.1, y0 + 0.02, TR, TR + 0.06, -1); cheek(k, q + x, y0 - 0.1, y0 + 0.02, TR, TR + 0.06, 1); }
    }
  }
  k.m.paint({ s: SURF.plain, c: 0xc9cccd });
  if (k.lod < 2) band(k, 0, 360, top - 0.1, top + 0.02, TR + 0.03, step);
  if (k.lod < 2) ledge(k, 0, 360, top + 0.02, TR - 0.4, TR + 0.03, 1, step);
  k.m.paint({ s: SURF.membrane, c: 0xdcdfe2 });
  const disc: P3[] = [];
  for (let a = 0; a < 360; a += Math.max(step, 15)) disc.push(ring(a, k.lod < 2 ? TR - 0.3 : TR, top));
  k.m.faceTo(disc, 0, 1, 0);
  if (k.lod === 0) {
    k.m.paint({ s: wall.s, c: shade(wall.c, 0.8) });
    band(k, A0, A1, b + 0.3, b + 0.33, TR + 0.008, step);
    for (const a of [245, 185]) band(k, a - 0.3, a + 0.3, b, top - 0.1, TR + 0.008, step);
  }
}

function vestibule(k: MassSite) {
  const b = k.model.base, vw = glassOf(k, WHITE.c);
  const d = k.doors.find((o) => o.main), seat = d?.seat ?? 0;
  const V = inset(edgeAB([XE, ZR], [XW, ZR]), -seat - 0.27), n = (x: number) => XE - x;
  const dc = d ? n(d.wall.e.a[0] + d.wall.e.tx * d.s) : n(779.8), hw = d ? d.w / 2 : 0.8;
  const y0 = d ? d.ground + d.rise : b, dh = y0 + (d ? d.h : 2.3), top = b + C;
  const s0 = dc - 3 * hw, s1 = dc + 3 * hw, yt = dh + 0.12;
  if (k.lod > 0) {
    for (const [p, q] of [[s0, dc - hw], [dc + hw, s1]]) k.pane(V, p, q, y0, top, 0, vw, MODE.punched);
    k.pane(V, dc - hw, dc + hw, yt, top, 0, vw, MODE.punched);
    k.m.paint(WHITE);
    for (const i of [0, 2, 4, 6]) bar(k, V, s0 + i * hw - 0.05, s0 + i * hw + 0.05, y0, top, 0.05);
    bar(k, V, s0, s1, dh, yt, 0.05);
    return;
  }
  for (let i = 0; i < 6; i++) {
    const p = s0 + i * hw, q = p + hw;
    const door = i === 2 || i === 3, l = i === 3 ? 0.08 : door ? 0.09 : 0, r = i === 2 ? 0.08 : door ? 0.09 : 0;
    k.pane(V, p + l, q - r, y0 + (door ? 0.19 : 0.08), dh + (door ? -0.05 : 0.05), 0, vw, MODE.punched);
    k.pane(V, p, q, yt - 0.05, top - 0.03, 0, vw, MODE.punched);
  }
  k.m.paint(WHITE);
  for (let i = 0; i <= 6; i++) { const s = s0 + i * hw, t = i >= 2 && i <= 4 ? 0.09 : 0.075; bar(k, V, s - t, s + t, y0, top, 0.07); }
  bar(k, V, s0, s1, dh - 0.03, yt + 0.03, 0.08);
  bar(k, V, s0, s1, top - 0.1, top, 0.07);
  bar(k, V, s0, s1, y0 - 0.2, y0 + 0.16, 0.07);
  for (const s of [dc - hw, dc - 0.08, dc + hw - 0.16]) bar(k, V, s, s + 0.16, y0, dh, 0.06);
  bar(k, V, dc - hw, dc + hw, y0, y0 + 0.26, 0.06); bar(k, V, dc - hw, dc + hw, dh - 0.12, dh, 0.06);
  end(k, V, s0, y0, top, -0.3, 0.07, 1); end(k, V, s1, y0, top, -0.3, 0.07, -1);
  if (k.close) {
    k.m.paint({ s: SURF.metal, c: 0xb8bcc0 });
    for (const s of [dc - 0.12, dc + 0.12]) k.m.ebox(V, s - 0.015, s + 0.015, y0 + 0.8, y0 + 1.4, 0.06, 0.12);
  }
}

const floorY = (k: MassSite, x: number, z: number) => {
  const low = k.groundY(x, z) + 0.06, high = Math.max(low, k.model.base + 0.125), t = Math.min(1, Math.max(0, (ZR - 0.4 - z) / (ZR - 0.4 - ZN)));
  return high + (low - high) * t;
};

function entranceFloor(k: MassSite) {
  const x0 = 775.4;
  const rows = k.lod === 0 || k.col
    ? [[ZR + 0.4, x0, XR], [ZR - 0.4, x0, XR], [ZR - 1.6, x0, XR], [ZR - 2.9, x0, XR], [ZN, x0, XR], [ZN - 1.5, 778.4, 782.8], [ZN - 3.5, 778.6, 782.8], [ZN - 5.5, 778.6, 782.8]]
    : [[ZR + 0.4, x0, XR], [ZN, x0, XR], [ZN - 1.5, 778.4, 782.8], [ZN - 5.5, 778.6, 782.8]];
  const n = k.lod === 0 || k.col ? 4 : 1;
  const P = (i: number, j: number): P3 => { const [z, a, c] = rows[i], x = a + ((c - a) * j) / n; return [x, floorY(k, x, z), z]; };
  const skirt = (p: P3, q: P3, nx: number, nz: number) => k.m.faceTo([p, q, [q[0], q[1] - 0.4, q[2]], [p[0], p[1] - 0.4, p[2]]], nx, 0, nz);
  k.m.paint(PAVING);
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < n; j++) k.m.faceTo([P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j)], 0, 1, 0);
    if (k.lod > 0 && !k.col) continue;
    skirt(P(i, 0), P(i + 1, 0), -1, -0.3); skirt(P(i, n), P(i + 1, n), 1, -0.3);
  }
  if (k.lod === 0 || k.col) for (let j = 0; j < n; j++) skirt(P(rows.length - 1, j), P(rows.length - 1, j + 1), 0, -1);
}

function bench(k: MassSite, x: number, z: number, g: number) {
  k.m.paint(STONE).box(x, g + 0.4, z, 0.5, 0.09, 1.9, 1, 0, 0);
  if (k.col) return;
  for (const o of [-0.65, 0.65]) {
    const prof = [[0.1, 0.2], [0.2, 0.23], [0.23, 0.2], [0.2, 0.1]];
    prof.forEach(([r0, r1], i) => k.m.cyl(x, g + i * 0.1, z + o, r0, r1, 0.1, 10, false));
  }
}

function joints(k: MassSite, e: Edge, ys: number[], xs: number[], holes: number[][], y0: number, y1: number) {
  if (k.lod > 0) return;
  const w = k.detail.style.wall;
  k.m.paint({ s: w.s, c: shade(w.c, 0.8) });
  const t = 0.014;
  for (const y of ys) {
    let s = 0;
    for (const h of holes.filter((h) => y > h[2] - 0.15 && y < h[3]).sort((p, q) => p[0] - q[0])) { if (h[0] > s) quad(k, e, s, h[0] - 0.1, y - t, y + t, 0.01); s = Math.max(s, h[1] + 0.1); }
    if (s < e.len) quad(k, e, s, e.len, y - t, y + t, 0.01);
  }
  for (const x of xs) {
    let y = y0;
    for (const h of holes.filter((h) => x > h[0] - 0.1 && x < h[1] + 0.1).sort((p, q) => p[2] - q[2])) { if (h[2] - 0.12 > y) quad(k, e, x - t, x + t, y, h[2] - 0.12, 0.01); y = Math.max(y, h[3]); }
    if (y < y1) quad(k, e, x - t, x + t, y, y1, 0.01);
  }
}

const WING: XZ[] = [[772.3, -1075.6], [772.8, -1065.9], [774.5, -1066.2], [775.4, -1057.0], [777.4, -1057.3]];
const UNDER: XZ[] = [[774.0, -1074.3], [774.0, -1066.8], [775.4, -1066.8], [776.4, -1058.2], [777.4, -1058.2]];
const FENCE: [XZ, XZ][] = [[[772.5, -1074.2], [772.5, -1072.7]], [[772.5, -1070.3], [772.5, -1066.4]]];
const PAVER: Surf = { s: SURF.concrete, c: 0xb9a58f };
const INLAY: Surf = { s: SURF.concrete, c: 0xa8806c };

const onGround = (k: MassSite, x: number, z: number, lift = 0.08): P3 => [x, k.groundY(x, z) + lift, z];
function patch(k: MassSite, x0: number, z0: number, x1: number, z1: number, lift = 0.08) {
  const step = k.lod === 0 ? 3 : 20, nx = Math.max(1, Math.ceil((x1 - x0) / step)), nz = Math.max(1, Math.ceil((z1 - z0) / step));
  const G = (i: number, j: number) => onGround(k, x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz, lift);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([G(i, j), G(i + 1, j), G(i + 1, j + 1), G(i, j + 1)], 0, 1, 0);
}
function octagon(k: MassSite, x: number, z: number, r: number, lift: number) {
  const p: P3[] = [];
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; p.push(onGround(k, x + Math.cos(a) * r, z + Math.sin(a) * r, lift)); }
  k.m.faceTo(p, 0, 1, 0);
}

function garden(k: MassSite) {
  if (k.lod === 2) return;
  k.m.paint(PAVER);
  patch(k, 770.3, -1070.5, 772.3, -1061.5);
  patch(k, 770.3, -1072.5, 774.0, -1070.5);
  patch(k, 768.0, -1059.9, 775.6, -1057.9);
  patch(k, 770.3, -1056.5, 772.3, -1055.0);
  octagon(k, 771.3, -1058.9, 3.2, 0.1);
  k.m.paint(INLAY);
  octagon(k, 771.3, -1058.9, 1.5, 0.12);
  patch(k, 770.3, -1055.6, 772.3, -1055.0, 0.1);
  if (k.lod > 0) return;
  k.m.paint(PAVER); octagon(k, 771.3, -1058.9, 0.6, 0.14);
  bench(k, 769.4, -1066.5, k.groundY(769.4, -1066.5));
  bench(k, 773.2, -1063.5, k.groundY(773.2, -1063.5));
}

function westWing(k: MassSite) {
  const b = k.model.base, win = glassOf(k), y = b + C - 0.03;
  const under = (...p: XZ[]) => k.m.faceTo(p.map(([x, z]): P3 => [x, y, z]), 0, -1, 0);
  if (k.lod < 2) k.m.paint(SOFFIT);
  if (k.lod < 2) under([XW, -1076.5], WING[0], WING[1], WING[2]);
  if (k.lod < 2) { under([XW, -1076.5], WING[2], WING[4]); under(WING[2], WING[3], WING[4]); }
  for (let i = 0; i < UNDER.length - 1; i++) {
    const e = edgeAB(UNDER[i], UNDER[i + 1]);
    if (i === 1 || (k.lod === 2 && i === 3)) continue;
    const y0 = b + 0.15, y1 = b + C - 0.1, n = Math.max(1, Math.round(e.len / 1.1));
    if (k.lod === 0) for (let j = 0; j < n; j++) k.pane(e, (e.len * j) / n, (e.len * (j + 1)) / n, y0, y1, 0.02, win, MODE.punched);
    else k.pane(e, 0.05, e.len - 0.05, y0, y1, 0.02, win, MODE.ribbon);
    if (k.lod === 2) continue;
    k.m.paint(ALU);
    for (let j = 0; j <= n; j++) { if (k.lod === 1 && j % 2) continue; const s = (e.len * j) / n; bar(k, e, s - 0.04, s + 0.04, y0, y1, 0.08); }
    bar(k, e, 0, e.len, b + 2.3, b + 2.38, 0.08);
    if (k.lod === 0) { bar(k, e, 0, e.len, y0, y0 + 0.12, 0.08); bar(k, e, 0, e.len, y1 - 0.08, y1, 0.08); }
  }
  for (let i = 0; i < WING.length - 1; i++) {
    const e = edgeAB(WING[i], WING[i + 1]);
    joints(k, e, [b + 4.2, b + 7.5], e.len > 5 ? [e.len / 2] : [], [], b + C, b + TOP - 0.2);
  }
  garden(k);
  if (k.lod > 0) return;
  k.m.paint(RAIL);
  for (const run of FENCE) {
    const R = edgeAB(...run), g = k.groundY(772.5, -1070), bays = Math.max(1, Math.round(R.len / 2));
    for (const h of [0.15, 1.0]) k.m.beam(at(R, 0, g + h), at(R, R.len, g + h), 0.04);
    for (let i = 0; i <= bays; i++) { const s = (R.len * i) / bays; k.m.beam(at(R, s, g - 0.2), at(R, s, g + 1.15), 0.07); }
    for (let s = 0.14; s < R.len - 0.05; s += k.close ? 0.14 : 0.28) k.m.beam(at(R, s, g + 0.08), at(R, s, g + 1.1), 0.022);
  }
}

export default {
  id: 'osm:way/651220226',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', noSign: true });
    for (const d of model.doors ?? []) if (d.main) d.color = WHITE.c;
  },
  collide(k) {
    if (k.index !== 0) return;
    monument(k); tower(k); entranceFloor(k);
    for (const run of FENCE) { const R = edgeAB(...run), g = k.groundY(772.5, -1070); k.m.ebox(R, 0, R.len, g - 0.2, g + 1.1, -0.04, 0.04); }
  },
  draw(k) {
    if (k.index !== 0) return;
    const b = k.model.base;
    const N = edgeAB([XE, ZN], [XW, ZN]), E = edgeAB([XE, ZS], [XE, ZN]), S = edgeAB([XW, ZS], [XE, ZS]), W = edgeAB([XW, ZR], [XW, ZS]);
    const n = (x: number) => XE - x;
    const groups: [Edge, number, number, number, number, number][] = [
      [N, n(789.0), n(780.6), 4.9, 7.5, 3], [E, 3.0, 11.0, 4.4, 7.5, 3], [E, 19.4, 24.4, 4.9, 7.5, 2], [S, 3.1, 9.1, 4.9, 7.5, 2], [W, 22.7, 25.3, 4.9, 7.5, 1],
    ];
    for (const [e, s0, s1, y0, y1, bays] of groups) group(k, e, s0, s1, b + y0, b + y1, bays, e === N ? 0.22 : 0);
    const lows: [number, number][] = [[796.6, 1.0], [792.9, 1.9], [788.9, 1.0], [785.8, 1.0]];
    for (const [x, w] of lows) light(k, N, n(x), w, b + 0.9, b + 2.9);

    const holesOn = (e: Edge) => groups.filter((g) => g[0] === e).map((g) => [g[1], g[2], b + g[3], b + g[4]]);
    const rows = [b + 2.9, b + 4.2, b + 7.5];
    const recess = [n(XR), N.len, b - 1, b + C];
    joints(k, N, rows, [n(789.0) - 0.12, n(780.6) + 0.12], [...holesOn(N), ...lows.map(([x, w]) => [n(x + w / 2), n(x - w / 2), b + 0.9, b + 2.9]), recess], b, b + TOP - 0.2);
    joints(k, edgeAB([XW, ZN], [XW, ZR]), [b + 4.2, b + 7.5], [], [], b + C, b + TOP - 0.2);
    joints(k, E, rows, [2.88, 11.12, 15.2, 19.28, 24.52], holesOn(E), b, b + TOP - 0.2);
    joints(k, S, rows, [2.98, 9.22, 19.6], [...holesOn(S), [3.0, 9.2, b + 0.8, b + 3.3], [13.1, 18.1, b + 3.6, b + 8.4]], b, b + TOP - 0.2);
    if (k.lod === 0) { k.m.paint(WHITE).relief(E, 1.6, 2.1, b + 8.1, b + 8.5, 0.06); }

    const q0 = 790.5 - XW, q1 = 795.5 - XW;
    k.m.paint(WHITE);
    if (k.lod === 0) k.m.ebox(S, q0 - 0.04, q1 + 0.04, b + 8.22, b + 8.44, 0, 0.64);
    else { quad(k, S, q0, q1, b + 8.22, b + 8.44, 0.64); end(k, S, q0, b + 8.22, b + 8.44, 0, 0.64, -1); end(k, S, q1, b + 8.22, b + 8.44, 0, 0.64, 1); }
    flank(k, edgeAB([795.5, ZS + 0.6], [795.5, ZS]), 0.06, 0.6, b + 3.7, b + 8.15, 0, 0);
    if (k.lod === 0) { k.m.paint(ALU); bar(k, edgeAB([795.5, ZS + 0.6], [795.5, ZS]), 0.06, 0.6, b + 6.3, b + 6.37, 0.07); }

    k.m.paint(WHITE);
    if (k.lod === 0) k.m.ebox(N, n(794.6) - 0.05, n(790.6) + 0.05, b + 7.98, b + 8.24, 0, 1.45);
    else { quad(k, N, n(794.6), n(790.6), b + 7.98, b + 8.24, 1.44); end(k, N, n(794.6), b + 7.98, b + 8.24, 0, 1.44, -1); end(k, N, n(790.6), b + 7.98, b + 8.24, 0, 1.44, 1); }
    if (k.lod < 2) { k.m.paint(SOFFIT); shelf(k, N, n(794.6), n(790.6), b + 3.57, 0, 1.4, -1); }
    flank(k, edgeAB([790.6, ZN - 1.4], [790.6, ZN]), 0.12, 1.4, b + 3.65, b + 7.95, 1.1, 0.85);

    const G = edgeAB([XW, -1078.0], [776.0, -1078.0]);
    k.pane(G, 0, 1.0, b + 0.05, b + 8.55, 0.02, glassOf(k, WHITE.c), MODE.punched);
    k.m.paint(WHITE);
    if (k.lod < 2) {
      for (const y of [C, 4.3, 5.4, 6.5, 7.6]) if (k.lod === 0 || y === C || y === 5.4) bar(k, G, 0, 1.0, b + y, b + y + 0.07, 0.07);
      if (k.lod === 0) { bar(k, G, 0, 0.07, b, b + 8.55, 0.08); bar(k, G, 0.93, 1.0, b, b + 8.55, 0.08); bar(k, G, 0, 1.0, b + 8.5, b + 8.6, 0.08); }
    }
    vestibule(k);
    light(k, edgeAB([XR, ZN], [XR, ZR]), 3.2, 0.8, b + 0.9, b + 2.8, 0.18);
    tower(k);
    westWing(k);

    k.m.paint(SOFFIT); flat(k, XW, ZN, XR, ZR, b + C - 0.03, -1);
    if (k.lod < 2) {
      entranceFloor(k);
      if (k.lod === 0) bench(k, XR - 0.45, -1081.2, floorY(k, XR - 0.45, -1081.2) - 0.02);
      letters(k, N, n(780.3), b + 3.6, 0.38);
    }
    monument(k);
  },
} satisfies Site;
