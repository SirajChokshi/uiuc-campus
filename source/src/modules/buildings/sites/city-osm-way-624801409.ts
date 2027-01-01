import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf } from './_api.ts';

const sf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const CONC = sf(0xb4afa6, SURF.concrete);

interface Porch {
  a: number; b: number;
    d: number;
    deck: number;
    clear: number;
  posts: number[]; pw?: number;
  wood: number; rail?: number; beam?: number; rim?: number; fascia?: number; soffit?: number;
  skirt: Surf; battens?: number; rimH?: number;
  tread: number; riser?: number; cheek?: Surf; stairRail?: number; iron?: boolean;
    st: number; sw: number;
    pad?: number;
  roof: 'hip' | 'under' | 'none' | 'hood'; rise?: number; oh?: number; beamH?: number;
  gable?: { a: number; b: number; rise: number; face: Surf };
    open?: 'l' | 'r';
  side?: number;
    offL?: boolean;
    mull?: number;
    pipes?: [number, number][];
    vents?: [number, number, number, number][];
    walk?: number;
    run?: number;
    solid?: boolean;
    beds?: [number, number, number, number, number][];
    spouts?: [number, number, number][];
    casing?: number;
    tails?: number;
    dormerRise?: number;
    returns?: [number, number, number, number][];
  fences?: [number, number, number, number, number][];
    fasciaH?: number;
    sloped?: boolean;
    frontTails?: boolean;
    railW?: number; gap?: number;
    padW?: number; padD?: number;
    slats?: number;
    walkW?: number;
    hedges?: [number, number, number, number, number][];
    tufts?: [number, number, number, number][];
    leafy?: [number, number, number, number, number][];
    heavy?: boolean;
    bays?: number[];
    grass?: [number, number, number, number][];
    shrubs?: [number, number, number, number][];
    wrap?: [number, number];
    boards?: [number, number, number, number, number, number, number][];
    trim?: [number, number, number, number, number, number, number][];
    lite?: 'strip' | 'grid';
    cross?: [number, number, number, number, number, number];
    sidelights?: boolean;
    stacks?: [number, number, number, number][];
}

class Pen {
  m: MeshBuf; e: Edge; lod: number; fine: boolean;
  constructor(k: MassSite, e: Edge) { this.m = k.m; this.e = e; this.lod = k.lod; this.fine = k.fine && k.lod === 0; }
  p(s: number, y: number, o: number): P3 { return at(this.e, s, y, o); }
  use(s: Surf) { this.m.paint(s); return this; }
  f(s0: number, s1: number, y0: number, y1: number, o: number, k = 1) {
    this.m.faceTo([this.p(s0, y0, o), this.p(s1, y0, o), this.p(s1, y1, o), this.p(s0, y1, o)], this.e.nx * k, 0, this.e.nz * k);
  }
  c(s: number, o0: number, o1: number, y0: number, y1: number, k: number) {
    this.m.faceTo([this.p(s, y0, o0), this.p(s, y0, o1), this.p(s, y1, o1), this.p(s, y1, o0)], this.e.tx * k, 0, this.e.tz * k);
  }
  h(s0: number, s1: number, o0: number, o1: number, y: number, k = 1) {
    this.m.faceTo([this.p(s0, y, o0), this.p(s1, y, o0), this.p(s1, y, o1), this.p(s0, y, o1)], 0, k, 0);
  }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, mask = 7) {
    this.f(s0, s1, y0, y1, o1); this.c(s0, o0, o1, y0, y1, -1); this.c(s1, o0, o1, y0, y1, 1);
    if (!(mask & 1)) this.h(s0, s1, o0, o1, y0, -1);
    if (!(mask & 2)) this.h(s0, s1, o0, o1, y1);
    if (!(mask & 4)) this.f(s0, s1, y0, y1, o0, -1);
  }
  strip(s0: number, o0: number, s1: number, o1: number, y0: number, y1: number, dy = 0) {
    const q = [this.p(s0, y0, o0), this.p(s1, y0 + dy, o1), this.p(s1, y1 + dy, o1), this.p(s0, y1, o0)];
    this.m.face(q); this.m.face(q.reverse());
  }
  bar(s0: number, o0: number, s1: number, o1: number, y0: number, y1: number, w: number) {
    const hw = w / 2;
    if (this.lod) { this.strip(s0, o0, s1, o1, y0, y1); return; }
    if (Math.abs(o1 - o0) < 1e-3) this.box(Math.min(s0, s1), Math.max(s0, s1), y0, y1, o0 - hw, o0 + hw, 0);
    else this.box(s0 - hw, s0 + hw, y0, y1, Math.min(o0, o1), Math.max(o0, o1), 0);
  }
}

function railing(P: Pen, s0: number, o0: number, s1: number, o1: number, y: number, col: Surf) {
  const len = Math.hypot(s1 - s0, o1 - o0);
  if (len < 0.3) return;
  P.use(col);
  P.bar(s0, o0, s1, o1, y + 0.86, y + 0.93, 0.14);
  P.bar(s0, o0, s1, o1, y + 0.08, y + 0.14, 0.08);
  const gap = P.fine ? 0.17 : P.lod ? 0.6 : 0.35, n = Math.max(1, Math.round(len / gap));
  const ds = (s1 - s0) / len, dd = (o1 - o0) / len;
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * len, s = s0 + ds * t, o = o0 + dd * t, w = P.lod ? 0.05 : 0.025;
    if (P.fine) { P.box(s - w, s + w, y + 0.14, y + 0.86, o - w, o + w, 3); }
    else P.strip(s - ds * w, o - dd * w, s + ds * w, o + dd * w, y + 0.14, y + 0.86);
  }
}

function flight(P: Pen, map: (u: number, v: number) => [number, number], w: number, top: number, foot: number, Q: Porch, ground: number) {
  const rise = top - foot, n = Math.max(2, Math.round(rise / 0.18)), r = rise / n, t = Q.run ?? 0.29, run = (n - 1) * t;
  const pt = (u: number, y: number, v: number) => { const [s, o] = map(u, v); return P.p(s, y, o); };
  const dir = (u: number, v: number): [number, number] => { const [s0, o0] = map(0, 0), [s1, o1] = map(u, v); return [P.e.tx * (s1 - s0) + P.e.nx * (o1 - o0), P.e.tz * (s1 - s0) + P.e.nz * (o1 - o0)]; };
  const [vx, vz] = dir(0, 1), [ux, uz] = dir(1, 0), hw = w / 2, m = P.m;
  const tread = sf(Q.tread, SURF.wood), riser = sf(Q.riser ?? shade(Q.tread, 0.85)), cheek = Q.cheek ?? sf(Q.wood);
  const low = ground - 0.6;
  if (P.lod) {
    P.use(tread); m.faceTo([pt(-hw, top, 0), pt(hw, top, 0), pt(hw, foot + r * 0.5, run), pt(-hw, foot + r * 0.5, run)], vx, 1, vz);
    if (P.lod < 2) { P.use(riser); m.faceTo([pt(-hw, low, run), pt(hw, low, run), pt(hw, foot + r * 0.5, run), pt(-hw, foot + r * 0.5, run)], vx, 0, vz); }
  } else for (let i = 0; i < n; i++) {
    const y = top - i * r, v = i * t;
    P.use(riser); m.faceTo([pt(-hw, i === n - 1 ? low : y - r, v + 0.005), pt(hw, i === n - 1 ? low : y - r, v + 0.005), pt(hw, y, v + 0.005), pt(-hw, y, v + 0.005)], vx, 0, vz);
    if (i) {
      P.use(tread); m.faceTo([pt(-hw, y, v - t), pt(hw, y, v - t), pt(hw, y, v + 0.03), pt(-hw, y, v + 0.03)], 0, 1, 0);
      m.faceTo([pt(-hw, y - 0.04, v + 0.03), pt(hw, y - 0.04, v + 0.03), pt(hw, y, v + 0.03), pt(-hw, y, v + 0.03)], vx, 0, vz);
    }
  }
  for (const k of [-1, 1]) {
    const u = k * hw;
    P.use(cheek);
    m.faceTo([pt(u, low, 0), pt(u, low, run), pt(u, foot + r, run), pt(u, top, 0)], ux * k, 0, uz * k);
    if (P.lod === 2) continue;
    const rc = sf(Q.stairRail ?? Q.rail ?? Q.wood, Q.iron ? SURF.metal : SURF.plain), uu = k * (hw + (Q.iron ? -0.08 : 0.06));
    P.use(rc);
    const y0 = top + 0.9, y1 = foot + r + 0.9;
    if (P.lod) { const dp = Q.heavy ? 0.6 : 0.1; const q = [pt(uu, y0 - dp, 0), pt(uu, y1 - dp, run), pt(uu, y1, run), pt(uu, y0, 0)]; m.face(q); m.face(q.reverse()); continue; }
    m.beam(pt(uu, y0, 0), pt(uu, y1, run), Q.railW ?? (Q.iron ? 0.045 : Q.solid ? 0.16 : 0.1));
    if (Q.heavy) {
      m.beam(pt(uu, y0 - 0.06, 0), pt(uu, y1 - 0.06, run), 0.2);
      m.beam(pt(uu, y0 - 0.74, 0), pt(uu, y1 - 0.74, run), 0.14);
      m.beam(pt(uu, top - 0.1, 0), pt(uu, foot + r - 0.1, run), 0.24);
      const [s, o] = map(uu, run); P.box(s - 0.11, s + 0.11, low, y1 + 0.12, o - 0.11, o + 0.11, 1);
      const [s2, o2] = map(uu, 0); P.box(s2 - 0.1, s2 + 0.1, top, y0 + 0.12, o2 - 0.1, o2 + 0.1, 1);
      const nb = Math.max(3, Math.round(run / (P.fine ? 0.15 : 0.3))), bw = (run / nb) * 0.36;
      for (let i = 0; i < nb; i++) {
        const v = ((i + 0.5) / nb) * run, yy = y0 + (y1 - y0) * ((i + 0.5) / nb);
        for (const j of [-1, 1]) m.faceTo([pt(uu + j * 0.025, yy - 0.74, v - bw), pt(uu + j * 0.025, yy - 0.74, v + bw), pt(uu + j * 0.025, yy, v + bw), pt(uu + j * 0.025, yy, v - bw)], ux * j, 0, uz * j);
      }
      continue;
    }
    if (Q.solid) {
      for (const j of [-1, 1]) m.faceTo([pt(uu + j * 0.05, top - 0.2, 0), pt(uu + j * 0.05, foot + r - 0.2, run), pt(uu + j * 0.05, y1, run), pt(uu + j * 0.05, y0, 0)], ux * j, 0, uz * j);
      const [s, o] = map(uu, run); P.box(s - 0.1, s + 0.1, low, y1 + 0.1, o - 0.1, o + 0.1, 1);
      continue;
    }
    m.beam(pt(uu, y0 - 0.72, 0), pt(uu, y1 - 0.72, run), Q.iron ? 0.03 : 0.06);
    if (!Q.iron) {
      m.beam(pt(uu, top - 0.1, 0), pt(uu, foot + r - 0.1, run), 0.26); m.beam(pt(uu, top - 0.22, 0), pt(uu, foot + r - 0.22, run), 0.2); { const [s2, o2] = map(uu, 0.05); P.box(s2 - 0.09, s2 + 0.09, top, y0 + 0.15, o2 - 0.09, o2 + 0.09, 1); }
      const [s, o] = map(uu, run), nw = 0.1; P.box(s - nw, s + nw, foot + r - 0.3, y1 + 0.12, o - nw, o + nw, 0);
    } else { m.beam(pt(uu, foot + r, run - 0.05), pt(uu, y1, run - 0.05), 0.04); m.beam(pt(uu, top, 0.05), pt(uu, y0, 0.05), 0.04); }
    const nb = Math.max(2, Math.round(run / (P.fine ? (Q.gap ?? (Q.iron ? 0.2 : 0.16)) : 0.4)));
    for (let i = 1; i < nb; i++) {
      const v = (i / nb) * run, yy = y0 + (y1 - y0) * (i / nb), [s, o] = map(uu, v), bw = Q.iron ? 0.012 : 0.022;
      if (P.fine) P.box(s - bw, s + bw, yy - 0.72, yy, o - bw, o + bw, 3);
      else { const q = [pt(uu, yy - 0.72, v - bw), pt(uu, yy - 0.72, v + bw), pt(uu, yy, v + bw), pt(uu, yy, v - bw)]; m.face(q); m.face(q.reverse()); }
    }
  }
  return run;
}

const runOf = (rise: number, t = 0.29) => (Math.max(2, Math.round(rise / 0.18)) - 1) * t;

function groundAt(k: MassSite, e: Edge, s: number, o: number) { const [x, z] = pt2(e, s, o); return k.groundY(x, z); }

function layout(k: MassSite, e: Edge, Q: Porch) {
  const y = k.model.base + Q.deck, g = groundAt(k, e, Q.st, Q.d + 1.5), pad = Q.pad ?? 0, foot = g + pad * 0.15;
  return { y, g, foot, cy: y + Q.clear, run: runOf(y - foot, Q.run) };
}

function roofAt(k: MassSite, e: Edge, s: number, o: number) {
  const [x, z] = pt2(e, s, o);
  let y = -1e9;
  k.model.detail!.forEach((d, i) => { const b = k.model.masses[i].box; if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) y = Math.max(y, d.roof.heightAt(x, z)); });
  return y > -1e8 ? y : k.detail.roof.heightAt(x, z);
}

function holes(k: MassSite, e: Edge, o: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const d of k.model.detail!) for (const w of d.walls) {
    if (w.e.nx * e.nx + w.e.nz * e.nz < 0.95) continue;
    const dx = w.e.a[0] - e.a[0], dz = w.e.a[1] - e.a[1];
    if (Math.abs(dx * e.nx + dz * e.nz - o) > 0.2) continue;
    const sh = dx * e.tx + dz * e.tz;
    for (const p of w.fit?.panels ?? []) if (p.win) { const c = sh + p.a + p.bw / 2, y0 = p.base + p.win.sill; out.push([c - p.win.w / 2, c + p.win.w / 2, y0, y0 + p.win.h]); }
  }
  return out;
}

function bush(k: MassSite, P: Pen, s: number, o: number, rs: number, ro: number, h: number, i: number) {
  const g = groundAt(k, P.e, s, o), m = k.m, n = k.lod ? 5 : 7, hh = h * (0.93 + ((i * 7) % 5) * 0.035);
  const ring = (f: number, t: number, j: number): P3 => { const a = ((j % n) / n) * Math.PI * 2 + i, w = 1 + (((j % n) * 5 + i * 3) % 4) * 0.05; return P.p(s + Math.cos(a) * rs * f * w, g + hh * t, o + Math.sin(a) * ro * f * w); };
  const lv: [number, number][] = k.lod ? [[0.9, -0.05], [1, 0.7]] : [[0.8, -0.05], [1, 0.35], [0.95, 0.72], [0.6, 0.95]];
  const c = P.p(s, g + hh, o), mid = P.p(s, g + hh * 0.4, o);
  m.paint(sf(i % 2 ? 0x4a6a2c : 0x55752f, SURF.foliage));
  for (let j = 0; j < n; j++) {
    for (let l = 0; l < lv.length - 1; l++) {
      const q = [ring(lv[l][0], lv[l][1], j), ring(lv[l][0], lv[l][1], j + 1), ring(lv[l + 1][0], lv[l + 1][1], j + 1), ring(lv[l + 1][0], lv[l + 1][1], j)];
      m.faceTo(q, q[0][0] - mid[0], q[2][1] - mid[1], q[0][2] - mid[2]);
    }
    const [f, t] = lv[lv.length - 1];
    m.faceTo([ring(f, t, j), ring(f, t, j + 1), c], 0, 1, 0);
  }
}

function tuft(k: MassSite, P: Pen, s: number, o: number, r: number, h: number, i: number) {
  const g = groundAt(k, P.e, s, o) - 0.05, n = k.lod ? 2 : 5;
  for (let j = 0; j < n; j++) {
    const a = i * 1.7 + (j / n) * Math.PI, ds = Math.cos(a) * r, dd = Math.sin(a) * r, hh = h * (0.75 + ((i + j * 3) % 4) * 0.1), ls = -Math.sin(a) * r * 0.35, ld = Math.cos(a) * r * 0.35;
    P.use(sf([0x4c6b2e, 0x5d7a34, 0x3f5c2a][(i + j) % 3], SURF.foliage));
    const q = [P.p(s - ds * 0.6, g, o - dd * 0.6), P.p(s + ds * 0.6, g, o + dd * 0.6), P.p(s + ds + ls, g + hh * 0.6, o + dd + ld), P.p(s + ls * 1.3 + ds * 0.3, g + hh, o + ld * 1.3 + dd * 0.3), P.p(s - ds * 0.5 + ls, g + hh * 0.85, o - dd * 0.5 + ld), P.p(s - ds, g + hh * 0.5, o - dd)];
    k.m.face(q); k.m.face(q.reverse());
  }
}

const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function lump(m: MeshBuf, cx: number, cy: number, cz: number, r: number, ry: number, n: number, rings: number, seed: number, c: number) {
  m.paint(sf(c, SURF.foliage));
  const v0 = m.nv;
  for (let l = 0; l <= rings; l++) for (let j = 0; j < n; j++) {
    const t = -0.7 + ((Math.PI / 2 + 0.7) * l) / rings, a = ((j + (l % 2) * 0.5) / n) * 6.2832 + seed, w = l === rings ? 1 : 0.82 + rnd(seed * 31 + l * 11 + j) * 0.36;
    const dx = Math.cos(t) * Math.cos(a), dy = Math.sin(t), dz = Math.cos(t) * Math.sin(a);
    m.v(cx + dx * r * w, cy + dy * ry * w, cz + dz * r * w, dx, dy + 0.25, dz, (cx + dx * r) * 2 + dz, (cy + dy * ry) * 2 + dz);
  }
  for (let l = 0; l < rings; l++) for (let j = 0; j < n; j++) {
    const a = v0 + l * n + j, b = v0 + l * n + ((j + 1) % n);
    m.q(a, a + n, b + n, b);
  }
}

function leafy(k: MassSite, P: Pen, s: number, o: number, r: number, h: number, fl: number, i: number) {
  const m = k.m, [cx, cz] = pt2(P.e, s, o), g = k.groundY(cx, cz);
  const greens = [0x3f5a26, 0x48642a, 0x3a5224, 0x4f6a2e];
  if (k.lod) { lump(m, cx, g + h * 0.4, cz, r * 0.95, h * 0.6, 6, 2, i, greens[i % 4]); return; }
  lump(m, cx, g + h * 0.5, cz, r * 0.68, h * 0.52, 7, 3, i, greens[i % 4]);
  const nl = P.fine ? 4 : 3;
  for (let j = 0; j < nl; j++) {
    const a = i * 1.3 + (j / nl) * 6.2832, f = 0.45 + rnd(i * 7 + j) * 0.15;
    lump(m, cx + Math.cos(a) * r * 0.5, g + h * 0.3, cz + Math.sin(a) * r * 0.5, r * f, h * (0.34 + rnd(i + j * 3) * 0.12), 6, 2, i * 5 + j, greens[(i + j + 1) % 4]);
  }
  if (!fl) return;
  for (let j = 0; j < (P.fine ? 14 : 7); j++) {
    const q = i * 97 + j * 7, a = j * 2.4 + i, t = 0.15 + 1.2 * rnd(q), dx = Math.cos(t) * Math.cos(a), dy = Math.sin(t), dz = Math.cos(t) * Math.sin(a);
    const x = cx + dx * r * 0.8, y = g + h * 0.45 + dy * h * 0.6, z = cz + dz * r * 0.8, L = 0.07;
    m.paint(sf(shade(fl, 0.85 + rnd(q + 5) * 0.3)));
    m.faceTo([[x + dz * L, y, z - dx * L], [x, y - L, z], [x - dz * L, y, z + dx * L], [x - dx * L * 0.5, y + L, z - dz * L * 0.5]], dx, dy, dz);
  }
}

function grass(k: MassSite, P: Pen, s: number, o: number, r: number, h: number, i: number) {
  const m = k.m, [x, z] = pt2(P.e, s, o), g = k.groundY(x, z) - 0.05;
  if (k.lod) { lump(m, x, g + h * 0.2, z, r * 0.8, h * 0.7, 5, 2, i, 0x3c5626); return; }
  lump(m, x, g + 0.02, z, r * 0.6, h * 0.42, 6, 2, i, 0x344c22);
  const n = P.fine ? 40 : 16;
  for (let j = 0; j < n; j++) {
    const q = i * 131 + j * 3, a = j * 2.4 + i, dx = Math.cos(a), dz = Math.sin(a), inner = j % 3 === 0;
    const L = r * (inner ? 0.25 + rnd(q) * 0.3 : 0.6 + rnd(q) * 0.55), H = h * (inner ? 0.9 + rnd(q + 1) * 0.25 : 0.55 + rnd(q + 1) * 0.4), w = (P.fine ? 0.05 : 0.08) * (0.8 + rnd(q + 2) * 0.5);
    m.paint(sf([0x4a6a2c, 0x5a7a34, 0x41602a, 0x64803a][j % 4], SURF.foliage));
    const V = (t: number, y: number, side: number) => m.v(x + dx * L * t - dz * side, g + H * y, z + dz * L * t + dx * side, dx * 0.5, 0.85, dz * 0.5, side + j, y);
    const v0 = V(0.15, 0, -w); V(0.15, 0, w); V(0.5, 0.85, -w); V(0.5, 0.85, w); V(1, inner ? 1 : 0.7, 0);
    m.q(v0, v0 + 1, v0 + 3, v0 + 2); m.q(v0, v0 + 2, v0 + 3, v0 + 1); m.tri(v0 + 2, v0 + 3, v0 + 4); m.tri(v0 + 2, v0 + 4, v0 + 3);
  }
}

function crossGable(k: MassSite, P: Pen, Q: Porch) {
  const [a, b, h, rise, back, pr] = Q.cross!, e = P.e, m = k.m, st = k.model.detail![0].style, y = k.model.base + h, c = (a + b) / 2, top = y + rise;
  const fas = sf(Q.fascia ?? 0xe8e6e0), oh = 0.4, sl = rise / ((b - a) / 2);
  P.use(st.wall); m.faceTo([P.p(a, y - 0.02, pr), P.p(b, y - 0.02, pr), P.p(c, top, pr)], e.nx, 0, e.nz);
  if (pr > 0.05) { P.c(a, -0.5, pr, y - 0.3, y, -1); P.c(b, -0.5, pr, y - 0.3, y, 1); }
  const fo = pr + 0.4;
  for (const [s0, kk] of [[a - oh, -1], [b + oh, 1]] as [number, number][]) {
    const y0 = y - oh * sl + 0.08, y1 = top + 0.1;
    P.use(st.roof); m.faceTo([P.p(s0, y0, fo), P.p(c, y1, fo), P.p(c, y1, -back), P.p(s0, y0, -back)], e.tx * kk, 1, e.tz * kk);
    if (k.lod === 2) continue;
    P.use(fas);
    m.faceTo([P.p(s0, y0, fo), P.p(c, y1, fo), P.p(c, y1 - 0.22, fo), P.p(s0, y0 - 0.22, fo)], e.nx, 0, e.nz);
    m.faceTo([P.p(s0, y0 - 0.22, fo), P.p(c, y1 - 0.22, fo), P.p(c, y1 - 0.22, -1), P.p(s0, y0 - 0.22, -1)], 0, -1, 0);
    P.c(s0, -1, fo, y0 - 0.22, y0, kk);
    if (P.fine && Q.tails !== undefined) {
      P.use(sf(Q.tails));
      for (let t = 0.2; t < 0.92; t += 0.11) { const ss = s0 + (c - s0) * t, yy = y0 - 0.26 + (y1 - y0) * t; P.box(ss - 0.03, ss + 0.03, yy - 0.07, yy, pr, fo - 0.02, 6); }
      P.use(fas);
    }
    P.box(Math.min(s0, s0 - kk * 1.0), Math.max(s0, s0 - kk * 1.0), y0 - 0.3, y0 - 0.05, pr - 0.5, fo + 0.02, 4);
  }
  if (k.lod < 2) {
    const w = 0.3, y0 = y + 0.55, y1 = y0 + 0.8;
    P.use(fas).f(c - w - 0.1, c + w + 0.1, y0 - 0.1, y1 + 0.1, pr + 0.03);
    k.pane(e, c - w, c + w, y0, y1, pr + 0.05, { ...st.win, frame: 0xf0eee8 }, MODE.punched);
  }
}

function porch(k: MassSite, o: Door, Q: Porch) {
  const e = o.wall.e, P = new Pen(k, e), m = k.m, st = k.model.detail!.reduce((p, d) => (d.roof.top > p.roof.top ? d : p)).style;
  const { y, g, foot, cy, run } = layout(k, e, Q), low = Math.min(g, o.ground) - 1;
  const wood = sf(Q.wood), rail = sf(Q.rail ?? Q.wood), rim = sf(Q.rim ?? Q.wood), rimH = Q.rimH ?? 0.25;
  const { a, b, d } = Q, pw = (Q.pw ?? 0.22) / 2, po = d - pw - 0.04;

  if (k.lod === 2) P.use(Q.skirt).box(a, b, low, y, 0, d, 5);
  else {
    P.use(Q.skirt).box(a + 0.04, b - 0.04, low, y - rimH, 0, d - 0.04, 7);
    P.use(rim).box(a, b, y - rimH, y, 0, d, 6);
    P.use(sf(shade(Q.tread, 0.95), SURF.wood)).h(a, b, 0, d, y);
  }
  if (Q.battens !== undefined && Q.slats && k.lod < 2) {
    P.use(sf(Q.battens));
    const gap = Q.slats * (k.lod ? 3 : 1), w = gap * (k.lod ? 0.1 : 0.14);
    for (let s = a + gap / 2; s < b - 0.05; s += gap) { if (Math.abs(s - Q.st) < Q.sw / 2) continue; P.f(s - w, s + w, low, y - rimH, d - 0.025); }
    if (!k.lod) for (let oo = gap / 2; oo < d - 0.05; oo += gap) { P.c(a + 0.025, oo - w, oo + w, low, y - rimH, -1); P.c(b - 0.025, oo - w, oo + w, low, y - rimH, 1); }
  } else if (Q.battens !== undefined && k.lod === 0) {
    P.use(sf(Q.battens));
    const n = Math.max(2, Math.round((b - a) / 1.6));
    for (const s of Q.bays ?? Array.from({ length: n + 1 }, (_, i) => a + 0.1 + ((b - a - 0.2) * i) / n)) P.box(s - 0.07, s + 0.07, low, y - rimH, d - 0.04, d, 7);
    for (const [s, kk] of [[a, -1], [b, 1]]) for (const oo of [d / 2]) P.box(kk < 0 ? s : s - 0.04, kk < 0 ? s + 0.04 : s, low, y - rimH, oo - 0.07, oo + 0.07, 3);
  }

  const hw = Q.sw / 2;
  if (Q.side) {
    const L = Q.side, o1 = d + L;
    if (k.lod === 2) P.use(Q.skirt).box(Q.st - hw, Q.st + hw, low, y, d, o1, 5);
    else {
      P.use(Q.skirt).box(Q.st - hw, Q.st + hw, low, y - rimH, d - 0.05, o1 - 0.04, 7);
      P.use(rim).box(Q.st - hw, Q.st + hw, y - rimH, y, d - 0.05, o1, 6);
      P.use(sf(shade(Q.tread, 0.95), SURF.wood)).h(Q.st - hw, Q.st + hw, d, o1, y);
    }
    if (Q.battens !== undefined && k.lod === 0) { P.use(sf(Q.battens)); for (const s of [Q.st - hw + 0.07, Q.st, Q.st + hw - 0.07]) P.box(s - 0.07, s + 0.07, low, y - rimH, o1 - 0.04, o1, 7); }
    flight(P, (u, v) => [Q.st + hw + v, d + L / 2 + u], L, y, foot, Q, g);
    if (k.lod < 2) { railing(P, Q.st - hw, o1 - 0.07, Q.st + hw, o1 - 0.07, y, rail); railing(P, Q.st - hw + 0.07, d, Q.st - hw + 0.07, o1 - 0.07, y, rail); }
    if (k.lod < 2) P.use(CONC).box(Q.st + hw + run - 0.1, Q.st + hw + run + 0.7, low, foot + 0.04, d - 0.1, o1 + 0.15, 1);
  } else if (Q.offL) {
    flight(P, (u, v) => [a - v, d / 2 + u], Q.sw, y, foot, Q, g);
    if (k.lod < 2) P.use(CONC).box(a - run - 1.2, a - run + 0.1, low, foot + 0.03, d / 2 - hw, d / 2 + hw, 1);
  } else {
    flight(P, (u, v) => [Q.st + u, d + v], Q.sw, y, foot, Q, g);
    const pad = Q.pad ?? 0;
    const xw = Q.padW ?? 0.35, pd = Q.padD ?? 1.1;
    if (pad && k.lod < 2) for (let i = 0; i < pad; i++) P.use(CONC).box(Q.st - hw - xw - i * 0.05, Q.st + hw + xw + i * 0.05, low, foot - i * 0.15, d + run - 0.2, d + run + pd * (i + 1), 5);
  }
  if (Q.wrap) {
    const [ww, wl] = Q.wrap, s0 = b - ww;
    if (k.lod === 2) P.use(Q.skirt).box(s0, b, low, y, -wl, 0, 1);
    else {
      P.use(Q.skirt).box(s0, b - 0.04, low, y - rimH, -wl, 0.01, 7);
      P.use(rim).box(s0, b, y - rimH, y, -wl, 0.01, 6);
      P.use(sf(shade(Q.tread, 0.95), SURF.wood)).h(s0, b, -wl, 0.01, y);
      railing(P, b - pw - 0.04, -wl, b - pw - 0.04, 0.02, y, rail);
    }
  }

  P.use(wood);
  for (const s of Q.posts) {
    if (k.lod === 2) { P.strip(s - pw, po, s + pw, po, y, cy); continue; }
    P.box(s - pw, s + pw, y, cy, po - pw, po + pw, 3);
    if (P.fine) {
      P.box(s - pw - 0.03, s + pw + 0.03, y, y + 0.2, po - pw - 0.03, po + pw + 0.03, 1);
      const cap = Q.roof === 'hip' ? cy - (Q.beamH ?? 0.28) : cy;
      P.box(s - pw - 0.03, s + pw + 0.03, cap - 0.1, cap, po - pw - 0.03, po + pw + 0.03, 2);
    }
  }
  if (Q.offL && k.lod < 2) {
    for (const s of [a + 0.1, b - 0.1]) P.box(s - 0.07, s + 0.07, y, y + 1.0, d - 0.17, d - 0.03, 1);
    railing(P, a + 0.1, d - 0.1, b - 0.1, d - 0.1, y, rail);
    railing(P, b - 0.1, 0.02, b - 0.1, d - 0.1, y, rail);
  } else if (!Q.posts.length && k.lod < 2) for (const s of [a + pw + 0.04, b - pw - 0.04, Q.st - hw - 0.06, Q.st + hw + 0.06]) P.box(s - 0.06, s + 0.06, y, y + 1.0, po - 0.06, po + 0.06, 1);
  if (k.lod < 2 && !Q.offL) {
    railing(P, a + pw, po, Q.st - hw, po, y, rail);
    railing(P, Q.st + hw, po, b - pw, po, y, rail);
    if (Q.open !== 'l') railing(P, a + pw + 0.04, 0.02, a + pw + 0.04, po, y, rail);
    if (Q.open !== 'r') railing(P, b - pw - 0.04, 0.02, b - pw - 0.04, po, y, rail);
  }

  if (Q.roof === 'under') P.use(sf(Q.soffit ?? 0xe6e3dc)).h(a, b, 0, d, cy - 0.01, -1);
  if (Q.roof === 'hip') {
    const bh = Q.beamH ?? 0.28, oh = Q.oh ?? 0.45, rise = Q.rise ?? 0.6, beam = sf(Q.beam ?? Q.wood), fas = sf(Q.fascia ?? 0xe8e6e0);
    if (k.lod < 2) P.use(beam).box(a, b, cy - bh, cy, po - pw, po + pw, 2);
    if (k.lod < 2) { P.box(a + 0.04, a + 0.04 + 2 * pw, cy - bh, cy, 0, po - pw, 6); P.box(b - 0.04 - 2 * pw, b - 0.04, cy - bh, cy, 0, po - pw, 6); }
    const A = a - oh, B = b + oh, D = d + oh, fy = k.lod === 2 ? cy : cy + (Q.fasciaH ?? 0.2);
    const sof = sf(Q.soffit ?? 0xe6e3dc);
    if (Q.sloped && k.lod < 2) {
      const ey = cy - (rise * (D - po)) / D, th = Q.fasciaH ?? 0.12;
      P.use(sof).h(a, b, 0, po, cy, -1);
      m.faceTo([P.p(a, cy, po), P.p(b, cy, po), P.p(B, ey, D), P.p(A, ey, D)], 0, -1, 0);
      m.faceTo([P.p(a, cy, 0), P.p(a, cy, po), P.p(A, ey, D), P.p(A, ey, 0)], 0, -1, 0);
      m.faceTo([P.p(b, cy, 0), P.p(b, cy, po), P.p(B, ey, D), P.p(B, ey, 0)], 0, -1, 0);
      P.use(fas).box(A, B, ey, ey + th, 0, D, 7);
      if (k.lod === 0 && Q.tails !== undefined && !Q.heavy) {
        P.use(sf(Q.tails));
        const step = P.fine ? 0.4 : 0.8;
        for (let s = a + 0.2; s < b - 0.1; s += step) m.beam(P.p(s, cy - 0.03, po + pw), P.p(s, ey - 0.02, D - 0.03), 0.06);
        for (let oo = 0.3; oo < po; oo += step) { m.beam(P.p(a, cy - 0.03, oo), P.p(A + 0.03, ey - 0.02, oo), 0.06); m.beam(P.p(b, cy - 0.03, oo), P.p(B - 0.03, ey - 0.02, oo), 0.06); }
      }
    } else {
      P.use(sof).h(A, B, 0, D, cy, -1);
      if (k.lod < 2) P.use(fas).box(A, B, cy, fy, 0, D, 7);
      if (k.lod === 0 && Q.tails !== undefined) { P.use(sf(Q.tails)); const g2 = P.fine ? 0.3 : 0.5; for (let s = A + 0.25; s < B - 0.2; s += g2) strip(m, P.p(s, cy - 0.015, po + pw), P.p(s, cy - 0.015, D - 0.02), e.tx, e.tz); for (let oo = 0.3; oo < po; oo += g2) { strip(m, P.p(a, cy - 0.015, oo), P.p(A + 0.02, cy - 0.015, oo), e.nx, e.nz); strip(m, P.p(b, cy - 0.015, oo), P.p(B - 0.02, cy - 0.015, oo), e.nx, e.nz); } }
    }
    const ry = Q.sloped && k.lod < 2 ? cy - (rise * (D - po)) / D + (Q.fasciaH ?? 0.12) : fy;
    const ins = Math.min(1.3, (B - A) / 4);
    P.use(st.roof);
    const ty = Q.sloped ? cy + 0.12 + (rise * po) / D : fy + rise;
    m.faceTo([P.p(A, ry, D), P.p(B, ry, D), P.p(B - ins, ty, 0), P.p(A + ins, ty, 0)], 0, 1, 0);
    m.faceTo([P.p(A, ry, D), P.p(A + ins, ty, 0), P.p(A, ry, 0)], 0, 1, 0);
    m.faceTo([P.p(B, ry, D), P.p(B - ins, ty, 0), P.p(B, ry, 0)], 0, 1, 0);
    if (Q.gable) {
      const G = Q.gable, c = (G.a + G.b) / 2, top = fy + G.rise, fo = d + 0.05;
      P.use(G.face); m.faceTo([P.p(G.a, fy, fo), P.p(G.b, fy, fo), P.p(c, top, fo)], e.nx, 0, e.nz);
      P.use(st.roof);
      m.faceTo([P.p(G.a - 0.3, fy - 0.15, D + 0.05), P.p(c, top + 0.1, D + 0.05), P.p(c, top + 0.1, 0), P.p(G.a - 0.3, fy - 0.15, 0)], -e.tx, 1, -e.tz);
      m.faceTo([P.p(G.b + 0.3, fy - 0.15, D + 0.05), P.p(c, top + 0.1, D + 0.05), P.p(c, top + 0.1, 0), P.p(G.b + 0.3, fy - 0.15, 0)], e.tx, 1, e.tz);
      if (k.lod < 2) {
        P.use(fas);
        for (const [s0, kk] of [[G.a - 0.3, -1], [G.b + 0.3, 1]] as [number, number][]) {
          m.faceTo([P.p(s0, fy - 0.15, D + 0.05), P.p(c, top + 0.1, D + 0.05), P.p(c, top - 0.12, D + 0.05), P.p(s0, fy - 0.37, D + 0.05)], e.nx, 0, e.nz);
          m.faceTo([P.p(s0, fy - 0.37, D + 0.05), P.p(c, top - 0.12, D + 0.05), P.p(c, top - 0.12, fo), P.p(s0, fy - 0.37, fo)], 0, -1, 0);
          P.box(Math.min(s0, s0 - kk * 0.9), Math.max(s0, s0 - kk * 0.9), fy - 0.37, fy - 0.12, fo, D + 0.06, 4);
          if (P.fine && Q.tails !== undefined) {
            P.use(sf(Q.tails));
            for (let t = 0.25; t < 0.95; t += 0.14) { const ss = s0 + (c - s0) * t, yy = fy - 0.37 + (top - 0.12 - fy + 0.37) * t - 0.05; P.box(ss - 0.03, ss + 0.03, yy - 0.08, yy, fo, D, 6); }
            P.use(fas);
          }
        }
      }
    }
  } else if (Q.roof === 'hood') {
    const A = a - 0.25, B = b + 0.25, D = d + 0.2, rise = Q.rise ?? 0.5, fas = sf(Q.fascia ?? 0x4a423c), th = 0.2;
    P.use(st.roof); m.faceTo([P.p(A, cy + th, D), P.p(B, cy + th, D), P.p(B, cy + th + rise, 0), P.p(A, cy + th + rise, 0)], 0, 1, 0);
    P.use(sf(Q.soffit ?? 0x5a5048)); m.faceTo([P.p(A, cy, D), P.p(B, cy, D), P.p(B, cy + rise, 0), P.p(A, cy + rise, 0)], 0, -1, 0);
    if (k.lod < 2) {
      P.use(fas).f(A, B, cy, cy + th, D);
      for (const [s, kk] of [[A, -1], [B, 1]]) m.faceTo([P.p(s, cy, D), P.p(s, cy + th, D), P.p(s, cy + th + rise, 0), P.p(s, cy + rise, 0)], e.tx * kk, 0, e.tz * kk);
      for (const s of [a + 0.1, b - 0.1]) {
        const yo = cy + (rise * (D - d + 0.2)) / D;
        m.beam(P.p(s, yo - 0.08, d - 0.2), P.p(s, cy + rise - 0.08, 0), 0.16);
        m.beam(P.p(s, cy - 1.0, 0.08), P.p(s, cy + rise - 0.08, 0.08), 0.16);
        m.beam(P.p(s, cy - 0.9, 0.08), P.p(s, yo + 0.05, d - 0.45), 0.16);
      }
    }
  } else if (Q.roof === 'under' && k.lod < 2) {
    P.use(sf(Q.fascia ?? 0xe8e6e0)).box(a - 0.03, b + 0.03, cy - 0.05, cy + 0.2, 0, d + 0.03, 7);
  }

  const slab = (s0: number, s1: number, o0: number, o1: number, lift: number) => {
    const n = Math.max(1, Math.ceil((o1 - o0) / 2.5)), q = (s: number, oo: number) => P.p(s, groundAt(k, e, s, oo) + lift, oo);
    for (let i = 0; i < n; i++) { const v0 = o0 + ((o1 - o0) * i) / n, v1 = o0 + ((o1 - o0) * (i + 1)) / n; m.faceTo([q(s0, v0), q(s1, v0), q(s1, v1), q(s0, v1)], 0, 1, 0); }
  };
  if (k.lod < 2) for (const [s0, s1, o0, o1, c] of Q.beds ?? []) { P.use(sf(c, SURF.gravel)); slab(s0, s1, o0, o1, 0.05); }
  if (Q.walk && k.lod < 2) {
    const v0 = d + run + (Q.padD ?? 1.1) * (Q.pad ?? 0) - 0.05, ww = Q.walkW ?? Math.min(0.9, Math.max(0.7, hw));
    if (Q.walk > v0 + 0.3) { P.use(sf(0xb0aba2, SURF.concrete)); slab(Q.st - ww, Q.st + ww, v0, Q.walk, 0.07); }
  }
  if (k.lod < 2) {
    for (const [s0, s1, o0, o1, h] of Q.hedges ?? []) {
      const n = Math.max(1, Math.round((s1 - s0) / 1.1));
      for (let i = 0; i < n; i++) bush(k, P, s0 + ((s1 - s0) * (i + 0.5)) / n, (o0 + o1) / 2, ((s1 - s0) / n) * 0.68, (o1 - o0) / 2, h, i);
    }
    (Q.leafy ?? []).forEach(([s, oo, r, h, fl], i) => leafy(k, P, s, oo, r, h, fl, i));
    (Q.grass ?? []).forEach(([s, oo, r, h], i) => grass(k, P, s, oo, r, h, i));
    (Q.tufts ?? []).forEach(([s, oo, r, h], i) => tuft(k, P, s, oo, r, h, i));
    (Q.shrubs ?? []).forEach(([s, oo, r, h], i) => bush(k, P, s, oo, r, r, h, i + 3));
  }
  if (k.lod < 2) for (const [s0, s1, y0, y1, o0, o1, c] of Q.trim ?? []) P.use(sf(c)).box(s0, s1, k.model.base + y0, k.model.base + y1, o0, o1, 4);
  if (k.lod === 0) for (const [s0, s1, y0, y1, oo, c, gap] of Q.boards ?? []) {
    P.use(sf(c));
    const n = Math.round((s1 - s0) / gap);
    for (let i = 0; i <= n; i++) {
      const s = s0 + 0.04 + ((s1 - s0 - 0.08) * i) / n;
      let spans: [number, number][] = [[k.model.base + y0, k.model.base + y1]];
      for (const [l, r, lo, hi] of holes(k, e, oo)) if (s > l - 0.16 && s < r + 0.16) spans = spans.flatMap(([u, v]): [number, number][] => [[u, Math.min(v, lo - 0.1)], [Math.max(u, hi + 0.14), v]]);
      for (const [u, v] of spans) if (v - u > 0.1) P.box(s - 0.035, s + 0.035, u, v, oo, oo + 0.025, 7);
    }
  }
  if (k.lod < 2) for (const [s, oo, w, h] of Q.stacks ?? []) {
    const yy = roofAt(k, e, s, oo);
    P.use(sf(0x7a4a3c, SURF.brick)).box(s - w / 2, s + w / 2, yy - 1, yy + h, oo - w / 2, oo + w / 2, 3);
    P.use(CONC).box(s - w / 2 - 0.05, s + w / 2 + 0.05, yy + h, yy + h + 0.1, oo - w / 2 - 0.05, oo + w / 2 + 0.05, 0);
  }
  if (Q.cross) crossGable(k, P, Q);
  if (k.lod === 0) {
    P.use(sf(0xe8e6e0));
    for (const [s, oo, h] of Q.spouts ?? []) { const gg = groundAt(k, e, s, oo + 0.3); P.box(s - 0.04, s + 0.04, gg + 0.15, k.model.base + h, oo, oo + 0.08, 7); P.box(s - 0.04, s + 0.04, gg + 0.08, gg + 0.16, oo, oo + 0.4, 5); }
  }
  if (k.lod < 2) for (const [s, dir, h, oo] of Q.returns ?? []) {
    const yy = k.model.base + h, s1 = s + dir * 0.75;
    P.use(sf(Q.fascia ?? 0xe8e6e0)).box(Math.min(s, s1), Math.max(s, s1), yy - 0.3, yy - 0.02, oo, oo + 0.45, 4);
  }
  if (k.lod < 2) for (const [s, oo] of Q.pipes ?? []) {
    const yy = roofAt(k, e, s, oo);
    const [x, z] = pt2(e, s, oo);
    P.use(sf(0x9a9a98, SURF.metal)); m.cyl(x, yy - 0.2, z, 0.05, 0.05, 0.5, 6);
  }
  if (Q.casing !== undefined && k.lod === 0) {
    P.use(sf(Q.casing));
    for (const q of k.doors) if (q.wall === o.wall) {
      const l = q.s - q.w / 2, r = q.s + q.w / 2, t = y + q.h;
      m.relief(e, l - 0.16, r + 0.16, t + 0.1, t + 0.16, 0.22);
      if (Q.sidelights) for (const s of [l - 0.5, r + 0.2]) {
        P.f(s - 0.06, s + 0.36, y + 0.7, t + 0.06, 0.04);
        P.use(sf(0x39444a, SURF.glass)).f(s, s + 0.3, y + 0.76, t, 0.06); P.use(sf(Q.casing));
      }
      if (Q.lite) {
        P.use(sf(0x39444a, SURF.glass));
        if (Q.lite === 'strip') P.f(q.s - 0.09, q.s + 0.09, y + 0.5, t - 0.25, 0.115);
        else {
          const gl = l + 0.18, gr = r - 0.18, g0 = y + 1.05, g1 = t - 0.2;
          P.f(gl, gr, g0, g1, 0.115); P.use(sf(q.color));
          for (const i of [1, 2]) { const ss = gl + ((gr - gl) * i) / 3, yy = g0 + ((g1 - g0) * i) / 3; P.f(ss - 0.02, ss + 0.02, g0, g1, 0.125); P.f(gl, gr, yy - 0.02, yy + 0.02, 0.13); }
        }
        P.use(sf(Q.casing));
      }
    }
  }
  if (k.lod < 2) for (const [s, h, r, oo] of Q.vents ?? []) {
    const yy = k.model.base + h, arc = (rr: number, off: number) => Array.from({ length: 9 }, (_, i) => P.p(s + rr * Math.cos((i / 8) * Math.PI), yy + rr * Math.sin((i / 8) * Math.PI), off));
    P.use(sf(0xeeece6)); m.faceTo(arc(r, oo + 0.06), e.nx, 0, e.nz);
    P.box(s - r - 0.03, s + r + 0.03, yy - 0.07, yy, oo, oo + 0.09, 4);
    P.use(sf(0x8e8a82, SURF.louver)); m.faceTo(arc(r - 0.1, oo + 0.08), e.nx, 0, e.nz);
    if (P.fine) { P.use(sf(0xc8c4bc)); for (let h2 = 0.1; h2 < r - 0.15; h2 += 0.1) { const w = Math.sqrt((r - 0.1) ** 2 - h2 ** 2); P.f(s - w, s + w, yy + h2, yy + h2 + 0.035, oo + 0.1); } }
  }

  for (const [s0, o0, s1, o1, c] of Q.fences ?? []) {
    if (k.lod === 2) break;
    const gg = groundAt(k, e, (s0 + s1) / 2, (o0 + o1) / 2), len = Math.hypot(s1 - s0, o1 - o0);
    P.use(sf(c, SURF.wood));
    if (P.fine) {
      const n = Math.round(len / 0.25);
      for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 0.8) / n; P.strip(s0 + (s1 - s0) * t0, o0 + (o1 - o0) * t0, s0 + (s1 - s0) * t1, o0 + (o1 - o0) * t1, gg - 0.3, gg + 1.8); }
      P.use(sf(shade(c, 0.8), SURF.wood)); for (const hh of [0.4, 1.5]) m.beam(P.p(s0, gg + hh, o0 - 0.04), P.p(s1, gg + hh, o1 - 0.04), 0.07);
    } else P.strip(s0, o0, s1, o1, gg - 0.3, gg + 1.8);
  }
}


function dress(k: MassSite, Q: Porch) {
  if (Q.mull !== undefined && k.lod < 2) for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    const n = p.src.muntins?.[0] ?? 1;
    if (!p.win || n < 2 || p.loft) continue;
    const P = new Pen(k, w.e), l = p.a + p.bw / 2 - p.win.w / 2, y0 = p.base + p.win.sill, hw = p.win.w / n > 0.8 ? 0.09 : 0.06;
    P.use(sf(Q.mull));
    for (let i = 1; i < n; i++) { const s = l + (p.win.w * i) / n; if (k.lod) P.f(s - hw, s + hw, y0, y0 + p.win.h, 0.04); else P.box(s - hw, s + hw, y0, y0 + p.win.h, -0.1, 0.04, 7); }
  }
  if (k.lod || !k.fine) return;
  const m = k.m;
  if (Q.casing !== undefined) for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.n !== 1 || p.depth) continue;
    const c = p.a + p.bw / 2, l = c - p.win.w / 2, r = c + p.win.w / 2, y0 = p.base + p.win.sill, y1 = y0 + p.win.h;
    m.paint(sf(Q.casing));
    m.relief(w.e, l - 0.14, r + 0.14, y0 - 0.07, y0, 0.09);
    m.relief(w.e, l - 0.13, r + 0.13, y1, y1 + 0.12, 0.06);
    m.relief(w.e, l - 0.1, l, y0, y1, 0.04, true); m.relief(w.e, r, r + 0.1, y0, y1, 0.04, true);
  }
  if (Q.tails === -1) {
    m.paint(sf(Q.tails));
    const lerp = (a: P3, b: P3, t: number, dy = 0): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + dy, a[2] + (b[2] - a[2]) * t];
    for (const { q, inner } of k.detail.roof.eaves) {
      if (inner) continue;
      if (Q.frontTails) { const o = (k.model.doors ?? [])[0]; if (o && (q[3][0] - q[0][0]) * o.wall.e.nx + (q[3][2] - q[0][2]) * o.wall.e.nz < 0.2) continue; }
      const len = Math.hypot(q[1][0] - q[0][0], q[1][2] - q[0][2]), n = Math.floor(len / 0.6);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, a = lerp(q[0], q[1], t, -0.2), b = lerp(q[3], q[2], t, -0.2);
        m.beam(a, lerp(a, b, 0.92), 0.07);
      }
    }
  }
}

function solid(k: MassSite, o: Door, Q: Porch) {
  const e = o.wall.e, P = new Pen(k, e), m = k.m, { y, g, cy, run } = layout(k, e, Q), hw = Q.sw / 2, { a, b, d } = Q;
  P.box(a, b, g - 1, y, 0, d, 5);
  if (Q.wrap) { P.box(b - Q.wrap[0], b, g - 1, y, -Q.wrap[1], 0, 5); P.strip(b - 0.15, -Q.wrap[1], b - 0.15, 0, y, y + 0.95); }
  const ramp = (map: (u: number, v: number) => [number, number], w: number, r: number) => {
    const pt = (u: number, yy: number, v: number) => { const [s, oo] = map(u, v); return P.p(s, yy, oo); };
    const h = w / 2;
    m.faceTo([pt(-h, y, 0), pt(h, y, 0), pt(h, g, r + 0.3), pt(-h, g, r + 0.3)], 0, 1, 0);
    for (const u of [-h, h]) { const q = [pt(u, g - 0.5, 0), pt(u, y, 0), pt(u, g, r + 0.3), pt(u, g - 0.5, r + 0.3)]; m.face(q); m.face(q.reverse()); }
  };
  if (Q.side) {
    P.box(Q.st - hw, Q.st + hw, g - 1, y, d, d + Q.side, 5);
    ramp((u, v) => [Q.st + hw + v, d + Q.side! / 2 + u], Q.side, run);
    P.strip(Q.st - hw, d + Q.side - 0.07, Q.st + hw, d + Q.side - 0.07, y, y + 0.95);
    P.strip(Q.st - hw + 0.07, d, Q.st - hw + 0.07, d + Q.side, y, y + 0.95);
  } else if (Q.offL) {
    ramp((u, v) => [a - v, d / 2 + u], Q.sw, run);
    P.strip(a, d - 0.1, b, d - 0.1, y, y + 0.95); P.strip(b - 0.1, 0, b - 0.1, d, y, y + 0.95);
    return;
  } else ramp((u, v) => [Q.st + u, d + v], Q.sw, run + (Q.pad ?? 0) * 0.6);
  const po = d - 0.15;
  if (Q.st - hw > a + 0.3) P.strip(a + 0.15, po, Q.st - hw, po, y, y + 0.95);
  if (Q.st + hw < b - 0.3) P.strip(Q.st + hw, po, b - 0.15, po, y, y + 0.95);
  if (Q.open !== 'l') P.strip(a + 0.15, 0, a + 0.15, po, y, y + 0.95);
  if (Q.open !== 'r') P.strip(b - 0.15, 0, b - 0.15, po, y, y + 0.95);
  if (Q.roof === 'hip') P.box(a, b, cy - 0.2, cy + 0.3, 0, d, 4);
  for (const [s0, o0, s1, o1] of Q.fences ?? []) P.strip(s0, o0, s1, o1, g - 0.5, g + 1.8);
}

function porchSite(id: string, Q: Porch, more?: (k: MassSite, P: Pen) => void): Site {
  const main = (ds: Door[]) => ds.find((o) => o.main) ?? ds[0];
  return {
    id, keepCorrections: true,
    arrange(_c, model: Model) {
      const o = main(model.doors ?? []);
      if (!o) return;
      for (const q of model.doors!) {
        if (q.wall !== o.wall) continue;
        q.kind = 'flush'; q.ground = model.base + Q.deck - 0.05; q.rise = 0.05; q.ramp = false;
        q.span = q === o ? Q.b - Q.a : q.w + 1; q.depth = Q.d; q.cols = undefined; q.shade = undefined; q.fit = undefined;
        if (model.columns) model.columns = model.columns.filter((c) => c.door !== q);
      }
      for (const d of model.detail ?? []) for (const w of d.walls) for (const B of w.fit?.bows ?? []) if (B.y0 > model.base + 3) B.y1 = model.base + 7.3;
      if (Q.dormerRise !== undefined) for (const d of model.detail ?? []) for (const w of d.walls) for (const D of w.fit?.dormers ?? []) D.rise = Q.dormerRise;
    },
    draw(k) {
      dress(k, Q);
      const o = k.index === k.model.masses.length - 1 ? main(k.model.doors ?? []) : undefined;
      if (!o) return;
      porch({ ...k, doors: k.model.doors!.filter((q) => q.mass === o.mass) }, o, Q); more?.(k, new Pen(k, o.wall.e));
    },
    collide(k) { const o = k.doors.find((q) => q.main); if (o) solid(k, o, Q); },
  };
}

const TAN = 0xb39a78, CREAM = 0xe6dcc8, STRIP = 0xbfb09a, SHAKE = 0xc0a886;

function shakes(P: Pen, s0: number, s1: number, y0: number, y1: number, cut: [number, number, number, number][]) {
  const n = Math.round((y1 - y0) / 0.21), h = (y1 - y0) / n;
  const free = (lo: number, hi: number) => {
    let sp: [number, number][] = [[s0, s1]];
    for (const [l, r, a, b] of cut) if (a < hi && b > lo) sp = sp.flatMap(([u, v]): [number, number][] => [[u, Math.min(v, l)], [Math.max(u, r), v]]).filter(([u, v]) => v - u > 0.04);
    return sp;
  };
  P.use(sf(SHAKE));
  const ys = [...new Set([y0, y1, ...cut.flatMap((c) => [c[2], c[3]]).filter((v) => v > y0 && v < y1)])].sort((a, b) => a - b);
  for (let i = 0; i < ys.length - 1; i++) for (const [u, v] of free(ys[i] + 0.001, ys[i + 1] - 0.001)) P.f(u, v, ys[i], ys[i + 1], 0.012);
  if (!P.fine) return;
  for (let i = 0; i < n; i++) {
    const lo = y0 + i * h, hi = lo + h;
    for (const [u, v] of free(lo, hi)) {
      P.use(sf(shade(SHAKE, 0.86))).f(u, v, lo, lo + 0.022, 0.02);
      P.use(sf(shade(SHAKE, 0.92)));
      let j = 0;
      for (let s = s0 + 0.06 + rnd(i) * 0.15; s < v - 0.05; s += 0.2 + rnd(i * 50 + ++j) * 0.1) if (s > u + 0.05) P.f(s - 0.008, s + 0.008, lo + 0.022, hi, 0.02);
    }
  }
}

function strip(m: MeshBuf, a: P3, b: P3, tx: number, tz: number, w = 0.035) {
  m.faceTo([[a[0] - tx * w, a[1], a[2] - tz * w], [a[0] + tx * w, a[1], a[2] + tz * w], [b[0] + tx * w, b[1], b[2] + tz * w], [b[0] - tx * w, b[1], b[2] - tz * w]], 0, -1, 0);
}

function more(k: MassSite, P: Pen) {
  const m = k.m, e = P.e, y = k.model.base, st = k.detail.style, L = e.len, deck = y + 1.5, cy = deck + 2.6;
  const wall = k.detail.walls.find((w) => w.e === e) ?? k.detail.walls.find((w) => w.fit?.bows.length);

  const c = L / 2, hw = 1.2, ins = -0.45, back = -3.9, foot = roofAt(k, e, c, ins), head = foot + 1.0, top = Math.min(head + 0.5, k.detail.roof.top - 0.12);
  P.use(st.wall); P.box(c - hw, c + hw, foot - 0.9, head, back, ins, 3);
  const ov = 0.18, A = c - hw - ov, B = c + hw + ov, F = ins + ov, R = F - 1.2;
  P.use(st.roof);
  m.faceTo([P.p(A, head + 0.1, F), P.p(B, head + 0.1, F), P.p(c + 0.3, top, R), P.p(c - 0.3, top, R)], 0, 1, 0);
  m.faceTo([P.p(c - 0.3, top, R), P.p(c + 0.3, top, R), P.p(c + 0.3, top, back), P.p(c - 0.3, top, back)], 0, 1, 0);
  m.faceTo([P.p(A, head + 0.1, F), P.p(c - 0.3, top, R), P.p(c - 0.3, top, back), P.p(A, head + 0.1, back)], 0, 1, 0);
  m.faceTo([P.p(B, head + 0.1, F), P.p(c + 0.3, top, R), P.p(c + 0.3, top, back), P.p(B, head + 0.1, back)], 0, 1, 0);
  P.use(st.wall); m.faceTo([P.p(A, head, back), P.p(B, head, back), P.p(c + 0.3, top, back), P.p(c - 0.3, top, back)], -e.nx, 0, -e.nz);
  if (k.lod === 2) return;
  P.use(sf(CREAM)).box(A, B, head - 0.04, head + 0.1, back, F, 6);
  P.use(sf(0xf0eee8)).f(c - 0.9, c + 0.9, foot + 0.22, head - 0.14, ins + 0.02);
  for (const i of [-0.5, 0.5]) k.pane(e, c + i * 0.86 - 0.37, c + i * 0.86 + 0.37, foot + 0.28, head - 0.2, ins + 0.04, { ...st.win, frame: 0xf0eee8, cols: 1, rows: 1 }, MODE.punched);

  if (k.lod) return;

  const bows = wall?.fit?.bows ?? [], doors = (k.model.doors ?? []).filter((q) => q.wall.e === e);
  shakes(P, 0, L, deck, cy, [...bows.map((b): [number, number, number, number] => [b.s0, b.s1, b.y0, b.y1]), ...doors.map((q): [number, number, number, number] => [q.s - q.w / 2 - 0.1, q.s + q.w / 2 + 0.1, deck - 1, deck + q.h + 0.1])]);
  for (const b of bows) {
    const lower = b.y0 < deck;
    for (let i = 1; i < b.outline.length; i++) {
      const f = edgeAB(pt2(e, ...b.outline[i - 1]), pt2(e, ...b.outline[i])), Q = new Pen(k, f), Lt = b.faces[i - 1];
      if (lower) {
        const cut: [number, number, number, number][] = [];
        if (Lt) { const cc = Lt.a + Lt.bw / 2, lo = Lt.y + Lt.win.sill; cut.push([cc - Lt.win.w / 2 - 0.06, cc + Lt.win.w / 2 + 0.06, lo - 0.08, lo + Lt.win.h + 0.08]); }
        shakes(Q, 0, f.len, deck, cy, cut);
      }
      Q.use(sf(TAN));
      const lo = lower ? deck : cy + 0.3, hi = lower ? cy : b.y1;
      Q.f(0, 0.09, lo, hi, 0.03); Q.f(f.len - 0.09, f.len, lo, hi, 0.03);
    }
  }
  P.use(sf(TAN)); P.f(0, 0.1, cy + 0.6, k.mass.y1 - 0.6, 0.02); P.f(L - 0.1, L, cy + 0.6, k.mass.y1 - 0.6, 0.02);

  P.use(sf(STRIP));
  for (const { q, inner } of k.detail.roof.eaves) {
    if (inner) continue;
    const len = Math.hypot(q[1][0] - q[0][0], q[1][2] - q[0][2]), tx = (q[1][0] - q[0][0]) / len, tz = (q[1][2] - q[0][2]) / len;
    let ox = q[3][0] - q[0][0], oz = q[3][2] - q[0][2];
    const along = ox * tx + oz * tz; ox -= along * tx; oz -= along * tz;
    const d = Math.hypot(ox, oz), front = (ox * e.nx + oz * e.nz) / d > 0.9, gap = front && P.fine ? 0.32 : 0.6;
    const dy = (q[3][1] - q[0][1]) / d;
    for (let t = -d + 0.3; t < len + d - 0.2; t += gap) {
      const t0 = t < 0 ? -t : t > len ? t - len : 0;
      const at2 = (o: number): P3 => [q[0][0] + tx * t + (ox / d) * o, (P.fine ? q[3][1] - 0.215 : q[0][1] - 0.175 + dy * o), q[0][2] + tz * t + (oz / d) * o];
      if (d - t0 > 0.15) strip(m, at2(t0), at2(d - 0.03), tx, tz);
    }
  }
}

export default porchSite('osm:way/624801409', {
  a: -0.2,
  b: 7.7,
  d: 2.4,
  deck: 1.5,
  clear: 2.6,
  posts: [-0.03, 3.3, 5.3, 7.53],
  pw: 0.22,
  wood: 0xae9676,
  rimH: 0.42,
  skirt: sf(0xd6ccb0, SURF.stucco),
  battens: 0xae9676,
  bays: [-0.12, 1.6, 6.5, 7.62],
  tread: 0xa8947a,
  riser: 0x9c886e,
  cheek: sf(0xd6ccb0, SURF.stucco),
  st: 4.3,
  sw: 2.0,
  side: 1.25,
  run: 0.28,
  railW: 0.11,
  gap: 0.15,
  roof: 'hip',
  rise: 0.42,
  oh: 0.8,
  beamH: 0.24,
  fasciaH: 0.14,
  fascia: 0xe2d8c4,
  soffit: 0xe6dcc8,
  tails: 0xbfb09a,
  casing: 0xeceae4,
  beds: [[-1.4, 7.8, 2.4, 6.05, 0x9c8c78]],
  fences: [[0.0, -7.0, -14.3, -7.0, 0xa8a290]],
}, more);
