
import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const plain = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const dim = (f: Surf, t: number): Surf => ({ s: f.s, c: shade(f.c, t) });
type Q = [number, number];

function pen(k: MassSite, e: Edge) {
  const m = k.m, lod = k.col ? 2 : k.lod || (k.fine ? 0 : 1);
  const P = (s: number, y: number, o = 0): P3 => at(e, s, y, o);
  const quad = (p: P3[], ds: number, dy: number, dout: number) => m.faceTo(p, e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
  const front = (a: number, b: number, y0: number, y1: number, o: number, dir = 1) => { if (b > a && y1 > y0) quad([P(a, y0, o), P(b, y0, o), P(b, y1, o), P(a, y1, o)], 0, 0, dir); };
  const flat = (a: number, b: number, y: number, o0: number, o1: number, dir = 1) => { if (b > a && o1 > o0) quad([P(a, y, o0), P(b, y, o0), P(b, y, o1), P(a, y, o1)], 0, dir, 0); };
  const side = (s: number, y0: number, y1: number, o0: number, o1: number, dir: number) => { if (o1 > o0 && y1 > y0) quad([P(s, y0, o0), P(s, y0, o1), P(s, y1, o1), P(s, y1, o0)], dir, 0, 0); };
  const box = (a: number, b: number, y0: number, y1: number, o0: number, o1: number, faces = 'flrtb') => {
    if (faces.includes('f')) front(a, b, y0, y1, o1);
    if (faces.includes('k')) front(a, b, y0, y1, o0, -1);
    if (faces.includes('l')) side(a, y0, y1, o0, o1, -1);
    if (faces.includes('r')) side(b, y0, y1, o0, o1, 1);
    if (faces.includes('t')) flat(a, b, y1, o0, o1);
    if (faces.includes('b')) flat(a, b, y0, o0, o1, -1);
  };
  const poly = (pts: Q[], o: number, dir = 1) => quad(pts.map(([s, y]) => P(s, y, o)), 0, 0, dir);
  const cheek = (s: number, sec: Q[], dir: number) => quad(sec.map(([o, y]) => P(s, y, o)), dir, 0, 0);
  const sweep = (a: number, b: number, sec: Q[], caps = true) => {
    for (let i = 0; i < sec.length - 1; i++) {
      const [o0, y0] = sec[i], [o1, y1] = sec[i + 1];
      quad([P(a, y0, o0), P(b, y0, o0), P(b, y1, o1), P(a, y1, o1)], 0, o0 - o1, y1 - y0);
    }
    if (caps) { cheek(a, sec, -1); cheek(b, sec, 1); }
  };
  const band = (inn: Q[], out: Q[], d: number, deep = !lod, o0 = 0) => {
    for (let i = 0; i < inn.length - 1; i++) {
      const a = inn[i], b = inn[i + 1], c = out[i + 1], f = out[i];
      poly([a, b, c, f], d);
      if (!deep) continue;
      const ds = (c[0] + f[0] - a[0] - b[0]) / 2, dy = (c[1] + f[1] - a[1] - b[1]) / 2;
      quad([P(a[0], a[1], o0), P(b[0], b[1], o0), P(b[0], b[1], d), P(a[0], a[1], d)], -ds, -dy, 0);
      quad([P(f[0], f[1], o0), P(c[0], c[1], o0), P(c[0], c[1], d), P(f[0], f[1], d)], ds, dy, 0);
    }
  };
  const use = (f: Surf) => { m.paint(f); return api; };
  const ground = (s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };
  const api = { k, m, e, lod, P, quad, front, flat, side, box, poly, cheek, sweep, band, use, ground };
  return api;
}
type Pen = ReturnType<typeof pen>;

function plainly(m: MeshBuf, f: () => void) {
  const fac = m.facade, coarse = m.coarse;
  m.facade = null; m.coarse = false;
  try { f(); } finally { m.facade = fac; m.coarse = coarse; }
}
const facing = (k: MassSite, nx: number, nz: number, least = 0): Wall | undefined =>
  k.detail.walls.filter((w) => w.e.nx * nx + w.e.nz * nz > 0.9 && w.e.len >= least).sort((a, b) => b.e.len - a.e.len)[0];

function walk(k: MassSite, path: XZ[], w = 1.2) {
  if (k.col || k.lod > 1) return;
  const pts: XZ[] = [path[0]];
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = path[i], [c, d] = path[i + 1], n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / (k.lod ? 8 : 2)));
    for (let j = 1; j <= n; j++) pts.push([a + ((c - a) * j) / n, b + ((d - b) * j) / n]);
  }
  const edge = pts.map(([x, z], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const ox = (-(b[1] - a[1]) / L) * (w / 2), oz = ((b[0] - a[0]) / L) * (w / 2);
    return [[x - ox, z - oz], [x + ox, z + oz]].map(([u, v]): P3 => [u, k.groundY(u, v) + 0.05, v]);
  });
  k.m.paint(plain(0xaaa69c, SURF.concrete));
  for (let i = 0; i + 1 < edge.length; i++) k.m.faceTo([edge[i][0], edge[i + 1][0], edge[i + 1][1], edge[i][1]], 0, 1, 0);
}

const CREAM = plain(0xe6d39a);
const UNDER = plain(0xd2bf88);
const SASH = plain(0xeee8d8);
const STONE = plain(0xcfc6b0, SURF.dressed);
const DECK = plain(0x7d7a74, SURF.wood);
const IRON = plain(0x6e3a2c, SURF.metal);
const EAVE = 0.85;

function seg(c: number, hw: number, spring: number, rise: number, g: number, n: number): Q[] {
  const R = (hw * hw + rise * rise) / (2 * rise), A = Math.asin(hw / R) + g / R * 0.5, cy = spring + rise - R;
  return Array.from({ length: n + 1 }, (_, i): Q => { const t = -A + (2 * A * i) / n; return [c + Math.sin(t) * (R + g), cy + Math.cos(t) * (R + g)]; });
}

function glazing(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, mode: number = MODE.punched) {
  const w = Math.round((s1 - s0) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20, pad = 0.04, n = mode === MODE.round ? 1 : 2;
  const id = k.kit.id(`griggs|${w}|${h}|${mode}`, { mode, floorH: h + 2 * pad, w, h, sill: pad, recess: 0.08, cols: n, rows: n, trim: SASH.c, trimBits: 0, frame: SASH.c, frameW: 0.06, seed: 5, lit: 0.6, room: 1, band: 0, glass: 0x34404a, group: 1, shutter: 0, accent: 0, lift: 0 });
  k.m.paint(mode === MODE.round ? k.detail.style.wall : SASH, id, w + 2 * pad).wall(e, s0, s1, y0, y1, pad, pad, k.lod > 1 ? 0.08 : 0.03);
}

function hood(p: Pen, wall: Surf, c: number, hw: number, top: number, o = 0.03) {
  const rise = 0.16, spring = top - rise, n = p.lod ? 2 : 4;
  if (p.lod) { p.use(dim(wall, 0.85)).front(c - hw - 0.2, c + hw + 0.2, top, top + 0.3, 0.08); return; }
  const arc = seg(c, hw, spring, rise, 0, n);
  if (!p.lod) {
    p.use(SASH).band(arc, seg(c, hw, spring, rise, 0.09, n), o, false);
    const outer = seg(c, hw, spring, rise, 0.08, n);
    p.use(wall);
    for (let i = 0; i < n; i++) {
      const a = outer[i], b = outer[i + 1];
      if (Math.min(a[1], b[1]) < top + 0.02) p.poly([a, b, [b[0], Math.max(b[1], top + 0.03)], [a[0], Math.max(a[1], top + 0.03)]], o + 0.005);
    }
  }
  const brick = dim(wall, 0.92), inn = seg(c, hw, spring, rise, 0.08, n), out = seg(c, hw, spring, rise, 0.32, n);
  p.use(brick).band(inn, out, 0.1, false);
  if (!p.lod) {
    p.use(dim(wall, 0.68)).band(out, seg(c, hw, spring, rise, 0.38, n), 0.12, false);
    for (let i = 0; i < n; i++) p.quad([p.P(inn[i][0], inn[i][1], 0), p.P(inn[i + 1][0], inn[i + 1][1], 0), p.P(inn[i + 1][0], inn[i + 1][1], 0.1), p.P(inn[i][0], inn[i][1], 0.1)], 0, -1, 0);
  }
  for (const d of [-1, 1]) {
    const a = d < 0 ? c - hw - 0.24 : c + hw + 0.02, b = a + 0.22;
    p.use(brick).box(a, b, spring - 0.42, spring + 0.06, 0, 0.105, d < 0 ? 'fl' : 'fr');
  }
}

function bracket(p: Pen, s: number, y: number, reach = 0.62, t = 0.62) {
  const w = 0.08;
  p.sweep(s - w, s + w, [[0.03, y - t], [0.22, y - t], [reach, y - 0.2], [reach, y]]);
}
function pair(p: Pen, s: number, y: number) {
  if (p.lod) { p.front(s - 0.25, s + 0.25, y - 0.6, y, 0.12); return; }
  bracket(p, s - 0.2, y); bracket(p, s + 0.2, y);
}

function cornice(k: MassSite) {
  const b = k.mass.box, y = k.mass.y1, rise = k.detail.roof.top - y, half = (b.maxX - b.minX) / 2, slope = rise / half;
  const drop = 0.15, th = 0.28, roof = k.detail.style.roof;
  const yo = y - drop, yb = yo - th;
  for (const w of k.detail.walls) {
    const e = w.e, L = e.len, p = pen(k, e);
    if (p.lod > 1) continue;
    if (Math.abs(e.nx) > 0.9) {
      p.use(roof).quad([p.P(-EAVE, y, 0), p.P(L + EAVE, y, 0), p.P(L + EAVE, yo, EAVE), p.P(-EAVE, yo, EAVE)], 0, 1, 0);
      p.use(CREAM).front(-EAVE, L + EAVE, yb, yo, EAVE);
      if (p.lod > 1) continue;
      p.use(UNDER).flat(-EAVE, L + EAVE, yb, 0, EAVE, -1);
      p.use(CREAM).box(0, L, yb - 0.5, yb, 0, 0.04, p.lod ? 'f' : 'fb');
      if (!p.lod) {
        p.box(-0.04, L + 0.04, yb - 0.58, yb - 0.5, 0, 0.09, 'ftb');
        p.box(-EAVE, L + EAVE, yo - 0.1, yo, EAVE, EAVE + 0.06, 'fb');
      }
      for (const s of e.nx > 0 ? [0.45, 2.1, 4.7, 6.9, 10.0, L - 0.45] : [0.45, 2.3, 4.6, 6.6, 8.4, L - 0.45]) pair(p, s, yb);
    } else {
      const H = (s: number) => y + rise - Math.abs(s - L / 2) * slope;
      const edge = (s: number) => (s < 0 || s > L ? yo : H(s));
      for (const [a, c] of [[-EAVE, 0], [0, L / 2], [L / 2, L], [L, L + EAVE]]) {
        const ha = edge(a), hc = edge(c);
        if (p.lod && (a < 0 || c > L)) continue;
        if (a >= 0 && c <= L) {
          p.use(roof).quad([p.P(a, ha, 0), p.P(c, hc, 0), p.P(c, hc, EAVE), p.P(a, ha, EAVE)], 0, 1, 0);
          if (p.lod < 2) {
            if (!p.lod) p.use(UNDER).quad([p.P(a, ha - th, 0), p.P(c, hc - th, 0), p.P(c, hc - th, EAVE), p.P(a, ha - th, EAVE)], 0, -1, 0);
            p.use(CREAM).poly([[a, ha - th - 0.5], [c, hc - th - 0.5], [c, hc - th], [a, ha - th]], 0.04);
            if (!p.lod) {
              p.quad([p.P(a, ha - th - 0.58, 0.09), p.P(c, hc - th - 0.58, 0.09), p.P(c, hc - th - 0.5, 0.09), p.P(a, ha - th - 0.5, 0.09)], 0, 0, 1);
              p.quad([p.P(a, ha - th - 0.58, 0), p.P(c, hc - th - 0.58, 0), p.P(c, hc - th - 0.58, 0.09), p.P(a, ha - th - 0.58, 0.09)], 0, -1, 0);
            }
          }
        }
        p.use(CREAM).poly([[a, ha - th], [c, hc - th], [c, hc], [a, ha]], EAVE);
        if (!p.lod) {
          p.poly([[a, ha - 0.1], [c, hc - 0.1], [c, hc], [a, ha]], EAVE + 0.06);
          p.quad([p.P(a, ha - 0.1, EAVE), p.P(c, hc - 0.1, EAVE), p.P(c, hc - 0.1, EAVE + 0.06), p.P(a, ha - 0.1, EAVE + 0.06)], 0, -1, 0);
        }
      }
      if (p.lod > 1 || e.nz > 0.9) continue;
      p.use(CREAM);
      for (const s of [0.45, 2.0, 3.6, 5.2, 6.8, L - 0.45]) pair(p, s, H(s) - th + 0.08);
    }
  }
}

function rings(p: Pen, a: Q, c: Q, y: number, seg = 6) {
  const e = edgeAB(pt2(p.e, a[0], a[1]), pt2(p.e, c[0], c[1])), len = e.len, q = pen(p.k, e);
  q.use(CREAM);
  const lo = y + 0.16, hi = y + 0.68;
  if (q.lod) { q.box(0, len, hi - 0.04, hi + 0.08, -0.05, 0.05, 'fk'); return; }
  q.box(0, len, hi, hi + 0.07, -0.07, 0.07, 'fktb');
  q.box(0, len, lo - 0.1, lo, -0.04, 0.04, 'fkt');
  const n = Math.max(2, Math.round(len / 0.5)), step = len / n, cy = (lo + hi) / 2, r = (hi - lo) / 2 + 0.02;
  for (let i = 0; i < n; i++) {
    const cx = (i + 0.5) * step, R = step * 0.62;
    const arc = (g: number): Q[] => Array.from({ length: seg + 1 }, (_, j): Q => { const t = (j / seg) * Math.PI * 2; return [Math.min(len, Math.max(0, cx + Math.cos(t) * (R + g))), cy + Math.sin(t) * (r + g * 0.8)]; });
    const inn = arc(-0.035), out = arc(0.035);
    q.band(inn, out, 0.02, false);
    for (let j = 0; j < seg; j++) q.poly([inn[j], inn[j + 1], out[j + 1], out[j]], -0.02, -1);
  }
}

function column(p: Pen, s: number, o: number, y0: number, y1: number, braces: number[]) {
  p.use(CREAM);
  const post = (r: number, a: number, b: number, f = 'fklr') => p.box(s - r, s + r, a, b, o - r, o + r, f);
  if (p.k.col) { post(0.12, y0, y1); return; }
  if (p.lod > 1) return;
  if (p.lod) { post(0.11, y0, y1, 'fl'); return; }
  post(0.15, y0, y0 + 0.8, 'fklrt');
  post(0.1, y0 + 0.8, y1 - 0.45);
  post(0.12, y1 - 0.5, y1 - 0.42, 'fklrb');
  post(0.13, y1 - 0.42, y1 - 0.1);
  post(0.16, y1 - 0.1, y1, 'fklrb');
  for (const d of braces) {
    const x = s + d * 0.12, t = 0.32;
    const arc = (g: number): Q[] => [0, 1, 2, 3].map((i): Q => { const a = (i / 3) * Math.PI / 2; return [x + d * (t - Math.cos(a) * (t - g)), y1 - t + Math.sin(a) * (t - g)]; });
    const inn = arc(0), out = arc(0.07);
    for (const f of [-1, 1]) {
      for (let i = 0; i < 3; i++) p.poly([inn[i], inn[i + 1], out[i + 1], out[i]], o + f * 0.03, f);
      p.poly([[x, y1], [x + d * 0.14, y1], [x, y1 - 0.14]], o + f * 0.03, f);
    }
  }
}

function porch(k: MassSite, d: Door) {
  const r = D.porch(k, d, { s0: 0.15, s1: 8.65, depth: 2.5, roof: 'none', rail: 'none', stair: 2.0, color: CREAM, deck: DECK, steps: DECK, base: plain(0x5a5048) });
  if (!r) { D.stoop(k, d); return; }
  plainly(k.m, () => {
    const p = pen(k, d.wall.e), po = r.depth - 0.18, pa = r.s0 + 0.18, pb = r.s1 - 0.18, la = d.s - 1.1;
    const posts = [pa, (pa + la) / 2, la, pb], ce = r.floor + 3.0, y = ce + 0.3, ov = 0.25, up = y + 0.3;
    posts.forEach((s, i) => column(p, s, po, r.floor, ce, i === 0 ? [1] : i === 3 ? [-1] : [-1, 1]));
    if (k.col) { p.front(pa, la, r.floor, r.floor + 0.8, po); p.side(pa, r.floor, r.floor + 0.8, 0, po, -1); p.side(pb, r.floor, r.floor + 0.8, 0, po, 1); return; }
    const a = r.s0 - ov, b = r.s1 + ov, o = r.depth + ov;
    p.use(plain(0x5a4a44, SURF.seam));
    p.quad([p.P(a, y, o), p.P(b, y, o), p.P(b - 1.5, up, 0), p.P(a + 1.5, up, 0)], 0, 1, 0);
    p.quad([p.P(a, y, 0), p.P(a, y, o), p.P(a + 1.5, up, 0)], 0, 1, 0);
    p.quad([p.P(b, y, 0), p.P(b, y, o), p.P(b - 1.5, up, 0)], 0, 1, 0);
    p.use(CREAM).box(a, b, y - 0.14, y, 0, o, p.lod > 1 ? 'f' : 'flr');
    if (p.lod > 1) return;
    p.box(r.s0, r.s1, ce, y - 0.14, 0, r.depth, 'flr');
    p.use(UNDER).flat(a, b, y - 0.14, 0, o, -1);
    p.flat(r.s0, r.s1, ce, 0, r.depth, -1);
    for (let i = 0; i < 2; i++) rings(p, [posts[i], po], [posts[i + 1], po], r.floor);
    rings(p, [pa, 0.05], [pa, po], r.floor);
    rings(p, [pb, 0.05], [pb, po], r.floor);
    if (p.lod) return;
    p.use(CREAM);
    for (let i = 0; i < 3; i++) {
      const c = (posts[i] + posts[i + 1]) / 2;
      for (const f of [-1, 1]) p.poly([[c - 0.1, ce], [c + 0.1, ce], [c + 0.1, ce - 0.1], [c + 0.04, ce - 0.2], [c - 0.04, ce - 0.2], [c - 0.1, ce - 0.1]], po + f * 0.04, f);
    }
    for (const s of [pa, pb]) p.box(s - 0.1, s + 0.1, r.floor, ce, 0, 0.1, 'flr');
  });
}

function bay(k: MassSite, w: Wall) {
  const e = w.e, c = 8.5, b = k.model.base, hw = 1.6, fw = 0.95, dep = 0.85;
  const pts: XZ[] = [pt2(e, c - hw, 0), pt2(e, c - fw, dep), pt2(e, c + fw, dep), pt2(e, c + hw, 0)];
  const grow = (g: number): XZ[] => [pt2(e, c - hw - g, 0), pt2(e, c - fw - g * 0.5, dep + g), pt2(e, c + fw + g * 0.5, dep + g), pt2(e, c + hw + g, 0)];
  const ring = (g: number, y0: number, y1: number, top = true, under = false) => {
    const r = grow(g);
    for (let i = 0; i < 3; i++) { const f = edgeAB(r[i], r[i + 1]); k.m.faceTo([at(f, 0, y0), at(f, f.len, y0), at(f, f.len, y1), at(f, 0, y1)], f.nx, 0, f.nz); }
    if (top) k.m.faceTo(r.map(([x, z]): P3 => [x, y1, z]), 0, 1, 0);
    if (under) k.m.faceTo(r.map(([x, z]): P3 => [x, y0, z]), 0, -1, 0);
  };
  const top = b + 3.75;
  k.m.paint(CREAM); ring(0, !k.col && k.lod > 1 ? b - 0.5 : b + 0.55, top, false);
  if (k.col) return;
  const lod = k.lod || (k.fine ? 0 : 1);
  if (lod < 2) { k.m.paint(w.style.plinth); ring(0.02, b - 0.5, b + 0.55, false); }
  k.m.paint(CREAM); if (lod < 2) ring(0.22, top, top + 0.22, false, true);
  const out = grow(0.24), inn = grow(-0.3), y0 = top + 0.22, y1 = top + 0.5;
  k.m.paint(plain(0x6a4a3c, SURF.seam));
  for (let i = 0; i < 3; i++) k.m.faceTo([[out[i][0], y0, out[i][1]], [out[i + 1][0], y0, out[i + 1][1]], [inn[i + 1][0], y1, inn[i + 1][1]], [inn[i][0], y1, inn[i][1]]], 0, 1, 0);
  k.m.faceTo(inn.map(([x, z]): P3 => [x, y1, z]), 0, 1, 0);
  if (lod > 1) return;
  for (let i = 0; i < 3; i++) {
    const f = edgeAB(pts[i], pts[i + 1]), p = pen(k, f), mid = f.len / 2, h = i === 1 ? 0.5 : 0.3, lo = b + 1.15, hi = b + 3.2;
    glazing(k, f, mid - h, mid + h, lo, hi);
    if (lod) continue;
    p.use(SASH).band(seg(mid, h, hi - 0.12, 0.12, 0, 4), seg(mid, h, hi - 0.12, 0.12, 0.1, 4), 0.05, false);
    p.front(mid - h, mid + h, (lo + hi) / 2 - 0.03, (lo + hi) / 2 + 0.03, 0.04);
    p.box(mid - h - 0.1, mid + h + 0.1, lo - 0.1, lo, 0, 0.08);
    p.use(UNDER).front(mid - h, mid + h, b + 0.68, lo - 0.18, 0.015);
    p.use(CREAM);
    for (const s of [0.1, f.len - 0.1]) p.sweep(s - 0.05, s + 0.05, [[0, top - 0.4], [0.06, top - 0.4], [0.2, top - 0.08], [0.2, top], [0, top]]);
    if (i === 1) {
      const g = pen(k, edgeAB(inn[1], inn[2]));
      g.use(IRON).box(0, g.e.len, y1 + 0.2, y1 + 0.23, -0.01, 0.01, 'fk');
      for (const s of D.spaced(0, g.e.len, 0.22)) g.box(s - 0.015, s + 0.015, y1, y1 + 0.3, -0.01, 0.01, 'fk');
    }
  }
}

function backPorch(k: MassSite) {
  const e = edgeAB([1141.6, -653.6], [1141.6, -658.5]), p = pen(k, e), L = e.len, b = k.model.base;
  const fl = b + 0.6, ce = b + 3.3, dep = 2.7, po = dep - 0.15;
  if (k.col || p.lod < 2) p.use(DECK).box(0, L, b - 0.5, fl, 0, dep, 'flt');
  const posts = [0.15, L / 2, L - 0.15];
  if (k.col) {
    for (const s of posts) p.box(s - 0.1, s + 0.1, fl, ce, po - 0.1, po + 0.1, 'fklr');
    p.front(0, L, fl, fl + 0.8, po); p.side(0.15, fl, fl + 0.8, 0, po, -1);
    return;
  }
  const y = ce + 0.25, ov = 0.4;
  if (p.lod > 1) return;
  p.use(k.detail.style.roof);
  p.quad([p.P(-ov, y, dep + ov), p.P(L, y, dep + ov), p.P(L, y + 1.0, 0), p.P(1.6, y + 1.0, 0)], 0, 1, 0);
  p.quad([p.P(-ov, y, 0), p.P(-ov, y, dep + ov), p.P(1.6, y + 1.0, 0)], 0, 1, 0);
  p.use(CREAM).box(-ov, L, y - 0.15, y, 0, dep + ov, 'fl');
  p.box(0, L, ce, y - 0.15, 0, dep, 'fl');
  p.use(UNDER).flat(-ov, L, y - 0.15, 0, dep + ov, -1);
  p.flat(0, L, ce, 0, dep, -1);
  p.use(plain(0x4a443e)).box(0.1, L, b - 0.5, fl - 0.15, 0, dep + 0.01, 'fl');
  for (const s of posts) column(p, s, po, fl, ce, []);
  rings(p, [posts[0], po], [posts[1], po], fl, 4);
  rings(p, [posts[1], po], [posts[2], po], fl, 4);
  rings(p, [posts[0], 0.05], [posts[0], po], fl, 4);
  if (p.lod) return;
  p.use(CREAM).box(0.15, L, ce - 0.36, ce - 0.3, po - 0.03, po + 0.03, 'fk');
  for (const s of D.spaced(0.3, L - 0.1, 0.4)) p.box(s - 0.02, s + 0.02, ce - 0.3, ce, po - 0.02, po + 0.02, 'f');
}

function draw(k: MassSite) {
  D.budget(k, [2600, 280, 40]);
  const d = D.mainDoor(k);
  if (k.index === 0 && d) {
    porch(k, d);
    D.entrance(k, d, { kind: 'casing', head: 'none', width: 0.14, color: plain(0x8a4a26) });
  }
  if (k.index > 0 && k.lod === 0) D.eaves(k, D.outerWalls(k), { brackets: 'none', frieze: 0.3, fascia: 0.26, color: CREAM, soffit: UNDER });
  const wins = k.col || k.lod > 1 ? [] : [...D.windows(k, D.outerWalls(k))];
  if (k.index === 1 && !k.col && k.lod < 2) for (const nx of [-1, 1]) {
    const w = facing(k, nx, 0);
    if (w) wins.push(D.opening(w, w.e.len / 2 - 0.475, w.e.len / 2 + 0.475, k.model.base + 1.1, k.model.base + 3.05, 0.03));
  }
  plainly(k.m, () => {
    if (k.index === 0) {
      const east = facing(k, 1, 0);
      if (east) bay(k, east);
      if (k.col) return;
      cornice(k);
      const b = k.model.base, wall = k.detail.style.wall;
      if (k.lod < 2) k.m.paint(wall).box(1136.6, b + 7.5, -664.6, 0.7, 2.6, 0.9);
      if (k.lod < 2) k.m.paint(dim(wall, 0.85)).box(1136.6, b + 10.1, -664.6, 0.85, 0.2, 1.05, 1, 0, 0);
    } else if (k.index === 1) backPorch(k);
    if (k.col) return;
    for (const o of wins) {
      const p = pen(k, o.wall.e), wall = o.wall.style.wall;
      if (k.index === 1) glazing(k, o.wall.e, o.s0, o.s1, o.y0, o.y1);
      if (o.mode !== MODE.round && !p.lod) p.use(STONE).box(o.s0 - 0.12, o.s1 + 0.12, o.y0 - 0.14, o.y0, 0, 0.12, p.lod ? 'f' : 'flrt');
      if (o.mode === MODE.round) {
        const cy = (o.y0 + o.y1) / 2, n = p.lod ? 8 : 12;
        const ring = (g: number): Q[] => Array.from({ length: n + 1 }, (_, i): Q => { const t = (i / n) * Math.PI * 2; return [o.s + Math.cos(t) * (o.width / 2 + g), cy + Math.sin(t) * (o.height / 2 + g)]; });
        p.use(SASH).band(ring(-0.02), ring(0.1), 0.05, false);
        p.use(dim(wall, 0.86)).band(ring(0.1), ring(0.32), 0.07, false);
        continue;
      }
      hood(p, wall, o.s, o.width / 2, o.y1);
      if (!p.lod) { p.use(SASH); p.front(o.s0 - 0.06, o.s0 + 0.03, o.y0, o.y1 - 0.14, 0.04); p.front(o.s1 - 0.03, o.s1 + 0.06, o.y0, o.y1 - 0.14, 0.04); }
    }
  });
}

export default {
  id: 'osm:way/402079665',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', cornice: true, trim: true, drop: ['brackets', 'cornice'], noSign: true }); },
  draw,
  collide: draw,
} satisfies Site;
