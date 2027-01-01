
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

const TAN = plain(0xc08a5c, SURF.stucco);
const WHITE = plain(0xe6e6e2);
const SHADE = plain(0xb4b4ae);
const SLAT = plain(0x3a2e29);
const DARK = plain(0x2e2a28);
const PURPLE = plain(0x5c1a80);
const STONE = plain(0x8f8a80, SURF.concrete);
const PAVE = plain(0xaaa59a, SURF.concrete);

function crown(p: Pen, c: number, hw: number, o: number, up = 0.3) {
  const k = p.k, top = k.top, spring = top + up, rise = 0.5, t = 0.32, back = -1.5, o0 = back - 0.15, o1 = o + 0.4;
  const n = [10, 4, 2][p.lod], wave = hw - 0.15, R = hw + 0.55;
  const H = (s: number) => { const u = Math.min(1, Math.abs(s - c) / wave); return spring + rise * (0.5 + 0.5 * Math.cos(u * Math.PI)); };
  p.use(TAN).box(c - hw, c + hw, top - 0.6, spring, back, o, p.lod > 1 ? 'f' : 'fklr');
  const xs = p.lod > 1 ? [c - R, c, c + R] : [c - R, ...Array.from({ length: n + 1 }, (_, i) => c - wave + (2 * wave * i) / n), c + R];
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i], b = xs[i + 1], ha = H(a), hb = H(b), end = p.lod < 2 && (i === 0 || i === xs.length - 2);
    const face: Q[] = [[a, ha], [b, hb], [b, hb + t], [a, ha + t]];
    p.use(WHITE).poly(face, o1);
    p.quad([p.P(a, ha + t, o0), p.P(b, hb + t, o0), p.P(b, hb + t, o1), p.P(a, ha + t, o1)], 0, 1, 0);
    if (p.lod > 1) { p.use(TAN).poly([[a, spring], [b, spring], [b, hb], [a, ha]], o); continue; }
    p.use(SHADE).poly(face, o0, -1);
    p.quad([p.P(a, ha, o0), p.P(b, hb, o0), p.P(b, hb, o1), p.P(a, ha, o1)], 0, -1, 0);
    if (!end) {
      const fill: Q[] = [[a, spring], [b, spring], [b, hb + 0.03], [a, ha + 0.03]];
      p.use(TAN).poly(fill, o);
      p.poly(fill, back, -1);
    }
  }
  if (p.lod > 1) return;
  p.use(WHITE);
  p.side(c - R, spring, spring + t, o0, o1, -1);
  p.side(c + R, spring, spring + t, o0, o1, 1);
}

function awning(p: Pen, s0: number, s1: number, y: number, d = 0.95) {
  if (p.lod > 1) return;
  p.use(SLAT);
  if (p.lod) { p.box(s0, s1, y, y + 0.2, 0, d, 'ftb'); return; }
  p.box(s0, s1, y, y + 0.2, d - 0.08, d, 'flrtb');
  for (const s of [s0, s1 - 0.08]) p.box(s, s + 0.08, y, y + 0.2, 0, d - 0.08, 'lrtb');
  const n = Math.round((s1 - s0) / 0.32);
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; p.box(s - 0.04, s + 0.04, y + 0.02, y + 0.16, 0, d - 0.08, 'lrtb'); }
  p.use(DARK);
  for (const s of [s0 + 0.25, s1 - 0.25]) p.m.beam(p.P(s, y + 0.18, d - 0.05), p.P(s, y + 1.15, 0), 0.04);
}

function lamp(p: Pen, s: number, y: number, o = 0) {
  if (p.lod) return;
  p.use(DARK).box(s - 0.08, s + 0.08, y, y + 0.28, o, o + 0.16, 'flrt');
  p.use(plain(0xffc98a, SURF.lamp)).flat(s - 0.07, s + 0.07, y, o + 0.01, o + 0.15, -1);
}

function bell(p: Pen, c: number, y: number, o: number) {
  if (p.lod > 1) return;
  const n = p.lod ? 4 : 8;
  const dome = (r: number, w: number, h: number, dy: number): Q[] => [
    [c - w, y + dy], [c + w, y + dy],
    ...Array.from({ length: n + 1 }, (_, i): Q => { const a = (i / n) * Math.PI; return [c + r * Math.cos(a), y + dy + h + r * Math.sin(a)]; }),
  ];
  p.use(PURPLE).poly(dome(0.5, 0.72, 0.42, 0), o);
  p.poly([[c - 0.22, y - 0.06], [c + 0.22, y - 0.06], [c + 0.12, y - 0.24], [c - 0.12, y - 0.24]], o);
  if (!p.lod) p.use(plain(0x9a3cc0)).poly(dome(0.34, 0.5, 0.32, 0.1), o + 0.01);
}

function pave(p: Pen, s0: number, s1: number, o0: number, o1: number, lift = 0.1) {
  if (p.lod > 1) return;
  const step = [2, 8, 40][p.lod], ns = Math.ceil((s1 - s0) / step), no = Math.ceil((o1 - o0) / step);
  const G = (i: number, j: number, d = lift): P3 => { const s = s0 + ((s1 - s0) * i) / ns, o = o0 + ((o1 - o0) * j) / no; return p.P(s, p.ground(s, o) + d, o); };
  for (let i = 0; i < ns; i++) for (let j = 0; j < no; j++) p.quad([G(i, j), G(i + 1, j), G(i + 1, j + 1), G(i, j + 1)], 0, 1, 0);
  if (p.lod || lift !== 0.1) return;
  for (let i = 0; i < ns; i++) p.quad([G(i, no), G(i + 1, no), G(i + 1, no, -0.3), G(i, no, -0.3)], 0, 0, 1);
  for (const [i, d] of [[0, -1], [ns, 1]]) for (let j = 0; j < no; j++) p.quad([G(i, j), G(i, j + 1), G(i, j + 1, -0.3), G(i, j, -0.3)], d, 0, 0);
}

function south(p: Pen, d: Door) {
  const k = p.k, c = d.s, hw = 1.7, o = 0.22, b = k.model.base, g = d.ground + d.rise, head = g + d.h + 0.08, j = d.w / 2 + 0.1;
  crown(p, c, hw, o);
  p.use(TAN);
  const f = p.lod > 1 ? 'f' : 'flr';
  p.box(c - hw, c - j, b - 0.5, k.top - 0.6, 0, o, f);
  p.box(c + j, c + hw, b - 0.5, k.top - 0.6, 0, o, f);
  p.box(c - j, c + j, head, k.top - 0.6, 0, o, p.lod ? 'f' : 'fb');
  bell(p, c, b + 4.35, o + 0.03);
  if (p.lod > 1) return;
  const y = b + 2.95;
  p.use(DARK).box(c - 1.5, c + 1.5, y, y + 0.3, o, o + 0.9, p.lod ? 'ftb' : 'flrtb');
  awning(p, c - 4.6, c - 1.85, y);
  p.use(STONE).box(c - hw - 0.04, c - j, b - 0.5, b + 0.8, 0, o + 0.04, p.lod ? 'f' : 'flrt');
  p.box(c + j, c + hw + 0.04, b - 0.5, b + 0.8, 0, o + 0.04, p.lod ? 'f' : 'flrt');
  for (const s of [c - 1.35, c + 1.35]) lamp(p, s, b + 2.3, o);
  for (const s of [c - 3.9, c - 2.6]) lamp(p, s, b + 4.4);
  lamp(p, c + 2.6, b + 3.2);
}

function coping(p: Pen, gap?: Q) {
  if (p.lod > 1) return;
  const top = p.k.top;
  p.use(plain(0x3a3a3c));
  for (const [a, b] of gap ? [[0, gap[0]], [gap[1], p.e.len]] : [[0, p.e.len]]) p.box(a, b, top - 0.18, top + 0.01, -0.25, 0.05, p.lod ? 'f' : 'ft');
}

function draw(k: MassSite) {
  if (k.index !== 0 || k.col) return;
  plainly(k.m, () => {
    const b = k.model.base;
    const east = facing(k, 1, 0, 6), wing = k.detail.walls.find((w) => w.e.nx > 0.9 && w.e.len < 4);
    if (east) {
      const p = pen(k, east.e);
      crown(p, east.e.len / 2, 1.9, 0, 1.15);
      p.use(PAVE);
      pave(p, -0.4, east.e.len, 0, 2.6);
      pave(p, -4.6, -0.4, -2.8, 2.6);
    }
    if (wing) {
      const p = pen(k, wing.e);
      awning(p, 0.25, wing.e.len - 0.2, b + 2.95, 0.8);
      lamp(p, wing.e.len / 2, b + 4.4);
    }
    const d = k.doors.find((q) => q.wall.e.nz > 0.9);
    for (const w of k.detail.walls) {
      const c = w.e.len / 2;
      coping(pen(k, w.e), w === east ? [c - 1.9, c + 1.9] : d && w === d.wall ? [d.s - 1.7, d.s + 1.7] : undefined);
    }
    if (d) {
      const p = pen(k, d.wall.e);
      south(p, d);
      p.use(PAVE);
      pave(p, 0, d.wall.e.len, 0, 1.8);
    }
    const north = facing(k, 0, -1, 10);
    if (north && k.lod === 0) {
      const p = pen(k, north.e);
      for (const s of [3, 10, 13.5, 19.5]) lamp(p, s, b + 4.3);
      p.use(SLAT).box(north.e.len / 2 - 1, north.e.len / 2 + 1, b + 2.45, b + 2.65, 0, 0.6);
    }
  });
}

export default { id: 'osm:way/638310491', keepCorrections: true, draw } satisfies Site;
