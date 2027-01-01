
import { SURF, at, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const FRAME: Surf = { s: SURF.plain, c: 0x3e322a };
const UNIT: Surf = { s: SURF.plain, c: 0x9c9e9c };
const SLAT: Surf = { s: SURF.plain, c: 0x626464 };
const HOOD: Surf = { s: SURF.plain, c: 0x34312f };
const DARK: Surf = { s: SURF.plain, c: 0x2c2e32 };
const PALE: Surf = { s: SURF.plain, c: 0xb8b6b0 };
const STEEL: Surf = { s: SURF.metal, c: 0xa8acae };
const WALK: Surf = { s: SURF.concrete, c: 0x969288 };
const TAR: Surf = { s: SURF.membrane, c: 0x4c4b4a };
const LINE: Surf = { s: SURF.plain, c: 0xc4b070 };
const face = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const glazed = (w: Wall) => Math.abs(w.e.nz) > 0.5 && w.e.len > 12;
const pairs = (e: Edge) => (e.len > 20 ? 3 : 2);

function pave(k: MassSite, e: Edge, a: number, b: number, o0: number, o1: number, lift: number, cell = 2.5) {
  if (k.lod) cell = 8;
  const P = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + lift, z]; };
  const ns = Math.max(1, Math.ceil((b - a) / cell)), no = Math.max(1, Math.ceil((o1 - o0) / cell));
  for (let i = 0; i < ns; i++) for (let j = 0; j < no; j++) {
    const s0 = a + ((b - a) * i) / ns, s1 = a + ((b - a) * (i + 1)) / ns, p = o0 + ((o1 - o0) * j) / no, q = o0 + ((o1 - o0) * (j + 1)) / no;
    k.m.faceTo([P(s0, p), P(s1, p), P(s1, q), P(s0, q)], 0, 1, 0);
  }
}

function lobby(k: MassSite, d: Door) {
  const e = d.wall.e, m = k.m, mod = e.len / 3, a = mod + 0.6, b = 2 * mod - 0.6;
  const top = k.mass.y0 + 3.25, lo = top - 0.45, dep = 1.7, val = 0.2;
  const n = k.lod === 0 ? 28 : k.lod === 1 ? 12 : 1, st = (b - a) / n, edge = (i: number) => a + (i + (i % 2 ? 0.4 : 0)) * st;
  for (let i = 0; i < n; i++) {
    const s = edge(i), t = i === n - 1 ? b : edge(i + 1);
    m.paint(i % 2 ? PALE : DARK);
    const q = [at(e, s, top, 0), at(e, t, top, 0), at(e, t, lo, dep), at(e, s, lo, dep)];
    m.faceTo(q, e.nx, 1, e.nz);
    if (k.lod === 0) m.faceTo(q, -e.nx, -1, -e.nz);
    face(k, e, s, t, lo - val, lo, dep);
    if (k.lod === 0) m.faceTo([at(e, s, lo - val, dep), at(e, t, lo - val, dep), at(e, t, lo, dep), at(e, s, lo, dep)], -e.nx, 0, -e.nz);
  }
  if (k.lod === 2) return;
  if (k.lod === 1) m.faceTo([at(e, a, top - 0.02, 0), at(e, b, top - 0.02, 0), at(e, b, lo - 0.02, dep), at(e, a, lo - 0.02, dep)], -e.nx, -1, -e.nz);
  m.paint(PALE).ebox(e, a - 0.05, b + 0.05, top - 0.08, top + 0.12, 0, 0.2);
  m.paint(STEEL).ebox(e, a, b, lo - 0.03, lo + 0.05, dep - 0.06, dep + 0.03);
  if (k.lod === 0) for (const s of [a + 0.5, b - 0.5]) m.beam(at(e, s, lo - 0.05, 0.05), at(e, s, lo - 0.02, dep - 0.05), 0.05);
  const y = d.ground + d.rise, l = d.s - d.w / 2, r = d.s + d.w / 2;
  m.paint(FRAME).relief(e, l - 0.12, l, y, y + d.h, 0.06);
  m.relief(e, r, r + 0.12, y, y + d.h, 0.06); m.relief(e, l - 0.12, r + 0.12, y + d.h, y + d.h + 0.12, 0.06);
  m.paint(WALK); pave(k, e, mod + 0.4, 2 * mod - 0.4, 0, 3.2, 0.06);
  pave(k, e, d.s - 2.6, d.s - 0.6, 3.2, 11.6, 0.06);
}

function corner(k: MassSite, d: Door) {
  const e = d.wall.e, m = k.m, y = d.ground + d.rise + d.h + 0.2, a = d.s - d.w / 2 - 0.35, b = e.len, dep = 1.1, hi = y + 0.9;
  const P = (s: number, yy: number, o: number) => at(e, s, yy, o);
  m.paint(HOOD);
  m.faceTo([P(a, hi, 0), P(b, hi, 0), P(b, y + 0.15, dep), P(a, y + 0.15, dep)], e.nx, 1, e.nz);
  m.faceTo([P(a, y, 0), P(b, y, 0), P(b, y, dep), P(a, y, dep)], 0, -1, 0);
  face(k, e, a, b, y, y + 0.15, dep);
  m.faceTo([P(a, y, 0), P(a, y, dep), P(a, y + 0.15, dep), P(a, hi, 0)], -e.tx, 0, -e.tz);
  if (k.lod === 2) return;
  m.paint(WALK);
  pave(k, e, -0.2, e.len, 0, 2.0, 0.06);
  pave(k, e, e.len - 2.0, e.len, 2.0, 10.4, 0.06);
  if (k.lod) return;
  const g = (s: number) => k.groundY(...pt2(e, s, 0.15)), r0 = 0.5, r1 = a - 0.3;
  m.paint(STEEL);
  m.beam(P(r0, g(r0) + 0.95, 0.15), P(r1, g(r1) + 0.95, 0.15), 0.05);
  for (const s of [r0 + 0.1, (r0 + r1) / 2, r1 - 0.1]) m.beam(P(s, g(s), 0.15), P(s, g(s) + 0.95, 0.15), 0.05);
  m.paint({ s: SURF.lamp, c: 0xfff0d0 }).ebox(e, d.s - 0.15, d.s + 0.15, y - 0.05, y, 0.45, 0.75, 2);
}

function pier(k: MassSite, e: Edge, s: number, wd: number, back: number, surf: Surf) {
  const a = Math.max(0, s - wd / 2), b = Math.min(e.len, s + wd / 2), y0 = k.mass.y0 - 0.8;
  k.m.paint(surf);
  if (k.lod === 2) { face(k, e, a, b, y0, k.top, 0.25); return; }
  if (k.lod === 1) { k.m.relief(e, a, b, y0, k.top, 0.3); return; }
  k.m.ebox(e, a, b, y0, k.top, back, 0.3, 1);
}

function parking(k: MassSite, e: Edge, p: { s0: number; s1: number; top: number }) {
  const m = k.m, sw = (p.s1 - p.s0) / 4;
  if (e.nz < 0) { m.paint(TAR); pave(k, e, p.s0, p.s1, -0.2, 6.6, 0.07); }
  if (k.lod) return;
  for (const i of [1, 3]) { const s = p.s0 + i * sw; m.paint(LINE); pave(k, e, s - 0.06, s + 0.06, -7.5, -1.5, 0.08); }
  for (let i = 0; i < 4; i++) {
    const s = p.s0 + i * sw, g = k.groundY(...pt2(e, s + sw / 2, -7));
    m.paint(WALK).ebox(e, s + 0.7, s + sw - 0.7, g - 0.2, g + 0.2, -7.1, -6.9, 1);
  }
  for (const i of [1, 3]) m.paint({ s: SURF.lamp, c: 0xfff0d0 }).ebox(e, p.s0 + i * sw - 0.6, p.s0 + i * sw + 0.6, p.top - 0.08, p.top, -4.1, -3.9, 2);
}

function cooler(k: MassSite, e: Edge, s: number, y: number) {
  const m = k.m, w = 0.62, h = 0.42;
  m.paint(UNIT);
  if (k.lod) { face(k, e, s, s + w, y, y + h, 0.05); return; }
  m.relief(e, s, s + w, y, y + h, 0.07, true);
  m.paint(SLAT);
  for (let i = 0; i < 4; i++) face(k, e, s + 0.06, s + w - 0.06, y + 0.06 + i * 0.085, y + 0.1 + i * 0.085, 0.08);
}

function weather(k: MassSite, e: Edge, y0: number, surf: Surf) {
  const m = k.m, ns = Math.round(e.len / 1.6), ny = Math.round((k.top - y0) / 1.6), seed = e.a[0] * 0.37 + e.a[1] * 0.11;
  const id: number[] = [];
  m.paint(surf);
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= ns; i++) {
    const s = (e.len * i) / ns, y = y0 + ((k.top - y0) * j) / ny, [x, , z] = at(e, s, y, 0.012);
    const v = Math.sin(s * 0.9 + seed) * Math.sin(y * 0.7 + seed * 2) + 0.6 * Math.sin(s * 1.9 - y * 1.3 + seed) + 0.4 * Math.sin(s * 3.1 + y * 2.3);
    m.col = shade(surf.c, 1 - 0.16 * Math.min(1, Math.max(0, v * 0.8)));
    id.push(m.v(x, y, z, e.nx, 0, e.nz, s, y - k.mass.y0));
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < ns; i++) { const q = j * (ns + 1) + i; m.q(id[q], id[q + 1], id[q + ns + 2], id[q + ns + 1]); }
}

function dress(k: MassSite) {
  const { m, mass, detail } = k, st = detail.style, y = mass.y1;
  m.paint({ s: st.wall.s, c: 0x8a6450 }).box(1603, y, -160.5, 6, 0.9, 2.6);
  m.paint({ s: SURF.membrane, c: 0x7a5a4a }).box(1603, y + 0.9, -160.5, 6.1, 0.08, 2.7);
  for (const d of k.doors) if (d.main && d.wall.e.nz < -0.5) lobby(k, d); else if (!d.main && d.wall.e.nx < -0.5) corner(k, d);
  const brick: Surf = { s: st.wall.s, c: shade(st.wall.c, 0.95) };
  for (const w of detail.walls) {
    const e = w.e;
    if (k.lod === 0) m.paint({ s: SURF.metal, c: 0x6e665c }).relief(e, 0, e.len, k.top - 0.1, k.top + 0.02, 0.04, true);
    if (!glazed(w)) {
      if (k.lod === 0) weather(k, e, D.doorsOn(k, w).length ? mass.y0 + 3.6 : mass.y0 - 0.6, w.style.wall);
      continue;
    }
    const n = pairs(e), mod = e.len / n, portal = w.fit?.portals[0];
    for (let i = 1; i < n; i++) pier(k, e, i * mod, 0.5, portal ? -0.8 : 0, brick);
    if (e.nz < 0 && k.lod < 2) { pier(k, e, 0.3, 0.6, 0, brick); pier(k, e, e.len - 0.3, 0.6, 0, brick); }
    if (k.lod === 2) continue;
    if (portal) parking(k, e, portal);
    const wins = D.windows(k, w);
    for (const o of wins) if (o.col === 1 && o.floor > 0) cooler(k, e, o.s1 + 0.12, o.y0 + 0.5);
    if (k.lod) continue;
    D.sill(k, wins, { kind: 'brick', h: 0.08, d: 0.06, ext: 0.05, color: brick });
    m.paint(FRAME);
    for (const o of wins) {
      const f = 0.06;
      face(k, e, o.s0 - f, o.s1 + f, o.y1, o.y1 + f, 0.03);
      face(k, e, o.s0 - f, o.s0, o.y0, o.y1, 0.03); face(k, e, o.s1, o.s1 + f, o.y0, o.y1, 0.03);
    }
  }
}

export default {
  id: 'osm:way/904629491',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', noSign: true });
    for (const det of model.detail ?? []) for (const h of det.hollows ?? []) h.postSurf = { s: det.style.wall.s, c: shade(det.style.wall.c, 0.95) };
  },
  draw: dress,
} satisfies Site;
