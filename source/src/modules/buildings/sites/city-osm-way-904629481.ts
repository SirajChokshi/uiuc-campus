import { SURF, TRIM, at, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xe9e8e2 };
const BRICK: Surf = { s: SURF.brick, c: 0x9a5444 };
const CAP: Surf = { s: SURF.stone, c: 0xbdb6a8 };
const FLOOR: Surf = { s: SURF.plain, c: 0x8c8f90 };
const SKIRT: Surf = { s: SURF.plain, c: 0x2e3032 };
const DEPTH = 2.5, STAIR = 1.15, TREAD = 0.3, LIGHT = 0.2;

function entry(k: MassSite, o: Door) {
  const { m, lod } = k, e = o.wall.e;
  if (lod === 2) return;
  const y = o.ground + o.rise, a = o.s - o.w / 2, b = o.s + o.w / 2, t0 = y + o.h + 0.06, t1 = t0 + LIGHT, c = 0.2;
  m.paint(WHITE);
  m.relief(e, a - c, a, y, t1, 0.1, lod > 0); m.relief(e, b, b + c, y, t1, 0.1, lod > 0);
  m.relief(e, a, b, y + o.h, t1, 0.08, true);
  m.relief(e, a - c - 0.04, b + c + 0.04, t1, t1 + 0.12, 0.14, lod > 0);
  m.paint({ s: SURF.plain, c: 0x4a1c1a }).wall(e, a, b, t0, t1, 0, 0, 0.09);
}

function lattice(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number) {
  const m = k.m.paint({ s: SURF.plain, c: 0xc9cbca }), h = y1 - y0, t = 0.025;
  m.wall(e, a, b, y1 - 0.08, y1, 0, 0, d + 0.01);
  for (const f of [-1, 1]) for (let x = a - h; x < b; x += 0.24) {
    const u0 = Math.max(0, a - x), u1 = Math.min(h, b - x);
    if (u1 - u0 < 0.05) continue;
    const S = (u: number) => (f > 0 ? x + u : a + b - x - u);
    m.faceTo([at(e, S(u0) - t, y0 + u0, d), at(e, S(u0) + t, y0 + u0, d), at(e, S(u1) + t, y0 + u1, d), at(e, S(u1) - t, y0 + u1, d)], e.nx, 0, e.nz);
  }
}

const doorOf = (doors: Door[] | undefined) => doors?.find((o) => o.main && o.mass === 0);
const posts = (L: number, s: number) => [0.3, s - STAIR - 0.25, s + STAIR + 0.25, L - 0.3];

function porch(k: MassSite, o: Door) {
  const { m, lod } = k, e = o.wall.e, L = e.len, st = k.detail.style;
  const deck = o.ground + o.rise, foot = o.ground - 0.6, ceil = deck + 2.55, beam = ceil + 0.24;
  const P = (s: number, y: number, d: number): P3 => at(e, s, y, d);
  const side: Surf = { s: st.wall.s, c: st.wall.c };
  const a0 = 0.1, a1 = L - 0.1, s0 = o.s - STAIR, s1 = o.s + STAIR;

  m.paint(SKIRT).ebox(e, a0 + 0.1, a1 - 0.1, foot, deck - 0.12, 0, DEPTH - 0.1, 3);
  m.paint(WHITE).ebox(e, a0, a1, deck - 0.14, deck - 0.02, 0, DEPTH, 3);
  m.paint(FLOOR).ebox(e, a0, a1, deck - 0.02, deck, 0, DEPTH, 1);

  const n = Math.max(2, Math.round(o.rise / 0.16)), r = o.rise / n;
  m.paint({ s: SURF.plain, c: 0x9a9c9c });
  if (lod === 0) for (let i = 1; i < n; i++) m.ebox(e, s0, s1, foot, deck - i * r, DEPTH + (i - 1) * TREAD, DEPTH + i * TREAD, 1);
  else {
    const out = DEPTH + (n - 1) * TREAD;
    m.faceTo([P(s0, deck, DEPTH), P(s1, deck, DEPTH), P(s1, o.ground, out), P(s0, o.ground, out)], e.nx, 1, e.nz);
    for (const [s, f] of [[s0, -1], [s1, 1]]) m.faceTo([P(s, foot, DEPTH), P(s, deck, DEPTH), P(s, o.ground, out), P(s, foot, out)], e.tx * f, 0, e.tz * f);
  }

  const ov = 0.25, b0 = a0 - ov, b1 = a1 + ov, out = DEPTH + ov, top = beam + 0.85, hip = 1.8;
  m.paint(WHITE).ebox(e, a0, a1, ceil, beam, 0, DEPTH, 2);
  if (lod < 2) {
    m.faceTo([P(b0, beam, 0), P(b1, beam, 0), P(b1, beam, out), P(b0, beam, out)], 0, -1, 0);
    m.wall(e, b0, b1, beam, beam + 0.1, 0, 0, out);
    for (const [s, f] of [[b0, -1], [b1, 1]]) m.faceTo([P(s, beam, 0), P(s, beam, out), P(s, beam + 0.1, out), P(s, beam + 0.1, 0)], e.tx * f, 0, e.tz * f);
  }
  const y = lod < 2 ? beam + 0.1 : beam;
  m.paint(st.roof);
  m.faceTo([P(b0, y, out), P(b1, y, out), P(b1 - hip, top, 0), P(b0 + hip, top, 0)], e.nx, 2, e.nz);
  m.faceTo([P(b0, y, 0), P(b0, y, out), P(b0 + hip, top, 0)], -e.tx, 2, -e.tz);
  m.faceTo([P(b1, y, 0), P(b1, y, out), P(b1 - hip, top, 0)], e.tx, 2, e.tz);

  const ps = posts(L, o.s), d = DEPTH - 0.22, pier = deck + 0.95;
  for (const s of ps) {
    m.paint(BRICK).ebox(e, s - 0.25, s + 0.25, foot, pier, d - 0.25, d + 0.25, lod ? 3 : 1);
    if (lod === 0) {
      m.paint(CAP).ebox(e, s - 0.3, s + 0.3, pier, pier + 0.08, d - 0.3, d + 0.3);
      m.paint(WHITE).ebox(e, s - 0.19, s + 0.19, pier + 0.08, pier + 0.2, d - 0.19, d + 0.19, 1);
      taper(k, e, s, d, pier + 0.2, ceil - 0.12, 0.15, 0.1);
      m.ebox(e, s - 0.15, s + 0.15, ceil - 0.12, ceil, d - 0.15, d + 0.15, 2);
    } else if (lod === 1) m.paint(WHITE).ebox(e, s - 0.13, s + 0.13, pier, ceil, d - 0.13, d + 0.13, 3);
  }

  if (lod < 2) for (const s of [s0 - 0.2, s1 + 0.2]) {
    const q = DEPTH + (n - 1) * TREAD - 0.2, y1 = o.ground + 0.5;
    m.paint(BRICK).ebox(e, s - 0.2, s + 0.2, foot, y1, q - 0.2, q + 0.2, lod ? 3 : 1);
    if (lod === 0) m.paint(CAP).ebox(e, s - 0.24, s + 0.24, y1, y1 + 0.07, q - 0.24, q + 0.24);
  }
  if (lod === 0) for (const [p, q] of [[ps[0] + 0.25, ps[1] - 0.25], [ps[2] + 0.25, ps[3] - 0.25]]) lattice(k, e, p, q, o.ground, deck - 0.14, DEPTH - 0.08);

  const rail = deck + 0.72;
  const runs: [number, number, number, number][] = [[ps[0] + 0.25, ps[1] - 0.25, d - 0.08, d + 0.08], [ps[2] + 0.25, ps[3] - 0.25, d - 0.08, d + 0.08],
    [ps[0] - 0.08, ps[0] + 0.08, 0, d - 0.25], [ps[3] - 0.08, ps[3] + 0.08, 0, d - 0.25]];
  for (const [p, q, u, v] of runs) {
    m.paint(side).ebox(e, p, q, deck, rail, u, v, 3);
    if (lod === 0) m.paint(WHITE).ebox(e, p - 0.04, q + 0.04, rail, rail + 0.07, u - 0.04, v + 0.04);
  }
}

function taper(k: MassSite, e: Edge, s: number, d: number, y0: number, y1: number, r0: number, r1: number) {
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = C[i], [bx, by] = C[(i + 1) % 4], mx = (ax + bx) / 2, my = (ay + by) / 2;
    k.m.faceTo([at(e, s + ax * r0, y0, d + ay * r0), at(e, s + bx * r0, y0, d + by * r0), at(e, s + bx * r1, y1, d + by * r1), at(e, s + ax * r1, y1, d + ay * r1)],
      e.tx * mx + e.nx * my, 0, e.tz * mx + e.nz * my);
  }
}

function bracket(k: MassSite, e: Edge, s: number, y: number) {
  const m = k.m, w = 0.08, h = 0.85, d = 0.5;
  const prof: [number, number][] = [[0, -h], [0.16, -h], [0.24, -h * 0.6], [d, -0.3], [d, -0.12], [0, 0.04]];
  for (const f of [-1, 1]) m.faceTo(prof.map(([o, v]) => at(e, s + f * w, y + v, o)), e.tx * f, 0, e.tz * f);
  for (let i = 0; i < 4; i++) {
    const [o0, v0] = prof[i], [o1, v1] = prof[i + 1];
    m.faceTo([at(e, s - w, y + v0, o0), at(e, s + w, y + v0, o0), at(e, s + w, y + v1, o1), at(e, s - w, y + v1, o1)], e.nx * (v1 - v0), -(o1 - o0), e.nz * (v1 - v0));
  }
}

export default {
  id: 'osm:way/904629481',
  keepCorrections: true,

  style(st, { side, index }) {
    st.ground = undefined; st.top = undefined; st.bands = false; st.cornice = 0;
    const trimBits = TRIM.surround | TRIM.sill | TRIM.rail;
    if (index > 0) {
      st.floors = 1; st.floorH = 3.0; st.margin = 0.5; st.bay = 3.2; st.bays = undefined;
      st.win = { ...st.win, floorH: 3.0, w: 0.9, h: 1.3, sill: 1.15, fit: 1, uneven: 0, trimBits };
      return;
    }
    st.floors = 2; st.floorH = 3.25; st.margin = 0.6; st.bay = side ? 3.6 : 2.85;
    st.win = { ...st.win, floorH: 3.25, w: 1.0, h: 1.75, sill: 1.25, fit: 1, uneven: 0, trimBits, keep: true };
    if (side) return;

    st.ground = { wall: st.wall, win: { ...st.win, floorH: 3.8, h: 1.8, sill: 1.25 }, bay: st.bay, h: 3.8, bays: st.bays, frontOnly: true, pattern: st.pattern };
    st.floors = 1; st.floorH = 3.0;
    st.win = { ...st.win, floorH: 3.0, h: 1.8, sill: 0.85 };
  },

  arrange(_city, model) {
    const o = doorOf(model.doors);
    if (o) model.terraces = [...(model.terraces ?? []), { at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 2, hd: 2 }];
  },

  draw(k) {
    if (k.index !== 0) return;
    const { m, lod, mass } = k, top = mass.y1, st = k.detail.style;
    const o = doorOf(k.doors);
    if (o) { porch(k, o); entry(k, o); }

    m.paint(WHITE);
    const soffit = Math.min(top, ...k.detail.roof.eaves.map((v) => v.q[2][1])) - 0.16, fz = soffit - 0.6;
    if (lod === 0) m.sweep(mass.poly[0], [[0, fz], [0.08, fz], [0.08, fz + 0.08], [0.04, fz + 0.08], [0.04, top]]);
    else if (lod === 1) m.sweep(mass.poly[0], [[0.04, fz], [0.04, top]]);
    if (lod === 0) for (const w of k.detail.walls) {
      const L = w.e.len, n = 4;
      for (let i = 0; i < n; i++) {
        const s = 0.75 + ((L - 1.5) * i) / (n - 1);
        bracket(k, w.e, s - 0.2, top - 0.22); bracket(k, w.e, s + 0.2, top - 0.22);
      }
      m.relief(w.e, 0, 0.16, mass.y0, fz, 0.03); m.relief(w.e, L - 0.16, L, mass.y0, fz, 0.03);
    }

    const cx = (mass.box.minX + mass.box.maxX) / 2, cz = (mass.box.minZ + mass.box.maxZ) / 2, peak = k.detail.roof.top, h = 1.25, y = peak + 0.15;
    m.paint({ s: SURF.plain, c: 0x8a8c8c }).box(cx, peak - 0.8, cz, 2 * h, 0.95, 2 * h, 1, 0, 3);
    const q = h + 0.12, apex: P3 = [cx, y + 0.4, cz], C: P3[] = [[cx - q, y, cz - q], [cx + q, y, cz - q], [cx + q, y, cz + q], [cx - q, y, cz + q]];
    m.paint({ s: st.roof.s, c: shade(st.roof.c, 0.95) });
    for (let i = 0; i < 4; i++) m.faceTo([C[i], C[(i + 1) % 4], apex], 0, 1, 0);
    if (lod < 2) {
      m.paint(BRICK).box(cx + 0.3, peak - 1.2, cz - 2.4, 0.6, 1.5, 0.5, 1, 0, 3);
      m.paint({ s: SURF.concrete, c: 0x55524f }).box(cx + 0.3, peak + 0.3, cz - 2.4, 0.72, 0.1, 0.62);
    }
  },

  collide(k) {
    const o = k.index === 0 ? doorOf(k.doors) : undefined;
    if (!o) return;
    const { m } = k, e = o.wall.e, L = e.len, deck = o.ground + o.rise, s0 = o.s - STAIR, s1 = o.s + STAIR;
    const n = Math.max(2, Math.round(o.rise / 0.16)), out = DEPTH + n * TREAD;
    m.faceTo([at(e, 0.1, deck, 0), at(e, L - 0.1, deck, 0), at(e, L - 0.1, deck, DEPTH), at(e, 0.1, deck, DEPTH)], 0, 1, 0);
    m.faceTo([at(e, s0, deck, DEPTH), at(e, s1, deck, DEPTH), at(e, s1, o.ground, out), at(e, s0, o.ground, out)], 0, 1, 0);
    for (const [a, b] of [[0.05, s0], [s1, L - 0.05]]) m.ebox(e, a, b, o.ground - 0.5, deck + 0.9, DEPTH - 0.45, DEPTH + 0.03, 1);
    for (const s of [0.3, L - 0.3]) m.ebox(e, s - 0.1, s + 0.1, o.ground - 0.5, deck + 0.9, 0, DEPTH, 1);
  },
} satisfies Site;
