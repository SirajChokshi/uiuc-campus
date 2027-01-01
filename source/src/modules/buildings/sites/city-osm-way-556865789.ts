import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type Model, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as K from './_city-0-kit.ts';

const plain = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) =>
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
const front = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const back = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) =>
  m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)], -e.nx, 0, -e.nz);
const slat = (m: MeshBuf, e: Edge, s: number, w: number, y0: number, y1: number, o0: number, o1: number) => {
  front(m, e, s - w / 2, s + w / 2, y0, y1, o1); cheek(m, e, s - w / 2, y0, y1, o0, o1, -1); cheek(m, e, s + w / 2, y0, y1, o0, o1, 1);
};
function lights(w: Wall, doors: Door[]) {
  const out: { c: number; hw: number; y0: number; y1: number }[] = [];
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || !p.id || Math.abs(p.depth) > 0.01) continue;
    for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) {
      const c = p.a + (i + 0.5) * p.bw, hw = Math.min(p.win.w, p.bw) / 2, y0 = p.base + r * p.win.floorH + p.win.sill, y1 = y0 + p.win.h;
      if (doors.some((o) => o.wall === w && Math.abs(o.s - c) < o.w / 2 + hw + 0.3 && y0 < o.ground + o.rise + o.h + 0.5)) continue;
      out.push({ c, hw, y0, y1 });
    }
  }
  return out;
}

const PAVE = plain(0xb8b3a9, SURF.concrete), STONE = plain(0xd3ccbd, SURF.dressed);
const REACH = 9.1, HALF = 0.7, WIDE = 3.1, DEEP = 3.2;

function forecourt(k: MassSite, o: Door) {
  const m = k.m, e = o.wall.e, lift = k.lod ? 0.1 : 0.07;
  const P = (s: number, d: number, drop = 0): P3 => { const [x, z] = pt2(e, o.s + s, d); return [x, k.groundY(x, z) + lift - drop, z]; };
  const n = k.lod ? 6 : 14, rim: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / n, c = Math.cos(a), sn = Math.sin(a);
    rim.push([WIDE * Math.sign(sn) * Math.abs(sn) ** 0.7, DEEP * Math.max(0, c) ** 0.7]);
  }
  m.paint(PAVE);
  const mid = P(0, 0.8);
  for (let i = 0; i < n; i++) {
    const [s0, d0] = rim[i], [s1, d1] = rim[i + 1];
    m.faceTo([mid, P(s0, d0), P(s1, d1)], 0, 1, 0);
    if (k.lod === 0) m.faceTo([P(s0, d0), P(s1, d1), P(s1, d1, 0.4), P(s0, d0, 0.4)], e.tx * (s0 + s1) + e.nx * (d0 + d1), 0, e.tz * (s0 + s1) + e.nz * (d0 + d1));
  }
  m.faceTo([mid, P(-WIDE, 0), P(WIDE, 0)], 0, 1, 0);
  const segs = k.lod ? 2 : 6, from = DEEP - 0.3;
  for (let i = 0; i < segs; i++) {
    const d0 = from + ((REACH - from) * i) / segs, d1 = from + ((REACH - from) * (i + 1)) / segs;
    m.faceTo([P(-HALF, d0), P(HALF, d0), P(HALF, d1), P(-HALF, d1)], 0, 1, 0);
    if (k.lod === 0) for (const s of [-1, 1]) m.faceTo([P(s * HALF, d0), P(s * HALF, d1), P(s * HALF, d1, 0.4), P(s * HALF, d0, 0.4)], e.tx * s, 0, e.tz * s);
  }
}

function bayTrim(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, c = e.len / 2, a = c - 1.7, b = c + 1.7, D = 0.35, top = k.top + 0.06, y = k.model.base + 1.85;
  m.paint(STONE);
  if (k.lod === 2) { front(m, e, a - 0.3, b + 0.3, top - 0.2, top, D + 0.3); flat(m, e, a - 0.3, b + 0.3, top, 0, D + 0.3, 1); return; }
  if (k.lod === 1) {
    front(m, e, a - 0.3, b + 0.3, top - 0.2, top, D + 0.3);
    flat(m, e, a - 0.3, b + 0.3, top - 0.2, 0, D + 0.3, -1);
    cheek(m, e, a - 0.3, top - 0.2, top, 0, D + 0.3, -1); cheek(m, e, b + 0.3, top - 0.2, top, 0, D + 0.3, 1);
    front(m, e, a - 0.16, b + 0.16, top - 0.5, top - 0.2, D + 0.12);
    front(m, e, a - 0.08, b + 0.08, y - 0.1, y + 0.1, D + 0.08);
    return;
  }
  m.ebox(e, a - 0.3, b + 0.3, top - 0.2, top, 0, D + 0.3);
  m.ebox(e, a - 0.16, b + 0.16, top - 0.34, top - 0.2, 0, D + 0.16);
  m.ebox(e, a - 0.08, b + 0.08, top - 0.5, top - 0.34, 0, D + 0.08);
  m.ebox(e, a - 0.08, b + 0.08, y - 0.1, y + 0.1, 0, D + 0.08);
}

function mergeCuts(model: Model) {
  for (const d of model.detail ?? []) for (const w of d.walls) {
    if (!w.fit) continue;
    const out: typeof w.fit.cuts = [];
    for (const c of w.fit.cuts) {
      const o = c.coat ? undefined : out.find((x) => !x.coat && Math.abs(x.s0 - c.s0) < 1e-3 && Math.abs(x.s1 - c.s1) < 1e-3 && Math.abs(x.y1 - c.y0) < 1e-3);
      if (o) o.y1 = c.y1; else out.push({ ...c });
    }
    w.fit.cuts = out;
  }
}

function joinBay(model: Model) {
  for (const d of model.detail ?? []) for (const w of d.walls) {
    const P = w.fit?.panels;
    if (!P) continue;
    const lo = P.find((p) => p.depth > 0.01 && !p.win), hi = lo && P.find((p) => p.depth === lo.depth && p.win && Math.abs(p.y0 - lo.y1) < 1e-3 && Math.abs(p.s0 - lo.s0) < 1e-3);
    if (!lo || !hi || lo.wall.c !== hi.wall.c || lo.wall.s !== hi.wall.s) continue;
    hi.y0 = lo.y0;
    w.fit!.panels = P.filter((p) => p !== lo);
  }
}

function afarCornice(k: MassSite, walls: Wall[]) {
  const m = k.m.paint(STONE), top = k.top + 0.06, d = 0.32;
  for (const { e } of walls) {
    front(m, e, -d, e.len + d, top - 0.2, top, d);
    m.faceTo([at(e, -0.08, top - 0.48, 0.08), at(e, e.len + 0.08, top - 0.48, 0.08), at(e, e.len + d, top - 0.2, d), at(e, -d, top - 0.2, d)], e.nx, -1, e.nz);
    flat(m, e, -d, e.len + d, top, 0, d, 1);
  }
}

function afarRails(k: MassSite, o: Door, s: K.Flight) {
  const e = o.wall.e, m = k.m.paint(K.palette(o.wall).iron), end = Math.max(s.landing + 0.3, s.end);
  for (const [x, dir] of [[s.s0 + 0.08, -1], [s.s1 - 0.08, 1]]) {
    m.faceTo([at(e, x, s.top + 0.8, 0.1), at(e, x, s.top + 0.8, s.landing), at(e, x, s.top + 0.9, s.landing), at(e, x, s.top + 0.9, 0.1)], e.tx * dir, 0, e.tz * dir);
    m.faceTo([at(e, x, s.top + 0.8, s.landing), at(e, x, o.ground + 0.97, end), at(e, x, o.ground + 1.07, end), at(e, x, s.top + 0.9, s.landing)], e.tx * dir, 0, e.tz * dir);
  }
}

function build(k: MassSite) {
  const afar = !k.col && k.lod > 0;
  const o = K.mainDoor(k), walls = K.outerWalls(k), base = k.model.base;
  const s = K.stoop(k, o, { width: 2.8, landing: 1.2, rails: afar ? 'none' : 'both', rail: 'iron' });
  if (afar && k.lod === 1 && o && s) afarRails(k, o, s);
  K.entrance(k, o, { kind: 'pilaster', head: 'cornice', transom: 0.4, width: 0.36, d: 0.32, color: STONE });
  if (!k.col && o && k.lod < 2) forecourt(k, o);
  if (afar && k.lod === 1) afarCornice(k, walls); else K.cornice(k, walls, { kind: 'classic', h: 0.5, d: 0.32, color: STONE });
  if (k.col) return;
  K.course(k, walls, { y: base + 1.85, h: 0.2, d: 0.08, color: STONE });
  const north = K.wallsFacing(k, 'N'), street = [...K.wallsFacing(k, 'W'), ...north];
  if (!k.col) for (const w of north) bayTrim(k, w);
  if (!afar) for (const w of street) {
    const c = w.e.len / 2, g = 1.9;
    const at = w === o?.wall ? [c - g, c + g, 0.4, w.e.len - 0.4] : [0.4, w.e.len - 0.4];
    K.pilasters(k, w, { at, y0: base + 1.95, y1: k.top - 0.44, width: 0.7, d: 0.2, kind: 'brick' });
  }
  if (k.lod === 2) return;
  K.surround(k, K.windows(k, street), { head: { kind: 'stone', h: 0.24, d: 0.1 }, sill: { kind: 'stone', h: 0.14, d: 0.12 }, casing: false, color: STONE });
  K.surround(k, K.windows(k, walls.filter((w) => !street.includes(w))), { head: false, sill: 'stone', casing: false, color: STONE });
}

export default {
  id: 'osm:way/556865789',
  keepCorrections: true,
  arrange(city, model, reg) { K.prepare(city, model, reg, { doors: 'main', cornice: true, trim: true, bands: true, noSign: true }); mergeCuts(model); joinBay(model); },
  draw: build,
  collide: build,
} satisfies Site;
