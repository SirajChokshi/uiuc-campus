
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

function draw(k: MassSite) {
  const d = D.mainDoor(k);
  if (k.col) return;
  if (d) plainly(k.m, () => {
    const p = pen(k, d.wall.e), c = d.s, hw = d.w / 2, y = d.ground + d.rise, head = y + d.h;
    p.use(plain(0x6e4a40)).box(c - hw - 0.3, c + hw + 0.3, head + 0.06, Math.max(head + 0.4, Math.min(head + 0.6, k.top - 0.12)), 0, 0.14, p.lod ? 'f' : 'flrb');
    p.use(plain(0xbdbab3, SURF.concrete));
    const G = (s: number, o: number): P3 => p.P(s, p.ground(s, o) + 0.06, o);
    const L = p.e.len + 5.4, n = p.lod ? 2 : 6;
    for (let i = 0; i < n; i++) { const a = c - 1.4 + ((L - c + 1.4) * i) / n, b = c - 1.4 + ((L - c + 1.4) * (i + 1)) / n; p.quad([G(a, 0), G(b, 0), G(b, 1.8), G(a, 1.8)], 0, 1, 0); }
    if (!p.lod) {
      p.use(plain(0xffe2b0, SURF.lamp));
      for (const q of [-1, 1]) p.box(c + q * (hw + 0.4) - 0.08, c + q * (hw + 0.4) + 0.08, head - 0.45, head - 0.15, 0, 0.1, 'flrtb');
    }
  });
  D.surround(k, D.windows(k, D.outerWalls(k)), { sill: { kind: 'stone', h: 0.1, d: 0.08 }, head: { kind: 'soldier', h: 0.2 }, casing: false, color: plain(0xcfc6b4, SURF.stone) });
}

export default { id: 'osm:way/651220135', keepCorrections: true, draw } satisfies Site;
