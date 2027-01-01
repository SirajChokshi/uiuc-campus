import { SURF, at, edgeAB, shade, type Edge, type MassSite, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WEST = 0, EAST = 1, SOUTH = 2, LOBBY = 3, CANOPY = 4, LINK = 6, ADDITIONS = 7;
const CAP: Surf = { s: SURF.metal, c: 0xa59d8c };
const SOFFIT: Surf = { s: SURF.plain, c: 0xc4c0b6 };
const ALU: Surf = { s: SURF.metal, c: 0xb4b8bb };
const PAVE: Surf = { s: SURF.concrete, c: 0xb8b5ad };
const GRAVEL: Surf = { s: SURF.gravel, c: 0x6f6a62 };

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) =>
  k.m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)], e.nx, 0, e.nz);
const flat = (k: MassSite, x0: number, z0: number, x1: number, z1: number, y: number, up: number) =>
  k.m.faceTo([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], 0, up, 0);

function joints(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, c: number, o = 0.012, pitch = 1.3, course = 2.0) {
  if (k.lod > 0 || s1 - s0 < 0.5 || y1 - y0 < 0.3) return;
  k.m.paint({ s: SURF.plain, c: shade(c, 0.55) });
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), rows = Math.max(1, Math.round((y1 - y0) / course)), t = 0.016, w = (s1 - s0) / n, h = (y1 - y0) / rows;
  for (let i = 1; i < n; i++) quad(k, e, s0 + w * i - t, s0 + w * i + t, y0, y1, o);
  for (let i = 0; i < n; i++) for (let j = 1; j < rows; j++) {
    const y = y0 + h * (j + (i % 2 ? 0.3 : -0.1));
    quad(k, e, s0 + w * i, s0 + w * (i + 1), y - t, y + t, o);
  }
}

function coping(k: MassSite) {
  if (k.lod === 2) return;
  k.m.paint(CAP);
  for (const w of k.detail.walls) for (const r of w.runs) if (!w.ring && r.hide < k.top - 0.2) k.m.relief(w.e, r.s0, r.s1, k.top - 0.2, k.top + 0.02, 0.04, true);
}

function brow(k: MassSite, w: Wall, silver: Surf) {
  const e = w.e, y0 = k.top - 1.4, d = 0.75;
  for (const r of w.runs) {
    if (r.hide > k.top - 0.5 || r.s1 - r.s0 < 2) continue;
    const a = r.s0 < 0.05 ? -0.02 : r.s0, b = r.s1 > e.len - 0.05 ? e.len + 0.02 : r.s1;
    k.m.paint(silver).ebox(e, a, b, y0, k.top, 0, d);
    if (k.lod === 2) continue;
    k.m.paint(SOFFIT).faceTo([at(e, a, y0 - 0.01, 0), at(e, b, y0 - 0.01, 0), at(e, b, y0 - 0.01, d), at(e, a, y0 - 0.01, d)], 0, -1, 0);
    k.m.paint(CAP).ebox(e, a, b, k.top - 0.2, k.top + 0.03, 0, d + 0.04);
    joints(k, e, a, b, y0, k.top - 0.2, silver.c, d + 0.012, 2.6, 2);
  }
}

function seams(k: MassSite, w: Wall) {
  const e = w.e, wins = D.windows(k, w), top = k.top - 1.4;
  if (!wins.length) return;
  const lines: number[] = [];
  for (const o of wins) for (const y of [o.y0, o.y1]) if (!lines.some((l) => Math.abs(l - y) < 0.5)) lines.push(y);
  lines.sort((a, b) => a - b);
  k.m.paint({ s: SURF.plain, c: shade(w.style.wall.c, 0.6) });
  const t = 0.016, o = 0.015;
  for (const r of w.runs) {
    const foot = Math.max(r.hide, k.model.base);
    for (const y of lines) if (y > foot + 0.1 && y < top) {
      let s = r.s0;
      for (const q of wins) if (q.s1 > s && q.s0 < r.s1 && y > q.y0 - 0.1 && y < q.y1 + 0.1) { if (q.s0 > s) quad(k, e, s, q.s0, y - t, y + t, o); s = q.s1; }
      if (r.s1 > s) quad(k, e, s, r.s1, y - t, y + t, o);
    }
    const cols = wins.filter((q) => q.floor === wins[wins.length - 1].floor && q.s > r.s0 && q.s < r.s1);
    for (const q of cols) {
      for (const s of [q.s0, q.s1]) {
        let y = foot;
        for (const p of wins.filter((p) => Math.abs(p.s - q.s) < 0.5)) { if (p.y0 > y) quad(k, e, s - t, s + t, y, p.y0, o); y = Math.max(y, p.y1); }
        if (top > y) quad(k, e, s - t, s + t, y, top, o);
      }
      const mid = q.s1 + q.right;
      if (q.right > 0.8 && mid < r.s1 - 0.3) quad(k, e, mid - t, mid + t, foot, top, o);
    }
  }
}

function block(k: MassSite) {
  const silver = k.detail.walls.find((w) => w.e.nz < -0.9 && w.e.len > 6)?.style.wall ?? k.detail.style.wall;
  const east = k.mass.part === EAST, y = k.model.base;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (e.nz < -0.9 && e.len > 3) {
      if (east) { joints(k, e, 1.5, e.len, y + 4.35, k.top - 0.2, silver.c); joints(k, e, 0, 1.5, y + 7.4, k.top - 0.2, silver.c); }
      else joints(k, e, 0, e.len, y, k.top - 0.2, silver.c);
      continue;
    }
    if (e.len < 6 || (east ? e.nx < -0.9 : e.nx > 0.9)) continue;
    brow(k, w, silver);
    if (k.lod === 2) continue;
    k.m.paint(CAP);
    for (const r of w.runs) if (r.hide < y + 3.8) k.m.ebox(e, r.s0, r.s1, y + 3.8, y + 4.02, 0, 0.22);
    if (k.lod === 0) seams(k, w);
  }
  if (!east) {
    const e = edgeAB([-1196.7, 1743.2], [-1196.7, 1736.2]);
    k.m.paint(silver).ebox(e, e.len - 0.6, e.len, y - 0.5, k.top, 0, 0.5);
    k.m.ebox(e, 0, e.len - 0.6, y + 7.6, k.top, 0, 0.5);
    k.m.ebox(e, 0, e.len - 0.6, y + 3.3, y + 4.5, 0, 0.3);
    if (k.lod < 2) {
      k.m.paint(CAP).ebox(e, 0, e.len, y + 4.35, y + 4.52, 0, 0.34);
      k.m.ebox(e, 0, e.len, k.top - 0.2, k.top + 0.03, 0, 0.54);
      joints(k, e, 0, e.len - 0.6, y + 7.6, k.top - 0.2, silver.c, 0.512, 2.2, 2);
      joints(k, e, 0, e.len - 0.6, y + 3.3, y + 4.35, silver.c, 0.312, 2.2, 2);
      joints(k, e, 0, 3.4, y + 4.5, y + 7.6, 0xa99c82, -0.585, 1.6, 1.5);
      k.m.paint(ALU);
      k.m.ebox(e, 0, e.len - 0.6, y + 2.2, y + 2.27, -0.3, -0.25);
    }
  }
  coping(k);
}

function canopy(k: MassSite) {
  const b = k.m, y = k.model.base, lo = y + 3.3, hi = y + 4.35, wall = k.detail.style.wall;
  const north = edgeAB([-1173.5, 1736.3], [-1190.5, 1736.3]), east = edgeAB([-1173, 1741.6], [-1173, 1736.3]), west = edgeAB([-1190.5, 1736.3], [-1190.5, 1740.4]);
  if (k.lod === 2) return;
  b.paint(SOFFIT);
  flat(k, -1180.6, 1736.3, -1173.5, 1740.4, lo - 0.015, -1);
  flat(k, -1175.9, 1740.4, -1173.5, 1741.6, lo - 0.015, -1);
  b.paint(CAP);
  for (const e of [north, east, west]) b.relief(e, 0, e.len, hi - 0.18, hi + 0.02, 0.03, true);
  b.relief(north, -0.5, 0, hi - 0.18, hi + 0.02, 0.03, true);
  joints(k, north, 0, north.len, lo, hi - 0.18, wall.c, 0.012, 1.9, 2);
  joints(k, east, 0, east.len, y, hi - 0.18, wall.c, 0.012, 1.3, 2.1);
  joints(k, west, 0, west.len, lo, hi - 0.18, wall.c, 0.012, 2, 2);
  if (k.lod === 0) {
    b.paint({ s: SURF.plain, c: 0x8a877f });
    for (const x of [-1179.2, -1177.4, -1175.6]) flat(k, x - 0.015, 1736.3, x + 0.015, 1740.4, lo - 0.025, -1);
    flat(k, -1180.6, 1738.3, -1173.5, 1738.33, lo - 0.025, -1);
    b.paint({ s: SURF.lamp, c: 0xfff0d8 });
    for (const x of [-1178.3, -1175.0]) for (const z of [1737.3, 1739.3]) flat(k, x - 0.1, z - 0.1, x + 0.1, z + 0.1, lo - 0.03, -1);
  }
  const g = Math.max(k.groundY(-1177, 1738), k.groundY(-1174, 1736.5), k.groundY(-1180, 1739), k.groundY(-1174.5, 1741));
  b.paint(PAVE).box(-1177.05, g - 0.5, 1737.45, 7.1, 0.54, 3.7);
  b.box(-1174.7, g - 0.5, 1740.45, 2.4, 0.54, 2.3);
  b.paint(GRAVEL).box(-1178.25, g - 0.5, 1739.85, 4.7, 0.53, 1.1);
  if (k.lod === 0) b.paint(ALU).box(-1180.25, g, 1736.0, 0.2, 1.05, 0.2);
}

function lobby(k: MassSite) {
  if (k.lod === 2) return;
  const y = k.model.base, north = edgeAB([-1180.6, 1736.4], [-1190.4, 1736.4]), east = edgeAB([-1180.6, 1740.4], [-1180.6, 1736.4]), west = edgeAB([-1190.4, 1736.4], [-1190.4, 1740.4]);
  const lite = k.lod > 0;
  for (const [e, n] of [[north, 9], [east, 0], [west, 3]] as [Edge, number][]) {
    if (n) k.m.paint(PAVE).relief(e, 0, e.len, y - 0.4, y + 0.18, 0.08, lite);
    k.m.paint(ALU).relief(e, 0, e.len, y + 2.1, y + 2.17, 0.06, lite);
    k.m.relief(e, 0, e.len, y + 3.15, y + 3.3, 0.06, lite);
    if (!lite) for (let i = 0; i <= n && n; i++) { const s = 0.1 + ((e.len - 0.2) * i) / n; k.m.relief(e, s - 0.035, s + 0.035, y + 0.18, y + 3.15, 0.06); }
  }
  k.m.paint(ALU).ebox(east, east.len - 0.1, east.len + 0.06, y - 0.3, y + 3.3, -0.1, 0.06);
}

function beams(k: MassSite) {
  const y = k.model.base;
  k.m.paint({ s: SURF.plain, c: 0xa8a8a4 });
  for (let i = 0; i < 6; i++) k.m.box(-1192.9, y + 7.0, 1744.5 + i * 3.35, 7.8, 0.45, 0.4, 1, 0, 0);
}

function addition(k: MassSite) {
  coping(k);
  if (k.lod > 0) return;
  for (const w of k.detail.walls) for (const r of w.runs) {
    if (r.hide > k.model.base + 1) continue;
    const d = k.doors.find((q) => q.wall === w && q.s > r.s0 && q.s < r.s1);
    const spans = d ? [[r.s0, d.s - 0.8], [d.s + 0.8, r.s1]] : [[r.s0, r.s1]];
    for (const [a, b] of spans) joints(k, w.e, a, b, k.model.base, k.top - 0.2, w.style.wall.c, 0.012, 2.4, 1.4);
  }
}

export default {
  id: 'osm:way/526845930',
  keepCorrections: true,
  style(st) { st.trimGiven = false; st.bands = false; },
  draw(k) {
    const p = k.mass.part;
    if (p === WEST || p === EAST) block(k);
    else if (p === CANOPY) canopy(k);
    else if (p === LOBBY) lobby(k);
    else if (p === SOUTH) coping(k);
    else if (p === LINK) beams(k);
    else if (p >= ADDITIONS) addition(k);
  },
} satisfies Site;
