import type { XZ } from '../../../core/data.ts';
import { Edge, M, circle, mat, offset, rect, sides, tint, type Door, type Kit, type Mat, type P2, type V3 } from '../kit.ts';
import type { Model, Site } from '../site.ts';

const brick = mat('brick', 0xb0604c);
const brickDark = mat('brick', 0x9a5443);
const brickIn = tint(brick, 0.72);
const diaperM = mat('plain', 0x584540);
const tanDiaper = mat('plain', 0xb57a60);
const faintDiaper = mat('plain', 0xac6650);
const stone = mat('stone', 0xd6cbb8);
const trim = mat('plain', 0xe2dac9);
const sillM = mat('plain', 0xc4bcae);
const porchM = mat('plain', 0xc8c4bc);
const cream = mat('plain', 0xcfc3a6);
const plaster = mat('plain', 0x8f8778);
const roof = mat('metal', 0x5f6970, { r: 0.65, m: 0.15 });
const seam = mat('plain', 0x4e575d, { r: 0.6, m: 0.2 });
const bronze = mat('plain', 0x3b332e, { r: 0.5, m: 0.3 });
const deck = mat('concrete', 0x7d7f7c);
const glass = mat('glass', 0x4a5a63);
const litGlass = mat('glass', 0x4a5a63, { glow: 1.1 });
const frame = mat('plain', 0xc9ccc6, { r: 0.5 });
const reveal = mat('plain', 0x3a2a26);
const leaf = mat('plain', 0x9a6a3e, { r: 0.55 });
const rail = mat('plain', 0xeceae4, { r: 0.5 });
const paving = mat('pavers', 0x8c7f75);

const EAVE = 15, BELT = 4.6, FRIEZE = EAVE - 1.4, DECK = 22.7, WELL = 18.3;
const CX = 29.1, Z0 = -562.8, Z1 = -531.2, PW = 24.4, HALF = 24.3;
const OZ = -472.8, RS = 70, RN = 93;
const BAYS = [10.9, 22.5, 34.1, 45.7];
const PORTICO = BAYS[1], NORTH_DOOR = CX - HALF - PW / 2;
const MISPLACED: XZ = [31.5, -543.3];
const LOG = 5.6, SLAB = 0.9, CEIL = 4.0, CORNER = 1.5;
const ARCHES = [4.5, PW / 2, PW - 4.5];
const RECESS = 4.0;

const ang = (x: number, r: number) => Math.asin((x - CX) / r);
const arc = (a: number, r: number): XZ => [CX + Math.sin(a) * r, OZ - Math.cos(a) * r];
const arc3 = (a: number, r: number, y: number): V3 => [CX + Math.sin(a) * r, y, OZ - Math.cos(a) * r];
const zAt = (x: number, r: number) => OZ - Math.sqrt(r * r - (x - CX) ** 2);
const span = (r: number, extra = 0) => Math.asin((HALF + extra) / r);

function arcPts(r: number, n: number, extra = 0): XZ[] {
  const s = span(r, extra);
  return Array.from({ length: n + 1 }, (_, i) => arc(-s + (2 * s * i) / n, r));
}

function sweep(k: Kit, m: Mat, prof: P2[], n: number, a0: number, a1: number, flat = true) {
  const rows = prof.map(([r, y]) => Array.from({ length: n + 1 }, (_, i) => arc3(a0 + ((a1 - a0) * i) / n, r, y)));
  k.grid(m, rows, { flat, flip: true });
}
function sweepFull(k: Kit, m: Mat, prof: P2[], n: number, extra = 0.3, flat = true) {
  const rows = prof.map(([r, y]) => { const s = span(r, extra); return Array.from({ length: n + 1 }, (_, i) => arc3(-s + (2 * s * i) / n, r, y)); });
  k.grid(m, rows, { flat, flip: true });
}

const grade = (g: number) => Math.max(-1.2, Math.min(1.2, g));

const glassOf = (k: Kit, lit: number): Mat => ({ ...glass, c: tint(glass, 0.92 + k.rnd() * 0.16).c, glow: k.rnd() < lit ? 0.7 + k.rnd() * 0.5 : 0 });

function win(k: Kit, cx: number, y: number, w: number, h: number, cols: number, rows: number, lit = 0.8, sill = true) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h;
  if (k.lo) return k.panel(glassOf(k, lit), x0, y, x1, y1, 0.12);
  if (!k.hi) {
    k.panel(glassOf(k, lit), x0, y, x1, y1, 0.1);
    k.panel(frame, cx - 0.06, y, cx + 0.06, y1, 0.13);
    k.panel(frame, x0, y + h / 2 - 0.06, x1, y + h / 2 + 0.06, 0.13);
    if (w > 2) for (const f of [0.25, 0.75]) if (h > 4) k.panel(frame, x0, y + h * f - 0.05, x1, y + h * f + 0.05, 0.13);
    if (sill) k.panel(sillM, x0 - 0.05, y - 0.16, x1 + 0.05, y, 0.13);
    return;
  }
  const f = 0.07, d = 0.15;
  k.panel(glassOf(k, lit), x0, y, x1, y1, 0.07);
  k.box(frame, x0, y, 0, x0 + f, y1, d, 'nbtw'); k.box(frame, x1 - f, y, 0, x1, y1, d, 'nbte');
  k.box(frame, x0 + f, y, 0, x1 - f, y + f, d, 'nbew'); k.box(frame, x0 + f, y1 - f, 0, x1 - f, y1, d, 'new');
  k.panel(reveal, x0, y1, x1, y1 + 0.09, 0.12);
  k.panel(brickDark, x0 - 0.08, y1 + 0.09, x1 + 0.08, y1 + 0.42, 0.07);
  if (sill) k.relief(sillM, x0 - 0.05, y - 0.16, x1 + 0.05, y, 0.24);
  for (let i = 1; i < cols; i++) { const x = x0 + (w * i) / cols; k.panel(frame, x - 0.03, y + f, x + 0.03, y1 - f, 0.1); }
  for (let i = 1; i < rows; i++) { const yy = y + (h * i) / rows; k.panel(frame, x0 + f, yy - 0.03, x1 - f, yy + 0.03, 0.1); }
}
const pair = (k: Kit, c: number, y: number, h: number, rows: number) => { for (const s of [-1, 1]) win(k, c + s * 1.65, y, 2.6, h, 4, rows); };
const small = (k: Kit, c: number) => win(k, c, 5.6, 1.15, 1.8, 2, 2, 0.5);

function archWin(k: Kit, c: number, y: number, w: number, h: number, rise: number, d = SLAB) {
  const z = k.lo ? 0.12 : 0.07;
  if (k.lo) return k.poly(litGlass, [[c - w / 2, y, z], [c + w / 2, y, z], [c + w / 2, y + h - rise, z], [c + w / 4, y + h - rise * 0.15, z], [c - w / 4, y + h - rise * 0.15, z], [c - w / 2, y + h - rise, z]]);
  k.archPanel(litGlass, c, y, w, h, z, rise);
  const r = w / 2, ys = y + h - rise;
  if (k.hi) k.archRing(brickDark, c, ys, r, 0.35, 0.05, rise);
  const cols = k.hi ? Math.max(3, Math.round(w / 0.85)) : 2;
  for (let i = 1; i < cols; i++) {
    const x = -r + (w * i) / cols;
    k.panel(frame, c + x - 0.035, y, c + x + 0.035, ys + rise * Math.sqrt(1 - (x / r) ** 2), z + 0.035);
  }
  for (const f of k.hi ? [0.4, 0.75] : [0.6]) k.panel(frame, c - r, y + (ys - y) * f, c + r, y + (ys - y) * f + 0.07, z + 0.035);
  k.panel(sillM, c - r - 0.05, y - 0.16, c + r + 0.05, y, z + 0.04);
}

function lattice(k: Kit, m: Mat, x0: number, x1: number, y0: number, y1: number, pitch: number, put: (u: number, y: number) => V3, out: (u: number) => V3, steps = 1, thin = 1) {
  if (k.lo) return;
  const sl = 0.7, t = (k.hi ? 0.1 : 0.13) * thin, run = (y1 - y0) / sl, n = Math.max(1, Math.round((x1 - x0) / pitch)), p = (x1 - x0) / n;
  for (const dir of [-1, 1]) {
    for (let s = x0 - Math.ceil(run / p) * p; s < x1; s += p) {
      const a = Math.max(s, x0), b = Math.min(s + run, x1);
      if (b - a < 0.2) continue;
      const X = (v: number) => (dir > 0 ? v : x0 + x1 - v), Y = (v: number) => y0 + (v - s) * sl;
      for (let i = 0; i < steps; i++) {
        const u = a + ((b - a) * i) / steps, v = a + ((b - a) * (i + 1)) / steps;
        k.polyTo(m, [put(X(u), Y(u) - t), put(X(v), Y(v) - t), put(X(v), Y(v) + t), put(X(u), Y(u) + t)], out(X(u)));
      }
    }
  }
}
const diaper = (k: Kit, x0: number, x1: number, y0: number, y1: number, m = diaperM) => lattice(k, m, x0, x1, y0, y1, 2.2, (u, y) => [u, y, 0.035], () => [0, 0, 1], 1, m === diaperM ? 1 : 0.7);

function disc(k: Kit, m: Mat, cx: number, cy: number, r: number, z: number) {
  const n = k.pick(20, 12, 6);
  k.poly(m, Array.from({ length: n }, (_, i): V3 => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r, z]));
}
function halfDisc(cx: number, y: number, r: number, n: number): P2[] {
  return Array.from({ length: n + 1 }, (_, i): P2 => [cx + Math.cos((i / n) * Math.PI) * r, y + Math.sin((i / n) * Math.PI) * r]);
}

function eyebrow(k: Kit, c: number) {
  const r = 3.0, y = EAVE + 0.15, n = k.pick(14, 10, 6), R = r + 0.5, depth = 4.6, zf = -0.35;
  const o = halfDisc(c, y, R, n);
  k.grid(roof, [o.map(([a, b]): V3 => [a, b, zf]), o.map(([a, b]): V3 => [a, b, zf - depth])]);
  k.poly(bronze, o.map(([a, b]): V3 => [a, b, zf]));
  k.poly(litGlass, halfDisc(c, y + 0.1, r, n).map(([a, b]): V3 => [a, b, zf + 0.05]));
  if (k.lo) return;
  for (let i = -4; i <= 4; i++) {
    const x = (i * 2 * r) / 9, heavy = Math.abs(i) === 2;
    if (!k.hi && !heavy) continue;
    const t = heavy ? 0.13 : 0.035;
    k.panel(frame, c + x - t, y + 0.1, c + x + t, y + 0.1 + Math.sqrt(r * r - x * x), zf + 0.09 + (heavy ? 0.03 : 0));
  }
  if (k.hi) for (const h of [0.75, 1.5, 2.25]) { const w = Math.sqrt(r * r - (h - 0.1) ** 2) - 0.02; k.panel(frame, c - w, y + h, c + w, y + h + 0.07, zf + 0.09); }
}
function gableDormer(k: Kit, c: number) {
  const w = 4, h = 3.4, y = EAVE - 0.1, zf = -0.3, d = 5;
  k.extrude(seam, [[c - w, y], [c + w, y], [c, y + h]], zf - d, zf);
  k.poly(bronze, [[c - w + 0.1, y + 0.05, zf + 0.04], [c + w - 0.1, y + 0.05, zf + 0.04], [c, y + h - 0.08, zf + 0.04]]);
  const gw = w - 1.05, gb = y + 0.45, gh = (gw * h) / w;
  k.poly(litGlass, [[c - gw, gb, zf + 0.08], [c + gw, gb, zf + 0.08], [c, gb + gh, zf + 0.08]]);
  if (k.lo) return;
  for (const x of k.hi ? [-2.1, -1.4, -0.7, 0, 0.7, 1.4, 2.1] : [-1.4, 1.4]) {
    const t = Math.abs(x) === 1.4 ? 0.1 : 0.035;
    k.panel(frame, c + x - t, gb, c + x + t, gb + (gh * (gw - Math.abs(x) - t)) / gw, zf + 0.12);
  }
  if (k.hi) for (const v of [0.75, 1.5]) { const q = (gw * (gh - v - 0.07)) / gh; k.panel(frame, c - q, gb + v, c + q, gb + v + 0.07, zf + 0.12); }
}

function snapDoors(s: Site, walls: Edge[]) {
  for (const d of s.doors) {
    if (d.done) continue;
    let best = walls[0], bu = 0, bd = Infinity;
    for (const e of walls) {
      const u = Math.min(Math.max(e.u(d.at[0], d.at[1]), 2), e.len - 2), p = e.at(u);
      const dist = Math.hypot(p[0] - d.at[0], p[1] - d.at[1]);
      if (dist < bd) { bd = dist; best = e; bu = u; }
    }
    d.edge = best; d.u = bu; best.doors.push(d);
  }
}
const fixedDoor = (edge: Edge, u: number, main: boolean): Door => ({ edge, u, main, done: false, at: edge.at(u), home: edge });
const near = (a: XZ, b: XZ, r: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) < r;

function oakDoor(k: Kit, d: Door, o: { w?: number; h?: number; y?: number; z?: number } = {}) {
  d.done = true;
  if (k.lo) return;
  const w = o.w ?? 1.9, h = o.h ?? 2.5, z = o.z ?? 0.08;
  k.on(d.edge, () => {
    const y = o.y ?? Math.max(-4, Math.min(6, k.terrain(d.u, 1.2))), x0 = d.u - w / 2, x1 = d.u + w / 2;
    k.panel(leaf, x0, y - 0.3, x1, y + h, z);
    k.panel(trim, x0 - 0.1, y + h, x1 + 0.1, y + h + 0.12, z + 0.03);
    k.panel(trim, x0 - 0.1, y - 0.3, x0, y + h, z + 0.03); k.panel(trim, x1, y - 0.3, x1 + 0.1, y + h, z + 0.03);
    const lw = w / 2;
    for (let i = 0; i < 2; i++) {
      const a = x0 + i * lw;
      k.panel(litGlass, a + 0.16, y + 0.45, a + lw - 0.16, y + h - 0.16, z + 0.03);
      if (k.hi) {
        k.panel(leaf, a + 0.16, y + 1.25, a + lw - 0.16, y + 1.33, z + 0.06);
        k.panel(M.steel, a + 0.2, y + 1.0, a + lw - 0.2, y + 1.06, z + 0.07);
      }
    }
  });
}

function dock(k: Kit, d: Door) {
  d.done = true;
  const w = 3.5;
  d.u = Math.min(Math.max(d.u, 3.5), d.edge.len - 3.5);
  k.on(d.edge, () => {
    const y = Math.max(-4, Math.min(6, k.terrain(d.u, 1.5))), shutter = mat('plain', 0x6f6a63, { r: 0.6, m: 0.2 });
    k.panel(shutter, d.u - w / 2, y - 0.4, d.u + w / 2, y + w, 0.13);
    k.box(stone, d.u - 2.8, y + w + 0.2, 0, d.u + 2.8, y + w + 0.65, 2.2, 'n');
    if (k.hi) for (let v = 0.4; v < w; v += 0.4) k.panel(reveal, d.u - w / 2, y + v, d.u + w / 2, y + v + 0.04, 0.16);
    if (k.mid) for (const s of [-1, 1]) k.relief(sillM, d.u + s * w / 2, y - 0.4, d.u + s * (w / 2 + 0.25), y + w, 0.2);
  });
}

function belt(k: Kit, u0: number, u1: number) {
  if (k.lo) k.panel(trim, u0, BELT - 0.2, u1, BELT + 0.2, 0.12);
  else k.relief(trim, u0, BELT - 0.2, u1, BELT + 0.2, 0.12);
}

function cornice(k: Kit, r: XZ[]) {
  if (k.lo) k.band(trim, r, FRIEZE, EAVE + 0.1, 0.35);
  else {
    k.band(trim, r, FRIEZE, EAVE - 0.45, 0.1);
    k.band(trim, r, EAVE - 0.45, EAVE - 0.2, 0.3);
    k.band(tint(trim, 0.85), r, EAVE - 0.2, EAVE + 0.1, 0.62);
  }
  k.cap(tint(trim, 0.85), offset(r, 0.6), EAVE - 0.12, true);
}

function pavilionRoof(k: Kit, x0: number, x1: number) {
  const o = 0.6, a = x0 - o, b = x1 + o, n = Z0 - o, s = Z1 + o, y = EAVE - 0.1, cx = (x0 + x1) / 2, cz = (Z0 + Z1) / 2;
  const run = (b - a) / 2 - 0.4, top = 26.8, hz = (s - n) / 2 - run;
  k.hip(roof, x0, Z0, x1, Z1, y, top - y, o, run);
  if (k.mid) for (const [ex, ez] of [[a, n], [b, n], [a, s], [b, s]])
    k.beam(seam, [ex, y + 0.05, ez], [cx + Math.sign(ex - cx) * 0.4, top + 0.05, cz + Math.sign(ez - cz) * hz], 0.22);
  const stack = (e: number) => rect(cx - 2.25 - e, cz - 1.25 - e, cx + 2.25 + e, cz + 1.25 + e);
  k.prism(brick, stack(0), 24, k.mid ? 32 : 32.2);
  if (k.mid) {
    k.band(trim, stack(0), 30.0, 30.25, 0.06);
    k.band(brick, stack(0), 31.4, 32.05, 0.12);
    if (k.hi) k.band(brickDark, stack(0), 31.3, 31.4, 0.07);
    k.prism(sillM, stack(0.16), 32.05, 32.2);
    k.cbox(M.shadow, cx, 32.2, cz, 3.9, 0.04, 1.9);
  }
}

function arches(k: Kit, x0: number, x1: number, holes: [number, number, number][], rise: number, d = SLAB) {
  const n = k.pick(12, 6, 3);
  let x = x0;
  const pier = (b: number) => {
    if (b - x < 0.01) return;
    k.box(brick, x, -3, 0, b, BELT, d, 'bt');
    k.solid(x, -3, 0, b, BELT, d);
    if (k.mid) k.box(stone, x - 0.06, -3, -0.06, b + 0.06, 0.6, d + 0.08);
    else k.panel(stone, x, -3, b, 0.6, d + 0.08);
  };
  for (const [cx, w, top] of holes) {
    const r = w / 2, ys = top - rise;
    pier(cx - r);
    const o: P2[] = Array.from({ length: n + 1 }, (_, i): P2 => { const a = Math.PI - (Math.PI * i) / n; return [cx + Math.cos(a) * r, ys + Math.sin(a) * rise]; });
    o.push([cx + r, BELT], [cx - r, BELT]);
    k.extrude(brick, o, 0, d, [], true);
    k.solid(cx - r, ys, 0, cx + r, BELT, d);
    x = cx + r;
  }
  pier(x1);
}

const RW = 3.8, RZ = -SLAB, RD = 3.4, RBACK = SLAB + RD;
const JA: XZ = [PW / 2 - RW, RZ], JB: XZ = [PW / 2 - RW + 1.4, RZ - 2.3];
function lining(n: number): XZ[] {
  const c = PW / 2, a0 = Math.atan2((RZ - JB[1]) / 3.1, (JB[0] - c) / 3.2);
  const pts: XZ[] = [JA, JB];
  for (let i = 1; i <= n; i++) {
    const a = (a0 * (n - i)) / n;
    pts.push([c + Math.cos(a) * 3.2, RZ - Math.sin(a) * 3.1]);
  }
  return pts;
}

function northEntrance(k: Kit, e: Edge) {
  const c = PW / 2, w = 6.4, ah = 3.6, rise = 0.9, g = grade(k.terrain(c, 1.5));
  const hull = (L: XZ[]): XZ[] => [...L, [c + RECESS, RZ], [c + RECESS, -RBACK - 0.3], [c - RECESS, -RBACK - 0.3], [c - RECESS, RZ]];
  k.solidPrism(hull(lining(8)), -3, BELT);
  k.at(0, 0, -SLAB, 0, () => arches(k, c - RECESS, c + RECESS, [[c, w, ah]], rise));
  if (k.hi) k.archRing(brickDark, c, ah - rise, w / 2, 0.4, 0.05, rise);
  const L = lining(k.pick(14, 8, 5)), wallM = tint(cream, 0.85), dado = mat('plain', 0x7c766c);
  const inset = ([x, z]: XZ, f: number): XZ => [c + (x - c) * f, RZ + (z - RZ) * f];
  for (let i = 1; i < L.length; i++) {
    const p = L[i - 1], q = L[i], to: V3 = [c - (p[0] + q[0]) / 2, 0, RZ + 0.5 - (p[1] + q[1]) / 2];
    const face = (m: Mat, a: XZ, b: XZ, y0: number, y1: number) => k.polyTo(m, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], to);
    face(wallM, p, q, -3, CEIL);
    if (k.mid && i > 1) face(dado, inset(p, 0.98), inset(q, 0.98), g - 0.5, g + 0.5);
  }
  const floor: XZ[] = [...L, [L[L.length - 1][0], 0.02], [c - RW, 0.02]];
  k.cap(tint(cream, 0.7), [...L, [L[L.length - 1][0], -0.4], [c - RW, -0.4]], CEIL, true);
  if (k.mid) {
    k.cap(paving, floor, g + 0.05);
    k.light([c, g + 3.2, -2.2], 0xffc98a, 1.3, 14);
  }
  const jamb = new Edge(e.at(...JA), e.at(...JB));
  oakDoor(k, fixedDoor(jamb, jamb.len / 2, true), { w: 2.0, h: 2.4, y: g, z: 0.04 });
}

function loop(k: Kit, a: number, r: number, y0: number, y1: number, hw: number) {
  const n = 8, cx = Math.cos(a) * r, cz = Math.sin(a) * r, tx = -Math.sin(a), tz = Math.cos(a), cy = (y0 + y1) / 2, hh = (y1 - y0) / 2, t = 0.045;
  const P = (i: number, o: number): V3 => {
    const q = (i / n) * Math.PI * 2, u = Math.cos(q), v = Math.sin(q);
    const du = Math.sign(u) * Math.abs(u) ** 0.6 * (hw - o), dv = Math.sign(v) * Math.abs(v) ** 0.6 * (hh - o);
    return [cx + tx * du, cy + dv, cz + tz * du];
  };
  for (let i = 0; i < n; i++) k.quad2(rail, P(i, 0), P(i + 1, 0), P(i + 1, t), P(i, t));
}

export default {
  key: 'grainger',
  name: 'Grainger Engineering Library',
  ref: [-20, -567.1, 77.6, -530.6],
  match: /^(the )?grainger (engineering )?library( information center)?$/,
  alias: ['grainger_library', 'grainger_engineering_library', 'grainger_engineering_library_information_center'],
  height: 22,
  ownCollision: true,
  view: [-0.15, 1],
  doors: [{ at: [PORTICO, zAt(PORTICO, RS)], main: true }, { at: [NORTH_DOOR, Z0] }],
  noDoor: [MISPLACED],
  doorStyle: { trim, leaf },
  build(k, s) {
    const N = k.pick(24, 14, 8);
    const WX = CX - HALF - PW, EX = CX + HALF;

    const pA = ang(PORTICO, RS), porch = arc(pA, RS), [px, pz] = porch;
    for (const d of s.doors) {
      if (near(d.at, porch, 7) || near(d.at, [NORTH_DOOR, Z0], 7)) d.done = true;
    }
    const pav = [{ x0: WX, x1: CX - HALF, inner: 1 }, { x0: EX, x1: EX + PW, inner: -1 }].map((p) => ({ ...p, e: sides(p.x0, Z0, p.x1, Z1) }));
    const zJoin = zAt(CX + HALF, RS);
    const chords: Edge[] = [];
    const cs = arcPts(RS, 8), cn = arcPts(RN, 8);
    for (let i = 0; i < 8; i++) { chords.push(new Edge(cs[i], cs[i + 1]), new Edge(cn[i + 1], cn[i])); }
    const walls: Edge[] = [...chords];
    for (const p of pav) walls.push(p.e.S, p.e.N, p.inner > 0 ? p.e.W : p.e.E);
    snapDoors(s, walls);
    const strayAt: XZ[] = [];
    for (const e of chords) for (const d of e.doors) {
      const r = e.nz > 0 ? RS : RN, x = Math.max(CX - HALF + 2, Math.min(CX + HALF - 2, e.at(d.u)[0])), a = ang(x, r), sg = e.nz > 0 ? 1 : -1;
      const rr = r - sg * (sg > 0 ? 0.1 : 0.04), t = new Edge(arc(a - (sg * 2) / r, rr), arc(a + (sg * 2) / r, rr));
      d.edge = t; d.u = 2; t.doors.push(d); strayAt.push(t.at(2));
    }

    for (const p of pav) {
      const { x0, x1, e } = p, west = p.inner > 0, outer = west ? e.W : e.E, r = rect(x0, Z0, x1, Z1);
      const innerE = west ? new Edge([x1, Z1], [x1, zJoin]) : new Edge([x0, zJoin], [x0, Z1]);
      const aw = 5.6, ah = 3.7, rise = 0.9, zb = Z1 - LOG, zn = west ? Z0 + RBACK : Z0, cx = x0 + PW / 2;
      k.box(brick, x0, -3, zn, x1, EAVE, zb, west ? 'nbts' : 'bts');
      k.box(brickIn, x0, -3, zn, x1, CEIL, zb, 'newbt');
      k.box(brick, x0, BELT, zb, x1, EAVE, Z1, 'nb');
      k.box(plaster, x0, CEIL, zb, x1, BELT, Z1 - SLAB, 'nsewt');
      k.solid(x0, -3, zn, x1, EAVE, zb);
      k.solid(x0, CEIL, zb, x1, EAVE, Z1);
      if (west) {
        k.box(brick, x0, BELT, Z0, x1, EAVE, zn, 'sbt');
        k.box(brick, x0, -3, Z0, cx - RECESS, BELT, zn, 'esbt');
        k.box(brick, cx + RECESS, -3, Z0, x1, BELT, zn, 'wsbt');
        k.solid(x0, BELT, Z0, x1, EAVE, zn);
        k.solid(x0, -3, Z0, cx - RECESS, BELT, zn);
        k.solid(cx + RECESS, -3, Z0, x1, BELT, zn);
      }
      cornice(k, r);
      pavilionRoof(k, x0, x1);

      const back = new Edge([x0, zb], [x1, zb]);
      for (const d of e.S.doors) {
        d.u = ARCHES.reduce((m, v) => (Math.abs(v - d.u) < Math.abs(m - d.u) ? v : m));
        d.edge = back; back.doors.push(d);
      }
      const walk = grade(k.groundAt(cx, Z1 + 1));
      k.on(e.S, () => {
        k.at(0, 0, -SLAB, 0, () => arches(k, 0, PW, ARCHES.map((c): [number, number, number] => [c, aw, ah]), rise));
        for (const u of [0, PW - CORNER]) {
          k.box(brick, u, -3, -CORNER, u + CORNER, BELT, -SLAB, 'bts');
          k.solid(u, -3, -CORNER, u + CORNER, BELT, -SLAB);
          if (k.mid) k.box(stone, u - 0.07, -3, -CORNER - 0.06, u + CORNER + 0.07, 0.6, -SLAB - 0.06, 'bs');
        }
        if (k.hi) for (const c of ARCHES) k.archRing(brickDark, c, ah - rise, aw / 2, 0.35, 0.05, rise);
        if (k.mid) {
          k.box(paving, 0.3, -3, -LOG, PW - 0.3, walk + 0.04, -0.1, 'bn');
          for (const c of [(ARCHES[0] + ARCHES[1]) / 2, (ARCHES[1] + ARCHES[2]) / 2]) k.lathe(tint(cream, 0.75), c, 0, -LOG, [[1.6, walk - 0.5], [1.6, CEIL]], 12, { a0: Math.PI, a1: Math.PI * 2, sz: 0.45 });
        }
        for (const c of [(ARCHES[0] + ARCHES[1]) / 2, (ARCHES[1] + ARCHES[2]) / 2]) k.solid(c - 1.3, -3, -LOG, c + 1.3, CEIL, -LOG + 0.6);
        k.at(0, 0, -LOG, 0, () => {
          for (const c of ARCHES) if (back.clear(c, 1)) archWin(k, c, 0.45, 4.2, 3.0, 0.7);
          if (k.mid) k.light([PW / 2, 3.5, 2.2], 0xffc98a, 0.9, 14);
        });
        for (const d of back.doors) oakDoor(k, d, { w: 2.0, h: 2.5, y: Math.max(-1.5, Math.min(1.2, k.groundAt(...back.at(d.u, 1.2)))), z: 0.06 });
        belt(k, -0.12, PW + 0.12);
        diaper(k, 0, PW, BELT + 0.35, FRIEZE - 0.15);
        pair(k, PW / 2, 9.2, 3.5, 5); pair(k, PW / 2, 5.6, 1.8, 2);
        small(k, PW / 2 - 7.2); small(k, PW / 2 + 7.2);
        eyebrow(k, PW / 2);
      });

      k.on(e.N, () => {
        const m = PW / 2;
        if (west) {
          northEntrance(k, e.N);
          if (k.mid) { k.relief(stone, -0.08, -3, m - RECESS, 0.6, 0.08); k.relief(stone, m + RECESS, -3, PW + 0.08, 0.6, 0.08); }
          belt(k, -0.12, m - 4); belt(k, m + 4, PW + 0.12);
        } else {
          if (k.mid) k.relief(stone, -0.08, -3, PW + 0.08, 0.6, 0.08);
          belt(k, -0.12, PW + 0.12);
        }
        diaper(k, 0, PW, BELT + 0.35, FRIEZE - 0.15, faintDiaper);
        pair(k, m, 8.8, 3.6, 4); pair(k, m, 5.5, 1.9, 3);
        for (const u of [m - 6.4, m + 6.4]) { win(k, u, 8.8, 1.3, 3.6, 2, 4); win(k, u, 5.5, 1.3, 1.9, 2, 3); }
        for (const d of e.N.doors) d.u = ARCHES.reduce((q, v) => (Math.abs(v - d.u) < Math.abs(q - d.u) ? v : q));
        ARCHES.forEach((c, i) => { if ((!west || i !== 1) && e.N.clear(c, 1)) archWin(k, c, 0.65, 6.0, 3.05, 0.85); });
        gableDormer(k, m);
      });

      const endH = (LOG - CORNER) / 2;
      const endArch = (c: number) => {
        k.at(0, 0, -SLAB - 0.6, 0, () => arches(k, c - endH, c + endH, [[c, 2 * endH, 3.6]], 0.8, 1.5));
        if (k.hi) k.archRing(brickDark, c, 2.8, endH, 0.35, 0.05, 0.8);
      };

      const L = outer.len, body = L - LOG, b0 = west ? 0 : LOG;
      k.on(outer, () => {
        if (k.mid) k.relief(stone, west ? -0.08 : b0, -3, west ? body : L + 0.08, 0.6, 0.08);
        endArch(west ? L - LOG + endH : CORNER + endH);
        belt(k, 0, L);
        const m = L / 2;
        for (const q of [-1, 1]) for (const dx of [-1.55, 1.55]) win(k, m + q * 6.6 + dx, 5.8, 2.3, 6.0, 4, 7);
        for (const u of [m - 12.6, m, m + 12.6]) small(k, u);
        const nb = 4, pitch = body / nb;
        for (let i = 0; i < nb; i++) {
          const c = b0 + pitch * (i + 0.5);
          if (!west && outer.doors.some((d) => Math.abs(d.u - c) < 4.8)) continue;
          if (outer.clear(c, 4.8, 1.3)) archWin(k, c, 0.65, 4.8, 3.0, 1.0);
        }
      });
      if (!west) for (const d of outer.doors) dock(k, d);

      k.on(innerE, () => {
        const u0 = west ? LOG : 0, u1 = west ? innerE.len : innerE.len - LOG;
        endArch(west ? CORNER + endH : innerE.len - LOG + endH);
        if (k.mid) k.relief(stone, u0, -3, u1, 0.6, 0.08);
        belt(k, 0, innerE.len);
        diaper(k, 0, innerE.len, BELT + 0.35, FRIEZE - 0.15);
        const c = innerE.len / 2, oy = 10.8, z = k.lo ? 0.12 : 0.07;
        disc(k, frame, c, oy, 1.4, z);
        disc(k, litGlass, c, oy, 1.3, z + 0.04);
        if (k.hi) k.archRing(brickDark, c, oy, 1.4, 0.3, 0.07);
        if (k.mid) { k.panel(frame, c - 0.06, oy - 1.3, c + 0.06, oy + 1.3, z + 0.08); k.panel(frame, c - 1.3, oy - 0.06, c + 1.3, oy + 0.06, z + 0.08); }
      });
    }

    const south = (m: Mat, prof: P2[], extra = 0.3) => { for (let i = 1; i < prof.length; i++) sweepFull(k, m, [prof[i], prof[i - 1]], N, extra, false); };
    const north = (m: Mat, prof: P2[], extra = 0.3) => { for (let i = 1; i < prof.length; i++) sweepFull(k, m, [prof[i - 1], prof[i]], N, extra, false); };
    south(brick, k.mid ? [[RS, -3], [RS, 3], [RS, EAVE]] : [[RS, -3], [RS, EAVE]]);
    north(brick, k.mid ? [[RN, -3], [RN, 3], [RN, EAVE]] : [[RN, -3], [RN, EAVE]]);
    const ringS = (m: Mat, y0: number, y1: number, d: number) => south(m, k.lo ? [[RS - d, y0], [RS - d, y1]] : k.hi ? [[RS, y0], [RS - d, y0], [RS - d, y1], [RS, y1]] : [[RS, y0], [RS - d, y0], [RS - d, y1]]);
    const ringN = (m: Mat, y0: number, y1: number, d: number) => north(m, k.lo ? [[RN + d, y0], [RN + d, y1]] : k.hi ? [[RN, y0], [RN + d, y0], [RN + d, y1], [RN, y1]] : [[RN, y0], [RN + d, y0], [RN + d, y1]]);
    const ring = (m: Mat, y0: number, y1: number, d: number) => { ringS(m, y0, y1, d); ringN(m, y0, y1, d); };
    const SILL = 10.2;
    if (k.mid) { ringS(stone, -3, 0.5, 0.18); ringN(stone, -3, 0.5, 0.06); }
    ringS(trim, BELT - 0.2, BELT + 0.2, 0.1);
    ringN(sillM, SILL - 0.25, SILL, 0.08);
    ring(trim, FRIEZE, k.lo ? EAVE - 0.2 : EAVE - 0.45, 0.1);
    if (k.mid) ring(trim, EAVE - 0.45, EAVE - 0.2, 0.3);
    ring(tint(trim, 0.85), EAVE - 0.2, EAVE + 0.1, 0.62);
    const half = span(RN, 0.2) * RN;
    lattice(k, tanDiaper, -half, half, 0.6, SILL - 0.35, 2.6, (u, y) => arc3(u / RN, RN + 0.04, y), (u) => [Math.sin(u / RN), 0, -Math.cos(u / RN)], k.pick(8, 4, 1), 0.75);

    const o = 0.6, y0 = EAVE - 0.1, run = DECK - y0, r0 = RS - o, r1 = RN + o, ra = r0 + run, rb = r1 - run, X = 9;
    sweepFull(k, roof, [[r1, y0], [rb, DECK]], N, X, false);
    sweepFull(k, roof, [[ra, DECK], [r0, y0]], N, X, false);
    const w0 = ang(10.7, 82), w1 = ang(46.7, 82);
    const wa = span(ra, X), wb = span(rb, X);
    const capDeck = (aS: number, bS: number, aN: number, bN: number) => k.polyTo(tint(roof, 0.9), [arc3(aS, ra, DECK), arc3(bS, ra, DECK), arc3(bN, rb, DECK), arc3(aN, rb, DECK)], [0, 1, 0]);
    capDeck(-wa, w0, -wb, w0); capDeck(w1, wa, w1, wb);
    const W = k.pick(16, 10, 5), wellM = mat('concrete', 0x8a8880);
    sweep(k, wellM, [[ra, DECK], [ra, WELL]], W, w0, w1);
    sweep(k, wellM, [[rb, WELL], [rb, DECK]], W, w0, w1);
    sweep(k, deck, [[rb, WELL], [ra, WELL]], W, w0, w1);
    for (const [a, sg] of [[w0, 1], [w1, -1]]) k.polyTo(wellM, [arc3(a, ra, WELL), arc3(a, rb, WELL), arc3(a, rb, DECK), arc3(a, ra, DECK)], [sg * Math.cos(a), 0, sg * Math.sin(a)]);
    if (k.hi) for (const x of [16, 24, 33, 41]) { const [hx, hz] = arc(ang(x, 81.5), 81.5); k.at(hx, 0, hz, -ang(x, 81.5), () => k.hvac(0, WELL, 0, 4, 2.4, 2)); }

    const c0 = ang(11, 71), c1 = ang(47, 71), q0 = 0.4, q1 = 1.5, lift = 0.12, sky = mat('plain', 0x6f777a, { r: 0.5 });
    sweep(k, mat('glass', 0x62767f, { glow: 0.9 }), [[r0 + q1, y0 + q1 + lift], [r0 + q0, y0 + q0 + lift]], W, c0, c1);
    if (k.mid) {
      const m = k.pick(36, 12, 0);
      for (let i = 0; i <= m; i++) {
        const a = c0 + ((c1 - c0) * i) / m, t = (i % 3 === 0 ? 0.08 : 0.04) / 71, at = (aa: number, q: number) => arc3(aa, r0 + q, y0 + q + lift + 0.04);
        k.polyTo(i % 3 === 0 ? bronze : sky, [at(a - t, q0), at(a + t, q0), at(a + t, q1), at(a - t, q1)], [0, 1, 0]);
      }
      for (const q of [q0, q1]) sweep(k, bronze, [[r0 + q + 0.06, y0 + q + 0.06 + lift + 0.06], [r0 + q - 0.06, y0 + q - 0.06 + lift + 0.06]], W, c0, c1);
    }

    const stray = (x: number, z: number, w: number) => strayAt.some((p) => near(p, [x, z], w / 2 + 1.6));
    const onArc = (x: number, r: number, fn: () => void, push = 0.04) => {
      const a = ang(x, r), sg = r === RS ? -1 : 1, [fx, fz] = arc(a, r + sg * push);
      k.face(fx, fz, sg * Math.sin(a), -sg * Math.cos(a), fn);
    };
    BAYS.forEach((x, i) => {
      for (const dx of [-1.5, 1.5]) onArc(x + dx, RS, () => {
        win(k, 0, 5.5, 2.4, 5.8, 4, 7);
        if (x !== PORTICO && !stray(x + dx, zAt(x + dx, RS), 2.4)) win(k, 0, 1.1, 2.4, 1.9, 4, 2);
      });
      if (i < 3) onArc(x + 5.8, RS, () => small(k, 0));
    });
    const nb = 14, np = (2 * HALF - 1.2) / nb;
    for (let i = 0; i < nb; i++) {
      const x = CX - HALF + 0.6 + np * (i + 0.5);
      onArc(x, RN, () => win(k, 0, SILL + 0.03, 2.6, 2.7, 4, 3, 0.8, false), 0.0);
    }
    for (let i = 0; i < 8; i++) {
      const x = CX - HALF + 4.2 + ((2 * HALF - 8.4) * i) / 7;
      onArc(x, RN, () => {
        win(k, 0, 5.9, 1.4, 2.1, 3, 2, 0.5);
        if (!stray(x, zAt(x, RN), 1.4)) win(k, 0, 1.3, 1.4, 2.1, 3, 2, 0.6);
      }, 0.06);
    }
    k.solidPrism([...arcPts(RS, 12, 0.5), ...arcPts(RN, 12, 0.5).reverse()], -3, EAVE);

    const fl = grade(k.groundAt(...arc(pA, RS - 2))), R = 3.5, top = 3.4, lh = Math.min(2.3, top - fl - 0.5);
    k.at(px, 0, pz, -pA, () => {
      const n = k.pick(18, 10, 6), crown = 4.85;
      const semi = (r: number, back = 0.6): XZ[] => [[r, -back], ...Array.from({ length: n + 1 }, (_, i): XZ => [Math.cos((i / n) * Math.PI) * r, Math.sin((i / n) * Math.PI) * r]), [-r, -back]];
      k.prism(porchM, semi(R), top, crown, M.concrete, true);
      if (k.mid) {
        k.prism(tint(porchM, 0.95), semi(R + 0.07), crown - 0.14, crown + 0.05, M.concrete, true);
        k.prism(tint(porchM, 0.92), semi(R + 0.04), top + 0.2, top + 0.27, porchM, false);
      }
      k.prism(M.concrete, semi(R + 0.2), -3, fl + 0.04);
      for (const deg of [14, 68, 112, 166]) {
        const a = (deg * Math.PI) / 180, cx = Math.cos(a) * (R - 0.42), cz = Math.sin(a) * (R - 0.42), cr = 0.29;
        if (k.lo) k.cyl(porchM, cx, -0.5 + fl, cz, cr, top - fl + 0.5, 12, cr * 0.9);
        else {
          k.lathe(porchM, cx, fl, cz, [[cr * 1.03, -0.4], [cr, 1.2], [cr * 0.88, top - fl - 0.3], ...(k.hi ? [[cr * 0.98, top - fl - 0.22] as P2] : []), [cr * 1.22, top - fl - 0.1], [cr * 1.22, top - fl + 0.02]], 16);
        }
        k.solidPrism(circle(cx, cz, 0.27, 6), -3, top);
      }
      const br = R - 0.12, by = crown + 0.05, bh = 1.1;
      const arcRing = (ri: number, ro: number): XZ[] => [
        ...Array.from({ length: n + 1 }, (_, i): XZ => [Math.cos((i / n) * Math.PI) * ro, Math.sin((i / n) * Math.PI) * ro]),
        ...Array.from({ length: n + 1 }, (_, i): XZ => [Math.cos(((n - i) / n) * Math.PI) * ri, Math.sin(((n - i) / n) * Math.PI) * ri]),
      ];
      if (k.lo) k.prism(tint(rail, 0.8), arcRing(br - 0.05, br + 0.05), by + bh - 0.2, by + bh);
      else {
        k.prism(rail, arcRing(br - 0.04, br + 0.04), by + bh - 0.08, by + bh);
        if (k.hi) {
          k.prism(rail, arcRing(br - 0.03, br + 0.03), by + 0.06, by + 0.11);
          const count = 30;
          for (let i = 0; i < count; i++) loop(k, ((i + 0.5) / count) * Math.PI, br, by + 0.1, by + bh - 0.07, (Math.PI * br) / count / 2 - 0.01);
        } else for (let i = 0; i <= 20; i++) {
          const a = (i / 20) * Math.PI, x = Math.cos(a) * br, z = Math.sin(a) * br, tx = -Math.sin(a) * 0.07, tz = Math.cos(a) * 0.07;
          k.quad2(rail, [x - tx, by, z - tz], [x + tx, by, z + tz], [x + tx, by + bh - 0.08, z + tz], [x - tx, by + bh - 0.08, z - tz]);
        }
        k.cbox(M.lamp, 0, top - 0.08, 1.4, 0.6, 0.06, 0.6, 't');
        k.light([0, 3.0, 2.2], 0xffc98a, 1.4, 16);
      }
    });
    const [dx0, dz0] = arc(pA, RS - 0.16), tx = Math.cos(pA), tz = Math.sin(pA);
    const front = new Edge([dx0 - tx * 3, dz0 - tz * 3], [dx0 + tx * 3, dz0 + tz * 3]);
        k.on(front, () => {
      k.panel(litGlass, 0.45, fl + lh, 5.55, top, 0.05);
      if (k.mid) for (let i = 0; i <= 6; i++) k.panel(frame, 0.4 + i * 0.85, fl + lh, 0.5 + i * 0.85, top, 0.09);
      if (k.mid) for (const u of [0.45, 5.55]) k.relief(leaf, u - 0.06, fl - 0.4, u + 0.06, top, 0.12, -0.3);
    });
    for (const i of [-1, 0, 1]) oakDoor(k, fixedDoor(front, 3 + i * 1.7, true), { w: 1.58, h: lh, y: fl, z: 0.05 });

    for (const d of s.doors) if (!d.done) oakDoor(k, d, { w: 1.8, h: 2.4, z: 0.14 });
  },
} satisfies Model;
