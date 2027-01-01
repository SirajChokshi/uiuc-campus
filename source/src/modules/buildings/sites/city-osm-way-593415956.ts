
import { SURF, at, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const P = (c: number, s: number = SURF.plain): Surf => ({ s, c });

const LAMP = P(0xffd9a0, SURF.lamp);


const facing = (k: MassSite, nx: number, nz: number) =>
  k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.9).sort((a, b) => b.e.len - a.e.len)[0];

function reveal(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, t: number, d: number, surf: Surf) {
  const a = c - w / 2, b = c + w / 2;
  k.m.paint(surf);
  k.m.relief(e, a - t, a, y, y + h, d);
  k.m.relief(e, b, b + t, y, y + h, d);
  k.m.relief(e, a - t, b + t, y + h, y + h + t, d);
}


function say(k: MassSite, e: Edge, c: number, y: number, o: number, w: number, h: number, text: string, fg: number, bg: number, lit = false, font?: string) {
  k.signs.push({ text, p: at(e, c, y, o), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: false, lit, font });
}


function eachWindow(w: Wall, f: (c: number, y: number, wd: number, h: number) => void) {
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.depth) continue;
    for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) f(p.a + (i + 0.5) * p.bw, p.base + r * p.win.floorH + p.win.sill, p.win.w, p.win.h);
  }
}


function quad(k: MassSite, e: Edge, pts: [number, number, number][], ds: number, dy: number, dout: number) {
  k.m.faceTo(pts.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}


const DARK = P(0x2e2829), RIB = P(0x433b3c), UNDER = P(0x221e1f);
const SLAT = P(0x352c2e), LEAF = P(0xcfcab8), JOINT = P(0xa39e8e);
const TRIM = P(0x9c9686), HANDLE = P(0xa8a8a4, SURF.metal);
const BOARD = P(0xf6f5f1), RED = 0x84000c, INK = 0x0c0c0c;
const BRONZE = P(0x5e4830), BRONZE2 = P(0x7a6040), TANP = P(0xb49a78, SURF.concrete), CANVAS = P(0xa80c1e), CANVASD = P(0x7c0c1a);

const along = (e: Edge, z: number) => (z - e.a[1]) * e.tz;

function canopy(k: MassSite, e: Edge, c: number, y: number) {
  const m = k.m, half = 3.9, rise = 0.8, d = 1.6, t = 0.26, n = k.lod ? 8 : 18;
  const lift = (u: number) => rise * (1 - u * u);
  const Q = (i: number, up: number, o: number): P3 => { const u = (2 * i) / n - 1; return at(e, c + u * half, y + lift(u) + up, o); };
  for (let i = 0; i < n; i++) {
    m.paint(DARK);
    m.faceTo([Q(i, t, 0), Q(i + 1, t, 0), Q(i + 1, t, d), Q(i, t, d)], 0, 1, 0);
    m.faceTo([Q(i, 0, d), Q(i + 1, 0, d), Q(i + 1, t, d), Q(i, t, d)], e.nx, 0, e.nz);
    m.paint(UNDER).faceTo([Q(i, 0, 0), Q(i + 1, 0, 0), Q(i + 1, 0, d), Q(i, 0, d)], 0, -1, 0);
  }
  m.paint(DARK);
  for (const [i, dir] of [[0, -1], [n, 1]]) m.faceTo([Q(i, 0, 0), Q(i, 0, d), Q(i, t, d), Q(i, t, 0)], e.tx * dir, 0, e.tz * dir);
  if (k.lod) return;
  for (let i = 0; i < 6; i++) {
    const u = -0.85 + (1.7 * i) / 5, s = c + u * half, top = y + lift(u) + t, hold = y + 1.65;
    m.paint(DARK).beam(at(e, s, top - 0.02, d - 0.15), at(e, s, hold, 0.03), 0.06);
    m.relief(e, s - 0.08, s + 0.08, hold - 0.1, hold + 0.1, 0.06);
  }
  m.paint(LAMP);
  for (const u of [-0.6, 0.6]) { const s = c + u * half, b = y + lift(u); m.ebox(e, s - 0.12, s + 0.12, b - 0.04, b + 0.03, 0.6, 0.84, 2); }
}

function bay(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, back: number) {
  const m = k.m, a = s0 - 0.12, b = s1 + 0.12, top = k.top + 0.3, d = 0.6;
  m.paint(DARK).ebox(e, a, b, y1, top, 0, d, 1);
  m.paint(UNDER).faceTo([at(e, a, y1, 0), at(e, b, y1, 0), at(e, b, y1, d), at(e, a, y1, d)], 0, -1, 0);
  if (k.lod === 2) return;
  const o = back + 0.12, mid = s0 + (s1 - s0) * 0.52, N = 12, step = (mid - s0 - 0.2) / N;
  m.paint(SLAT);
  if (k.lod) { m.wall(e, s0, mid, y0, y1, 0, 0, o); return; }
  for (let i = 0; i <= N; i++) {
    const s = s0 + 0.1 + step * i, w = i === 5 || i === 7 || i === N ? 0.07 : 0.04;
    m.ebox(e, s - w, s + w, y0, y1, o, o + 0.1, 3);
  }
  for (const h of [0.1, 2.3, 4.8]) m.ebox(e, s0 + 0.05, mid, y0 + h, y0 + h + 0.14, o, o + 0.09);
  const pull = s0 + 0.1 + step * 6;
  m.paint(HANDLE);
  for (const q of [-0.08, 0.08]) m.ebox(e, pull + q - 0.03, pull + q + 0.03, y0 + 1.0, y0 + 1.4, o + 0.1, o + 0.13);
  m.paint(RIB);
  for (let s = a + 0.12; s < b - 0.05; s += 0.24) m.relief(e, s - 0.025, s + 0.025, y1, top, d + 0.04, true);
  m.paint(DARK).ebox(e, a - 0.03, b + 0.03, top - 0.08, top + 0.02, 0, d + 0.07);
  m.paint(LAMP).ebox(e, mid + 0.5, mid + 1.1, y1 - 0.03, y1, back + 0.15, back + 0.45, 2);
}

function overhead(k: MassSite, e: Edge, s: number, g: number, w: number, h: number) {
  const m = k.m, a = s - w / 2, b = s + w / 2;
  m.paint(LEAF).relief(e, a, b, g - 0.2, g + h, 0.16);
  m.paint(TRIM);
  m.relief(e, a - 0.14, a, g - 0.2, g + h, 0.22);
  m.relief(e, b, b + 0.14, g - 0.2, g + h, 0.22);
  m.relief(e, a - 0.14, b + 0.14, g + h, g + h + 0.17, 0.22);
  if (k.lod) return;
  m.paint(JOINT);
  for (let i = 1; i < 8; i++) { const y = g + (h * i) / 8; m.wall(e, a, b, y - 0.02, y + 0.02, 0, 0, 0.17); }
}

function frames(k: MassSite, e: Edge, c: number, y: number, w: number, h: number) {
  reveal(k, e, c, y, w, h, 0.12, 0.08, DARK);
  k.m.relief(e, c - w / 2 - 0.12, c + w / 2 + 0.12, y - 0.12, y, 0.1);
}

function board(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, d: number) {
  const r = 0.18, a = c - w / 2, b = c + w / 2, lo = y - h / 2, hi = y + h / 2, pts: [number, number][] = [];
  for (const [cx, cy, t0] of [[b - r, hi - r, 0], [a + r, hi - r, 1], [a + r, lo + r, 2], [b - r, lo + r, 3]])
    for (let i = 0; i <= 3; i++) { const t = ((t0 + i / 3) * Math.PI) / 2; pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); }
  k.m.paint(BOARD).faceTo(pts.map(([s, v]) => at(e, s, v, d)), e.nx, 0, e.nz);
  k.m.paint(P(0xcfcfcb));
  pts.forEach(([s, v], i) => {
    const [s2, v2] = pts[(i + 1) % pts.length], ds = (s + s2) / 2 - c, dv = (v + v2) / 2 - y;
    const es = v2 - v, ev = s - s2, f = es * ds + ev * dv < 0 ? -1 : 1;
    quad(k, e, [[s, v, 0], [s2, v2, 0], [s2, v2, d], [s, v, d]], es * f, ev * f, 0);
  });
}

function heavy(k: MassSite, e: Edge, c: number, y: number, o: number, w: number, h: number, text: string, fg: number, bg: number, depth: number, grow: number, lit = false) {
  const put = (ds: number, dy: number, out: number, layers: number) => k.signs.push({ text, p: at(e, c + ds, y + dy, o + 0.025 + depth + out), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: false, lit,
    bare: { depth, layers, markColor: fg, shadow: shade(bg, 0.5) } });
  put(0, 0, 0, 3);
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(a * grow, b * grow, 0.004, 0);
}

function ribs(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number) {
  const m = k.m, n = Math.round((s1 - s0) / 0.3), step = (s1 - s0) / n;
  m.paint(BRONZE).relief(e, s0, s1, y0, y1, 0.03);
  if (k.lod === 2) return;
  m.paint(BRONZE2);
  for (let i = 0; i < n; i++) {
    const s = s0 + (i + 0.5) * step, a = s - 0.05, b = s + 0.05;
    if (k.lod) { if (i % 2 === 0) m.wall(e, a - 0.03, b + 0.03, y0, y1, 0, 0, 0.06); continue; }
    m.wall(e, a, b, y0, y1, 0, 0, 0.08);
    quad(k, e, [[a - 0.03, y0, 0.03], [a, y0, 0.08], [a, y1, 0.08], [a - 0.03, y1, 0.03]], -1, 0, 0.6);
    quad(k, e, [[b + 0.03, y0, 0.03], [b, y0, 0.08], [b, y1, 0.08], [b + 0.03, y1, 0.03]], 1, 0, 0.6);
  }
  m.paint(BRONZE).ebox(e, s0, s1, y1 - 0.1, y1 + 0.03, 0, 0.11);
}

function awning(k: MassSite, e: Edge, s0: number, s1: number, y: number, wrap: number) {
  const m = k.m, d = 1.05, face = 0.85, r = 0.35, n = k.lod ? 1 : 4;
  const prof: [number, number][] = [[d, 0], [d, face]];
  for (let i = 1; i <= n; i++) { const t = (i / n) * Math.PI / 2; prof.push([d - r + r * Math.cos(t), face + r * Math.sin(t)]); }
  prof.push([0, face + r]);
  const A = (q: [number, number]): [number, number, number] => [s0, y + q[1], q[0]];
  const B = (q: [number, number]): [number, number, number] => [s1 + q[0], y + q[1], q[0]];
  const C = (q: [number, number]): [number, number, number] => [s1 + q[0], y + q[1], -wrap];
  m.paint(CANVAS);
  for (let i = 0; i < prof.length - 1; i++) {
    const p = prof[i], q = prof[i + 1], up = p[0] - q[0], out = q[1] - p[1];
    quad(k, e, [A(p), B(p), B(q), A(q)], 0, up, out);
    quad(k, e, [B(p), C(p), C(q), B(q)], out, up, 0);
  }
  const cap: [number, number][] = [[0, 0], ...prof];
  quad(k, e, cap.map(A), -1, 0, 0);
  quad(k, e, cap.map(C), 0, 0, -1);
  m.paint(CANVASD);
  quad(k, e, [[s0, y, 0], [s0, y, d], [s1 + d, y, d], [s1, y, 0]], 0, -1, 0);
  quad(k, e, [[s1, y, 0], [s1 + d, y, d], [s1 + d, y, -wrap], [s1, y, -wrap]], 0, -1, 0);
  if (k.lod) return;
  m.ebox(e, s0 - 0.01, s1 + d + 0.01, y, y + 0.05, d - 0.03, d + 0.01);
  m.ebox(e, s1 + d - 0.03, s1 + d + 0.01, y, y + 0.05, -wrap, d);
  k.signs.push({ text: 'DOORS WINDOWS', p: at(e, s1 - 0.9, y + face / 2 + 0.04, d + 0.03), nx: e.nx, nz: e.nz, w: 2.8, h: 0.9,
    fg: 0xffffff, bg: CANVAS.c, serif: false, lit: false, bare: { depth: 0.005, layers: 0, markColor: 0xffffff, shadow: CANVASD.c } });
}

function neil(k: MassSite, w: Wall) {
  const e = { ...w.e }, base = k.model.base, split = base + 3.6, top = k.top, wrap = 0.7;
  ribs(k, e, 0, e.len + 0.03, split, top);
  k.m.paint(BRONZE).ebox(e, e.len, e.len + 0.08, split, top, -wrap, 0.03);
  k.m.paint(TANP).ebox(e, e.len, e.len + 0.08, base - 0.6, split, -wrap, 0.03, 3);
  awning(k, e, along(e, 94.2), e.len, base + 2.95, wrap);
  if (k.lod) return;
  eachWindow(w, (c, y, wd, h) => frames(k, e, c, y, wd, h));
}

export default {
  id: 'osm:way/593415956',
  keepCorrections: true,
  arrange(_city, model) {
    model.b = { ...model.b, yearBuilt: 2005 };
  },
  draw(k) {
    if (k.index !== 0) return;
    const door = k.doors.find((o) => o.main), w = door?.wall;
    if (!door || !w) return;
    const e = w.e, base = k.model.base;
    const p = w.fit?.panels.find((q) => q.depth < 0);
    if (p) bay(k, e, p.s0, p.s1, base, p.y1, p.depth);
    const east = facing(k, 1, 0);
    if (east) neil(k, east);
    if (k.lod === 2) return;
    canopy(k, e, door.s, base + 2.9);
    const roll = k.doors.find((o) => o.kind === 'garage');
    if (roll) overhead(k, roll.wall.e, roll.s, roll.ground, roll.w, roll.h);
    const mid = along(e, 101.6);
    board(k, e, mid, base + 3.85, 11.0, 1.2, 0.1);
    if (k.lod) return;
    eachWindow(w, (c, y, wd, h) => frames(k, e, c, y, wd, h));
    say(k, e, mid, base + 3.85, 0.105, 10.7, 1.0, '.', BOARD.c, BOARD.c, true);
    heavy(k, e, mid, base + 3.85, 0.14, 11.3, 1.3, 'BACON & VAN BUSKIRK', RED, BOARD.c, 0.08, 0.018, true);
    const wall = w.style.wall.c;
    heavy(k, e, mid, base + 2.6, 0, 10.2, 0.85, 'GLASS      MIRRORS      WINDOWS      DOORS', INK, wall, 0.025, 0.009);
    k.signs.push({ text: "Bacon's", p: at(e, door.s, base + 3.12, 0.03), nx: e.nx, nz: e.nz, w: 1.8, h: 0.45, fg: 0x8a0c1c, bg: wall, serif: false, lit: false, font: 'script' });
    heavy(k, e, door.s, base + 2.7, 0, 1.8, 0.36, 'SHOWROOM', INK, wall, 0.02, 0.005);
  },
} satisfies Site;
