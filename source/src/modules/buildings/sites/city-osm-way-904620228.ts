import { SURF, MODE, TRIM, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Door } from './_api.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ s, c });
type Q = (s: number, y: number, o: number) => P3;
const frameOf = (e: Edge): Q => (s, y, o) => at(e, s, y, o);
const flat = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const pad = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number) => (k.lod ? flat(k, e, a, b, y0, y1, d) : k.m.relief(e, a, b, y0, y1, d));
const padAt = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, d: number) => (k.lod ? flat(k, e, a, b, y0, y1, o + d) : k.m.relief(edgeAB(pt2(e, 0, o), pt2(e, e.len, o)), a, b, y0, y1, d));
function glass(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number, frame = 0xf0eee8, cols = 1, rows = 2, group = 1) {
  const w = Math.round((b - a) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20, src = k.detail.style.win;
  const id = k.kit.id(`site|${k.model.id}|${w}|${h}|${frame}|${cols}|${rows}|${group}`, {
    mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.06, cols, rows, trim: frame, trimBits: rows > 1 ? TRIM.rail : 0, frame, frameW: 0.06,
    seed: 7, lit: 0.5, room: src.room, band: 0, glass: src.glass || 0x2e3a40, group, shutter: 0, accent: 0, lift: 0.9, barred: true,
  });
  k.m.paint(S(frame), id, b - a).wall(e, a, b, y0, y1, Math.round(a * 3 + y0) % 9 * (b - a), 0, o);
}
function skin(k: MassSite, e: Edge, faces: string, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  const m = k.m, P = (s: number, y: number, o: number): P3 => at(e, s, y, o);
  if (faces.includes('f')) m.faceTo([P(s0, y0, o1), P(s1, y0, o1), P(s1, y1, o1), P(s0, y1, o1)], e.nx, 0, e.nz);
  if (faces.includes('k')) m.faceTo([P(s0, y0, o0), P(s1, y0, o0), P(s1, y1, o0), P(s0, y1, o0)], -e.nx, 0, -e.nz);
  if (faces.includes('l')) m.faceTo([P(s0, y0, o0), P(s0, y0, o1), P(s0, y1, o1), P(s0, y1, o0)], -e.tx, 0, -e.tz);
  if (faces.includes('r')) m.faceTo([P(s1, y0, o0), P(s1, y0, o1), P(s1, y1, o1), P(s1, y1, o0)], e.tx, 0, e.tz);
  if (faces.includes('t')) m.faceTo([P(s0, y1, o0), P(s1, y1, o0), P(s1, y1, o1), P(s0, y1, o1)], 0, 1, 0);
  if (faces.includes('b')) m.faceTo([P(s0, y0, o0), P(s1, y0, o0), P(s1, y0, o1), P(s0, y0, o1)], 0, -1, 0);
}
function mass(k: MassSite, faces: string, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 0) {
  if (k.lod && !k.col) skin(k, e, faces, s0, s1, y0, y1, o0, o1); else k.m.ebox(e, s0, s1, y0, y1, o0, o1, open);
}
function casing(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, t = 0.12, o = 0) {
  const d = 0.05;
  if (k.lod) return flat(k, e, a - t, b + t, y0 - 0.08, y1 + t * 1.2, o + 0.01);
  padAt(k, e, a - t, a, y0, y1, o, d); padAt(k, e, b, b + t, y0, y1, o, d);
  padAt(k, e, a - t, b + t, y1, y1 + t * 1.2, o, d); padAt(k, e, a - t - 0.04, b + t + 0.04, y0 - 0.08, y0, o, d + 0.04);
}
function win(k: MassSite, e: Edge, c: number, y0: number, w: number, h: number, n = 1, trim: Surf = S(0xf0eee8), o = 0.02, cols = 1, rows = 2) {
  const a = c - w / 2, b = c + w / 2;
  if (k.lod) glass(k, e, a, b, y0, y0 + h, o, trim.c, cols, rows, n);
  else for (let i = 0; i < n; i++) glass(k, e, a + (i * w) / n, a + ((i + 1) * w) / n, y0, y0 + h, o, trim.c, cols, rows);
  if (k.lod === 2) return;
  k.m.paint(trim);
  casing(k, e, a, b, y0, y0 + h, 0.12, o - 0.02);
  if (!k.lod) for (let i = 1; i < n; i++) { const s = a + (i * w) / n; padAt(k, e, s - 0.07, s + 0.07, y0, y0 + h, o - 0.02, 0.05); }
}
function hood(k: MassSite, e: Edge, c: number, hw: number, y: number, rise: number, out: number, roof: Surf, face: Surf, trim: Surf, th = 0.18, ov = 0.15) {
  const P = frameOf(e), m = k.m, W = hw + ov, drop = (rise / hw) * ov, O = out + ov;
  m.paint(trim); mass(k, 'f', e, c - hw, c + hw, y - th, y, 0, out);
  m.paint(face).faceTo([P(c - hw, y, out), P(c + hw, y, out), P(c, y + rise, out)], e.nx, 0, e.nz);
  for (const d of [-1, 1]) {
    const q = (dn: number) => [P(c + d * W, y - drop - dn, 0), P(c + d * W, y - drop - dn, O), P(c, y + rise + 0.04 - dn, O), P(c, y + rise + 0.04 - dn, 0)];
    m.paint(roof).faceTo(q(0), e.tx * d, 1, e.tz * d);
    if (k.lod === 2) continue;
    m.paint(trim).faceTo(q(0.1), 0, -1, 0);
    m.faceTo([P(c + d * W, y - drop - 0.12, O), P(c, y + rise - 0.1, O), P(c, y + rise + 0.06, O), P(c + d * W, y - drop + 0.02, O)], e.nx, 0, e.nz);
  }
}
function flight(k: MassSite, e: Edge, a: number, b: number, g: number, y: number, o: number, t = 0.3) {
  const n = Math.max(1, Math.ceil((y - g) / 0.18 - 0.01)), r = (y - g) / n;
  if (k.col) { k.m.faceTo([at(e, a, y, o), at(e, b, y, o), at(e, b, g, o + n * t), at(e, a, g, o + n * t)], 0, 1, 0); return o + (n - 1) * t; }
  if (k.lod && n > 1) {
    const end = o + (n - 1) * t, P = frameOf(e);
    if (k.lod > 1) k.m.faceTo([P(a, y, o), P(b, y, o), P(b, g, end), P(a, g, end)], e.nx, 1, e.nz);
    else for (let i = 1; i < n; i++) skin(k, e, 'ft', a, b, i === n - 1 ? g - 0.6 : y - (i + 1) * r, y - i * r, o + (i - 1) * t, o + i * t);
    if (k.lod === 1) for (const [s, d] of [[a, -1], [b, 1]]) k.m.faceTo([P(s, g - 0.6, o), P(s, g - 0.6, end), P(s, y - (n - 1) * r, end), P(s, y - r, o)], e.tx * d, 0, e.tz * d);
    return end;
  }
  for (let i = 1; i < n; i++) k.m.ebox(e, a, b, g - 0.6, y - i * r, o + (i - 1) * t, o + i * t, 1);
  return o + (n - 1) * t;
}

const GREY = S(0xaeb3b2), SHUT = S(0x4a5964, SURF.siding), STONE = S(0x9a8f7c, SURF.stone), CONC = S(0xa39d92, SURF.concrete);

function bay(k: MassSite, e: Edge, c: number) {
  const g = k.mass.y0, y0 = g + 1.15, y1 = g + 3.15, hw = 1.15, f = 0.72, d = 0.5, P = frameOf(e), m = k.m;
  const O: [number, number][] = [[c - hw, 0], [c - f, d], [c + f, d], [c + hw, 0]];
  for (let i = 0; i < 3; i++) {
    const E = edgeAB(pt2(e, ...O[i]), pt2(e, ...O[i + 1]));
    if (k.lod && !k.col && i !== 1) { glass(k, E, 0, E.len, y0, y1, 0, GREY.c, 1, 1); continue; }
    m.paint(GREY); flat(k, E, 0, E.len, y0, y1, 0);
    if (!k.col) glass(k, E, 0.08, E.len - 0.08, y0 + 0.15, y1 - 0.12, 0.015, GREY.c, 1, 1);
  }
  const ring = (y: number, x: number) => O.map(([s, o]) => P(c + (s - c) * (1 + x), y, o ? o + x : 0));
  m.paint(S(0x8f9493)).faceTo(ring(y0, 0), 0, -1, 0);
  m.paint(S(0x55585a, SURF.metal)).faceTo(ring(y1 + 0.08, 0.08), 0, 1, 0);
  if (k.col || k.lod === 2) return;
  const lo = ring(y1 - 0.04, 0.08), hi = ring(y1 + 0.08, 0.08);
  for (let i = k.lod ? 1 : 0; i < (k.lod ? 2 : 3); i++) m.paint(GREY).faceTo([lo[i], lo[i + 1], hi[i + 1], hi[i]], e.nx, 0, e.nz);
  if (k.lod) return;
  m.paint(GREY);
  for (const s of [c - 0.6, c + 0.6]) {
    m.beam(P(s, y0 - 0.05, 0.42), P(s, g + 0.55, 0.02), 0.1);
    m.ebox(e, s - 0.05, s + 0.05, g + 0.5, y0, 0, 0.08, 3);
  }
}

function entry(k: MassSite, o: Door) {
  const e = o.wall.e, c = o.s, y = o.ground + o.rise + 0.02, m = k.m, P = frameOf(e);
  m.paint(CONC); mass(k, 'flrt', e, c - 1.1, c + 1.1, o.ground - 0.6, y, 0, 0.9, 1);
  flight(k, e, c - 1.1, c + 1.1, o.ground, y, 0.9);
  if (k.col) return;
  const t = y + o.h + 0.3;
  hood(k, e, c, 1.2, t, 0.6, 0.35, k.detail.style.roof, GREY, GREY, 0.16, 0.1);
  if (k.lod === 2) return;
  m.paint(GREY);
  for (const d of [-1, 1]) {
    const a = c + d * (o.w / 2 + 0.05), b = c + d * (o.w / 2 + 0.62), lo = Math.min(a, b), hi = Math.max(a, b);
    m.paint(GREY); pad(k, e, lo, hi, y, t - 0.16, 0.2);
    glass(k, e, lo + 0.13, hi - 0.13, y + 0.5, y + o.h - 0.05, 0.21, 0x8c9292, 1, 1);
    m.paint(STONE); mass(k, d < 0 ? 'flt' : 'frt', e, c + d * 1.35 - 0.25, c + d * 1.35 + 0.25, o.ground - 0.6, y - 0.1, 0, 1.5, 1);
    if (!k.lod) { m.paint(S(0x222222, SURF.metal)).ebox(e, c + d * 1.35 - 0.07, c + d * 1.35 + 0.07, y - 0.1, y + 0.3, 1.2, 1.34, 1); m.paint(S(0xffd9a0, SURF.lamp)).ebox(e, c + d * 1.35 - 0.05, c + d * 1.35 + 0.05, y + 0.02, y + 0.22, 1.34, 1.35); }
  }
  m.paint(GREY); pad(k, e, c - o.w / 2 - 0.05, c + o.w / 2 + 0.05, y + o.h, t - 0.16, 0.2);
  if (!k.lod) m.paint(S(0xffd9a0, SURF.lamp)).faceTo([P(c - 0.07, t + 0.12, 0.37), P(c + 0.07, t + 0.12, 0.37), P(c + 0.07, t + 0.32, 0.37), P(c - 0.07, t + 0.32, 0.37)], e.nx, 0, e.nz);
}

function build(k: MassSite) {
  const w = k.detail.walls.find((w) => w.e.nz > 0.9), o = k.doors.find((d) => d.main);
  if (!w || !o) return;
  const e = w.e, c = e.len / 2, g = k.mass.y0, top = k.mass.y1, m = k.m;
  for (const d of [-3.5, 3.5]) bay(k, e, c + d);
  entry(k, o);
  if (k.col) return;
  for (const d of [-3.5, 0, 3.5]) {
    const s = c + d, y0 = g + 4.2, y1 = g + 5.6;
    win(k, e, s, y0, 0.95, 1.4, 1, GREY);
    if (k.lod === 2) continue;
    m.paint(SHUT);
    pad(k, e, s - 1.02, s - 0.6, y0 - 0.05, y1 + 0.1, 0.05); pad(k, e, s + 0.6, s + 1.02, y0 - 0.05, y1 + 0.1, 0.05);
  }
  if (k.lod === 2) return;
  for (const d of [-3.5, 3.5]) glass(k, e, c + d - 0.45, c + d + 0.45, g + 0.08, g + 0.4, 0.08, GREY.c, 3, 1);
  m.paint(STONE);
  pad(k, e, -0.04, 0.45, g - 0.5, top, 0.04); pad(k, e, e.len - 0.45, e.len + 0.04, g - 0.5, top, 0.04);
  m.paint(GREY); pad(k, e, 0.45, e.len - 0.45, top - 0.3, top, 0.06);
  if (k.lod) return;
  for (const s of [0.55, e.len - 0.55]) m.ebox(e, s - 0.05, s + 0.05, g, top - 0.1, 0.04, 0.13, 3);
}

export default { id: 'osm:way/904620228', keepCorrections: true, draw: build, collide: build } satisfies Site;
