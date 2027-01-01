
import { MODE, SURF, at, edgeAB, pt2, shade, type Detail, type Door, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const CFG: { c: number[]; t: number[]; n: number[]; cw: number; wf: number; cb: number; d: number; x: number[]; h: number; h3: number; dep: number } = {"c": [419.1, -1133.7], "t": [-0.94016, -0.34074], "n": [0.34074, -0.94016], "cw": 6.1, "wf": 2.021, "cb": 15.803, "d": 15.803, "x": [11.976, 11.773], "h": 6.2, "h3": 8.9, "dep": 2.021};
const TRIM: Surf = { s: SURF.plain, c: 0xe9e4d8 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xd6d1c5 };
const CONC: Surf = { s: SURF.concrete, c: 0xbdb7ac };
const VENT: Surf = { s: SURF.louver, c: 0xd8d3c7 };
const DARK: Surf = { s: SURF.plain, c: 0x3a3a38 };

const F: Edge = edgeAB([CFG.c[0], CFG.c[1]], [CFG.c[0] + CFG.t[0], CFG.c[1] + CFG.t[1]]);
const facing = (e: Edge) => e.nx * F.nx + e.nz * F.nz;
const S = (e: Edge, p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz;
const O = (e: Edge, p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz;

const walks = new WeakMap<Door, (s: number) => number>();
const flat = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);
const face = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const strip = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d = 0.04) => {
  if (b - a < 0.05) return;
  if (k.lod) face(k, e, a, b, y0, y1, d); else k.m.relief(e, a, b, y0, y1, d, true);
};
const box = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number, open = 0) =>
  k.m.ebox(e, Math.min(a, b), Math.max(a, b), y0, y1, o0, o1, open);

function glazing(k: MassSite, e: Edge, wall: Surf, c: number, y: number, w: number, h: number, o: number, cols: number, rows: number, seed: number) {
  const bw = w + 1;
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, w, h, sill: 0.5, floorH: h + 1, cols, rows, group: 1, trimBits: 0, recess: 0.05 };
  const id = k.kit.id(`fourplex|${w}|${h}|${cols}|${rows}|${win.frame}`, win);
  k.m.paint(TRIM);
  if (k.lod === 0) box(k, e, c - w / 2 - 0.12, c + w / 2 + 0.12, y - 0.1, y + h + 0.12, o, o + 0.05, 1);
  else face(k, e, c - w / 2 - 0.12, c + w / 2 + 0.12, y - 0.1, y + h + 0.12, o + 0.05);
  k.m.paint(wall, id, bw).wall(e, c - w / 2, c + w / 2, y, y + h, (seed % 16) * bw + 0.5, 0.5, o + 0.065);
}

function rail(k: MassSite, e: Edge, s0: number, o0: number, s1: number, o1: number, y: number, h = 0.95) {
  const along = Math.abs(s1 - s0) > Math.abs(o1 - o0), L = along ? Math.abs(s1 - s0) : Math.abs(o1 - o0);
  const bar = (u0: number, u1: number, y0: number, y1: number, t: number, open = 0) => {
    const q = (u: number) => u / L;
    if (along) box(k, e, s0 + (s1 - s0) * q(u0), s0 + (s1 - s0) * q(u1), y + y0, y + y1, o0 - t, o0 + t, open);
    else box(k, e, s0 - t, s0 + t, y + y0, y + y1, o0 + (o1 - o0) * q(u0), o0 + (o1 - o0) * q(u1), open);
  };
  if (k.col) { bar(0, L, 0, h, 0.05, 3); return; }
  k.m.paint(TRIM);
  if (k.lod) { bar(0, L, h - 0.1, h, 0.05, 3); bar(0, L, 0.1, 0.2, 0.04, 3); return; }
  bar(0, L, h - 0.07, h, 0.06); bar(0, L, 0.1, 0.17, 0.035);
  const n = Math.max(2, Math.round(L / 0.17));
  for (let i = 1; i < n; i++) bar((L * i) / n - 0.022, (L * i) / n + 0.022, 0.17, h - 0.07, 0.02, 3);
  if (L > 2.6) bar(L / 2 - 0.06, L / 2 + 0.06, 0, h, 0.06, 3);
}

function gable(k: MassSite, e: Edge, c: number, hw: number, y: number, rise: number, clip: number, f: number, B: number, wall: Surf, roof: Surf, stop = B) {
  const { m, lod } = k, slope = rise / hw, yc = y + rise * clip, cw = hw * (1 - clip);
  const ov = lod > 1 ? 0 : 0.35, fr = f + ov, hip = (rise * (1 - clip)) / 0.6, lift = 0.05, t = 0.2;
  m.paint(wall).faceTo([at(e, c - hw, y - 0.05, f), at(e, c + hw, y - 0.05, f), at(e, c + cw, yc, f), at(e, c - cw, yc, f)], e.nx, 0, e.nz);
  for (const d of [-1, 1]) {
    const s0 = c + d * (hw + ov), y0 = y - ov * slope + lift, s1 = c + d * cw, y1 = yc + lift;
    const se = stop > B ? c + d * hw : s0, ye = stop > B ? y + lift : y0;
    m.paint(roof).faceTo([at(e, se, ye, fr), at(e, s1, y1, fr), at(e, c, y + rise + lift, fr - hip), at(e, c, y + rise + lift, B), at(e, se, ye, B)], e.tx * d * slope, 1, e.tz * d * slope);
    if (lod > 1) continue;
    if (stop > B) m.faceTo([at(e, s0, y0, fr), at(e, se, ye, fr), at(e, se, ye, stop), at(e, s0, y0, stop)], e.tx * d * slope, 1, e.tz * d * slope);
    m.paint(TRIM).faceTo([at(e, s0, y0, fr), at(e, s1, y1, fr), at(e, s1, y1 - t, fr), at(e, s0, y0 - t, fr)], e.nx, 0, e.nz);
    cheek(k, e, s0, y0 - t, y0, stop, fr, d);
    if (stop > B) face(k, e, Math.min(s0, se), Math.max(s0, se), y0 - t, y0, stop);
    m.paint(SOFFIT).faceTo([at(e, s0, y0 - t, fr), at(e, s1, y1 - t, fr), at(e, s1, y1 - t, f), at(e, s0, y0 - t, f)], -e.tx * d * slope, -1, -e.tz * d * slope);
    m.faceTo([at(e, s0, y0 - t, f), at(e, c + d * hw, y + lift - t, f), at(e, c + d * hw, y + lift - t, stop), at(e, s0, y0 - t, stop)], 0, -1, 0);
  }
  m.paint(roof).faceTo([at(e, c - cw, yc + lift, fr), at(e, c + cw, yc + lift, fr), at(e, c, y + rise + lift, fr - hip)], e.nx * 0.6, 1, e.nz * 0.6);
  if (lod > 1) return;
  m.paint(TRIM); face(k, e, c - cw - 0.01, c + cw + 0.01, yc + lift - t, yc + lift, fr);
  m.paint(SOFFIT); flat(k, e, c - cw, c + cw, yc + lift - t, f, fr, -1);
}

function vent(k: MassSite, e: Edge, c: number, y: number, hw: number, h: number, o = 0) {
  k.m.paint(TRIM);
  if (k.lod || o) face(k, e, c - hw - 0.1, c + hw + 0.1, y - 0.1, y + h + 0.1, o + 0.04);
  else k.m.relief(e, c - hw - 0.1, c + hw + 0.1, y - 0.1, y + h + 0.1, 0.04, true);
  k.m.paint(VENT); face(k, e, c - hw, c + hw, y, y + h, o + 0.06);
}

function walk(k: MassSite, d: Door, a: number, b: number, from: number) {
  const edge = walks.get(d), e = d.wall.e;
  if (k.col || k.lod > 1 || !edge) return;
  const ta = Math.max(from, edge(a)), tb = Math.max(from, edge(b));
  if (Math.min(ta, tb) - from < 0.15) return;
  const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
  const n = Math.max(1, Math.ceil((Math.max(ta, tb) - from) / 1));
  const at2 = (i: number, t: number) => from + ((t - from) * i) / n;
  k.m.paint(CONC);
  for (let i = 0; i < n; i++) k.m.faceTo([G(a, at2(i, ta)), G(b, at2(i, tb)), G(b, at2(i + 1, tb)), G(a, at2(i + 1, ta))], 0, 1, 0);
}

function clearPorch(k: MassSite, end: number) {
  const { f, idx } = k.m, B = k.mass.y0, back = -CFG.dep;
  for (let i = end - 3; i >= 0; i -= 3) {
    let inside = true, front = -9;
    for (let j = 0; j < 3 && inside; j++) {
      const q = idx[i + j] * 10, dx = f[q] - F.a[0], dz = f[q + 2] - F.a[1], s = dx * F.tx + dz * F.tz, o = dx * F.nx + dz * F.nz, y = f[q + 1];
      inside = Math.abs(s) < CFG.cw + 0.3 && o > back - 0.3 && o < 0.6 && y < B + CFG.h + 0.3;
      front = Math.max(front, o);
    }
    if (inside && front > back + 0.45) idx[i + 1] = idx[i + 2] = idx[i];
  }
}

function porch(k: MassSite, end: number) {
  const { m, lod } = k, e = F, st = k.detail.style, doors = k.doors;
  if (!doors.length) return;
  const B = k.mass.y0, C = CFG.cw, back = -CFG.dep, top = B + CFG.h, floor = B + CFG.h / 2, ceil = top - 0.3;
  const y = Math.max(...doors.map((d) => d.ground + d.rise)) + 0.015, g = Math.min(...doors.map((d) => d.ground));
  const n = Math.max(1, Math.ceil((y - g) / 0.18)), run = (n - 1) * 0.32;
  const hw = 0.25, po = -0.27, inner = 2.15, outer = C - hw, sa = inner - hw;
  const piers = [-outer, -inner, inner, outer];
  const h1 = y + doors[0].h + 0.32, h0 = h1 - 0.22, hTop = Math.max(h1 + 0.4, floor + 0.25), out = Math.min(-0.1, back + 2.2), ha = inner - 0.1;
  const gy = top + 0.4, rise = CFG.h3 - CFG.h + 1.0, clip = 0.8, gb = -(CFG.wf + (CFG.cb - CFG.wf) / 2);

  if (!k.col) {
    clearPorch(k, end);
    gable(k, e, 0, C, gy, rise, clip, 0, gb, st.wall, st.roof, -CFG.wf);
    m.paint(st.wall); face(k, e, -C, C, top - 0.05, gy, 0);
    for (const q of [-1, 1]) cheek(k, e, q * C, top - 0.05, gy, -CFG.wf, 0, q);
    m.paint(st.wall); face(k, e, -C, C, floor - 0.05, top, back + 0.01);
    m.paint(SOFFIT); flat(k, e, -C, C, ceil, back, 0, -1);
    if (CFG.wf > CFG.dep + 0.05) { m.paint(st.wall); for (const q of [-1, 1]) cheek(k, e, q * C, g - 0.8, top, -CFG.wf, back, q); }
  }
  if (lod > 1 && !k.col) {
    m.paint(st.plinth); face(k, e, -C, C, g - 0.5, y, 0);
    for (const s of piers) { m.paint(st.plinth); face(k, e, s - hw, s + hw, y, floor, 0); m.paint(TRIM); face(k, e, s - 0.12, s + 0.12, floor, ceil, 0); }
    face(k, e, -C, C, ceil, top, 0.02);
    for (const d of [-1, 1]) { const [a, b] = d < 0 ? [-C, -inner] : [inner, C]; face(k, e, a, b, floor - 0.28, floor, 0.02); }
    m.paint(st.roof).faceTo([at(e, -ha, h1, out), at(e, ha, h1, out), at(e, ha, hTop, back), at(e, -ha, hTop, back)], e.nx, 1, e.nz);
    return;
  }

  m.paint(CONC);
  if (k.col) {
    flat(k, e, -C, C, y, back, 0, 1);
    m.faceTo([at(e, -sa, y, 0), at(e, sa, y, 0), at(e, sa, g, run + 0.32), at(e, -sa, g, run + 0.32)], 0, 1, 0);
  } else {
    box(k, e, -C, C, y - 0.1, y, back, 0.02, 1);
    m.paint(st.plinth); box(k, e, -C + 0.02, C - 0.02, g - 0.8, y - 0.1, back, 0, 3);
    m.paint(CONC);
    for (let i = 1; i < n; i++) box(k, e, -sa, sa, g - 0.6, y - ((y - g) * i) / n, (i - 1) * 0.32, i * 0.32, 1);
    const d = doors[0], off = S(d.wall.e, at(e, 0, 0, 0));
    walk(k, d, off - 1.3, off + 1.3, run - 0.05);
  }
  for (const s of piers) {
    m.paint(st.plinth); box(k, e, s - hw, s + hw, y, floor - 0.28, po - hw, po + hw, 3);
    if (k.col) continue;
    if (lod === 0) { m.paint(TRIM); box(k, e, s - hw - 0.04, s + hw + 0.04, floor - 0.38, floor - 0.28, po - hw - 0.04, po + hw + 0.04, 2); }
    m.paint(TRIM); box(k, e, s - 0.11, s + 0.11, floor, ceil, po - 0.11, po + 0.11, 3);
    if (lod === 0) { box(k, e, s - 0.14, s + 0.14, floor, floor + 0.2, po - 0.14, po + 0.14, 1); box(k, e, s - 0.14, s + 0.14, ceil - 0.14, ceil, po - 0.14, po + 0.14, 2); }
  }
  for (const d of [-1, 1]) {
    const a = d * (inner + hw), b = d * (outer - hw);
    rail(k, e, a, po, b, po, y, 0.9);
    rail(k, e, d * outer, po - hw, d * outer, back, y, 0.9);
  }
  if (k.col) return;

  m.paint(TRIM);
  box(k, e, -C - 0.02, C + 0.02, ceil, top, po - 0.16, 0.03, 2);
  for (const d of [-1, 1]) box(k, e, d * (C + 0.02), d * (outer - 0.14), ceil, top, back, po - 0.16, 2);
  for (const d of [-1, 1]) {
    m.paint(TRIM); box(k, e, d * (inner - hw), d * (C + 0.01), floor - 0.28, floor, back, 0.01);
    const a = d * (inner + 0.11), b = d * (outer - 0.11);
    rail(k, e, a, po, b, po, floor, 1.0);
    rail(k, e, d * inner, po - 0.11, d * inner, back, floor, 1.0);
    rail(k, e, d * outer, po - 0.11, d * outer, back, floor, 1.0);
    glazing(k, e, st.wall, d * 3.0, floor + 0.1, 0.95, 2.05, back + 0.01, 1, 2, 7 + d);
    glazing(k, e, st.wall, d * 4.6, floor + 0.85, 0.95, 1.3, back + 0.01, 1, 2, 9 + d);
    glazing(k, e, st.wall, d * 4.0, y + 0.75, 1.9, 1.3, back, 2, 2, 3 + d);
  }
  m.paint(st.plinth);
  const ds = doors.map((q) => S(e, at(q.wall.e, q.s, 0, 0))).sort((p, q) => p - q);
  let t = -C;
  for (const s of ds) { face(k, e, t, s - 0.5, y, y + 0.6, back + 0.02); t = s + 0.5; }
  face(k, e, t, C, y, y + 0.6, back + 0.02);

  const roof: Surf = { s: st.roof.s, c: shade(st.roof.c, 0.95) };
  m.paint(TRIM); box(k, e, -ha, ha, h0, h1, back, out, 2);
  m.paint(roof).faceTo([at(e, -ha - 0.05, h1, out + 0.05), at(e, ha + 0.05, h1, out + 0.05), at(e, ha + 0.05, hTop, back), at(e, -ha - 0.05, hTop, back)], e.nx, 1, e.nz);
  for (const d of [-1, 1]) {
    m.paint(st.wall).faceTo([at(e, d * ha, h1, back), at(e, d * ha, h1, out), at(e, d * ha, hTop, back)], e.tx * d, 0, e.tz * d);
    m.paint(TRIM).faceTo([at(e, d * (ha + 0.05), h1, out + 0.05), at(e, d * (ha + 0.05), hTop, back), at(e, d * (ha + 0.05), hTop - 0.16, back), at(e, d * (ha + 0.05), h1 - 0.14, out + 0.05)], e.tx * d, 0, e.tz * d);
    if (lod === 0) {
      const s = d * (ha - 0.12);
      box(k, e, s - 0.06, s + 0.06, h0 - 0.8, h0, back, back + 0.12, 3);
      m.beam(at(e, s, h0 - 0.75, back + 0.1), at(e, s, h0 - 0.02, back + 1.0), 0.1);
    }
  }
  for (const d of doors) D.entrance(k, d, { kind: 'casing', width: 0.13, color: TRIM });
  glazing(k, e, st.wall, 0, y + 0.8, 0.62, 1.3, back, 1, 2, 3);
  vent(k, e, 0, gy + rise * clip - 1.15, 0.95, 0.75, 0.001);
}

function dropHood(k: MassSite, d: Door, end: number) {
  const { f, c, idx } = k.m, e = d.wall.e, st = d.wall.style, head = d.ground + d.rise + d.h, hw = d.w / 2 + 0.56;
  for (let i = end - 3; i >= 0; i -= 3) {
    const v0 = idx[i], sf = c[v0 * 4 + 3];
    if ((sf !== st.trim.s && sf !== st.roof.s) || f[v0 * 10 + 1] < head + 0.1 || f[v0 * 10 + 9] !== 0) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const q = idx[i + j] * 10, dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, y = f[q + 1];
      inside = Math.abs(s - d.s) < hw && o > -0.02 && o < 1.05 && y > head + 0.1 && y < head + 1.05;
    }
    if (inside) idx[i + 1] = idx[i + 2] = v0;
  }
}


const wingHalf = (L: number) => Math.min(2.3, L / 2 - 0.5);
const UP = -1.3;

function wing(k: MassSite, d: Door, end: number) {
  const w = d.wall, e = w.e, st = w.style, { m, lod } = k;
  const dir = d.s < e.len / 2 ? 1 : -1, inner = dir > 0 ? 0 : e.len, L = e.len;
  const U = (u: number) => inner + dir * u, u = Math.abs(d.s - inner);
  const span = (u0: number, u1: number): [number, number] => (dir > 0 ? [U(u0), U(u1)] : [U(u1), U(u0)]);
  const bx = (u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, open = 0) => { const [a, b] = span(u0, u1); m.ebox(e, a, b, y0, y1, o0, o1, open); };
  const P = (v: number, h: number, o: number) => at(e, U(v), h, o);
  const g = d.ground, y = g + d.rise + 0.015, head = g + d.rise + d.h, n = Math.max(1, Math.ceil(d.rise / 0.17)), run = (n - 1) * 0.32;
  const room = walks.get(d)?.(d.s) ?? 9, dep = Math.max(1.25, Math.min(1.7, room - run - 0.3));
  const u1 = L - 0.15, sa = u - 0.9, sb = u + 0.9;
  const ceil = head + 0.08, eave = ceil + 0.16, ro = dep + 0.12;
  const lim = Math.min(k.mass.y1, k.mass.y1 + UP - 0.15);
  const rise = Math.max(0.25, Math.min(0.6, lim - eave)), gab = Math.max(0.35, Math.min(0.5, lim - eave));
  const po = dep - 0.2;
  if (lod > 1 && !k.col) {
    m.paint(st.plinth); face(k, e, 0, L, g - 0.6, y, dep);
    m.paint(TRIM); face(k, e, 0, L, ceil, eave, ro);
    m.paint(st.roof).faceTo([P(0, eave, ro), P(L, eave, ro), P(L, eave + rise, 0), P(0, eave + rise, 0)], 0, 1, 0);
    return;
  }
  if (k.col) {
    const [a, b] = span(0, u1), [c0, c1] = span(sa, sb);
    flat(k, e, a, b, y, 0, dep, 1);
    m.faceTo([at(e, c0, y, dep), at(e, c1, y, dep), at(e, c1, g, dep + run + 0.32), at(e, c0, g, dep + run + 0.32)], 0, 1, 0);
  } else {
    dropHood(k, d, end);
    m.paint(st.plinth); bx(0, u1, g - 0.6, y - 0.08, 0, dep, 3);
    m.paint(CONC); bx(0, u1 + 0.02, y - 0.08, y, 0, dep + 0.02, 1);
    for (let i = 1; i < n; i++) bx(sa, sb, g - 0.6, y - ((y - g) * i) / n, dep + (i - 1) * 0.32, dep + i * 0.32, 1);
    const [c0, c1] = span(sa + 0.1, sb - 0.1);
    walk(k, d, c0, c1, dep + run - 0.05);
  }
  for (const v of [u1 - 0.2, sb + 0.2]) {
    m.paint(st.plinth); bx(v - 0.2, v + 0.2, y, y + 0.85, po - 0.2, po + 0.2, 3);
    if (lod === 0 && !k.col) { m.paint(CONC); bx(v - 0.23, v + 0.23, y + 0.85, y + 0.92, po - 0.23, po + 0.23); }
    m.paint(TRIM); bx(v - 0.09, v + 0.09, y + 0.85, ceil, po - 0.09, po + 0.09, 3);
  }
  m.paint(st.plinth);
  bx(sb + 0.4, u1 - 0.4, y, y + 0.6, po - 0.12, po + 0.12, 3);
  bx(u1 - 0.32, u1 - 0.08, y, y + 0.6, 0, po - 0.2, 3);
  if (k.col) return;
  m.paint(CONC); bx(sb + 0.4, u1 - 0.4, y + 0.6, y + 0.66, po - 0.15, po + 0.15, 1); bx(u1 - 0.35, u1 - 0.05, y + 0.6, y + 0.66, 0, po - 0.2, 1);

  const hip = 0.9;
  m.paint(TRIM); bx(0, L, ceil, eave, 0, ro, 2);
  m.paint(st.roof);
  m.faceTo([P(0, eave, ro + 0.04), P(L + 0.04, eave, ro + 0.04), P(L - hip, eave + rise, 0), P(0, eave + rise, 0)], 0, 1, 0);
  m.faceTo([P(L + 0.04, eave, ro + 0.04), P(L + 0.04, eave, 0), P(L - hip, eave + rise, 0)], 0, 1, 0);
  const g0 = Math.max(0.2, u - 1.25), g1 = u + 1.25, gc = (g0 + g1) / 2, gf = ro + 0.06, gb = ro * Math.max(0, 1 - gab / rise), sl = gab / ((g1 - g0) / 2);
  for (const [v, q] of [[g0, -1], [g1, 1]]) {
    const ve = v + q * 0.15, ye = eave - 0.15 * sl;
    m.paint(st.roof).faceTo([P(ve, ye + 0.03, gf + 0.15), P(gc, eave + gab + 0.03, gf + 0.15), P(gc, eave + gab + 0.03, gb), P(ve, ye + 0.03, ro)], e.tx * q * dir, 1, e.tz * q * dir);
    m.paint(TRIM).faceTo([P(ve, ye + 0.03, gf + 0.15), P(gc, eave + gab + 0.03, gf + 0.15), P(gc, eave + gab - 0.13, gf + 0.15), P(ve, ye - 0.13, gf + 0.15)], e.nx, 0, e.nz);
    m.paint(SOFFIT).faceTo([P(ve, ye - 0.13, gf + 0.15), P(gc, eave + gab - 0.13, gf + 0.15), P(gc, eave + gab - 0.13, gf), P(ve, ye - 0.13, gf)], 0, -1, 0);
  }
  m.paint(st.wall).faceTo([P(g0, eave, gf), P(g1, eave, gf), P(gc, eave + gab, gf)], e.nx, 0, e.nz);
  m.paint(TRIM); bx(g0, g1, ceil, eave, ro - 0.1, gf, 2);
  D.entrance(k, d, { kind: 'casing', width: 0.13, color: TRIM });
}

const patiosOn = (part: number, L: number) => (part === 0 ? [L / 2 - 3.3, L / 2 + 3.3] : [L / 2]);

function patio(k: MassSite, e: Edge, c: number, i: number, wall: Surf) {
  const { m, lod } = k, g = k.groundY(...pt2(e, c, 1)), y = Math.max(g + 0.1, k.mass.y0 + 0.1);
  m.paint(CONC).ebox(e, c - 1.7, c + 1.7, g - 0.6, y, 0, 1.9, 1);
  if (k.col) return;
  glazing(k, e, wall, c, y + 0.1, 1.8, 2.05, 0, 2, 1, 5 + i);
  if (lod === 0) m.paint(DARK).ebox(e, c + 0.08, c + 0.12, y + 1.0, y + 1.2, 0.065, 0.1);
}



function build(k: MassSite) {
  const { m, lod } = k, end = m.ni, part = k.mass.part, st = k.detail.style, B = k.mass.y0, top = k.mass.y1;
  const isWing = part === 1 || part === 2, upper = part === 3;
  if (part === 0) porch(k, end);
  if (isWing) for (const d of k.doors) wing(k, d, end);
  for (const w of k.detail.walls) {
    const e = w.e, fc = facing(e), front = fc > 0.9, rear = fc < -0.9, side = !front && !rear;
    if (part === 0 && !rear) continue;
    const pats = rear && !upper ? patiosOn(part, e.len) : [];
    if (lod < 2 || k.col) pats.forEach((c, i) => patio(k, e, c, i + part, st.wall));
    if (k.col) continue;
    if (isWing && front) {
      const c = e.len / 2, hw = wingHalf(e.len);
      gable(k, e, c, hw, top, 1.7, 0.55, 0.02, -(CFG.d - CFG.wf) / 2, st.wall, st.roof);
      if (lod < 2) for (const i of [-1, 0, 1]) glazing(k, e, st.wall, c + i * 1.2, top + UP, 0.85, 1.5, 0.02, 1, 2, 11 + i + part);
    }
    if (!upper && lod < 2) {
      const open: [number, number][] = [...pats.map((c): [number, number] => [c - 1.0, c + 1.0]), ...k.doors.filter((d) => d.wall === w).map((d): [number, number] => [d.s - d.w / 2, d.s + d.w / 2])].sort((p, q) => p[0] - q[0]);
      m.paint(st.plinth);
      let from = 0;
      for (const [p, q] of open) { strip(k, e, from, p, B - 0.5, B + 0.8, 0.03); from = q; }
      strip(k, e, from, e.len, B - 0.5, B + 0.8, 0.03);
    }
    if (lod > 1) continue;
    m.paint(TRIM);
    if (part === 0) strip(k, e, 0, e.len, top - 0.2, top + 0.02);
    else if (side) {
      strip(k, e, 0, e.len, top - 0.22, top);
      const gw = k.detail.roof.walls.find((q) => q.e.nx * e.nx + q.e.nz * e.nz > 0.95);
      if (gw) vent(k, e, e.len / 2, top + 0.45, 0.28, 0.75);
      if (isWing && lod === 0 && !w.runs.some((r) => r.hide > top - 0.5)) {
        const holes = D.windows(k, w), y0 = B + 0.8, y1 = top - 0.22;
        m.paint({ s: SURF.plain, c: st.wall.c });
        let u = 0;
        for (const h of [...holes].sort((p, q) => p.s0 - q.s0)) {
          face(k, e, u, h.s0, y0, y1, 0.012); face(k, e, h.s0, h.s1, y0, h.y0, 0.012); face(k, e, h.s0, h.s1, h.y1, y1, 0.012);
          u = h.s1;
        }
        face(k, e, u, e.len, y0, y1, 0.012);
        m.paint({ s: SURF.plain, c: shade(st.wall.c, 0.94) });
        for (let s = 0.6; s < e.len - 0.4; s += 0.5) {
          const h = holes.find((q) => s > q.s0 - 0.2 && s < q.s1 + 0.2);
          const segs = h ? [[B + 0.8, h.y0 - 0.2], [h.y1 + 0.2, top - 0.22]] : [[B + 0.8, top - 0.22]];
          for (const [a, b] of segs) if (b - a > 0.2) m.relief(e, s - 0.035, s + 0.035, a, b, 0.04, true);
        }
      }
    } else if (!(isWing && front)) strip(k, e, 0, e.len, top - 0.22, top);
    m.paint(TRIM);
    if (lod === 0) for (const s of [0, e.len - 0.16]) {
      const u = Math.abs(S(F, at(e, s, 0, 0)));
      if (isWing && !side && u < CFG.cw + 0.5) continue;
      strip(k, e, s, s + 0.16, upper ? B : B + 0.8, top - 0.2, 0.045);
    }
  }
}

function openEave(det: Detail, w: Wall, s0: number, s1: number) {
  const e = w.e, mix = (u: P3, v: P3, t: number): P3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
  const eaves = det.roof.eaves.flatMap((v) => {
    const a = S(e, v.q[0]), b = S(e, v.q[1]);
    if (v.rake || Math.abs(O(e, v.q[0])) > 0.3 || Math.abs(O(e, v.q[1])) > 0.3 || Math.abs(b - a) < 1) return [v];
    const piece = (t0: number, t1: number) => ({ ...v, q: [mix(v.q[0], v.q[1], t0), mix(v.q[0], v.q[1], t1), mix(v.q[3], v.q[2], t1), mix(v.q[3], v.q[2], t0)] });
    const [t0, t1] = [(s0 - a) / (b - a), (s1 - a) / (b - a)].sort((x, y) => x - y);
    return [piece(0, t0), piece(t1, 1)];
  });
  det.roof = { ...det.roof, eaves };
  w.fit?.crossings.push([s0, s1]);
}

function arrange(model: Model) {
  model.detail?.forEach((det, mi) => {
    const part = model.masses[mi].part, w = det.walls.find((q) => facing(q.e) > 0.9);
    if (!w) return;
    if (part === 1 || part === 2) { const c = w.e.len / 2, hw = wingHalf(w.e.len); openEave(det, w, c - hw, c + hw); }
    if (part === 0 && w.fit) {
      const p = w.fit.panels.find((q) => q.entered && q.depth < -0.5);
      if (!p) return;
      p.s0 = 0; p.s1 = w.e.len; p.win = undefined; p.id = 0;
      w.fit.cuts = [{ s0: 0, s1: w.e.len, y0: -1e4, y1: model.masses[mi].y1 + 1 }];
      for (const o of det.walls) if (Math.abs(facing(o.e)) < 0.1) {
        const a = -O(F, at(o.e, 0, 0, 0)), b = -O(F, at(o.e, o.e.len, 0, 0));
        const s = (d: number) => ((d - a) / (b - a)) * o.e.len, [s0, s1] = [s(-0.5), s(CFG.dep)].sort((x, y) => x - y);
        o.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
        o.fit.cuts.push({ s0, s1, y0: -1e4, y1: model.masses[mi].y1 + 1 });
      }
    }
  });
}

export default {
  id: 'osm:way/1312435600',
  arrange(city, model, reg) {
    arrange(model);
    D.prepare(city, model, reg, { doors: 'none' });
    for (const d of model.doors ?? []) {
      const e = d.wall.e;
      const reach = (s: number) => {
        for (let o = 0.5; o <= 9; o += 0.5) {
          const [x, z] = pt2(e, s, o);
          const h = city.geo.roadsNear(x, z, 6).find((r) => r.dist < r.road.width / 2 + 0.5);
          if (!h) continue;
          const across = Math.max(0.5, Math.abs(h.dx * e.nz - h.dz * e.nx));
          return o + (h.dist - h.road.width / 2) / across;
        }
        return 0;
      };
      const mid = reach(d.s);
      if (mid) walks.set(d, (s) => { const r = reach(s); return r && Math.abs(r - mid) < 1.5 ? r : mid; });
    }
  },
  draw: build,
  collide: build,
} satisfies Site;
