
import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';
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

function parapet(p: Pen, top: Q[], foot: number, wall: Surf, cap: Surf, band = 0.12, t = 0.25) {
  const n = top.length;
  for (let i = 0; i < n - 1; i++) {
    const [a, ya] = top[i], [b, yb] = top[i + 1];
    if (b - a < 1e-3) {
      const d = yb < ya ? 1 : -1, lo = Math.min(ya, yb), hi = Math.max(ya, yb);
      p.use(wall).side(a, lo, hi, -t, 0, d);
      if (p.lod < 2) p.use(cap).front(d > 0 ? a - band : a, d > 0 ? a : a + band, lo - band, hi, 0.02);
      continue;
    }
    p.use(wall).poly([[a, foot], [b, foot], [b, yb], [a, ya]], 0);
    if (p.lod < 2) p.poly([[a, foot], [b, foot], [b, yb], [a, ya]], -t, -1);
    p.use(cap).quad([p.P(a, ya, 0.02), p.P(b, yb, 0.02), p.P(b, yb, -t), p.P(a, ya, -t)], 0, 1, 0);
    if (p.lod < 2 && band > 0) p.poly([[a, ya - band], [b, yb - band], [b, yb], [a, ya]], 0.02);
  }
  if (p.lod > 1) return;
  p.use(wall);
  p.side(top[0][0], foot, top[0][1], -t, 0, -1);
  p.side(top[n - 1][0], foot, top[n - 1][1], -t, 0, 1);
}

function stepped(s: number, runs: Q[]): Q[] {
  const out: Q[] = [];
  for (const [l, y] of runs) { out.push([s, y], [s + l, y]); s += l; }
  return out;
}

function arc(c: number, hw: number, y: number, rise: number, n: number): Q[] {
  const R = (hw * hw + rise * rise) / (2 * rise), A = Math.asin(Math.min(1, hw / R));
  return Array.from({ length: n + 1 }, (_, i): Q => { const t = -A + (2 * A * i) / n; return [c + Math.sin(t) * R, y + rise - R + Math.cos(t) * R]; });
}

function guard(p: Pen, a: number, b: number, y: number) {
  if (p.lod) return;
  p.use(plain(0x2a2a2c, SURF.metal));
  const o = 0.22, lo = y - 0.45;
  p.box(a, b, y - 0.04, y, 0, o, 'ft');
  p.front(a, b, lo, lo + 0.04, o);
  for (const s of D.spaced(a, b, 0.16)) p.front(s - 0.015, s + 0.015, lo, y, o);
  for (const s of [a, b]) p.box(s - 0.015, s + 0.015, lo, lo + 0.04, 0, o, 'lrt');
}

function mullions(p: Pen, a: number, b: number, y0: number, y1: number, n: number, f: Surf, w = 0.08) {
  if (p.lod > 1) return;
  p.use(f);
  for (let i = 1; i < n; i++) { const s = a + ((b - a) * i) / n; p.box(s - w / 2, s + w / 2, y0, y1, 0, 0.05, p.lod ? 'f' : 'flr'); }
}

function groups(k: MassSite, wins: D.Opening[], f: Surf) {
  if (k.col || k.lod > 1) return;
  for (const o of wins) if (o.width > 1.2) mullions(pen(k, o.wall.e), o.s0, o.s1, o.y0, o.y1, Math.max(2, Math.round(o.width / 0.75)), f, 0.12);
}

const CREAM = plain(0xeeeae0);
const WHITE = plain(0xeeeeea);
const BROWN = plain(0x5a4636);

function pergola(k: MassSite, d: Door) {
  const e = d.wall.e, p = pen(k, e), L = e.len, y = d.ground + d.rise, dep = 2.4, ce = y + 2.6;
  const r = D.steps(k, d.wall, { s0: 0.1, s1: L - 0.1, top: y, ground: d.ground, landing: dep - 0.35, tread: 0.3, rails: 'none', color: plain(0xb8b6b0, SURF.concrete) });
  if (!r) D.stoop(k, d);
  walk(k, [pt2(e, L / 2, (r?.end ?? dep) - 0.2), [1064.9, -472.55]], 1.4);
  const posts = [0.25, L - 0.2], po = dep - 0.5;
  p.use(WHITE);
  for (const s of posts) if (k.col || p.lod < 2) p.box(s - 0.07, s + 0.07, y, ce, po - 0.07, po + 0.07, 'fklr');
  if (k.col) return;
  p.box(-0.1, L + 0.15, ce, ce + 0.2, po - 0.06, po + 0.06, 'fklrb');
  p.box(L - 0.26, L - 0.14, ce, ce + 0.2, 0, po, 'lrb');
  const n = p.lod > 1 ? 3 : p.lod ? 5 : 8;
  for (let i = 0; i < n; i++) { const s = 0.15 + ((L - 0.2) * i) / (n - 1); p.box(s - 0.04, s + 0.04, ce + 0.2, ce + 0.38, 0, dep + 0.2, p.lod > 1 ? 't' : p.lod ? 'lrt' : 'flrtb'); }
}

function draw(k: MassSite) {
  const b = k.model.base, wall = k.detail.style.wall, wins = D.windows(k, k.detail.walls), d = D.mainDoor(k);
  const Y = (h: number) => b + h;
  if (k.index === 1 && d) { plainly(k.m, () => pergola(k, d)); D.entrance(k, d, { kind: 'casing', width: 0.13, color: CREAM }); }
  if (k.index === 0) D.eaves(k, D.outerWalls(k), { rakes: false, fascia: 0.24, frieze: 0, color: BROWN, soffit: BROWN });
  D.sill(k, wins, { kind: 'stone', h: 0.11, d: 0.1, ext: 0.1, color: CREAM });
  plainly(k.m, () => {
    if (k.index === 1) {
      const w = facing(k, 0, 1);
      if (!w) return;
      const p = pen(k, w.e), L = w.e.len, o = 0.5, lo = Y(1.5), hi = Y(3.05), top = k.mass.y1;
      p.use(wall);
      p.box(0, L, b - 0.5, lo, 0, o, p.lod > 1 && !k.col ? 'f' : 'flrt');
      if (k.col) return;
      p.box(0, 0.5, lo, hi, 0, o, 'flr'); p.box(L - 0.5, L, lo, hi, 0, o, 'flr');
      p.box(0, L, hi, top, 0, o, 'flrb');
      p.use(CREAM).box(0.5, L - 0.5, hi - 0.16, hi, 0.2, o - 0.05, 'fb');
      const n = [8, 6, 2][p.lod], c = L / 2;
      const wave: Q[] = [];
      for (let i = 0; i <= n; i++) { const t = i / n; wave.push([t * (c - 0.45), top + 0.7 + 0.9 * (0.5 - 0.5 * Math.cos(t * Math.PI)) + 0.18 * Math.sin(t * Math.PI * 3)]); }
      const left = wave, right = wave.map(([s, h]): Q => [L - s, h]).reverse();
      const q = pen(k, edgeAB(pt2(w.e, 0, o), pt2(w.e, L, o)));
      parapet(q, [...left, [c - 0.45, top + 2.5], [c + 0.45, top + 2.5], ...right], top - 0.02, wall, CREAM, 0.08);
      const side = facing(k, 1, 0);
      if (side) parapet(pen(k, side.e), [[-o, top + 0.7], [side.e.len, top + 0.7]], top - 0.02, wall, CREAM, 0.08);
      const west = facing(k, -1, 0);
      if (west) parapet(pen(k, west.e), [[0, top + 0.7], [west.e.len + o, top + 0.7]], top - 0.02, wall, CREAM, 0.08);
      return;
    }
    if (k.col) return;
    const rise = k.detail.roof.top - k.mass.y1;
    for (const w of k.detail.walls) {
      if (Math.abs(w.e.nz) < 0.9) continue;
      const p = pen(k, w.e), L = w.e.len, y = k.mass.y1;
      p.use(CREAM);
      p.poly([[0, y], [L, y], [L / 2, y + rise]], 0.03);
      const cuts: Q[] = [[0, 1.0], [1.3, 1.0], [1.3, 1.5], [2.6, 1.5], [2.6, 1.25], [L - 2.6, 1.25], [L - 2.6, 1.5], [L - 1.3, 1.5], [L - 1.3, 1.0], [L, 1.0]];
      if (p.lod > 1) { if (w.e.nz > 0) p.front(0, L, y - 1.2, y + 0.01, 0.03); continue; }
      for (let i = 0; i < cuts.length - 1; i += 2) p.front(cuts[i][0], cuts[i + 1][0], y - cuts[i][1], y + 0.01, 0.03);
    }
    const west = facing(k, -1, 0);
    if (!west || k.lod > 1) return;
    const p = pen(k, west.e), c = 5.3, hw = 0.4, lo = Y(3.3), sp = Y(4.2), n = p.lod ? 4 : 8;
    const out = (g: number): Q[] => [[c - hw - g, lo], ...arc(c, hw + g, sp, hw + g, n), [c + hw + g, lo]];
    p.use(dim(wall, 0.8)).poly(out(0), 0.02);
    p.use(CREAM).band(out(0), out(0.14), 0.08);
    p.box(c - hw - 0.18, c + hw + 0.18, lo - 0.1, lo, 0, 0.12);
    groups(k, wins.filter((o) => o.wall === west), WHITE);
    for (const o of wins) {
      if (o.wall !== west) continue;
      guard(p, o.s0, o.s1, o.y0 - 0.12);
      if (o.s > 5) continue;
      p.use(CREAM).front(o.s - 0.4, o.s + 0.4, Y(0.25), Y(0.8), 0.02);
      p.use(plain(0x2e3a40, SURF.glass)).front(o.s - 0.33, o.s + 0.33, Y(0.32), Y(0.73), 0.03);
    }
    if (!p.lod) p.use(BROWN).box(0.1, 0.2, b, k.mass.y1 - 0.2, 0, 0.1, 'flr');
  });
}

export default {
  id: 'osm:way/904629543',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true, trim: true }); },
  draw,
  collide: draw,
} satisfies Site;
