
import { MODE, SURF, at, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const RECESS = 5, CORNER = 6;
const STOREY = 4.1, PALE_H = 0.8, GLASS_H = 2.6, BAYS = 5;
const CROWN = 2 * STOREY + 1.55;

const plain = (c: number): Surf => ({ s: SURF.plain, c });
const TEAL = plain(0x2c9a8c), CROWN_TEAL = plain(0x36a39a), PALE = plain(0xc6cece);
const FRAME = plain(0xc2cac7), WHITE = plain(0xe4e6e4), SOFFIT = plain(0xcfcfc8);
const BLIND = 0x7fb3a9, BLIND2 = 0x64998e;
const SILL: Surf = { s: SURF.dressed, c: 0xcbbcae };
const PAVE: Surf = { s: SURF.concrete, c: 0xa39e93 };
const DARK = plain(0x2b2e30), UNIT = plain(0xc4c3bc), JOINT = plain(0x9c9c96), INTAKE = plain(0x55595a), STEEL = plain(0xa8acae);
const RED = plain(0xc8324e), SILVER = plain(0xe2e4e4);
const GLASS = 0x2a9c88, WEST_GLASS = 0x1e7464, WINDOW_GLASS = 0x267a6c;
const OPEN_SKY = 40;

type Panel = NonNullable<Wall['fit']>['panels'][number];
type Q = [number, number];
const grid = (p: Panel) => (Array.isArray(p.src.muntins) ? (p.src.muntins as number[]) : [1, 1]);
const kindOf = (p: Panel) => grid(p)[1];
const panelsOf = (w: Wall) => (w.fit?.panels ?? []).filter((p) => p.win);
const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

const quad = (k: MassSite, e: Edge, a: number, b: number, lo: number, hi: number, o: number) => k.m.wall(e, a, b, lo, hi, a, lo, o);
const flat = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, lo: number, hi: number, o0: number, o1: number, d: number) =>
  k.m.faceTo([at(e, s, lo, o0), at(e, s, lo, o1), at(e, s, hi, o1), at(e, s, hi, o0)], e.tx * d, 0, e.tz * d);

function dropDoor(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, seat = d.seat ?? 0, y = d.ground + d.rise;
  const s0 = d.s - d.w / 2 - 0.2, s1 = d.s + d.w / 2 + 0.6, [cx, cz] = pt2(e, d.s, seat), R = d.w + 1;
  const hit = (i: number) => {
    const v = i * 10, h = m.f[v + 1] - y;
    if (h < -0.02 || h > d.h + 0.2) return false;
    const x = m.f[v] - e.a[0], z = m.f[v + 2] - e.a[1], u = x * e.tx + z * e.tz, o = x * e.nx + z * e.nz - seat;
    return u > s0 && u < s1 && o > -0.02 && o < 0.27 && m.c[i * 4 + 3] !== SURF.concrete;
  };
  for (let t = 0; t < m.ni; t += 3) {
    const v = m.idx[t] * 10;
    if (Math.abs(m.f[v] - cx) > R || Math.abs(m.f[v + 2] - cz) > R) continue;
    if (hit(m.idx[t]) && hit(m.idx[t + 1]) && hit(m.idx[t + 2])) m.idx[t + 1] = m.idx[t + 2] = m.idx[t];
  }
}

function doors(k: MassSite, e: Edge, d: Door, g: number, top: number) {
  const c = d.s, a = c - d.w / 2, b = c + d.w / 2, y = d.ground + d.rise, h = y + d.h, o = g + 0.07, t = 0.08;
  k.m.paint(FRAME);
  if (k.lod) { quad(k, e, c - 0.07, c + 0.07, y, h, o); quad(k, e, a - 0.06, a + 0.06, y, h, o); quad(k, e, b - 0.06, b + 0.06, y, h, o); return; }
  const put = (s0: number, s1: number, lo: number, hi: number) => (k.close ? k.m.ebox(e, s0, s1, lo, hi, g, o) : quad(k, e, s0, s1, lo, hi, o));
  put(a - 0.04, a + t, y, top); put(b - t, b + 0.04, y, top); put(c - t, c + t, y, h);
  put(a, b, h - t, h + 0.04); put(a, b, y, y + 0.22);
  if (k.close) for (const q of [-1, 1]) k.m.paint(STEEL).ebox(e, c + q * 0.17 - 0.02, c + q * 0.17 + 0.02, y + 0.85, y + 1.45, o, o + 0.06);
}


function curtain(k: MassSite, w: Wall, p: Panel) {
  const m = k.m, e = w.e, a = p.s0, b = p.s1, y = k.model.base, g = p.depth, kind = kindOf(p), n = grid(p)[0], pw = (b - a) / n;
  const top = kind === CORNER ? y + CROWN : p.y1, o = g + (k.lod > 1 ? 0.08 : 0.03), f = o + 0.015;
  const door = kind === RECESS ? k.doors.find((d) => d.wall === w && d.s > a && d.s < b) : undefined;
  for (let r = 0; r < 2; r++) {
    const lo = y + r * STOREY, head = lo + GLASS_H, mid = lo + STOREY - PALE_H, hi = Math.min(top, lo + STOREY);
    m.paint(TEAL); quad(k, e, a, b, head, Math.min(top, mid), o);
    if (top > mid) { m.paint(PALE); quad(k, e, a, b, mid, hi, o); }
    if (k.lod > 1) continue;
    for (let i = 0; i < n; i++) {
      const run = hash(Math.floor(i / 3) + p.index * 7, r + 1), v = hash(i + p.index * 13, r + 5);
      if (run > (e.nx > 0 ? 0.3 : 0.12) || v > 0.8) continue;
      const x0 = a + i * pw, x1 = x0 + pw;
      if (door && !r && x1 > door.s - door.w / 2 - 0.1 && x0 < door.s + door.w / 2 + 0.1) continue;
      const col = v < 0.45 ? BLIND : BLIND2, y0 = head - GLASS_H * (0.5 + 0.5 * hash(Math.floor(i / 3), r + p.index));
      const V = (x: number, h: number, c: number) => { const q = at(e, x, h, g + 0.015); return m.paint(plain(c)).v(q[0], h, q[2], e.nx, 0, e.nz, x, h); };
      m.q(V(x0, y0, col), V(x1, y0, col), V(x1, head, shade(col, 0.8)), V(x0, head, shade(col, 0.8)));
    }
    if (k.lod) continue;
    m.paint(FRAME);
    for (const h of [head, mid, hi]) if (h <= top + 0.01) quad(k, e, a, b, h - 0.04, h + 0.04, f);
    if (!r) quad(k, e, a, b, lo, lo + 0.1, f);
  }
  if (kind === CORNER) { m.paint(CROWN_TEAL); quad(k, e, a, b, y + 2 * STOREY, top, o); }
  if (k.lod > 1) return;
  m.paint(FRAME);
  const hw = k.lod ? 0.05 : 0.035;
  for (let i = 1; i < n; i++) {
    const x = a + i * pw, cut = door && Math.abs(x - door.s) < door.w / 2 + 0.25;
    quad(k, e, x - hw, x + hw, cut ? y + GLASS_H : y, top, f + 0.005);
  }
  quad(k, e, a, a + 0.1, y, top, f + 0.005); quad(k, e, b - 0.1, b, y, top, f + 0.005);
  if (kind === CORNER) {
    m.paint(WHITE);
    if (k.lod) quad(k, e, a, b, top, k.top, f); else m.ebox(e, a, b, top, k.top + 0.03, -0.32, 0.08);
  }
  if (door) doors(k, e, door, g, y + GLASS_H);
}

function pave(k: MassSite, e: Edge, a: number, b: number, o0: number, o1: number) {
  const m = k.m, lift = k.lod ? 0.1 : 0.07, n = k.lod > 1 ? 2 : Math.ceil((b - a) / (k.lod ? 8 : 4)), q = k.lod ? 1 : Math.ceil((o1 - o0) / 3);
  const G = (s: number, o: number, l = lift): P3 => { const [x, z] = pt2(e, s, Math.max(o, 0.4)); return at(e, s, Math.max(k.groundY(x, z), k.model.base - 0.3) + l, o); };
  m.paint(PAVE);
  for (let i = 0; i < n; i++) {
    const s0 = a + ((b - a) * i) / n, s1 = a + ((b - a) * (i + 1)) / n;
    for (let j = 0; j < q; j++) {
      const p = o0 + ((o1 - o0) * j) / q, r = o0 + ((o1 - o0) * (j + 1)) / q;
      m.faceTo([G(s0, p), G(s1, p), G(s1, r), G(s0, r)], 0, 1, 0);
    }
    if (!k.lod) m.faceTo([G(s0, o1), G(s1, o1), G(s1, o1 + 0.3, -0.06), G(s0, o1 + 0.3, -0.06)], 0, 1, 0);
  }
  if (!k.lod) for (const [s, d] of [[a, -1], [b, 1]]) m.faceTo([G(s, 0), G(s + d * 0.3, 0, -0.06), G(s + d * 0.3, o1, -0.06), G(s, o1)], 0, 1, 0);
}

function recess(k: MassSite, w: Wall, p: Panel) {
  const m = k.m, e = w.e, a = p.s0, b = p.s1, y = k.model.base, east = e.nx > 0;
  for (let i = 1; i < BAYS; i++) {
    const s = a + ((b - a) * i) / BAYS, [x, z] = pt2(e, s, -0.45);
    if (k.col) { m.box(x, y - 0.5, z, 0.5, p.y1 - y + 0.5, 0.5, 1, 0, 3); continue; }
    m.paint(WHITE);
    if (k.lod > 1) quad(k, e, s - 0.28, s + 0.28, y, p.y1, -0.3);
    else m.cyl(x, y - 0.5, z, 0.28, 0.28, p.y1 - y + 0.5, k.lod ? 8 : 14, false);
  }
  const door = k.doors.find((d) => d.wall === w && d.s > a && d.s < b);
  const board = east && door ? door.s - 5.9 : NaN;
  if (k.col) { if (!Number.isNaN(board)) m.ebox(e, board - 1.4, board + 1.4, y, y + 2.4, -0.2, 0.02); return; }
  pave(k, e, a - 0.3, b + 0.3, p.depth, east ? 4.5 : 1.5);
  if (k.lod > 1) return;
  m.paint(SOFFIT); flat(k, e, a, b, p.y1 - 0.02, p.depth, 0, -1);
  if (!Number.isNaN(board)) {
    m.paint(DARK).ebox(e, board - 1.4, board + 1.4, y + 0.85, y + 2.4, -0.2, 0.02);
    for (const d of [-1.1, 1.1]) m.ebox(e, board + d - 0.06, board + d + 0.06, y - 0.3, y + 0.85, -0.15, -0.03, 3);
  }
  if (k.lod) return;
  if (east) for (const i of [1, 4]) {
    const s = a + ((b - a) * (i + 0.5)) / BAYS, [x, z] = pt2(e, s, 1.2), g = k.groundY(x, z) + 0.07;
    m.paint(DARK).ebox(e, s - 0.9, s + 0.9, g + 0.4, g + 0.47, 0.95, 1.45);
    m.ebox(e, s - 0.9, s + 0.9, g + 0.55, g + 0.9, 0.9, 0.96);
    for (const d of [-0.75, 0.75]) m.ebox(e, s + d - 0.04, s + d + 0.04, g, g + 0.4, 1.0, 1.4, 3);
  }
}


function windows(k: MassSite, w: Wall, p: Panel) {
  if (k.lod) return;
  const e = w.e, win = p.win!;
  k.m.paint(SILL);
  for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) {
    const c = p.a + (i + 0.5) * p.bw, a = c - win.w / 2 - 0.04, b = c + win.w / 2 + 0.04, y = p.base + r * win.floorH + win.sill;
    if (w.fit!.cuts.some((q) => q.blank && q.s0 < c && q.s1 > c && q.y0 < y + 0.5 && q.y1 > y)) continue;
    quad(k, e, a, b, y - 0.1, y + 0.02, 0.06);
    flat(k, e, a, b, y + 0.02, -0.15, 0.06, 1);
    k.m.faceTo([at(e, a, y - 0.15, 0), at(e, b, y - 0.15, 0), at(e, b, y - 0.1, 0.06), at(e, a, y - 0.1, 0.06)], e.nx, -1, e.nz);
    if (k.close) { cheek(k, e, a, y - 0.1, y + 0.02, 0, 0.06, -1); cheek(k, e, b, y - 0.1, y + 0.02, 0, 0.06, 1); }
  }
}


function pen(k: MassSite, e: Edge, c: number, y: number, z: number) {
  const m = k.m, o = k.lod ? 0.08 : 0.1;
  const P = (q: Q, l = 0) => at(e, c + q[0] * z, y + q[1] * z, o + l);
  const poly = (pts: Q[], l = 0) => m.faceTo(pts.map((q) => P(q, l)), e.nx, 0, e.nz);
  const stroke = (pts: Q[], w: (t: number) => number, l = 0) => {
    const side = pts.map((q, i): [Q, Q] => {
      const A = pts[Math.max(0, i - 1)], B = pts[Math.min(pts.length - 1, i + 1)], dx = B[0] - A[0], dy = B[1] - A[1], d = Math.hypot(dx, dy) || 1, h = w(i / (pts.length - 1)) / 2 / d;
      return [[q[0] - dy * h, q[1] + dx * h], [q[0] + dy * h, q[1] - dx * h]];
    });
    for (let i = 0; i + 1 < side.length; i++) poly([side[i][0], side[i][1], side[i + 1][1], side[i + 1][0]], l);
  };
  const curve = (A: Q, B: Q, C: Q, n = k.lod ? 5 : 10): Q[] => Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    return [u * u * A[0] + 2 * u * t * B[0] + t * t * C[0], u * u * A[1] + 2 * u * t * B[1] + t * t * C[1]];
  });
  const ring = (x: number, yy: number, r: number, w: number, n: number, turn = 0) => {
    const pts: Q[] = Array.from({ length: n + 1 }, (_, i) => { const t = turn + (i / n) * Math.PI * 2; return [x + r * Math.cos(t), yy + r * Math.sin(t)]; });
    stroke(pts, () => w);
  };
  return { poly, stroke, curve, ring };
}

function logos(k: MassSite, w: Wall) {
  if (k.lod > 1) return;
  const m = k.m, e = w.e, y = k.model.base;
  if (e.nx > 0.9) {
    const s = pen(k, e, 57.2, y + 7.95, 1);
    m.paint(RED);
    const n = k.lod ? 6 : 12;
    const outer = [...s.curve([-1.4, 0.7], [0.7, 1.75], [2.35, 1.5], n), ...s.curve([2.35, 1.5], [2.95, 1.25], [1.45, 0.15], n >> 1).slice(1)];
    const inner = [...s.curve([-1.4, 0.66], [0.6, 1.42], [1.55, 1.0], n), ...s.curve([1.55, 1.0], [1.85, 0.75], [1.4, 0.15], n >> 1).slice(1)];
    for (let i = 0; i + 1 < outer.length; i++) s.poly([outer[i], inner[i], inner[i + 1], outer[i + 1]]);
    s.stroke(s.curve([1.25, -0.2], [0.9, -0.65], [0.35, -1.0], k.lod ? 3 : 6), (t) => 0.24 - 0.18 * t);
    const g = pen(k, e, 3.0, y + 7.45, 1.1);
    m.paint(SILVER);
    for (let i = 0; i < 5; i++) {
      const t = Math.PI / 2 + (i * Math.PI * 2) / 5, x = 0.38 * Math.cos(t), yy = 0.15 + 0.38 * Math.sin(t);
      g.ring(x, yy, 0.22, 0.11, k.lod ? 6 : 10);
      if (!k.lod) g.poly(Array.from({ length: 6 }, (_, j): Q => [x + 0.07 * Math.cos(j * 1.047), yy + 0.07 * Math.sin(j * 1.047)]));
    }
    g.stroke([[0, -0.1], [0, -0.62]], () => 0.13);
    g.stroke(g.curve([-0.85, -0.8], [0, -0.45], [0.85, -0.8]), (t) => 0.04 + 0.1 * Math.sin(t * Math.PI));
  } else if (e.nx < -0.9) {
    const r = pen(k, e, 58.35, y + 7.9, 1);
    m.paint(SILVER);
    r.ring(0, 0, 0.42, 0.1, 4);
    r.ring(0, 0, 0.2, 0.08, 4);
    if (!k.lod) r.poly([[0.09, 0], [0, 0.09], [-0.09, 0], [0, -0.09]]);
  }
}


function handler(k: MassSite, x0: number, x1: number, z: number) {
  const m = k.m, y = k.mass.y1, L = x1 - x0, cx = (x0 + x1) / 2, D = 2.6, foot = y + 0.8, H = 1.9;
  if (k.col) { m.box(cx, y, z, L, 0.8 + H, D, 1, 0, 1); return; }
  m.paint(DARK).box(cx, y, z, L + 0.3, 0.8, D + 0.3, 1, 0, 1);
  m.paint(UNIT).box(cx + 1.1, foot, z, L - 2.2, H, D, 1, 0, 1);
  m.paint(k.lod > 1 ? UNIT : INTAKE).box(x0 + 1.1, foot, z, 2.1, H - 0.3, D - 0.2, 1, 0, 3);
  if (k.lod < 2) m.paint(UNIT).box(x0 + 1.1, foot, z, 2.2, 0.5, D, 1, 0, 3);
  m.paint(UNIT).box(x0 + 1.1, foot + H - 0.3, z, 2.2, 0.3, D, 1, 0, 0);
  if (k.lod > 1) return;
  for (const dx of [0.08, 1.1]) for (const dz of [-1, 1]) m.paint(UNIT).box(x0 + dx, foot, z + dz * (D / 2 - 0.08), 0.16, H - 0.3, 0.16, 1, 0, 3);
  m.paint(DARK);
  for (const dx of [0.6, 1.6]) for (const dz of [-0.62, 0.62]) m.cyl(x0 + dx, foot + H, z + dz, 0.42, 0.42, 0.08, k.lod ? 6 : 10);
  if (k.lod) return;
  m.paint(JOINT);
  for (let x = x0 + 3.6; x < x1 - 0.5; x += 1.4) m.box(x, foot, z, 0.05, H + 0.01, D + 0.02, 1, 0, 1);
  m.paint({ s: SURF.louver, c: 0x9a9c9a }).box(x1 + 0.02, foot + 0.3, z, 0.04, H - 0.6, D - 0.5, 1, 0, 3);
  m.paint(STEEL);
  for (const dz of [-2.4, 2.4]) { m.cyl(x0 + 0.6, y, z + dz, 0.14, 0.14, 1.1, 6); m.cyl(x0 + 1.3, y, z + dz, 0.14, 0.14, 1.1, 6); }
}

function roof(k: MassSite) {
  const m = k.m, y = k.mass.y1;
  handler(k, -1128.5, -1117, 1988.5);
  handler(k, -1128.5, -1117, 2006.5);
  for (const [x, z, w, d, h] of [[-1121.2, 2015.5, 1.6, 3.2, 1.2], [-1118.8, 2015.5, 1.6, 3.2, 1.2], [-1114, 1978, 2.2, 2.2, 1.1]]) {
    m.paint(UNIT).box(x, y, z, w, h, d, 1, 0, 1);
    if (k.col || k.lod) continue;
    m.paint(DARK).cyl(x, y + h, z, 0.55, 0.55, 0.06, 8);
  }
  if (k.col || k.lod) return;
  m.paint(WHITE).box(-1126.5, y, 2023.5, 0.5, 0.6, 0.5, 1, 0, 1);
  m.cyl(-1126.5, y + 0.6, 2023.5, 0.16, 0.12, 3.2, 6);
  m.paint(STEEL);
  for (const [x, z] of [[-1121.5, 1993.5], [-1121.3, 1998.5], [-1128.8, 1981.5], [-1116, 2017]]) m.cyl(x, y, z, 0.25, 0.25, 0.5, 6);
}


function build(k: MassSite) {
  roof(k);
  for (const w of k.detail.walls) {
    for (const p of panelsOf(w)) {
      const kind = kindOf(p);
      if (kind === RECESS) recess(k, w, p);
      if (k.col) continue;
      if (kind === RECESS || kind === CORNER) curtain(k, w, p); else windows(k, w, p);
    }
    if (k.col) continue;
    logos(k, w);
    if (w.e.nz < -0.9 && k.lod < 2) for (const d of k.doors) if (d.wall === w) pave(k, w.e, d.s - 0.9, d.s + 0.9, 0, 4.8);
  }
}

export default {
  id: 'osm:way/138383862',
  arrange(city, model) {
    for (const d of model.detail!) for (const w of d.walls) for (const p of panelsOf(w)) {
      const L = p.s1 - p.s0, [n, kind] = grid(p);
      const common = { mode: MODE.curtain, cols: 1, rows: 1, trimBits: 0, frame: FRAME.c, group: 1, band: 0, lit: Math.max(p.win!.lit, 0.6), base: model.base - OPEN_SKY };
      let win: Win;
      if (kind === RECESS || kind === CORNER) {
        p.n = Math.max(1, Math.round(n / 4)); p.bw = L / p.n; p.a = p.s0; p.rows = 3; p.base = p.y0 - PALE_H; p.holes = undefined;
        win = { ...p.win!, ...common, floorH: STOREY, w: p.bw, h: GLASS_H, sill: PALE_H, lift: 0, recess: 0.05, deep: undefined, frameW: 0.03, glass: w.e.nx > 0 ? GLASS : WEST_GLASS, seed: 17 + p.index, lit: 1.5 };
      } else {
        p.rows = 2; p.base = p.y0;
        win = { ...p.win!, ...common, floorH: STOREY, h: 1.6, sill: 0.25, lift: -2, recess: 0.18, deep: true, frameW: 0.05, frame: 0x8f9896, glass: WINDOW_GLASS, seed: 23 };
      }
      p.win = win; p.id = city.addStyle(win);
    }
  },
  draw(k) {
    if (k.lod < 2) for (const d of k.doors) if ((d.seat ?? 0) < -0.5) dropDoor(k, d);
    build(k);
  },
  collide: build,
} satisfies Site;
