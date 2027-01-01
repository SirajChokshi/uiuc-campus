import { SURF, at, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const STONE: Surf = { s: SURF.stone, c: 0x9c9a92 };
const JOINT: Surf = { s: SURF.plain, c: 0x7d7a72 };
const STEP: Surf = { s: SURF.concrete, c: 0xb0aca3 };
const COPE: Surf = { s: SURF.metal, c: 0x4a4c4e };
const COURSE: Surf = { s: SURF.brick, c: 0x7c4538 };
const REVEAL: Surf = { s: SURF.plain, c: 0x5a3a32 };
const VENT: Surf = { s: SURF.louver, c: 0xb9b8b2 };
const LAMPBOX: Surf = { s: SURF.metal, c: 0x6a5a4c };
const SASH: Surf = { s: SURF.plain, c: 0xf0eee6 };
const PLANT: Surf = { s: SURF.plain, c: 0xa9aaa6 };
const DARK: Surf = { s: SURF.plain, c: 0x3c3e40 };
const PAVE: Surf = { s: SURF.concrete, c: 0x7c7a76 };

const UNITS: [number, number, number, number, number][] = [[117, 615, 2.8, 1.8, 1.15], [113.5, 617.3, 2, 1.4, 0.95], [119, 585.5, 1.8, 1.1, 1], [112, 620.7, 1, 1.3, 1.2]];
const FANS: [number, number, number][] = [[116.2, 580, 1.1], [113.5, 581.2, 0.75], [117.5, 582, 1], [113, 599.8, 0.7], [116.5, 631, 0.6]];
const COOLERS = [603.6, 605, 610.8, 612.2], VENTS = [587.1, 599.6, 612.2, 624.8];

type Q = [number, number][];

function strip(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d);
  else k.m.wall(e, s0, s1, y0, y1, s0, y0, Math.max(d, 0.08));
}

function stone(k: MassSite, e: Edge, q: Q, d: number) {
  const m = k.m, o = k.lod ? Math.max(d, 0.08) : d;
  m.faceTo(q.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
  if (k.lod) return;
  const cs = q.reduce((a, p) => a + p[0], 0) / 4, cy = q.reduce((a, p) => a + p[1], 0) / 4;
  for (let i = 0; i < 4; i++) {
    const [a, y] = q[i], [b, z] = q[(i + 1) % 4], ds = (a + b) / 2 - cs;
    m.faceTo([at(e, a, y, 0), at(e, b, z, 0), at(e, b, z, o), at(e, a, y, o)], e.tx * ds, (y + z) / 2 - cy, e.tz * ds);
  }
}

const key = (c: number, y: number, h: number, w0: number, w1: number): Q => [[c - w0, y], [c + w0, y], [c + w1, y + h], [c - w1, y + h]];

function doorway(k: MassSite) {
  const o = k.doors.find((d) => d.main && d.room);
  if (!o) return;
  const { m, lod } = k, e = o.wall.e, [a, b] = o.room!, c = (a + b) / 2, hw = (b - a) / 2;
  const p = o.wall.fit!.panels.find((q) => q.entered)!, top = p.y1, floor = o.ground + o.rise, back = p.depth;
  const arch = top + 0.6, J = 0.45;
  m.paint(STEP);
  m.ebox(e, a, b, o.ground - 1, floor + 0.01, back, 0.35, 1);
  if (o.rise > 0.1) {
    m.ebox(e, a - 0.25, b + 0.25, o.ground - 1, floor + 0.01, 0, 0.4, 1);
    m.ebox(e, a - 0.4, b + 0.4, o.ground - 1, o.ground + o.rise / 2, 0.4, 0.75, 1);
  }
  if (lod === 2) {
    m.paint(STONE);
    strip(k, e, a - J, a, o.ground, arch, 0.1); strip(k, e, b, b + J, o.ground, arch, 0.1); strip(k, e, a, b, top, arch + 0.25, 0.1);
    return;
  }
  const n = Math.round((top - o.ground) / 0.36), ch = (top - o.ground) / n;
  for (const side of [-1, 1]) {
    const span = (w: number): [number, number] => (side < 0 ? [a - w, a] : [b, b + w]);
    if (lod) { m.paint(STONE); strip(k, e, ...span(J), o.ground, top, 0.08); continue; }
    m.paint(JOINT); m.wall(e, ...span(J), o.ground, top, 0, 0, 0.02);
    for (let i = 0; i < n; i++) {
      const y = o.ground + i * ch;
      m.paint({ s: STONE.s, c: shade(STONE.c, 0.95 + ((i * 7 + side + 1) % 5) * 0.02) });
      m.relief(e, ...span(i % 2 ? J + 0.1 : J - 0.04), i ? y + 0.015 : y - 0.6, y + ch - 0.015, i % 2 ? 0.05 : 0.07);
    }
  }
  m.paint(lod ? STONE : JOINT); strip(k, e, a - J, b + J, top, arch, lod ? 0.08 : 0.03);
  if (!lod) {
    const N = 7, lo = hw + 0.12, hi = hw + J, g = 0.015;
    for (let i = 0; i < N; i++) {
      const u = (i / N) * 2 - 1, v = ((i + 1) / N) * 2 - 1, mid = i === 3;
      m.paint(STONE);
      stone(k, e, [[c + u * lo + g, top - (mid ? 0.04 : 0)], [c + v * lo - g, top - (mid ? 0.04 : 0)], [c + v * hi - g, arch], [c + u * hi + g, arch]], mid ? 0.1 : 0.075);
    }
    for (const s of [-1, 1]) stone(k, e, [[c + s * (lo + g), top], [c + s * (hi + 0.1), top], [c + s * (hi + 0.1), arch], [c + s * (hi + g), arch]], 0.07);
  }
  m.paint(STONE);
  strip(k, e, a - J, b + J, arch + 0.02, arch + 0.3, 0.08);
  strip(k, e, a - J - 0.04, b + J + 0.04, arch + 0.3, arch + 0.38, 0.12);
  if (!lod) { m.paint(LAMPBOX).ebox(e, c - 0.2, c + 0.2, arch + 0.5, arch + 0.85, 0, 0.25); }
}

function steps(k: MassSite) {
  const o = k.doors.find((d) => d.main && d.room);
  if (!o || o.rise <= 0.1) return;
  const e = o.wall.e, [a, b] = o.room!, f = o.ground + o.rise, back = o.seat ?? 0;
  k.m.faceTo([at(e, a, f, back), at(e, b, f, back), at(e, b, f, 0.4), at(e, a, f, 0.4)], 0, 1, 0);
  k.m.faceTo([at(e, a, f, 0.4), at(e, b, f, 0.4), at(e, b, o.ground - 0.05, 1.1), at(e, a, o.ground - 0.05, 1.1)], 0, 1, 0);
}

const along = (e: Edge, z: number) => (z - e.a[1]) / e.tz;

function roof(k: MassSite) {
  const { m, lod } = k, y = k.mass.y1;
  for (const [x, z, w, d, h] of UNITS) {
    if (lod === 2) continue;
    m.paint(DARK).box(x, y, z, w - 0.1, 0.15, d - 0.1, 1, 0, 3);
    m.paint(PLANT).box(x, y + 0.15, z, w, h - 0.15, d);
    if (lod) continue;
    m.paint(DARK);
    for (const f of w > 1.5 ? [-0.25, 0.25] : [0]) m.cyl(x + f * w, y + h, z, Math.min(d, w / (w > 1.5 ? 2 : 1)) * 0.36, Math.min(d, w / (w > 1.5 ? 2 : 1)) * 0.36, 0.04, 8);
    m.paint({ s: SURF.louver, c: 0x8a8c8a }).box(x, y + 0.3, z, w + 0.03, h * 0.45, d * 0.8, 1, 0, 3);
  }
  if (lod === 2) return;
  m.paint(PLANT);
  for (const [x, z, h] of FANS) {
    if (!lod) m.box(x, y, z, 0.8, 0.25, 0.8);
    m.cyl(x, y + (lod ? 0 : 0.25), z, 0.25, 0.25, h - 0.3 - (lod ? 0 : 0.25), lod ? 4 : 8, false);
    m.cyl(x, y + h - 0.3, z, 0.42, 0.3, 0.3, lod ? 4 : 8);
  }
}

function yard(k: MassSite, solid: boolean) {
  const w = k.detail.walls.find((q) => q.e.nx < -0.7);
  if (!w) return;
  const { m, lod } = k, e = w.e;
  const G = (s: number) => { const [x, , z] = at(e, s, 0, 0.8); return k.groundY(x, z); };
  const o = k.doors.find((d) => d.leaf === 'overhead');
  if (o && !solid && lod < 2) {
    const y = o.ground + o.rise, a = o.s - o.w / 2, b = o.s + o.w / 2, top = y + o.h;
    m.paint(STONE); strip(k, e, a - 0.2, b + 0.2, top + 0.02, top + 0.27, 0.07);
  }
  if (!solid) {
    const nz = lod === 0 ? 12 : lod === 1 ? 4 : 1, nx = lod === 0 ? 2 : 1, lift = lod === 0 ? 0.06 : 0.12;
    const P = (i: number, j: number, dy = lift): P3 => {
      const z = 597.5 + (37.4 * j) / nz, xw = 108.6 + (0.5 * (z - 573.7)) / 61.3, x = 101.6 + ((xw - 101.6) * i) / nx;
      return [x, k.groundY(x, z) + dy, z];
    };
    m.paint(PAVE);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
    if (!lod) for (let i = 0; i < nx; i++) for (const j of [0, nz]) m.faceTo([P(i, j, -0.3), P(i + 1, j, -0.3), P(i + 1, j), P(i, j)], 0, 0, j ? 1 : -1);
  }
  if (lod === 2 && !solid) return;
  for (const z of COOLERS) {
    const s = along(e, z), y = G(s);
    m.paint(PLANT).ebox(e, s - 0.5, s + 0.5, y - 0.3, y + 1, 0.4, 1.3, 1);
    if (solid || lod) continue;
    m.paint({ s: SURF.louver, c: 0x6f716f }).ebox(e, s - 0.52, s + 0.52, y + 0.2, y + 0.9, 0.38, 1.32, 3);
    const [x, , q] = at(e, s, y, 0.85);
    m.paint(DARK).cyl(x, y + 1, q, 0.34, 0.34, 0.03, 8);
  }
}

export default {
  id: 'osm:way/137480086',
  keepCorrections: true,
  draw(k) {
    const { m, lod, mass } = k;
    doorway(k);
    roof(k);
    yard(k, false);
    for (const w of k.detail.walls) {
      const e = w.e;
      m.paint(COPE);
      if (lod === 0) m.ebox(e, -0.07, e.len + 0.07, k.top - 0.16, k.top + 0.03, -0.32, 0.07);
      else strip(k, e, 0, e.len, k.top - 0.18, k.top, 0.08);
      if (lod === 2) continue;
      for (const p of w.fit?.panels ?? []) {
        if (p.entered) continue;
        const g = p.win, c = (p.s0 + p.s1) / 2, hw = g ? g.w / 2 : (p.s1 - p.s0) / 2;
        const lo = g ? p.base + g.sill : p.y0, hi = g ? lo + g.h : p.y1;
        m.paint(STONE);
        if (g) strip(k, e, c - hw - 0.08, c + hw + 0.08, lo - 0.13, lo + 0.01, 0.1);
        stone(k, e, key(c, hi - 0.02, 0.42, 0.11, 0.16), 0.05);
        if (g && !lod) {
          const r = -(g.recess || 0.2), mid = (lo + hi) / 2;
          m.paint(SASH).ebox(e, c - 0.06, c + 0.06, lo, hi, r - 0.05, r + 0.08, 3);
          m.ebox(e, c - hw, c + hw, mid - 0.04, mid + 0.04, r - 0.05, r + 0.06, 0);
        }
        if (!g && !lod) {
          m.paint(REVEAL);
          m.wall(e, p.s0, p.s1, hi - 0.07, hi, 0, 0, 0.01);
          m.wall(e, p.s0, p.s0 + 0.06, lo, hi, 0, 0, 0.01); m.wall(e, p.s1 - 0.06, p.s1, lo, hi, 0, 0, 0.01);
        }
      }
      if (!lod && e.nx > 0.7) {
        m.paint(VENT);
        for (const z of VENTS) { const s = along(e, z); m.relief(e, s - 0.25, s + 0.25, mass.y0 + 3.9, mass.y0 + 4.4, 0.05); }
        const y = mass.y0 + 1.05, gaps = k.doors.filter((o) => o.wall === w).map((o) => [o.s - o.w / 2 - (o.room ? 0.75 : 0.15), o.s + o.w / 2 + (o.room ? 0.75 : 0.15)]).sort((p, q) => p[0] - q[0]);
        let s = 0;
        m.paint(COURSE);
        for (const [a, b] of [...gaps, [e.len, e.len]]) { if (a > s) m.relief(e, s, a, y, y + 0.12, 0.04); s = b; }
      }
    }
  },
  collide(k) { steps(k); yard(k, true); },
} satisfies Site;
