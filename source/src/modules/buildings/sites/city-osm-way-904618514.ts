import { SURF, MODE, TRIM, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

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
let RAILC = 0;
function strip(k: MassSite, e: Edge, s0: number, o0: number, s1: number, o1: number, y0: number, y1: number, t: number) {
  const q = [at(e, s0, y0, o0), at(e, s1, y1, o1), at(e, s1, y1 + t, o1), at(e, s0, y0 + t, o0)];
  const nx = e.tx * (o1 - o0) - e.nx * (s1 - s0), nz = e.tz * (o1 - o0) - e.nz * (s1 - s0);
  if (k.lod && !k.col) {
    const out = Math.abs(s1 - s0) > Math.abs(o1 - o0) ? nx * e.nx + nz * e.nz : (nx * e.tx + nz * e.tz) * ((s0 + s1) / 2 - RAILC);
    const g = out < 0 ? -1 : 1;
    k.m.faceTo(q, nx * g, 0, nz * g);
    return;
  }
  k.m.faceTo(q, nx, 0, nz); k.m.faceTo(q, -nx, 0, -nz);
}
function railing(k: MassSite, e: Edge, s0: number, o0: number, y0: number, s1: number, o1: number, y1: number, gap = 0.14, h = 0.9, bar = 0.03) {
  const L = Math.hypot(s1 - s0, o1 - o0), n = Math.max(1, Math.round(L / gap));
  const P = (t: number, y: number) => at(e, s0 + (s1 - s0) * t, y0 + (y1 - y0) * t + y, o0 + (o1 - o0) * t);
  if (k.lod) { strip(k, e, s0, o0, s1, o1, y0 + h - 0.06, y1 + h - 0.06, 0.07); strip(k, e, s0, o0, s1, o1, y0 + 0.1, y1 + 0.1, 0.06); }
  else { k.m.beam(P(0, h), P(1, h), 0.06); k.m.beam(P(0, 0.12), P(1, 0.12), 0.04); }
  for (let i = 0; i <= n; i++) {
    const end = i === 0 || i === n;
    if (k.lod && (!end || (i === 0 && o0 < 0.1))) continue;
    const t = i / n, hw = (end ? 0.03 : bar / 2) / L, y = y0 + (y1 - y0) * t;
    const A = Math.max(0, t - hw), B = Math.min(1, t + hw);
    strip(k, e, s0 + (s1 - s0) * A, o0 + (o1 - o0) * A, s0 + (s1 - s0) * B, o0 + (o1 - o0) * B, y + (end ? 0 : 0.12), y + (end ? 0 : 0.12), end ? h : h - 0.12);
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
function boards(k: MassSite, y0: number, y1: number, surf: Surf, w = 0.14) {
  if (k.lod) return;
  k.m.paint(surf);
  for (const W of k.detail.walls) if (!W.ring) for (const r of W.runs) {
    if (r.hide > y0) continue;
    if (r.s0 < 0.05) k.m.relief(W.e, -0.03, w, y0, y1, 0.03);
    if (r.s1 > W.e.len - 0.05) k.m.relief(W.e, W.e.len - w, W.e.len + 0.03, y0, y1, 0.03);
  }
}


const WHITE = S(0xf0eee8), CONC = S(0xa8a49c, SURF.concrete), IRON = S(0x1e1f21, SURF.metal);

function main(k: MassSite) {
  const w = k.detail.walls.find((w) => w.e.nz > 0.9);
  if (!w) return;
  const e = w.e, g = k.mass.y0, top = k.mass.y1, c = 2.3, P = frameOf(e), m = k.m, st = k.detail.style;
  const a = c - 1.15, b = c + 1.15, head = g + 6.55, back = -2.6, rear = head + 0.45;
  m.paint(st.wall);
  flat(k, e, a, b, top - 0.05, head, 0.01);
  for (const [s, d] of [[a, -1], [b, 1]]) m.faceTo([P(s, top - 0.1, 0), P(s, top - 0.1, back), P(s, rear, back), P(s, head, 0)], e.tx * d, 0, e.tz * d);
  const R = (dn: number) => [P(a - 0.25, head - 0.03 - dn, 0.35), P(b + 0.25, head - 0.03 - dn, 0.35), P(b + 0.25, rear + 0.03 - dn, back), P(a - 0.25, rear + 0.03 - dn, back)];
  m.paint(st.roof).faceTo(R(0), 0, 1, 0);
  if (k.col) return;
  win(k, e, c, g + 1.65, 1.8, 1.5, 2, WHITE);
  win(k, e, c, g + 4.75, 1.7, 1.4, 2, WHITE, 0.03);
  if (k.lod === 2) return;
  m.paint(WHITE).faceTo(R(0.14), 0, -1, 0);
  mass(k, 'f', e, a - 0.25, b + 0.25, head - 0.18, head - 0.02, 0.3, 0.36);
  if (k.lod) return;
  padAt(k, e, a, a + 0.1, top, head - 0.15, 0.01, 0.03); padAt(k, e, b - 0.1, b, top, head - 0.15, 0.01, 0.03);
  boards(k, g, top, WHITE, 0.12);
}

function wing(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o) return;
  const e = o.wall.e, g = k.mass.y0, y = o.ground + o.rise + 0.02, m = k.m, D = 1.5;
  const a = o.s - 0.75, b = o.s + 0.75, end = e.len + 0.3;
  m.paint(CONC); mass(k, 'flrt', e, a, end, o.ground - 0.6, y, 0, D, 1);
  const foot = flight(k, e, a, b, o.ground, y, D);
  if (k.col) return;
  win(k, e, 3.3, g + 2.15, 0.85, 1.3, 1, WHITE);
  win(k, e, e.len / 2, g + 4.95, 0.85, 1.15, 1, WHITE);
  if (k.lod === 2) return;
  m.paint(IRON); RAILC = (a + end) / 2;
  railing(k, e, b + 0.05, D - 0.06, y, end - 0.06, D - 0.06, y);
  railing(k, e, end - 0.06, 0.06, y, end - 0.06, D - 0.06, y);
  railing(k, e, a + 0.06, 0.3, y, a + 0.06, D - 0.06, y);
  railing(k, e, a + 0.06, D - 0.06, y, a + 0.06, foot + 0.2, o.ground + 0.1);
  RAILC = (a + b) / 2;
  railing(k, e, b + 0.05, D - 0.06, y, b - 0.06, foot + 0.2, o.ground + 0.1);
  if (k.lod) return;
  m.paint(WHITE);
  pad(k, e, o.s - o.w / 2 - 0.16, o.s - o.w / 2, y, y + o.h, 0.19); pad(k, e, o.s + o.w / 2, o.s + o.w / 2 + 0.16, y, y + o.h, 0.19);
  pad(k, e, o.s - o.w / 2 - 0.16, o.s + o.w / 2 + 0.16, y + o.h, y + o.h + 0.18, 0.19);
  m.paint(IRON).relief(e, 2.1, 2.55, g + 2.0, g + 2.18, 0.12);
  boards(k, g, k.mass.y1, WHITE, 0.12);
}

const build = (k: MassSite) => (k.mass.part === 0 ? main(k) : k.mass.part === 1 ? wing(k) : undefined);
export default { id: 'osm:way/904618514', keepCorrections: true, draw: build, collide: build } satisfies Site;
