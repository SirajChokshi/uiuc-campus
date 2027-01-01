import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const WOOD: Surf = { s: SURF.wood, c: 0x6e5040 };
const RAIL: Surf = { s: SURF.plain, c: 0x6a4e3e };
const UNDER: Surf = { s: SURF.plain, c: 0x5a4234 };
const DOOR: Surf = { s: SURF.door, c: 0x9a7c60 };
const AC: Surf = { s: SURF.plain, c: 0xbdb6a6 };
const GRILLE: Surf = { s: SURF.louver, c: 0x55524c };
const LAMP: Surf = { s: SURF.lamp, c: 0xffd9a0 };
const STOREY = 2.8, OUT = 0.9;

const face = (m: MeshBuf, e: Edge, pts: [number, number, number][], t: number, up: number, n: number) =>
  m.faceTo(pts.map(([s, y, o]): P3 => at(e, s, y, o)), e.tx * t + e.nx * n, up, e.tz * t + e.nz * n);

function strip(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number, rise = 0) {
  const q: [number, number, number][] = [[a, y0, o], [b, y0 + rise, o], [b, y1 + rise, o], [a, y1, o]];
  face(m, e, q, 0, 0, 1); face(m, e, q, 0, 0, -1);
}

function rails(k: MassSite, e: Edge, s0: number, o0: number, s1: number, o1: number, y: number) {
  const m = k.m, f = edgeAB(pt2(e, s0, o0), pt2(e, s1, o1)), L = f.len;
  m.paint(RAIL);
  const rows = k.lod === 0 ? 6 : k.lod === 1 ? 3 : 2, t = k.lod === 0 ? 0.05 : 0.08;
  if (k.lod === 0) m.ebox(f, 0, L, y + 1.0, y + 1.06, -0.05, 0.05); else strip(m, f, 0, L, y + 0.96, y + 1.06, 0);
  for (let i = 1; i < rows; i++) { const v = y + 0.06 + (i * 0.94) / rows; strip(m, f, 0, L, v, v + t, 0); }
  if (k.lod === 2) return;
  const n = Math.max(1, Math.round(L / 1.5));
  for (let i = 0; i <= n; i++) {
    const s = Math.min(L - 0.04, Math.max(0.04, (L * i) / n));
    if (k.lod === 0) m.ebox(f, s - 0.04, s + 0.04, y, y + 1.0, -0.04, 0.04, 3); else strip(m, f, s - 0.05, s + 0.05, y, y + 1, 0);
  }
}

function door(k: MassSite, e: Edge, c: number, y: number, o: number) {
  const m = k.m, a = c - 0.46, b = c + 0.46;
  if (k.lod === 0) m.paint(RAIL).wall(e, a - 0.08, b + 0.08, y, y + 2.13, 0, 0, o + 0.01);
  m.paint(DOOR);
  m.q(m.v(...at(e, a, y, o + 0.03), e.nx, 0, e.nz, 0, 0), m.v(...at(e, b, y, o + 0.03), e.nx, 0, e.nz, 1, 0), m.v(...at(e, b, y + 2.05, o + 0.03), e.nx, 0, e.nz, 1, 1), m.v(...at(e, a, y + 2.05, o + 0.03), e.nx, 0, e.nz, 0, 1));
}

function cooler(k: MassSite, e: Edge, c: number, y: number, o: number) {
  const m = k.m;
  if (k.lod > 0) { m.paint(AC).wall(e, c - 0.33, c + 0.33, y, y + 0.42, 0, 0, o + 0.2); return; }
  m.paint(AC).ebox(e, c - 0.33, c + 0.33, y, y + 0.42, o, o + 0.4);
  m.paint(GRILLE).wall(e, c - 0.27, c + 0.27, y + 0.06, y + 0.36, 0, 0, o + 0.41);
}

function stairBay(k: MassSite, e: Edge, s0: number, s1: number, back: number, flip: boolean) {
  const { m, lod } = k, y = k.mass.y0, top = k.mass.y1, W = s1 - s0;
  const S = (u: number) => (flip ? s1 - u : s0 + u);
  const box = (u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, open = 0) => m.ebox(e, Math.min(S(u0), S(u1)), Math.max(S(u0), S(u1)), y0, y1, o0, o1, open);
  const a = s0 - 0.4, b = s1 + 0.4, lo = 0.4, hi = W - 0.4;
  const run0 = 2.6, run1 = 6.2, well = back + 1.15;

  if (lod < 2) { m.paint(UNDER); face(m, e, [[s0, top - 0.03, back], [s1, top - 0.03, back], [s1, top - 0.03, 0], [s0, top - 0.03, 0]], 0, -1, 0); }

  const cheekS = S(0), dir = flip ? -1 : 1;
  let cheek = edgeAB(pt2(e, cheekS, back), pt2(e, cheekS, 0));
  if ((cheek.nx * e.tx + cheek.nz * e.tz) * dir < 0) cheek = edgeAB(pt2(e, cheekS, 0), pt2(e, cheekS, back));

  for (let f = 0; f < 3; f++) {
    const v = y + f * STOREY;
    if (f > 0) {
      m.paint(WOOD);
      if (lod === 2) box(lo, hi, v - 0.22, v, back, OUT);
      else {
        box(lo, hi, v - 0.22, v, well, OUT);
        box(lo, run0, v - 0.22, v, back, well, 0);
        box(run1, hi, v - 0.22, v, back, well, 0);
      }
      rails(k, e, a, OUT - 0.05, b, OUT - 0.05, v);
      if (lod < 2) for (const s of [a + 0.05, b - 0.05]) rails(k, e, s, 0, s, OUT - 0.05, v);
      if (lod < 2) door(k, cheek, cheek.len / 2, v, 0);
    } else if (lod < 2 && flip) door(k, e, S(1.3), v, back);
    if (lod < 2) {
      cooler(k, e, S(W - 1.1), v + 1.75, back);
      if (lod === 0) {
        m.paint(LAMP); box(W - 2.0, W - 1.85, v + 1.9, v + 2.15, back, back + 0.14);
        m.paint({ s: SURF.metal, c: 0x8d8f90 }); box(7.0, 7.6, v + 1.0, v + 1.5, back, back + 0.1);
      }
    }
    if (f === 2 || lod === 2) continue;
    const o0 = back + 0.12, o1 = well - 0.05, head = v + STOREY;
    m.paint(WOOD);
    for (const o of [o0, o1]) {
      const q: [number, number, number][] = [[S(run1), v - 0.05, o], [S(run0), head - 0.25, o], [S(run0), head, o], [S(run1), v + 0.2, o]];
      face(m, e, q, 0, 0, 1); face(m, e, q, 0, 0, -1);
    }
    if (lod === 0) {
      const n = 13, d = (run1 - run0) / n;
      for (let i = 0; i < n; i++) { const t = v + ((i + 1) * STOREY) / (n + 1); box(run1 - (i + 1) * d - 0.03, run1 - i * d, t - 0.05, t, o0, o1); }
    } else {
      const q: [number, number, number][] = [[S(run1), v, o0], [S(run1), v, o1], [S(run0), head, o1], [S(run0), head, o0]];
      face(m, e, q, dir, 1, 0); face(m, e, q, -dir, -1, 0);
    }
    if (lod < 2) {
      m.paint(RAIL);
      const p = S(run1), q = S(run0);
      for (const h of lod === 0 ? [0.35, 0.65, 0.95] : [0.95]) strip(m, e, p, q, v + h, v + h + 0.06, o1, STOREY);
      if (lod === 0) for (let i = 0; i <= 3; i++) { const u = run1 - ((run1 - run0) * i) / 3, t = v + (STOREY * i) / 3; box(u - 0.03, u + 0.03, t, t + 0.95, o1 - 0.03, o1 + 0.03, 3); }
    }
  }

  for (const u of lod === 2 ? [] : [0.9, W / 2, W - 0.9]) {
    const o = OUT - 0.25, g = k.groundY(...pt2(e, S(u), o));
    m.paint(RAIL);
    box(u - 0.08, u + 0.08, g - 0.1, top - 0.3, o - 0.08, o + 0.08, 3);
    if (lod === 0) for (const f of [1, 2]) {
      const v = y + f * STOREY - 0.22;
      m.beam(at(e, S(u), v - 0.7, o), at(e, S(u), v, o - 0.7), 0.09);
      m.beam(at(e, S(u), v - 0.6, o), at(e, S(u + (u > W / 2 ? -0.6 : 0.6)), v, o), 0.09);
    }
  }
}

function draw(k: MassSite) {
  const { m, lod } = k, y = k.mass.y0, top = k.mass.y1;
  for (const w of k.detail.walls) {
    const e = w.e, east = e.nx > 0.9, long = Math.abs(e.nx) > 0.9;
    for (const p of w.fit?.panels ?? []) {
      if (p.depth < -1) { stairBay(k, e, p.s0, p.s1, p.depth, !east); continue; }
      if (!long || !p.win || lod === 2) continue;
      const c = (p.s0 + p.s1) / 2 + (east ? -1.7 : 1.7);
      for (let r = 0; r < p.rows; r++) cooler(k, e, c, p.base + r * p.win.floorH + (p.y0 < y + 1 ? 1.5 : 1.75), 0);
    }
    if (lod > 0) continue;
    m.paint(UNDER);
    const n = Math.round(e.len / 0.8);
    for (let i = 0; i < n; i++) { const s = ((i + 0.5) * e.len) / n; m.beam(at(e, s, top - 0.2, 0), at(e, s, top - 0.46, 0.92), 0.07); }
    m.paint(RAIL).ebox(e, 0.05, 0.14, y - 0.2, top - 0.2, 0.02, 0.1, 3);
  }
}

function collide(k: MassSite) {
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    if (!p.entered || p.depth > -1) continue;
    const y = k.mass.y0;
    k.m.ebox(w.e, p.s0 + 2.6, p.s0 + 6.2, y - 0.5, y + 2.2, p.depth, p.depth + 1.15, 3);
  }
}

export default { id: 'osm:way/556894863', keepCorrections: true, draw, collide } satisfies Site;
