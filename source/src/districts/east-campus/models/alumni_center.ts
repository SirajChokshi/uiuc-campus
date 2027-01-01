import type { XZ } from '../../../core/data.ts';
import { Edge, M, edgesOf, lerp, mat, rect, type Door, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0x74392a);
const brickIn = mat('brick', 0x5e2f24);
const stripe = mat('brick', 0x2e211e);
const stripeW = mat('brick', 0x4e2c24);
const bandM = mat('brick', 0x3d2721);
const vent = mat('plain', 0x3a2a25);
const stone = mat('stone', 0xd8cfc0);
const stoneIn = mat('stone', 0xc4bcae);
const frieze = mat('stone', 0xcfc8bb);
const rock = mat('concrete', 0xd4cab8);
const rockD = mat('concrete', 0xcac0ae);
const trim = mat('plain', 0xddd5c5, { r: 0.8 });
const trimD = mat('plain', 0xc9c1b1, { r: 0.8 });
const surround = mat('plain', 0xa89a8c);
const soffit = mat('plain', 0xb8b0a0);
const fascia = mat('plain', 0x8e9398, { r: 0.5, m: 0.3 });
const roof = mat('metal', 0x8d939c, { r: 0.55, m: 0.3 });
const ridge = mat('plain', 0xa9aeb4, { r: 0.5, m: 0.4 });
const flat = mat('concrete', 0x55575a);
const moss = mat('concrete', 0x565e4c);
const paver = mat('pavers', 0xb4aea4);
const deck = mat('concrete', 0x8f8578);
const glass = mat('glass', 0x3d4f5e, { r: 0.14, m: 0.5 });
const sky = mat('glass', 0x4b5c6a, { glow: 0.8 });
const frame = mat('plain', 0xd8d8d2, { r: 0.5 });
const alu = mat('plain', 0xb8bcbc, { r: 0.4, m: 0.4 });
const railM = mat('plain', 0xc6cacb, { r: 0.45, m: 0.3 });
const slat = mat('plain', 0x7c8288, { r: 0.6, m: 0.3 });
const louver = mat('plain', 0x50565c, { r: 0.6, m: 0.3 });
const slabDoor = mat('plain', 0x6e3a32, { r: 0.55 });
const etch = mat('plain', 0x9fb3bd, { r: 0.2, m: 0.3 });
const sconceM = mat('plain', 0xe4e8ea, { r: 0.3, glow: 2.4 });

const CX = 621, CZ = -60;
const HW = 22.7;
const HD = 10.9;
const OD = 13.3;
const RW = 10.3;
const WING = 14.0, WINGD = 13.6;
const EAVE = 15.1, TOP = 20.7, RUN = 11.35, PITCH = (TOP - EAVE) / RUN;
const RIDGE = 20.4;
const HEAD = 12.8;
const SW = 11.3, SWD = 28.6, SWA = 31.3, SWH = 6.1;
const AX = 18.3, AZ = 24.4, AH = 4.6;
const NW = 11.5, NWD = 17.2, NWA = 19.9;

const S = (x0: number, x1: number, z: number) => new Edge([CX + x0, CZ + z], [CX + x1, CZ + z]);
const N = (x1: number, x0: number, z: number) => new Edge([CX + x1, CZ + z], [CX + x0, CZ + z]);
const E = (x: number, z1: number, z0: number) => new Edge([CX + x, CZ + z1], [CX + x, CZ + z0]);
const W = (x: number, z0: number, z1: number) => new Edge([CX + x, CZ + z0], [CX + x, CZ + z1]);
const bx = (k: Kit, m: Mat, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'b', top?: Mat) => k.box(m, CX + x0, y0, CZ + z0, CX + x1, y1, CZ + z1, skip, top);
const wc = (x: number, z: number): XZ => [CX + x, CZ + z];

class Bow {
  r: number; c: number; a: number;
  constructor(half: number, d0: number, d1: number) {
    const s = d1 - d0;
    this.r = (half * half + s * s) / (2 * s); this.c = d1 - this.r; this.a = Math.asin(half / this.r);
  }
  p(t: number, o = 0): P2 { const a = t * this.a; return [Math.sin(a) * (this.r + o), this.c + Math.cos(a) * (this.r + o)]; }
  v(t: number, y: number, o = 0): V3 { const [x, z] = this.p(t, o); return [x, y, z]; }
  get perM() { return 1 / (this.r * this.a); }
  pts(n: number, o = 0, t0 = -1, t1 = 1): P2[] { return Array.from({ length: n + 1 }, (_, i) => this.p(t0 + ((t1 - t0) * i) / n, o)); }
  ring(n: number, d = 0, o = 0): P2[] { const a = this.pts(n, o); return [[a[0][0], d], ...a, [a[n][0], d]]; }
  on(k: Kit, t: number, o: number, fn: () => void) { const [x, z] = this.p(t, o); k.at(x, 0, z, t * this.a, fn); }
  sheet(k: Kit, m: Mat, y0: number, y1: number, o: number, n: number, out = true, t0 = -1, t1 = 1) {
    const row = (y: number) => Array.from({ length: n + 1 }, (_, i) => this.v(t0 + ((t1 - t0) * i) / n, y, o));
    k.grid(m, [row(y0), row(y1)], { flip: !out });
  }
  slab(k: Kit, m: Mat, t0: number, t1: number, y0: number, y1: number, o0: number, o1: number, n: number, faces = 'oitb') {
    if (faces.includes('o')) this.sheet(k, m, y0, y1, o1, n, true, t0, t1);
    if (faces.includes('i')) this.sheet(k, m, y0, y1, o0, n, false, t0, t1);
    for (const [f, y, dir] of [['t', y1, 1], ['b', y0, -1]] as const) {
      if (!faces.includes(f)) continue;
      const a = Array.from({ length: n + 1 }, (_, i) => t0 + ((t1 - t0) * i) / n);
      k.grid(m, [a.map((t) => this.v(t, y, o1)), a.map((t) => this.v(t, y, o0))], { flip: dir < 0 });
    }
    if (faces.includes('e')) for (const [t, s] of [[t0, -1], [t1, 1]]) {
      const a = t * this.a;
      k.polyTo(m, [this.v(t, y0, o0), this.v(t, y0, o1), this.v(t, y1, o1), this.v(t, y1, o0)], [s * Math.cos(a), 0, -s * Math.sin(a)]);
    }
  }
  rock(k: Kit, y0: number, y1: number, o: number, n: number) {
    if (k.lo) return;
    if (!k.hi) return this.sheet(k, rock, y0, y1, o + 0.05, n);
    const c = Math.round(2 / this.perM / 0.7), h = (y1 - y0) / 2;
    this.slab(k, rock, -1, 1, y0, y1, o, o + 0.06, n, 'tb');
    for (let j = 0; j < 2; j++) for (let i = 0; i < c; i++) {
      const st = (2 / c) * (j ? 0.5 : 0), a = Math.max(-1, -1 + (2 * i) / c - st), b = i === c - 1 ? 1 : -1 + (2 * (i + 1)) / c - st;
      const m = (a + b) / 2, lo = y0 + j * h, r = (i * 5 + j * 3) % 4, q = o + 0.09 + 0.015 * r;
      const face = [this.v(a, lo, o + 0.06), this.v(b, lo, o + 0.06), this.v(b, lo + h, o + 0.06), this.v(a, lo + h, o + 0.06)], mid = this.v(m, lo + h / 2, q);
      for (let f = 0; f < 4; f++) k.poly(r === 3 ? rockD : rock, [face[f], face[(f + 1) % 4], mid]);
    }
  }
  pier(k: Kit, m: Mat, t: number, w: number, depth: number, y0: number, y1: number, solid = false) {
    this.on(k, t, 0, () => {
      k.box(m, -w / 2, y0, -depth, w / 2, y1, 0, 'bt');
      if (solid) k.solid(-w / 2, y0, -depth, w / 2, y1, 0);
    });
  }
}
const EAST = Math.PI / 2, WEST = -Math.PI / 2, NORTH = Math.PI, SOUTH = 0;

function course(k: Kit, m: Mat, u0: number, u1: number, y: number, h: number, d = 0.06) {
  if (k.hi && d > 0.03) k.box(m, u0, y, 0, u1, y + h, d, 'n');
  else k.panel(m, u0, y, u1, y + h, Math.max(d, k.lo ? 0.12 : 0.05));
}
function line(k: Kit, u0: number, u1: number, y: number, h = 0.2, m = stripe) {
  if (k.mid) k.panel(m, u0, y, u1, y + h, k.hi ? 0.025 : 0.05);
}

function win(k: Kit, c: number, y: number, w = 1.5, h = 2.3, o: { cols?: number; rows?: number; head?: boolean; apron?: boolean; pair?: boolean; solo?: boolean } = {}) {
  const x0 = c - w / 2, x1 = c + w / 2, y1 = y + h, g = k.glassFor({ glass, lit: 0.3 });
  const head = o.head ?? true, apron = o.apron ?? true;
  if (k.lo) {
    if (o.solo) k.panel(trimD, x0 - 0.08, y - (apron ? 0.5 : 0.15), x1 + 0.08, y1 + (head ? 0.35 : 0), 0.1);
    return k.panel(g, x0, y, x1, y1, 0.18);
  }
  k.panel(g, x0, y, x1, y1, k.hi ? 0.03 : 0.06);
  const cols = o.cols ?? (o.pair ? 4 : 2), rows = o.rows ?? 3;
  if (!k.hi) {
    if (head) k.panel(trim, x0 - 0.04, y1, x1 + 0.04, y1 + 0.4, 0.08);
    k.panel(trim, x0 - 0.04, y - (apron ? 0.58 : 0.18), x1 + 0.04, y, 0.08);
    k.panel(frame, c - 0.07, y, c + 0.07, y1, 0.1);
    return;
  }
  if (head) k.box(trim, x0 - 0.05, y1, 0, x1 + 0.05, y1 + 0.42, 0.1, 'n');
  k.box(trim, x0 - 0.06, y - 0.14, 0, x1 + 0.06, y, 0.16, 'n');
  if (apron) {
    k.panel(trim, x0 - 0.04, y - 0.62, x1 + 0.04, y - 0.14, 0.05);
    k.panel(trimD, x0 + 0.16, y - 0.5, x1 - 0.16, y - 0.24, 0.065);
  }
  const f = 0.1;
  k.box(frame, x0, y, 0, x0 + f, y1, 0.11, 'ntb'); k.box(frame, x1 - f, y, 0, x1, y1, 0.11, 'ntb');
  k.panel(frame, x0 + f, y1 - f, x1 - f, y1, 0.1); k.panel(frame, x0 + f, y, x1 - f, y + 0.08, 0.1);
  for (let i = 1; i < cols; i++) {
    const x = x0 + (w * i) / cols, t = o.pair && i * 2 === cols ? 0.1 : 0.04;
    k.panel(frame, x - t, y, x + t, y1, 0.08);
  }
  for (let i = 1; i < rows; i++) { const yy = y + (h * i) / rows; k.panel(frame, x0, yy - 0.04, x1, yy + 0.04, 0.075); }
}

function farRow(k: Kit, u0: number, u1: number, y: number) {
  if (k.lo) k.panel(surround, u0, y - 0.5, u1, y + FH + 0.35, 0.1);
}

function screen(k: Kit, u0: number, u1: number, y0: number, y1: number, cols: number, rows: number, door = 0, transom = 0) {
  const g: Mat = { ...glass, c: 0x2a3640, glow: door ? 1.1 : 0.6 };
  k.panel(g, u0, y0, u1, y1, k.lo ? 0.1 : k.hi ? 0.03 : 0.06);
  if (k.lo) return;
  const z = k.hi ? 0.07 : 0.1, w = u1 - u0, c = (u0 + u1) / 2, top = transom || 2.6;
  if (!k.hi) {
    for (let i = 1; i < cols; i += cols > 5 ? 2 : 1) k.panel(alu, u0 + (w * i) / cols - 0.06, y0, u0 + (w * i) / cols + 0.06, y1, z);
    k.panel(alu, u0, door ? y0 + top : (y0 + y1) / 2, u1, (door ? y0 + top : (y0 + y1) / 2) + 0.12, z);
    return;
  }
  const bar = (a: number, b: number, cc: number, d: number) => k.panel(alu, a, b, cc, d, z);
  k.box(alu, u0, y0, 0, u0 + 0.08, y1, 0.1, 'ntb'); k.box(alu, u1 - 0.08, y0, 0, u1, y1, 0.1, 'ntb');
  bar(u0, y1 - 0.08, u1, y1); bar(u0, y0, u1, y0 + 0.08);
  const dl = c - door / 2, dr = c + door / 2;
  for (let i = 1; i < cols; i++) {
    const x = u0 + (w * i) / cols;
    bar(x - 0.045, door && x > dl - 0.1 && x < dr + 0.1 ? y0 + top : y0, x + 0.045, y1);
  }
  for (let i = 1; i < rows; i++) {
    const y = y0 + ((y1 - y0) * i) / rows;
    if (door && Math.abs(y - y0 - top) < 0.3) continue;
    if (door && y < y0 + top) { bar(u0, y - 0.04, dl, y + 0.04); bar(dr, y - 0.04, u1, y + 0.04); } else bar(u0, y - 0.04, u1, y + 0.04);
  }
  if (!door) return;
  k.box(alu, u0, y0 + top - 0.1, 0, u1, y0 + top + 0.14, 0.12, 'n');
  const n = door > 3 ? 4 : door > 1.5 ? 2 : 1, lw = door / n;
  for (let i = 0; i < n; i++) {
    const a = dl + i * lw, b = a + lw, t = 0.13, zz = 0.11;
    k.panel(alu, a, y0, a + t, y0 + top, zz); k.panel(alu, b - t, y0, b, y0 + top, zz);
    k.panel(alu, a, y0, b, y0 + 0.28, zz); k.panel(alu, a, y0 + 1.3, b, y0 + 1.37, zz);
    const hx = n === 1 || i % 2 === 0 ? b - 0.22 : a + 0.22;
    k.box(M.steel, hx - 0.02, y0 + 0.85, 0.1, hx + 0.02, y0 + 1.45, 0.18, 'n');
  }
}

function plainDoor(k: Kit, c: number, w = 1.1, h = 2.4, y = 0) {
  if (k.lo) return;
  k.panel(alu, c - w / 2 - 0.07, y, c + w / 2 + 0.07, y + h + 0.07, 0.1);
  k.panel(slabDoor, c - w / 2, y, c + w / 2, y + h, 0.13);
  if (!k.hi) return;
  if (w > 1.4) k.panel(alu, c - 0.02, y, c + 0.02, y + h, 0.15);
  k.box(M.steel, c + w / 2 - 0.3, y + 1, 0.13, c + w / 2 - 0.1, y + 1.05, 0.2, 'n');
}

function sconce(k: Kit, c: number, y = 2.9) {
  if (k.hi) k.box(sconceM, c - 0.16, y - 0.4, 0, c + 0.16, y + 0.4, 0.16, 'n');
}

function star(c: number, y: number, r: number, z: number): V3[][] {
  const pts: V3[] = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2, q = i % 2 ? r * 0.74 : r; return [c + Math.cos(a) * q, y + Math.sin(a) * q, z]; });
  return pts.map((p, i) => [[c, y, z] as V3, p, pts[(i + 1) % 16]]);
}

function railing(k: Kit, x0: number, x1: number, y: number, z: number, emblem = false, h = 1.07) {
  if (k.lo) return;
  const q = (m: Mat, a: number, b: number, c: number, d: number, o = 0) => k.quad2(m, [a, b, z + o], [c, b, z + o], [c, d, z + o], [a, d, z + o]);
  if (!k.hi) { q(railM, x0, y + h - 0.12, x1, y + h); q(railM, x0, y + 0.45, x1, y + 0.52); return; }
  k.box(railM, x0, y + h - 0.06, z - 0.04, x1, y + h, z + 0.04, '');
  q(railM, x0, y + h - 0.22, x1, y + h - 0.18); q(railM, x0, y + 0.2, x1, y + 0.24); q(railM, x0, y + 0.05, x1, y + 0.1);
  const m = (x0 + x1) / 2, n = Math.max(2, Math.round((x1 - x0) / 0.17));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    if (emblem && Math.abs(x - m) < 0.55) continue;
    q(railM, x - 0.018, y + 0.05, x + 0.018, y + h - 0.06);
  }
  if (!emblem) return;
  k.box(etch, m - 0.55, y + 0.12, z - 0.02, m + 0.55, y + h - 0.1, z + 0.02);
  const cy = y + (h + 0.02) / 2;
  for (const [r, zz, mm] of [[0.4, 0.035, M.white], [0.3, 0.045, etch]] as const) for (const t of star(m, cy, r, z + zz)) k.poly(mm, t);
  for (const s of [-0.08, 0, 0.08]) k.panel(M.white, m + s - 0.022, cy - 0.12, m + s + 0.022, cy + 0.12, z + 0.055);
  k.panel(M.white, m - 0.14, cy + 0.1, m + 0.14, cy + 0.14, z + 0.058); k.panel(M.white, m - 0.14, cy - 0.14, m + 0.14, cy - 0.1, z + 0.058);
}

function downpipe(k: Kit, u: number, y0: number) {
  if (k.hi) k.box(alu, u - 0.07, y0, 0.05, u + 0.07, EAVE - 0.3, 0.19, 'nbt');
}

const G0 = 0.5, GH = 3.1, BELT = 3.6, F2 = 5.85, F3 = 10.3, FH = 2.3;

function northRun(k: Kit, e: Edge) {
  const L = e.len, p = L / 5;
  k.on(e, () => {
    course(k, trim, 0, L, BELT, 0.4);
    if (k.mid) for (const y of [1.4, 2.4]) line(k, 0, L, y, 0.14);
    for (const f of [F2, F3]) {
      line(k, 0, L, f - 1.65, 0.28);
      line(k, 0, L, f + 1.0, 0.7, stripeW);
      farRow(k, p * 0.5 - 0.75, L - p * 0.5 + 0.75, f);
      for (let i = 0; i < 5; i++) win(k, p * (i + 0.5), f, 1.42);
    }
    for (let i = 0; i < 5; i++) win(k, p * (i + 0.5), G0, 1.36, GH, { rows: 4, head: false, apron: false });
  });
}

function midRun(k: Kit, e: Edge, low: number) {
  const L = e.len;
  k.on(e, () => {
    for (const f of [F2, F3]) {
      line(k, 0, L, f - 1.65, 0.22, stripeW);
      line(k, 0, L, f + 1.0, 0.6, stripeW);
      win(k, 1.75, f, 1.3, FH, { solo: true });
      win(k, L - 1.75, f, 1.3, FH, { solo: true });
      farRow(k, L / 2 - 6.3, L / 2 + 6.3, f);
      for (const o of [-4.5, 0, 4.5]) win(k, L / 2 + o, f, 3.5, FH, { pair: true });
    }
    downpipe(k, L / 2 - 6.8, low); downpipe(k, L / 2 + 6.8, low);
    if (k.hi) for (const o of [-2.25, 2.25]) k.panel(trimD, L / 2 + o - 0.1, F3 + 1, L / 2 + o + 0.1, F3 + 1.5, 0.04);
  });
}
function vents(k: Kit, us: number[], f: number) {
  if (k.mid) for (const u of us) k.panel(vent, u - 0.27, f + 0.9, u + 0.27, f + 1.6, k.hi ? 0.03 : 0.06);
}

function pavilion(k: Kit, sx: number, sz: number) {
  const x0 = Math.min(sx * RW, sx * HW), x1 = Math.max(sx * RW, sx * HW), z0 = Math.min(sz * HD, sz * OD), z1 = Math.max(sz * HD, sz * OD);
  const front = sz > 0 ? S(x0, x1, OD) : N(x1, x0, -OD);
  const end = sx > 0 ? E(HW, z1, z0) : W(-HW, z0, z1);
  const inner = sx > 0 ? W(RW, z0, z1) : E(-RW, z0, z1);
  k.wall(brick, front, -3, WING); k.wall(brick, end, -3, WING); k.wall(brick, inner, -3, WING);
  const r = rect(CX + x0, CZ + z0, CX + x1, CZ + z1);
  k.cap(moss, r, k.lo ? WING : WINGD);
  if (k.mid) {
    for (const e of [front, end, inner]) k.wall(brick, new Edge(e.b, e.a), WINGD, WING, 0.35);
  }
  if (k.lo) k.solid(CX + x0, -3, CZ + z0, CX + x1, WING, CZ + z1);
  for (const e of [front, end, inner]) k.on(e, () => {
    if (k.mid) k.box(trim, e === front ? -0.06 : 0, WING - 0.42, -0.4, e.len + (e === front ? 0.06 : 0), WING + 0.03, 0.06, '');
    else k.panel(trim, 0, WING - 0.45, e.len, WING, 0.1);
    if (e === inner || sz < 0 && e === front) return;
    const c = e.len / 2;
    if (e === end) {
      course(k, trim, 0, e.len, BELT, 0.4);
      line(k, 0, e.len, 2.4, 0.16);
      win(k, c, G0, 1.3, GH, { head: false, apron: false });
      for (const f of [F2, F3]) { line(k, 0, e.len, f - 1.45, 0.2); win(k, c, f, 1.3, 2.2, { solo: true }); }
    }
  });
  return front;
}

function facades(k: Kit) {
  for (const sx of [-1, 1]) {
    northRun(k, pavilion(k, sx, -1));
    const e = pavilion(k, sx, 1);
    k.on(e, () => {
      if (sx > 0) {
        course(k, trim, 0, e.len, BELT, 0.4, 0.05);
        course(k, trim, 0, e.len, 8.25, 0.45, 0.05);
        course(k, trim, 0, e.len, 12.7, 0.42, 0.05);
        line(k, 0, e.len, 9.0, 0.2); line(k, 0, e.len, 4.9, 0.18, stripeW);
        for (const f of [F2, F3]) vents(k, [2.6, 5.2, 7.8, 10.4], f - 0.3);
      } else {
        for (const f of [F2, F3]) {
          line(k, 0, e.len, f - 1.65, 0.22, stripeW);
          vents(k, [1.3, 3.6], f);
          farRow(k, 5.3, 11.6, f);
          for (let i = 0; i < 3; i++) win(k, 6.1 + i * 2.35, f, 1.55);
        }
        for (const y of [1.2, 2.4, 3.6]) line(k, 0, e.len, y, 0.2, stripeW);
      }
    });
  }
  const s = S(-RW, RW, HD), n = N(RW, -RW, -HD);
  k.wall(brick, s, SWH - 0.3, HEAD); k.wall(brick, n, 9.6, HEAD);
  midRun(k, s, SWH - 0.2);
  k.on(n, () => {
    line(k, 0, n.len, F3 + 1.0, 0.6, stripeW);
    win(k, 1.75, F3, 1.4, FH, { solo: true }); win(k, n.len - 1.75, F3, 1.4, FH, { solo: true });
    farRow(k, n.len / 2 - 6.4, n.len / 2 + 6.4, F3);
    for (const o of [-4.5, 0, 4.5]) win(k, n.len / 2 + o, F3, 3.7, FH, { pair: true });
    downpipe(k, n.len / 2 - 6.8, 9.9); downpipe(k, n.len / 2 + 6.8, 9.9);
  });
  for (const e of [s, n]) k.on(e, () => k.panel(frieze, 0, HEAD, e.len, EAVE - 0.25, 0));
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) k.wall(frieze, sz > 0 ? S(Math.min(sx * RW, sx * HW), Math.max(sx * RW, sx * HW), HD) : N(Math.max(sx * RW, sx * HW), Math.min(sx * RW, sx * HW), -HD), WINGD, EAVE - 0.25);
}

const O1 = 4.1, S2 = 5.5, O2 = 8.4, S3 = 9.8, O3 = 12.7, CORN = 14.75;
const FLOOR = 0.16;
const side = new Bow(HD, 1.9, 5.3);

const floor = (k: Kit, ring: P2[]) => (k.lo ? k.cap(paver, ring, FLOOR) : k.prism(paver, ring, -3, FLOOR));

function loggia(k: Kit, east: boolean) {
  const n = k.pick(20, 10, 5), T = 0.8, PW = 1.35;
  const s2 = east ? S2 : 4.95, s3 = east ? S3 : 9.4, spans: [number, number][] = [[O1, s2], [O2, s3], [O3, CORN]];
  k.at(CX + (east ? HW : -HW), 0, CZ, east ? EAST : WEST, () => {
    k.panel(brickIn, -HD, -3, HD, CORN, 0);
    const ring = side.ring(n);
    floor(k, ring);
    for (const [a, b] of spans) { k.cap(soffit, ring, a + 0.02, true); if (b < CORN) k.cap(deck, ring, b - 0.02); }
    for (const [a, b] of spans) {
      side.slab(k, stone, -1, 1, a, b, -T, 0.04, n, a === O3 || k.lo ? 'o' : 'oi');
      if (k.lo) continue;
      side.rock(k, a + (a === O3 ? 0.06 : 0), a === O3 ? a + 0.7 : a + (b - a > 1.2 ? 0.42 : 0.3), 0.04, n);
      if (a < O3 && k.hi) side.slab(k, trim, -1, 1, b - 0.12, b + 0.02, -T, 0.1, n, 'otb');
      if (a === O3 && k.hi) side.rock(k, 13.75, 14.15, 0.04, n);
    }
    side.slab(k, trimD, -1, 1, CORN - 0.35, EAVE - 0.25, -T, 0.25, n, 'ob');
    for (const g of [-1, 1]) {
      const [x, d] = side.p(g);
      const a = g < 0 ? x : x - 0.7;
      if (east) { k.box(brick, a, 0, 0, a + 0.7, O1, d, 'ntb'); k.box(trim, a - 0.05, BELT, 0, a + 0.75, BELT + 0.4, d, 'nt'); k.box(stone, a, O1, 0, a + 0.7, CORN, d, 'ntb'); }
      else k.box(stone, a, 0, 0, a + 0.7, CORN, d, 'ntb');
      if (k.lo) k.solid(a, -3, 0, a + 0.7, CORN, d);
    }
    const inset = (PW / 2) * side.perM, tcs = Array.from({ length: 6 }, (_, i) => Math.max(-1 + inset, Math.min(1 - inset, -1 + i * 0.4)));
    if (k.lo) tcs.forEach((t) => side.on(k, t, 0, () => {
      k.box(stone, -PW / 2, 0, -T, PW / 2, O3, 0, 'btn');
      k.solid(-PW / 2, -3, -T, PW / 2, O1, 0);
    }));
    else tcs.forEach((t, i) => {
      const outer = i === 0 || i === 5;
      if (east && outer) { side.pier(k, brick, t, PW, T, 0, 1.3); side.pier(k, stone, t, PW, T, 1.3, O1); }
      else side.pier(k, stone, t, PW, T, 0, O1);
      side.pier(k, stone, t, PW, T, s2, O2); side.pier(k, stone, t, PW, T, s3, O3);
      side.on(k, t, 0.01, () => sconce(k, 0, east ? 2.6 : 2.9));
    });
    if (k.lo) k.solidPrism(ring, O1, CORN);
    if (!east) for (let i = 0; i < 5; i++) for (const y of [s2, s3]) {
      const a = side.p(tcs[i] + inset, -0.35), b = side.p(tcs[i + 1] - inset, -0.35);
      k.on(new Edge(a, b), () => railing(k, 0, Math.hypot(b[0] - a[0], b[1] - a[1]), y, 0, i === 2 && y === s2));
    }
    if (east) eastInside(k); else westInside(k);
    if (east) canopy(k, n);
  });
}

function eastInside(k: Kit) {
  screen(k, -2.6, 2.6, FLOOR, O1, 5, 4, 2.1, 2.6);
  screen(k, -2.6, 2.6, S2, O2, 5, 3);
  screen(k, -2.6, 2.6, S3, O3, 5, 3);
  for (const g of [-1, 1]) {
    for (const [y0, y1] of [[FLOOR + 0.6, O1 - 0.2], [S2 + 0.2, O2 - 0.3], [S3 + 0.2, O3 - 0.3]]) {
      const a = g * 4.6 - 1.5, b = g * 4.6 + 1.5;
      screen(k, a, b, y0, y1, 3, 3);
      if (k.mid) course(k, trim, a - 0.08, b + 0.08, y0 - 0.22, 0.22, 0.1);
    }
    for (const y of [1.5, 2.8]) line(k, Math.min(g * 6.4, g * HD), Math.max(g * 6.4, g * HD), y, 0.16, stripeW);
  }
  screen(k, -9.2, -8.0, FLOOR, FLOOR + 2.6, 1, 2);
}

function westInside(k: Kit) {
  const fl: [number, number][] = [[FLOOR, O1], [4.95, O2], [9.4, O3]];
  fl.forEach(([y0, y1], i) => {
    for (const g of [-1, 1]) {
      const a = g < 0 ? -HD : 2.3, b = g < 0 ? -2.3 : HD;
      for (let y = y0 + 0.9; y < y1 - 0.3; y += 1.15) line(k, a, b, y, 0.18);
      sconce(k, g * 4.7, y0 + 2.3);
    }
    screen(k, -2.3, 2.3, y0, y1, 4, i ? 3 : 4, 1.9, i ? 2.15 : 2.6);
  });
  fl.forEach(([y0, y1], i) => screen(k, -8.3, -7.1, y0, y1, 1, i ? 3 : 4));
  plainDoor(k, 8.2, 1.1, 2.4, FLOOR);
}

function canopy(k: Kit, m: number) {
  const t = 0.68, Y = 3.95, D = 2.3, n = Math.round(m * 0.7);
  const inner = side.pts(n, -0.1, -t, t), outer = side.pts(n, D, -t, t).reverse();
  const lip: P2[] = [...inner, ...outer];
  for (const e of edgesOf(lip)) k.wall(railM, e, Y, Y + 0.16);
  k.cap(roof, lip, Y + 0.16); k.cap(soffit, lip, Y, true);
  if (!k.mid) return;
  for (const q of [-0.6, -0.2, 0.2, 0.6]) {
    k.beam(M.steel, side.v(q, Y + 0.18, D - 0.2), side.v(q, 6.1, 0), 0.07);
    if (k.hi) side.on(k, q, 0, () => k.box(M.darkFrame, -0.07, 5.95, 0, 0.07, 6.3, 0.12, 'n'));
  }
  if (k.hi) for (const q of [-0.4, 0, 0.4]) { const [x, z] = side.p(q, 1.1); k.cbox(M.lamp, x, Y - 0.04, z, 0.3, 0.04, 0.3, 't'); }
}

const NB = new Bow(NW, NWD - HD, NWA - HD), BACK = new Bow(NW - 1.2, 0.3, 3.1);
const ND = 5.65, NO = 8.8, NT = 10.3;

function portico(k: Kit) {
  const n = k.pick(15, 10, 5), T = 0.8, PW = 1.4, run = NWD - HD;
  k.at(CX, 0, CZ - HD, NORTH, () => {
    k.panel(brickIn, -NW, -1, NW, 9.7, 0);
    const ring = NB.ring(n);
    floor(k, ring);
    k.cap(soffit, ring, 4.7, true);
    k.cap(deck, ring, ND);
    if (k.lo) k.solidPrism(ring, 4.6, ND);

    const ts = k.lo ? [-1, -0.6, -0.2, 0.2, 0.6, 1] : [-1, -0.8, -0.6, -0.4, -0.2, 0.2, 0.4, 0.6, 0.8, 1];
    const segs = ts.map((t) => BACK.p(t)), last = segs.length - 1;
    const outline = (o: number): P2[] => { const q = ts.map((t) => BACK.p(t, o)); return [[q[0][0], 0], ...q, [q[last][0], 0]]; };
    const back = outline(0), mid = (last - 1) / 2;
    k.prism(k.lo ? { ...glass, glow: 0.5 } : brickIn, back, 0, NO - 0.3, null);
    if (k.mid) k.prism(stoneIn, outline(0.14), 4.0, 4.45, null);
    k.prism(frieze, outline(k.mid ? 0.15 : 0), NO - 0.3, 9.95, moss, k.mid);
    if (k.lo) k.solidPrism(back, -3, 5.0);
    if (k.mid) for (let i = 0; i < last; i++) {
      const e = new Edge(segs[i], segs[i + 1]), inset = i === 0 || i === last - 1 ? 0.5 : 0;
      k.on(e, () => {
        screen(k, 0, e.len, FLOOR, 4.0, i === mid ? 4 : 2, 4, i === mid ? 3.6 : 0, 2.7);
        screen(k, inset, e.len - inset, ND, NO - 1.15, i === mid ? 5 : 2, 2);
      });
    }

    NB.slab(k, stone, -1, 1, 4.3, ND, -1.2, 0.05, n, k.lo ? 'o' : 'ob');
    NB.rock(k, 4.36, 4.78, 0.05, n);
    if (k.mid) NB.slab(k, trim, -1, 1, ND, ND + 0.03, -1.0, 0.05, n, 't');
    NB.slab(k, stone, -1, 1, NO, NT - 0.35, -1.5, 0.04, n, 'oib');
    NB.slab(k, trim, -1, 1, NT - 0.35, NT, -1.55, 0.4, n, k.lo ? 'ot' : 'oitb');
    const inset = (PW / 2) * NB.perM, tcs = Array.from({ length: 6 }, (_, i) => Math.max(-1 + inset, Math.min(1 - inset, -1 + i * 0.4)));
    tcs.forEach((t, i) => {
      NB.pier(k, stone, t, PW, T, 0, 4.3, k.lo); NB.pier(k, stone, t, PW, T, ND, NO);
      NB.on(k, t, 0.01, () => sconce(k, 0, 2.9));
      const [x, d] = NB.p(t, -1.3), end = i === 0 || i === 5;
      if (end) k.box(stone, x - 0.4, NO, 0, x + 0.4, NT - 0.35, d + 0.2, 'n');
      else k.beam(stone, [x * 0.85, NT - 0.5, 0.5], [x, NT - 0.5, d + 0.2], 0.8, 0.8);
      if (!end) return;
      k.box(trim, x - 0.5, NT - 0.35, 0, x + 0.5, NT - 0.01, d + 0.4, 'n');
      k.box(stone, x - 0.45, 4.3, 0, x + 0.45, ND + 0.04, run, 'n');
      const px = x;
      for (const [a, b] of [[0, 1.6], [3.6, 4.9]] as const) {
        k.box(stone, px - 0.4, 0, a, px + 0.4, 4.3, b, 'bt'); k.box(stone, px - 0.4, ND, a, px + 0.4, NO, b, 'bt');
        if (k.lo) k.solid(px - 0.4, -3, a, px + 0.4, 4.3, b);
      }
      const s = i ? 1 : -1;
      for (const [a, b] of [[1.6, 3.6], [4.9, run - 0.4]] as const) {
        const e = s > 0 ? new Edge([px, b], [px, a]) : new Edge([px, a], [px, b]);
        k.on(e, () => railing(k, 0, e.len, ND, 0));
      }
    });
    for (let i = 0; i < 5; i++) {
      const a = NB.p(tcs[i] + inset, -0.4), b = NB.p(tcs[i + 1] - inset, -0.4), e = new Edge(a, b);
      k.on(e, () => railing(k, 0, e.len, ND, 0, i === 2));
    }
    if (k.hi) for (const x of [-5.5, 0, 5.5]) k.cbox(M.lamp, x, 4.65, 5, 0.5, 0.05, 0.5, 't');
  });
}

const SB = new Bow(SW, SWD, SWA);
function hall(k: Kit) {
  const n = k.pick(12, 8, 6);
  const ring = ([[-SW, HD], ...SB.pts(n), [SW, HD]] as P2[]).map(([x, d]) => wc(x, d));
  const es = edgesOf(ring).filter((e) => e.mid[1] > CZ + HD + 0.01);
  for (const e of es) k.wall(brick, e, -3, SWH);
  if (k.lo) k.solidPrism(ring, -3, SWH);
  k.cap(flat, ring, k.lo ? SWH : SWH - 0.3);
  if (k.mid) k.parapet(trimD, ring, SWH - 0.3, 0.32, 0.35);
  for (const e of es) k.on(e, () => {
    course(k, trim, -0.01, e.len + 0.01, SWH - 0.45, 0.45, 0.07);
    if (k.hi) k.box(trimD, 0, SWH - 0.58, 0, e.len, SWH - 0.45, 0.035, 'nt');
    for (const y of [0.9, 2.05, 3.2, 4.35]) line(k, 0, e.len, y, 0.2, bandM);
  });
  bx(k, brick, SW, -3, OD, AX, AH - 0.2, AZ, 'bwn', flat);
  if (k.lo) k.solid(CX + SW, -3, CZ + OD, CX + AX, AH, CZ + AZ);
  const r = rect(CX + SW, CZ + OD, CX + AX, CZ + AZ);
  if (k.mid) k.parapet(trimD, r, AH - 0.2, 0.4, 0.3);
  for (const e of [S(SW, AX, AZ), E(AX, AZ, OD)]) k.on(e, () => {
    course(k, trim, 0, e.len, AH - 0.5, 0.62, 0.05);
    for (const y of [0.9, 2.05, 3.2]) line(k, 0, e.len, y, 0.18, bandM);
  });
  if (k.mid) k.cbox(M.steel, CX + 15, AH, CZ + 16, 1, 0.5, 1);
  return [...es.map((e) => ({ e })), { e: S(SW, AX, AZ), h: 2.7 }, { e: E(AX, AZ, OD) }];
}

const yR = (z: number) => TOP - Math.abs(z) * PITCH;
const P = (x: number, y: number, z: number): V3 => [CX + x, y, CZ + z];
const eaveBow = new Bow(RUN, HW + 2.1, HW + 5.75);

function roofing(k: Kit) {
  const gw = 4.5, GB = yR(gw), n = k.pick(16, 10, 6);
  for (const s of [-1, 1]) {
    k.polyTo(roof, [P(-RIDGE, EAVE, s * RUN), P(RIDGE, EAVE, s * RUN), P(RIDGE, TOP, 0), P(-RIDGE, TOP, 0)], [0, 1, 0]);
    bx(k, fascia, -HW - 2.1, EAVE - 0.3, s * HD, HW + 2.1, EAVE - 0.005, s * RUN, s > 0 ? 'tn' : 'ts');
    if (k.lo) k.solidQuad(P(-RIDGE, EAVE, s * RUN), P(RIDGE, EAVE, s * RUN), P(RIDGE, TOP, 0), P(-RIDGE, TOP, 0));
  }
  for (const g of [-1, 1]) {
    const low = eaveBow.pts(n).map(([u, d]) => P(g * d, EAVE, u));
    const top = low.map((_, i) => P(g * RIDGE, GB, gw * (-1 + (2 * i) / n)));
    for (let i = 0; i < n; i++) k.polyTo(roof, [low[i], low[i + 1], top[i + 1], top[i]], [0, 1, 0]);
    for (const [i, s] of [[0, -1], [n, 1]]) {
      k.polyTo(roof, [P(g * RIDGE, EAVE, s * RUN), low[i], top[i]], [0, 1, 0]);
      if (k.mid) k.beam(ridge, lerp(low[i], top[i], 0.06), top[i], 0.16, 0.1);
    }
    const v = (z: number, y: number, o = 0) => P(g * (RIDGE + o), y, z);
    k.polyTo(louver, [v(-gw, GB), v(gw, GB), v(0, TOP)], [g, 0, 0]);
    k.at(CX, 0, CZ, g > 0 ? EAST : WEST, () => {
      eaveBow.slab(k, fascia, -1, 1, EAVE - 0.3, EAVE - 0.005, -0.9, 0, n, k.lo ? 'o' : 'ob');
    });
    if (!k.mid) continue;
    for (const s of [-1, 1]) k.beam(ridge, v(s * (gw + 0.2), GB - 0.14, 0.12), v(0, TOP - 0.06, 0.12), 0.3, 0.32);
    const rows = k.pick(9, 4, 0);
    for (let i = 1; i < rows; i++) {
      const y = GB + ((TOP - GB) * i) / rows, w = (TOP - y) / PITCH - 0.4;
      k.polyTo(slat, [v(-w, y, 0.04), v(w, y, 0.04), v(w - 0.14, y + 0.07, 0.04), v(-w + 0.14, y + 0.07, 0.04)], [g, 0, 0]);
    }
    if (k.hi) for (const z of [-1.5, 1.5]) k.polyTo(slat, [v(z - 0.06, GB, 0.07), v(z + 0.06, GB, 0.07), v(z + 0.06, yR(z) - 0.2, 0.07), v(z - 0.06, yR(z) - 0.2, 0.07)], [g, 0, 0]);
  }
  if (k.mid) bx(k, ridge, -RIDGE, TOP - 0.1, -0.12, RIDGE, TOP + 0.08, 0.12);

  const L = 9.2, Wd = 2.0, up = 0.3, base = yR(Wd) + up, apex = TOP + up;
  for (const s of [-1, 1]) {
    k.polyTo(sky, [P(-L, base, s * Wd), P(L, base, s * Wd), P(L, apex, 0), P(-L, apex, 0)], [0, 1, 0]);
    k.polyTo(fascia, [P(-L, yR(Wd), s * Wd), P(L, yR(Wd), s * Wd), P(L, base, s * Wd), P(-L, base, s * Wd)], [0, 0, s]);
    for (const q of [-1, 1]) k.polyTo(fascia, [P(s * L, yR(Wd), q * Wd), P(s * L, base, q * Wd), P(s * L, apex, 0), P(s * L, TOP, 0)], [s, 0, 0]);
    if (k.lo) continue;
    const nb = k.pick(12, 6, 6);
    for (let i = 0; i <= nb; i++) {
      const x = -L + (2 * L * i) / nb;
      k.polyTo(ridge, [P(x - 0.07, base + 0.04, s * Wd), P(x + 0.07, base + 0.04, s * Wd), P(x + 0.07, apex + 0.04, 0), P(x - 0.07, apex + 0.04, 0)], [0, 1, 0]);
    }
    if (k.hi) { const y = yR(1) + up + 0.03; k.polyTo(ridge, [P(-L, y - 0.03, s * 1.06), P(L, y - 0.03, s * 1.06), P(L, y + 0.03, s * 0.94), P(-L, y + 0.03, s * 0.94)], [0, 1, 0]); }
  }
  if (k.mid) bx(k, ridge, -L, apex - 0.08, -0.1, L, apex + 0.1, 0.1);

  for (const gx of [-1, 1]) for (const gz of [-1, 1]) {
    const x = gx * 10, z = gz * 7.8, w = 1.0, d = 1.4, H = 21.4;
    bx(k, brick, x - w, 15.5, z - d, x + w, H - 0.8, z + d, 'bt');
    if (k.mid) bx(k, trim, x - w - 0.05, 17.7, z - d - 0.05, x + w + 0.05, 18.15, z + d + 0.05, '');
    bx(k, trim, x - w - 0.08, H - 0.8, z - d - 0.08, x + w + 0.08, H, z + d + 0.08, k.lo ? 'b' : '');
    if (k.mid) k.hip(trimD, CX + x - w, CZ + z - d, CX + x + w, CZ + z + d, H, 0.3, 0.04);
  }
}

function spare(k: Kit, d: Door, hosts: { e: Edge; h?: number }[]) {
  const [x, z] = d.at, clamp = (e: Edge, m = 0) => Math.min(Math.max(e.u(x, z), Math.min(m, e.len / 2)), Math.max(e.len - m, e.len / 2));
  let best = hosts[0], bd = Infinity;
  for (const q of hosts) {
    const p = q.e.at(clamp(q.e)), dd = Math.hypot(p[0] - x, p[1] - z) + (q.e.len < 1.5 ? 1 : 0);
    if (dd < bd) { bd = dd; best = q; }
  }
  d.done = true;
  k.on(best.e, () => plainDoor(k, clamp(best.e, 1), Math.min(1.6, best.e.len), best.h ?? 2.4));
}

export default {
  key: 'alumni_center',
  name: 'Alice Campbell Alumni Center',
  ids: ['osm:way/175637445'],
  ref: [593.2, -79.9, 649.6, -28.6],
  match: /(?!)/,
  height: 15,
  ownCollision: true,
  view: [0.85, 0.5],
  doors: [
    { at: wc(HW + 5.3, 0), main: true }, { at: wc(-HW - 5.3, 0) }, { at: wc(0, -NWA) },
    { at: wc(SW - 1, SWD + 0.5) }, { at: wc(-SW + 1, SWD + 0.5) }, { at: wc(16, AZ) },
  ],
  build(k, s) {
    facades(k);
    loggia(k, true); loggia(k, false);
    portico(k);
    const hosts: { e: Edge; h?: number }[] = hall(k);
    roofing(k);
    if (k.lo) k.solid(CX - HW, -3, CZ - HD, CX + HW, EAVE, CZ + HD);
    hosts.push({ e: S(-HW, -SW, OD) }, { e: S(AX, HW, OD) }, { e: N(-NW, -HW, -OD) }, { e: N(HW, NW, -OD) });
    for (const d of s.doors) {
      const x = d.at[0] - CX, z = d.at[1] - CZ;
      const porticoed = (Math.abs(x) > HW - 1 && Math.abs(z) < HD + 0.5) || (z < -HD && Math.abs(x) < NW + 0.5);
      if (porticoed) d.done = true; else spare(k, d, hosts);
    }
    k.light([CX + HW + 3.5, 3.6, CZ], 0xffd2a0, 1.3, 16);
    k.light([CX - HW - 3.5, 3.6, CZ], 0xffd2a0, 1.1, 14);
    k.light([CX, 4, CZ - 16], 0xffd2a0, 1.1, 14);
    k.light([CX, 8, CZ - 16], 0xffd2a0, 0.8, 12);
  },
} satisfies Model;
