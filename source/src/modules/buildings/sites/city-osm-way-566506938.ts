
import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xeeeee9 };
const SHAKE: Surf = { s: SURF.shingle, c: 0x544c45 };
const GREEN: Surf = { s: SURF.plain, c: 0x35584a };
const SLAT: Surf = { s: SURF.plain, c: 0x6f7270 };
const ASPHALT: Surf = { s: SURF.plain, c: 0x6e6c68 };

const XE = -1643.55, XW = -1684.75, ZN = 1995.45, ZS = 2033.6, ZT = 2040.5;
const RUN = 3.0, RISE = 2.3, ARC = 1.6, MID = 2016.0;
const east = edgeAB([XE, ZT], [XE, ZN]), west = edgeAB([XW, ZN], [XW, ZS]);
const sE = (z: number) => ZT - z, sW = (z: number) => z - ZN;

function skirt(k: MassSite) {
  const m = k.m, y = k.mass.y1, t = y + RISE, o = XE + ARC;
  const P = (x: number, z: number, h: number): P3 => [x, h, z];
  const up = (p: P3[]) => m.paint(SHAKE).faceTo(p, 0, 1, 0);
  const back = (p: P3[], dx: number, dz: number) => { if (k.lod < 2) m.paint(WHITE).faceTo(p, dx, 0, dz); };
  up([P(o, ZT, y), P(o, ZN, y), P(o - RUN, ZN + RUN, t), P(o - RUN, ZT, t)]);
  back([P(o - RUN, ZN + RUN, y), P(o - RUN, ZT, y), P(o - RUN, ZT, t), P(o - RUN, ZN + RUN, t)], -1, 0);
  back([P(o, ZT, y), P(o - RUN, ZT, y), P(o - RUN, ZT, t)], 0, 1);
  up([P(o, ZN, y), P(XW, ZN, y), P(XW + RUN, ZN + RUN, t), P(o - RUN, ZN + RUN, t)]);
  back([P(XW + RUN, ZN + RUN, y), P(o - RUN, ZN + RUN, y), P(o - RUN, ZN + RUN, t), P(XW + RUN, ZN + RUN, t)], 0, 1);
  up([P(XW, ZN, y), P(XW, ZS, y), P(XW + RUN, ZS, t), P(XW + RUN, ZN + RUN, t)]);
  back([P(XW + RUN, ZN + RUN, y), P(XW + RUN, ZS, y), P(XW + RUN, ZS, t), P(XW + RUN, ZN + RUN, t)], 1, 0);
  back([P(XW, ZS, y), P(XW + RUN, ZS, y), P(XW + RUN, ZS, t)], 0, 1);
  if (k.lod === 2) return;
  m.paint(WHITE);
  const frieze = (e: Edge, h: number, o0: number, o1: number, f: string) => (k.lod ? lite(m, e, 0, e.len, y - h, y, o0, o1, f) : m.ebox(e, 0, e.len, y - h, y, o0, o1));
  frieze(east, 0.45, -0.05, ARC, 'flrb');
  frieze(west, 0.4, 0, 0.15, 'f');
  frieze(edgeAB([XE, ZN], [XW, ZN]), 0.4, 0, 0.15, 'f');
  const n = edgeAB([XE, ZN], [XW, ZN]);
  for (const s of [9, 30]) {
    const w = 2.0, h = 1.5, b = y + 0.2;
    m.paint(WHITE).faceTo([at(n, s - w, b, -0.3), at(n, s + w, b, -0.3), at(n, s, b + h, -0.3)], 0, 0, -1);
    for (const d of [-1, 1]) up([at(n, s + d * (w + 0.15), b, -0.1), at(n, s, b + h + 0.05, -0.1), at(n, s, b + h + 0.05, -RUN), at(n, s + d * (w + 0.15), b, -RUN)]);
  }
}

function lite(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, f = 'flr') {
  m.wall(e, s0, s1, y0, y1, 0, 0, o1);
  if (f.includes('l')) m.faceTo([at(e, s0, y0, o0), at(e, s0, y0, o1), at(e, s0, y1, o1), at(e, s0, y1, o0)], -e.tx, 0, -e.tz);
  if (f.includes('r')) m.faceTo([at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s1, y1, o1), at(e, s1, y1, o0)], e.tx, 0, e.tz);
  if (f.includes('b')) m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s0, y0, o1)], 0, -1, 0);
}

function post(k: MassSite, e: Edge, s: number, o: number, top: number, round = false) {
  if (k.lod === 2) { k.m.paint(WHITE).wall(e, s - 0.2, s + 0.2, k.model.base, top, 0, 0, o); return; }
  const [x, z] = pt2(e, s, o), g = k.groundY(x, z) - 0.3, m = k.m.paint(WHITE), b = k.model.base;
  if (k.lod === 1) { lite(m, e, s - 0.18, s + 0.18, g, top, o - 0.18, o + 0.18); return; }
  if (round && k.lod < 2) {
    m.cyl(x, g, z, 0.22, 0.18, top - g, k.lod ? 6 : 12, false);
    if (!k.lod) { m.box(x, g, z, 0.55, b + 0.2 - g, 0.55); m.box(x, top - 0.15, z, 0.5, 0.15, 0.5, 1, 0, 0); }
  } else {
    m.box(x, g, z, 0.36, top - g, 0.36, 1, 0, 3);
    if (!k.lod) { m.box(x, g, z, 0.46, b + 0.3 - g, 0.46); m.box(x, top - 0.25, z, 0.44, 0.25, 0.44, 1, 0, 0); }
  }
}

function arch(k: MassSite, e: Edge, s0: number, s1: number, o: number, top: number) {
  const n = k.lod ? 3 : 8, rise = 0.4, m = k.m.paint(WHITE);
  const Y = (i: number) => top - rise + rise * Math.sin((Math.PI * i) / n) ** 0.8;
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    m.wall(e, a, b, Y(i), top, 0, 0, o + 0.15, top, Y(i + 1));
    if (k.lod) continue;
    m.faceTo([at(e, a, Y(i), o - 0.15), at(e, b, Y(i + 1), o - 0.15), at(e, b, top, o - 0.15), at(e, a, top, o - 0.15)], -e.nx, 0, -e.nz);
    m.faceTo([at(e, a, Y(i), o - 0.15), at(e, b, Y(i + 1), o - 0.15), at(e, b, Y(i + 1), o + 0.15), at(e, a, Y(i), o + 0.15)], 0, -1, 0);
  }
}

function arcade(k: MassSite, solid: boolean) {
  const top = k.mass.y1 - 0.45, o = ARC - 0.25;
  for (const [z0, z1, n] of [[2011.5, 1996.2, 3], [2020.5, 2040.2, 4]] as const) {
    for (let i = 0; i <= n; i++) {
      const s = sE(z0 + ((z1 - z0) * i) / n);
      if (solid) k.m.ebox(east, s - 0.18, s + 0.18, k.model.base - 0.3, top, o - 0.18, o + 0.18);
      else post(k, east, s, o, top);
      if (i < n && !solid && k.lod < 2) {
        const q = sE(z0 + ((z1 - z0) * (i + 1)) / n);
        arch(k, east, Math.min(s, q), Math.max(s, q), o, top);
      }
    }
  }
}

function portico(k: MassSite, e: Edge, c: number, hw: number, d: number, rise: number, round: boolean, solid: boolean) {
  const m = k.m, y = k.mass.y1, under = y - 0.7, o = d - 0.4;
  for (const f of [-1, -0.42, 0.42, 1]) {
    const s = c + f * (hw - 0.4);
    if (solid) m.ebox(e, s - 0.2, s + 0.2, k.model.base - 0.3, under, o - 0.2, o + 0.2);
    else post(k, e, s, o, under, round);
  }
  if (solid) return;
  m.paint(WHITE);
  if (k.lod) lite(m, e, c - hw, c + hw, under, y, 0, d, k.lod > 1 ? 'flr' : 'flrb'); else m.ebox(e, c - hw, c + hw, under, y, 0, d);
  if (!k.lod) m.ebox(e, c - hw - 0.15, c + hw + 0.15, y - 0.12, y + 0.05, 0, d + 0.15);
  const f = d - 0.1;
  m.faceTo([at(e, c - hw, y, f), at(e, c + hw, y, f), at(e, c, y + rise, f)], e.nx, 0, e.nz);
  for (const q of [-1, 1]) {
    const a = c + q * (hw + 0.25), lo = y - 0.1;
    m.paint(SHAKE).faceTo([at(e, a, lo, d + 0.25), at(e, c, y + rise + 0.1, d + 0.25), at(e, c, y + rise + 0.1, -RUN), at(e, a, lo, -RUN)], 0, 1, 0);
    if (k.lod < 2) {
      m.paint(WHITE).faceTo([at(e, a, lo - 0.05, d + 0.25), at(e, c, y + rise + 0.05, d + 0.25), at(e, c, y + rise + 0.05, f - 0.3), at(e, a, lo - 0.05, f - 0.3)], 0, -1, 0);
      m.faceTo([at(e, a, lo - 0.2, d + 0.25), at(e, c, y + rise - 0.1, d + 0.25), at(e, c, y + rise + 0.1, d + 0.25), at(e, a, lo, d + 0.25)], e.nx, 0, e.nz);
    }
  }
  if (k.lod === 0) k.signs.push({ text: 'BankChampaign', p: at(e, c, y + 0.7, f + 0.03), nx: e.nx, nz: e.nz, w: 4.4, h: 0.8, fg: 0x145c3a, bg: 0xd8d8d4, serif: false, lit: false });
}

function cupola(k: MassSite) {
  const m = k.m, b = k.model.base, x = XE - 1.9, z = MID, y0 = b + 6.9, y1 = b + 9.0, R = 1.25;
  m.paint(WHITE).box(x, k.mass.y1, z, 3.3, y0 - k.mass.y1, 3.3, 1, 0, k.lod ? 3 : 1);
  if (!k.lod) m.box(x, y0 - 0.2, z, 3.6, 0.2, 3.6, 1, 0, 0);
  const ring = (r: number, i: number): XZ => { const a = ((i + 0.5) * Math.PI) / 4; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; };
  const Q = (r: number, i: number, y: number): P3 => { const [px, pz] = ring(r, i); return [px, y, pz]; };
  for (let i = 0; i < 8; i++) {
    const e = edgeAB(ring(R, i + 1), ring(R, i));
    m.paint(WHITE).wall(e, 0, e.len, y0, y1, 0, 0);
    if (k.lod < 2) {
      m.paint(SLAT).wall(e, 0.22, e.len - 0.22, y0 + 0.45, y1 - 0.4, 0, 0, 0.02);
      if (!k.lod) { m.paint(WHITE); for (let y = y0 + 0.55; y < y1 - 0.45; y += 0.16) m.wall(e, 0.22, e.len - 0.22, y, y + 0.07, 0, 0, 0.04); }
    }
    const a = ((i + 1) * Math.PI) / 4, dx = Math.cos(a), dz = Math.sin(a);
    m.paint(WHITE).faceTo([Q(R + 0.15, i, y1 - 0.25), Q(R + 0.15, i + 1, y1 - 0.25), Q(R + 0.15, i + 1, y1), Q(R + 0.15, i, y1)], dx, 0, dz);
    const prof = k.lod === 2 ? [[R + 0.25, 0], [0.05, 2.4]] : k.lod ? [[R + 0.25, 0], [0.75, 0.7], [0.05, 2.5]] : [[R + 0.25, 0], [0.95, 0.45], [0.5, 1.2], [0.05, 2.5]];
    for (let j = 0; j + 1 < prof.length; j++) {
      const [r0, h0] = prof[j], [r1, h1] = prof[j + 1];
      m.paint(GREEN).faceTo([Q(r0, i, y1 + h0), Q(r0, i + 1, y1 + h0), Q(r1, i + 1, y1 + h1), Q(r1, i, y1 + h1)], dx, 0.6, dz);
    }
  }
  if (k.lod === 2) return;
  if (!k.lod) m.paint(GREEN).cyl(x, y1 + 2.4, z, 0.16, 0.04, 0.5, 6);
  m.paint(WHITE);
  const h = 1.6, c: XZ[] = [[x - h, z - h], [x - h, z + h], [x + h, z + h], [x + h, z - h]];
  for (let i = 0; i < 4; i++) {
    const e = edgeAB(c[i], c[(i + 1) % 4]);
    if (k.lod) m.wall(e, 0, e.len, y0 + 0.55, y0 + 0.63, 0, 0, 0.04); else m.ebox(e, 0, e.len, y0 + 0.55, y0 + 0.63, -0.04, 0.04);
    if (!k.lod) for (let s = 0.1; s < e.len; s += 0.25) m.wall(e, s, s + 0.05, y0, y0 + 0.55, 0, 0, 0);
  }
}

function build(k: MassSite, solid: boolean) {
  if (k.index !== 0) return;
  if (!solid) plainUnits(k, false);
  arcade(k, solid);
  portico(k, east, sE(MID), 4.4, 3.6, 2.5, true, solid);
  portico(k, west, sW(2015.0), 4.2, 2.4, 2.7, false, solid);
  if (!solid) { skirt(k); cupola(k); }
  for (const [x, z] of [[-1652.4, 2040.1], [-1656.5, 2034.2], [-1648, 2040.1]] as const) {
    const g = k.groundY(x, z) - 0.3;
    k.m.paint(WHITE);
    if (!solid && k.lod) lite(k.m, edgeAB([x, z + 0.18], [x, z - 0.18]), 0, 0.36, g, k.model.base + 3.35, -0.18, 0.18, k.lod > 1 ? 'f' : 'flr');
    else k.m.box(x, g, z, 0.36, k.model.base + 3.35 - g, 0.36, 1, 0, 3);
  }
  if (solid || k.lod === 2) return;
  const G = (x: number, z: number): P3 => [x, k.groundY(x, z) + 0.06, z];
  k.m.paint(ASPHALT).faceTo([G(-1663, 2027.5), G(XE, 2027.5), G(XE, ZT), G(-1652.7, ZT), G(-1657.4, ZS), G(-1663, ZS)], 0, 1, 0);
}

function plainUnits(k: MassSite, keepFar = true) {
  const m = k.m, list = k.detail.elements;
  if (k.col || !k.lod || !list?.length || m.facade) return;
  const spots = list.filter((u) => u.kind === 'hvac' && u.at).map((u) => u.at!);
  const { ux, uz } = k.detail.roof.box, y = k.mass.y1, f = m.f, idx = m.idx;
  const ext = spots.map(() => [Infinity, -Infinity, Infinity, -Infinity, -Infinity, 0, 0]);
  let i = m.ni;
  for (; i >= 3; i -= 3) {
    const t = i - 3;
    let hit = -1, top = -Infinity;
    for (let j = 0; j < 3; j++) top = Math.max(top, f[idx[t + j] * 10 + 1]);
    if (top < y + 0.1) break;
    const v = idx[t] * 10;
    const mx = (f[v] + f[idx[t + 1] * 10] + f[idx[t + 2] * 10]) / 3, mz = (f[v + 2] + f[idx[t + 1] * 10 + 2] + f[idx[t + 2] * 10 + 2]) / 3;
    let best = 2.4;
    for (let n = 0; n < spots.length; n++) {
      const dist = Math.hypot(mx - spots[n][0], mz - spots[n][1]);
      if (dist >= best) continue;
      const [cx, cz] = spots[n];
      let inside = true;
      for (let j = 0; j < 3 && inside; j++) { const q = idx[t + j] * 10; inside = f[q + 1] > y - 0.3 && Math.abs(f[q] - cx) < 2.6 && Math.abs(f[q + 2] - cz) < 2.6; }
      if (inside) { hit = n; best = dist; }
    }
    if (hit < 0) break;
    const e = ext[hit], [cx, cz] = spots[hit];
    for (let j = 0; j < 3; j++) {
      const q = idx[t + j] * 10, dx = f[q] - cx, dz = f[q + 2] - cz, a = dx * ux + dz * uz, b = dz * ux - dx * uz;
      e[0] = Math.min(e[0], a); e[1] = Math.max(e[1], a); e[2] = Math.min(e[2], b); e[3] = Math.max(e[3], b);
      if (f[q + 1] > e[4]) e[4] = f[q + 1];
    }
    const c = idx[t] * 4, col = (m.c[c] << 16) | (m.c[c + 1] << 8) | m.c[c + 2];
    if (f[v + 4] > 0.9 && m.c[c] > e[6]) { e[5] = col; e[6] = m.c[c]; }
  }
  m.ni = i;
  if (k.lod > 1 && !keepFar) return;
  ext.forEach((e, n) => {
    if (e[1] < e[0]) return;
    const [cx, cz] = spots[n], a = (e[0] + e[1]) / 2, b = (e[2] + e[3]) / 2;
    m.paint({ s: SURF.plain, c: e[5] || 0xb4b2a8 }).box(cx + a * ux - b * uz, y, cz + a * uz + b * ux, e[1] - e[0], e[4] - y, e[3] - e[2], ux, uz);
  });
}

export default { id: 'osm:way/566506938', keepCorrections: true, draw: (k) => build(k, false), collide: (k) => build(k, true) } satisfies Site;
