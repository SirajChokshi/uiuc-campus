import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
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

const BODY = plain(0xb4b6b4, SURF.louver), TOP = plain(0x3a3c3e), PAD = plain(0x8d8d88), COPE = plain(0x8f8a80, SURF.metal), STONE = plain(0xb9b2a5, SURF.dressed);
const CLUSTERS: [number, number][] = [[598.6, -654.3], [610.6, -654.6], [598.8, -645.6], [610.8, -645.9]];
const PALE = plain(0xe2ddd2), PAVE = plain(0xb5b1a8, SURF.concrete), IRON = plain(0x2c2a28, SURF.metal), LAMP = plain(0xffd9a0, SURF.lamp);
const BAY = 1.0, LAND = 1.3, TREAD = 0.32;

function walk(k: MassSite, d: Door, from: number, edge: number, half: number) {
  const e = d.wall.e, n = k.lod ? 3 : 7;
  const rows: [number, number][] = [];
  for (let i = 0; i <= n; i++) rows.push([from + ((edge - 1.2 - from) * i) / n, 0.06]);
  rows.push([edge, 0.035], [edge + 1.0, 0.012], [edge + 1.6, -0.02]);
  const P = (s: number, [o, up]: [number, number]): P3 => { const [x, z] = pt2(e, d.s + s, o); return [x, k.groundY(x, z) + up, z]; };
  k.m.paint(PAVE);
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1];
    k.m.faceTo([P(-half, a), P(half, a), P(half, b), P(-half, b)], 0, 1, 0);
    if (k.lod === 0) for (const q of [-1, 1]) {
      const A = P(q * half, a), B = P(q * half, b);
      k.m.faceTo([A, B, [B[0], B[1] - 0.4, B[2]], [A[0], A[1] - 0.4, A[2]]], e.tx * q, 0, e.tz * q);
    }
  }
}

function on(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, d: number) {
  const m = k.m;
  front(m, e, s0, s1, y0, y1, o + d);
  if (k.lod === 2) return;
  flat(m, e, s0, s1, y1, o, o + d, 1);
  if (k.lod === 1) return;
  flat(m, e, s0, s1, y0, o, o + d, -1);
  cheek(m, e, s0, y0, y1, o, o + d, -1); cheek(m, e, s1, y0, y1, o, o + d, 1);
}

function entry(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, o = d.seat ?? BAY, f = d.ground + d.rise, g = d.ground, c = d.s, hw = d.w / 2, head = f + d.h;
  let end = o;
  if (d.rise > 0.08) {
    const n = Math.ceil(d.rise / 0.17), r = d.rise / n, half = 1.45, o1 = o + LAND;
    end = o1 + (n - 1) * TREAD;
    m.paint(PAVE);
    if (k.col || k.lod > 0) {
      m.ebox(e, c - half, c + half, g - 0.6, f, o - 0.05, o1, 1);
      m.faceTo([at(e, c - half, f, o1), at(e, c + half, f, o1), at(e, c + half, g, end + TREAD), at(e, c - half, g, end + TREAD)], e.nx * 0.5, 1, e.nz * 0.5);
      if (k.lod === 1) for (const q of [-1, 1]) m.faceTo([at(e, c + q * half, f, o1), at(e, c + q * half, g, end + TREAD), at(e, c + q * half, g - 0.5, end + TREAD), at(e, c + q * half, g - 0.5, o1)], e.tx * q, 0, e.tz * q);
    } else for (let i = 0; i < n; i++) m.ebox(e, c - half, c + half, g - 0.6, f - i * r, i ? o1 + (i - 1) * TREAD : o - 0.05, o1 + i * TREAD, 1);
    for (const q of [-1, 1]) {
      const s = c + q * (half - 0.08), A = at(e, s, f + 0.9, o + 0.1), B = at(e, s, f + 0.9, o1), C = at(e, s, g + r + 0.9, end);
      if (k.col) { m.faceTo([at(e, s, g, o), at(e, s, g, end), C, A], e.tx * q, 0, e.tz * q); continue; }
      if (k.lod === 2) continue;
      m.paint(IRON).beam(A, B, 0.05); m.beam(B, C, 0.05);
      m.beam(at(e, s, f, o + 0.1), A, 0.045); m.beam(at(e, s, g, end), C, 0.045);
      if (k.lod === 0) { m.beam(at(e, s, f, o1), B, 0.045); m.beam(at(e, s, f + 0.45, o + 0.1), at(e, s, f + 0.45, o1), 0.03); m.beam(at(e, s, f + 0.45, o1), at(e, s, g + r + 0.45, end), 0.03); }
    }
  }
  if (k.col) return end;
  if (k.lod === 2) {
    if (d.main) { m.paint(PALE); flat(m, e, c - 1.6, c + 1.6, head + 0.5, o, o + 1.5, 1); front(m, e, c - 1.6, c + 1.6, head + 0.24, head + 0.5, o + 1.5); }
    return end;
  }
  const j = d.main ? 0.26 : 0.16;
  m.paint(PALE);
  on(k, e, c - hw - j, c - hw, f, head, o, 0.14); on(k, e, c + hw, c + hw + j, f, head, o, 0.14);
  on(k, e, c - hw - j, c + hw + j, head, head + 0.24, o, 0.14);
  const y = head + 0.24, cw = d.main ? 1.6 : 1.2, D = o + (d.main ? 1.5 : 0.9), t = d.main ? 0.26 : 0.18;
  m.paint(PALE).ebox(e, c - cw, c + cw, y, y + t, o - 0.05, D);
  if (k.lod === 0) {
    m.paint(COPE).ebox(e, c - cw - 0.03, c + cw + 0.03, y + t - 0.04, y + t + 0.03, o, D + 0.03);
    m.paint(LAMP);
    for (const q of d.main ? [-0.7, 0.7] : [0]) flat(m, e, c + q - 0.16, c + q + 0.16, y - 0.02, o + (D - o) / 2 - 0.16, o + (D - o) / 2 + 0.16, -1);
  }
  return end;
}

function crown(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, p = w.fit?.panels.find((q) => q.depth > 0.5);
  if (!p) return;
  const { s0, s1, depth: D } = p, y = k.mass.y1, t = k.top;
  if (k.lod === 2) return;
  m.paint(p.wall).ebox(e, s0, s1, y - 0.02, t - 0.2, -0.05, D, 3);
  m.paint(COPE);
  m.ebox(e, s0 - 0.08, s1 + 0.08, t - 0.2, t + 0.04, 0, D + 0.08);
}

export default {
  id: 'osm:way/556865787',
  keepCorrections: true,
  arrange(city, model, reg) {
    K.prepare(city, model, reg, { doors: 'all', noSteps: 'all', cornice: true, trim: true, noSign: true });
    for (const d of model.detail ?? []) for (const w of d.walls) {
      if (!w.fit) continue;
      const out: typeof w.fit.cuts = [];
      for (const c of w.fit.cuts) {
        const o = c.coat ? undefined : out.find((x) => !x.coat && Math.abs(x.s0 - c.s0) < 1e-3 && Math.abs(x.s1 - c.s1) < 1e-3 && Math.abs(x.y1 - c.y0) < 1e-3);
        if (o) o.y1 = c.y1; else out.push({ ...c });
      }
      w.fit.cuts = out;
      const P = w.fit.panels, lo = P.find((p) => p.depth > 0.5 && !p.win), hi = lo && P.find((p) => p.depth === lo.depth && p.win && Math.abs(p.y0 - lo.y1) < 1e-3);
      if (lo && hi) { hi.y0 = lo.y0; hi.holes = lo.holes; hi.entered = lo.entered; w.fit.panels = P.filter((p) => p !== lo); }
    }
  },
  draw: build,
  collide: build,
} satisfies Site;

function build(k: MassSite) {
  const m = k.m, y = k.mass.y1, walls = K.outerWalls(k);
  for (const d of k.doors) {
    const end = entry(k, d);
    if (!k.col && k.lod < 2) walk(k, d, end - 0.1, d.main ? 6.45 : 8.65, d.main ? 1.0 : 1.3);
  }
  if (k.lod < 2) K.cornice(k, walls, { kind: 'plain', h: 0.24, d: 0.08, color: COPE });
  else for (const w of walls) { m.paint(COPE); front(m, w.e, 0, w.e.len, k.top - 0.22, k.top + 0.02, 0.08); }
  if (k.col) return;
  for (const w of walls) crown(k, w);
  if (k.lod < 2) {
    const wins = K.windows(k, walls);
    K.surround(k, wins, { sill: { kind: 'stone', h: 0.1, d: 0.08 }, head: false, casing: false, color: STONE });
    if (k.lod === 0) K.casing(k, wins, { width: 0.07, d: 0.04, color: 0xe6e4de });
  }
  for (const [cx, cz] of CLUSTERS) {
    if (k.lod > 0) { m.paint(BODY).box(cx, y, cz, 2.6, 0.8, 1.6, 1, 0, 1); continue; }
    m.paint(PAD).box(cx, y, cz, 3.2, 0.1, 2.3, 1, 0, 1);
    for (const [dx, dz] of [[-1, -0.55], [0, -0.55], [1, -0.55], [-0.5, 0.6], [0.5, 0.6]]) {
      m.paint(BODY).box(cx + dx, y + 0.1, cz + dz, 0.75, 0.8, 0.75, 1, 0, 1);
      m.paint(TOP).cyl(cx + dx, y + 0.9, cz + dz, 0.3, 0.3, 0.03, 10);
    }
  }
}
