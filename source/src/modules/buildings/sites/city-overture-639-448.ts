import { SURF, at, edgeAB, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

type Face = 'N' | 'E' | 'S' | 'W';
const X0 = 622.0, X1 = 655.2, Z0 = -463.0, Z1 = -433.2, D = 8.4, G = 3.1, F = 2.9, H = 8.9, SHED = 6.6, DEP = 5.6, CLR = 2.7;
const BAYS: [Face, number, number, number, number][] = [["N",638.6,8.0,0.8,0.7],["S",638.6,8.0,0.8,0.7],["W",-448.1,7.2,1.2,0.6],["E",-448.1,7.2,1.2,0.6]];
const POSTS: [number, number][] = [[622.4,-462.6],[622.4,-433.6],[627.8,-462.6],[627.8,-433.6],[633.2,-462.6],[633.2,-433.6],[638.6,-462.6],[638.6,-433.6],[644.0,-462.6],[644.0,-433.6],[649.4,-462.6],[649.4,-433.6],[654.8,-462.6],[654.8,-433.6],[622.4,-456.8],[654.8,-456.8],[622.4,-451.0],[654.8,-451.0],[622.4,-445.2],[654.8,-445.2],[622.4,-439.4],[654.8,-439.4]];
const BUMPS: [Face, number, number, number][] = [["N",626.6,634.6,0.7],["N",642.6,650.6,0.7],["S",626.6,634.6,0.7],["S",642.6,650.6,0.7]];


const sf = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const SHINGLE = sf(0x5f6062, SURF.shingle), SIDING = sf(0xd9d4c6, SURF.siding), FASCIA = sf(0x4b4642), SOFFIT = sf(0x8d877c);
const BEAM = sf(0xc9c2b0, SURF.concrete), WOOD = sf(0x5e544b, SURF.wood), WOOD2 = sf(0x4c443d, SURF.wood), OAK = sf(0x8a6a4c, SURF.wood), DECK = sf(0x8f8a80, SURF.concrete);
const PITCH = 0.4, LIFT = 0.32, OV = 0.4, T = 0.2;
const L = X1 - X0, W = Z1 - Z0, M = D / 2;

const EDGES: Record<Face, Edge> = { N: edgeAB([X1, Z0], [X0, Z0]), E: edgeAB([X1, Z1], [X1, Z0]), S: edgeAB([X0, Z1], [X1, Z1]), W: edgeAB([X0, Z0], [X0, Z1]) };
const S = (f: Face, c: number) => { const e = EDGES[f]; return e.tx ? (c - e.a[0]) * e.tx : (c - e.a[1]) * e.tz; };
const span = (f: Face, a: number, b: number): [number, number] => { const p = S(f, a), q = S(f, b); return p < q ? [p, q] : [q, p]; };
const q4 = (m: MeshBuf, p: P3[], n: P3) => m.faceTo(p, n[0], n[1], n[2]);
const front = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, a, b, y0, y1, a, y0, o);
const flat = (m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up: number) => q4(m, [at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], [0, up, 0]);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) => q4(m, [at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], [e.tx * k, 0, e.tz * k]);

function fascia(m: MeshBuf, a: P3, b: P3, n: P3) {
  m.paint(FASCIA).faceTo([a, b, [b[0], b[1] - T, b[2]], [a[0], a[1] - T, a[2]]], n[0], 0, n[2]);
}

function roof(k: MassSite, base: number) {
  const m = k.m, e0 = base + H, y = (r: number) => e0 + LIFT + PITCH * r, far = k.lod === 2;
  const up = (p: P3[]) => { m.paint(SHINGLE).faceTo(p, 0, 1, 0); };
  const under = (p: P3[]) => { if (!far) m.paint(SOFFIT).faceTo(p.map(([x, h, z]): P3 => [x, h - T, z]), 0, -1, 0); };
  const wallTo = (p: P3[], n: P3) => m.paint(SIDING).faceTo(p, n[0], 0, n[2]);
  for (const sz of [1, -1]) {
    const z0 = sz > 0 ? Z0 : Z1;
    const P = (u: number, v: number, h: number): P3 => [X0 + u, h, z0 + sz * v];
    const outN: P3 = [0, 0, -sz], inN: P3 = [0, 0, sz];
    const o = [P(-0.25, -OV, y(-OV)), P(L + 0.25, -OV, y(-OV)), P(L + 0.25, M, y(M)), P(-0.25, M, y(M))];
    up(o);
    if (!far) { fascia(m, o[0], o[1], outN); under([o[0], o[1], P(L + 0.25, 0.05, y(0.05)), P(-0.25, 0.05, y(0.05))]); }
    wallTo([P(0, 0, e0), P(L, 0, e0), P(L, 0, y(0)), P(0, 0, y(0))], outN);
    const i = [P(M, M, y(M)), P(L - M, M, y(M)), P(L - D - OV, D + OV, y(-OV)), P(D + OV, D + OV, y(-OV))];
    up(i);
    if (!far) { fascia(m, i[3], i[2], inN); under([P(D, D, y(0)), P(L - D, D, y(0)), i[2], i[3]]); }
    wallTo([P(D, D, e0), P(L - D, D, e0), P(L - D, D, y(0)), P(D, D, y(0))], inN);
    for (const sx of [1, -1]) {
      const U = (u: number) => (sx > 0 ? u : L - u);
      const Q = (u: number, v: number, h: number) => P(U(u), v, h);
      const side: P3 = [-sx, 0, 0], back: P3 = [sx, 0, 0];
      const c = [Q(-0.25, M, y(M)), Q(M + 0.2, M, y(M)), Q(M + 0.2, SHED + 0.2, y(SHED + 0.2)), Q(-0.25, SHED + 0.2, y(SHED + 0.2))];
      up(c);
      if (!far) {
        fascia(m, Q(-0.25, -OV, y(-OV)), c[3], side); fascia(m, c[3], c[2], inN); fascia(m, c[1], c[2], back);
        under([Q(-0.25, -OV, y(-OV)), Q(0, -OV, y(-OV)), Q(0, SHED + 0.2, y(SHED + 0.2)), c[3]]);
      }
      wallTo([Q(0, 0, e0), Q(0, SHED, e0), Q(0, SHED, y(SHED)), Q(0, 0, y(0))], side);
      if (!far) wallTo([Q(-0.06, 0, e0 - 0.3), Q(-0.06, SHED, e0 - 0.3), Q(-0.06, SHED, e0 + 0.1), Q(-0.06, 0, e0 + 0.1)], side);
      wallTo([Q(0, SHED, e0), Q(M, SHED, e0), Q(M, SHED, y(SHED)), Q(0, SHED, y(SHED))], inN);
      wallTo([Q(M, M, y(M)), Q(M, SHED, y(D - SHED)), Q(M, SHED, y(SHED))], back);
      const mid = W / 2;
      const so = [Q(-OV, SHED, y(-OV)), Q(M, SHED, y(M)), Q(M, mid, y(M)), Q(-OV, mid, y(-OV))];
      up(so);
      if (!far) { fascia(m, so[0], so[3], side); under([so[0], Q(0.05, SHED, y(0.05)), Q(0.05, mid, y(0.05)), so[3]]); }
      wallTo([Q(0, SHED, e0), Q(0, mid, e0), Q(0, mid, y(0)), Q(0, SHED, y(0))], side);
      const si = [Q(M, M, y(M)), Q(D + OV, D + OV, y(-OV)), Q(D + OV, mid, y(-OV)), Q(M, mid, y(M))];
      up(si);
      if (!far) { fascia(m, si[1], si[2], back); under([Q(D, D, y(0)), si[1], si[2], Q(D, mid, y(0))]); }
      wallTo([Q(D, D, e0), Q(D, mid, e0), Q(D, mid, y(0)), Q(D, D, y(0))], back);
    }
  }
  const ext = (f: Face, a: number, b: number, o: number) => {
    const e = EDGES[f], p = [at(e, a, y(-o), o), at(e, b, y(-o), o), at(e, b, y(-OV + 0.05), OV - 0.05), at(e, a, y(-OV + 0.05), OV - 0.05)];
    up(p);
    if (far) return;
    under([p[0], p[1], at(e, b, y(0), 0), at(e, a, y(0), 0)]);
    fascia(m, p[0], p[1], [e.nx, 0, e.nz]);
    fascia(m, p[0], at(e, a, y(0), 0), [-e.tx, 0, -e.tz]); fascia(m, p[1], at(e, b, y(0), 0), [e.tx, 0, e.tz]);
  };
  for (const [f, c0, c1, d] of BUMPS) {
    const [a, b] = span(f, c0, c1), e = EDGES[f];
    ext(f, a - 0.25, b + 0.25, d + OV);
    m.paint(SIDING); front(m, e, a, b, e0, y(-d), d); cheek(m, e, a, e0, y(-d), 0, d, -1); cheek(m, e, b, e0, y(-d), 0, d, 1);
  }
  for (const [f, c, w, , o] of BAYS) { const s = S(f, c); ext(f, s - w / 2 - (f === "N" || f === "S" ? 0 : 0.3), s + w / 2 + (f === "N" || f === "S" ? 0 : 0.3), o + OV); }
  if (k.lod === 0) {
    m.paint(sf(0x77787a, SURF.metal));
    for (let i = 0; i < 8; i++) {
      const u = 6 + i * 3, v = i % 2 ? 2.6 : 5.6, r = v < M ? v : D - v;
      for (const z of [Z0 + v, Z1 - v]) m.box(X0 + u, y(r) - 0.1, z, 0.3, 0.3, 0.3);
    }
  }
}

function guard(k: MassSite, e: Edge, a: number, b: number, y: number, o: number) {
  const m = k.m;
  if (k.lod === 2) { m.paint(WOOD); front(m, e, a, b, y, y + 1.0, o); return; }
  if (k.lod === 1) { m.paint(WOOD); front(m, e, a, b, y, y + 0.5, o); front(m, e, a, b, y + 0.9, y + 1.05, o); for (let s = a + 0.2; s < b - 0.1; s += 0.6) front(m, e, s, s + 0.2, y + 0.5, y + 0.9, o); return; }
  m.paint(WOOD).ebox(e, a, b, y + 0.95, y + 1.05, o - 0.12, o);
  m.paint(WOOD2).ebox(e, a, b, y, y + 0.32, o - 0.08, o - 0.02, 3);
  m.paint(WOOD);
  const n = Math.round((b - a) / (k.fine ? 0.24 : 0.4));
  for (let i = 0; i < n; i++) { const s = a + ((i + 0.5) * (b - a)) / n; m.ebox(e, s - 0.05, s + 0.05, y + 0.32, y + 0.95, o - 0.07, o - 0.03, 3); }
}

function bay(k: MassSite, base: number, f: Face, c: number, w: number, d: number, o: number) {
  const m = k.m, e = EDGES[f], s = S(f, c), a = s - w / 2, b = s + w / 2, y0 = base + G, top = base + H;
  for (let i = 0; i < 2; i++) {
    const y = y0 + i * F;
    if (k.lod < 2) {
      m.paint(WOOD2).ebox(e, a, b, y - (i ? 0.28 : 0.3), y + 0.04, -d, o);
      m.paint(WOOD); cheek(m, e, a + 0.02, y, y + 1.0, 0, o, -1); cheek(m, e, a + 0.02, y, y + 1.0, 0, o, 1); cheek(m, e, b - 0.02, y, y + 1.0, 0, o, 1); cheek(m, e, b - 0.02, y, y + 1.0, 0, o, -1);
    }
    guard(k, e, a, b, y + 0.04, o);
  }
  if (k.lod === 2) return;
  m.paint(WOOD).ebox(e, s - 0.08, s + 0.08, y0, top, o - 0.16, o, 3);
  m.paint(OAK).ebox(e, s - 0.05, s + 0.05, y0, top, -d, o - 0.16, 3);
  m.paint(WOOD2).ebox(e, a, b, top - 0.25, top + 0.1, 0, o);
  m.paint(SOFFIT); flat(m, e, a, b, top - 0.02, -d, 0, -1);
  m.paint(SIDING); cheek(m, e, a + 0.02, y0, top, -d, 0, 1); cheek(m, e, b - 0.02, y0, top, -d, 0, -1);
}

function court(k: MassSite, base: number) {
  if (k.lod === 2) return;
  const m = k.m, x0 = X0 + D, x1 = X1 - D, z0 = Z0 + D, z1 = Z1 - D, g = 1.4;
  const ring: Edge[] = [edgeAB([x0, z0], [x1, z0]), edgeAB([x1, z0], [x1, z1]), edgeAB([x1, z1], [x0, z1]), edgeAB([x0, z1], [x0, z0])];
  for (const e of ring) {
    const y = base + G + F;
    m.paint(WOOD2).ebox(e, 0, e.len, y - 0.22, y, 0, g);
    guard(k, e, g, e.len - g, y, g);
    if (k.lod === 0) { m.paint(WOOD); for (let s = g; s < e.len - g - 1; s += 4) m.ebox(e, s, s + 0.14, base + G, base + H, g - 0.14, g, 3); }
  }
  const y = base + G;
  m.paint(DECK).box(x0 + 2.8, y - 0.3, (z0 + z1) / 2, 5.6, 0.3, z1 - z0, 1, 0, 0);
  guard(k, ring[3], 0, ring[3].len, y, 5.6);
  m.paint(WOOD);
  for (const z of [z0 + 3, z1 - 3]) m.box(x0 + 5.4, k.groundY(x0 + 5.4, z) - 0.2, z, 0.2, y - k.groundY(x0 + 5.4, z), 0.2, 1, 0, 3);
}

function beam(k: MassSite, base: number) {
  const m = k.m, lo = base + CLR, hi = base + G + 0.12;
  m.paint(BEAM);
  for (const f of ['N', 'E', 'S', 'W'] as Face[]) {
    const e = EDGES[f];
    if (k.lod === 2) front(m, e, 0, e.len, lo, hi, 0.04); else m.ebox(e, 0, e.len, lo, hi, -0.6, 0.05, 2);
  }
  if (k.lod < 2) for (const [f, c0, c1, d] of BUMPS) { const [a, b] = span(f, c0, c1); m.ebox(EDGES[f], a - 0.04, b + 0.04, lo, hi, 0, d + 0.04); }
}

function posts(k: MassSite, base: number) {
  const m = k.m;
  m.paint(sf(0xb3ada0, SURF.concrete));
  for (const [x, z] of POSTS) {
    const g = Math.min(base, k.groundY(x, z)) - 0.3, h = base + CLR;
    if (k.lod < 2) { m.box(x, g, z, 0.3, h - g, 0.3, 1, 0, 3); continue; }
    const dx = x < (X0 + X1) / 2 ? -1 : 1, dz = z < (Z0 + Z1) / 2 ? -1 : 1;
    q4(m, [[x - 0.15, g, z], [x + 0.15, g, z], [x + 0.15, h, z], [x - 0.15, h, z]], [0, 0, dz]);
    q4(m, [[x, g, z - 0.15], [x, g, z + 0.15], [x, h, z + 0.15], [x, h, z - 0.15]], [dx, 0, 0]);
  }
}

function paving(k: MassSite, base: number) {
  const m = k.m, step = k.lod === 0 ? 4 : k.lod === 1 ? 9 : 40;
  const P = (x: number, z: number): P3 => [x, k.groundY(x, z) + 0.07, z];
  const pad = (x0: number, z0: number, x1: number, z1: number) => {
    const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const a = x0 + ((x1 - x0) * i) / nx, b = x0 + ((x1 - x0) * (i + 1)) / nx, c = z0 + ((z1 - z0) * j) / nz, d = z0 + ((z1 - z0) * (j + 1)) / nz;
      q4(m, [P(a, c), P(b, c), P(b, d), P(a, d)], [0, 1, 0]);
    }
  };
  m.paint(sf(0x77756f, SURF.concrete));
  pad(X0 - 0.3, Z0 - 0.3, X1 + 0.3, Z0 + DEP); pad(X0 - 0.3, Z1 - DEP, X1 + 0.3, Z1 + 0.3);
  pad(X0 - 0.3, Z0 + DEP, X0 + DEP, Z1 - DEP); pad(X1 - DEP, Z0 + DEP, X1 + 0.3, Z1 - DEP);
  pad(X0 + D, Z0 + D, X1 - D, Z1 - D);
  if (k.lod === 2) {
    m.paint(sf(0x77746e, SURF.concrete));
    const y = base + G, R = (x0: number, z0: number, x1: number, z1: number) => q4(m, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, -1, 0]);
    R(X0, Z0, X1, Z0 + DEP); R(X0, Z1 - DEP, X1, Z1); R(X0, Z0 + DEP, X0 + DEP, Z1 - DEP); R(X1 - DEP, Z0 + DEP, X1, Z1 - DEP);
  }
}

export default {
  id: 'overture:639_-448',
  style(st) { st.bands = false; st.trim = SIDING; st.cornice = 0; st.parapet = 0; },
  draw(k: MassSite) {
    if (k.mass.part !== 0) return;
    const base = k.model.base;
    posts(k, base);
    paving(k, base);
    roof(k, base);
    beam(k, base);
    for (const [f, c, w, d, o] of BAYS) bay(k, base, f, c, w, d, o);
    court(k, base);
  },
  collide(k: MassSite) { if (k.mass.part === 0) posts(k, k.model.base); },
} satisfies Site;
