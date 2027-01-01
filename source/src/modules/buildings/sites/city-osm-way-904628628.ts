import { FIN } from '../realism/roofwork-kit.ts';
import { SURF, MODE, TRIM, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Door } from './_api.ts';
import * as D from './_city-0-kit.ts';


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

function pave(k: MassSite, path: [number, number, number][], surf: Surf, lift = 0.05, end = lift) {
  if (k.col || k.lod > 1) return;
  const m = k.m, step = k.lod ? 6 : 2, pts: [number, number, number][] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 1; j <= n; j++) { const t = j / n; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  const last = pts[pts.length - 1];
  const rows = pts.map(([x, z, w], i) => {
    const up = lift + (end - lift) * Math.max(0, 1 - Math.hypot(x - last[0], z - last[1]) / 2.5);
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
    const cols = w > 2.5 ? 2 : 1, row: P3[] = [];
    for (let c = 0; c <= cols; c++) { const o = (c / cols - 0.5) * w, px = x + nx * o, pz = z + nz * o; row.push([px, k.groundY(px, pz) + up, pz]); }
    return { row, nx, nz };
  });
  m.paint(surf);
  for (let i = 1; i < rows.length; i++) {
    const A = rows[i - 1].row, B = rows[i].row, n = A.length - 1;
    for (let c = 0; c < n; c++) m.faceTo([A[c], A[c + 1], B[c + 1], B[c]], 0, 1, 0);
    if (k.lod === 0) for (const [c, g] of [[0, -1], [n, 1]]) m.faceTo([A[c], B[c], [B[c][0], B[c][1] - 0.4, B[c][2]], [A[c][0], A[c][1] - 0.4, A[c][2]]], rows[i].nx * g, 0, rows[i].nz * g);
  }
}

const WHITE = S(0xf1efe9), CONC = S(0xa8a398, SURF.concrete), DECK = S(0x8a8478, SURF.wood), SKIRT = S(0x8c877e, SURF.concrete);
const ZF = 15.8, DEPTH = 3.1;

function porch(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, P = frameOf(e), B = k.mass.y0, L = e.len, st = k.detail.style;
  const y = d.ground + d.rise, ceil = B + 3.42, lip = DEPTH + 0.35, y0 = B + 3.64, y1 = k.mass.y1, fall = (y1 - y0) / lip;
  const a = d.s - 1.1, b = d.s + 1.1;
  const [gx, gz] = pt2(e, d.s, DEPTH + 0.8), g = Math.min(k.groundY(gx, gz), y - 0.2);
  const l = -0.45, r = L + 0.45, top = (o: number) => y0 + fall * (lip - o);
  const posts = [0.2, a - 0.15, b + 0.15, L - 0.2], po = DEPTH - 0.2;
  if (k.lod === 2 && !k.col) {
    m.paint(DECK); skin(k, e, 't', 0, L, y, y, 0, DEPTH);
    m.paint(WHITE); for (const s of posts) flat(k, e, s - 0.14, s + 0.14, y, ceil, po);
    m.paint(st.roof).faceTo([P(l, y0, lip), P(r, y0, lip), P(r, y1, 0), P(l, y1, 0)], e.nx, 3, e.nz);
    return;
  }
  m.paint(SKIRT); mass(k, 'flr', e, 0, L, g - 0.8, y - 0.08, 0, DEPTH, 3);
  m.paint(DECK); mass(k, 'ft', e, -0.03, L + 0.03, y - 0.08, y, 0, DEPTH + 0.03, 0);
  m.paint(CONC);
  const end = flight(k, e, a, b, g, y, DEPTH);
  m.paint(WHITE);
  for (const s of posts) {
    mass(k, 'flr', e, s - 0.12, s + 0.12, y, ceil - 0.2, po - 0.12, po + 0.12, 3);
    if (!k.lod && !k.col) { m.ebox(e, s - 0.16, s + 0.16, y, y + 0.3, po - 0.16, po + 0.16, 1); m.ebox(e, s - 0.15, s + 0.15, ceil - 0.34, ceil - 0.24, po - 0.15, po + 0.15, 2); }
  }
  if (!k.col) {
    for (const [p, q] of [[posts[0], posts[1]], [posts[2], posts[3]]]) D.railing(k, d.wall, { path: [[p, y, po], [q, y, po]], kind: 'picket', h: 0.85, color: WHITE });
    for (const s of [posts[0], posts[3]]) D.railing(k, d.wall, { path: [[s, y, 0], [s, y, po]], kind: 'picket', h: 0.85, color: WHITE });
    pave(k, [[...pt2(e, d.s, end - 0.1), 1.8], [...pt2(e, d.s, end + 0.8), 1.5], [1287.6, 9.9, 1.3], [1286.7, 8.8, 1.3], [1286.3, 7.4, 1.3], [1286.3, 3.6, 1.3]], CONC, 0.06);
  }
  if (k.col) return;
  const th = 0.2, under = (o: number) => top(o) - th;
  m.paint(WHITE);
  mass(k, 'f', e, 0.05, L - 0.05, ceil - 0.24, under(po) + 0.02, po - 0.1, po + 0.1, 2);
  m.faceTo([P(l, under(0), 0), P(r, under(0), 0), P(r, under(lip), lip), P(l, under(lip), lip)], 0, -1, 0);
  flat(k, e, l, r, under(lip), y0, lip);
  for (const [s, dir] of [[l, -1], [r, 1]]) {
    m.faceTo([P(s, under(0), 0), P(s, under(lip), lip), P(s, y0, lip), P(s, top(0), 0)], e.tx * dir, 0, e.tz * dir);
  }
  for (const [p, q] of [[l, 0], [L, r]]) m.faceTo([P(p, under(0), 0), P(q, under(0), 0), P(q, y1, 0), P(p, y1, 0)], -e.nx, 0, -e.nz);
  m.paint(st.roof, k.fine ? FIN.slope : 0).faceTo([P(l, y0, lip), P(r, y0, lip), P(r, y1, 0), P(l, y1, 0)], e.nx, 3, e.nz);
}

function dormer(k: MassSite, e: Edge) {
  const m = k.m, P = frameOf(e), B = k.mass.y0, st = k.detail.style, c = e.len / 2;
  const hw = 2.6, f = -0.4, back = -6.0, foot = B + 4.5, y = B + 6.9, rise = 1.45, ov = 0.3, drop = (rise / hw) * ov;
  m.paint(st.wall).faceTo([P(c - hw, foot, f), P(c + hw, foot, f), P(c + hw, y, f), P(c, y + rise, f), P(c - hw, y, f)], e.nx, 0, e.nz);
  for (const d of [-1, 1]) m.faceTo([P(c + d * hw, foot, f), P(c + d * hw, foot, back), P(c + d * hw, y, back), P(c + d * hw, y, f)], e.tx * d, 0, e.tz * d);
  for (const d of [-1, 1]) {
    const q = (dn: number) => [P(c + d * (hw + ov), y - drop - dn, back), P(c + d * (hw + ov), y - drop - dn, f + ov), P(c, y + rise + 0.06 - dn, f + ov), P(c, y + rise + 0.06 - dn, back)];
    m.paint(st.roof, k.fine ? FIN.slope : 0).faceTo(q(0), e.tx * d, 1.5, e.tz * d);
    if (k.lod === 2) continue;
    m.paint(WHITE).faceTo(q(0.14), 0, -1, 0);
    m.faceTo([P(c + d * (hw + ov), y - drop - 0.16, f + ov), P(c, y + rise - 0.12, f + ov), P(c, y + rise + 0.08, f + ov), P(c + d * (hw + ov), y - drop + 0.02, f + ov)], e.nx, 0, e.nz);
    m.faceTo([P(c + d * (hw + ov), y - drop - 0.16, back), P(c + d * (hw + ov), y - drop - 0.16, f + ov), P(c + d * (hw + ov), y - drop, f + ov), P(c + d * (hw + ov), y - drop, back)], e.tx * d, 0, e.tz * d);
  }
  const F = edgeAB(pt2(e, 0, f), pt2(e, e.len, f));
  if (k.lod < 2) win(k, F, c, B + 5.2, 2.7, 1.4, 3, WHITE);
  if (k.lod === 0) { m.paint(WHITE); for (const s of [c - hw, c + hw - 0.14]) m.relief(F, s, s + 0.14, B + 4.7, y, 0.03); }
}

function build(k: MassSite) {
  if (k.mass.part === 1) {
    pave(k, [[1306.9, 22.4, 6.2], [1314.6, 22.4, 6.6]], CONC, 0.07, 0.03);
    return;
  }
  if (k.mass.part !== 0) return;
  const d = D.mainDoor(k);
  if (!d) return;
  porch(k, d);
  if (k.col) return;
  dormer(k, d.wall.e);
  D.entrance(k, d, { kind: 'casing', head: 'plain', sidelights: true, color: WHITE });
  D.surround(k, D.windows(k, d.wall), { sill: 'wood', head: 'cap', casing: 0.1 });
}

export default {
  id: 'osm:way/904628628', keepCorrections: true,
  arrange(city, model, reg) {
    const R = model.detail?.[0]?.roof;
    if (R) R.eaves = R.eaves.filter((v) => v.rake || v.q.some((p) => p[2] > ZF + 0.5));
    D.prepare(city, model, reg, { doors: 'main', noSteps: true });
  },
  draw: build, collide: build,
} satisfies Site;
