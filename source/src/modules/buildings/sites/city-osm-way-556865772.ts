import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as K from './_city-0-kit.ts';

const plain = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) =>
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
const front = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const back = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) =>
  m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)], -e.nx, 0, -e.nz);
const slat = (m: MeshBuf, e: Edge, s: number, w: number, y0: number, y1: number, o0: number, o1: number) => {
  front(m, e, s - w / 2, s + w / 2, y0, y1, o1); cheek(m, e, s - w / 2, y0, y1, o0, o1, -1); cheek(m, e, s + w / 2, y0, y1, o0, o1, 1);
};
function lights(w: Wall, doors: Door[]) {
  const out: { c: number; hw: number; y0: number; y1: number }[] = [];
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || !p.id || Math.abs(p.depth) > 0.01) continue;
    for (let r = 0; r < p.rows; r++) for (let i = 0; i < p.n; i++) {
      const c = p.a + (i + 0.5) * p.bw, hw = Math.min(p.win.w, p.bw) / 2, y0 = p.base + r * p.win.floorH + p.win.sill, y1 = y0 + p.win.h;
      if (doors.some((o) => o.wall === w && Math.abs(o.s - c) < o.w / 2 + hw + 0.3 && y0 < o.ground + o.rise + o.h + 0.5)) continue;
      out.push({ c, hw, y0, y1 });
    }
  }
  return out;
}

const CAP = plain(0xcfc2a6), STEEL = plain(0x3b3430, SURF.metal), BOARD = plain(0xc9bca2), BATTEN = plain(0xa89a80);
const LAMP = plain(0xffd9a0, SURF.lamp), SILVER = plain(0xb9bcbe, SURF.metal), INK = plain(0x1d1f21), PAD = plain(0xb3aea4, SURF.concrete);
const CLOTH = plain(0x1f3d2c), BRICK = plain(0x7d5c48, SURF.brick2);

function slabBox(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  front(m, e, s0, s1, y0, y1, o1);
  if (o0 > 0.01) back(m, e, s0, s1, y0, y1, o0);
  cheek(m, e, s0, y0, y1, o0, o1, -1); cheek(m, e, s1, y0, y1, o0, o1, 1);
  flat(m, e, s0, s1, y1, o0, o1, 1); flat(m, e, s0, s1, y0, o0, o1, -1);
}

const STRIPE = plain(0xe4e2d8), CEIL = plain(0xb5b0a6, SURF.concrete), BLOCK = plain(0xb0a898, SURF.block), PAVE = plain(0x5f5e5b, SURF.concrete), JOINT = plain(0x4c4b48);
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const outOf = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;

function eaveOver(k: MassSite, e: Edge) {
  for (const v of k.detail.roof.eaves) {
    if (v.inner || v.rake) continue;
    let [A, B, C, Q] = v.q;
    if (Math.abs(outOf(e, A[0], A[2])) > 0.3 || Math.abs(outOf(e, B[0], B[2])) > 0.3) continue;
    const d = outOf(e, C[0], C[2]);
    if (d < 0.3) continue;
    if (along(e, A[0], A[2]) > along(e, B[0], B[2])) [A, B, C, Q] = [B, A, Q, C];
    return { s0: along(e, A[0], A[2]), s1: along(e, B[0], B[2]), t0: along(e, Q[0], Q[2]), t1: along(e, C[0], C[2]), d, y: C[1] - 0.23, top: C[1] };
  }
  return null;
}

function under(m: MeshBuf, e: Edge, p: P3[], lift: number) {
  const l = Math.hypot(lift, 1), nx = (e.nx * lift) / l, ny = -1 / l, nz = (e.nz * lift) / l;
  const [a, b, c] = p, up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  const q = up > 0 ? [...p].reverse() : p, i0 = m.nv;
  for (const v of q) m.v(v[0], v[1], v[2], nx, ny, nz, v[0], v[2]);
  m.q(i0, i0 + 1, i0 + 2, i0 + 3);
}

function bays(k: MassSite, w: Wall) {
  const p = w.fit?.portals?.[0], h = p && k.detail.hollows?.find((q) => q.top === p.top);
  if (!p || !h) return null;
  const e = w.e, sw = (p.s1 - p.s0) / 4;
  let deep = 0;
  for (const r of h.roof) for (const [x, z] of r) deep = Math.max(deep, -outOf(e, x, z));
  const G0 = (s: number, o: number) => { const [x, z] = pt2(e, s, o); return Math.max(h.ground(x, z), k.groundY(x, z)); };
  return { e, p, h, sw, deep, G0 };
}
type Bays = NonNullable<ReturnType<typeof bays>>;

function apron(k: MassSite, b: Bays) {
  const m = k.m, e = b.e, { s0, s1 } = b.p, cols = k.lod ? 3 : 8;
  const rows: [number, number][] = [[-b.deep, 0.1], [-b.deep / 2, 0.1], [0, 0.1], [1.0, 0.2], [1.9, 0.2], [3.4, 0.0]];
  const P = (s: number, o: number, up: number): P3 => { const [x, z] = pt2(e, s, o); return [x, b.G0(s, o) + up, z]; };
  const X = (i: number) => s0 + ((s1 - s0) * i) / cols;
  m.paint(PAVE);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows.length - 1; j++) {
    const [o0, y0] = rows[j], [o1, y1] = rows[j + 1];
    m.faceTo([P(X(i), o0, y0), P(X(i + 1), o0, y0), P(X(i + 1), o1, y1), P(X(i), o1, y1)], 0, 1, 0);
  }
  for (let j = 2; j < rows.length - 1; j++) for (const [u, q] of [[s0, -1], [s1, 1]]) {
    const [o0, y0] = rows[j], [o1, y1] = rows[j + 1];
    m.faceTo([P(u, o0, y0), P(u, o1, y1), P(u + q * 0.5, o1, -0.05), P(u + q * 0.5, o0, -0.05)], e.tx * q, 1, e.tz * q);
  }
  if (k.col) return;
  const strip = (s: number, hw: number, o0: number, o1: number) => m.faceTo([P(s - hw, o0, 0.115), P(s + hw, o0, 0.115), P(s + hw, o1, 0.115), P(s - hw, o1, 0.115)], 0, 1, 0);
  m.paint(STRIPE);
  for (let i = 0; i < 4; i++) {
    const c = s0 + (i + 0.5) * b.sw;
    for (const [o0, o1] of [[-b.deep + 0.3, -b.deep / 2], [-b.deep / 2, -0.4]]) strip(c, 0.06, o0, o1);
  }
  if (k.lod) return;
  m.paint(JOINT);
  for (let i = 0; i < cols; i++) m.faceTo([P(X(i), -3.015, 0.11), P(X(i + 1), -3.015, 0.11), P(X(i + 1), -2.985, 0.11), P(X(i), -2.985, 0.11)], 0, 1, 0);
  for (let i = 1; i < 4; i++) { const c = s0 + i * b.sw; strip(c, 0.015, -b.deep, -b.deep / 2); strip(c, 0.015, -b.deep / 2, -0.8); }
}

function carport(k: MassSite, w: Wall) {
  const b = bays(k, w);
  if (!b) return;
  const m = k.m, { e, p, h, sw, deep } = b, top = h.top, lo = k.model.base + 2.75, g = b.G0((p.s0 + p.s1) / 2, -1);
  apron(k, b);
  m.paint(w.style.ground?.wall ?? w.style.wall);
  m.ebox(e, p.s0, p.s1, top - 0.12, lo - 0.1, -0.7, 0.05, 2);
  m.paint(STEEL).ebox(e, p.s0, p.s1, top - 0.16, top - 0.12, -0.6, -0.3, 2);
  m.paint(BLOCK);
  for (const l of h.sides) m.wall(l.e, l.s0, l.s1, g - 0.4, top, l.s0, g, 0.02);
  m.paint(CEIL); under(m, e, [at(e, p.s0, top - 0.02, -deep), at(e, p.s1, top - 0.02, -deep), at(e, p.s1, top - 0.02, -0.7), at(e, p.s0, top - 0.02, -0.7)], 0.7);
  const d = p.s0 + 2 * sw, y = b.G0(d, -deep + 0.5) + 0.1, o = -deep + 0.03;
  m.paint(STEEL); front(m, e, d - 0.62, d + 0.62, y, y + 2.2, o);
  m.paint(plain(0x6b5a48, SURF.metal)); front(m, e, d - 0.52, d + 0.52, y, y + 2.1, o + 0.01);
  if (k.lod === 0) {
    m.paint(plain(0x39444b, SURF.glass)); front(m, e, d - 0.15, d + 0.15, y + 1.1, y + 1.85, o + 0.02);
    m.paint(SILVER); front(m, e, d + 0.34, d + 0.44, y + 1.0, y + 1.06, o + 0.02);
    m.paint(LAMP).ebox(e, d + 0.85, d + 1.05, y + 1.8, y + 2.05, o, o + 0.1);
  }
  for (let i = 0; i < 4; i++) {
    const c = p.s0 + (i + 0.5) * sw;
    for (const u of [c - sw / 4, c + sw / 4]) {
      if (k.lod === 0) {
        const yy = b.G0(u, -deep + 0.9) + 0.1;
        m.paint(plain(0x9a968c, SURF.concrete)).ebox(e, u - 0.8, u + 0.8, yy - 0.05, yy + 0.13, -deep + 0.8, -deep + 1.0, 1);
        m.paint(STEEL).ebox(e, u - 0.62, u + 0.62, top - 0.06, top - 0.02, -3.1, -2.9, 2);
      }
      m.paint(LAMP);
      if (k.lod === 0) m.ebox(e, u - 0.58, u + 0.58, top - 0.12, top - 0.06, -3.07, -2.93, 2);
      else flat(m, e, u - 0.6, u + 0.6, top - 0.05, -3.1, -2.9, -1);
    }
    if (k.lod === 0 && i > 0) { const s = p.s0 + i * sw; m.paint(CEIL).ebox(e, s - 0.2, s + 0.2, top - 0.25, top, -deep, -0.7, 2); }
  }
}

const WX = 2.0, WZ = 1.35;
function clip(f: P3[], d: (p: P3) => number): P3[] {
  const out: P3[] = [];
  f.forEach((a, i) => {
    const b = f[(i + 1) % f.length], da = d(a), db = d(b);
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  });
  return out;
}
const area = (f: P3[]) => Math.abs(f.reduce((s, a, i) => { const b = f[(i + 1) % f.length]; return s + a[0] * b[2] - b[0] * a[2]; }, 0)) / 2;
const clean = (f: P3[]) => f.filter((p, i) => { const q = f[(i + 1) % f.length]; return Math.hypot(p[0] - q[0], p[2] - q[2]) > 0.03; });
function cutWell(R: { faces: P3[][]; ridges: [P3, P3][] }, cx: number, cz: number) {
  const x0 = cx - WX, x1 = cx + WX, z0 = cz - WZ, z1 = cz + WZ, out: P3[][] = [];
  for (const f of R.faces) {
    let rest = f;
    const parts: P3[][] = [];
    for (const d of [(p: P3) => x0 - p[0], (p: P3) => p[0] - x1, (p: P3) => z0 - p[2], (p: P3) => p[2] - z1]) {
      const keep = clean(clip(rest, d));
      if (keep.length > 2 && area(keep) > 0.5) parts.push(keep);
      rest = clip(rest, (p) => -d(p));
      if (rest.length < 3) break;
    }
    out.push(...(rest.length > 2 && area(rest) > 0.5 ? parts : [f]));
  }
  R.faces = out;
  R.ridges = R.ridges.flatMap(([A, B]): [P3, P3][] => {
    const L = (x: number): P3 => { const t = (x - A[0]) / (B[0] - A[0]); return [x, A[1], A[2] + (B[2] - A[2]) * t]; };
    const [a, b] = A[0] < B[0] ? [A, B] : [B, A];
    return a[0] < x0 && b[0] > x1 ? [[a, L(x0)], [L(x1), b]] : [[A, B]];
  });
}
function well(k: MassSite) {
  const m = k.m, R = k.detail.roof, [cx, cz] = k.model.c, wall = k.detail.style.wall;
  const C: [number, number][] = [[cx - WX, cz - WZ], [cx + WX, cz - WZ], [cx + WX, cz + WZ], [cx - WX, cz + WZ]];
  if (k.lod === 2) { m.paint(plain(0x2a2a2b)).faceTo(C.map(([x, z]): P3 => [x, k.mass.y1 + 1.5, z]), 0, 1, 0); return; }
  const floor = k.mass.y1 - 5.5, mid = k.mass.y1 + 0.2;
  m.paint(plain(0x1c1c1d)); m.faceTo(C.map(([x, z]): P3 => [x, floor, z]), 0, 1, 0);
  for (let i = 0; i < 4; i++) {
    const A = C[i], B = C[(i + 1) % 4], nx = cx - (A[0] + B[0]) / 2, nz = cz - (A[1] + B[1]) / 2, n = i % 2 ? 2 : 1, l = Math.hypot(nx, nz);
    const Q = (t: number, y: number, inn = 0): P3 => [A[0] + (B[0] - A[0]) * t + (nx / l) * inn, y, A[1] + (B[1] - A[1]) * t + (nz / l) * inn];
    const P = (t: number, up: number, out = 0): P3 => { const q = Q(t, 0, -0.05), r = Q(t, 0, -out); r[1] = R.heightAt(q[0], q[2]) + up; return r; };
    for (let j = 0; j < n; j++) {
      const a = P(j / n, 0.12), b = P((j + 1) / n, 0.12);
      m.paint({ s: wall.s, c: shade(wall.c, i === 0 ? 0.3 : 0.22) }).faceTo([[a[0], mid, a[2]], [b[0], mid, b[2]], b, a], nx, 0, nz);
      const a2 = P(j / n, 0.12, 0.2), b2 = P((j + 1) / n, 0.12, 0.2);
      m.paint(plain(0x5c5d5e, SURF.metal)).faceTo([a, b, b2, a2], 0, 1, 0);
      m.faceTo([[a2[0], a2[1] - 0.2, a2[2]], [b2[0], b2[1] - 0.2, b2[2]], b2, a2], -nx, 0, -nz);
    }
    m.paint({ s: wall.s, c: shade(wall.c, 0.12) }).faceTo([Q(0, floor), Q(1, floor), Q(1, mid), Q(0, mid)], nx, 0, nz);
    if (k.lod === 0 && i % 2 === 0) for (const y of [k.mass.y1 - 0.3, k.mass.y1 - 3.0]) {
      m.paint(plain(0x34332f)).faceTo([Q(0, y), Q(1, y), Q(1, y, 0.7), Q(0, y, 0.7)], 0, 1, 0);
      m.faceTo([Q(0, y - 0.15, 0.7), Q(1, y - 0.15, 0.7), Q(1, y, 0.7), Q(0, y, 0.7)], nx, 0, nz);
      m.paint(STEEL).beam(Q(0.02, y + 1, 0.68), Q(0.98, y + 1, 0.68), 0.06);
      for (const t of [0.2, 0.5, 0.8]) m.beam(Q(t, y, 0.68), Q(t, y + 1, 0.68), 0.05);
    }
  }
}

const VENTS: [number, number][] = [[-7.0, -5.8], [1.0, -5.9], [7.7, -6.0], [10.1, -4.3], [-11.6, -3.9], [-11.6, 0.8], [-11.6, 4.9], [-7.0, 0.8], [-7.0, 2.3], [10.2, 0.6], [10.2, 5.0], [2.6, 5.7]];
function vents(k: MassSite) {
  const R = k.detail.roof, [cx, cz] = k.model.c;
  for (const [dx, dz] of VENTS) {
    const x = cx + dx, z = cz + dz, y = R.heightAt(x, z);
    k.m.paint(plain(0x55565a, SURF.metal)).box(x, y - 0.12, z, 0.32, 0.3, 0.32, 1, 0, 1);
    k.m.paint(plain(0x66676a, SURF.metal)).box(x, y + 0.18, z, 0.44, 0.05, 0.44, 1, 0, 1);
  }
}

const stacksOn = (w: Wall) => (w.fit?.panels ?? []).flatMap((p) => p.win ? Array.from({ length: p.n }, (_, i) => { const c = p.a + (i + 0.5) * p.bw; return { s0: c - 1.7, s1: c + 1.7, base: p.base, rows: p.rows, win: p.win }; }) : []);

const FIN = 0.22, DEEP = 1.3;
function stack(k: MassSite, w: Wall, p: { s0: number; s1: number; base: number; rows: number; win?: { floorH: number } }, soffit: number) {
  const m = k.m, e = w.e, wall = w.style.wall, { s0, s1 } = p, fh = p.win!.floorH, rear = !!w.fit?.portals.length;
  const [gx, gz] = pt2(e, (s0 + s1) / 2, DEEP), g = k.groundY(gx, gz);
  const foot = rear ? p.base - 0.2 : g - 0.5, top = Math.min(soffit - 0.12, k.mass.y1 - 0.3), A = s0 - FIN, B = s1 + FIN;
  if (k.col) { m.ebox(e, A, s0, foot, top, 0, DEEP, 3); m.ebox(e, s1, B, foot, top, 0, DEEP, 3); return; }
  m.paint(wall);
  if (k.lod === 2) {
    cheek(m, e, A, foot, top, 0, DEEP, -1); cheek(m, e, B, foot, top, 0, DEEP, 1);
    m.paint({ s: wall.s, c: shade(wall.c, 0.8) }); front(m, e, A, B, foot, top, DEEP);
    return;
  }
  for (const [a, b] of [[A, s0], [s1, B]]) {
    front(m, e, a, b, foot, top, DEEP);
    cheek(m, e, a, foot, top, 0, DEEP, -1); cheek(m, e, b, foot, top, 0, DEEP, 1);
    if (k.lod === 0) flat(m, e, a, b, top, 0, DEEP, 1);
  }
  const F = DEEP - 0.06;
  for (let r = 0; r < p.rows; r++) {
    const y = p.base + r * fh;
    if (y < k.model.base + 1) {
      if (k.lod < 2) { m.paint(PAD); flat(m, e, s0, s1, Math.max(g, y) + 0.06, 0, DEEP + 0.3, 1); }
      continue;
    }
    const lo = y - 0.2, hi = y + 1.05;
    m.paint(BOARD); front(m, e, s0, s1, lo, hi, F);
    m.paint(plain(0x9c917c)); under(m, e, [at(e, s0, lo, 0), at(e, s1, lo, 0), at(e, s1, lo, F), at(e, s0, lo, F)], 0.6);
    if (k.lod === 1) continue;
    m.paint(plain(0x8f8a80, SURF.concrete)); flat(m, e, s0, s1, y, 0, F - 0.1, 1);
    m.paint({ s: BOARD.s, c: shade(BOARD.c, 0.8) }); back(m, e, s0, s1, y, hi, F - 0.1);
    m.paint(CAP); slabBox(m, e, s0, s1, hi - 0.03, hi + 0.04, F - 0.13, F + 0.03);
    m.paint(BATTEN);
    for (const t of [1 / 3, 2 / 3]) { const s = s0 + (s1 - s0) * t; front(m, e, s - 0.04, s + 0.04, lo + 0.1, hi - 0.1, F + 0.01); }
    front(m, e, s0, s1, lo + 0.08, lo + 0.14, F + 0.012); front(m, e, s0, s1, hi - 0.14, hi - 0.08, F + 0.012);
  }
}

const AW = 1.15, AD = 1.35, PIER = 0.35;
function entry(k: MassSite, o: Door) {
  const m = k.m, e = o.wall.e, c = o.s, f = o.ground + o.rise, spring = f + o.h + 0.2, rise = 1.0, n = k.lod === 0 ? 12 : 6;
  if (k.lod === 2 && !k.col) return;
  m.paint(BRICK);
  for (const q of [-1, 1]) {
    const a = c + q * (AW - PIER), b = c + q * AW;
    m.ebox(e, Math.min(a, b), Math.max(a, b), o.ground - 0.5, spring, 0, AD, 3);
  }
  if (k.col) return;
  const arc = (i: number, d: number, inset = 0): P3 => { const t = (i / n) * Math.PI; return at(e, c + Math.cos(t) * (AW + 0.05 - inset), spring + Math.sin(t) * (rise - inset), d); };
  m.paint(CLOTH);
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * Math.PI;
    m.faceTo([arc(i, 0), arc(i + 1, 0), arc(i + 1, AD + 0.05), arc(i, AD + 0.05)], e.tx * Math.cos(t), Math.sin(t), e.tz * Math.cos(t));
  }
  const face: P3[] = [at(e, c + AW + 0.05, spring - 0.3, AD + 0.05)];
  for (let i = 0; i <= n; i++) face.push(arc(i, AD + 0.05));
  face.push(at(e, c - AW - 0.05, spring - 0.3, AD + 0.05));
  m.faceTo(face, e.nx, 0, e.nz);
  m.paint(plain(0x14281c)); flat(m, e, c - AW, c + AW, spring - 0.3, 0, AD + 0.05, -1);
  m.paint(CLOTH);
  cheek(m, e, c - AW - 0.05, spring - 0.3, spring, 0, AD + 0.05, -1); cheek(m, e, c + AW + 0.05, spring - 0.3, spring, 0, AD + 0.05, 1);
  const P = (s: number, d: number): P3 => { const [x, z] = pt2(e, c + s, d); return [x, d < 0.5 ? f : k.groundY(x, z) + (d > 3.5 ? 0.02 : 0.06), z]; };
  m.paint(PAD);
  const rows = [0, AD, 2.6, 3.9];
  for (let i = 0; i < rows.length - 1; i++) m.faceTo([P(-0.8, rows[i]), P(0.8, rows[i]), P(0.8, rows[i + 1]), P(-0.8, rows[i + 1])], 0, 1, 0);
  if (k.lod) return;
  m.paint(LAMP); flat(m, e, c - 0.2, c + 0.2, spring - 0.32, 0.5, 0.9, -1);
  k.signs.push({ text: 'BAILEY', lines: ['BAILEY', 'APARTMENTS'], p: at(e, c, spring + 0.18, AD + 0.07), nx: e.nx, nz: e.nz, w: 1.5, h: 0.62, fg: 0xf0efe6, bg: 0x1f3d2c, serif: false, lit: false });
  m.paint(SILVER); cheek(m, e, c - (AW - PIER) + 0.02, f + 1.2, f + 1.6, 0.5, 0.75, 1);
  m.paint(INK); cheek(m, e, c - (AW - PIER) + 0.03, f + 1.25, f + 1.42, 0.55, 0.7, 1);
}

function build(k: MassSite) {
  const m = k.m;
  for (const w of k.detail.walls) {
    if (k.lod < 2) carport(k, w);
    const e = w.e, v = eaveOver(k, e), soffit = v ? v.y : k.mass.y1 - 0.4;
    for (const p of stacksOn(w)) stack(k, w, p, soffit);
    if (!v || k.lod === 2) continue;
    m.paint(plain(0xcbb894)); under(m, e, [at(e, v.s0, v.y, 0), at(e, v.s1, v.y, 0), at(e, v.t1, v.y, v.d), at(e, v.t0, v.y, v.d)], 1.1);
  }
  const o = k.doors.find((d) => d.main);
  if (o) entry(k, o);
  if (k.index !== 0) return;
  well(k);
  if (k.lod === 0) vents(k);
}

export default {
  id: 'osm:way/556865772',
  keepCorrections: true,
  arrange(city, model, reg) {
    K.prepare(city, model, reg, { doors: 'main', noSteps: true, noSign: true });
    const R = model.detail?.[0]?.roof; if (R) cutWell(R, model.c[0], model.c[1]);
  },
  draw: build,
  collide(k) {
    for (const w of k.detail.walls) {
      const b = bays(k, w); if (b) apron(k, b);
      for (const p of stacksOn(w)) stack(k, w, p, k.mass.y1 - 0.4);
    }
    const o = k.doors.find((d) => d.main);
    if (o) entry(k, o);
  },
} satisfies Site;
