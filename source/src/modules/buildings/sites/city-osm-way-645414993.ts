import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const BLUE: Surf = { s: SURF.plain, c: 0x232c6e };
const RED: Surf = { s: SURF.plain, c: 0xc8502f };
const CREAM: Surf = { s: SURF.plain, c: 0xece6d6 };
const DARK: Surf = { s: SURF.plain, c: 0x2b2725 };
const SOFFIT: Surf = { s: SURF.plain, c: 0x4a4642 };
const SHINGLE: Surf = { s: SURF.shingle, c: 0x85756a };
const STEEL: Surf = { s: SURF.metal, c: 0xa4a6a4 };
const CONCRETE: Surf = { s: SURF.concrete, c: 0xa9a59d };

const LOW = 2.5, HIGH = 3.5, MID = (LOW + HIGH) / 2;
const OUT = 0.55, END = 0.3, RETURN = 1.5;
const RISE = 1.3, RUN = 4.4, HIP = 4.6;

const NW: XZ = [-1447.6, 940.3], SW: XZ = [-1453.2, 980.3], SE: XZ = [-1443.8, 981.5], NE: XZ = [-1438.8, 941.4];

const face = (k: MassSite, q: P3[], x: number, y: number, z: number) => k.m.faceTo(q, x, y, z);
const P = (p: XZ, y: number): P3 => [p[0], y, p[1]];

function gaps(k: MassSite): [number, number][] {
  const w = k.detail.walls.find((q) => q.e.nx < -0.9)!;
  const out: [number, number][] = [];
  let s = 0;
  for (const [a, b] of [...w.taken].sort((p, q) => p[0] - q[0])) { if (a - s > 0.3) out.push([s, a]); s = b; }
  if (w.e.len - s > 0.3) out.push([s, w.e.len]);
  return out;
}

function panel(k: MassSite, e: Edge, s0: number, s1: number, y: number, h: number, taper: number, neck: number, o: number, c: Surf) {
  k.m.paint(c);
  const pts: [number, number][] = [[s0, y - neck], [s0 + taper, y - h], [s1 - taper, y - h], [s1, y - neck], [s1, y + neck], [s1 - taper, y + h], [s0 + taper, y + h], [s0, y + neck]];
  face(k, pts.map(([s, v]) => at(e, s, v, o)), e.nx, 0, e.nz);
}

function band(k: MassSite, e: Edge, s0: number, s1: number, o: number, suites: string[] = []) {
  const b = k.m, y = k.model.base, m = y + MID;
  b.paint(BLUE).ebox(e, s0, s1, y + LOW, y + HIGH, 0, o, k.lod === 2 ? 3 : 2);
  if (k.lod === 2) { b.paint(CREAM).wall(e, s0, s1, m - 0.14, m + 0.14, 0, 0, o + 0.03); return; }
  b.paint(SOFFIT).faceTo([at(e, s0, y + LOW - 0.01, 0), at(e, s1, y + LOW - 0.01, 0), at(e, s1, y + LOW - 0.01, o - 0.04), at(e, s0, y + LOW - 0.01, o - 0.04)], 0, -1, 0);
  b.paint(RED).wall(e, s0, s1, m - 0.18, m + 0.18, 0, 0, o + 0.012);
  b.paint(CREAM).wall(e, s0, s1, m - 0.1, m + 0.1, 0, 0, o + 0.024);
  const len = s1 - s0, cell = len / suites.length, w = Math.min(7.6, cell - 1.2);
  suites.forEach((text, i) => {
    const c = s0 + cell * (i + 0.5), a = c - w / 2, z = c + w / 2;
    panel(k, e, a, z, m, 0.38, 0.8, 0.18, o + 0.036, RED);
    panel(k, e, a + 0.06, z - 0.06, m, 0.3, 0.8, 0.1, o + 0.048, CREAM);
    if (k.lod === 0) k.signs.push({ text, p: at(e, c, m, o + 0.06), nx: e.nx, nz: e.nz, w: 2.6, h: 0.55, fg: 0x1c1c1e, bg: CREAM.c, serif: false, lit: false, bare: { depth: 0.01, layers: 0, markColor: 0xe9e6df, shadow: 0x8a867c } });
  });
}

function slope(k: MassSite) {
  const b = k.m, y = k.model.base + HIGH, top = y + RISE;
  const f = edgeAB(NW, SW), n = edgeAB(NE, NW), s = edgeAB(SW, SE), rear = edgeAB(SE, NE);
  const o0 = pt2(f, -END, OUT), o1 = pt2(f, f.len + END, OUT), r0 = pt2(n, 0, END), r1 = pt2(s, s.len, END);
  const i0 = pt2(f, HIP, -RUN), i1 = pt2(f, f.len - HIP, -RUN);
  b.paint(SHINGLE);
  face(k, [P(o0, y), P(o1, y), P(i1, top), P(i0, top)], f.nx, 1, f.nz);
  face(k, [P(r1, y), P(r0, y), P(i0, top), P(i1, top)], rear.nx, 1, rear.nz);
  face(k, [P(r0, y), P(o0, y), P(i0, top)], n.nx, 1, n.nz);
  face(k, [P(o1, y), P(r1, y), P(i1, top)], s.nx, 1, s.nz);
  if (k.lod === 2) return;
  b.paint(SOFFIT).wall(rear, 0, rear.len, y - 0.4, y, 0, 0, 0.06);
  for (const e of [n, s]) face(k, [at(e, 0, y, 0), at(e, e.len, y, 0), at(e, e.len, y, END), at(e, 0, y, END)], 0, -1, 0);
  for (const t of [5.5, 9.5, 16.5, 20.5, 25.5, 29.5, 34]) {
    const [x, z] = pt2(f, t, -RUN - 0.9);
    b.paint(STEEL).box(x, top - 0.7, z, 1.5, 1.25, 1.1, f.tx, f.tz);
    if (k.lod === 0) {
      b.paint(DARK).box(x, top + 0.55, z, 0.8, 0.04, 0.8, f.tx, f.tz);
      b.wall(f, t - 0.55, t + 0.55, top + 0.12, top + 0.42, 0, 0, -RUN - 0.34);
    }
  }
}

const floorAt = (k: MassSite, e: Edge, s: number) => { const [x, z] = pt2(e, s, 0.8); return k.groundY(x, z) + 0.1; };

function walk(k: MassSite, e: Edge, s0: number, s1: number) {
  k.m.paint(CONCRETE);
  const n = Math.max(1, Math.ceil((s1 - s0) / 4)), o = 1.1;
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, c = s0 + ((s1 - s0) * (i + 1)) / n, ya = floorAt(k, e, a), yc = floorAt(k, e, c);
    face(k, [at(e, a, ya, 0), at(e, c, yc, 0), at(e, c, yc, o), at(e, a, ya, o)], 0, 1, 0);
    face(k, [at(e, a, ya - 0.6, o), at(e, c, yc - 0.6, o), at(e, c, yc, o), at(e, a, ya, o)], e.nx, 0, e.nz);
  }
  for (const [s, g] of [[s0, -1], [s1, 1]]) { const y = floorAt(k, e, s); face(k, [at(e, s, y - 0.6, 0), at(e, s, y - 0.6, o), at(e, s, y, o), at(e, s, y, 0)], e.tx * g, 0, e.tz * g); }
}

function door(k: MassSite, e: Edge, s: number) {
  const b = k.m, y = k.model.base, g = floorAt(k, e, s), head = Math.min(g + 2.15, y + LOW - 0.35), hw = 0.55;
  const win = { ...k.detail.style.win, frame: DARK.c };
  b.paint(DARK).ebox(e, s - hw - 0.1, s + hw + 0.1, g - 0.3, y + LOW, 0, 0.1, 3);
  k.pane(e, s - hw + 0.1, s + hw - 0.1, g + 0.28, head - 0.1, 0.11, win, MODE.punched, DARK);
  k.pane(e, s - hw, s + hw, head + 0.06, y + LOW - 0.06, 0.11, win, MODE.punched, DARK);
  if (k.lod > 0) return;
  b.paint(STEEL).ebox(e, s - hw + 0.1, s + hw - 0.1, g + 1.0, g + 1.06, 0.11, 0.16);
  b.ebox(e, s - hw + 0.1, s + hw - 0.1, g + 0.03, g + 0.26, 0.1, 0.115);
}

export default {
  id: 'osm:way/645414993',
  keepCorrections: true,
  draw(k) {
    const f = edgeAB(NW, SW), n = edgeAB(NE, NW), s = edgeAB(SW, SE);
    slope(k);
    band(k, n, n.len - RETURN, n.len, END);
    band(k, s, 0, RETURN, END);
    for (const [a, z] of gaps(k)) {
      const suites = z - a > 10 ? ['1504', '1506'] : [];
      band(k, f, a < 0.1 ? -END : a, z > f.len - 0.1 ? f.len + END : z, OUT, suites);
      if (k.lod === 2) continue;
      walk(k, f, a, z);
      suites.forEach((_, i) => door(k, f, a + ((z - a) * (i + 0.5)) / suites.length));
    }
    const w = k.detail.walls.find((q) => q.e.nx < -0.9)!, y = k.model.base + HIGH;
    for (const [a, z] of w.taken) k.m.paint(SOFFIT).faceTo([at(f, a, y, 0), at(f, z, y, 0), at(f, z, y, OUT), at(f, a, y, OUT)], 0, -1, 0);
  },
} satisfies Site;
