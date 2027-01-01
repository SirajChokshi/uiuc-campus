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
function hood(k: MassSite, e: Edge, c: number, hw: number, y: number, rise: number, out: number, roof: Surf, face: Surf, trim: Surf, th = 0.18, ov = 0.15) {
  const P = frameOf(e), m = k.m, W = hw + ov, drop = (rise / hw) * ov, O = out + ov;
  m.paint(trim); mass(k, k.lod > 1 ? 'f' : 'flrb', e, c - hw, c + hw, y - th, y, 0, out);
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
function boards(k: MassSite, y0: number, y1: number, surf: Surf, w = 0.14) {
  if (k.lod) return;
  k.m.paint(surf);
  for (const W of k.detail.walls) if (!W.ring) for (const r of W.runs) {
    if (r.hide > y0) continue;
    if (r.s0 < 0.05) k.m.relief(W.e, -0.03, w, y0, y1, 0.03);
    if (r.s1 > W.e.len - 0.05) k.m.relief(W.e, W.e.len - w, W.e.len + 0.03, y0, y1, 0.03);
  }
}


const WHITE = S(0xf2f1ed), WOOD = S(0x8a6a4c, SURF.wood), BRICK = S(0x7a4a40, SURF.brick);

function post(k: MassSite, e: Edge, s: number, o: number, y0: number, y1: number, r = 0.12) {
  const m = k.m.paint(WHITE);
  mass(k, k.lod > 1 ? 'flr' : 'fklr', e, s - r, s + r, y0, y1, o - r, o + r, 3);
  if (k.lod === 0 && !k.col) { m.ebox(e, s - r - 0.04, s + r + 0.04, y0, y0 + 0.25, o - r - 0.04, o + r + 0.04, 1); m.ebox(e, s - r - 0.04, s + r + 0.04, y1 - 0.14, y1, o - r - 0.04, o + r + 0.04, 2); }
}

function entry(k: MassSite, o: Door) {
  const e = o.wall.e, c = o.s, y = o.ground + o.rise + 0.02, m = k.m, HW = 1.75, D = 1.5, top = y + 2.5;
  m.paint(WOOD); mass(k, 'flrt', e, c - HW, c + HW, o.ground - 0.6, y, 0, D, 1);
  flight(k, e, c - 1.2, c + 1.2, o.ground, y, D);
  for (const d of [-1, 1]) post(k, e, c + d * (HW - 0.2), D - 0.2, y, top);
  if (k.col) return;
  hood(k, e, c, HW + 0.05, top + 0.25, 0.85, D + 0.05, k.detail.style.roof, WHITE, WHITE, 0.25, 0.2);
  if (k.lod === 2) return;
  m.paint(WHITE); RAILC = c;
  for (const d of [-1, 1]) railing(k, e, c + d * (HW - 0.2), 0.05, y, c + d * (HW - 0.2), D - 0.3, y, 0.15, 0.85, 0.04);
  const a = c + o.w / 2 + 0.12;
  pad(k, e, a - 0.05, a + 0.5, y, y + o.h + 0.12, 0.12);
  glass(k, e, a + 0.05, a + 0.4, y + 0.5, y + o.h - 0.05, 0.13, 0x2a3550, 1, 1);
}

function side(k: MassSite) {
  const w = k.detail.walls.find((w) => !w.ring && w.e.nx > 0.9);
  if (!w) return;
  const e = w.e, m = k.m, Z = (z: number) => (z - e.a[1]) * e.tz, P = frameOf(e);
  const a = Math.min(Z(651.6), Z(656.0)), b = Math.max(Z(651.6), Z(656.0)), out = 2.9;
  const g = k.mass.y0, y = g + 0.5, top = g + 3.25, beam = top + 0.22, posts = [a + 0.22, b - 0.22];
  m.paint(WOOD); mass(k, 'flrt', e, a, b, g - 0.6, y, 0, out, 1);
  if (k.col) { for (const s of posts) m.ebox(e, s - 0.2, s + 0.2, y, top, out - 0.4, out, 3); return; }
  m.paint(WHITE); mass(k, k.lod > 1 ? 'flr' : 'flrb', e, a - 0.1, b + 0.1, top, beam, 0, out + 0.1, 0);
  const mid = (a + b) / 2, R = 0.9, ov = 0.3, A = a - ov, B = b + ov, O = out + ov, ridge = O - (B - A) / 2;
  m.paint(k.detail.style.roof);
  m.faceTo([P(A, beam, 0), P(A, beam, O), P(mid, beam + R, ridge), P(mid, beam + R, 0)], -e.tx, 1, -e.tz);
  m.faceTo([P(B, beam, 0), P(B, beam, O), P(mid, beam + R, ridge), P(mid, beam + R, 0)], e.tx, 1, e.tz);
  m.faceTo([P(A, beam, O), P(B, beam, O), P(mid, beam + R, ridge)], e.nx, 1, e.nz);
  if (k.lod === 2) return;
  m.paint(WHITE).faceTo([P(A, beam - 0.01, 0), P(B, beam - 0.01, 0), P(B, beam - 0.01, O), P(A, beam - 0.01, O)], 0, -1, 0);
  RAILC = mid;
  for (const s of posts) {
    m.paint(BRICK); mass(k, 'flr', e, s - 0.22, s + 0.22, g - 0.6, y + 0.55, out - 0.44, out, 1);
    m.paint(WHITE); mass(k, 'flrt', e, s - 0.26, s + 0.26, y + 0.55, y + 0.63, out - 0.48, out + 0.04, 0);
    post(k, e, s, out - 0.22, y + 0.63, top, 0.13);
    railing(k, e, s, 0.05, y, s, out - 0.44, y, 0.15, 0.85, 0.04);
  }
  railing(k, e, posts[0] + 0.22, out - 0.22, y, posts[1] - 0.22, out - 0.22, y, 0.15, 0.85, 0.04);
}

function build(k: MassSite) {
  const g = k.mass.y0, N = k.detail.walls.find((w) => w.e.nz < -0.9)!.e;
  if (k.mass.part === 1) { if (!k.col) { win(k, N, N.len / 2, g + 1.3, 1.7, 1.5, 2, WHITE); boards(k, g + 0.6, k.mass.y1, WHITE); } return; }
  const o = k.doors.find((d) => d.main);
  if (o) entry(k, o);
  side(k);
  if (k.col) return;
  const c = N.len / 2;
  for (const d of [-3.6, 3.6]) { win(k, N, c + d, g + 1.3, 2.6, 1.55, 3, WHITE, 0.02, 3, 2); win(k, N, c + d, g + 4.25, 1.9, 1.45, 2, WHITE, 0.02, 3, 2); }
  win(k, N, c, g + 5.05, 0.7, 0.55, 1, WHITE, 0.02, 1, 1);
  const E = k.detail.walls.find((w) => w.e.nx > 0.9)!.e;
  win(k, E, 2.1, g + 1.3, 1.8, 1.55, 2, WHITE); win(k, E, 2.1, g + 4.25, 1.8, 1.45, 2, WHITE); win(k, E, 6.3, g + 4.25, 1.8, 1.45, 2, WHITE);
  if (k.lod === 0) for (const d of [-2.4, 2.4]) glass(k, N, c + d - 0.4, c + d + 0.4, g + 0.12, g + 0.45, 0.1, WHITE.c, 2, 1);
  boards(k, g + 0.6, k.mass.y1, WHITE, 0.16);
}

export default { id: 'osm:way/897350658', keepCorrections: true, draw: build, collide: build } satisfies Site;
