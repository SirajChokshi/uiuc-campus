import { MODE, SURF, at, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const FH = 3.25, SILL = 1.25, OPEN = 1.55, CH = 0.3, PAR = 1.3, OUT = 0.55, COL = 0.38, DEEP = 6.5;
const STEP = 1145.5, MID = -1069;
const STEEL: Surf = { s: SURF.metal, c: 0x3a3b3c }, LAMP: Surf = { s: SURF.lamp, c: 0xfff2d8 };
const LINE: Surf = { s: SURF.plain, c: 0xc9b46a }, DARK: Surf = { s: SURF.plain, c: 0x2b2a29 };

const slab = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);
const back = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) =>
  k.m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)], -e.nx, 0, -e.nz);

function sign(k: MassSite, e: Edge, s: number, y: number, o: number, text: string, w: number, h: number, fg: number, bg: number, lit: boolean) {
  if (k.lod > 0) return;
  k.m.paint({ s: SURF.plain, c: bg }).ebox(e, s - w / 2, s + w / 2, y - h / 2, y + h / 2, o - 0.1, o);
  k.signs.push({ text, p: at(e, s, y, o + 0.01), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: false, lit });
}

function parking(k: MassSite, e: Edge, s: number, y: number, o: number, r: number) {
  if (k.lod === 2) return;
  const blue = 0x1c3f86, q = r * 0.35, pts: P3[] = [], n = k.lod ? 1 : 3;
  for (let c = 0; c < 4; c++) for (let i = 0; i <= n; i++) {
    const t = ((c + i / n) * Math.PI) / 2, cx = c === 0 || c === 3 ? r - q : q - r, cy = c < 2 ? r - q : q - r;
    pts.push(at(e, s + cx + q * Math.cos(t), y + cy + q * Math.sin(t), o));
  }
  k.m.paint({ s: SURF.plain, c: blue }).faceTo(pts, e.nx, 0, e.nz);
  if (k.lod === 0) k.signs.push({ text: 'P', p: at(e, s, y, o + 0.03), nx: e.nx, nz: e.nz, w: r * 2.4, h: r * 1.85, fg: 0xffffff, bg: blue, serif: false, lit: true,
    bare: { depth: 0.02, layers: 0, markColor: 0xffffff, shadow: blue } });
}

function deckId(k: MassSite, key: string, sill: number, h: number) {
  const w: Win = { ...k.detail.style.win, mode: MODE.parking, floorH: Math.max(FH, sill + h + 0.3), w: 60, h, sill, recess: 0.25, cols: 1, rows: 1, trimBits: 0, lit: 1, band: 0, group: 1, lift: 0, fit: 0, uneven: 0, seed: 11, slab: undefined };
  return k.kit.id(key, w);
}

function parapet(k: MassSite, e: Edge, s0: number, s1: number, out: number, conc: Surf) {
  const d = k.mass.y1;
  k.m.paint(conc);
  if (k.lod < 2) slab(k, e, s0, s1, d + PAR, -0.2, out, 1);
  back(k, e, s0, s1, d, d + PAR, -0.2);
}

const fitOf = (w: Wall) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const dim = (c: Surf, f: number): Surf => ({ s: c.s, c: shade(c.c, f) });
const YELLOW: Surf = { s: SURF.plain, c: 0xd9ad1f };

const DAY: Surf = { s: SURF.plain, c: 0x8d9296 };

function post(k: MassSite, e: Edge, s: number, y0: number, y1: number, o: number, r = 0.3) {
  k.m.wall(e, s - r, s + r, y0, y1, 0, 0, o);
  cheek(k, e, s - r, y0, y1, o - 2 * r, o, -1); cheek(k, e, s + r, y0, y1, o - 2 * r, o, 1);
}
function rib(k: MassSite, e: Edge, s: number, y: number, o0: number, o1: number, r = 0.15, h = 0.4) {
  cheek(k, e, s - r, y - h, y, o0, o1, -1); cheek(k, e, s + r, y - h, y, o0, o1, 1);
  slab(k, e, s - r, s + r, y - h, o0, o1, -1);
}
function girder(k: MassSite, e: Edge, a: number, b: number, y: number, o: number, h = 0.45) {
  k.m.wall(e, a, b, y - h, y, 0, 0, o);
  slab(k, e, a, b, y - h, o - 0.4, o, -1);
}

const baysOf = (e: Edge, s0: number, s1: number) => Math.max(1, Math.round((s1 - s0) / (Math.abs(e.nz) > 0.7 ? 6.15 : 9.6)));
const hollow = (e: Edge, s0: number, s1: number): [number, number] => {
  const cut = Math.abs(e.nz) > 0.7 ? 0.3 : DEEP + 0.1;
  return [s0 + cut, s1 - cut];
};

function inside(k: MassSite, e: Edge, a: number, b: number, f: number, n: number, s0: number, bw: number, conc: Surf) {
  const m = k.m, ceil = f + SILL + OPEN + 0.15, near = k.lod === 0;
  m.paint(dim(conc, 0.55)); slab(k, e, a, b, f + 0.02, -DEEP, 0, 1);
  m.paint(dim(conc, 0.62)); slab(k, e, a, b, ceil, -DEEP, 0, -1);
  back(k, e, a, b, f, f + SILL, -0.02);
  m.paint(dim(conc, 0.5)); cheek(k, e, a, f, ceil, -DEEP, 0, 1); cheek(k, e, b, f, ceil, -DEEP, 0, -1);
  m.paint(dim(conc, 0.3)).wall(e, a, b, f, ceil, 0, 0, -DEEP);
  m.paint(dim(conc, 0.48)); girder(k, e, a, b, ceil, -3.4);
  if (near) { m.paint(DAY).wall(e, a + 0.5, b - 0.5, f + 1.3, f + 2.1, 0, 0, -DEEP + 0.05); }
  for (let i = 0; i <= n; i++) {
    const c = s0 + i * bw;
    if (c > a + 0.5 && c < b - 0.5) {
      m.paint(dim(conc, 0.72)); post(k, e, c, f, ceil, -3.3);
      if (near) { m.paint(dim(conc, 0.5)); rib(k, e, c, ceil, -DEEP, 0, 0.22, 0.45); }
    }
    if (i === n) break;
    const mid = c + bw / 2;
    if (mid < a + 1 || mid > b - 1) continue;
    m.paint(LAMP); slab(k, e, mid - 0.6, mid + 0.6, ceil - 0.06, -1.6, -1.35, -1);
    if (!near) continue;
    m.wall(e, mid - 0.6, mid + 0.6, ceil - 0.12, ceil - 0.04, 0, 0, -1.35);
    m.paint(dim(conc, 0.52));
    for (const t of [0.33, 0.67]) rib(k, e, c + bw * t, ceil, -DEEP, 0, 0.1, 0.3);
    m.paint(dim(conc, 0.4)).wall(e, mid - 0.3, mid + 0.3, f, ceil, 0, 0, -DEEP + 0.4);
  }
}

function screens(e: Edge, s0: number, s1: number, d: number, lower: boolean, doors: Door[]) {
  const n = baysOf(e, s0, s1), bw = (s1 - s0) / n, y0 = d - 4 * FH + (lower ? 1.5 : 0.5), out: { a: number; b: number; y0: number; y1: number; i: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = s0 + i * bw + COL, b = s0 + (i + 1) * bw - COL;
    if (!doors.some((o) => o.s + o.w / 2 > a - 0.2 && o.s - o.w / 2 < b + 0.2)) out.push({ a, b, y0, y1: y0 + 1.9, i });
  }
  return out;
}
const drivesOn = (doors: Door[], w: Wall, s0: number, s1: number) => doors.filter((o) => o.wall === w && o.s > s0 && o.s < s1).sort((a, b) => a.s - b.s);
const reach = (e: Edge, s0: number, s1: number, a: number, b: number) => {
  const [ha, hb] = hollow(e, s0, s1);
  return Math.abs(e.nz) > 0.7 ? -4.5 : a >= ha - 0.1 && b <= hb + 0.1 ? -4.5 : -1.2;
};

function cellar(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, out: number, D: number, lo: number, hi: number, conc: Surf) {
  const m = k.m, f = y0 - 0.35, ceil = y1 + 0.25;
  m.paint(dim(conc, 0.75));
  cheek(k, e, a, y0, y1, -0.02, out, 1); cheek(k, e, b, y0, y1, -0.02, out, -1);
  slab(k, e, a, b, y0, -0.02, out, 1); slab(k, e, a, b, y1, -0.02, out, -1);
  m.paint(dim(conc, 0.5));
  if (a < lo) { m.wall(e, a, lo, y0, y1, 0, 0, -0.02); a = lo; }
  if (b > hi) { m.wall(e, hi, b, y0, y1, 0, 0, -0.02); b = hi; }
  const mid = (a + b) / 2;
  m.paint(dim(conc, 0.55)); slab(k, e, a, b, f, D, -0.02, 1); back(k, e, a, b, f, y0, -0.02);
  m.paint(dim(conc, 0.6)); slab(k, e, a, b, ceil, D, -0.02, -1); back(k, e, a, b, y1, ceil, -0.02);
  m.paint(dim(conc, 0.5)); cheek(k, e, a, f, ceil, D, -0.02, 1); cheek(k, e, b, f, ceil, D, -0.02, -1);
  m.paint(dim(conc, 0.32)).wall(e, a, b, f, ceil, 0, 0, D);
  const o = D * 0.5;
  m.paint(dim(conc, 0.7)); post(k, e, mid, f, ceil, o, D < -2 ? 0.3 : 0.2);
  m.paint(dim(conc, 0.5)); girder(k, e, a, b, ceil, o - 0.1);
  m.paint(LAMP);
  for (const x of [a + 1, b - 2]) m.wall(e, x, x + 1, ceil - 0.45, ceil - 0.37, 0, 0, o / 2);
}

function unleaf(k: MassSite, e: Edge, o: Door) {
  const m = k.m, F = m.f;
  for (let v = m.nv - 1, seen = 0; v >= 0 && seen < 4000; v--, seen++) {
    const i = v * 10, dx = F[i] - e.a[0], dz = F[i + 2] - e.a[1], s = dx * e.tx + dz * e.tz, p = dx * e.nx + dz * e.nz, y = F[i + 1] - o.ground;
    if (p < -0.02 || p > 0.27 || Math.abs(s - o.s) > o.w / 2 + 0.22 || y < -0.02 || y > o.h + 0.27) continue;
    const j = v * 4, c = (m.c[j] << 16) | (m.c[j + 1] << 8) | m.c[j + 2];
    if (c === 0x151515 || c === 0xd8b020 || (m.c[j] < 0x50 && m.c[j + 1] < 0x50 && m.c[j + 2] < 0x50)) { F[i] -= e.nx * 30; F[i + 2] -= e.nz * 30; }
  }
}

const floorAt = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return Math.max(k.groundY(x, z), k.mass.y0) + 0.1; };

function pave(k: MassSite, e: Edge, a: number, b: number, o0: number, o1: number, n: number, m: number, y: (s: number, o: number) => number) {
  const Q = (i: number, j: number): P3 => { const s = a + ((b - a) * i) / n, o = o0 + ((o1 - o0) * j) / m; return at(e, s, y(s, o), o); };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) k.m.faceTo([Q(i, j), Q(i + 1, j), Q(i + 1, j + 1), Q(i, j + 1)], 0, 1, 0);
}

function hall(k: MassSite, e: Edge, g: Door[], conc: Surf) {
  const m = k.m, D = -17, a = g[0].s - g[0].w / 2 - 0.5, b = g[g.length - 1].s + g[g.length - 1].w / 2 + 0.5;
  const F = (s: number, o: number) => floorAt(k, e, s, o);
  const ceil = Math.max(...g.map((o) => o.ground + o.h)) + 0.45, low = k.mass.y0 - 0.5;
  if (k.lod === 2) {
    m.paint(dim(conc, 0.4));
    for (const o of g) m.wall(e, o.s - o.w / 2, o.s + o.w / 2, low, o.ground + o.h, 0, 0, 0.1);
    return;
  }
  m.paint({ s: SURF.concrete, c: 0x7d7a74 }); pave(k, e, a, b, D, -0.02, k.lod ? 1 : 4, k.lod ? 1 : 4, F);
  m.paint(dim(conc, 0.6)); slab(k, e, a, b, ceil, D, -0.02, -1);
  m.paint(dim(conc, 0.58)); cheek(k, e, a, low, ceil, D, -0.02, 1); cheek(k, e, b, low, ceil, D, -0.02, -1);
  let cur = a;
  for (const o of g) { back(k, e, cur, o.s - o.w / 2, low, ceil, -0.02); back(k, e, o.s - o.w / 2, o.s + o.w / 2, o.ground + o.h - 0.3, ceil, -0.02); cur = o.s + o.w / 2; }
  back(k, e, cur, b, low, ceil, -0.02);
  m.paint(dim(conc, 0.45)).wall(e, a, b, low, ceil, 0, 0, D);
  const far = F((a + b) / 2, D);
  m.paint({ s: SURF.plain, c: 0xb4bcc2 }).wall(e, a + 0.6, b - 0.6, far + 1.3, far + 2.4, 0, 0, D + 0.05);
  m.paint(dim(conc, 0.45));
  for (let s = a + 3; s < b - 1; s += 6) m.wall(e, s - 0.35, s + 0.35, far, ceil, 0, 0, D + 0.1);
  const cols = [a + 0.4, b - 0.4, ...g.slice(1).map((o, i) => (o.s + g[i].s) / 2)];
  if (k.lod === 1) {
    m.paint(dim(conc, 0.8));
    for (const s of cols.slice(2)) m.wall(e, s - 0.3, s + 0.3, low, ceil, 0, 0, -4.2);
    m.paint(LAMP);
    for (const o of g) m.wall(e, o.s - 1.65, o.s + 1.65, ceil - 0.3, ceil - 0.15, 0, 0, -2.7);
    return;
  }
  for (const [i, d] of [-4.5, -10.5].entries()) {
    const f = 0.8 - i * 0.12;
    m.paint(dim(conc, f - 0.15)).ebox(e, a, b, ceil - 0.4, ceil, d - 0.25, d + 0.25, 2);
    m.paint(dim(conc, f));
    for (const s of cols) m.ebox(e, s - 0.3, s + 0.3, low, ceil, d - 0.3, d + 0.3, 3);
    m.paint(LAMP);
    for (const o of g) for (const x of [-1.2, 1.2]) m.ebox(e, o.s + x - 0.45, o.s + x + 0.45, ceil - 0.3, ceil - 0.2, d + 1.6, d + 1.8, 2);
  }
  const mark = (s: number, o0: number, o1: number) => pave(k, e, s, s + 0.12, o0, o1, 1, 1, (p, q) => F(p, q) + 0.03);
  m.paint(LINE);
  for (const o of g) for (let d = -5; d > -11; d -= 3) mark(o.s + 1.8, d - 1.6, d);
  for (let s = a + 0.6; s < b - 0.3; s += 2.7) mark(s, D + 0.3, D + 5.2);
  m.paint(dim(conc, 0.6));
  for (let s = a + 2; s < b - 1; s += 2.4) rib(k, e, s, ceil, D, -1.2, 0.12, 0.3);
}

function drive(k: MassSite, e: Edge, o: Door, head: number, out: number, conc: Surf) {
  const m = k.m, a = o.s - o.w / 2, b = o.s + o.w / 2, fl = floorAt(k, e, o.s, 0) + 0.01;
  m.paint({ s: SURF.concrete, c: 0x7d7a74 }); slab(k, e, a, b, fl, -0.6, out, 1);
  if (k.lod > 0) { m.paint(dim(conc, 0.68)).wall(e, a, b, head, head + 0.8, 0, 0, -1.2); return; }
  m.wall(e, a, b, fl - 1, fl, 0, 0, out);
  m.paint(dim(conc, 0.68)); cheek(k, e, a, fl - 0.5, head + 0.8, -1.2, 0.02, 1); cheek(k, e, b, fl - 0.5, head + 0.8, -1.2, 0.02, -1);
  slab(k, e, a, b, head, -1.2, 0.02, -1);
  m.wall(e, a, b, head, head + 0.8, 0, 0, -1.2);
  const g = a + 0.75, gd = -1.6;
  m.paint(dim(conc, 0.8)).ebox(e, a, a + 1.1, fl - 0.3, fl + 0.16, -3.2, -0.3, 1);
  m.paint(YELLOW).ebox(e, a + 1.02, a + 1.12, fl - 0.3, fl + 0.17, -3.2, -0.3, 1);
  m.paint({ s: SURF.metal, c: 0x4b4f55 }).ebox(e, g - 0.2, g + 0.2, fl + 0.16, fl + 1.45, -0.9, -0.5, 1);
  m.paint({ s: SURF.lamp, c: 0x9fd0ff }).ebox(e, g + 0.2, g + 0.22, fl + 1.05, fl + 1.3, -0.82, -0.58, 0);
  m.paint(YELLOW).ebox(e, g - 0.18, g + 0.18, fl + 0.16, fl + 1.15, gd - 0.18, gd + 0.18, 1);
  const L = b - 0.3 - (g + 0.18), N = 8;
  m.paint({ s: SURF.plain, c: 0xf2f2ee }).ebox(e, g + 0.18, g + 0.18 + L, fl + 0.95, fl + 1.05, gd - 0.03, gd + 0.03);
  m.paint({ s: SURF.plain, c: 0xc8261e });
  for (let i = 1; i < N; i += 2) { const p = g + 0.18 + (L * i) / N; m.wall(e, p, p + L / N, fl + 0.95, fl + 1.05, 0, 0, gd + 0.04); }
  for (const s of [a + 0.25, b - 0.25]) { const [x, z] = pt2(e, s, -0.15); m.paint(YELLOW).cyl(x, fl, z, 0.1, 0.1, 1.1, 8); }
}

function forecourt(k: MassSite) {
  if (k.lod === 2) return;
  const rows = [[-1049.3, 1120.6], [-1047.6, 1120.4], [-1046.2, 1119.2], [-1045.3, 1117.4], [-1044.8, 1115], [-1044.4, 1110], [-1043.6, 1106], [-1042.4, 1103.5], [-1040.8, 1102.5], [-1039.2, 1103.5], [-1038.2, 1106], [-1037.5, 1110], [-1037.1, 1112]];
  const R = k.lod ? [0, 3, 6, 8, 10, 12].map((j) => rows[j]) : rows, N = k.lod ? 3 : 14;
  const wall = (x: number) => -1049.04 - ((x - 1108.9) * 0.63) / 36.6 + 0.4;
  const P = (i: number, j: number): P3 => {
    const [z0, a] = R[j], b = 1144.2 - ((z0 + 1049.6) * 2.8) / 19.4, x = a + ((b - a) * i) / N, z = j ? z0 : wall(x);
    const lift = i === N ? 0.03 : j === R.length - 1 || (i === 0 && j > 0) ? -0.04 : 0.1;
    return [x, k.groundY(x, z) + lift, z];
  };
  k.m.paint({ s: SURF.concrete, c: 0x9a978f });
  for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < N; i++) k.m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}

function front(k: MassSite, w: Wall, s0: number, s1: number, g: number, conc: Surf) {
  const m = k.m, e = w.e, d = k.mass.y1, near = k.lod < 2, out = near ? OUT : 0.08, inn = 0.04;
  const soft = dim(conc, 0.78), joint = dim(conc, 0.62);
  const id = deckId(k, 'carle-north-deck3', SILL, OPEN);
  const L = s1 - s0, n = baysOf(e, s0, s1), bw = L / n;
  const low = d - 3 * FH + SILL;
  const doors = drivesOn(k.doors, w, s0, s1);
  const south = e.nz > 0.7, lower = k.mass.kind === 'wing';
  const [ha, hb] = hollow(e, s0, s1), deep = k.lod === 0 && hb - ha > 4;

  if (doors.length) hall(k, e, doors, conc);
  if (south && !lower) forecourt(k);
  const bays = screens(e, s0, s1, d, lower, doors);
  const open = k.lod === 0;
  const gaps: [number, number, number, number][] = (open ? bays : []).map((q) => [q.a, q.b, q.y0, q.y1]);
  for (const o of doors) {
    const [a, b] = o.room ?? [o.s - o.w / 2, o.s + o.w / 2], head = Math.min(low - 0.1, o.ground + o.h);
    if (!near) continue;
    gaps.push([a, b, g, head]);
    m.paint(conc);
    cheek(k, e, a, g, head, 0, out, 1); cheek(k, e, b, g, head, 0, out, -1); slab(k, e, a, b, head, 0, out, -1);
    drive(k, e, o, head, out, conc);
  }
  m.paint(conc);
  let cur = s0;
  for (const [a, b, y0, y1] of gaps.sort((p, q) => p[0] - q[0])) {
    if (a > cur) m.wall(e, cur, a, g, low, cur, g, out);
    if (y0 > g) m.wall(e, a, b, g, y0, a, g, out);
    m.wall(e, a, b, y1, low, a, y1, out);
    cur = b;
  }
  if (s1 > cur) m.wall(e, cur, s1, g, low, cur, g, out);

  const gid = deckId(k, 'carle-north-ground', 2.7, 1.9);
  for (const q of bays) {
    const { a, b, y0, y1, i } = q;
    if (open) cellar(k, e, a, b, y0, y1, out, reach(e, s0, s1, a, b), s0 + 1.4, s1 - 1.4, conc);
    else m.paint(conc, gid, 60).wall(e, a, b, y0, y1, 3 + i * 7.3, 2.7, out + 0.02);
    if (k.lod === 0) {
      m.paint(soft);
      m.ebox(e, a, b, y1, y1 + 0.12, out, out + 0.12); m.ebox(e, a, b, y0 - 0.12, y0, out, out + 0.14);
      if (!k.fine) continue;
      m.paint({ s: SURF.metal, c: 0x55575a });
      const nb = Math.round((b - a) / (lower ? 0.45 : 0.9));
      for (let j = 1; j < nb; j++) { const x = a + ((b - a) * j) / nb; m.wall(e, x - 0.025, x + 0.025, y0, y1, 0, 0, out + 0.07); }
      for (const y of [y0 + 0.08, (y0 + y1) / 2, y1 - 0.14]) m.ebox(e, a, b, y, y + 0.06, out + 0.04, out + 0.1);
    }
  }

  for (let r = 0; r < 3; r++) {
    const f = d - (3 - r) * FH, a = f + SILL, b = a + OPEN, t = r === 2 ? d + PAR : f + FH + SILL;
    m.paint(conc, id, 60);
    if (deep) {
      m.wall(e, s0, ha, a, b, 0, SILL + (r + 1) * FH, inn); m.wall(e, hb, s1, a, b, hb - s0, SILL + (r + 1) * FH, inn);
      inside(k, e, ha, hb, f, n, s0, bw, conc);
    } else m.wall(e, s0, s1, a, b, 0, SILL + (r + 1) * FH, inn);
    if (near) {
      m.paint(conc).wall(e, s0, s1, b + CH, t, s0, b, out);
      m.paint(soft); slab(k, e, s0, s1, a, 0, out, 1); slab(k, e, s0, s1, b, 0, out - CH, -1);
      m.paint(dim(conc, 0.9)).faceTo([at(e, s0, b, out - CH), at(e, s1, b, out - CH), at(e, s1, b + CH, out), at(e, s0, b + CH, out)], e.nx, -1, e.nz);
    } else m.paint(conc).wall(e, s0, s1, b, t, s0, b, out);
  }
  if (near) {
    m.paint(conc); cheek(k, e, s0, g, d + PAR, -0.2, out, -1); cheek(k, e, s1, g, d + PAR, -0.2, out, 1);
    for (let i = 0; i <= n; i++) {
      const c = s0 + i * bw, a = Math.max(s0, c - COL), b = Math.min(s1, c + COL);
      if (k.lod === 0) {
        m.paint(conc).ebox(e, a, b, g, d + PAR + 0.08, 0, out + 0.18, 1);
        m.paint(joint);
        for (let r = 0; r < 4; r++) { const y = d - r * FH + 0.2; m.wall(e, a, b, y, y + 0.04, 0, 0, out + 0.19); }
      } else post(k, e, (a + b) / 2, g, d + PAR, out + 0.18, (b - a) / 2);
    }
  } else for (let i = 1; i < n; i++) m.paint(conc).wall(e, s0 + i * bw - COL, s0 + i * bw + COL, low, d, 0, 0, out + 0.06);
  parapet(k, e, s0, s1, out, conc);

  if (south && !lower) doors.forEach((o, i) => {
    const head = o.ground + o.h, mid = (head + low) / 2;
    sign(k, e, o.s, head - 0.28, out - 0.1, 'ENTRANCE', 3.8, 0.52, 0xffffff, 0x161616, true);
    if (i === 0) parking(k, e, o.s, mid, out + 0.04, 0.6);
    else if (k.lod === 0) k.signs.push({ text: 'Orchard', p: at(e, o.s, mid, out + 0.1), nx: e.nx, nz: e.nz, w: 4.0, h: 1.15, fg: 0x0a0a0a, bg: conc.c, serif: false, lit: false,
      bare: { depth: 0.07, layers: 2, markColor: 0x141414, shadow: shade(conc.c, 0.5) } });
  });
}

function roofDeck(k: MassSite, conc: Surf) {
  const m = k.m, y = k.mass.y1, lower = k.mass.kind === 'wing';
  const zs = (x: number) => -1048.9 + ((x - 1100.9) * -1.4) / 81.1;
  const flat = (x0: number, z0: number, x1: number, z1: number, h = 0.03) => m.faceTo([[x0, y + h, z0], [x1, y + h, z0], [x1, y + h, z1], [x0, y + h, z1]] as P3[], 0, 1, 0);
  if (!lower) {
    if (k.lod < 2) m.paint(conc).box((1120 + STEP) / 2, y, MID, STEP - 1120, 1.05, 0.3);
    else for (const s of [-1, 1]) { m.paint(conc).faceTo([[1120, y, MID], [STEP, y, MID], [STEP, y + 1.05, MID], [1120, y + 1.05, MID]], 0, 0, s); }
  }
  if (k.lod < 2) {
    for (const x of lower ? [1163] : [1124, 1140, 1163]) {
      const z = lower ? MID + 0.5 : MID - 0.5;
      if (k.lod === 1) {
        m.paint(STEEL);
        for (const s of [-1, 1]) {
          m.faceTo([[x - 0.1, y, z], [x + 0.1, y, z], [x + 0.1, y + 7.6, z], [x - 0.1, y + 7.6, z]], 0, 0, s);
          m.faceTo([[x, y, z - 0.1], [x, y, z + 0.1], [x, y + 7.6, z + 0.1], [x, y + 7.6, z - 0.1]], s, 0, 0);
          m.faceTo([[x, y + 7.5, z - 1.2], [x, y + 7.5, z + 1.2], [x, y + 7.66, z + 1.2], [x, y + 7.66, z - 1.2]], s, 0, 0);
        }
        continue;
      }
      m.paint(STEEL).box(x, y, z, 0.2, 7.5, 0.2, 1, 0, 3);
      m.box(x, y + 7.5, z, 0.5, 0.16, 2.4, 1, 0, 0);
      m.paint(LAMP).box(x, y + 7.44, z, 0.4, 0.06, 2.2, 1, 0, 2);
    }
  }
  if (k.lod > 0) return;
  m.paint(LINE);
  const row = (x0: number, x1: number, z0: (x: number) => number, len: number) => {
    for (let x = x0; x <= x1 + 0.01; x += 2.7) { const z = z0(x); flat(x, Math.min(z, z + len), x + 0.12, Math.max(z, z + len)); }
  };
  if (lower) { row(1148, 1170, () => MID + 0.5, 5.4); row(1148, 1170, (x) => zs(x) - 0.5, -5.4); }
  else {
    row(1114, 1170, () => -1088, 5.4); row(1117, 1170, () => MID - 0.5, -5.4);
    row(1117, 1143, () => MID + 0.5, 5.4); row(1114, 1143, (x) => zs(x) - 0.5, -5.4);
  }
}

function signed(k: MassSite, e: Edge, conc: Surf) {
  const m = k.m, top = k.mass.y1, base = k.model.base, lod = k.lod;
  const glaze = k.kit.id('carle-north-stair3', { ...k.detail.style.win, mode: MODE.punched, floorH: FH, w: 1.4, h: FH - 0.5, sill: 0.25, recess: 0.1, cols: 1, rows: 1, trimBits: 0, frame: 0x2e2c2a, trim: 0x2e2c2a, frameW: 0.08, group: 1, shutter: 0, lit: 0.9, band: 0, fit: 0, uneven: 0, lift: 0, slab: undefined });
  const A = 2.4, B = 3.8, y0 = base + 0.4, step = top - 2.4, D = lod < 2 ? 0.45 : 0.1;
  m.paint({ s: SURF.plain, c: 0x3d3b38 }).wall(e, 0, B, step, top + 0.3, 0, 0, 0.03);
  m.paint(DARK, glaze, 1.4).wall(e, A, B, y0, step, 0, 0, 0.04);
  m.paint(conc);
  if (lod === 2) { m.wall(e, 0, A, base, step, 0, 0, D); m.wall(e, B, e.len, base, top, 0, 0, D); return; }
  m.ebox(e, 0, A, base - 1, step, 0, D, 1);
  m.ebox(e, B, e.len, base - 1, top - 1.2, 0, D, 3);
  m.ebox(e, B - 0.12, e.len + 0.25, top - 1.2, top + 0.4, -0.3, D + 0.15);
  if (lod === 0) {
    m.paint(dim(conc, 0.85)).ebox(e, B - 0.19, e.len + 0.32, top + 0.4, top + 0.55, -0.35, D + 0.22);
    m.paint(dim(conc, 0.65));
    for (let y = base + FH; y < step - 1; y += FH) { m.wall(e, 0, A, y, y + 0.05, 0, 0, D + 0.01); m.wall(e, B, e.len, y, y + 0.05, 0, 0, D + 0.01); }
  }
  parking(k, e, A / 2, step - 2.2, D + 0.04, 0.85);
}

function tower(k: MassSite, conc: Surf) {
  const m = k.m, top = k.mass.y1, base = k.model.base, sw = k.mass.part === 3, lod = k.lod;
  const glaze = k.kit.id('carle-north-stair', { ...k.detail.style.win, mode: MODE.punched, floorH: FH, w: 1.6, h: FH - 0.3, sill: 0.15, recess: 0.1, cols: 2, rows: 2, trimBits: 0, frame: 0x3a3b3c, trim: 0x3a3b3c, frameW: 0.08, group: 1, shutter: 0, lit: 0.9, band: 0, fit: 0, uneven: 0, lift: 0, slab: undefined });
  for (const w of k.detail.walls) {
    const e = w.e;
    if (sw && e.nz > 0.7) { signed(k, e, conc); continue; }
    const end = sw && e.nx < -0.7 ? e.len - 0.3 : e.len + 0.25, lip = sw && e.nx < -0.7 ? end : e.len + 0.32;
    if (lod < 2) {
      m.paint(conc).ebox(e, -0.25, end, top - 1.2, top + 0.4, -0.3, 0.25);
      if (lod === 0) {
        m.paint(dim(conc, 0.85)).ebox(e, -0.32, lip, top + 0.4, top + 0.55, -0.35, 0.32);
        m.ebox(e, -0.12, e.len + 0.12, top - 1.45, top - 1.2, 0, 0.12);
        m.paint(dim(conc, 0.65));
        for (let y = base + FH; y < top - 2; y += FH) for (const r of w.runs) if (r.hide < y) m.wall(e, r.s0, r.s1, y, y + 0.05, 0, 0, 0.015);
      }
    }
    const face = sw ? e.nz > 0.7 : e.nz < -0.7;
    const side = sw ? e.nx < -0.7 : e.nx < -0.7 || e.nz > 0.7;
    if (!face && !side) continue;
    const c = face ? (sw ? 4.1 : e.len - 4.1) : sw ? 3.6 : e.nx < -0.7 ? 3.6 : 3.8, hw = 0.8, y0 = base + 0.4, y1 = base + 0.4 + 6 * FH;
    m.paint(DARK, glaze, 1.6).wall(e, c - hw, c + hw, y0, y1, 0, 0, 0.04);
    if (lod === 2) continue;
    m.paint(conc).ebox(e, c - hw - 0.4, c - hw, y0 - 1.5, top - 1.2, 0, 0.4, 3); m.ebox(e, c + hw, c + hw + 0.4, y0 - 1.5, top - 1.2, 0, 0.4, 3);
    m.ebox(e, c - hw, c + hw, y1, top - 1.2, 0, 0.4, 2);
    if (lod === 0) {
      m.paint(STEEL);
      for (let i = 0; i <= 6; i++) m.ebox(e, c - hw, c + hw, y0 + i * FH - 0.15, y0 + i * FH + 0.15, 0, 0.12);
      m.ebox(e, c - 0.04, c + 0.04, y0, y1, 0, 0.1, 3);
    }
  }
}

export default {
  id: 'osm:way/643246832',
  style(st, { mass }) {
    if (mass.kind === 'stair_tower') return;
    st.win = { ...st.win, mode: MODE.none };
    st.parapet = 0; st.cornice = 0; st.plinthH = 0; st.bands = false;
    st.ground = undefined;
  },
  arrange(_city, model) {
    for (const o of model.doors ?? []) if (o.leaf === 'open') fitOf(o.wall).cuts.push({ s0: o.s - o.w / 2, s1: o.s + o.w / 2, y0: -1e4, y1: o.ground + o.h });
    model.masses.forEach((q, i) => {
      if (q.kind === 'stair_tower') return;
      for (const w of model.detail![i].walls) for (const r of w.runs) {
        if (r.hide >= q.y0 + 1 || r.s1 - r.s0 <= 4) continue;
        fitOf(w).cuts.push({ s0: r.s0, s1: r.s1, y0: -1e4, y1: 1e4 });
      }
    });
  },
  draw(k) {
    const conc = k.detail.style.wall;
    if (k.mass.kind === 'stair_tower') { tower(k, conc); return; }
    for (const o of k.doors) if (o.leaf === 'open') unleaf(k, o.wall.e, o);
    for (const w of k.detail.walls) for (const r of w.runs) {
      if (r.hide < k.mass.y0 + 1) {
        if (r.s1 - r.s0 > 4) front(k, w, r.s0, r.s1, Math.min(r.g0, k.mass.y0) - 1, conc);
        else { k.m.paint(conc).wall(w.e, r.s0, r.s1, k.mass.y1, k.mass.y1 + PAR, 0, 0); parapet(k, w.e, r.s0, r.s1, 0, conc); }
      } else if (r.hide < k.mass.y1) {
        k.m.paint(conc).wall(w.e, r.s0, r.s1, k.mass.y1, k.mass.y1 + PAR, 0, 0);
        parapet(k, w.e, r.s0, r.s1, 0, conc);
      }
    }
    roofDeck(k, conc);
  },
  collide(k) {
    if (k.mass.kind === 'stair_tower') return;
    for (const w of k.detail.walls) k.m.wall(w.e, 0, w.e.len, k.mass.y1 - 0.1, k.mass.y1 + PAR, 0, 0);
  },
} satisfies Site;
