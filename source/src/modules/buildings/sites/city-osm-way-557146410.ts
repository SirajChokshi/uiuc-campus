import { SURF, at, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const SIDING: Surf = { s: SURF.siding, c: 0xbccbd6 };
const CAP: Surf = { s: SURF.plain, c: 0x4a382e };
const WOOD: Surf = { s: SURF.wood, c: 0x8c7054 };
const WOOD2: Surf = { s: SURF.wood, c: 0x6a5240 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xd8dcdc };
const CONC: Surf = { s: SURF.concrete, c: 0xa09c94 };
const LAMP: Surf = { s: SURF.lamp, c: 0xffe2b0 };
const face = (m: MeshBuf, p: P3[], x: number, y: number, z: number) => m.faceTo(p, x, y, z);

const X0 = 425.3, X1 = 440, XS = 428.7, XC = (X0 + X1) / 2, RISE = 2.2, RUN = 6;

function pave(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number, surf: Surf) {
  const n = Math.max(1, Math.ceil((o1 - o0) / 1.5)), P = (s: number, o: number, d = 0.07): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + d, z]; };
  k.m.paint(surf);
  for (let i = 0; i < n; i++) {
    const a = o0 + ((o1 - o0) * i) / n, b = o0 + ((o1 - o0) * (i + 1)) / n;
    face(k.m, [P(s0, a), P(s1, a), P(s1, b), P(s0, b)], 0, 1, 0);
    for (const [s, d] of [[s0, -1], [s1, 1]]) face(k.m, [P(s, a, -0.4), P(s, b, -0.4), P(s, b), P(s, a)], e.tx * d, 0, e.tz * d);
  }
}

interface Well { e: Edge; a: number; b: number; d: number; y: number; top: number; dir: number }
function wells(k: MassSite): Well[] {
  const out: Well[] = [];
  for (const o of k.doors) {
    if (!o.seat || !o.room) continue;
    const e = o.wall.e, [a, b] = o.room, p = o.wall.fit?.panels.find((q) => q.entered);
    out.push({ e, a, b, d: o.seat, y: Math.max(o.ground, k.groundY(...pt2(e, (a + b) / 2, -0.5))), top: p?.y1 ?? o.ground + 5.5, dir: o.s < (a + b) / 2 ? 1 : -1 });
  }
  return out;
}
const across = (w: Well, t: number) => (w.dir > 0 ? w.b - t : w.a + t);
const span = (w: Well, t0: number, t1: number): [number, number] => { const p = across(w, t0), q = across(w, t1); return [Math.min(p, q), Math.max(p, q)]; };
const FW = 1.25, LAND = 2.6;

function well(k: MassSite, w: Well) {
  const { m, lod } = k, { e, a, b, d, y, top } = w, W = b - a, head = y + 3.35, L = y + LAND;
  m.paint(SIDING).ebox(e, a, b, head, top, -0.15, 0, 2);
  m.paint(CONC).ebox(e, a, b, y - 1.2, y + 0.04, d, 0.4, 1);
  const o0 = -0.3, o1 = d + 1.1, [s0, s1] = span(w, 0.02, FW), inner = across(w, FW);
  m.paint(WOOD2).ebox(e, a, b, L - 0.2, L, d, o1);
  const [r0, r1] = span(w, W - FW, W - 0.02), rEnd = -0.9, up = 1.5;
  if (lod) {
    m.paint(WOOD);
    face(m, [at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, L, o1), at(e, s0, L, o1)], e.nx, 1, e.nz);
    return;
  }
  const n = 13, run = (o0 - o1) / n, rise = LAND / n;
  for (let i = 0; i < n; i++) {
    const o = o0 - i * run, t = y + (i + 1) * rise;
    m.paint(WOOD).ebox(e, s0, s1, t - 0.05, t, o - run - 0.02, o);
    m.paint(WOOD2).wall(e, s0, s1, t - rise, t - 0.05, 0, 0, o - 0.03);
  }
  const sd = -w.dir;
  face(m.paint(WOOD2), [at(e, inner, y, o0), at(e, inner, L, o1), at(e, inner, L - 0.3, o1), at(e, inner, y - 0.3, o0)], e.tx * sd, 0, e.tz * sd);
  face(m, [at(e, s0, y - 0.3, o0), at(e, s1, y - 0.3, o0), at(e, s1, L - 0.3, o1), at(e, s0, L - 0.3, o1)], -e.nx, -1, -e.nz);
  const h = across(w, FW - 0.06);
  m.paint(CAP).beam(at(e, h, y + 1.1, o0), at(e, h, L + 0.95, o1), 0.07);
  m.paint(WOOD2).beam(at(e, h, y, o0), at(e, h, y + 1.15, o0), 0.1);
  for (let i = 2; i < n; i += 2) m.beam(at(e, h, y + i * rise, o0 - i * run), at(e, h, y + i * rise + 1.0, o0 - i * run), 0.045);
  const hr = across(w, W - 0.1);
  m.paint(CAP).beam(at(e, hr, y + 1.0, -0.3), at(e, hr, y + 1.0, d + 0.6), 0.06);
  const n2 = 7, run2 = (rEnd - o1) / n2, rise2 = up / n2;
  for (let i = 0; i < n2; i++) {
    const o = o1 + i * run2, t = L + (i + 1) * rise2;
    m.paint(WOOD).ebox(e, r0, r1, t - rise2, t, o, o + run2);
  }
  face(m.paint(WOOD2), [at(e, r0, L - 0.2, o1), at(e, r1, L - 0.2, o1), at(e, r1, L + up - 0.25, rEnd), at(e, r0, L + up - 0.25, rEnd)], e.nx, -1, e.nz);
  const g = across(w, W - FW + 0.05);
  m.paint(CAP).beam(at(e, g, L + 0.95, o1), at(e, g, L + up + 0.9, rEnd), 0.07);
  m.paint(WOOD2);
  for (let i = 0; i <= n2; i += 2) m.beam(at(e, g, L + i * rise2, o1 + i * run2), at(e, g, L + i * rise2 + 0.95, o1 + i * run2), 0.045);
  m.paint(LAMP).ebox(e, (a + b) / 2 - 0.15, (a + b) / 2 + 0.15, top - 0.1, top, d + 0.5, d + 0.8, 2);
  m.ebox(e, (a + b) / 2 - 0.15, (a + b) / 2 + 0.15, L - 0.28, L - 0.2, d + 0.4, d + 0.7, 2);
}

function balconies(k: MassSite) {
  const { m, lod } = k, y0 = k.mass.y0, near = lod === 0 && k.fine;
  for (const w of k.detail.walls) {
    const e = w.e, ps = w.fit?.panels ?? [];
    for (const p of ps) {
      if (near && Math.abs(p.depth) < 0.01 && p.win && p.y0 > y0 + 5) {
        const c = p.a + p.bw / 2 - 0.4, y = p.base + p.win.sill - 0.7;
        m.paint({ s: SURF.plain, c: 0xcfc6b4 }).relief(e, c - 0.26, c + 0.26, y, y + 0.32, 0.1);
        m.paint({ s: SURF.louver, c: 0x8c867a }).wall(e, c - 0.21, c + 0.21, y + 0.05, y + 0.27, 0, 0, 0.11);
      }
      if (p.depth > -1 || p.entered) continue;
      if (p.depth < -3) {
        if (lod === 2) continue;
        const g = Math.max(p.y0, k.groundY(...pt2(e, (p.s0 + p.s1) / 2, -1))), W = p.s1 - p.s0;
        m.paint({ s: SURF.concrete, c: 0x77746f }).ebox(e, p.s0, p.s1, g - 1, g + 0.05, p.depth, 0.3, 1);
        pave(k, e, p.s0 + 2, p.s1 - 2, 0.2, 4.2, { s: SURF.concrete, c: 0x6e6c68 });
        for (const t of [1 / 3, 2 / 3]) { const c = p.s0 + W * t; m.paint(CAP).ebox(e, c - 0.12, c + 0.12, g, p.y1, -0.3, -0.06, 3); }
        if (near) for (let i = 0; i < 3; i++) {
          const c = p.s0 + (W * (i + 0.5)) / 3;
          m.paint(CONC).ebox(e, c - 0.8, c + 0.8, g, g + 0.17, p.depth + 0.5, p.depth + 0.7, 1);
          m.paint(LAMP).ebox(e, c - 0.3, c + 0.3, p.y1 - 0.08, p.y1, -2.1, -1.9, 2);
          if (i) m.paint({ s: SURF.plain, c: 0xd8d6cc }).ebox(e, c - W / 6 - 0.05, c - W / 6 + 0.05, g + 0.05, g + 0.06, p.depth + 0.3, -0.4, 1);
        }
        continue;
      }
      const top = p.y0 + 0.95, wide = p.s1 - p.s0 > 8, low = p.y0 < y0 + 1;
      if (lod === 2) { m.paint(SIDING).wall(e, p.s0, p.s1, p.y0, top, p.s0, 0, 0.01); continue; }
      const lo = low ? p.y0 - 0.8 : p.y0 - 0.3, hi = p.y1 > k.top - 0.6 ? k.top : p.y1;
      m.paint(SIDING).wall(e, p.s0, p.s1, lo, p.y0, p.s0, 0, 0.02);
      if (!wide) {
        m.wall(e, Math.max(0, p.s0 - 0.2), p.s0, lo, hi, 0, 0, 0.02); m.wall(e, p.s1, Math.min(e.len, p.s1 + 0.2), lo, hi, 0, 0, 0.02);
        if (hi > p.y1) m.wall(e, p.s0, p.s1, p.y1, hi, 0, 0, 0.02);
        if (near && low) for (const s of [p.s0 - 0.2, p.s1 + 0.1]) m.paint(CAP).relief(e, s, s + 0.1, lo, k.top, 0.05);
      } else for (let i = 1; i < 6; i++) { const c = p.s0 + ((p.s1 - p.s0) * i) / 6; m.paint(CAP).ebox(e, c - 0.06, c + 0.06, top, p.y1, -0.12, 0, 3); }
      m.paint(SIDING).ebox(e, p.s0, p.s1, p.y0 - 0.02, top, -0.12, 0.03, 3);
      m.paint(CAP).ebox(e, p.s0, p.s1, top, top + 0.07, -0.16, 0.08, lod ? 1 : 0);
      if (!low) m.paint({ s: SURF.plain, c: 0x8a7a6c }).ebox(e, p.s0, p.s1, p.y0 - 0.3, p.y0 - 0.22, 0, 0.06, 0);
      if (lod === 0) {
        face(m.paint(SOFFIT), [at(e, p.s0, p.y1 - 0.02, p.depth), at(e, p.s1, p.y1 - 0.02, p.depth), at(e, p.s1, p.y1 - 0.02, 0), at(e, p.s0, p.y1 - 0.02, 0)], 0, -1, 0);
        face(m.paint(CONC), [at(e, p.s0, p.y0 + 0.02, p.depth), at(e, p.s1, p.y0 + 0.02, p.depth), at(e, p.s1, p.y0 + 0.02, -0.1), at(e, p.s0, p.y0 + 0.02, -0.1)], 0, 1, 0);
      }
    }
  }
}

function join(k: MassSite) {
  const { m, lod } = k, E = k.detail.roof.eave + 0.03, T = k.detail.roof.top + 0.03, H = T - E;
  const G = (x: number) => E + H * (1 - Math.abs(x - XC) / (XC - X0));
  const P = (x: number, y: number, z: number): P3 => [x, y, z];
  for (const [z, i] of [[-906.5, -1], [-923.9, 1]]) {
    const v = (x: number) => z + i * RUN * (1 - (G(x) - E) / H);
    m.paint(k.detail.style.roof);
    face(m, [P(X1, T, z), P(X1, E, v(X1)), P(XC, T, z)], 0, 1, i);
    face(m, [P(XC, T, z), P(XS, G(XS), v(XS)), P(XS, T, z)], 0, 1, i);
    face(m, [P(XS, T, z), P(XS, G(XS), v(XS)), P(X0, E, v(X0)), P(X0, E, z)], -1, 2, 0);
    m.paint(k.detail.style.wall);
    face(m, [P(X1, E - 0.05, z), P(X1, E - 0.05, v(X1)), P(X1, T, z)], 1, 0, 0);
    face(m, [P(XS, E - 0.05, z), P(X0, E - 0.05, z), P(XS, T, z)], 0, 0, -i);
    if (lod === 0) m.paint(CAP).beam(P(X1 + 0.05, T, z), P(X1 + 0.05, E, v(X1)), 0.16);
  }
}

export default {
  id: 'osm:way/557146410',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 0) join(k);
    balconies(k);
    if (k.lod === 2) return;
    for (const w of wells(k)) {
      well(k, w);
      if (w.e.nz > 0.7) { const c = (w.a + w.b) / 2; pave(k, w.e, c - 0.8, c + 0.8, 0.3, 9.8, CONC); }
    }
  },
  collide(k) {
    for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) if (p.depth < -3 && !p.entered) for (const t of [1 / 3, 2 / 3]) {
      const c = p.s0 + (p.s1 - p.s0) * t; k.m.ebox(w.e, c - 0.12, c + 0.12, p.y0 - 1, p.y1, -0.3, -0.06, 3);
    }
    for (const w of wells(k)) {
      const [s0, s1] = span(w, 0, FW);
      k.m.ebox(w.e, s0, s1, w.y - 0.5, w.y + 2, w.d, -0.6, 1);
      k.m.ebox(w.e, w.a, w.b, w.y + 3.35, w.top, -0.15, 0);
    }
  },
} satisfies Site;
