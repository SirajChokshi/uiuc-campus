import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type Site, type Surf, type Win, type XZ } from './_api.ts';

const SIDING: Surf = { s: SURF.siding, c: 0x7c7d7c };
const BOARD: Surf = { s: SURF.plain, c: 0x74757a };
const BATTEN: Surf = { s: SURF.plain, c: 0x808186 };
const GROOVE: Surf = { s: SURF.plain, c: 0x5c5d62 };
const TRIM: Surf = { s: SURF.plain, c: 0x9a9b99 };
const EDGE: Surf = { s: SURF.plain, c: 0xd8d8d4 };
const WHITE: Surf = { s: SURF.plain, c: 0xe6e5e0 };
const INFILL: Surf = { s: SURF.plain, c: 0x6d7278 };
const NAVY: Surf = { s: SURF.siding, c: 0x1a2333 };
const UNIT: Surf = { s: SURF.metal, c: 0x8e9194 };
const FAN: Surf = { s: SURF.plain, c: 0x34373a };

const F = 3.2, RISE = 0.6, OUT = 0.3;
const UNITS: XZ[] = [[-1620.5, -271], [-1626, -268], [-1632.5, -271.5], [-1639, -271.5], [-1645.5, -271], [-1649.5, -269], [-1646, -267], [-1643, -262.5], [-1646, -260.5], [-1643, -256], [-1649.5, -253.5]];

const BAYS: [number, number, [number, number][]][] = [
  [-1618, -257.5, [[15.099, 21.1]]],
  [-1618, -278.6, [[0, 4.299], [10.299, 14.101], [17.1, 20.899], [23.899, 27.701], [30.899, 35.5]]],
  [-1653.5, -278.6, [[0, 7.6], [14.6, 18.6], [25.6, 37]]],
];
const baysOn = (e: Edge) => BAYS.find(([x, z]) => Math.abs(e.a[0] - x) < 0.05 && Math.abs(e.a[1] - z) < 0.05)?.[2] ?? [];

const flat = (m: MeshBuf, e: Edge, a: number, b: number, lo: number, hi: number, o: number) => m.wall(e, a, b, lo, hi, a, lo, o);
const slab = (m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up: number) => m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const cheek = (m: MeshBuf, e: Edge, s: number, lo: number, hi: number, o0: number, o1: number, k: number) => m.faceTo([at(e, s, lo, o0), at(e, s, lo, o1), at(e, s, hi, o1), at(e, s, hi, o0)], e.tx * k, 0, e.tz * k);

function battens(k: MassSite, e: Edge, a: number, b: number, lo: number, hi: number) {
  const m = k.m;
  if (k.lod > 0) return;
  m.paint(BOARD); flat(m, e, a, b, lo, hi, 0.01);
  const n = Math.round((b - a) / (e.nx < -0.9 ? 0.45 : 0.3)), step = (b - a) / n;
  for (let i = 1; i < n; i++) {
    const s = a + i * step;
    m.paint(BATTEN); flat(m, e, s - 0.025, s + 0.025, lo, hi, 0.04);
    if (k.close) { cheek(m, e, s - 0.025, lo, hi, 0.01, 0.04, -1); cheek(m, e, s + 0.025, lo, hi, 0.01, 0.04, 1); }
    m.paint(GROOVE); flat(m, e, s + 0.025, s + 0.06, lo, hi, 0.015);
  }
}

function trim(m: MeshBuf, e: Edge, a: number, b: number, lo: number, hi: number, lod: number, d = 0.05) {
  m.paint(TRIM);
  if (lod > 0) flat(m, e, a, b, lo, hi, d); else m.relief(e, a, b, lo, hi, d);
}

function window(k: MassSite, e: Edge, c: number, lo: number, hi: number, win: Win) {
  const m = k.m, a = c - 0.46, b = c + 0.46, mid = lo + (hi - lo) * 0.46;
  m.paint(WHITE); flat(m, e, a, b, lo, hi, 0.02);
  k.pane(e, a + 0.07, b - 0.07, mid + 0.04, hi - 0.07, 0.03, win, MODE.punched);
  m.paint(INFILL); flat(m, e, a + 0.07, b - 0.07, lo + 0.07, mid - 0.04, 0.03);
  if (k.lod || e.nx < -0.9) return;
  m.paint(WHITE);
  if (k.close) for (const t of [1, 2]) { const s = a + 0.07 + ((b - a - 0.14) * t) / 3; flat(m, e, s - 0.012, s + 0.012, mid, hi, 0.04); }
  m.relief(e, a - 0.02, a + 0.05, lo, hi, 0.07, !k.close); m.relief(e, b - 0.05, b + 0.02, lo, hi, 0.07, !k.close);
  m.relief(e, a - 0.02, b + 0.02, hi - 0.06, hi + 0.01, 0.07); m.relief(e, a - 0.04, b + 0.04, lo - 0.04, lo + 0.04, 0.1);
}

function bay(k: MassSite, e: Edge, a: number, b: number, win: Win, door: number | undefined) {
  const m = k.m, y = k.model.base, lod = k.lod, top = k.top + RISE, low = y + F;
  const l = a < 0.05, r = b > e.len - 0.05;
  const A = l ? a - OUT : a, B = r ? b + OUT : b;
  if (lod === 2) {
    m.paint(SIDING); flat(m, e, A, B, low, top, OUT);
    if (e.nx < 0.9) { m.paint({ s: SURF.plain, c: 0xa9adb2 }); flat(m, e, a + 0.8, b - 0.8, y + 4.6, y + 5.6, OUT + 0.02); flat(m, e, a + 0.8, b - 0.8, y + 7.8, y + 8.8, OUT + 0.02); }
    return;
  }
  m.paint(SIDING);
  flat(m, e, A, B, low, top - 0.3, OUT);
  if (!l) cheek(m, e, A, low, top - 0.3, 0, OUT, -1);
  if (!r) cheek(m, e, B, low, top - 0.3, 0, OUT, 1);
  if (lod) { m.paint(TRIM); flat(m, e, A - 0.08, B + 0.08, top - 0.3, top, OUT + 0.1); slab(m, e, A - 0.08, B + 0.08, top, -0.35, OUT + 0.1, 1); }
  else {
    m.paint({ s: SURF.plain, c: 0x6f7070 }); slab(m, e, A, B, low, 0, OUT, -1);
    m.paint(BOARD).ebox(e, a, b, k.top, top - 0.3, -0.3, 0, 3);
    m.paint(TRIM).ebox(e, A - 0.08, B + 0.08, top - 0.3, top, -0.35, OUT + 0.1, 0);
  }
  const f = edgeAB(pt2(e, 0, OUT), pt2(e, e.len, OUT));
  const W = b - a, n = e.nx > 0.9 ? 0 : Math.max(1, Math.round(W / 2.4)), gap = Math.min(2.4, (W - 0.6) / Math.max(1, n));
  const cs = Array.from({ length: n }, (_, i) => a + W / 2 + (i - (n - 1) / 2) * gap);
  for (const c of cs) {
    window(k, f, c, y + 4.2, y + 5.85, win); window(k, f, c, y + 7.4, y + 9.05, win);
    if ((door === undefined || Math.abs(c - door) > 1.8) && !(e.nx < -0.9 && c > 28)) window(k, e, c, y + 0.85, y + 2.5, win);
  }
  if (lod === 0) m.paint({ s: SURF.plain, c: shade(TRIM.c, 0.92) }).relief(f, A, B, top - 0.42, top - 0.3, 0.06);
  const t = 0.12;
  battens(k, f, A + t, B - t, low + 0.1, y + 4.1);
  battens(k, f, A + t, B - t, y + 9.15, top - 0.4);
  trim(m, f, A, A + t, low, top - 0.3, lod); trim(m, f, B - t, B, low, top - 0.3, lod);
  for (const h of lod ? [4.15, 9.1] : [F + 0.05, 4.15, 5.9, 7.35, 9.1]) trim(m, f, A + t, B - t, y + h - 0.055, y + h + 0.055, lod, 0.045);
}

function loggia(k: MassSite, e: Edge, b: { s0: number; s1: number; y: number; h: number; depth: number }, win: Win) {
  const m = k.m, lod = k.lod, { s0, s1, y, h, depth: d } = b, upper = y > k.model.base + 2, c = (s0 + s1) / 2;
  if (upper) {
    m.paint(EDGE);
    if (lod) flat(m, e, s0, s1, y - 0.14, y + 0.02, 0.04); else m.relief(e, s0, s1, y - 0.14, y + 0.02, 0.04);
    m.paint(NAVY); flat(m, e, s0, s1, y, y + h, -d + 0.04);
    cheek(m, e, s0 + 0.01, y, y + h, -d, 0, 1); cheek(m, e, s1 - 0.01, y, y + h, -d, 0, -1);
    for (const q of s1 - s0 > 5 ? [c - 1.75, c + 1.75] : [c]) {
      k.pane(e, q - 0.95, q + 0.65, y + 0.05, y + 2.15, -d + 0.06, win);
      if (!lod) m.paint({ s: SURF.lamp, c: 0xffd9a0 }).wall(e, q - 1.25, q - 1.1, y + 1.8, y + 2.0, 0, 0, -d + 0.07);
    }
    if (s1 - s0 > 5) m.paint(NAVY).ebox(e, c - 0.12, c + 0.12, y, y + h, -d, 0, 3);
  }
  const o = -0.1;
  m.paint(WHITE);
  if (lod) {
    flat(m, e, s0, s1, y + 0.98, y + 1.04, o);
    flat(m, e, s0, s1, y + 0.1, y + 0.14, o);
    const n = Math.round((s1 - s0) / 0.8);
    for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; flat(m, e, s - 0.017, s + 0.017, y + 0.14, y + 0.98, o); }
    return;
  }
  m.ebox(e, s0, s1, y + 0.98, y + 1.04, o - 0.03, o + 0.03, 0);
  flat(m, e, s0, s1, y + 0.1, y + 0.14, o);
  const gap = (e.nx < -0.9 ? 0.2 : 0.14) * (k.close ? 1 : 2), w = k.close ? 0.017 : 0.022;
  const n = Math.round((s1 - s0) / gap);
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; flat(m, e, s - w, s + w, y + 0.14, y + 0.98, o); }
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, lod = k.lod, y = k.model.base, win: Win = { ...k.detail.style.win, frame: 0xe6e5e0 };
  for (const w of k.detail.walls) {
    const fit = w.fit, e = w.e, bays = baysOn(e);
    const door = k.doors.find((o) => o.wall === w)?.s;
    for (const [a, b] of bays) bay(k, e, a, Math.min(b, e.len), win, door);
    if (lod === 0 && e.nz < -0.9 && bays.length) {
      const sg = { nx: e.nx, nz: e.nz, h: 0.45, bg: BOARD.c, serif: false, lit: false };
      k.signs.push({ ...sg, text: 'CAMPUS', p: at(e, 32.6, y + 9.8, OUT + 0.08), w: 1.7, fg: 0xeeeeea });
      k.signs.push({ ...sg, text: 'EDGE', p: at(e, 34.1, y + 9.8, OUT + 0.08), w: 1.2, fg: 0x8cc63f });
    }
    if (lod === 2 || !fit) continue;
    for (const b of fit.balconies) if (b.kind === 'loggia') {
      loggia(k, e, b, win);
      if (e.nx < -0.9 && b.y < y + 5) for (const q of [-2.4, -1.1, 1.1, 2.4]) window(k, e, (b.s0 + b.s1) / 2 + q, y + 0.85, y + 2.5, win);
    }
  }
  if (lod === 2) return;
  const roof = k.mass.y1;
  UNITS.forEach(([x, z], i) => {
    const n = lod ? 1 : 3;
    for (let j = 0; j < n; j++) {
      const cx = x + (j % 2) * 1.2 - 0.6, cz = z + (j > 1 ? 1.2 : 0) + (i % 2) * 0.3, s = lod ? 1.6 : 0.85;
      m.paint(UNIT).box(cx, roof, cz, s, 0.9, s);
      if (!lod) m.paint(FAN).faceTo([[cx - 0.3, roof + 0.91, cz - 0.3], [cx + 0.3, roof + 0.91, cz - 0.3], [cx + 0.3, roof + 0.91, cz + 0.3], [cx - 0.3, roof + 0.91, cz + 0.3]], 0, 1, 0);
    }
  });
}

export default { id: 'osm:way/618536000', keepCorrections: true, draw } satisfies Site;
