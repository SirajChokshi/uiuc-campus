
import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';

const SPINE = 2;
const WINDOW = 1, ATRIUM = 3, DOOR_SLOT = 4;
const GLASS = 0x1c8a8c;
const BAND = 8.05, BAND_H = 0.24;
const PIER = 0.8, CORNER = 0.75, PROUD = 0.14;

const STONE: Surf = { s: SURF.dressed, c: 0xdcd3c4 };
const FRAME: Surf = { s: SURF.metal, c: 0x2c3d39 };
const SPANDREL: Surf = { s: SURF.glass, c: 0x30504f };
const SPANDREL_DARK: Surf = { s: SURF.glass, c: 0x22332f };
const DARK: Surf = { s: SURF.plain, c: 0x1b1c1b };
const LOUVER: Surf = { s: SURF.plain, c: 0x343836 };
const COPING: Surf = { s: SURF.plain, c: 0x3a4a46 };
const SCREEN: Surf = { s: SURF.seam, c: 0x3c5850 };
const UNIT: Surf = { s: SURF.metal, c: 0xb4b7b4 };
const FAN: Surf = { s: SURF.plain, c: 0x3a3c3c };
const CANOPY: Surf = { s: SURF.plain, c: 0xc4c0b6 };
const PAVE: Surf = { s: SURF.concrete, c: 0x9a968c };

const kindOf = (src: { muntins?: unknown }) => (Array.isArray(src.muntins) ? (src.muntins[0] as number) : WINDOW);
const panelsOf = (w: Wall) => (w.fit?.panels ?? []).filter((p) => p.win);

function sheet(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  const m = k.m, V = (s: number, y: number, u: number, v: number) => { const p = at(e, s, y, o); return m.v(p[0], y, p[2], e.nx, 0, e.nz, u, v); };
  m.q(V(s0, y0, 0.3, 0.4), V(s1, y0, 0.7, 0.4), V(s1, y1, 0.7, 1.1), V(s0, y1, 0.3, 1.1));
}

function soldier(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  const m = k.m, V = (s: number, y: number) => { const p = at(e, s, y, o); return m.v(p[0], y, p[2], e.nx, 0, e.nz, y, s); };
  m.q(V(s0, y0), V(s1, y0), V(s1, y1), V(s0, y1));
  if (k.close) m.faceTo([at(e, s0, y0, 0), at(e, s1, y0, 0), at(e, s1, y0, o), at(e, s0, y0, o)], 0, -1, 0);
}

function bar(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, g: number, d = 0.04) {
  k.m.wall(e, s0, s1, y0, y1, s0, y0, g + d);
}
function block(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, full = true) {
  const m = k.m;
  if (k.lod === 0 && full) { m.relief(e, s0, s1, y0, y1, d); return; }
  m.wall(e, s0, s1, y0, y1, s0, y0, d);
  if (k.lod > 0) return;
  m.faceTo([at(e, s0, y1, 0), at(e, s1, y1, 0), at(e, s1, y1, d), at(e, s0, y1, d)], 0, 1, 0);
  m.faceTo([at(e, s0, y0, 0), at(e, s1, y0, 0), at(e, s1, y0, d), at(e, s0, y0, d)], 0, -1, 0);
  if (k.close) for (const [s, q] of [[s0, -1], [s1, 1]]) m.faceTo([at(e, s, y0, 0), at(e, s, y0, d), at(e, s, y1, d), at(e, s, y1, 0)], e.tx * q, 0, e.tz * q);
}

function dropLamps(k: MassSite, w: Wall, a: number, b: number) {
  const m = k.m, e = w.e;
  for (const d of k.doors) {
    if (d.wall !== w || d.kind !== 'flush') continue;
    const s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8;
    if (s < a - 0.1 || s > b + 0.1) continue;
    const hit = (i: number) => {
      const h = m.f[i * 10 + 1] - y;
      if (h < -0.02 || h > 0.38) return false;
      const x = m.f[i * 10] - e.a[0], z = m.f[i * 10 + 2] - e.a[1];
      const u = x * e.tx + z * e.tz, o = x * e.nx + z * e.nz;
      return Math.abs(u - s) < 0.12 && o > -0.02 && o < 0.27;
    };
    for (let t = 0; t < m.ni; t += 3) if (hit(m.idx[t]) && hit(m.idx[t + 1]) && hit(m.idx[t + 2])) m.idx[t + 1] = m.idx[t + 2] = m.idx[t];
  }
}

function slab(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, ends = false) {
  const m = k.m;
  m.wall(e, s0, s1, y0, y1, s0, y0, o1);
  m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y1, o0), at(e, s0, y1, o0)], -e.nx, 0, -e.nz);
  m.faceTo([at(e, s0, y1, o0), at(e, s1, y1, o0), at(e, s1, y1, o1), at(e, s0, y1, o1)], 0, 1, 0);
  if (ends) for (const [s, d] of [[s0, -1], [s1, 1]]) m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);
}

function distantBars(k: MassSite) {
  const swap = new Map<number, number>();
  for (const w of k.detail.walls) for (const p of panelsOf(w)) {
    if (kindOf(p.src) !== WINDOW || swap.has(p.id)) continue;
    const id = k.kit.id(`forbes-far|${p.id}`, { ...p.win!, cols: 3, rows: 2 });
    if (id !== p.id) swap.set(p.id, id);
  }
  const f = k.m.f;
  for (let i = k.m.nv * 10 - 1; i >= 9 && swap.size; i -= 10) { const id = swap.get(f[i]); if (id) f[i] = id; }
}

const PANES = [0.27, 0.73], THIRDS = [1 / 3, 2 / 3];

function grid(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, rows: number[], g: number, foot = y0, rim = true, panes = PANES) {
  const hw = k.lod ? 0.07 : k.close ? 0.04 : 0.06;
  k.m.paint(FRAME);
  for (const f of panes) { const x = a + (b - a) * f; bar(k, e, x - hw, x + hw, foot, y1, g); }
  for (const y of rows) bar(k, e, a, b, y - hw, y + hw, g, 0.035);
  if (k.lod === 0 && rim) {
    bar(k, e, a, a + 0.09, y0, y1, g); bar(k, e, b - 0.09, b, y0, y1, g);
    bar(k, e, a, b, foot, foot + 0.09, g); bar(k, e, a, b, y1 - 0.09, y1, g);
  }
}

function facades(k: MassSite) {
  if (k.lod > 0) distantBars(k);
  if (k.lod > 1) return;
  const m = k.m, base = k.model.base;
  for (const w of k.detail.walls) for (const p of panelsOf(w)) {
    const e = w.e, win = p.win!, kind = kindOf(p.src), y0 = p.base + win.sill, y1 = y0 + win.h;
    const seat = m.facade?.seat(win) ?? 0, g = seat ? seat - 0.05 : 0;
    if (kind === WINDOW) {
      for (let i = 0; i < p.n; i++) {
        const a = p.a + (i + 0.5) * p.bw - win.w / 2, b = a + win.w;
        if (k.lod === 0) grid(k, e, a, b, y0, y1, [y0 + win.h * 0.55], g, y0, k.close);
        m.paint(STONE);
        block(k, e, a - 0.06, b + 0.06, y1, y1 + 0.24, 0.05, false);
        block(k, e, a - 0.06, b + 0.06, y0 - 0.2, y0, 0.08, false);
      }
      continue;
    }
    const a = p.a, b = p.a + p.bw * p.n, c = win.mode === MODE.curtain ? 0 : g;
    let foot = y0;
    const doors = k.doors.filter((d) => d.wall === w && d.s > a && d.s < b).sort((p, q) => p.s - q.s);
    if (kind === ATRIUM || kind === DOOR_SLOT) {
      if (k.lod === 0) dropLamps(k, w, a, b);
      foot = base + 2.62;
      for (const d of doors) foot = Math.max(foot, d.ground + d.rise + d.h + 0.12);
      const hw = k.lod ? 0.07 : k.close ? 0.04 : 0.06, low = doors.length ? doors[0].ground + doors[0].rise : y0;
      m.paint(FRAME);
      let s = a;
      const side = (s1: number) => {
        if (s1 - s < 0.15) return;
        for (const f of kind === ATRIUM ? THIRDS : PANES) { const x = a + (b - a) * f; if (x > s + 0.1 && x < s1 - 0.1) bar(k, e, x - hw, x + hw, low, foot, c); }
        for (const y of [low + 1.0, low + 1.95]) bar(k, e, s, s1, y - hw, y + hw, c, 0.035);
        if (k.lod === 0) bar(k, e, s, s1, low, low + 0.12, c);
      };
      for (const d of doors) {
        const l = d.s - d.w / 2 - 0.1, r = d.s + d.w / 2 + 0.1;
        side(l);
        if (k.lod === 0) { bar(k, e, l - 0.06, l, low, foot, c); bar(k, e, r, r + 0.06, low, foot, c); }
        s = r;
      }
      side(b);
      bar(k, e, a, b, foot - hw, foot + hw, c, 0.035);
    }
    if (kind === ATRIUM) {
      const top = p.base + win.floorH * p.rows, lo = p.base + win.floorH - 0.25, hi = lo + 0.55, up = (top - hi) / 3;
      grid(k, e, a, b, y0, top, [base + 4.15, lo, hi, hi + up, hi + 2 * up], c, foot, true, THIRDS);
      m.paint(SPANDREL_DARK); sheet(k, e, a, b, lo, hi, c + 0.02);
      continue;
    }
    const lo = base + 3.2, hi = base + 5.3;
    const rows = [base + 1.15, base + 2.15, (lo + hi) / 2, y1 - 0.85].filter((h) => h > foot + 0.15);
    grid(k, e, a, b, y0, y1, rows, c, foot);
    m.paint(SPANDREL); sheet(k, e, a, b, lo, hi, c + 0.02);
    m.paint(FRAME);
    for (const y of [lo, hi]) bar(k, e, a, b, y - 0.11, y + 0.11, c, 0.045);
    m.paint(STONE);
    block(k, e, a - 0.04, b + 0.04, y1, y1 + 0.24, 0.06);
  }
}

function gableSpan(k: MassSite, w: Wall): [number, number] | null {
  if (w.e.len < 40 || !panelsOf(w).length) return null;
  const c = w.e.len / 2 + (k.mass.part === 0 ? -0.7 : -1.6);
  return [c - 7, c + 7];
}

function masonry(k: MassSite) {
  if (k.lod > 1) return;
  const m = k.m, base = k.model.base, ws = k.detail.walls, n = ws.length, brick = k.detail.style.wall;
  const course: Surf = { s: brick.s, c: shade(brick.c, 0.9) };
  const exposed = (w: Wall) => w.runs.some((r) => r.hide < base + 1);
  ws.forEach((w, i) => {
    if (!exposed(w)) return;
    const e = w.e, prev = ws[(i + n - 1) % n], next = ws[(i + 1) % n];
    const out = (p: Wall, q: Wall) => exposed(p) && exposed(q) && p.e.tx * q.e.tz - p.e.tz * q.e.tx < -0.5;
    const cl = out(prev, w), cr = out(w, next);
    const l = cl ? 0.1 : 0, r = cr ? 0.1 : 0;
    const span = gableSpan(k, w);
    const runs = span ? [[-l, span[0]], [span[1], e.len + r]] : [[-l, e.len + r]];
    m.paint(STONE);
    for (const [a, b] of runs) block(k, e, a, b, base + BAND, base + BAND + BAND_H, 0.1);
    if (k.lod === 0) {
      m.paint(course);
      for (const [a, b] of runs) soldier(k, e, Math.max(a, cl ? -0.03 : 0), Math.min(b, e.len + (cr ? 0.03 : 0)), k.top - 0.5, k.top - 0.2, 0.03);
    }

    const ps = panelsOf(w), slots = ps.filter((p) => kindOf(p.src) !== WINDOW).sort((p, q) => p.s0 - q.s0);
    const rowsUp = ps.filter((p) => kindOf(p.src) === WINDOW && p.y0 > base + 4);
    const inset = (c: number) => { m.paint(STONE); block(k, e, c - 0.28, c + 0.28, base + 3.95, base + 4.5, 0.03, false); };
    for (const p of rowsUp) for (let j = 1; j < p.n; j++) if (p.n < 4 || j % 4 === 2) inset(p.a + j * p.bw);
    if (slots.length !== 2) return;
    const L = slots[0].s0 - PIER, R = slots[1].s1 + PIER;
    const pier = (a: number, b: number, foot: boolean) => {
      if (k.lod) return;
      m.paint(brick); block(k, e, a, b, base + (foot ? 0.6 : -0.5), base + BAND, PROUD);
      m.paint(STONE);
      if (foot) block(k, e, a, b, base - 0.5, base + 0.6, PROUD + 0.03);
      if (foot) return;
      block(k, e, a - 0.04, b + 0.04, base + BAND - 0.01, base + BAND + BAND_H + 0.01, PROUD + 0.08);
    };
    pier(L, slots[0].s0, true); pier(slots[1].s1, R, true);
    pier(0, CORNER, false); pier(e.len - CORNER, e.len, false);
    if (k.lod === 0) { m.paint(brick); block(k, e, slots[0].s1, slots[1].s0, base - 0.5, base + BAND, PROUD); m.paint(STONE); block(k, e, L - 0.04, R + 0.04, base + BAND - 0.01, base + BAND + BAND_H + 0.01, PROUD + 0.08); }
  });
}

function oculus(k: MassSite, e: Edge, c: number, y: number, r: number, o: number) {
  const m = k.m, N = k.lod === 0 ? 20 : k.lod === 1 ? 12 : 8, ring = r + Math.max(0.16, r * 0.24);
  const P = (i: number, R: number, d: number): P3 => { const t = (i / N) * Math.PI * 2; return at(e, c + Math.cos(t) * R, y + Math.sin(t) * R, d); };
  m.paint(DARK).faceTo(Array.from({ length: N }, (_, i) => P(i, r, o + 0.03)), e.nx, 0, e.nz);
  if (k.lod > 1) return;
  const brick = k.detail.style.wall;
  m.paint({ s: brick.s, c: shade(brick.c, 0.82) });
  for (let i = 0; i < N; i++) {
    m.faceTo([P(i, r, o + 0.1), P(i + 1, r, o + 0.1), P(i + 1, ring, o + 0.1), P(i, ring, o + 0.1)], e.nx, 0, e.nz);
    if (k.lod === 0) {
      const t = ((i + 0.5) / N) * Math.PI * 2, dx = Math.cos(t) * e.tx, dy = Math.sin(t), dz = Math.cos(t) * e.tz;
      m.faceTo([P(i, ring, o), P(i + 1, ring, o), P(i + 1, ring, o + 0.1), P(i, ring, o + 0.1)], dx, dy, dz);
      m.faceTo([P(i, r, o), P(i + 1, r, o), P(i + 1, r, o + 0.1), P(i, r, o + 0.1)], -dx, -dy, -dz);
    }
  }
  if (k.lod) return;
  m.paint(LOUVER);
  const step = k.close ? 0.16 : 0.3;
  for (let h = -r + step; h < r - step / 2; h += step) { const hw = Math.sqrt(r * r - h * h) - 0.02; m.wall(e, c - hw, c + hw, y + h - step * 0.15, y + h + step * 0.15, 0, 0, o + 0.06); }
}


const ground = (k: MassSite, e: Edge, s: number, o: number, lift = 0.08): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + lift, z]; };

function recess(w: Wall, y: number): [number, number] {
  const r = w.runs.filter((q) => q.hide < y);
  return r.length ? [Math.max(r[0].s0, 0.3), r[r.length - 1].s1] : [0, w.e.len];
}

function canopy(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, c = e.len / 2, y = k.model.base + 3.1, [a, b] = recess(w, y), D = 1.0, H = 0.45;
  if (k.col) { m.ebox(e, a, b, y, y + H, 0, D); return; }
  m.paint(CANOPY).ebox(e, a, b, y, y + H, 0, D);
  if (k.lod) return;
  m.paint(COPING).ebox(e, a, b, y + H - 0.04, y + H + 0.03, 0, D + 0.03);
  if (k.close) for (const s of [c - 1.6, c + 1.6]) { const [x, z] = pt2(e, s, 0.55); m.paint({ s: SURF.lamp, c: 0xffe2b0 }).box(x, y - 0.02, z, 0.3, 0.02, 0.3, e.tx, e.tz, 2); }
}

const walkAt = (e: Edge) => (e.nz > 0 ? -0.2 : 0.8);

function apron(k: MassSite, e: Edge) {
  const m = k.m, c = e.len / 2, mid = c + walkAt(e), n = k.lod ? 3 : 8, q = k.lod ? 1 : 4, R = 6.5, lift = k.lod ? 0.07 : 0.04;
  const row = (j: number) => {
    const t = j / n, f = t * t * (3 - 2 * t);
    return { o: R * t, a: c - 3.0 + (mid - 0.8 - (c - 3.0)) * f, b: c + 3.0 + (mid + 0.8 - (c + 3.0)) * f, l: j === n && !k.lod ? -0.03 : lift };
  };
  const G = (r: ReturnType<typeof row>, s: number) => ground(k, e, s, r.o, r.l);
  m.paint(PAVE);
  for (let j = 0; j < n; j++) {
    const A = row(j), B = row(j + 1), S = (r: typeof A, i: number) => r.a + ((r.b - r.a) * i) / q;
    for (let i = 0; i < q; i++) m.faceTo([G(A, S(A, i)), G(A, S(A, i + 1)), G(B, S(B, i + 1)), G(B, S(B, i))], 0, 1, 0);
    if (k.lod) continue;
    for (const d of [-1, 1]) {
      const p = d < 0 ? A.a : A.b, r = d < 0 ? B.a : B.b;
      m.faceTo([G(A, p), ground(k, e, p + d * 0.2, A.o, -0.06), ground(k, e, r + d * 0.2, B.o, -0.06), G(B, r)], 0, 1, 0);
    }
  }
}

function spine(k: MassSite) {
  if (!k.col) facades(k);
  const roof = k.detail.roof;
  for (const w of k.detail.walls) {
    if (!panelsOf(w).length) continue;
    const e = w.e, c = e.len / 2;
    canopy(k, w);
    if (k.col) continue;
    oculus(k, e, c, k.mass.y1 + 1.5, 0.95, 0);
    if (k.lod > 1) continue;
    apron(k, e);
    k.m.paint(COPING);
    for (const s of [0, e.len]) {
      const y = k.mass.y1, t = roof.top;
      k.m.faceTo([at(e, s, y - 0.12, 0.08), at(e, c, t - 0.12, 0.08), at(e, c, t + 0.04, 0.08), at(e, s, y + 0.04, 0.08)], e.nx, 0, e.nz);
    }
  }
}


function falseGable(k: MassSite, w: Wall, a: number, b: number) {
  const m = k.m, e = w.e, base = k.model.base, brick = k.detail.style.wall;
  const y0 = base + BAND + BAND_H, lo = base + 9.85, hi = base + 11.3, top = base + 11.6, T = 0.5, o = 0.1;
  const c = (a + b) / 2, hw = 5.2, peak = top + 3.4;
  if (k.col) { m.ebox(e, a, b, k.mass.y1, top, o - T, o); return; }
  const pitch = (b - a - 0.6) / 4, open = 2.2, mid = (i: number) => a + 0.3 + pitch * (i + 0.5);
  const tri = (d: number): P3[] => [at(e, c - hw, top, d), at(e, c + hw, top, d), at(e, c, peak, d)];
  m.paint(brick);
  m.faceTo(tri(o), e.nx, 0, e.nz);
  m.faceTo(tri(o - T), -e.nx, 0, -e.nz);
  if (k.lod > 1) {
    slab(k, e, a, b, y0, top, o - T, o);
    m.paint(DARK).wall(e, a + 0.9, b - 0.9, lo, hi, 0, 0, o + 0.1);
    return;
  }
  slab(k, e, a, b, y0, lo, o - T, o, true);
  slab(k, e, a, b, hi, top, o - T, o, true);
  m.paint({ s: brick.s, c: shade(brick.c, 0.6) }).faceTo([at(e, a, hi, o - T - 0.1), at(e, b, hi, o - T - 0.1), at(e, b, hi, o), at(e, a, hi, o)], 0, -1, 0);
  m.paint(brick);
  let s = a;
  for (let i = 0; i < 4; i++) { m.ebox(e, s, mid(i) - open / 2, lo, hi, o - T, o, 3); s = mid(i) + open / 2; }
  m.ebox(e, s, b, lo, hi, o - T, o, 3);
  m.paint(DARK).wall(e, a + 0.2, b - 0.2, lo - 0.2, hi + 0.2, 0, 0, o - T - 0.05);
  m.paint(COPING);
  for (const d of [-1, 1]) {
    m.faceTo([at(e, c + d * hw, top, o), at(e, c, peak, o), at(e, c, peak, o - T), at(e, c + d * hw, top, o - T)], e.tx * d, 1, e.tz * d);
    const [p, q] = d < 0 ? [a - 0.03, c - hw] : [c + hw, b + 0.03];
    slab(k, e, p, q, top - 0.1, top + 0.03, o - T - 0.03, o + 0.03, true);
    m.faceTo([at(e, c + d * hw, top - 0.1, o + 0.03), at(e, c, peak - 0.1, o + 0.03), at(e, c, peak + 0.04, o + 0.03), at(e, c + d * hw, top + 0.04, o + 0.03)], e.nx, 0, e.nz);
  }
  oculus(k, e, c, top + 1.2, 0.62, o);
}

function court(k: MassSite, w: Wall, c: number) {
  const m = k.m, e = w.e, y = k.mass.y1, top = k.model.base + 11.45;
  const P = (d: number, s: number): XZ => pt2(e, c + s, -d);
  for (const q of [-1, 1]) {
    const path = [P(0.4, q * 6.8), P(8, q * 6.8), P(8, q * 10.3), P(14, q * 10.3), P(17, q * 7.3)];
    for (let i = 0; i + 1 < path.length; i++) {
      const f = edgeAB(path[i], path[i + 1]);
      if (k.col) { m.wall(f, 0, f.len, y, top, 0, 0); continue; }
      if (k.lod > 1) { m.paint(SCREEN).wall(f, 0, f.len, y, top, 0, y); m.faceTo([at(f, 0, y, 0), at(f, f.len, y, 0), at(f, f.len, top, 0), at(f, 0, top, 0)], -f.nx, 0, -f.nz); continue; }
      m.paint(SCREEN); slab(k, f, -0.06, f.len + 0.06, y, top, -0.06, 0.06, i === path.length - 2);
      if (k.close) {
        m.paint(COPING); slab(k, f, -0.08, f.len + 0.08, top - 0.1, top + 0.03, -0.09, 0.09);
        const n = Math.max(1, Math.round(f.len / 3));
        for (let j = 0; j <= n; j++) { const s = (f.len * j) / n; m.ebox(f, s - 0.07, s + 0.07, y, top, -0.12, 0.12, 1); }
      }
    }
  }
  const flip = k.mass.part === 0 ? 1 : -1;
  for (const [d, s, end] of [[13.8, -2.4 * flip, -flip], [9.5, 2.4 * flip, flip]]) {
    const [x, z] = P(d, s);
    m.paint(UNIT).box(x, y, z, 9, 2.1, 2.8, e.tx, e.tz, 1);
    if (k.col || k.lod > 1) continue;
    const f = edgeAB(P(d - 1.4, s - 4.5), P(d - 1.4, s + 4.5)), g = edgeAB(P(d + 1.4, s + 4.5), P(d + 1.4, s - 4.5));
    m.paint({ s: SURF.louver, c: 0x8c908e });
    for (const q of [f, g]) m.wall(q, 3.2, 8.4, y + 0.5, y + 1.75, 0, 0, 0.02);
    m.paint(FAN);
    for (const i of [0.8, 2.0]) for (const j of [-0.65, 0.65]) { const [fx, fz] = P(d + j, s + end * (4.5 - i)); m.cyl(fx, y + 2.1, fz, 0.48, 0.48, 0.12, k.lod ? 6 : 8); }
  }
}

const STACKS: [number, number][][] = [[[20, -14], [12.5, 11.8]], [[10.5, 15], [13, -12.5], [3, -9.5]]];

function stacks(k: MassSite, w: Wall, c: number) {
  if (k.lod > 1) return;
  const m = k.m, e = w.e, y = k.mass.y1, n = k.lod ? 5 : 8;
  m.paint({ s: SURF.plain, c: 0x8e908c });
  for (const [d, s] of STACKS[k.mass.part!]) {
    const [x, z] = pt2(e, c + s, -d);
    m.cyl(x, y, z, 0.22, 0.22, 1.1, n, false);
    m.cyl(x, y + 1.1, z, 0.36, 0.08, 0.25, n);
  }
}

function wing(k: MassSite) {
  if (!k.col) { facades(k); masonry(k); }
  for (const w of k.detail.walls) {
    const span = gableSpan(k, w);
    if (!span) continue;
    const c = (span[0] + span[1]) / 2;
    falseGable(k, w, span[0], span[1]);
    court(k, w, c);
    if (!k.col) stacks(k, w, c);
  }
}

export default {
  id: 'osm:way/138260147',
  arrange(city, model) {
    for (const d of model.detail!) for (const w of d.walls) for (const p of panelsOf(w)) {
      if (kindOf(p.src) === ATRIUM || kindOf(p.src) === DOOR_SLOT) for (const cut of w.fit!.cuts) {
        if (!cut.blank) continue;
        const door = model.doors!.find((o) => o.wall === w && o.s > cut.s0 && o.s < cut.s1 && o.s > p.s0 && o.s < p.s1);
        if (door) { cut.s0 = door.s - door.w / 2 - 0.1; cut.s1 = door.s + door.w / 2 + 0.1; cut.y1 = door.ground + door.rise + door.h + 0.1; cut.coat = FRAME; }
      }
      const H = p.y1 - p.y0, L = p.s1 - p.s0, common = { floorH: H, cols: 1, rows: 1, trimBits: 0, frame: FRAME.c, frameW: 0.06, glass: GLASS, base: model.base };
      let win: Win;
      if (kindOf(p.src) === WINDOW) win = { ...p.win!, ...common, mode: MODE.curtain, lift: -2, h: H - 0.2, sill: 0.1, recess: 0.15, deep: true };
      else {
        const lobby = kindOf(p.src) === ATRIUM, rows = lobby ? 2 : 1;
        p.n = lobby ? 3 : 1; p.bw = L / p.n; p.a = p.s0;
        win = { ...p.win!, ...common, floorH: H / rows, w: p.bw, h: H / rows, sill: 0, lift: 0, seed: 17, lit: lobby ? 1 : Math.max(p.win!.lit, 0.6) };
        p.rows = rows;
      }
      if (kindOf(p.src) === WINDOW) p.rows = 1;
      p.win = win; p.base = p.y0; p.id = city.addStyle(win);
    }
  },
  draw(k) { if (k.mass.part === SPINE) spine(k); else wing(k); },
  collide(k) { if (k.mass.part === SPINE) spine(k); else wing(k); },
} satisfies Site;
