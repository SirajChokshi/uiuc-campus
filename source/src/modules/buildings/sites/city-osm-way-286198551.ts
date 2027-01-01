import { MODE, SURF, at, pt2, shade, type Door, type Edge, type MassSite, type Model, type Site, type Surf, type Wall } from './_api.ts';

const STONE: Surf = { s: SURF.dressed, c: 0xcfc8b8 };
const BUFF: Surf = { s: SURF.dressed, c: 0xc9bda0 };
const FRAME: Surf = { s: SURF.plain, c: 0x26302e };
const PANE: Surf = { s: SURF.plain, c: 0xcfcbb4 };
const PANE_AFAR: Surf = { s: SURF.plain, c: 0xb9b6a2 };
const GRID: Surf = { s: SURF.plain, c: 0x9d9a8a };
const NICHE: Surf = { s: SURF.plain, c: 0x4a332b };
const TEAL: Surf = { s: SURF.plain, c: 0x1f8070 };
const TEAL_D: Surf = { s: SURF.plain, c: 0x13584d };
const PAVE: Surf = { s: SURF.concrete, c: 0xb0aca3 };
const IRON: Surf = { s: SURF.metal, c: 0x1c1c1d };

type Pt = [number, number];
interface Hole { s0: number; s1: number; y0: number; y1: number; arch: boolean; kind: 'win' | 'niche' | 'door' | 'low' }

const tone = (b: Surf, f: number): Surf => ({ s: b.s, c: shade(b.c, f) });

const quad = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => { if (b - a > 0.005 && y1 - y0 > 0.005) k.m.wall(e, a, b, y0, y1, a, y0, o); };
const poly = (k: MassSite, e: Edge, p: Pt[], o: number) => k.m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
function edgeFace(k: MassSite, e: Edge, p: Pt, q: Pt, o0: number, o1: number, g = 1) {
  const ds = q[0] - p[0], dy = q[1] - p[1];
  k.m.faceTo([at(e, p[0], p[1], o0), at(e, q[0], q[1], o0), at(e, q[0], q[1], o1), at(e, p[0], p[1], o1)], -e.tx * dy * g, ds * g, -e.tz * dy * g);
}
function block(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number) {
  if (b - a < 0.02 || y1 - y0 < 0.02) return;
  if (k.lod === 0) k.m.relief(e, a, b, y0, y1, d);
  else quad(k, e, a, b, y0, y1, k.lod === 2 ? d + 0.06 : d);
}
function arc(c: number, y: number, r: number, n: number): Pt[] {
  return Array.from({ length: n + 1 }, (_, i): Pt => { const t = Math.PI * (1 - i / n); return [c + r * Math.cos(t), y + r * Math.sin(t)]; });
}

const hole = (c: number, w: number, y0: number, y1: number, arch = false, kind: Hole['kind'] = 'win'): Hole => ({ s0: c - w / 2, s1: c + w / 2, y0, y1, arch, kind });
const SILL = 5.4, HEAD = 8.8, TALL = 1.15;
const BAY = 3.75, INNER = 3.0, ARCH_SILL = 6.9, ARCH_HEAD = 8.75, PITCH = 1.12;
const WEST0 = 6.4, WEST_BAY = 5.6, WEST_N = 4;

function layout(w: Wall, base: number, part: number): Hole[] {
  const e = w.e, out: Hole[] = [], c = e.len / 2;
  const tall = (s: number) => out.push(hole(s, TALL, base + SILL, base + HEAD));
  if (part === 4) {
    if (e.nx < -0.9) out.push(hole(c, 1.3, base + 1.35, base + 2.95, false, 'low'));
    return out;
  }
  if (e.nz < -0.9) {
    for (const d of [-7.85, -5.25, 5.25, 7.85]) tall(c + d);
    for (let i = -2; i <= 2; i++) out.push(hole(c + i * PITCH, 0.72, base + ARCH_SILL, base + ARCH_HEAD, true));
    out.push(hole(c, 3.6, base - 0.3, base + 2.6, false, 'door'));
  } else if (e.nx < -0.9) {
    tall(1.9); tall(4.5);
    for (let i = 0; i < WEST_N; i++) {
      const m = WEST0 + (i + 0.5) * WEST_BAY;
      for (const g of [-1, 1]) out.push(hole(m + g * 1.15, 1.15, base + 5.0, base + 8.4, true));
      for (let j = -2; j <= 2; j++) out.push(hole(m + j * 0.95, 0.55, base + 9.0, base + 9.95, true, 'niche'));
    }
  }
  return out;
}

function cutHoles(model: Model) {
  model.masses.forEach((q, i) => {
    if (q.part !== 1 && q.part !== 4) return;
    for (const w of model.detail![i].walls) {
      const hs = layout(w, model.base, q.part);
      if (!hs.length) continue;
      const fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
      for (const h of hs) if (h.kind !== 'niche') fit.cuts.push({ s0: h.s0, s1: h.s1, y0: h.y0, y1: h.y1 });
    }
  });
}

 
function heal(k: MassSite, w: Wall): boolean {
  const m = k.m, e = w.e, f = m.f, wall = w.style.wall, fit = w.fit;
  if (m.facade || !fit || fit.panels.length || fit.cuts.some((c) => c.coat)) return false;
  const on = (v: number) => {
    const i = v * 10, c = v * 4;
    if (f[i + 9] !== 0 || m.c[c + 3] !== wall.s || ((m.c[c] << 16) | (m.c[c + 1] << 8) | m.c[c + 2]) !== wall.c) return false;
    if (f[i + 3] * e.nx + f[i + 5] * e.nz < 0.9999) return false;
    const dx = f[i] - e.a[0], dz = f[i + 2] - e.a[1], s = dx * e.tx + dz * e.tz;
    return Math.abs(dx * e.nx + dz * e.nz) < 0.01 && s > -0.01 && s < e.len + 0.01;
  };
  const runs = w.runs.filter((r) => r.hide < k.top - 0.05).map((r) => ({ s0: r.s0, s1: r.s1, lo: Infinity, hi: -Infinity, area: 0 }));
  let first = -1, last = -1, bay = 0;
  for (let i = m.ni - 6; i >= Math.max(0, m.ni - 3000); i -= 6) {
    const a = m.idx[i], b = m.idx[i + 2];
    if (!on(a) || !on(b)) { if (last >= 0) break; continue; }
    if (last < 0) last = i + 6;
    first = i; bay = f[a * 10 + 8];
    const s0 = (f[a * 10] - e.a[0]) * e.tx + (f[a * 10 + 2] - e.a[1]) * e.tz, s1 = (f[b * 10] - e.a[0]) * e.tx + (f[b * 10 + 2] - e.a[1]) * e.tz;
    const y0 = f[a * 10 + 1], y1 = f[b * 10 + 1], r = runs.find((q) => s0 > q.s0 - 0.01 && s1 < q.s1 + 0.01);
    if (!r || s1 <= s0 || y1 <= y0) return false;
    r.lo = Math.min(r.lo, y0); r.hi = Math.max(r.hi, y1); r.area += (s1 - s0) * (y1 - y0);
  }
  if (first < 0) return false;
  for (const r of runs) {
    let open = 0;
    for (const c of fit.cuts) open += Math.max(0, Math.min(c.s1, r.s1) - Math.max(c.s0, r.s0)) * Math.max(0, Math.min(c.y1, r.hi) - Math.max(c.y0, r.lo));
    if (!(Math.abs((r.s1 - r.s0) * (r.hi - r.lo) - open - r.area) < 0.5)) return false;
  }
  m.idx.copyWithin(first, last, m.ni); m.ni -= last - first;
  m.paint(wall, 0, bay);
  for (const r of runs) m.wall(e, r.s0, r.s1, r.lo, r.hi, r.s0, r.lo - k.mass.y0);
  return true;
}

function afar(k: MassSite, w: Wall, h: Hole, fill: Surf, o = 0) {
  const m = k.m, e = w.e, { s0, s1, y0, y1 } = h;
  if (h.kind === 'low') { k.pane(e, s0, s1, y0, y1, 0, { ...w.style.win, frame: FRAME.c }, MODE.punched); return; }
  if (h.kind === 'door') { m.paint(fill); quad(k, e, s0, s1, y0, y1, o); return; }
  if (k.lod === 2 || !h.arch) {
    m.paint(PANE_AFAR);
    if (k.lod === 1) { quad(k, e, s0, s1, y0, y1 - 0.1, o); m.paint(FRAME); quad(k, e, s0, s1, y1 - 0.1, y1, o); }
    else quad(k, e, s0, s1, y0, y1, o);
    return;
  }
  const c = (s0 + s1) / 2, r = (s1 - s0) / 2, y = y1 - r, A = arc(c, y, r, 4);
  if (!o) { m.paint(w.style.wall); poly(k, e, [A[0], A[1], A[2], [s0, y1]], 0); poly(k, e, [A[2], A[3], A[4], [s1, y1]], 0); }
  m.paint(PANE_AFAR);
  poly(k, e, [[s0, y0], [s1, y0], A[4], A[3], A[2], A[1], A[0]], o);
}

function opening(k: MassSite, w: Wall, h: Hole, depth: number, lift = 0) {
  const m = k.m, e = w.e, brick = w.style.wall, { s0, s1, y0, y1 } = h;
  const c = (s0 + s1) / 2, r = (s1 - s0) / 2, spring = h.arch ? y1 - r : y1;
  const fill = h.kind === 'niche' ? NICHE : h.kind === 'door' ? TEAL : PANE;
  if (k.lod > 0) { afar(k, w, h, fill, lift); return; }
  const n = e.nz < -0.9 ? 8 : 6;
  const deep = depth, o = -deep;
  const A = h.arch ? arc(c, spring, r, n) : [];
  if (h.arch) {
    m.paint(brick);
    for (let i = 0; i < n; i++) {
      poly(k, e, [A[i], A[i + 1], [i < n / 2 ? s0 : s1, y1]], 0);
    }
  }
  if (deep > 0) {
    m.paint(tone(brick, 0.85));
    edgeFace(k, e, [s0, spring], [s0, y0], o, 0);
    edgeFace(k, e, [s1, y0], [s1, spring], o, 0);
    if (h.kind !== 'door') edgeFace(k, e, [s0, y0], [s1, y0], o, 0);
    if (h.arch) for (let i = 0; i < n; i++) edgeFace(k, e, A[i], A[i + 1], o, 0, -1);
    else edgeFace(k, e, [s1, y1], [s0, y1], o, 0);
  }
  if (h.kind === 'low') {
    k.pane(e, s0, s1, y0, y1, o, { ...w.style.win, frame: FRAME.c }, MODE.punched);
    return;
  }
  m.paint(fill);
  if (h.arch) poly(k, e, [[s0, y0], [s1, y0], ...[...A].reverse()], o);
  else quad(k, e, s0, s1, y0, y1, o);
  const f = o + 0.02;
  if (h.kind === 'door') {
    const g = k.model.base;
    m.paint(TEAL_D);
    quad(k, e, c - 0.025, c + 0.025, y0, y1, f);
    quad(k, e, s0, s1, y1 - 0.08, y1, f);
    quad(k, e, s0, s0 + 0.08, y0, y1, f);
    quad(k, e, s1 - 0.08, s1, y0, y1, f);
    if (k.lod === 0) {
      for (let i = 1; i < 8; i++) if (i !== 4) { const s = s0 + (i * (s1 - s0)) / 8; quad(k, e, s - 0.012, s + 0.012, y0, y1 - 0.08, f); }
      quad(k, e, s0 + 0.08, s1 - 0.08, g + 0.9, g + 0.93, f);
      m.paint(IRON); quad(k, e, c + 0.1, c + 0.15, g + 1.0, g + 1.25, f + 0.01);
    }
    return;
  }
  const t = 0.08;
  if (k.lod === 0) {
    m.paint(GRID);
    const cols = h.arch ? 2 : 3, rows = Math.round((spring - y0) / 0.5);
    for (let i = 1; i < cols; i++) { const s = s0 + (i * (s1 - s0)) / cols; quad(k, e, s - 0.011, s + 0.011, y0, y1 - t / 2, o + 0.01); }
    for (let i = 1; i < rows + (h.arch ? 1 : 0); i++) { const y = y0 + (i * (spring - y0)) / rows; quad(k, e, s0 + t, s1 - t, y - 0.011, y + 0.011, o + 0.01); }
  }
  m.paint(FRAME);
  quad(k, e, s0, s0 + t, y0, spring, f);
  quad(k, e, s1 - t, s1, y0, spring, f);
  quad(k, e, s0 + t, s1 - t, y0, y0 + t * 1.3, f);
  if (h.arch) {
    const B = arc(c, spring, r - t, n);
    for (let i = 0; i < n; i++) poly(k, e, [A[i], A[i + 1], B[i + 1], B[i]], f);
  } else quad(k, e, s0 + t, s1 - t, y1 - t, y1, f);
}

function niche(k: MassSite, e: Edge, h: Hole, brick: Surf) {
  if (k.lod === 2) return;
  if (k.lod === 1) { k.m.paint(NICHE); quad(k, e, h.s0, h.s1, h.y0, h.y1 - 0.1, 0.05); return; }
  const c = (h.s0 + h.s1) / 2, r = (h.s1 - h.s0) / 2, y = h.y1 - r, n = 4, A = arc(c, y, r, n);
  k.m.paint(NICHE);
  poly(k, e, [[h.s0, h.y0], [h.s1, h.y0], ...[...A].reverse()], 0.015);
  const B = arc(c, y, r + 0.12, n), d = 0.09;
  k.m.paint(tone(brick, 1.05));
  for (let i = 0; i < n; i++) { poly(k, e, [A[i], A[i + 1], B[i + 1], B[i]], d); edgeFace(k, e, A[i], A[i + 1], 0, d, -1); }
  quad(k, e, h.s0 - 0.12, h.s0, h.y0, y, d);
  quad(k, e, h.s1, h.s1 + 0.12, h.y0, y, d);
  edgeFace(k, e, [h.s0, y], [h.s0, h.y0], 0, d);
  edgeFace(k, e, [h.s1, h.y0], [h.s1, y], 0, d);
}

function ring(k: MassSite, e: Edge, h: Hole, brick: Surf) {
  if (k.lod > 0) return;
  const c = (h.s0 + h.s1) / 2, r = (h.s1 - h.s0) / 2, y = h.y1 - r, n = e.nz < -0.9 ? 8 : 6, A = arc(c, y, r, n), B = arc(c, y, r + 0.14, n);
  k.m.paint(tone(brick, 1.12));
  for (let i = 0; i < n; i++) {
    poly(k, e, [A[i], A[i + 1], B[i + 1], B[i]], 0.03);
    edgeFace(k, e, A[i], A[i + 1], 0, 0.03, -1);
  }
}

 
function cornice(k: MassSite, e: Edge, p: Pt, q: Pt, o: number, brick: Surf, back = -0.35) {
  const m = k.m, dn = (a: Pt, d: number): Pt => [a[0], a[1] - d];
  const band = (d0: number, d1: number, oo: number) => poly(k, e, [dn(p, d1), dn(q, d1), dn(q, d0), dn(p, d0)], oo);
  const co = o + (k.lod === 2 ? 0.1 : 0.07);
  m.paint(STONE);
  band(-0.04, 0.16, co);
  if (k.lod === 2) return;
  edgeFace(k, e, dn(p, -0.04), dn(q, -0.04), back, co);
  if (k.lod === 0) edgeFace(k, e, dn(p, 0.16), dn(q, 0.16), o, co, -1);
  m.paint(tone(brick, k.lod ? 0.75 : 0.55));
  band(0.16, 0.46, o + 0.015);
  if (k.lod > 0) return;
  m.paint(tone(brick, 1.05));
  const n = Math.max(1, Math.round((q[0] - p[0]) / 0.26));
  for (let i = 0; i < n; i++) {
    const s = p[0] + ((i + 0.5) * (q[0] - p[0])) / n, y = p[1] + ((q[1] - p[1]) * (s - p[0])) / (q[0] - p[0]);
    const a = s - 0.06, z = s + 0.06, lo = y - 0.46, hi = y - 0.16;
    quad(k, e, a, z, lo, hi, o + 0.06);
    if (e.nx < -0.9) continue;
    edgeFace(k, e, [a, lo], [a, hi], o, o + 0.06);
    edgeFace(k, e, [z, hi], [z, lo], o, o + 0.06);
  }
}

 
function bayAfar(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, brick = w.style.wall, c = e.len / 2, b = k.model.base, top = k.top, d = 0.2;
  const sh = top + 0.3, pk = top + 0.95, x = 2.75, spring = b + 8.55, head = spring + 0.7;
  m.paint(brick);
  if (k.lod === 2) {
    quad(k, e, c - BAY, c + BAY, top - 0.1, sh, d);
    poly(k, e, [[c - x, sh], [c + x, sh], [c + 0.45, pk], [c - 0.45, pk]], d);
    return;
  }
  for (const [a, z] of [[c - BAY, c - INNER], [c + INNER, c + BAY]]) quad(k, e, a, z, b - 0.6, sh, d);
  edgeFace(k, e, [c - INNER, spring], [c - INNER, b - 0.6], 0, d);
  edgeFace(k, e, [c + INNER, b - 0.6], [c + INNER, spring], 0, d);
  quad(k, e, c - INNER, c + INNER, head, sh, d);
  poly(k, e, [[c - INNER, spring], [c - INNER + 0.7, head], [c - INNER, head]], d);
  poly(k, e, [[c + INNER, spring], [c + INNER, head], [c + INNER - 0.7, head]], d);
  const P: Pt[] = [[c - x, sh], [c + x, sh], [c + 0.45, pk], [c - 0.45, pk]];
  poly(k, e, P, d);
  m.faceTo([at(e, c - BAY, top - 0.6, -0.35), at(e, c + BAY, top - 0.6, -0.35), at(e, c + BAY, sh, -0.35), at(e, c - BAY, sh, -0.35)], -e.nx, 0, -e.nz);
  m.faceTo(P.map(([s, y]) => at(e, s, y, -0.35)), -e.nx, 0, -e.nz);
  m.paint(tone(brick, 0.8)); edgeFace(k, e, [c + INNER - 0.7, head], [c - INNER + 0.7, head], 0, d);
  const y = b + ARCH_SILL;
  m.paint(BUFF); quad(k, e, c - 2 * PITCH - 0.42, c + 2 * PITCH + 0.42, y - 0.12, y, 0.07);
  m.paint(tone(brick, 0.78));
  for (let i = -2; i <= 2; i++) quad(k, e, c + i * PITCH - 0.36, c + i * PITCH + 0.36, y - 1.35, y - 0.12, 0.012);
  const line: Pt[] = [[c - BAY, sh], [c - x, sh], [c - 0.45, pk], [c + 0.45, pk], [c + x, sh], [c + BAY, sh]];
  for (let i = 0; i < line.length - 1; i++) cornice(k, e, line[i], line[i + 1], d, brick, -0.4);
}

function bay(k: MassSite, w: Wall) {
  if (k.lod > 0) { bayAfar(k, w); return; }
  const m = k.m, e = w.e, brick = w.style.wall, c = e.len / 2, b = k.model.base, top = k.top;
  const d = 0.2, foot = b + 3.0;
  const shoulder = top + 0.3, peak = top + 0.85, crown = top + 1.0, sh = 2.75, cr = 0.45;
  const prof: Pt[] = [[c - BAY, shoulder], [c - sh, shoulder], [c - sh, shoulder + 0.18], [c - cr, peak], [c - cr, crown], [c + cr, crown], [c + cr, peak], [c + sh, shoulder + 0.18], [c + sh, shoulder], [c + BAY, shoulder]];
  const spring = b + 8.55, rise = 0.75, n = k.lod === 0 ? 16 : k.lod === 1 ? 6 : 4;
  const head = (hw: number, up: number): Pt[] => Array.from({ length: n + 1 }, (_, i): Pt => {
    const t = Math.PI * (1 - i / n), cs = Math.cos(t), sn = Math.sin(t);
    return [c + hw * Math.sign(cs) * Math.abs(cs) ** 0.55, spring + (rise + up) * Math.max(0, sn) ** 0.8];
  });
  const H = head(INNER, 0);
  const topAt = (s: number) => {
    const x = Math.abs(s - c);
    return x > sh ? shoulder : x < cr ? crown : peak + ((shoulder + 0.18 - peak) * (x - cr)) / (sh - cr);
  };
  m.paint(brick);
  for (const g of [-1, 1]) {
    const a = g < 0 ? c - BAY : c + INNER, z = g < 0 ? c - INNER : c + BAY;
    if (k.lod === 2) quad(k, e, a, z, b - 0.6, shoulder, d);
    else m.ebox(e, a, z, b - 0.6, shoulder, -0.35, d, 1);
  }
  const xs = [...new Set([...H.map((p) => p[0]), c - sh, c - cr, c + cr, c + sh])].sort((p, q) => p - q);
  const under = (s: number) => {
    for (let i = 0; i < n; i++) if (s <= H[i + 1][0] + 1e-6) { const t = (s - H[i][0]) / Math.max(1e-6, H[i + 1][0] - H[i][0]); return H[i][1] + (H[i + 1][1] - H[i][1]) * t; }
    return spring;
  };
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], z = xs[i + 1];
    if (z - a < 1e-4) continue;
    const mid = (a + z) / 2, T = (s: number) => topAt(s + (mid - s) * 1e-4);
    poly(k, e, [[a, under(a)], [z, under(z)], [z, T(z)], [a, T(a)]], d);
  }
  for (let i = 0; i < prof.length - 1; i++) {
    const [a, ya] = prof[i], [z, yz] = prof[i + 1];
    if (z - a < 0.01) continue;
    if (k.lod < 2) m.faceTo([at(e, a, top - 0.6, -0.35), at(e, z, top - 0.6, -0.35), at(e, z, yz, -0.35), at(e, a, ya, -0.35)], -e.nx, 0, -e.nz);
  }
  for (const s of [c - sh, c - cr, c + cr, c + sh]) {
    const lo = topAt(s + Math.sign(s - c) * 0.001), hi = topAt(s - Math.sign(s - c) * 0.001), g = Math.sign(s - c);
    m.faceTo([at(e, s, lo, d), at(e, s, lo, -0.35), at(e, s, hi, -0.35), at(e, s, hi, d)], e.tx * g, 0, e.tz * g);
  }
  if (k.lod < 2) {
    m.paint(tone(brick, 0.8));
    for (let i = 0; i < n; i++) edgeFace(k, e, H[i], H[i + 1], 0, d, -1);
    const R1 = head(INNER + 0.16, 0.16), R2 = head(INNER + 0.32, 0.32);
    const mould = (I: Pt[], O: Pt[], oo: number, f: number, hw: number) => {
      m.paint(tone(brick, f));
      for (let i = 0; i < n; i++) {
        poly(k, e, [I[i], I[i + 1], O[i + 1], O[i]], oo);
        if (k.lod === 0) { edgeFace(k, e, I[i], I[i + 1], d, oo, -1); edgeFace(k, e, O[i], O[i + 1], d, oo); }
      }
      const t = Math.abs(I[0][0] - O[0][0]);
      for (const a of [c - hw - t, c + hw]) {
        if (k.lod === 0) m.ebox(e, a, a + t, foot, spring, d, oo, 2); else quad(k, e, a, a + t, foot, spring, oo);
      }
    };
    mould(H, R1, d + 0.05, 1.1, INNER);
    if (k.lod === 0) mould(R1, R2, d + 0.025, 0.9, INNER + 0.16);
    m.paint(tone(brick, 0.92));
    block(k, e, c - INNER, c + INNER, foot - 0.12, foot, 0.08);
    for (let i = -2; i <= 2; i++) {
      const s = c + i * PITCH, y = b + ARCH_SILL;
      m.paint(BUFF); block(k, e, s - 0.42, s + 0.42, y - 0.12, y, 0.07);
      m.paint(tone(brick, 0.78)); quad(k, e, s - 0.36, s + 0.36, y - 1.35, y - 0.12, 0.012);
      if (k.lod === 0) {
        m.paint(tone(brick, 1.05));
        m.relief(e, s - 0.46, s - 0.36, y - 1.45, y - 0.12, 0.05);
        m.relief(e, s + 0.36, s + 0.46, y - 1.45, y - 0.12, 0.05);
        m.relief(e, s - 0.46, s + 0.46, y - 1.45, y - 1.35, 0.05);
        m.paint(tone(brick, 0.55)); quad(k, e, s - 0.36, s + 0.36, y - 1.35, y - 1.12, 0.02);
        quad(k, e, s - 0.36, s + 0.36, y - 0.2, y - 0.12, 0.02);
      }
    }
    m.paint(tone(brick, 0.72));
    for (const g of [-1, 1]) { const s = c + g * (BAY - 0.22); quad(k, e, s - 0.18, s + 0.18, b + 8.2, b + 8.45, d + 0.01); }
  }
  for (let i = 0; i < prof.length - 1; i++) if (prof[i + 1][0] - prof[i][0] > 0.01) cornice(k, e, prof[i], prof[i + 1], d, brick, -0.4);
}

function gym(k: MassSite) {
  const m = k.m, b = k.model.base;
  for (const w of k.detail.walls) {
    const e = w.e, brick = w.style.wall, L = e.len, c = L / 2, hs = layout(w, b, 1);
    const lift = k.lod && hs.length && heal(k, w) ? (k.lod === 2 ? 0.08 : 0.03) : 0;
    for (const h of hs) {
      if (h.kind === 'niche') { niche(k, e, h, brick); continue; }
      opening(k, w, h, h.kind === 'door' ? 0.22 : 0.18, lift);
      if (h.arch && h.kind === 'win') ring(k, e, h, brick);
      if (h.kind === 'win' && k.lod === 0 && !(h.arch && e.nz < -0.9)) {
        m.paint(FRAME); m.relief(e, h.s0 - 0.03, h.s1 + 0.03, h.y0 - 0.07, h.y0, 0.05, true);
        if (!h.arch) { m.paint(tone(brick, 0.72)); quad(k, e, h.s0 - 0.05, h.s1 + 0.05, h.y1, h.y1 + 0.22, 0.012); }
      }
    }
    const course = (a: number, z: number) => { if (k.lod < 2) { m.paint(tone(brick, 0.75)); quad(k, e, a, z, b + 9.45, b + 9.67, 0.012); } };
    const water = (a: number, z: number) => { if (k.lod === 2) return; m.paint(STONE); block(k, e, a, z, b + 2.8, b + 3.1, 0.06); };
    if (e.nz < -0.9 && k.lod === 0) k.signs.push({ text: 'DON MOYER', lines: ['DON MOYER', 'BOYS & GIRLS CLUB'], p: at(e, c + 6.55, b + 4.35, 0.06), nx: e.nx, nz: e.nz, w: 4.2, h: 1.15, fg: 0x2f5f86, bg: 0xd8d6cc, serif: false, lit: false });
    if (e.nz < -0.9) {
      bay(k, w);
      cornice(k, e, [0, k.top], [c - BAY, k.top], 0, brick);
      cornice(k, e, [c + BAY, k.top], [L, k.top], 0, brick);
      course(0, c - BAY); course(c + BAY, L);
      water(c + BAY, L);
      m.paint(STONE);
      if (k.lod === 0) for (const g of [-1, 1]) block(k, e, c + g * 1.9 - 0.14, c + g * 1.9 + 0.14, b + 2.55, b + 2.83, 0.04);
    } else if (e.nx < -0.9) {
      cornice(k, e, [0, k.top], [L, k.top], 0, brick);
      course(0, WEST0 - 0.3);
      water(0, L);
      if (k.lod === 0) for (let i = 0; i <= WEST_N; i++) {
        const s = WEST0 + i * WEST_BAY;
        m.paint(tone(brick, 1.04)); block(k, e, s - 0.28, s + 0.28, b + 3.1, k.top - 0.46, 0.14);
      }
    } else {
      m.paint(STONE);
      if (k.lod < 2 && e.nx > 0.9) block(k, e, 0, L, k.top - 0.2, k.top + 0.03, 0.06);
    }
  }
}

function lowWindow(k: MassSite) {
  for (const w of k.detail.walls) for (const h of layout(w, k.model.base, 4)) {
    opening(k, w, h, 0.14);
    if (k.lod > 0) continue;
    const e = w.e, t = 0.13;
    k.m.paint(BUFF);
    block(k, e, h.s0 - t, h.s0, h.y0 - t, h.y1 + t, 0.03);
    block(k, e, h.s1, h.s1 + t, h.y0 - t, h.y1 + t, 0.03);
    block(k, e, h.s0, h.s1, h.y1, h.y1 + t, 0.03);
    block(k, e, h.s0, h.s1, h.y0 - t, h.y0, 0.05);
  }
}

 
function stair(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, c = d.s, top = d.ground + d.rise, land = 4.6, tread = 0.36, n = 4;
  const p = pt2(e, c, land + n * tread), g = Math.min(d.ground, k.groundY(p[0], p[1])), r = (top - g) / n;
  const hw = 2.45, end = land + (n - 1) * tread, a = c - hw, b = c + hw;
  m.paint(PAVE);
  if (k.col) {
    m.ebox(e, c - 3.2, c + 3.2, g - 0.5, top, 0, land, 1);
    m.faceTo([at(e, a, top, land), at(e, b, top, land), at(e, b, g, end + tread), at(e, a, g, end + tread)], 0, 1, 0);
    for (const [s, f] of [[a, -1], [b, 1]]) m.faceTo([at(e, s, g - 0.5, land), at(e, s, top, land), at(e, s, g, end + tread), at(e, s, g - 0.5, end + tread)], e.tx * f, 0, e.tz * f);
    return;
  }
  if (k.lod > 0) {
    m.faceTo([at(e, c - 3.22, top + 0.01, 0), at(e, c + 3.22, top + 0.01, 0), at(e, c + 3.22, top + 0.01, land), at(e, c - 3.22, top + 0.01, land)], 0, 1, 0);
    m.faceTo([at(e, a, top, land), at(e, b, top, land), at(e, b, g, end + tread), at(e, a, g, end + tread)], 0, 1, 0);
    if (k.lod === 2) return;
    const Q = (s: number, o: number) => { const q = at(e, s, 0, o); q[1] = k.groundY(q[0], q[2]) + 0.09; return q; };
    m.faceTo([Q(a - 0.6, end), Q(b + 0.6, end), Q(b + 0.6, 7.2), Q(a - 0.6, 7.2)], 0, 1, 0);
    m.paint(IRON);
    for (const s of [-1, 1]) {
      const x = c + s * (hw - 0.15), u = land - 0.35, v = end + 0.1, y0 = top + 0.9, y1 = g + r * 0.7 + 0.9;
      const rail = [at(e, x, y0 - 0.05, u), at(e, x, y1 - 0.05, v), at(e, x, y1 + 0.05, v), at(e, x, y0 + 0.05, u)];
      m.faceTo(rail, e.tx, 0, e.tz); m.faceTo(rail, -e.tx, 0, -e.tz);
    }
    return;
  }
  m.ebox(e, c - 3.22, c + 3.22, g - 0.8, top + 0.01, -0.05, land, 1);
  for (let i = 1; i < n; i++) m.ebox(e, a, b, g - 0.8, top - i * r, land + (i - 1) * tread, land + i * tread, 1);
  const P = (s: number, o: number) => { const q = at(e, s, 0, o); q[1] = k.groundY(q[0], q[2]) + 0.09; return q; };
  m.faceTo([P(a - 0.6, end), P(b + 0.6, end), P(b + 0.6, 7.2), P(a - 0.6, 7.2)], 0, 1, 0);
  m.paint(IRON);
  for (const s of [-1, 1]) {
    const x = c + s * (hw - 0.15), u = land - 0.35, v = end + 0.1, H = 0.9, y0 = top + H, y1 = g + r * 0.7 + H;
    m.beam(at(e, x, top, u), at(e, x, y0, u), 0.045);
    m.beam(at(e, x, g + r * 0.5, v - 0.15), at(e, x, y1 + ((y0 - y1) * 0.15) / (v - u), v - 0.15), 0.045);
    for (const dy of k.lod ? [0] : [0, -0.3]) m.beam(at(e, x, y0 + dy, u), at(e, x, y1 + dy, v), 0.045);
  }
}

export default {
  id: 'osm:way/286198551',
  keepCorrections: true,
  arrange(city, model, reg) {
    cutHoles(model);
    const d = model.doors?.find((o) => o.main);
    const fit = d?.wall.fit, glass = fit?.panels[0];
    if (fit && glass) fit.bands = fit.bands.filter((q) => q.y0 > glass.y1 || q.s1 < glass.s0 + 0.1 || q.s0 > glass.s1 - 0.1);
    if (d) (model.terraces ??= []).push({ at: pt2(d.wall.e, d.s, 2), tx: d.wall.e.tx, tz: d.wall.e.tz, hw: 3, hd: 2 });
  },
  draw(k) {
    const p = k.mass.part;
    if (p === 1) gym(k);
    else if (p === 4) lowWindow(k);
    else if (p === 0) { const d = k.doors.find((o) => o.main); if (d) stair(k, d); }
  },
  collide(k) {
    if (k.mass.part === 0) { const d = k.doors.find((o) => o.main); if (d) stair(k, d); }
  },
} satisfies Site;
