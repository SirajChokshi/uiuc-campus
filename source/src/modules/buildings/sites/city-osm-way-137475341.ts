
import { MODE, SURF, at, cloneStyle, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xeceeea };
const CAP: Surf = { s: SURF.plain, c: 0xd9dedd };
const VENT: Surf = { s: SURF.louver, c: 0xaeb4b4 };
const RAIL: Surf = { s: SURF.plain, c: 0xdfe3e2 };
const UNIT: Surf = { s: SURF.plain, c: 0xd4d5d0 };
const GRILLE: Surf = { s: SURF.louver, c: 0x5d6163 };
const PAD: Surf = { s: SURF.concrete, c: 0xa8a69e };

const PITCH = 0.6, PADV = 0.3;
const SASH = 2.3, UNDER = 0.6;

interface Sash { a: number; b: number; id: number }
interface End { sashes: Sash[]; door: Door }
const ends = new WeakMap<Wall, End>();

const isRange = (k: MassSite) => k.mass.part < 2;
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const open = (k: MassSite, w: Wall) => w.runs.filter((r) => !(r.hide > k.mass.y0 + 0.5));

function bays(w: Wall, s0: number, s1: number) {
  const L = s1 - s0, n = Math.max(1, Math.floor(L / w.style.bay + 0.5)), bw = Math.min(w.style.bay, L / n);
  return { n, bw, a: s0 + (L - bw * n) / 2 };
}

function bar(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number, lite = true) {
  if (b - a < 0.01 || y1 - y0 < 0.01) return;
  if (k.lod === 0) k.m.relief(e, a, b, y0, y1, d, lite);
  else k.m.wall(e, a, b, y0, y1, 0, 0, d);
}

function unlamp(k: MassSite, d: Door) {
  if (k.lod) return;
  const m = k.m, f = m.f, e = d.wall.e, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8;
  const inside = (i: number) => {
    const v = i * 10, sf = m.c[i * 4 + 3], dx = f[v] - e.a[0], dz = f[v + 2] - e.a[1], o = dx * e.nx + dz * e.nz;
    return (sf === SURF.lamp || sf === SURF.metal) && Math.abs(dx * e.tx + dz * e.tz - s) < 0.12 && f[v + 1] > y - 0.03 && f[v + 1] < y + 0.39 && o > -0.03 && o < 0.28;
  };
  for (let i = m.ni - 3; i >= 0; i -= 3) if (inside(m.idx[i]) && inside(m.idx[i + 1]) && inside(m.idx[i + 2])) m.idx[i + 1] = m.idx[i + 2] = m.idx[i];
}

function door(k: MassSite, d: Door) {
  const { m, lod } = k, e = d.wall.e, y = d.ground + d.rise, a = d.s - d.w / 2, b = d.s + d.w / 2, t = y + d.h, o = 0.115;
  const leaves = d.w < 1.5 ? 1 : 2, lw = d.w / leaves, low = y + 0.85;
  m.paint(WHITE);
  const flat = (p: number, q: number, u: number, v: number) => m.wall(e, p, q, u, v, 0, 0, o);
  flat(a, b, y + 0.04, low);
  if (lod) return;
  flat(a, b, t - 0.1, t);
  for (let i = 0; i < leaves; i++) {
    const p = a + i * lw, q = p + lw;
    flat(p, p + 0.11, low, t - 0.1); flat(q - 0.11, q, low, t - 0.1);
    const cols = lw > 0.95 ? 3 : 2, inner = lw - 0.22;
    for (let c = 1; c < cols; c++) { const x = p + 0.11 + (inner * c) / cols; flat(x - 0.02, x + 0.02, low, t - 0.1); }
    for (let r = 1; r < 4; r++) { const h = low + ((t - 0.1 - low) * r) / 4; flat(p + 0.11, q - 0.11, h - 0.02, h + 0.02); }
  }
  m.relief(e, a - 0.13, a, y, t, 0.19, true); m.relief(e, b, b + 0.13, y, t, 0.19, true);
  m.relief(e, a - 0.13, b + 0.13, t, t + 0.13, 0.19, true);
}

function infill(k: MassSite, w: Wall) {
  const { m, mass: q } = k, st = w.style, id = k.detail.ids.get(st)?.[0], here = k.doors.filter((d) => d.wall === w);
  if (!id || !here.length || k.lod === 2) return;
  const shift = (w.i * 7 + w.ring * 3) % 50, lo = q.y0 + st.win.sill, hi = lo + st.win.h;
  for (const r of open(k, w)) {
    const { n, bw, a } = bays(w, r.s0, r.s1);
    m.paint(st.wall, id, bw);
    const cut = (i: number) => i < n && here.some((d) => Math.abs(a + (i + 0.5) * bw - d.s) < d.w / 2 + 0.15 + bw / 2 - 0.1);
    for (let i = 0; i < n; i++) {
      if (!cut(i)) continue;
      let j = i + 1;
      while (cut(j)) j++;
      m.wall(w.e, a + i * bw, a + j * bw, lo, hi, (i + shift) * bw, st.win.sill, 0.012);
      i = j;
    }
  }
}

function gable(k: MassSite, w: Wall, end: End) {
  const { m, mass: q, lod } = k, e = w.e, st = w.style, L = e.len, mid = L / 2, rise = k.detail.roof.top - q.y1;
  const lo = q.y0 + st.win.sill, hi = lo + SASH, o = lod === 2 ? 0.11 : 0.06;
  for (const s of end.sashes) {
    if (s.id) m.paint(st.wall, s.id, s.b - s.a).wall(e, s.a, s.b, lo, hi, 0, PADV, o);
    if (lod === 2) continue;
    m.paint(WHITE);
    const f = 0.06, d = 0.12;
    bar(k, e, s.a - f, s.a + f, lo, hi, d, false); bar(k, e, s.b - f, s.b + f, lo, hi, d, false);
    bar(k, e, s.a - f, s.b + f, hi - f, hi + f, d + 0.01); bar(k, e, s.a - f, s.b + f, lo - f, lo + f, d + 0.01);
    if (lod === 0) {
      const c = (s.a + s.b) / 2;
      m.relief(e, c - 0.03, c + 0.03, lo, hi, 0.1, true);
      for (let r = 1; r < 3; r++) { const y = lo + (SASH * r) / 3; m.relief(e, s.a, s.b, y - 0.03, y + 0.03, 0.095, true); }
    }
  }
  const y = q.y1 + rise * UNDER, half = mid * (1 - UNDER);
  m.paint(CAP).faceTo([at(e, mid - half, y, o), at(e, mid + half, y, o), at(e, mid, q.y1 + rise, o)], e.nx, 0, e.nz);
  if (lod === 2) return;
  m.paint(WHITE);
  bar(k, e, mid - half, mid + half, y - 0.05, y + 0.05, 0.1);
  for (const [a, b] of [[0, mid], [mid, L]]) {
    const ya = q.y1 + rise * (1 - Math.abs(a - mid) / mid) + 0.03, yb = q.y1 + rise * (1 - Math.abs(b - mid) / mid) + 0.03;
    m.wall(e, a, b, ya - 0.15, ya, 0, 0, 0.13, yb, yb - 0.15);
  }
  if (lod) return;
  const d = end.door, A = d.s - d.w / 2 - 0.12, B = d.s + d.w / 2 + 0.12;
  bar(k, e, 0, A, lo - 0.05, lo + 0.04, 0.1); bar(k, e, B, L, lo - 0.05, lo + 0.04, 0.1);
}

function side(k: MassSite, w: Wall) {
  const { m, mass: q, lod } = k, e = w.e, st = w.style, lo = q.y0 + st.win.sill, hi = lo + st.win.h;
  if (lod === 2) return;
  const here = k.doors.filter((d) => d.wall === w).sort((p, r) => p.s - r.s);
  const outer = isRange(k) && (q.part ? e.nz > 0.9 : e.nz < -0.9);
  for (const r of open(k, w)) {
    m.paint(WHITE);
    let s = r.s0;
    if (lod) { if (outer) vents(k, w, r.s0, r.s1, here); continue; }
    for (const d of here) {
      if (d.s < r.s0 || d.s > r.s1) continue;
      bar(k, e, s, d.s - d.w / 2 - 0.12, lo - 0.05, lo + 0.04, 0.1); s = d.s + d.w / 2 + 0.12;
    }
    bar(k, e, s, r.s1, lo - 0.05, lo + 0.04, 0.1);
    m.relief(e, r.s0, r.s1, hi - 0.02, q.y1, 0.13, true);
    if (outer) vents(k, w, r.s0, r.s1, here);
  }
}

function vents(k: MassSite, w: Wall, s0: number, s1: number, here: Door[]) {
  const { m, mass: q, lod } = k, e = w.e, st = w.style, lo = q.y0 + st.win.sill, hi = lo + st.win.h;
  const { n, bw, a } = bays(w, s0, s1), count = Math.floor((s1 - s0) / 6);
  for (let i = 0; i < count; i++) {
    const x = a + Math.floor(((i + 0.5) * n) / count) * bw;
    if (here.some((d) => Math.abs(d.s - x) < d.w / 2 + 1.5)) continue;
    m.paint(VENT).wall(e, x, x + bw, lo + 0.1, hi - 0.1, 0, 0, 0.03);
    if (lod) continue;
    m.paint(WHITE);
    bar(k, e, x - 0.04, x + 0.04, lo, hi, 0.08); bar(k, e, x + bw - 0.04, x + bw + 0.04, lo, hi, 0.08);
    m.relief(e, x, x + bw, lo + 0.04, lo + 0.12, 0.07, true); m.relief(e, x, x + bw, hi - 0.12, hi - 0.04, 0.07, true);
  }
}

function roof(k: MassSite) {
  const { m, mass: q, detail: d, lod } = k, B = q.box, L = B.maxX - B.minX, zc = (B.minZ + B.maxZ) / 2, rise = d.roof.top - q.y1;
  if (lod === 2) return;
  const P = (g: number, x: number, f: number, h: number): P3 => { const z0 = g < 0 ? B.minZ : B.maxZ; return [x, q.y1 + rise * f + h, z0 + (zc - z0) * f]; };
  const quad = (g: number, x0: number, x1: number, f0: number, f1: number, h: number) => m.faceTo([P(g, x0, f0, h), P(g, x1, f0, h), P(g, x1, f1, h), P(g, x0, f1, h)], 0, 1, 0);
  const n = Math.round(L / 3);
  m.paint(RAIL);
  for (const g of [-1, 1]) {
    quad(g, B.minX, B.maxX, 0.78, 0.795, 0.04);
    if (lod === 0) for (let i = 1; i < n; i++) { const x = B.minX + (i * L) / n; quad(g, x - 0.04, x + 0.04, 0, 1, 0.05); }
  }
  if (lod === 0) m.paint(WHITE).box((B.minX + B.maxX) / 2, d.roof.top - 0.03, zc, L, 0.12, 0.16);
}

function eachUnit(k: MassSite, put: (x: number, z: number, g: number) => void) {
  if (!isRange(k)) return;
  const g = k.mass.part ? -1 : 1, z = (g > 0 ? k.mass.box.maxZ : k.mass.box.minZ) + g * 0.6;
  for (const x0 of [-208.6, -190.4]) for (let i = 0; i < 4; i++) {
    const x = x0 + i * 2.9;
    if (k.doors.some((o) => { const p = at(o.wall.e, o.s, 0); return Math.hypot(p[0] - x, p[2] - z) < 2.2; })) continue;
    put(x, z, g);
  }
}

function unit(k: MassSite, x: number, z: number, g: number) {
  const { m } = k, y = k.groundY(x, z);
  m.paint(UNIT).box(x, y + 0.1, z, 1.0, 0.95, 0.8);
  m.paint(PAD).box(x, y - 0.2, z, 1.15, 0.3, 0.95);
  m.paint(GRILLE).box(x, y + 0.25, z, 1.03, 0.65, 0.6, 1, 0, 3);
  const f = z + g * 0.415;
  m.faceTo([[x - 0.4, y + 0.25, f], [x + 0.4, y + 0.25, f], [x + 0.4, y + 0.9, f], [x - 0.4, y + 0.9, f]], 0, 0, g);
  m.cyl(x, y + 1.05, z, 0.3, 0.3, 0.02, 10);
}

export default {
  id: 'osm:way/137475341',
  keepCorrections: true,
  arrange(city, model, reg) {
    model.detail?.forEach((d, mi) => {
      const q = model.masses[mi];
      for (const w of d.walls) {
        const run = w.runs.filter((r) => !(r.hide > q.y0 + 0.5)).sort((p, r) => r.s1 - r.s0 - (p.s1 - p.s0))[0];
        if (!run || w.style.win.mode !== MODE.curtain) continue;
        const L = run.s1 - run.s0, end = q.part < 2 && Math.abs(w.e.nx) > 0.9;
        const n = end ? 2 * Math.round(L / PITCH / 2) : Math.max(1, Math.round(L / PITCH));
        const st = cloneStyle(w.style);
        st.bay = L / n; st.margin = 0; st.win.w = st.bay; st.win.fit = 0;
        w.style = st; reg(d, st);
        if (!end) continue;
        const G = d.gables?.find((g) => g.lights && g.end.e.nx * w.e.nx + g.end.e.nz * w.e.nz > 0.95);
        if (G?.lights) {
          const g = G.end, mid = (g.s0 + g.s1) / 2, p = at(g.e, mid, 0), shift = mid - along(w.e, p[0], p[2]);
          const a = run.s0 + shift + Math.floor((g.s0 - run.s0 - shift) / st.bay + 1e-6) * st.bay;
          const win: Win = { ...G.lights.win, w: st.bay, fit: 0 };
          G.lights = { ...G.lights, id: city.addStyle(win) || G.lights.id, win, a, bw: st.bay, n: Math.ceil((g.s1 - a) / st.bay - 1e-6) };
        }
        const dr = model.doors?.find((o) => o.wall === w && Math.abs(o.s - L / 2) < 0.5);
        if (!dr) continue;
        const wide = L > 12 ? 3 : 2, gap = L > 12 ? 3 : 2, win: Win = { ...st.win, w: wide * st.bay, h: SASH, sill: PADV, floorH: SASH + 2 * PADV, cols: 2, rows: 3, frameW: 0.05, trimBits: 0, band: 0, base: undefined };
        const id = city.addStyle(win);
        const sashes = [n / 2 - gap - wide, n / 2 + gap].map((i) => ({ a: run.s0 + i * st.bay, b: run.s0 + (i + wide) * st.bay, id }));
        ends.set(w, { sashes, door: dr });
      }
    });
  },
  draw(k) {
    for (const d of k.doors) unlamp(k, d);
    for (const w of k.detail.walls) {
      infill(k, w);
      const end = ends.get(w);
      if (end) gable(k, w, end); else side(k, w);
    }
    for (const d of k.doors) door(k, d);
    if (isRange(k)) roof(k);
    if (k.lod === 0) eachUnit(k, (x, z, g) => unit(k, x, z, g));
  },
  collide(k) { eachUnit(k, (x, z) => k.m.box(x, k.mass.y0, z, 1.0, 1.05, 0.8)); },
} satisfies Site;
