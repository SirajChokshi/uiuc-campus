
import { SURF, at, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';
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

const GREEN = plain(0x4f8f78);
const LATTICE = plain(0xa89878);

function draw(k: MassSite) {
  const b = k.model.base, wall = k.detail.style.wall, wins = D.windows(k, k.detail.walls), d = D.mainDoor(k);
  const Y = (h: number) => b + h;
  if (k.index === 1) {
    const f = D.stoop(k, d, { width: 1.5, landing: 0.7, rails: 'right', rail: 'iron', nosing: true });
    if (d) plainly(k.m, () => { const e = d.wall.e, o = (f?.end ?? 1.5) - 0.2; const [x, z] = pt2(e, d.s, o + 0.6); walk(k, [[x + 0.75, z], [1059.8, z]], 1.3); });
    D.entrance(k, d, { kind: 'casing', width: 0.13, color: GREEN });
    D.casing(k, wins, { width: 0.09, d: 0.05, color: GREEN });
  }
  D.sill(k, wins, { kind: 'stone', h: 0.12, d: 0.1, ext: 0.1, color: GREEN });
  if (k.col) return;
  plainly(k.m, () => {
    const foot = k.mass.y1 - 0.02, lo = Y(4.45), hi = Y(4.95);
    for (const w of k.detail.walls) {
      const e = w.e, L = e.len, p = pen(k, e);
      if (k.index === 1) {
        if (e.nx > 0.9) continue;
        parapet(p, [[0, Y(3.7)], [L, Y(3.7)]], foot, wall, GREEN, 0.1);
        continue;
      }
      if (e.nx < -0.9) parapet(p, [[0, lo + 0.15], [0.8, lo + 0.15], [0.8, lo], [2.6, lo], [4.0, hi], [6.3, hi], [7.7, lo], [L - 0.8, lo], [L - 0.8, lo + 0.15], [L, lo + 0.15]], foot, wall, GREEN, 0.12);
      else if (e.nz > 0.9) {
        parapet(p, [[0, lo + 0.15], [0.8, lo + 0.15], [0.8, lo], [3.0, lo], [4.0, hi - 0.1], [5.4, hi - 0.1], [6.4, lo], [L, lo]], foot, wall, GREEN, 0.12);
        if (p.lod < 2) {
          p.use(LATTICE);
          if (p.lod) p.front(0.3, 1.5, b, b + 2.6, 0.15);
          else {
            for (let s = 0.3; s <= 1.51; s += 0.2) p.front(s, s + 0.05, b - 0.2, b + 2.6, 0.15);
            for (let h = 0.2; h < 2.6; h += 0.2) p.front(0.3, 1.55, b + h, b + h + 0.05, 0.16);
          }
        }
      } else parapet(p, [[0, lo], [L, lo]], foot, wall, GREEN, 0.12);
    }
    if (k.index === 1) for (const o of wins) mullions(pen(k, o.wall.e), o.s0, o.s1, o.y0, o.y1, Math.round(o.width / 0.8), GREEN);
    else { groups(k, wins, GREEN); k.m.paint(wall).box(1068.8, Y(4.0), -513.6, 0.8, 2.4, 0.8); k.m.paint(GREEN).box(1068.8, Y(6.4), -513.6, 0.9, 0.1, 0.9); }
  });
}

export default {
  id: 'osm:way/904629442',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true, trim: true }); },
  draw,
  collide: draw,
} satisfies Site;
