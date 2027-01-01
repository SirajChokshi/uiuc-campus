import { SURF, at, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const paint = (c: number): Surf => ({ s: SURF.plain, c });
const surf = (s: number, c: number): Surf => ({ s, c });
type Hole = [number, number, number, number];

function bx(m: MeshBuf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, open = 0) {
  m.box((x0 + x1) / 2, y0, (z0 + z1) / 2, Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0), 1, 0, open);
}
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const facing = (k: MassSite, nx: number, nz: number): Wall | undefined => k.detail.walls.find((w) => w.e.nx * nx + w.e.nz * nz > 0.9);

function openings(w: Wall): Hole[] {
  const out: Hole[] = [];
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || !p.id || p.depth) continue;
    for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) {
      const c = p.a + (i + 0.5) * p.bw, y = p.base + r * p.win.floorH + p.win.sill;
      out.push([c - p.win.w / 2, c + p.win.w / 2, y, y + p.win.h]);
    }
  }
  return out;
}
function doorHoles(k: MassSite, w: Wall): Hole[] {
  return k.doors.filter((o) => o.wall === w).map((o) => [o.s - o.w / 2 - 0.25, o.s + o.w / 2 + 0.25, o.ground - 2, o.ground + o.rise + o.h + 0.3]);
}
function clearOf(s: number, y0: number, y1: number, holes: Hole[], pad = 0.12): [number, number][] {
  let segs: [number, number][] = [[y0, y1]];
  for (const h of holes) {
    if (s < h[0] - pad || s > h[1] + pad) continue;
    const next: [number, number][] = [];
    for (const [a, b] of segs) {
      if (h[2] - pad > a) next.push([a, Math.min(b, h[2] - pad)]);
      if (h[3] + pad < b) next.push([Math.max(a, h[3] + pad), b]);
    }
    segs = next;
  }
  return segs.filter(([a, b]) => b - a > 0.15);
}
function batten(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, w = 0.07, d = 0.035, lite = false) {
  const a = s - w / 2, b = s + w / 2;
  m.wall(e, a, b, y0, y1, a, y0, d);
  if (lite) return;
  m.faceTo([at(e, a, y0, 0), at(e, a, y0, d), at(e, a, y1, d), at(e, a, y1, 0)], -e.tx, 0, -e.tz);
  m.faceTo([at(e, b, y0, 0), at(e, b, y0, d), at(e, b, y1, d), at(e, b, y1, 0)], e.tx, 0, e.tz);
}
function casing(m: MeshBuf, e: Edge, [a, b, y0, y1]: Hole, t = 0.14, d = 0.06) {
  m.relief(e, a - t, a, y0, y1, d, true); m.relief(e, b, b + t, y0, y1, d, true);
  m.relief(e, a - t, b + t, y1, y1 + t, d); m.relief(e, a - t - 0.04, b + t + 0.04, y0 - t, y0, d + 0.03);
}
function brace(m: MeshBuf, e: Edge, s: number, y: number, reach: number, drop: number, w = 0.13) {
  m.beam(at(e, s, y - drop, 0), at(e, s, y - 0.05, reach), w);
  if (w > 0) m.beam(at(e, s, y - 0.06, 0), at(e, s, y - 0.06, reach + 0.1), w);
}
function flatCasing(m: MeshBuf, e: Edge, [a, b, y0, y1]: Hole, t = 0.14) { m.wall(e, a - t, b + t, y0 - t, y1 + t, 0, 0, 0.012); }
function rail(m: MeshBuf, a: P3, b: P3, lod: number, h = 1.05, gap = 0.16, w = 0.03) {
  const up = (p: P3, d: number): P3 => [p[0], p[1] + d, p[2]];
  if (lod > 1) return;
  m.beam(up(a, h), up(b, h), 0.07);
  m.beam(up(a, 0.1), up(b, 0.1), 0.05);
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(L / (lod ? gap * 5 : gap)));
  for (let i = 0; i <= n; i++) {
    const t = i / n, p: P3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    if (i === 0 || i === n) { m.beam(up(p, 0), up(p, h), 0.07); continue; }
    const dx = ((b[0] - a[0]) / L) * w / 2, dz = ((b[2] - a[2]) / L) * w / 2;
    const q: P3[] = [[p[0] - dx, p[1] + 0.1, p[2] - dz], [p[0] + dx, p[1] + 0.1, p[2] + dz], [p[0] + dx, p[1] + h, p[2] + dz], [p[0] - dx, p[1] + h, p[2] - dz]];
    m.face(q); m.face([...q].reverse());
  }
}
function hoodRoof(m: MeshBuf, e: Edge, c: number, w: number, y: number, d: number, rise: number, gabled: boolean, roof: Surf, trim: Surf, lod: number, o0 = 0) {
  const a = c - w / 2, b = c + w / 2, o1 = o0 + d, P = (s: number, h: number, o: number) => at(e, s, y + h, o);
  m.paint(trim);
  if (lod < 2) { m.ebox(e, a, b, y - 0.2, y, o0, o1, 2); } else m.wall(e, a, b, y - 0.2, y, 0, 0, o1);
  m.paint(roof);
  if (gabled) {
    m.faceTo([P(a, 0, o0), P(a, 0, o1), P(c, rise, o1), P(c, rise, o0)], -e.tx, 1, -e.tz);
    m.faceTo([P(b, 0, o0), P(b, 0, o1), P(c, rise, o1), P(c, rise, o0)], e.tx, 1, e.tz);
    m.paint(trim).faceTo([P(a + 0.1, 0, o1 - 0.1), P(b - 0.1, 0, o1 - 0.1), P(c, rise - 0.05, o1 - 0.1)], e.nx, 0, e.nz);
    if (lod === 0) { m.beam(P(a, 0, o1), P(c, rise, o1), 0.16); m.beam(P(b, 0, o1), P(c, rise, o1), 0.16); }
  } else {
    const i = Math.min(d, w / 3);
    m.faceTo([P(a, 0, o1), P(b, 0, o1), P(b - i, rise, o0), P(a + i, rise, o0)], e.nx, 1, e.nz);
    m.faceTo([P(a, 0, o0), P(a, 0, o1), P(a + i, rise, o0)], -e.tx, 1, -e.tz);
    m.faceTo([P(b, 0, o0), P(b, 0, o1), P(b - i, rise, o0)], e.tx, 1, e.tz);
  }
}
function gridHoles(k: MassSite, w: Wall): Hole[] {
  const out: Hole[] = [], st = w.style, win = st.win;
  if (!win.mode || !st.floors) return out;
  for (const r of w.runs) {
    const L = r.s1 - r.s0, force = w.bays && w.bays > 0 ? w.bays : 0;
    let n: number, bw: number, a: number;
    if (force) { n = force; bw = Math.min((L - Math.min(2 * st.margin, L * 0.1)) / n, win.fit ? Math.max(st.bay, win.w + 0.3) : Infinity); a = r.s0 + (L - bw * n) / 2; }
    else { n = Math.floor((L - 2 * st.margin) / st.bay + (win.fit ? 0.5 : 0.25)); if (n < 1) continue; bw = win.fit ? (n > 1 ? st.bay : Math.min(st.bay, L)) : Math.min(L / n, st.bay * 1.2); a = r.s0 + (L - bw * n) / 2; }
    const u0 = k.mass.y0 + (st.ground?.h ?? 0);
    for (let f = 0; f < st.floors; f++) for (let i = 0; i < n; i++) {
      const c = a + (i + 0.5) * bw, y = u0 + f * st.floorH + win.sill;
      if (y > r.hide) out.push([c - win.w / 2, c + win.w / 2, y, y + win.h]);
    }
  }
  return out;
}

const CREAM = paint(0xece3cc), WHITE = paint(0xf2efe6), BOARD = paint(0xb3a183), BATTEN = paint(0xbcaa8b);
const STONE = surf(SURF.stone_rough, 0x8c7862), CAP = surf(SURF.dressed, 0xcfc4ad), ROOF = surf(SURF.shingle, 0x5d5c5c);
const IRON = surf(SURF.metal, 0x26282a), BRACE = paint(0x4a3a2e), TIMBER = surf(SURF.wood, 0x8a6446), SOFFIT = paint(0xcfc4aa);
const SLAB = surf(SURF.concrete, 0xb9b4aa);

const C = 586.1, SZ = -1145.2, PZ = -1143.1, HW = 4.9, EAVE = 8.5, RISE = 2.9, DECK = 4.3, NZ = -1168.2, SC = 586.35;
const POSTS = [-4.5, -1.5, 1.5, 4.5].map((d) => C + d);

function glass(k: MassSite, e: Edge, h: Hole, o = 0.02) {
  const [a, b, y0, y1] = h, w = Math.round((b - a) * 20) / 20, hh = Math.round((y1 - y0) * 20) / 20;
  const win: Win = { ...k.detail.style.win, mode: 1, floorH: hh, w, h: hh, sill: 0, recess: 0.08, cols: 1, rows: 1, trim: WHITE.c, trimBits: 0, frame: WHITE.c, frameW: 0.1, group: 1, band: 0, lift: 0, slab: undefined, keep: false, uneven: 0 };
  k.m.paint(WHITE, k.kit.id(`c610|${w}|${hh}`, win), b - a).wall(e, a, b, y0, y1, 0, 0, o + 0.01);
}

function battens(k: MassSite, w: Wall, lo: number, hi: number, extra: Hole[] = []) {
  if (k.lod > 0) return;
  const holes = [...openings(w), ...doorHoles(k, w), ...extra], e = w.e, step = k.lod ? 1.0 : 0.5;
  k.m.paint(k.lod ? paint(shade(BOARD.c, 0.9)) : BATTEN);
  for (const r of w.runs) {
    const y0 = Math.max(lo, r.hide);
    if (hi - y0 < 0.3) continue;
    for (let s = Math.ceil((r.s0 + 0.1) / step) * step; s < r.s1 - 0.1; s += step)
      for (const [a, b] of clearOf(s, y0, hi, holes, 0.16)) batten(k.m, e, s, a, b, 0.07, 0.03, k.lod > 0);
  }
}

function lite(m: MeshBuf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, f: string) {
  if (f.includes('s')) m.faceTo([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], 0, 0, 1);
  if (f.includes('n')) m.faceTo([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], 0, 0, -1);
  if (f.includes('e')) m.faceTo([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], 1, 0, 0);
  if (f.includes('w')) m.faceTo([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], -1, 0, 0);
  if (f.includes('t')) m.faceTo([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], 0, 1, 0);
  if (f.includes('b')) m.faceTo([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], 0, -1, 0);
}
function member(k: MassSite, a: P3, b: P3, w: number) {
  if (k.lod === 0) { k.m.beam(a, b, w); return; }
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), x = (-(b[1] - a[1]) / L) * w / 2, y = ((b[0] - a[0]) / L) * w / 2;
  k.m.faceTo([[a[0] + x, a[1] + y, a[2]], [b[0] + x, b[1] + y, b[2]], [b[0] - x, b[1] - y, b[2]], [a[0] - x, a[1] - y, a[2]]], 0, 0, 1);
}
const box = (k: MassSite, f: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, open = 0) =>
  k.lod ? lite(k.m, x0, y0, z0, x1, y1, z1, f) : bx(k.m, x0, y0, z0, x1, y1, z1, open);

function tower(k: MassSite) {
  const { m, lod } = k, B = k.model.base, top = k.mass.y1;
  for (const w of k.detail.walls) {
    const e = w.e, c = e.len / 2, holes: Hole[] = [];
    const hidden = Math.max(...w.runs.map((r) => r.hide));
    if (hidden > B + 9.5) continue;
    if (lod > 1) { glass(k, e, [c - 2.0, c + 2.0, B + 8.95, B + 11.55]); continue; }
    for (const d of [-1.45, 0, 1.45]) {
      const h: Hole = [c + d - 0.55, c + d + 0.55, B + 8.95, B + 11.55];
      holes.push(h);
      if (lod) { m.paint(WHITE); flatCasing(m, e, h, 0.17); glass(k, e, h); continue; }
      glass(k, e, h);
      D.surround(k, D.opening(w, ...h), { casing: { width: 0.17, d: 0.08 }, head: false, sill: { kind: 'wood', h: 0.12, d: 0.12, ext: 0 }, color: WHITE });
      if (lod === 0) m.paint(WHITE).ebox(e, h[0], h[1], B + 10.95, B + 11.07, 0, 0.05, 0);
    }
    D.eaves(k, w, { frieze: 0.3, color: CREAM });
    if (lod) continue;
    D.surround(k, D.windows(k, w), { casing: 0.15, head: false, sill: 'stone', color: WHITE });
    battens(k, w, B + 8.5, top - 0.1, holes);
    for (const d of D.doorsOn(k, w)) D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.18, color: CREAM });
    m.paint(BRACE); for (const d of [-3.1, 3.1]) brace(m, e, c + d, top - 0.12, 0.85, 1.1, 0.15);
  }
}

function gableBattens(k: MassSite, w: Wall, tall: boolean) {
  if (k.lod > 0) return;
  const e = w.e, y = k.mass.y1, rise = k.detail.roof.top - y, c = e.len / 2;
  const hole: Hole = [c - 1.35, c + 1.35, y - 3.2, y + 0.8];
  k.m.paint(BATTEN);
  for (let s = 0.5; s < e.len - 0.2; s += 0.5) {
    const t = y + rise * (1 - Math.abs(s - c) / c) - 0.1;
    for (const [a, b] of clearOf(s, y, t, tall ? [hole] : [])) batten(k.m, e, s, a, b, 0.07, 0.03);
  }
}

function iron(k: MassSite, a: P3, b: P3, h = 1.05) {
  if (k.lod > 1) return;
  if (k.lod === 1) {
    const nx = b[2] - a[2], nz = a[0] - b[0], s = nz < 0 || (Math.abs(nz) < 0.1 && nx < 0) ? -1 : 1;
    k.m.paint(IRON).faceTo([[a[0], a[1] + h - 0.12, a[2]], [b[0], b[1] + h - 0.12, b[2]], [b[0], b[1] + h, b[2]], [a[0], a[1] + h, a[2]]], nx * s, 0, nz * s);
    return;
  }
  const w = facing(k, 0, 1);
  if (!w) return;
  const f = (p: P3): D.FloorPt => [along(w.e, p[0], p[2]), p[1], p[2] - w.e.a[1]];
  D.railing(k, w, { path: [f(a), f(b)], kind: 'iron', h, color: IRON, pitch: 2.4 });
}

function porch(k: MassSite) {
  const { m, lod } = k, B = k.model.base, g = k.groundY(C, PZ), y = B + EAVE, d = B + DECK;
  const x0 = C - HW, x1 = C + HW, zf = PZ + 0.3;
  if (lod < 2) { m.paint(SLAB); box(k, 'st', x0 - 0.1, g - 0.6, SZ, x1 + 0.1, g + 0.12, zf + 0.5, 1); }
  m.paint(CREAM); box(k, lod > 1 ? 's' : 'sewb', x0, d - 0.35, SZ, x1, d, zf);
  if (lod < 2) { m.paint(SLAB); m.faceTo([[x0, d + 0.01, SZ], [x1, d + 0.01, SZ], [x1, d + 0.01, zf], [x0, d + 0.01, zf]], 0, 1, 0); }
  for (const x of POSTS) {
    m.paint(STONE); box(k, lod > 1 ? 's' : 'sewt', x - 0.42, g - 0.5, PZ - 0.42, x + 0.42, d + 1.0, PZ + 0.42, 1);
    if (lod === 0) { m.paint(CAP); bx(m, x - 0.48, d + 1.0, PZ - 0.48, x + 0.48, d + 1.12, PZ + 0.48); }
    m.paint(CREAM);
    if (lod > 0) lite(m, x - 0.28, d + 1.0, PZ - 0.12, x + 0.28, y - 0.4, PZ + 0.12, lod > 1 ? 's' : 'sew');
    else for (const o of [-0.19, 0.19]) bx(m, x - 0.12 + o, d + 1.1, PZ - 0.13, x + 0.12 + o, y - 0.4, PZ + 0.13, 3);
  }
  for (let i = 0; i < 3; i++) iron(k, [POSTS[i] + 0.42, d, PZ + 0.2], [POSTS[i + 1] - 0.42, d, PZ + 0.2]);
  iron(k, [x1 - 0.1, d, SZ], [x1 - 0.1, d, PZ - 0.4]);
  for (const o of k.doors) D.entrance(k, o, { kind: 'modern', head: 'plain', width: 0.15, color: IRON });
  m.paint(CREAM);
  box(k, lod > 1 ? 's' : 'snb', x0, y - 0.45, PZ - 0.2, x1, y, PZ + 0.2);
  if (lod < 2) for (const x of [x0 + 0.4, x1 - 0.4]) box(k, 'ewb', x - 0.16, y - 0.4, SZ, x + 0.16, y, PZ);
  const ov = 0.45, sl = RISE / HW, zb = SZ - 4.8, zr = PZ + 0.75, ye = y - ov * sl, yr = y + RISE;
  for (const sg of [-1, 1]) {
    const xe = C + sg * (HW + ov);
    const q: P3[] = [[xe, ye, zb], [xe, ye, zr], [C, yr, zr], [C, yr, zb]];
    m.paint(ROOF).faceTo(q, sg * sl, 1, 0);
    const u = q.map((p): P3 => [p[0], p[1] - 0.2, p[2]]);
    if (lod < 2) m.paint(SOFFIT).faceTo(u, -sg * sl, -1, 0);
    m.paint(CREAM);
    m.faceTo([q[1], q[2], u[2], u[1]], 0, 0, 1);
    if (lod < 2) m.faceTo([q[0], q[1], u[1], u[0]], sg, 0, 0);
    if (lod === 0) for (let z = PZ - 0.8; z > SZ; z -= 0.9) m.paint(paint(0xb8ad94)).beam([C + sg * HW, y - 0.27, z], [C, yr - 0.27, z], 0.12);
  }
  m.paint(CREAM);
  const T = (dx: number, h: number): P3 => [C + dx, y + h, PZ];
  const under = (dx: number) => RISE * (1 - Math.abs(dx) / HW) - 0.25;
  for (const sg of [-1, 1]) {
    if (lod < 2) member(k, T(sg * (HW - 0.2), under(HW - 0.2) - 0.05), T(0, under(0) - 0.05), 0.26);
    member(k, T(sg * 1.5, 0), T(sg * 1.5, under(1.5)), 0.26);
    if (lod < 2) member(k, T(sg * 1.6, 0.05), T(sg * 3.2, under(3.2)), 0.22);
  }
  if (lod < 2) member(k, T(-1.5, 1.35), T(1.5, 1.35), 0.22);
  if (lod < 2) member(k, T(0, 1.35), T(0, under(0)), 0.22);
  
}

function flight(k: MassSite, xa: number, ya: number, xb: number, yb: number, z0: number, z1: number) {
  const { m, lod } = k, n = lod ? 6 : 12;
  m.paint(IRON);
  if (lod > 0) {
    m.faceTo([[xa, ya - 0.3, z1], [xb, yb - 0.3, z1], [xb, yb + 0.1, z1], [xa, ya + 0.1, z1]], 0, 0, 1);
    m.faceTo([[xa, ya, z0], [xb, yb, z0], [xb, yb, z1], [xa, ya, z1]], 0, 1, 0);
    iron(k, [xa, ya, z1], [xb, yb, z1], 1.0);
    return;
  }
  for (const z of [z0, z1]) m.beam([xa, ya - 0.1, z], [xb, yb - 0.1, z], 0.2);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, yy = ya + (yb - ya) * t1;
    bx(m, xa + (xb - xa) * t0, yy - 0.05, z0, xa + (xb - xa) * t1, yy, z1, lod ? 1 : 0);
  }
  for (const z of lod ? [z1] : [z0, z1]) iron(k, [xa, ya, z], [xb, yb, z], 1.0);
}

function stair(k: MassSite) {
  const { m, lod } = k, B = k.model.base, g = k.groundY(578, PZ) + 0.05, d = B + DECK, mid = (g + d) / 2;
  const xa = C - HW, xl = 577.6, xw = 576.2, zi = SZ + 0.1, zm = SZ + 1.3, zo = SZ + 2.5;
  flight(k, xa, d, xl, mid, zi, zm);
  flight(k, xl, mid, xa - 0.8, g, zm + 0.1, zo);
  m.paint(IRON);
  box(k, lod > 1 ? 'st' : 'swt', xw, mid - 0.2, zi, xl, mid, zo);
  for (const [x, z] of lod > 1 ? [[xw + 0.08, zo - 0.08]] : lod ? [[xw + 0.08, zo - 0.08], [xl - 0.08, zo - 0.08]] : [[xw + 0.08, zi + 0.08], [xw + 0.08, zo - 0.08], [xl - 0.08, zo - 0.08]]) box(k, 's', x - 0.07, g - 0.4, z - 0.07, x + 0.07, mid, z + 0.07, 3);
  iron(k, [xw, mid, zi], [xw, mid, zo], 1.0);
  iron(k, [xw, mid, zo], [xl, mid, zo], 1.0);
  if (lod === 0) iron(k, [xw, mid, zi], [xl, mid, zi], 1.0);
}

function pergola(k: MassSite) {
  const { m, lod } = k, B = k.model.base, y = B + 3.9, zf = NZ - 2.0, hw = 3.3;
  for (const sg of [-1, 1]) {
    const x = SC + sg * 2.8, g = k.groundY(x, zf);
    m.paint(STONE); box(k, lod > 1 ? 'n' : 'newt', x - 0.35, g - 0.5, zf - 0.35, x + 0.35, g + 1.3, zf + 0.35, 1);
    if (lod === 0) { m.paint(CAP); bx(m, x - 0.42, g + 1.3, zf - 0.42, x + 0.42, g + 1.42, zf + 0.42); }
    m.paint(TIMBER); box(k, lod > 1 ? 'n' : 'new', x - 0.13, g + (lod ? 1.3 : 1.4), zf - 0.13, x + 0.13, y, zf + 0.13, 3);
    if (lod === 0) for (const o of [-1, 1]) m.beam([x, y - 0.8, zf], [x + o * 0.7, y, zf], 0.12);
  }
  m.paint(TIMBER);
  box(k, 'n', SC - hw - 0.3, y, zf - 0.12, SC + hw + 0.3, y + 0.3, zf + 0.12);
  if (lod > 0) { lite(m, SC - hw, y + 0.3, zf - 0.5, SC + hw, y + 0.45, NZ, lod > 1 ? 't' : 'tb'); return; }
  bx(m, SC - hw, y, NZ - 0.15, SC + hw, y + 0.3, NZ);
  const n = 15;
  for (let i = 0; i <= n; i++) { const x = SC - hw + (2 * hw * i) / n; bx(m, x - 0.05, y + 0.3, zf - 0.55, x + 0.05, y + 0.52, NZ); }
  if (lod === 0) for (let z = zf - 0.4; z < NZ - 0.1; z += 0.4) bx(m, SC - hw - 0.2, y + 0.52, z - 0.04, SC + hw + 0.2, y + 0.58, z + 0.04);
}

function shell(k: MassSite) {
  const { m, lod } = k, B = k.model.base, top = k.mass.y1;
  for (const w of k.detail.walls) {
    const e = w.e, end = k.mass.part === 2 && Math.abs(e.nx) > 0.9, tall = end && e.nx > 0, c = e.len / 2;
    const wins = D.windows(k, w), vent = wins.filter((o) => o.width < 0.9);
    const extra: Hole[] = tall ? [[c - 1.3, c + 1.3, top - 3.1, top + 1]] : vent.map((o): Hole => [o.s0 - 0.5, o.s1 + 0.5, o.y0, o.y1]);
    battens(k, w, B - 0.5, top, extra);
    if (end) gableBattens(k, w, tall);
    if (lod < 2 && (e.nz > 0.9 || e.nx > 0.9)) {
      D.eaves(k, w, { frieze: 0.25, color: CREAM, rakes: false });
      D.surround(k, vent, { casing: 0.1, head: false, sill: 'wood', shutters: paint(0xd8ceb8), color: WHITE });
      if (lod === 0) D.surround(k, wins.filter((o) => o.width >= 0.9), { casing: 0.13, head: false, sill: 'wood', color: WHITE });
    }
    if (lod === 0) {
      m.paint(paint(0xc4b394));
      for (const r of w.runs) {
        if (r.hide > B + 1) continue;
        if (r.s0 < 0.05) m.relief(e, 0, 0.18, B - 0.5, top, 0.05, true);
        if (r.s1 > e.len - 0.05) m.relief(e, e.len - 0.18, e.len, B - 0.5, top, 0.05, true);
      }
    }
  }
}

function spine(k: MassSite) {
  const w = facing(k, 0, -1);
  if (!w) return;
  const B = k.model.base, e = w.e, top = k.mass.y1;
  battens(k, w, B + 4.7, top - 0.35);
  if (k.lod === 0) {
    k.m.paint(BRACE);
    for (const d of [-1.55, 1.55]) brace(k.m, e, along(e, SC + d, NZ), top - 0.75, 0.8, 0.9, 0.14);
  }
  if (k.lod === 0) D.surround(k, D.windows(k, w), { casing: 0.13, head: false, sill: 'wood', color: WHITE });
  pergola(k);
}

function farAwnings(k: MassSite) {
  const { m } = k, { f, c, idx } = m;
  for (const w of k.detail.walls) for (const s of w.fit?.shades ?? []) {
    if (s.kind !== 'awning' || s.posts.length) continue;
    const e = w.e, under = s.y + s.fascia, top = under + Math.min(0.9, s.depth * 0.42);
    const cols = [s.surf.c, s.under.c];
    let to = Math.max(0, m.ni - 3000);
    const hit = (i: number) => {
      const j = idx[i] * 4;
      if (!cols.includes((c[j] << 16) | (c[j + 1] << 8) | c[j + 2])) return false;
      for (let n = 0; n < 3; n++) {
        const a = idx[i + n] * 10, x = f[a] - e.a[0], z = f[a + 2] - e.a[1], u = x * e.tx + z * e.tz, o = x * e.nx + z * e.nz;
        if (u < s.s0 - 0.02 || u > s.s1 + 0.02 || o < -0.02 || o > s.depth + 0.02 || f[a + 1] < s.y - 0.02 || f[a + 1] > top + 0.02) return false;
      }
      const a = idx[i] * 10;
      return !(f[a + 4] > 0.5 || f[a + 3] * e.nx + f[a + 5] * e.nz > 0.99);
    };
    for (let i = to; i < m.ni; i += 3) {
      if (hit(i)) continue;
      idx[to] = idx[i]; idx[to + 1] = idx[i + 1]; idx[to + 2] = idx[i + 2]; to += 3;
    }
    m.ni = to;
  }
}

interface Patch { s0: number; s1: number; y0: number; y1: number; surf: Surf; id: number; bay: number; u: number; v: number; win?: Win }

function retile(k: MassSite, w: Wall) {
  const { m } = k, e = w.e, fit = w.fit;
  if (!fit || m.facade || w.arc || w.taken.length || fit.portals.length || fit.bows.length || fit.balconies.length) return;
  const wins = new Map<number, Win>();
  for (const p of fit.panels) {
    if (p.loft || p.depth > 0.01 || p.glass !== undefined) return;
    if (!p.win || !p.id) continue;
    if (p.win.mode !== 1 || p.win.band > 0.01 || p.win.trimBits & (16 | 32) || p.win.lift) return;
    wins.set(p.id, p.win);
  }
  if (!wins.size) return;
  const { f, c, idx } = m, top = k.mass.y1 + 0.01, found: number[] = [], old: Patch[] = [];
  const S = (i: number) => (f[i] - e.a[0]) * e.tx + (f[i + 2] - e.a[1]) * e.tz;
  const O = (i: number) => (f[i] - e.a[0]) * e.nx + (f[i + 2] - e.a[1]) * e.nz;
  const reach = e.len + 1;
  for (let i = m.ni - 3, stop = Math.max(0, m.ni - 6000); i >= stop; i -= 3) {
    const a = idx[i] * 10;
    if (Math.abs(f[a] - e.a[0]) > reach || Math.abs(f[a + 2] - e.a[1]) > reach) continue;
    if (f[a + 3] * e.nx + f[a + 5] * e.nz < 0.999 || f[a + 4] !== 0 || Math.abs(O(a)) > 0.004) continue;
    const s0 = S(a);
    if (s0 < -0.01 || s0 > e.len + 0.01 || f[a + 1] > top) continue;
    const v0 = idx[i], b = a + 10, d = a + 20, g = a + 30;
    if (i < 3 || idx[i - 3] !== idx[i] || idx[i + 1] !== v0 + 2 || idx[i + 2] !== v0 + 3 || idx[i - 2] !== v0 + 1) return;
    if (f[b + 1] !== f[a + 1] || f[d + 1] !== f[g + 1] || f[d + 1] > top) return;
    const id = f[a + 9], win = wins.get(id);
    if (id && !win) return;
    const j = v0 * 4;
    old.push({ s0, s1: S(b), y0: f[a + 1], y1: f[d + 1], surf: { c: (c[j] << 16) | (c[j + 1] << 8) | c[j + 2], s: c[j + 3] }, id, bay: f[a + 8], u: f[a + 6] - s0, v: f[a + 7] - f[a + 1], win });
    found.push(i - 3);
    i -= 3;
  }
  if (!old.some((p) => p.id)) return;
  const same = (p: Surf, q: Surf) => p.c === q.c && p.s === q.s;
  const levels = (xs: number[]) => xs.sort((p, q) => p - q).filter((x, i, l) => !i || x - l[i - 1] > 0.02);
  const ys = levels(old.flatMap((p) => [p.y0, p.y1]));
  const done: Patch[] = [];
  let open: Patch[] = [];
  for (let r = 0; r + 1 < ys.length; r++) {
    const y0 = ys[r], y1 = ys[r + 1], mid = (y0 + y1) / 2;
    const row = old.filter((p) => p.y0 < mid && p.y1 > mid).sort((p, q) => p.s0 - q.s0).map((p) => ({ ...p, y0, y1 }));
    const cells: Patch[] = [];
    for (const p of row) {
      const l = cells[cells.length - 1];
      if (l && p.s0 < l.s1 - 0.02) return;
      if (l && Math.abs(p.s0 - l.s1) < 0.02) {
        p.s0 = l.s1;
        if (!l.id && !p.id && same(l.surf, p.surf)) { l.s1 = p.s1; continue; }
      }
      cells.push(p);
    }
    const lone = (p?: Patch) => !!p?.win && Math.abs(p.s1 - p.s0 - p.bay) < 0.02;
    const free = cells.map(lone), grow = cells.map((p) => [p.s0, p.s1]);
    cells.forEach((p, i) => {
      if (p.id) return;
      const L = cells[i - 1], R = cells[i + 1];
      const tl = !!L && free[i - 1] && L.s1 === p.s0 && same(L.surf, p.surf), tr = !!R && free[i + 1] && R.s0 === p.s1 && same(R.surf, p.surf);
      if (tl && tr) grow[i - 1][1] = grow[i + 1][0] = (p.s0 + p.s1) / 2;
      else if (tl) grow[i - 1][1] = p.s1;
      else if (tr) grow[i + 1][0] = p.s0;
      else return;
      p.s1 = p.s0;
    });
    const next: Patch[] = [];
    cells.forEach((p, i) => {
      if (p.s1 - p.s0 < 1e-3) return;
      const [a, b] = grow[i];
      if (a !== p.s0 || b !== p.s1) {
        const mid = (p.s0 + p.s1) / 2, n = Math.floor((mid + p.u) / p.bay);
        p.bay = 2 * Math.max(mid - a, b - mid) + 0.02; p.u = (n + 0.5) * p.bay - mid; p.s0 = a; p.s1 = b;
      }
      const under = open.find((q) => Math.abs(q.s0 - p.s0) < 0.02 && Math.abs(q.s1 - p.s1) < 0.02 && q.id === p.id && same(q.surf, p.surf) && (!p.id || (Math.abs(q.bay - p.bay) < 0.02 && Math.abs(q.u - p.u) < 0.02 && Math.abs(q.v - p.v) < 0.02)));
      if (under) { under.y1 = y1; next.push(under); } else { done.push(p); next.push(p); }
    });
    open = next;
  }
  if (done.length >= old.length) return;
  found.reverse();
  let to = found[0];
  for (let i = 0; i < found.length; i++) {
    const from = found[i] + 6, end = i + 1 < found.length ? found[i + 1] : m.ni;
    idx.copyWithin(to, from, end); to += end - from;
  }
  m.ni = to;
  for (const p of done) m.paint(p.surf, p.id, p.bay).wall(e, p.s0, p.s1, p.y0, p.y1, p.s0 + p.u, p.y0 + p.v);
}

export default {
  id: 'osm:way/1312435610',
  keepCorrections: true,
  draw(k) {
    if (k.lod > 1) { farAwnings(k); for (const w of k.detail.walls) retile(k, w); }
    D.budget(k, Infinity);
    const p = k.mass.part;
    if (p === 0 || p === 1) tower(k);
    else if (p === 2) { shell(k); porch(k); stair(k); }
    else if (p === 3) spine(k);
    else if (p === 4) shell(k);
  },
  collide(k) {
    const { m } = k, B = k.model.base;
    if (k.mass.part === 2) {
      for (const x of POSTS) bx(m, x - 0.42, B - 1, PZ - 0.42, x + 0.42, B + DECK + 1, PZ + 0.42);
      bx(m, 576.2, B - 1, SZ, C - HW - 0.8, B + 2.5, SZ + 2.5);
    } else if (k.mass.part === 3) for (const sg of [-1, 1]) bx(m, SC + sg * 2.8 - 0.35, B - 1, NZ - 2.35, SC + sg * 2.8 + 0.35, B + 3.9, NZ - 1.65);
  },
} satisfies Site;
