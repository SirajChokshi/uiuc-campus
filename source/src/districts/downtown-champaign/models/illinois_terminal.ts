import { Edge, M, mat, sides, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0x7a3a38);
const brickD = mat('brick', 0x683332);
const stone = mat('stone', 0xcfc6b2);
const trim = mat('plain', 0xcfc6b2, { r: 0.8 });
const trimD = mat('plain', 0xb3ab99, { r: 0.8 });
const frame = mat('plain', 0xd2d1c8, { r: 0.6 });
const glass = mat('glass', 0x74706a, { r: 0.22, m: 0.4 });
const glassLo = mat('glass', 0x3e3c39, { r: 0.2, m: 0.4 });
const doorG = mat('glass', 0x3a3733, { m: 0.4, glow: 0.9 });
const roof = mat('metal', 0xa2a5aa, { r: 0.6, m: 0.3 });
const canopy = mat('plain', 0x8f8e8a, { r: 0.6, m: 0.15 });
const canopyTop = mat('concrete', 0x8a8a88);
const soffit = mat('plain', 0xa39e94);
const clad = mat('plain', 0xaeada7, { r: 0.5, m: 0.15 });
const conc = mat('concrete', 0x9c978d);
const pipe = mat('plain', 0x8c9094, { r: 0.5, m: 0.3 });

const OX = -1188.9, OZ = -922.05, YAW = -0.3083, CO = Math.cos(YAW), SI = Math.sin(YAW);
const toWorld = (x: number, z: number): P2 => [OX + CO * x + SI * z, OZ - SI * x + CO * z];

const X0 = -11.2, X1 = 11.5, Z0 = -26.8, Z1 = 26.8;
const PX0 = -7.2, PX1 = 6.6, PZ = 30.8;
const ARC = 7.0;
const G = 3.9, SILL = 5.3, SPRING = 10.5, BAND = 12.9, LEDGE = 13.8;

const lit = (m: Mat, glow: number): Mat => ({ ...m, glow });
const E = (ax: number, az: number, bx: number, bz: number) => new Edge([ax, az], [bx, bz]);

function fan(k: Kit, m: Mat, u: number, ys: number, r: number, z: number, n: number) {
  const pts: V3[] = [];
  for (let i = 0; i <= n; i++) { const a = (Math.PI * i) / n; pts.push([u + Math.cos(a) * r, ys + Math.sin(a) * r, z]); }
  k.poly(m, pts);
}
function ring(k: Kit, m: Mat, u: number, ys: number, r: number, t: number, d: number, n: number) {
  const p = (i: number, o: number, z: number): V3 => { const a = (Math.PI * i) / n; return [u + Math.cos(a) * (r + o), ys + Math.sin(a) * (r + o), z]; };
  for (let i = 0; i < n; i++) {
    k.quad(m, p(i, 0, d), p(i, t, d), p(i + 1, t, d), p(i + 1, 0, d));
    if (k.hi) { k.quad(m, p(i, t, 0), p(i + 1, t, 0), p(i + 1, t, d), p(i, t, d)); k.quad(m, p(i, 0, d), p(i + 1, 0, d), p(i + 1, 0, 0), p(i, 0, 0)); }
  }
}
function disc(k: Kit, m: Mat, u: number, y: number, r: number, z: number, n = 16) {
  k.poly(m, Array.from({ length: n }, (_, i): V3 => [u + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r, z]));
}

function arch(k: Kit, u: number, w: number) {
  const r = w / 2, mid = 8.0;
  if (k.lo) { k.panel(lit(glass, 0.45), u - r, SILL, u + r, SPRING + r * 0.8, 0.08); return; }
  const q = k.rnd(), v = q < 0.2 ? 0.08 : 0.25 + q * 0.4, n = k.hi ? 12 : 6;
  const up = lit(glass, v), lo = lit(glassLo, v);
  k.panel(lo, u - r, SILL, u + r, mid, 0.04);
  k.panel(up, u - r, mid, u + r, SPRING, 0.04);
  fan(k, up, u, SPRING, r, 0.04, n);
  ring(k, trim, u, SPRING, r, 0.26, 0.1, n);
  for (const s of [-1, 1]) k.panel(frame, u + s * r - 0.06, SILL, u + s * r + 0.06, SPRING, 0.07);
  for (const s of [-1, 1]) {
    const o = (s * w) / 6, top = SPRING + Math.sqrt(r * r - o * o);
    k.panel(frame, u + o - 0.045, SILL, u + o + 0.045, top, 0.07);
  }
  k.relief(frame, u - r, mid - 0.09, u + r, mid + 0.09, 0.08);
  if (k.hi) {
    ring(k, frame, u, SPRING, r - 0.08, 0.08, 0.065, 8);
    k.panel(frame, u - r, SPRING - 0.25, u + r, SPRING - 0.17, 0.075);
  }
}

function arches(k: Kit, c: number, n: number, w: number, pitch: number) {
  const a = c - ((n - 1) / 2) * pitch;
  for (let i = 0; i < n; i++) {
    arch(k, a + i * pitch, w);
    if (i && k.mid) k.relief(trim, a + (i - 1) * pitch + w / 2, SPRING - 0.24, a + i * pitch - w / 2, SPRING + 0.02, 0.1);
  }
  if (k.lo) { k.panel(trim, a - w / 2, SPRING - 0.15, a + (n - 1) * pitch + w / 2, SPRING + 0.05, 0.12); }
  k.relief(trim, a - w / 2 - 0.15, SILL - 0.25, a + (n - 1) * pitch + w / 2 + 0.15, SILL, 0.14);
}

function pilaster(k: Kit, u: number, w = 0.9, block = false) {
  if (k.lo) return;
  k.box(brick, u - w / 2, G, 0, u + w / 2, BAND - 0.1, 0.18, 'nbt');
  k.relief(trim, u - w / 2 - 0.05, BAND - 0.1, u + w / 2 + 0.05, BAND + 0.55, 0.24);
  if (block && k.mid) {
    k.relief(trimD, u - 0.3, G + 0.55, u + 0.3, G + 1.15, 0.04, 0.18);
    if (k.hi) k.panel(trim, u - 0.18, G + 0.67, u + 0.18, G + 1.03, 0.24);
  }
}

function body(k: Kit, e: Edge, ext = 0) {
  k.wall(brick, e, G, BAND + 0.2);
  k.on(e, () => {
    const L = e.len;
    k.relief(trim, -ext * 0.12, G - 0.1, L + ext * 0.12, G + 0.16, 0.2);
    if (k.lo) { k.panel(trim, 0, BAND, L, LEDGE, 0.1); return; }
    const x = (d: number) => ext * d;
    k.relief(trimD, -x(0.06), BAND - 0.05, L + x(0.06), BAND + 0.25, 0.07);
    k.relief(trim, -x(0.14), BAND + 0.25, L + x(0.14), BAND + 0.38, 0.15);
    k.box(trim, -x(0.3), BAND + 0.55, -0.1, L + x(0.3), LEDGE, 0.3, 'n');
    k.panel(trimD, 0, BAND + 0.38, L, BAND + 0.55, 0.03);
  });
}

function shopWin(k: Kit, u: number, w: number, y0 = 0.6, y1 = 3.3, door = 0) {
  const x0 = u - w / 2, x1 = u + w / 2;
  k.panel(lit(glassLo, 0.6), x0, y0, x1, y1, 0.04);
  if (door) gdoor(k, u + (door === 2 ? w / 4 : 0), door === 2 ? w / 2 : Math.min(w, 2.6), 0, y1, true);
  if (k.lo) return;
  const n = Math.max(2, Math.round(w / 1.05));
  for (let i = 0; i <= n; i++) {
    const x = x0 + (w * i) / n;
    if (k.hi || i === n >> 1) k.panel(frame, x - 0.05, y0, x + 0.05, y1, 0.07);
  }
  k.panel(frame, x0, 2.5, x1, 2.6, 0.075);
  if (k.hi) {
    k.panel(frame, x0, y1 - 0.08, x1, y1, 0.075);
    k.relief(trim, x0 - 0.08, y0 - 0.1, x1 + 0.08, y0, 0.1);
    if (y0 > 0.5) k.panel(frame, x0, y0 + 0.45, x1, y0 + 0.5, 0.07);
  }
}

function gdoor(k: Kit, u: number, w = 2.2, y = 0, top = 3.2, over = false) {
  const x0 = u - w / 2, x1 = u + w / 2, z = over ? 0.1 : 0.05, fr = frame;
  k.panel(doorG, x0, y, x1, top, z);
  if (k.lo) return;
  const t = 0.07, f = (a: number, b: number, c: number, d: number) => (k.hi ? k.relief(fr, a, b, c, d, 0.08, z) : k.panel(fr, a, b, c, d, z + 0.03));
  f(x0, y, x0 + t * 1.4, top); f(x1 - t * 1.4, y, x1, top); f(u - t, y, u + t, y + 2.45);
  f(x0, y + 2.4, x1, y + 2.55);
  if (k.hi) {
    f(x0, y, x1, y + 0.25); f(x0, top - 0.1, x1, top);
    for (const s of [-1, 1]) k.relief(M.steel, u + s * w * 0.06, y + 1, u + s * (w / 2 - 0.15), y + 1.06, 0.14, z);
  }
}

function col(k: Kit, x: number, z: number, y0: number, y1: number, r = 0.36) {
  const b = r * 1.3;
  k.cbox(trim, x, y0 - 0.6, z, b * 2, 1.45, b * 2);
  k.lathe(trim, x, y0 + 0.85, z, [[r, 0], [r, y1 - y0 - 1.15]], 14);
  if (k.mid) { k.cbox(trim, x, y1 - 0.3, z, b * 2, 0.3, b * 2, 't'); if (k.hi) k.box(trimD, x - b - 0.04, y0 + 0.75, z - b - 0.04, x + b + 0.04, y0 + 0.9, z + b + 0.04); }
  else k.cbox(trim, x, y1 - 0.3, z, b * 2, 0.3, b * 2, 'bt');
  k.solid(x - b, -3, z - b, x + b, y1, z + b);
}

function slab(k: Kit, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  k.solid(x0, y0, z0, x1, y1, z1);
  k.solidQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
}

function down(k: Kit, m: Mat, x0: number, z0: number, x1: number, z1: number, y: number) { k.quad(m, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]); }

function clerestory(k: Kit, e: Edge, top: number, piers: number[], o: { pipes?: number[]; n0?: number; n1?: number } = {}) {
  const L = e.len, rec = 1.0, head = top - 1.25, e0 = o.n0 ?? 0.3, e1 = o.n1 ?? 0.3;
  k.on(e, () => {
    const g = lit(tint(glass, 0.95), 0.35);
    if (k.lo) {
      k.panel(g, 0, LEDGE, L, head, -0.4);
      k.box(trim, -e0, head, -0.4, L + e1, top, 0.25, 'n');
      for (const p of piers) k.panel(trim, p - 0.35, LEDGE, p + 0.35, head, -0.2);
      return;
    }
    k.panel(g, 0.5 * (e0 > 0 ? 1 : 0), LEDGE, L - 0.5 * (e1 > 0 ? 1 : 0), head, -rec);
    const n = Math.max(1, Math.round(L / 1.5));
    if (k.hi) {
      for (let i = 1; i < n; i++) { const x = (L * i) / n; if (x > 0.8 && x < L - 0.8) k.panel(frame, x - 0.06, LEDGE + 0.5, x + 0.06, head, -rec + 0.04); }
      k.panel(frame, 0.5, head - 0.5, L - 0.5, head - 0.4, -rec + 0.05);
    } else for (let i = 2; i < n; i += 2) { const x = (L * i) / n; k.panel(frame, x - 0.1, LEDGE + 0.5, x + 0.1, head, -rec + 0.04); }
    k.box(trim, -0.05, LEDGE, -0.3, L + 0.05, LEDGE + 0.6, 0.08, 'b');
    if (k.hi) k.box(trimD, -0.05, LEDGE + 0.52, 0.08, L + 0.05, LEDGE + 0.62, 0.14, 'n');
    for (const p of piers) {
      if (!k.hi) k.box(trim, p - 0.32, LEDGE + 0.6, -0.6, p + 0.32, head, 0.02, 'bt');
      else k.lathe(trim, p, LEDGE + 0.6, -0.32, [[0.34, 0], [0.34, head - LEDGE - 0.6]], 12);
    }
    k.box(trimD, -e0 * 0.3, head, -rec - 0.05, L + e1 * 0.3, head + 0.4, 0.1, 'nt');
    k.box(trim, -e0 * 0.65, head + 0.4, -0.5, L + e1 * 0.65, head + 0.8, 0.2, 'nt');
    k.box(trimD, -e0, head + 0.8, -0.5, L + e1, head + 1.0, 0.3, 'nt');
    k.box(trim, -(e0 > 0 ? 0.4 : e0), head + 1.0, -0.5, L + (e1 > 0 ? 0.4 : e1), top, 0.4, 'nt');
    if (k.hi) for (const p of o.pipes ?? []) {
      k.beam(pipe, [p, top - 0.1, 0.48], [p, LEDGE + 0.5, 0.4], 0.13);
      k.beam(pipe, [p, LEDGE + 0.5, 0.4], [p, LEDGE + 0.2, 0.2], 0.13);
    }
  });
}

function clockBay(k: Kit) {
  const e = E(X0, -4.9, X0, 4.9), L = e.len, c = L / 2, r = 3.4, y0 = 4.5, ys = 9.45, n = k.pick(18, 10, 6);
  k.wall(stone, e, -3, LEDGE);
  k.on(e, () => {
    k.box(trim, -0.15, BAND + 0.55, 0, L + 0.15, LEDGE + 0.05, 0.35, 'n');
    gdoor(k, c - 1.45, 2.6, 0, 3.05); gdoor(k, c + 1.45, 2.6, 0, 3.05);
    k.relief(trim, -0.1, -0.5, 1.7, 3.3, 0.2); k.relief(trim, L - 1.7, -0.5, L + 0.1, 3.3, 0.2);
    if (k.mid) {
      k.relief(trimD, 1.7, 3.05, L - 1.7, 3.3, 0.16);
      k.relief(frame, c - 0.15, 0, c + 0.15, 3.05, 0.12);
      for (const x of [1.92, L - 1.92]) k.relief(frame, x - 0.23, 0, x + 0.23, 3.05, 0.12);
    }
    const up = lit(glass, 0.75), lo = lit(glassLo, 0.75);
    k.panel(lo, c - r, y0, c + r, 7.6, 0.05);
    k.panel(up, c - r, 7.6, c + r, ys, 0.05);
    fan(k, up, c, ys, r, 0.05, n);
    ring(k, trimD, c, ys, r, 0.22, 0.14, n);
    if (k.mid) {
      ring(k, frame, c, ys, r - 0.12, 0.12, 0.09, n);
      ring(k, frame, c, ys, 2.15, 0.1, 0.09, n);
      k.relief(trim, c - r - 0.3, y0 - 0.3, c + r + 0.3, y0, 0.2);
      for (const s of [-1, 1]) {
        k.relief(trimD, c + s * r, y0, c + s * (r + 0.22), ys, 0.14);
        for (const b of [1.2, 2.25]) { const x = c + s * b; k.panel(frame, x - 0.07, y0, x + 0.07, ys + Math.sqrt(r * r - b * b), 0.09); }
        for (const a of [0.4, 1.0]) {
          const dx = s * Math.cos(a), dy = Math.sin(a);
          k.beam(frame, [c + dx * 2.2, ys + dy * 2.2, 0.08], [c + dx * r, ys + dy * r, 0.08], 0.09, 0.06);
        }
      }
      k.panel(frame, c - 0.05, y0, c + 0.05, ys + r, 0.09);
      for (const y of k.hi ? [5.6, 7.6, ys, ys + 1.1] : [7.6, ys]) { const hw = y > ys ? 2.25 : r; k.relief(frame, c - hw, y - 0.06, c + hw, y + 0.06, 0.1); }
    }
    const cy = ys - 0.05, cn = k.pick(20, 12, 8);
    disc(k, trimD, c, cy, 1.0, 0.16, cn);
    if (k.lo) return;
    disc(k, trim, c, cy, 0.9, 0.19, cn);
    disc(k, pipe, c, cy, 0.7, 0.21, cn);
    disc(k, mat('plain', 0xf4f0e4, { glow: 2.2 }), c, cy, 0.65, 0.23, cn);
    k.beam(M.iron, [c, cy, 0.27], [c - 0.28, cy + 0.2, 0.27], 0.07, 0.04);
    k.beam(M.iron, [c, cy, 0.27], [c + 0.4, cy + 0.3, 0.27], 0.05, 0.04);
    if (k.hi) {
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, x = c + Math.cos(a) * 0.55, y = cy + Math.sin(a) * 0.55; k.panel(M.iron, x - 0.025, y - 0.04, x + 0.025, y + 0.04, 0.25); }
      for (const s of [-1, 1]) for (let y = 1; y < 12.5; y += 1.1) if (y > 4.6) k.panel(trimD, s < 0 ? 0 : c + r + 0.3, y, s < 0 ? c - r - 0.3 : L, y + 0.04, 0.02);
    }
  });
}

function west(k: Kit) {
  clockBay(k);
  const hi = Z1;
  for (const s of [-1, 1]) {
    const seg = (a: number, b: number, d = 0) => (s < 0 ? E(X0 - d, -b, X0 - d, -a) : E(X0 - d, a, X0 - d, b));
    const st = seg(4.9, 6.9);
    body(k, st); k.wall(brick, st, 1, G); k.wall(stone, st, -3, 1);
    const pr = seg(6.9, 11.3, 0.6);
    body(k, pr, 1); k.wall(brick, pr, 1, G); k.wall(stone, pr, -3, 1);
    const za = Math.min(s * 6.9, s * 11.3), zb = Math.max(s * 6.9, s * 11.3);
    k.box(brick, X0 - 0.6, 1, za, X0, BAND + 0.2, zb, 'ewtb');
    k.box(stone, X0 - 0.6, -3, za, X0, 1, zb, 'ewtb');
    k.box(trim, X0 - 0.6, BAND + 0.2, za - 0.01, X0, BAND + 0.55, zb + 0.01, 'ewtb');
    k.box(trim, X0 - 0.9, BAND + 0.2, za - 0.3, X0, LEDGE + 0.3, zb + 0.3, 'e');
    k.solid(X0 - 0.6, -3, za, X0, LEDGE, zb);
    k.on(pr, () => {
      const outer = s < 0 ? 0.5 : pr.len - 0.5, inner = pr.len - outer;
      k.relief(brick, inner - 0.5, G + 0.1, inner + 0.5, BAND - 0.1, 0.15);
      k.relief(trim, inner - 0.5, -0.5, inner + 0.5, G, 0.15);
      pilaster(k, outer, 1, true);
      if (k.mid) {
        k.relief(trim, inner - 0.55, BAND - 0.1, inner + 0.55, BAND + 0.25, 0.3);
        k.relief(M.bronze, inner - 0.4, 1.9, inner + 0.4, 2.25, 0.04, 0.15);
        k.relief(M.bronze, inner - 0.4, 1.2, inner + 0.4, 1.7, 0.04, 0.15);
        k.cbox(M.lamp, pr.len / 2, 2.9, 0.08, 0.2, 0.25, 0.15, 'n');
      }
    });
    const w = seg(11.3, hi), L = w.len, bay = (L - 0.6) / 2;
    body(k, w, 0.6); k.wall(stone, w, -3, G);
    k.on(w, () => {
      const m0 = s < 0 ? 0.6 : 0;
      for (let i = 0; i < 2; i++) arches(k, m0 + bay * (i + 0.5), 2, 2.75, 3.45);
      pilaster(k, s < 0 ? 0.55 : L - 0.55, 1.1, true);
      pilaster(k, m0 + bay, 0.9, true);
      if (k.mid) for (const x of [s < 0 ? 0.55 : L - 0.55, m0 + bay]) k.relief(trim, x - 0.55, -0.5, x + 0.55, G - 0.1, 0.16);
      for (let i = 0; i < 2; i++) {
        const c = m0 + bay * (i + 0.5);
        shopWin(k, c - 1.75, 2.9); shopWin(k, c + 1.75, 2.9);
      }
    });
  }
}


const EB = 7, EP = 52 / 7, eu = (i: number) => 0.8 + i * EP;
const LZC = 11.9, LZ0 = LZC - 3.2, LZ1 = LZC + 3.2;

function east(k: Kit, g: (x: number, z: number) => number) {
  const e = E(X1, Z1, X1, Z0);
  body(k, e, 1);
  down(k, soffit, ARC, Z0, X1, Z1, G - 0.35);
  k.box(trimD, X1 - 0.8, G - 0.35, Z0, X1, G, Z1, 'tb');
  k.box(trimD, ARC, G - 0.35, Z0, X1 - 0.8, G, Z0 + 0.6, 'tbew');
  k.box(trimD, ARC, G - 0.35, Z1 - 0.6, X1 - 0.8, G, Z1, 'tbew');
  const back = E(ARC, Z1, ARC, Z0);
  k.wall(stone, back, -3, G - 0.35);
  pave(k, g, conc, ARC, Z0, 14.2, Z1, 0.1);
  k.on(e, () => {
    for (let i = 0; i < EB; i++) {
      const c = eu(i + 0.5);
      arches(k, c, 2, EP * 0.365, EP * 0.455);
      const a = eu(i) + 0.12, b = eu(i + 1) - 0.12, l0 = Z1 - LZ1 - 0.3, l1 = Z1 - LZ0 + 0.3;
      if (b < l0 || a > l1) busCanopy(k, a, b);
      else if (l0 - a > 2) busCanopy(k, a, l0);
      else if (b - l1 > 2) busCanopy(k, l1, b);
      if ((i === 2 || i === 4) && k.mid) k.at(c - 1.5, 0, -2.3, Math.PI / 2, () => {
        k.box(M.iron, -1, 2.55, -0.12, 1, 3.15, 0.12, '');
        for (const x of [-0.57, 0.57]) k.box(M.iron, x - 0.03, 3.15, -0.03, x + 0.03, G - 0.35, 0.03, 'bt');
        const spec = { text: '10W  GOLD   3 MIN\n2W   RED    8 MIN', fg: 0xffb030, bg: 0x111214, font: 'sans' as const, glow: 1.5 };
        k.sign(spec, 0, 2.85, 1.85, 0.5, 0.14);
        k.at(0, 0, 0, Math.PI, () => k.sign(spec, 0, 2.85, 1.85, 0.5, 0.14));
      });
    }
    for (let i = 1; i < EB; i++) pilaster(k, eu(i), 0.85);
    pilaster(k, 0.55, 1.1, true); pilaster(k, e.len - 0.55, 1.1, true);
  });
  for (let i = 0; i <= EB; i++) {
    const z = Z1 - eu(i);
    if (i === 0 || i === EB) {
      const zz = i ? Z0 + 0.65 : Z1 - 0.65;
      k.cbox(stone, X1 - 0.6, -3, zz, 1.3, G + 3, 1.3, 'bt');
      k.solid(X1 - 1.25, -3, zz - 0.65, X1, G, zz + 0.65);
    } else col(k, X1 - 0.5, z, 0.2, G - 0.35);
  }
  k.on(back, () => {
    for (let i = 0; i < EB; i++) {
      const c = eu(i + 0.5);
      if (i === 1 || i === 4) { k.at(0, 0.2, 0, 0, () => { gdoor(k, c - 1.4, 2.4, 0, 3.1); gdoor(k, c + 1.4, 2.4, 0, 3.1); }); }
      else if (i % 3 === 0) k.panel(brickD, c - EP / 2 + 0.5, 0.9, c + EP / 2 - 0.5, G - 0.35, 0.03);
      else shopWin(k, c, 5, 0.8, 3.2);
      if (k.mid && i) k.relief(trim, eu(i) - 0.45, -0.5, eu(i) + 0.45, G - 0.35, 0.15);
    }
  });
  if (k.mid) for (let i = 0; i < EB; i++) down(k, M.lamp, 9, Z1 - eu(i + 0.5) - 0.5, 9.4, Z1 - eu(i + 0.5) + 0.5, G - 0.38);
  for (const z of [-18, 0, 18]) k.light([9.5, 3, z], 0xffe2b8, 1.1, 14);
}

function busCanopy(k: Kit, a: number, b: number) {
  const o = 2.7, yi = G + 0.65, yo = G + 0.2;
  k.quad(roof, [a, yo, o], [b, yo, o], [b, yi, 0], [a, yi, 0]);
  k.box(canopy, a, yo - 0.3, 0, b, yo, o + 0.05, 'nt');
  if (k.lo) return;
  for (const [x, s] of [[a, -1], [b, 1]]) k.polyTo(canopy, [[x, yo, o], [x, yi, 0], [x, yo, 0]], [s, 0, 0]);
  if (!k.hi) return;
  k.box(trimD, a - 0.03, yo - 0.06, o - 0.1, b + 0.03, yo + 0.05, o + 0.1, 'n');
  for (let i = 0; i <= 4; i++) {
    const x = a + 0.1 + ((b - a - 0.2) * i) / 4;
    k.beam(clad, [x, yi + 0.04, 0.05], [x, yo + 0.04, o - 0.05], 0.14, 0.1);
    if (i === 0 || i === 4) k.cbox(canopy, x, yo - 0.55, 0.3, 0.3, 0.25, 0.6, 'tn');
  }
}

function pave(k: Kit, g: (x: number, z: number) => number, m: Mat, x0: number, z0: number, x1: number, z1: number, lift = 0.1) {
  if (k.lo) return;
  const step = k.hi ? 4 : 9, nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step));
  const rows: V3[][] = [];
  for (let j = 0; j <= nz; j++) { const row: V3[] = []; for (let i = 0; i <= nx; i++) { const x = x0 + ((x1 - x0) * i) / nx, z = z1 - ((z1 - z0) * j) / nz; row.push([x, g(x, z) + lift, z]); } rows.push(row); }
  k.grid(m, rows);
}

function end(k: Kit, s: number, top: number) {
  const zo = s * PZ, zi = s * Z1;
  const front = s < 0 ? E(PX1, zo, PX0, zo) : E(PX0, zo, PX1, zo);
  const westS = s < 0 ? E(PX0, zo, PX0, zi) : E(PX0, zi, PX0, zo);
  const eastS = s < 0 ? E(PX1, zi, PX1, zo) : E(PX1, zo, PX1, zi);
  const wingW = s < 0 ? E(PX0, zi, X0, zi) : E(X0, zi, PX0, zi);
  const wingE = s < 0 ? E(X1, zi, PX1, zi) : E(PX1, zi, X1, zi);
  body(k, front, 1); k.wall(stone, front, -3, G);
  for (const e of [westS, eastS, wingW]) { body(k, e); k.wall(stone, e, -3, G); }
  body(k, wingE);
  k.on(front, () => {
    const c = front.len / 2;
    arches(k, c, 3, 2.85, 3.6);
    pilaster(k, 0.6, 1.2, true); pilaster(k, front.len - 0.6, 1.2, true);
    for (const x of [0.65, front.len - 0.65]) if (k.mid) k.relief(trim, x - 0.68, -0.5, x + 0.68, G - 0.1, 0.12);
    shopWin(k, c - 3.8, 2.9, 0.8, 3.3); shopWin(k, c + 3.8, 2.9, 0.8, 3.3);
    if (s < 0) shopWin(k, c, 3.0, 0.8, 3.3, 2);
    else gdoor(k, c, 3.0, 0, 3.2);
    k.light([c, 3, 1.5], 0xffd9a0, 0.8, 10);
  });
  k.on(wingW, () => shopWin(k, wingW.len / 2, 2.6, 0.5, 3.2));
  clerestory(k, front, top, [0.45, front.len - 0.45], { pipes: [0.5, front.len - 0.5] });
  clerestory(k, westS, top, [], s < 0 ? { n1: -0.2 } : { n0: -0.2 });
  clerestory(k, eastS, top, [], s < 0 ? { n0: -0.2 } : { n1: -0.2 });
}

function crown(k: Kit) {
  const T = 17.8, TP = 17.2, S = sides(X0, Z0, X1, Z1);
  const westCols = [-26.35, -26.2 + 7.45, -11.3, -4.9, 4.9, 11.3, 26.2 - 7.45, 26.35].map((z) => z - Z0);
  clerestory(k, S.W, T, westCols, { pipes: [westCols[2], westCols[5], westCols[1], westCols[6]] });
  const eastCols = Array.from({ length: EB + 1 }, (_, i) => (i === 0 ? 0.45 : i === EB ? S.E.len - 0.45 : eu(i)));
  clerestory(k, S.E, T, eastCols, { pipes: [eastCols[2], eastCols[4], eastCols[6]] });
  for (const s of [-1, 1]) {
    end(k, s, TP);
    const z = s * Z1;
    const a = s < 0 ? E(X1, z, PX1, z) : E(X0, z, PX0, z), b = s < 0 ? E(PX0, z, X0, z) : E(PX1, z, X1, z);
    clerestory(k, a, T, [], { n1: -0.5 });
    clerestory(k, b, T, [], { n0: -0.5 });
    const zm = s < 0 ? E(PX1, z, PX0, z) : E(PX0, z, PX1, z);
    k.wall(trim, zm, TP - 0.1, T);
    const lo = Math.min(z, s * PZ), hi = Math.max(z, s * PZ);
    k.hip(roof, PX0, lo, PX1, hi, TP, 0.7, 0.4, 5);
    k.cap(trim, [[PX0, lo], [PX1, lo], [PX1, hi], [PX0, hi]], LEDGE);
  }
  k.cap(trim, [[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1]], LEDGE);
  k.hip(roof, X0, Z0, X1, Z1, T, 2.5, 0.4);
  k.box(glassLo, X0 + 1.2, LEDGE, Z0 + 1.2, X1 - 1.2, T, Z1 - 1.2, 'bt');
  if (k.mid) {
    for (const z of [-12, 2, 14]) k.hvac(3.2, T + 1.3, z, 3, 3.2, 1.3);
    k.hvac(0.15, T + 2.2, 7, 2, 4, 1.0);
    for (const [x, z, h] of [[0, -22, 7], [1, 0, 5]] as V3[]) k.beam(M.steel, [x, T, z], [x, T + h, z], 0.1);
  }
}

function entranceCanopy(k: Kit, g: (x: number, z: number) => number) {
  const xo = X0 - 6.6, hw = 5.9, y0 = 3.4, y1 = 4.2;
  pave(k, g, conc, -19.3, -7, X0, 7, 0.1);
  k.box(canopy, xo + 0.3, y0, -hw + 0.3, X0, y0 + 0.25, hw - 0.3, 'et');
  down(k, soffit, xo + 0.3, -hw + 0.3, X0, hw - 0.3, y0 - 0.01);
  k.box(canopy, xo, y0 + 0.25, -hw, X0, y1, hw, 'e', canopyTop);
  if (k.mid) {
    k.box(clad, xo - 0.1, y1 - 0.14, -hw - 0.1, X0, y1 + 0.04, hw + 0.1, 'et');
    k.box(trimD, xo + 1.95, y0 - 0.2, -4.4, xo + 2.7, y0, 4.4, 't');
  }
  slab(k, xo, y0, -hw, X0, y1, hw);
  for (const s of [-1, 1]) col(k, xo + 2.3, s * 3.7, 0.05, k.mid ? y0 - 0.2 : y0, 0.36);
  if (k.mid) for (const x of [xo + 1, xo + 4, xo + 5.8]) for (const z of [-3.5, 0, 3.5]) down(k, M.lamp, x - 0.15, z - 0.15, x + 0.15, z + 0.15, y0 - 0.03);
  k.light([X0 - 3.5, 3, 0], 0xffd9a0, 1.4, 14);
  for (const s of [-1, 1]) k.light([X0 - 2, 2.5, s * 9.1], 0xffc080, 0.4, 7);
}

function link(k: Kit, g: (x: number, z: number) => number) {
  const x0 = X1 - 0.1, x1 = 26.2, yb = 5.05, fl = 5.5, head = 8.1, top = 8.45;
  k.box(canopy, x0, yb, LZ0 - 0.1, x1, fl, LZ1 + 0.1, 'w', conc);
  slab(k, x0, yb, LZ0, x1, top, LZ1);
  k.box(clad, x0, head, LZ0 - 0.2, x1 + 0.2, top, LZ1 + 0.2, 'w');
  k.hip(roof, x0, LZ0, x1, LZ1, top, 0.7, 0.45);
  for (const s of [-1, 1]) {
    const z = s < 0 ? LZ0 : LZ1, e = s < 0 ? E(x1, z, x0, z) : E(x0, z, x1, z), L = e.len, n = 4;
    k.on(e, () => {
      k.box(clad, 0, fl, -0.2, L, fl + 1.1, 0.02, 'b');
      k.panel(lit(glass, 0.6), 0, fl + 1.1, L, head, -0.1);
      if (k.mid) {
        for (let i = 0; i <= n; i++) { const x = Math.min(Math.max((L * i) / n, 0.18), L - 0.18); k.box(clad, x - 0.18, fl, -0.2, x + 0.18, head, 0.06, 'bt'); if (i < n) for (const f of [1, 2]) { const m = (L * (i + f / 3)) / n; k.panel(frame, m - 0.04, fl + 1.1, m + 0.04, head, -0.06); } }
        k.relief(trimD, 0, fl + 1.05, L, fl + 1.17, 0.1, -0.05);
      }
    });
  }
  k.box(clad, x1 - 0.1, fl, LZ0, x1, head, LZ1, 'bt');
  k.on(E(x1, LZ1, x1, LZ0), () => gdoor(k, 3.2, 2.4, fl, fl + 2.55));
  for (const z of [LZ0 + 0.7, LZ1 - 0.7]) col(k, 21.6, z, g(21.6, z), yb, 0.38);
  k.box(conc, 25.3, -1, LZ0 - 0.1, x1, yb, LZ1 + 0.1, 'bt');
  k.box(conc, x1, -1, LZ0 - 0.1, 29.6, fl, LZ1 + 0.1, 'bw');
  k.solid(25.3, -1, LZ0, 29.6, fl, LZ1);
  if (k.mid) down(k, M.lamp, 16.5, LZC - 0.8, 17.5, LZC + 0.8, yb - 0.03);
  k.light([17, yb - 0.6, LZC], 0xffe2b8, 0.8, 10);
}

export default {
  key: 'illinois_terminal',
  name: 'Illinois Terminal',
  ref: [-1207.8, -953.5, -1169.9, -890.5],
  ids: ['osm:way/139208786'],
  match: /(?!)/,
  absorbs: [[-1203.4, -927], [-1174.4, -904.9]],
  height: 17.8,
  ownCollision: true,
  view: [-0.95, -0.3],
  doors: [{ at: [-1200.05, -925.6], main: true }, { at: [-1179.9, -951.9] }, { at: [-1201, -893] }],
  build(k: Kit, s: Site) {
    for (const d of s.doors) d.done = true;
    const g = (x: number, z: number) => s.ground(...toWorld(x, z));
    k.at(OX, 0, OZ, YAW, () => {
      west(k); east(k, g); crown(k);
      k.solid(X0, -3, Z0, ARC, 18, Z1);
      k.solid(ARC, G - 0.35, Z0, X1, 18, Z1);
      k.solid(PX0, -3, -PZ, PX1, 17.2, Z0);
      k.solid(PX0, -3, Z1, PX1, 17.2, PZ);
      if (!s.surveyed) return;
      entranceCanopy(k, g);
      link(k, g);
    });
  },
} satisfies Model;
