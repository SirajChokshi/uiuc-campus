import { SURF, at, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';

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

const WHITE = plain(0xf2f0ea);
const RED = plain(0x8c1426);
const PAVE = plain(0xaaa59a, SURF.concrete);
const JOINT = plain(0x918c82);
const LIFT = 0.07;

function pave(p: Pen, s0: number, s1: number, o0: number, o1: number, lift = LIFT, ease = 0) {
  const step = [1.6, 5, 40][p.lod], ns = Math.ceil((s1 - s0) / step), no = Math.ceil((o1 - o0) / step);
  const G = (s: number, o: number, d = lift): P3 => p.P(s, p.ground(s, o) + (ease && s > s1 - ease ? d * (s1 - s) / ease - 0.03 * (1 - (s1 - s) / ease) : d), o);
  const S = (i: number) => s0 + ((s1 - s0) * i) / ns, O = (j: number) => o0 + ((o1 - o0) * j) / no;
  for (let i = 0; i < ns; i++) for (let j = 0; j < no; j++) p.quad([G(S(i), O(j)), G(S(i + 1), O(j)), G(S(i + 1), O(j + 1)), G(S(i), O(j + 1))], 0, 1, 0);
  if (p.lod || lift !== LIFT) return;
  for (let i = 0; i < ns; i++) p.quad([G(S(i), o1), G(S(i + 1), o1), G(S(i + 1), o1, -0.2), G(S(i), o1, -0.2)], 0, 0, 1);
  for (let j = 0; j < no; j++) p.quad([G(s0, O(j)), G(s0, O(j + 1)), G(s0, O(j + 1), -0.2), G(s0, O(j), -0.2)], -1, 0, 0);
}

function board(k: MassSite, d: Door) {
  const e = d.wall.e, p = pen(k, e), c = d.s, hw = 1.9, o = 0.62, y0 = d.ground + d.rise + d.h + 0.06, y1 = y0 + 0.95;
  p.use(WHITE);
  p.box(c - hw, c + hw, y0, y1, o - 0.14, o, 'fklrtb');
  p.box(c - hw + 0.3, c + hw - 0.3, y0 - 0.08, y0 + 0.04, 0, o - 0.02, p.lod ? 'b' : 'lrtb');
  p.use(RED);
  p.front(c - hw, c + hw, y0, y0 + 0.1, o + 0.01);
  if (p.lod < 2) p.box(c - hw - 0.05, c + hw + 0.05, y1, y1 + 0.07, o - 0.18, o + 0.05, p.lod ? 'ft' : 'fklrtb');
  if (!p.lod) {
    p.use(WHITE);
    for (const q of [-1, 1]) {
      const s = c + q * (d.w / 2 + 0.22);
      p.box(s - 0.1, s + 0.1, d.ground - 0.2, y0 - 0.08, 0, 0.1, 'flr');
      p.cheek(s, [[0.1, y0 - 0.6], [o - 0.1, y0 - 0.08], [0.1, y0 - 0.08]], 1);
      p.cheek(s, [[0.1, y0 - 0.6], [o - 0.1, y0 - 0.08], [0.1, y0 - 0.08]], -1);
    }
  }
  if (k.lod === 0) k.signs.push({ text: 'Coach House Garages', p: at(e, c, (y0 + 0.1 + y1) / 2, o + 0.03), nx: e.nx, nz: e.nz, w: 2 * hw - 0.2, h: y1 - y0 - 0.18, fg: 0x151515, bg: 0xf2f0ea, serif: false, lit: true });
}

function draw(k: MassSite) {
  if (k.col || k.index !== 0) return;
  const d = k.doors.find((q) => q.main);
  if (!d) return;
  plainly(k.m, () => {
    board(k, d);
    const p = pen(k, d.wall.e), L = p.e.len, s0 = d.s - 1.6, W = 3.0, end = L + 3.2;
    p.use(PAVE);
    pave(p, s0, end, 0, W, LIFT, 1.4);
    pave(p, L, end, -2.6, 0, LIFT, 1.4);
    if (!p.lod) {
      p.use(JOINT);
      for (let s = s0 + 1.6; s < end - 1.5; s += 1.6) pave(p, s, s + 0.03, s < L ? 0 : -2.6, W, LIFT + 0.008);
    }
  });
}

export default { id: 'osm:way/1094958165', keepCorrections: true, draw } satisfies Site;
