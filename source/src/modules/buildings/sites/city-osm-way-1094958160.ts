
import { MODE, SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const YELLOW = paint(0xd4a600), RED = paint(0xa8322a), GREEN = paint(0x2c6a36), SOFFIT = paint(0x6e6458);
const TRIM = paint(0xc4c3bb), DARK = paint(0x2e3033), GLASS = paint(0x3a4148, SURF.glass), STEEL = paint(0x9a9d9f, SURF.metal);
const CONCRETE = paint(0xa8a398, SURF.concrete), GRAVEL = paint(0x6e675c, SURF.gravel), ASPHALT = paint(0x5f5f5e, SURF.concrete);
const WALK = paint(0x7c7a75, SURF.concrete), LINE = paint(0xcfcdc5), VINYL = paint(0xd9d8d0);

const flat = (k: MassSite, c: Surf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.paint(c).wall(e, s0, s1, y0, y1, s0, y0, o);
const slab = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);
const hash = (i: number, j = 0) => { const v = Math.sin(i * 127.1 + 311.7 + j * 74.7) * 43758.5453; return v - Math.floor(v); };
const ground = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };

function fascia(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, green: number, ends: [boolean, boolean]) {
  const b = k.model.base, lo = b + y0, hi = b + y1, m = k.m;
  flat(k, YELLOW, e, s0, s1, lo, hi, d);
  if (k.lod === 2) return;
  if (ends[0]) cheek(k, e, s0, lo, hi, 0, d, -1);
  if (ends[1]) cheek(k, e, s1, lo, hi, 0, d, 1);
  m.paint(SOFFIT); slab(k, e, s0, s1, lo, 0, d, -1);
  m.paint(paint(shade(YELLOW.c, 0.7))); slab(k, e, s0, s1, hi, 0, d, 1);
  const stripe = (c: Surf, y: number, h: number) => {
    flat(k, c, e, s0, s1, b + y, b + y + h, d + 0.012);
    if (k.lod) return;
    if (ends[0]) cheek(k, e, s0 - 0.012, b + y, b + y + h, 0, d, -1);
    if (ends[1]) cheek(k, e, s1 + 0.012, b + y, b + y + h, 0, d, 1);
  };
  const pair = (c: Surf, y: number) => { if (k.lod) stripe(c, y + 0.05, 0.2); else { stripe(c, y, 0.11); stripe(c, y + 0.19, 0.11); } };
  if (k.lod) stripe(RED, y0 + 0.06, 0.18); else { stripe(RED, y0 + 0.05, 0.09); stripe(RED, y0 + 0.2, 0.09); }
  pair(GREEN, green);
}

type F = (v: number) => number;
type Field = (s: number, o: number) => number;
const span = (a: number, b: number, st: number) => { const n = Math.max(1, Math.round((b - a) / st)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
const bank = (d: number, base = 0.07) => Math.max(base, 0.178 - Math.max(0, d - 0.1) * 0.1);

function lay(k: MassSite, c: Surf, e: Edge, us: number[], lo: F, hi: F, n: number, Y: Field, skirt = '', curb = false) {
  const cols = curb && !k.lod ? n + 2 : n, m = k.m.paint(c), i0 = m.nv, N = cols + 1;
  const SO = (u: number, j: number): [number, number] => {
    const a = lo(u), b = hi(u);
    if (cols === n) return [u, a + ((b - a) * j) / n];
    return [u, j <= n ? a + ((b - 1.2 - a) * j) / n : b - 1.2 + 0.6 * (j - n)];
  };
  const P = (u: number, j: number, drop = 0): P3 => { const [s, o] = SO(u, j); return at(e, s, Y(s, o) - drop, o); };
  if (c === GRAVEL && !k.lod) gravel(k, e, us[0], us[us.length - 1], lo(us[0]), hi(us[0]), Y);
  else {
    for (const u of us) for (let j = 0; j <= cols; j++) {
      const [s, o] = SO(u, j), [x, y, z] = at(e, s, Y(s, o), o);
      m.v(x, y, z, 0, 1, 0, x, z);
    }
    const flip = e.tx * e.nz - e.tz * e.nx > 0;
    for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < cols; j++) {
      const a = i0 + i * N + j, b = a + N;
      if (flip) m.q(a, a + 1, b + 1, b); else m.q(a, b, b + 1, a + 1);
    }
  }
  if (k.lod) return;
  m.col = shade(c.c, 0.85);
  const mid = us.length >> 1, C = P(us[mid], cols / 2);
  const side = (p: [number, number][]) => {
    for (let i = 0; i < p.length - 1; i++) {
      const A = P(...p[i]), B = P(...p[i + 1]);
      m.faceTo([P(...p[i], 0.4), P(...p[i + 1], 0.4), B, A], (A[0] + B[0]) / 2 - C[0], 0, (A[2] + B[2]) / 2 - C[2]);
    }
  };
  const js = Array.from({ length: N }, (_, j) => j);
  if (skirt.includes('l')) side(us.map((u) => [u, 0]));
  if (skirt.includes('h')) side(us.map((u) => [u, cols]));
  if (skirt.includes('a')) side(js.map((j) => [us[0], j]));
  if (skirt.includes('b')) side(js.map((j) => [us[us.length - 1], j]));
}
const K = (v: number): F => () => v;

function line(k: MassSite, e: Edge, Y: Field, s0: number, o0: number, s1: number, o1: number, w = 0.12) {
  const L = Math.hypot(s1 - s0, o1 - o0), ds = ((o1 - o0) / L) * w / 2, dO = (-(s1 - s0) / L) * w / 2, n = Math.ceil(L / 2);
  const P = (t: number, q: number): P3 => { const s = s0 + (s1 - s0) * t + ds * q, o = o0 + (o1 - o0) * t + dO * q; return at(e, s, Y(s, o) + 0.02, o); };
  for (let i = 0; i < n; i++) k.m.faceTo([P(i / n, -1), P((i + 1) / n, -1), P((i + 1) / n, 1), P(i / n, 1)], 0, 1, 0);
}

function gravel(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number, Y: Field) {
  const m = k.m, cell = k.close ? 0.26 : 1.2, ns = Math.max(1, Math.round((s1 - s0) / cell)), no = Math.max(1, Math.round((o1 - o0) / cell));
  const ds = (s1 - s0) / ns, dO = (o1 - o0) / no, pts: P3[] = [];
  for (let i = 0; i <= ns; i++) for (let j = 0; j <= no; j++) {
    const inS = i > 0 && i < ns, inO = j > 0 && j < no, q = i * 57 + j + s0 * 13 + o0 * 7;
    const s = s0 + (i + (inS ? (hash(q) - 0.5) * 0.7 : 0)) * ds, o = o0 + (j + (inO ? (hash(q, 1) - 0.5) * 0.7 : 0)) * dO;
    pts.push(at(e, s, Y(s, o) + (inS && inO ? 0.035 * hash(q, 2) : 0), o));
  }
  const tones = [0x857d70, 0x756e63, 0x918878, 0x7c7468, 0x6c665c, 0x82786a];
  for (let i = 0; i < ns; i++) for (let j = 0; j < no; j++) {
    const a = i * (no + 1) + j, c = a + no + 1, q = i * 91 + j * 3 + s0;
    m.col = tones[Math.floor(hash(q, 5) * 6)]; m.faceTo([pts[a], pts[c], pts[c + 1]], 0, 1, 0);
    m.col = tones[Math.floor(hash(q, 6) * 6)]; m.faceTo([pts[a], pts[c + 1], pts[a + 1]], 0, 1, 0);
  }
}

function lobe(k: MassSite, x: number, y: number, z: number, r: number, h: number, tone: number, i: number, tall: boolean) {
  const m = k.m, n = k.lod ? 5 : 7;
  const rings = k.lod ? [[1, 0], [0.7, 0.8]] : tall ? [[0.75, 0], [1, 0.3], [0.8, 0.65], [0.4, 0.95]] : [[0.85, 0], [1, 0.45], [0.9, 0.8], [0.55, 1]];
  m.paint(paint(tone, SURF.foliage));
  const v0 = m.nv, N = n + 1;
  rings.forEach(([q, t], j) => {
    m.col = shade(tone, 0.65 + 0.6 * t);
    for (let a = 0; a <= n; a++) {
      const c = a % n, ang = (-a / n) * Math.PI * 2 + i, cx = Math.cos(ang), cz = Math.sin(ang), w = r * q * (0.78 + 0.44 * hash(i * 31 + c, j));
      const up = 0.3 + t, l = Math.hypot(1 - t * 0.6, up);
      m.v(x + cx * w, y + h * t * (0.92 + 0.16 * hash(i * 17 + c, j + 9)), z + cz * w, (cx * (1 - t * 0.6)) / l, up / l, (cz * (1 - t * 0.6)) / l, (a / n) * 6.283 * r, h * t);
    }
  });
  for (let j = 0; j < rings.length - 1; j++) for (let a = 0; a < n; a++) { const v = v0 + j * N + a; m.q(v, v + N, v + N + 1, v + 1); }
  const c = m.v(x, y + h * 1.08, z, 0, 1, 0, 0, 0), last = v0 + (rings.length - 1) * N;
  for (let a = 0; a < n; a++) m.tri(c, last + a, last + a + 1);
}

function shrub(k: MassSite, e: Edge, s: number, o: number, r: number, h: number, i: number, tall = false) {
  const tone = [0x5c7a36, 0x6a873c, 0x52702e, 0x86963e][i % 4], [x, z] = pt2(e, s, o), y = k.groundY(x, z) + 0.02;
  lobe(k, x, y, z, r, h, tone, i, tall);
  if (k.lod) return;
  for (const q of [-1, 1]) {
    const [u, v] = pt2(e, s + q * r * 0.6, o + (hash(i, q + 3) - 0.5) * r * 0.5);
    lobe(k, u, y, v, r * 0.7, h * (0.6 + 0.25 * hash(i, q + 7)), shade(tone, q > 0 ? 1.08 : 0.94), i * 3 + q + 1, tall);
  }
}

function window(k: MassSite, e: Edge, s: number, y: number, wd: number, h: number, frame: number) {
  const win = { ...k.detail.style.win, frame, cols: 1, rows: 1 };
  flat(k, paint(frame), e, s - wd / 2 - 0.08, s + wd / 2 + 0.08, y - 0.08, y + h + 0.08, 0.02);
  k.pane(e, s - wd / 2, s + wd / 2, y, y + h, 0.04, win, MODE.punched);
}

const D = 0.55;
const storeCurb = (s: number) => 3.02 - 0.0262 * s;

function store(k: MassSite) {
  const walls = k.detail.walls, west = walls.find((w) => w.e.nx < -0.9)!, south = walls.find((w) => w.e.nz > 0.9)!, north = walls.find((w) => w.e.nz < -0.9)!;
  const b = k.model.base, top = k.mass.y1 - b;
  fascia(k, west.e, -D, west.e.len + D, 2.5, top, D, 4.5, [false, false]);
  fascia(k, south.e, -D, south.e.len, 2.5, top, D, 4.5, [false, true]);
  fascia(k, north.e, 0, north.e.len + D, 2.5, top, D, 4.5, [false, false]);
  const shingle = paint(0x6a6763, SURF.shingle), y = k.mass.y1 + 0.03, cut = 13.2, L = west.e.len;
  const n0 = north.e.a, n1 = south.e.b, inner = (t: number): P3 => [n0[0] + (n1[0] - n0[0]) * t, y, n0[1] + (n1[1] - n0[1]) * t];
  k.m.paint(shingle).faceTo([at(west.e, cut, y, 0), at(west.e, L, y, 0), inner(1), inner(cut / L)], 0, 1, 0);
  if (k.lod === 2) return;
  const clad = k.detail.style.wall;
  for (const [w, a, c] of [[west, 0, 1.0], [west, 27.5, L], [south, 0, 0.2], [south, 8.4, south.e.len]] as [Wall, number, number][]) k.m.paint(clad).ebox(w.e, a, c, b - 0.8, b + 2.8, 0, 0.4, 3);
  k.m.paint(clad).ebox(west.e, L, L + 0.4, b - 0.8, b + 2.8, 0, 0.4, 3);
  cheek(k, west.e, L + 0.4, b - 0.8, b + 2.8, 0, 0.4, 1);
  window(k, north.e, 4.6, b + 0.9, 1.8, 1.3, 0x2e3033);

  const e = west.e, st = k.lod ? 10 : 2.5;
  const Y: Field = (s, o) => ground(k, e, s, Math.min(o, storeCurb(s) - 0.3)) + (k.lod ? 0.12 : bank(storeCurb(s) - o));
  const edge = (s: number) => storeCurb(s) + 0.08, bed = 1.4, d0 = 24.8, d1 = 26.4, lot = 35.5;
  lay(k, WALK, e, span(-0.6, lot, st), K(bed), edge, k.lod ? 1 : 2, Y);
  lay(k, WALK, e, [d0, d1], K(0), K(bed), 1, Y);
  lay(k, GRAVEL, e, span(-0.6, d0, st), K(0), K(bed), 1, Y, 'l');
  lay(k, GRAVEL, e, span(d1, 30.8, st), K(0), K(bed), 1, Y, 'b');
  lay(k, GRAVEL, e, span(28.4, 30.8, st), K(-8.7), K(0), k.lod ? 1 : 3, Y, 'lb');
  const far = 49, back = -17.5;
  lay(k, ASPHALT, e, span(lot, far, k.lod ? 14 : 3), K(back), K(0), k.lod ? 2 : 6, Y, 'lab');
  lay(k, ASPHALT, e, span(lot, far, k.lod ? 14 : 3), K(0), edge, 1, Y, 'b', true);
  const row: [number, number, number][] = [[1.4, 0.45, 0.6], [2.8, 0.5, 0.7], [5.2, 0.5, 0.75], [6.5, 0.45, 0.65], [9.6, 0.5, 0.8], [12.4, 0.45, 0.65], [13.8, 0.5, 0.75], [16.6, 0.5, 0.8], [19.4, 0.45, 0.7], [20.8, 0.5, 0.8], [23.6, 0.45, 0.7], [27.4, 0.5, 0.8]];
  row.forEach(([s, r, h], i) => shrub(k, e, s, 0.95, r, h, i % 3));
  shrub(k, e, 29.6, 0.7, 0.6, 0.9, 3);
  for (let i = 0; i < 7; i++) shrub(k, south.e, 0.9 + i * 1.15, 1.5 + 0.2 * hash(i, 5), 0.62, 0.8 + 0.15 * hash(i, 7), i < 4 ? 3 : i % 3);
  if (k.lod) return;
  k.m.paint(LINE);
  for (let s = 36.6; s < far; s += 2.8) line(k, e, Y, s, back + 0.4, s, back + 5.6);
}

function gable(k: MassSite, e: Edge, c: number, hw: number) {
  const m = k.m, b = k.model.base, y0 = b + 4.2, y1 = b + 6.3, d = 0.75, lip = 0.3, t = 0.16;
  const wall = k.detail.style.wall, roof = k.detail.style.roof;
  m.paint(wall).faceTo([at(e, c - hw, y0, d), at(e, c + hw, y0, d), at(e, c, y1, d)], e.nx, 0, e.nz);
  for (const q of [-1, 1]) {
    const s = c + q * (hw + lip), y = y0 - (lip * (y1 - y0)) / hw, o = d + lip;
    const A = at(e, s, y + t, o), B = at(e, c, y1 + t, o), C = at(e, c, y1 + t, -3.4), E = at(e, s, y + t, 0);
    m.paint(roof).faceTo([A, B, C, E], e.tx * q, 1.5, e.tz * q);
    if (k.lod === 2) continue;
    m.paint(TRIM).faceTo([at(e, s, y - 0.06, o), at(e, c, y1 - 0.06, o), B, A], e.nx, 0, e.nz);
    m.faceTo([at(e, s, y - 0.06, o), at(e, c, y1 - 0.06, o), at(e, c, y1 - 0.06, 0), at(e, s, y - 0.06, 0)], 0, -1, 0);
    m.faceTo([at(e, s, y - 0.06, 0), at(e, s, y - 0.06, o), A, E], e.tx * q, 0, e.tz * q);
  }
  if (k.lod === 2) return;
  m.paint(TRIM); slab(k, e, c - hw, c + hw, y0, 0, d, -1);
  m.ebox(e, c - hw - 0.1, c + hw + 0.1, y0 - 0.08, y0 + 0.18, 0, d + 0.05, 0);
  const half = (r: number, o: number, col: Surf) => {
    const n = k.lod ? 5 : 10, pts: P3[] = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; pts.push(at(e, c + r * Math.cos(a), y0 + 0.36 + r * Math.sin(a), o)); }
    m.paint(col).faceTo(pts, e.nx, 0, e.nz);
  };
  half(0.95, d + 0.02, TRIM); half(0.82, d + 0.04, GLASS);
  if (k.lod) return;
  m.paint(TRIM);
  for (const a of [0.25, 0.5, 0.75]) m.beam(at(e, c, y0 + 0.36, d + 0.06), at(e, c + 0.82 * Math.cos(a * Math.PI), y0 + 0.36 + 0.82 * Math.sin(a * Math.PI), d + 0.06), 0.04);
}

const gardenCurb = (s: number) => 11.3 - 0.0335 * s;
const driveS = (o: number) => -8.107 + 0.0665 * o;
const driveE = (s: number) => -3.286 + 0.051 * (s + 16.324);
const CORNER = -3.69;
const drive = (s: number, o: number) => { const a = s - driveS(o), c = driveE(s) - o; return a > 0 && c > 0 ? Math.hypot(a, c) : Math.max(a, c); };

function garden(k: MassSite) {
  const walls = k.detail.walls, b = k.model.base, m = k.m, R = k.detail.roof;
  const west = walls.find((w) => w.e.nx < -0.9 && w.taken.length), jog = walls.find((w) => w.e.nx < -0.9 && w.e.len < 5)!, south = walls.find((w) => w.e.nz > 0.9)!;
  const d = 0.3;
  fascia(k, jog.e, 0, jog.e.len + d, 2.5, k.mass.y1 - b - 0.05, d, 4.5, [false, false]);
  fascia(k, south.e, -d, south.e.len, 2.5, k.mass.y1 - b - 0.05, d, 4.5, [false, true]);
  if (!k.lod) k.signs.push({ text: '1402', p: at(south.e, 1.5, b + 3.7, d + 0.05), nx: south.e.nx, nz: south.e.nz, w: 1.6, h: 0.6, fg: 0x8e2a22, bg: YELLOW.c, serif: false, lit: false, bare: { depth: 0.04, layers: 2, markColor: 0xe9e6df, shadow: shade(YELLOW.c, 0.5) } });
  if (!west) return;
  const e = west.e, [t0, t1] = west.taken[0], c = (t0 + t1) / 2;
  gable(k, e, c, (t1 - t0) / 2);
  if (k.lod === 2) return;
  grounds(k, e, c);
  enclosure(k, e);
  shrub(k, e, t1 + 0.9, 1.1, 0.7, 2.1, 2, true);
  shrub(k, e, t0 - 0.9, 1.1, 0.6, 1.1, 1);
  if (!k.lod) {
    shrub(k, e, t1 + 2.8, 1.1, 0.55, 0.8, 3);
    const g = ground(k, e, 0.2, 0.1);
    m.paint(TRIM).beam(at(e, 0.2, k.mass.y1 - 0.1, 0.3), at(e, 0.2, k.mass.y1 - 0.4, 0.08), 0.09);
    m.beam(at(e, 0.2, k.mass.y1 - 0.4, 0.08), at(e, 0.2, g + 0.1, 0.08), 0.09);
  }
  const [x, z] = pt2(e, c + 0.6, -4.6), y = R.heightAt(x, z) - 0.3;
  m.paint(DARK).box(x, y, z, 1.0, 1.2, 1.0, e.tx, e.tz);
  if (!k.lod) {
    m.paint(STEEL).box(x, y + 1.2, z, 1.2, 0.35, 1.2, e.tx, e.tz, 0);
    const [fx, fz] = pt2(e, c - 1.4, -4.4), fy = R.heightAt(fx, fz) - 0.3;
    m.cyl(fx, fy, fz, 0.3, 0.3, 0.8, 10, false); m.cyl(fx, fy + 0.8, fz, 0.45, 0.3, 0.3, 10);
  }
}

const PEN = { s0: -3.0, s1: -0.5, o0: -3.4, o1: -0.4 };
function enclosure(k: MassSite, e: Edge) {
  const m = k.m, { s0, s1, o0, o1 } = PEN, g = ground(k, e, (s0 + s1) / 2, (o0 + o1) / 2), h = g + 1.9;
  m.paint(VINYL).ebox(e, s0, s1, g - 0.4, h, o0, o1, 3);
  if (k.lod) return;
  m.paint(paint(0x4a4a48)); slab(k, e, s0, s1, h - 0.5, o0, o1, 1);
  m.paint(paint(0xc4c3bb));
  for (const s of [s0, s1]) for (const o of [o0, o1]) m.ebox(e, s - 0.07, s + 0.07, g - 0.4, h + 0.08, o - 0.07, o + 0.07, 1);
  for (let o = o0 + 0.2; o < o1 - 0.1; o += 0.2) cheek(k, e, s0 - 0.01, g + 0.1, h - 0.1, o, o + 0.025, -1);
  for (let s = s0 + 0.2; s < s1 - 0.1; s += 0.2) m.wall(e, s, s + 0.025, g + 0.1, h - 0.1, 0, 0, o1 + 0.01);
}

function grounds(k: MassSite, e: Edge, c: number) {
  const m = k.m, st = k.lod ? 10 : 2.5;
  const T: Field = (s, o) => {
    const qo = Math.min(o, gardenCurb(s) - 0.4);
    if (drive(s, qo) >= 0.4) return ground(k, e, s, qo);
    return s - driveS(qo) > driveE(s) - qo ? ground(k, e, driveS(qo) + 0.4, qo) : ground(k, e, s, driveE(s) - 0.4);
  };
  const Y: Field = (s, o) => {
    if (k.lod) return T(s, o) + 0.12;
    const dd = drive(s, o);
    return T(s, o) + Math.max(bank(dd), bank(gardenCurb(s) - o));
  };
  const edge = (s: number) => gardenCurb(s) + 0.08;
  const end = 1.4, east = -9.8, north = -15.2;

  const prof = k.lod ? [0, 1.8] : [-0.08, 0.1, 0.6, 1.2, 1.8];
  const outer = k.lod ? [1] : [0.35, 0.7, 1];
  const rows: [number, number][][] = [], last = prof[prof.length - 1];
  const station = (P: (t: number) => [number, number], Q: [number, number]) => {
    const r = prof.map(P), [s0, o0] = P(last);
    for (const f of outer) r.push([s0 + (Q[0] - s0) * f, o0 + (Q[1] - o0) * f]);
    rows.push(r);
  };
  const cs = driveS(CORNER);
  for (const s of span(north, cs - 1.8, k.lod ? 10 : 2.5)) station((t) => [s, driveE(s) - t], [s, east]);
  const corner = (t: number): [number, number] => [cs + t, CORNER - t];
  station(corner, [0, east]);
  station(corner, [0, -6.5]);
  station(corner, [0, -1.9]);
  station(corner, [end, -1.9]);
  for (const o of k.lod ? [4, 11.7] : [-1.9, 0.5, 3, 5.5, 8, 9.9, 10.7, 11.2, 11.7]) {
    const P = (t: number): [number, number] => { const s = driveS(o) + t; return [s, Math.min(o, edge(s))]; };
    station(P, [end, Math.min(o, edge(end))]);
  }
  sheet(k, ASPHALT, e, rows, Y);

  const w0 = 2.6, w1 = 4.4, p0 = c - 1.3, p1 = c + 1.0, s2 = 13.4;
  lay(k, CONCRETE, e, span(p0, p1, st), K(0), edge, k.lod ? 1 : 4, Y, 'ab', true);
  lay(k, CONCRETE, e, span(end, p0, st), K(w0), K(w1), 1, Y, 'h');
  lay(k, GRAVEL, e, span(end, p0, st), K(0), K(w0), 1, Y, 'l');
  lay(k, GRAVEL, e, span(p1, e.len, st), K(0), K(w0), 1, Y, 'l');
  lay(k, CONCRETE, e, span(p1, s2, st), K(w0), K(4.2), 1, Y);
  lay(k, GRAVEL, e, span(p1, s2, st), K(4.2), K(5.9), 1, Y, 'h');
  lay(k, CONCRETE, e, span(s2, e.len, st), K(w0), edge, k.lod ? 1 : 3, Y, 'ab', true);
  if (k.lod) return;

  m.paint(LINE);
  for (let s = -14.6; s < -3.5; s += 2.7) line(k, e, Y, s, east + 0.3, s, east + 5.2);
  for (const o of [3.4, 6.1, 7.7, 10.4]) line(k, e, Y, -4.4, o, end - 0.3, o);
  line(k, e, Y, -4.4, 6.1, -4.4, 7.7);
  for (let s = -4.2; s < 0; s += 1.1) line(k, e, Y, s, 6.1, s + 1.0, 7.7);
  for (const o of [4.75, 9.05]) { const y = Y(end - 0.6, o); m.paint(paint(0xb8962a)).ebox(e, end - 0.75, end - 0.57, y - 0.05, y + 0.1, o - 0.9, o + 0.9, 1); }
}

function sheet(k: MassSite, c: Surf, e: Edge, rows: [number, number][][], Y: Field) {
  const m = k.m.paint(c), i0 = m.nv, N = rows[0].length;
  const pts = rows.map((r) => r.map(([s, o]) => at(e, s, Y(s, o), o)));
  for (const r of pts) for (const [x, y, z] of r) m.v(x, y, z, 0, 1, 0, x, z);
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < N - 1; j++) {
    const a = i0 + i * N + j, b = a + N, A = pts[i][j], B = pts[i + 1][j], C = pts[i + 1][j + 1], D = pts[i][j + 1];
    const turn = (B[0] - A[0]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[0] - A[0]) + (C[0] - A[0]) * (D[2] - A[2]) - (C[2] - A[2]) * (D[0] - A[0]);
    if (turn < 0) m.q(a, b, b + 1, a + 1); else m.q(a, a + 1, b + 1, b);
  }
  if (k.lod) return;
  const low = (p: P3): P3 => [p[0], p[1] - 0.4, p[2]];
  const rim = (p: P3[], dx: number, dz: number) => { for (let i = 0; i < p.length - 1; i++) m.faceTo([low(p[i]), low(p[i + 1]), p[i + 1], p[i]], dx, 0, dz); };
  rim(pts[0], -e.tx, -e.tz);
  rim(pts.filter((_, i) => rows[i][N - 1][1] === rows[0][N - 1][1]).map((r) => r[N - 1]), -e.nx, -e.nz);
  rim(pts.filter((_, i) => rows[i][N - 1][0] > 1).map((r) => r[N - 1]), e.tx, e.tz);
}

export default {
  id: 'osm:way/1094958160',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 0) store(k);
    else if (k.mass.part === 1) garden(k);
  },
  collide(k) {
    if (k.mass.part !== 1) return;
    const e = k.detail.walls.find((w) => w.e.nx < -0.9 && w.taken.length)?.e;
    if (!e) return;
    const g = ground(k, e, (PEN.s0 + PEN.s1) / 2, (PEN.o0 + PEN.o1) / 2);
    k.m.ebox(e, PEN.s0, PEN.s1, g - 0.4, g + 1.9, PEN.o0, PEN.o1, 1);
  },
} satisfies Site;
