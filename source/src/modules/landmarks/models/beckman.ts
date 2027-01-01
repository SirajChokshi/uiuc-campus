import type { XZ } from '../../../core/data.ts';
import { Edge, M, edgesOf, mat, offset, rect, sides, tint, type Door, type Kit, type Mat, type P2, type Side, type V3 } from '../kit.ts';
import type { Model, Site } from '../site.ts';

const brick = mat('brick', 0xa86444);
const tbrick = mat('brick', 0xac6a48);
const band = mat('plain', 0xd2c5ae);
const stone = mat('stone', 0xcbbba4);
const coping = mat('plain',0xcbbca4);
const granite = mat('plain', 0x6e5e58, { r: 0.5 });
const paving = mat('concrete', 0x8f827c);
const roof = mat('metal', 0x6c8a92, { r: 0.65, m: 0.2 });
const seam = mat('plain', 0x74868c, { r: 0.55, m: 0.3 });
const glass = mat('glass', 0x44696a);
const curtainG = mat('glass', 0x37787e, { r: 0.16, m: 0.4 });
const ribbonG = mat('glass', 0x52777a);
const sky = mat('glass', 0x6f8fb4, { glow: 0.9 });
const frame = mat('plain', 0x8a9488, { r: 0.45, m: 0.3 });
const wframe = mat('plain', 0xaab4ae, { r: 0.5 });
const mull = mat('plain', 0xa9b6c4, { r: 0.5, m: 0.3 });
const crown = mat('brick', 0xc08a6c, { glow: 0.9 });
const crownBand = mat('plain', 0xe0d2ba, { glow: 1.3 });
const crownG = mat('glass', 0x3f7f7a, { glow: 1.4 });
const steelDoor = mat('plain', 0x5d625f, { r: 0.5, m: 0.4 });

const C = -12.6, MOD = 26.9, PH = 5.4;
const X = (i: number) => C + i * MOD;
const S0 = -909.3, S1 = -892.2, N0 = -946.2, N1 = -919.7;
const FLOOR = 4.9, WH = 1.6, SILL = 1.6;
const sill = (f: number) => f * FLOOR + SILL;
const TZ = -878.6, TH = 4.9, BASE = 6.8, SHAFT = 32.2, APEX = 38.2;

const S = (x0: number, x1: number, z: number) => new Edge([x0, z], [x1, z]);
const N = (x0: number, x1: number, z: number) => new Edge([x1, z], [x0, z]);
const E = (x: number, z0: number, z1: number) => new Edge([x, z1], [x, z0]);
const W = (x: number, z0: number, z1: number) => new Edge([x, z0], [x, z1]);

interface Wall { e: Edge; block?: [number, number][]; style?: 'recess' }

function strip(k: Kit, u0: number, u1: number, y: number, h = 0.2) {
  if (u1 - u0 < 0.1) return;
  if (k.hi) k.box(band, u0, y - h / 2, 0, u1, y + h / 2, 0.06, 'nbew');
  else k.panel(band, u0, y - h / 2, u1, y + h / 2, 0.05);
}
function runs(e: Edge, u0: number, u1: number, pad = 1.4): [number, number][] {
  const out: [number, number][] = [];
  let u = u0;
  for (const d of [...e.doors].sort((a, b) => a.u - b.u)) { if (d.u - pad > u + 0.2) out.push([u, d.u - pad]); u = Math.max(u, d.u + pad); }
  if (u1 > u + 0.2) out.push([u, u1]);
  return out;
}
function bands(k: Kit, e: Edge, f0: number, f1: number, top: number) {
  if (k.lo) return k.on(e, () => k.panel(band, 0, top - 0.5, e.len, top, 0.08));
  k.on(e, () => {
    for (let f = f0; f < f1; f++) for (const [a, b] of f === 0 ? runs(e, 0, e.len) : [[0, e.len]]) {
      strip(k, a, b, sill(f) - 0.1); strip(k, a, b, sill(f) + WH + 0.1);
    }
    if (k.hi) k.box(band, 0, top - 0.45, 0, e.len, top, 0.16, 'nt'); else k.panel(band, 0, top - 0.45, e.len, top, 0.06);
    if (f0 === 0) for (const [a, b] of runs(e, 0, e.len, 1.3)) {
      const g = k.hi ? Math.min(1.1, Math.max(0.7, k.terrain((a + b) / 2, 1) + 0.6)) : 0.8;
      if (k.hi) k.box(band, a, -3, 0, b, g, 0.08, 'nb'); else k.panel(band, a, -1, b, g, 0.06);
    }
  });
}
function teeth(k: Kit, e: Edge, left: boolean, y0: number, y1: number, len = 1.6, step = 1.25) {
  if (k.lo) return;
  k.on(e, () => {
    let i = 0;
    for (let y = y0; y < y1; y += k.hi ? step : step * 2, i++) {
      const l = i % 2 ? len * 0.4 : len, a = left ? 0 : e.len - l;
      k.panel(band, a, y, a + l, y + 0.22, 0.09);
    }
  });
}

function win(k: Kit, c: number, y: number, w = 1.5, h = WH) {
  k.panel(k.glassFor({ glass, lit: 0.4 }), c - w / 2, y, c + w / 2, y + h, 0.05);
  if (k.hi) {
    k.panel(wframe, c - 0.04, y, c + 0.04, y + h, 0.09);
    k.panel(wframe, c - w / 2, y + h / 2 - 0.04, c + w / 2, y + h / 2 + 0.04, 0.095);
    k.box(band, c - w / 2 - 0.08, y - 0.14, 0, c + w / 2 + 0.08, y, 0.14, 'nbew');
  } else if (k.mid) k.panel(wframe, c - 0.05, y, c + 0.05, y + h, 0.09);
}
function farGrid(k: Kit, e: Edge, f0: number, f1: number, n: number) {
  const m: Mat = { s: 'facade', c: glass.c, r: 0.3, m: 0.3, glow: 0.6 };
  k.on(e, () => k.panel(m, 0.8, f0 * FLOOR + 0.5, e.len - 0.8, f1 * FLOOR + 0.5, 0.12, [[0, 0], [n, 0], [n, f1 - f0], [0, f1 - f0]]));
}
function groundRow(k: Kit, e: Edge, n: number, m = 0.8) {
  const p = (e.len - 2 * m) / n;
  k.on(e, () => {
    for (let i = 0; i < n; i++) {
      const u = m + p * (i + 0.5), y = Math.max(sill(0), k.terrain(u, 1) + 0.8);
      if (e.clear(u, 1.5, 1.6) && y < sill(0) + 0.6) win(k, u, sill(0));
    }
  });
}
function punched(k: Kit, e: Edge, f0: number, f1: number, top: number, n = Math.max(1, Math.round((e.len - 1.2) / 3.3))) {
  bands(k, e, f0, f1, top);
  if (k.lo) return farGrid(k, e, f0, f1, n);
  const p = (e.len - 1.2) / n;
  if (f0 === 0) groundRow(k, e, n, 0.6);
  k.on(e, () => { for (let f = Math.max(1, f0); f < f1; f++) for (let i = 0; i < n; i++) win(k, 0.6 + p * (i + 0.5), sill(f)); });
}
function ribbonAt(k: Kit, e: Edge, u0: number, u1: number, f: number) {
  const y = sill(f) + 0.1;
  k.curtain(e, y, y + WH - 0.2, { u0, u1, glass: ribbonG, bay: 1.5, row: 4, lit: 0.4, frame: wframe });
}
function ribbon(k: Kit, e: Edge, f0: number, f1: number, top: number) {
  bands(k, e, f0, f1, top);
  const n = Math.max(1, Math.round((e.len - 2) / 3.2));
  if (f0 === 0) { if (k.lo) farGrid(k, e, 0, 1, n); else groundRow(k, e, n, 1); }
  for (let f = Math.max(1, f0); f < f1; f++) ribbonAt(k, e, 1, e.len - 1, f);
}

function halfDisc(k: Kit, m: Mat, c: number, y: number, r: number, z: number) {
  const n = k.pick(12, 8, 4);
  k.poly(m, Array.from({ length: n + 1 }, (_, i): V3 => [c + Math.cos((i / n) * Math.PI) * r, y + Math.sin((i / n) * Math.PI) * r, z]));
}
function disc(k: Kit, m: Mat, c: number, y: number, r: number, z: number) {
  const n = k.pick(16, 10, 6);
  k.poly(m, Array.from({ length: n }, (_, i): V3 => [c + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r, z]));
}

function gableEnd(k: Kit, e: Edge, y: number, h: number, glazed = true) {
  const c = e.len / 2;
  k.on(e, () => {
    if (k.mid) {
      for (const s of [-1, 1]) {
        const a = c + s * (c + 0.15);
        k.polyTo(band, [[a, y - 0.35, 0.2], [c, y + h - 0.3, 0.2], [c, y + h + 0.08, 0.2], [a, y + 0.03, 0.2]], [0, 0, 1]);
        k.polyTo(band, [[a, y + 0.03, 0.2], [c, y + h + 0.08, 0.2], [c, y + h + 0.08, -0.3], [a, y + 0.03, -0.3]], [s, 1, 0]);
        if (k.hi) k.polyTo(band, [[a, y - 0.35, 0.2], [c, y + h - 0.3, 0.2], [c, y + h - 0.3, 0], [a, y - 0.35, 0]], [0, -1, 0]);
      }
    }
    if (!glazed) return;
    const r = Math.min(2.0, h * 0.66);
    halfDisc(k, band, c, y, r + 0.18, 0.05);
    halfDisc(k, { ...curtainG, glow: 0.7 }, c, y, r, 0.1);
    if (k.hi) for (const s of [-1, 1]) k.panel(frame, c + (s * r) / 2.6 - 0.05, y, c + (s * r) / 2.6 + 0.05, y + r * 0.92, 0.14);
  });
}

interface BayOpts { bow?: boolean; square?: boolean; lit?: number; step?: boolean }
function bay(k: Kit, e: Edge, c: number, w: number, d: number, y0: number, y1: number, o: BayOpts = {}) {
  const pts: P2[] = [];
  if (o.bow) {
    const n = k.pick(10, 6, 4), ch = Math.min(d * 0.5, w * 0.22);
    pts.push([-w / 2, -0.2], [-w / 2, d - ch]);
    for (let i = 1; i < n; i++) { const t = -1 + (2 * i) / n; pts.push([(t * w) / 2, d - ch * t * t]); }
    pts.push([w / 2, d - ch], [w / 2, -0.2]);
  } else if (o.square) pts.push([-w / 2, 0], [-w / 2, d], [w / 2, d], [w / 2, 0]);
  else {
    const ch = Math.min(d, w * 0.2);
    pts.push([-w / 2, -0.1], [-w / 2 + ch, d], [w / 2 - ch, d], [w / 2, -0.1]);
  }
  const ring: XZ[] = pts.map(([u, v]) => e.at(c + u, v));
  const g0 = Math.max(y0, 0);
  for (let i = 0; i < ring.length - 1; i++) {
    const f = new Edge(ring[i], ring[i + 1]);
    k.curtain(f, g0, y1, { glass: curtainG, bay: 1.5, row: 1.6, d: 0, lit: o.lit ?? 0.45 });
    if (k.lo) continue;
    if (i > 0) k.wall(frame, new Edge(f.at(0, 0.04), f.at(0.1, 0.04)), g0, y1);
    if (k.hi) k.on(f, () => {
      const n = Math.round(f.len / 1.5);
      for (let j = 1; j < n; j++) k.panel(frame, (f.len * j) / n - 0.035, g0, (f.len * j) / n + 0.035, y1, 0.04);
    });
    if (f.len > 0.3) k.on(f, () => { for (let y = g0 + FLOOR; y < y1 - 1; y += k.hi ? FLOOR / 2 : FLOOR) k.panel(frame, 0, y - 0.07, f.len, y + 0.07, 0.045); });
  }
  k.prism(band, ring, y1, y1 + 0.35);
  if (o.step && k.mid) k.prism(band, offset(ring, -0.25), y1 + 0.35, y1 + 0.7);
  if (y0 < 1) { k.prism(stone, ring, -3, g0, null); k.solidPrism(o.bow ? [ring[0], e.at(c - w / 2, d * 0.8), e.at(c + w / 2, d * 0.8), ring[ring.length - 1]] : ring, -3, y1); }
  else if (o.step) k.prism(band, ring, y0 - 0.5, y0, null, true);
  else k.cap(tint(band, 0.8), ring, y0, true);
}

function mass(k: Kit, x0: number, z0: number, x1: number, z1: number, h: number) {
  k.box(brick, x0, -3, z0, x1, h, z1, 'bt');
  k.solid(x0, -3, z0, x1, h, z1);
}
function gable(k: Kit, x0: number, z0: number, x1: number, z1: number, y: number, h: number, axis: 'x' | 'z', over = 0.35, m: Mat = roof) {
  k.gable(m, x0, z0, x1, z1, y, h, axis, brick, over);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (k.mid) {
    if (axis === 'x') k.box(seam, x0 - over, y + h - 0.12, cz - 0.2, x1 + over, y + h + 0.1, cz + 0.2, 'bew');
    else k.box(seam, cx - 0.2, y + h - 0.12, z0 - over, cx + 0.2, y + h + 0.1, z1 + over, 'bns');
  }
  if (k.hi && axis === 'x') for (let x = x0 + 1; x < x1; x += 2) for (const z of [z0, z1])
    k.polyTo(seam, [[x, y + 0.04, z], [x + 0.07, y + 0.04, z], [x + 0.07, y + h + 0.04, cz], [x, y + h + 0.04, cz]], [0, 1, 0]);
}

function front(k: Kit, e: Edge, y: number, h: number, floors: number) {
  bands(k, e, 0, floors, y);
  gableEnd(k, e, y, h);
  teeth(k, e, true, 3.9, y - 0.8, 1.0, 1.63); teeth(k, e, false, 3.9, y - 0.8, 1.0, 1.63);
}

function stack(k: Kit, x: number, z: number, y0: number, y1: number) {
  k.cbox(brick, x, y0, z, 3.6, y1 - y0 - 1, 2.6);
  if (k.mid) k.cbox(band, x, y1 - 1.3, z, 3.8, 0.25, 2.8);
  for (const dx of k.lo ? [0] : [-0.9, 0.9]) k.cyl(M.steel, x + dx, y1 - 1, z, 0.4, 1.3, 8);
}

function skylight(k: Kit, x0: number, x1: number, y: number, h: number) {
  k.box(brick, x0, -3, N1, x1, y, S0, 'b', seam);
  k.solid(x0, -3, N1, x1, y, S0);
  const a = N1 + 1.0, b = S0 - 1.0, m = (a + b) / 2;
  k.gable(sky, x0, a, x1, b, y, h, 'x', sky, 0);
  if (k.lo) return;
  const step = k.pick(1.5, 3.5, 3.5);
  for (let x = x0 + step; x < x1 - 0.3; x += step) for (const z of [a, b])
    k.polyTo(mull, [[x - 0.07, y + 0.06, z], [x + 0.07, y + 0.06, z], [x + 0.07, y + h + 0.06, m], [x - 0.07, y + h + 0.06, m]], [0, 1, 0]);
  k.box(mull, x0, y + h - 0.1, m - 0.15, x1, y + h + 0.12, m + 0.15, 'bew');
}

function snapDoors(s: Site, walls: Wall[]) {
  const M0 = 1.25;
  for (const d of s.doors) {
    if (d.done) continue;
    const [x, z] = d.raw ?? d.at;
    let best: Edge = walls[0].e, bu = 0, bd = Infinity;
    for (const { e, block = [] } of walls) {
      if (e.len < 2 * M0) continue;
      const u0 = Math.min(Math.max(e.u(x, z), M0), e.len - M0);
      for (const u of [u0, ...block.flatMap(([a, b]) => [a - M0, b + M0])]) {
        if (u < M0 - 0.01 || u > e.len - M0 + 0.01 || block.some(([a, b]) => u > a - M0 + 0.01 && u < b + M0 - 0.01)) continue;
        const p = e.at(u), dist = Math.hypot(p[0] - x, p[1] - z) + 1.5 * (1 - (e.nx * d.home.nx + e.nz * d.home.nz));
        if (dist < bd) { bd = dist; best = e; bu = u; }
      }
    }
    if (!best.clear(bu, 0.4, 1)) { d.done = true; continue; }
    d.edge = best; d.u = bu; best.doors.push(d);
  }
}

function doorway(k: Kit, w: Wall, d: Door) {
  d.done = true;
  const e = new Edge(w.e.at(0, 0.04), w.e.at(w.e.len, 0.04)), u = d.u;
  const [gx, gz] = e.at(u, 1);
  const y = Math.max(-4, Math.min(3, Math.max(k.terrain(gx, gz), k.terrain(...e.at(u, 0.1)))));
  const service = d.kind === 'service', h = 2.4;
  k.on(e, () => {
    k.panel(service ? steelDoor : { ...glass, glow: 1.1 }, u - 0.9, y - 0.6, u + 0.9, y + h, 0.06);
    if (k.lo) return;
    k.relief(band, u - 1.2, y - 0.6, u - 0.9, y + h, 0.18); k.relief(band, u + 0.9, y - 0.6, u + 1.2, y + h, 0.18);
    k.box(band, u - 1.3, y + h, 0, u + 1.3, y + h + (service ? 0.3 : 0.45), 0.24, 'n');
    k.panel(M.darkFrame, u - 0.04, y, u + 0.04, y + h, 0.1);
    k.box(paving, u - 1.4, y - 0.8, 0, u + 1.4, y + 0.03, 1.3, 'bn');
    if (k.hi) {
      for (const s of [-1, 1]) {
        const c = u + s * 0.45;
        k.panel(service ? glass : M.darkFrame, c - 0.25, y + (service ? 1.3 : 0), c + 0.25, y + (service ? 2.0 : 0.25), 0.1);
      }
      k.cbox(M.lamp, u, y + h + (service ? 0.45 : 0.6), 0.1, 0.35, 0.15, 0.2, 'n');
    }
    if (!service) k.light([u, y + 3, 1.5], 0xffc98a, 0.9, 12);
    if (w.style === 'recess') {
      for (const s of [-1, 1]) k.box(stone, Math.min(u + s * 1.6, u + s * 2.1), -3, 0, Math.max(u + s * 1.6, u + s * 2.1), y + 3.4, 1.2, 'bn');
      k.box(stone, u - 2.2, y + 3.4, 0, u + 2.2, y + 4.0, 1.3, 'n');
    }
  });
  if (w.style === 'recess') k.on(e, () => { for (const s of [-1, 1]) k.solid(u + s * 1.6, -3, 0, u + s * 2.1, y + 3.4, 1.2); });
}

const SEAL = mat('plain', 0x7d6c4c, { r: 0.45, m: 0.5 }), SEAL_IN = mat('plain', 0x4a5068, { r: 0.45 });

function spandrel(k: Kit, m: Mat, c: number, w: number, spring: number, rise: number, top: number, d: number) {
  const n = k.pick(12, 8, 4), o: P2[] = [];
  for (let i = 0; i <= n; i++) { const a = Math.PI * (1 - i / n); o.push([c + (Math.cos(a) * w) / 2, spring + Math.sin(a) * rise]); }
  o.push([c + w / 2, top], [c - w / 2, top]);
  k.extrude(m, o, -d, 0, [], true);
  if (k.mid) k.archRing(granite, c, spring, w / 2, 0.2, 0.08, rise);
}
const medallion = (k: Kit, c: number, y: number, r: number) => {
  disc(k, SEAL, c, y, r, 0.05); disc(k, SEAL_IN, c, y, r * 0.82, 0.09);
  if (k.hi) disc(k, mat('plain', 0xb8a878, { r: 0.4, m: 0.5 }), c, y, r * 0.36, 0.13);
};

function tower(k: Kit) {
  const x0 = C - TH, x1 = C + TH, z0 = TZ - TH, z1 = TZ + TH, r = rect(x0, z0, x1, z1), s = sides(x0, z0, x1, z1);
  const AX = 3.2, AZ = 2.8, RISE = 1.3, SCR = 0.8, LK = 2.4;
  let g = -Infinity;
  for (const [dx, dz] of [[0, 0], [-6, 6], [6, 6], [-6, -6], [6, -6], [0, -12]]) g = Math.max(g, k.terrain(C + dx, TZ + dz));
  const fl = Math.min(3, g + 0.32), spring = fl + 3.2, ceil = spring + RISE + 0.1, top = fl + BASE, sy = spring + RISE;

  const px = TH + 1.3, pz0 = z0 - 0.4, pz1 = z1 + SCR + 0.8, run = 0.5;
  const floor = (ax: number, az: number, bx: number, bz: number, skip = 'b') => { k.box(paving, ax, -3, az, bx, fl, bz, skip); k.solid(ax, -3, az, bx, fl, bz); };
  floor(C - px, pz0, C + px, pz1);
  floor(C - LK, S1, C + LK, pz0, 'bns');
  floor(C - 4.6, S1, C + 4.6, S1 + 4.2, 'bn');
  k.face(C, pz1, 0, 1, () => k.steps(paving, 0, 2 * px - 1.3, fl, 0, run));
  for (const sg of [-1, 1]) {
    k.face(C + sg * px, (pz0 + pz1) / 2, sg, 0, () => k.steps(paving, 0, pz1 - pz0, fl, 0, run));
    k.face(C + sg * LK, (S1 + 4.2 + pz0) / 2, sg, 0, () => k.steps(paving, 0, pz0 - S1 - 4.2, fl, 0, run));
    k.face(C + sg * 4.6, S1 + 2.1, sg, 0, () => k.steps(paving, 0, 4.2, fl, 0, run));
    k.face(C + sg * (LK + 4.6) / 2, S1 + 4.2, 0, 1, () => k.steps(paving, 0, 4.6 - LK, fl, 0, run));
  }

  const pier = (ax: number, az: number, bx: number, bz: number, h: number, capped: boolean) => {
    const q = rect(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
    k.prism(stone, q, -3, h, capped ? stone : null);
    k.solidPrism(q, -3, h);
    if (k.lo) return;
    for (let y = fl + 0.7; y < h - 0.5; y += k.hi ? 1.1 : 2.2) k.prism(granite, offset(q, 0.04), y, y + 0.2, null);
    if (capped) k.prism(granite, offset(q, 0.08), h - 0.05, h + 0.12, granite, true);
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const bz = TZ + sz * (sz > 0 ? TH + SCR : TH);
    pier(C + sx * AX, TZ + sz * AZ, C + sx * TH, bz, top, false);
    pier(C + sx * (AX + 0.9), TZ + sz * (AZ + 0.9), C + sx * (TH + 0.7), bz + sz * (sz > 0 ? 0.45 : 0.1), spring + 1.3, true);
  }
  k.box(tint(stone, 0.8), C - AX, ceil, TZ - AZ, C + AX, top, TZ + AZ, 'nsewt');
  k.on(S(C - AX, C + AX, z1 + SCR - 0.15), () => {
    spandrel(k, stone, AX, 2 * AX, spring, RISE, top, TH + SCR - 0.15 - AZ);
    k.box(coping, -1.0, top - 0.2, -1.6, 2 * AX + 1.0, top + 0.25, 0.35, '');
    medallion(k, AX, sy + 1.0, 0.55);
    const ink = { fg: 0x5a5248, bg: null, font: 'serif' as const };
    k.at(AX - 1.85, sy + 0.9, 0, 0, () => k.rotZ(0.14, () => k.sign({ text: 'BECKMAN', ...ink }, 0, 0, 2.3, 0.5)));
    k.at(AX + 1.85, sy + 0.9, 0, 0, () => k.rotZ(-0.14, () => k.sign({ text: 'INSTITUTE', ...ink }, 0, 0, 2.3, 0.5)));
  });
  k.on(N(C - AX, C + AX, z0), () => spandrel(k, stone, AX, 2 * AX, spring, RISE, top, TH - AZ));
  for (const e of [E(x1 - 0.12, TZ - AZ, TZ + AZ), W(x0 + 0.12, TZ - AZ, TZ + AZ)]) k.on(e, () => {
    spandrel(k, stone, AZ, 2 * AZ, spring, RISE, top, TH - 0.12 - AX);
    if (k.mid) { medallion(k, AZ, sy + 1.0, 0.5); k.box(coping, -0.8, top - 0.2, -1, 2 * AZ + 0.8, top + 0.2, 0.3, ''); }
  });
  k.solid(x0, sy - 0.5, z0, x1, SHAFT, z1 + SCR);
  if (k.mid) {
    k.cbox(M.lamp, C, ceil - 0.08, TZ, 1, 0.06, 1, 't');
    k.light([C, fl + 3.4, TZ + 1], 0xffd2a0, 1.5, 16);
    k.light([C, fl + 3, z1 + 4], 0xffd2a0, 1, 14);
  }

  for (const sg of [-1, 1]) {
    const bx = C + sg * (px + 0.1), bz = pz1 + 0.5, by = fl;
    k.cbox(stone, bx, -3, bz, 1.5, by + 4.0, 1.5);
    k.solid(bx - 0.75, -1, bz - 0.75, bx + 0.75, by + 1.9, bz + 0.75);
    if (k.mid) { k.cbox(granite, bx, by + 1.0, bz, 1.65, 0.14, 1.65, ''); k.ball(coping, bx, by + 1.6, bz, 0.5, 0.5, 0.5, 12); }
  }

  k.box(tbrick, x0, top, z0, x1, SHAFT, z1, 'bt');
  const glassTop = SHAFT - 1.0;
  for (const f of ['S', 'E', 'W', 'N'] as Side[]) {
    const e = s[f];
    teeth(k, e, true, top + 0.8, SHAFT - 0.6, 2.2, 1.2); teeth(k, e, false, top + 0.8, SHAFT - 0.6, 2.2, 1.2);
    if (f === 'N') bay(k, e, TH, 5.6, 0.8, 24, glassTop - 1, { lit: 0.8 });
    else bay(k, e, TH, f === 'S' ? 5.9 : 5.6, f === 'S' ? 1.3 : 1.1, top, glassTop - (f === 'S' ? 0 : 1), { lit: 0.8 });
  }
  k.band(band, r, SHAFT - 0.45, SHAFT, 0.12);

  let y = SHAFT, hw = TH - 0.45;
  for (let i = 0; i < 3; i++) {
    const q = rect(C - hw, TZ - hw, C + hw, TZ + hw), h = 1.1;
    k.prism(crown, q, y, y + h, coping);
    if (k.mid) k.prism(crownBand, offset(q, 0.08), y + h - 0.25, y + h + 0.04, coping);
    y += h; hw -= 0.55;
  }
  const pw = hw, ph = Math.max(2, APEX - y);
  k.hip(crownG, C - pw, TZ - pw, C + pw, TZ + pw, y + 0.04, ph, 0);
  if (k.mid) {
    const apex: V3 = [C, y + ph, TZ];
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.beam(wframe, [C + sx * pw, y, TZ + sz * pw], apex, 0.12);
    if (k.hi) for (const e of edgesOf(rect(C - pw, TZ - pw, C + pw, TZ + pw))) for (const t of [0.25, 0.5, 0.75]) {
      const [bx, bz] = e.at(e.len * t);
      k.beam(wframe, [bx, y, bz], apex, 0.07);
    }
    k.light([C, 16, z1 + 6], 0xffe0b8, 1.2, 22);
  }

  const b0 = C - LK, b1 = C + LK;
  k.box(tbrick, b0, ceil + 0.05, S1, b1, 24, z0, 'ns', seam);
  k.solid(b0, ceil, S1, b1, 24, z0);
  for (const e of [E(b1, S1, z0), W(b0, S1, z0)]) {
    k.curtain(e, ceil + 1.2, 23.2, { u0: 0.8, u1: e.len - 0.8, glass: curtainG, bay: 1.5, row: 1.6, lit: 0.7 });
    if (k.mid) for (let yy = ceil + 0.5; yy < 24; yy += 4.6) k.on(e, () => strip(k, 0, e.len, yy, 0.3));
  }
  if (k.hi) k.cbox(M.lamp, C, ceil - 0.08, (S1 + z0) / 2 - 1, 0.8, 0.06, 0.8, 't');
  const vz = S1 + 2.4, vw = 4.2;
  k.box({ ...glass, glow: 0.9 }, C - vw, -3, S1, C + vw, ceil, vz, 'bnt');
  k.box(coping, C - vw - 0.15, ceil - 0.1, S1, C + vw + 0.15, ceil + 0.45, vz + 0.4, 'n');
  k.solid(C - vw, -3, S1, C + vw, ceil, vz + 0.3);
  k.on(S(C - vw, C + vw, vz), () => {
    for (const sg of [-1, 1]) k.box(stone, sg < 0 ? 0 : 2 * vw - 1.6, -3, 0, sg < 0 ? 1.6 : 2 * vw, ceil, 0.3, 'bn');
  });
  k.on(S(C - vw, C + vw, vz + 0.25), () => spandrel(k, stone, vw, 2 * vw - 3.2, fl + 3.2, 0.7, ceil, 0.25));
  const door = (e: Edge, w: number) => {
    const d: Door = { edge: e, u: e.len / 2, main: true, done: false, at: e.mid, home: e };
    k.door(d, { w, h: 2.7, y: fl, trim: coping, leaf: M.bronze, lamps: false });
  };
  door(S(C - vw, C + vw, vz + 0.02), 3.6);
  if (k.mid) for (const e of [E(C + vw, S1, vz), W(C - vw, S1, vz)]) k.on(e, () => { k.panel(M.bronze, 1.15, fl, 1.25, ceil, 0.04); k.panel(M.bronze, 0, fl + 2.7, 2.4, fl + 2.8, 0.04); });
}

function barrel(k: Kit, x0: number, x1: number, z0: number, z1: number, y: number, h: number) {
  const n = k.pick(16, 10, 6), zc = (z0 + z1) / 2, hw = (z1 - z0) / 2;
  const arc = Array.from({ length: n + 1 }, (_, i): P2 => { const t = 1 - (2 * i) / n; return [zc + t * hw, y + h * (1 - t * t)]; });
  k.grid(roof, [arc.map(([z, yy]): V3 => [x1, yy, z]), arc.map(([z, yy]): V3 => [x0, yy, z])]);
  for (const [x, sg] of [[x0 + 0.3, -1], [x1 - 0.3, 1]]) {
    k.polyTo(brick, arc.map(([z, yy]): V3 => [x, yy, zc + ((z - zc) * (hw - 0.3)) / hw]), [sg, 0, 0]);
    if (k.mid) for (let i = 0; i < n; i++) {
      const [za, ya] = arc[i], [zb, yb] = arc[i + 1], xf = x + sg * 0.3;
      k.polyTo(band, [[xf, ya - 0.4, za], [xf, yb - 0.4, zb], [xf, yb + 0.05, zb], [xf, ya + 0.05, za]], [sg, 0, 0]);
      k.polyTo(band, [[xf, ya - 0.4, za], [xf, yb - 0.4, zb], [x, yb - 0.4, zb], [x, ya - 0.4, za]], [0, -1, 0]);
    }
  }
}


export default {
  key: 'beckman',
  name: 'Beckman Institute',
  ref: [-102.6, -947.1, 46.1, -873.8],
  match: /^(the )?((arnold o and mabel m|arnold and mabel|arnold o|arnold) )?beckman institute( for advanced science and technology)?$/,
  alias: ['beckman_institute', 'beckman_institute_for_advanced_science_and_technology'],
  height: 28,
  ownCollision: true,
  view: [0.1, 1],
  doors: [
    { at: [C + 2.7, -887.6], main: true }, { at: [X(-2), S1] }, { at: [X(1) + PH, -914.6] }, { at: [X(-2) - PH, -914.3] },
    { at: [X(2) + PH, -928.9] }, { at: [-8.1, N0] }, { at: [X(-2) - PH, -926.9] },
  ],
  doorStyle: { trim: band, leaf: M.darkFrame },
  build(k, s) {
    const CE = 24.8, CH = 3.7, WE = 19.9, WHt = 3.7, LE = 15.4, LH = 3.6, PE = 1.0, PG = 3.3, PJ = 0.7, LP = 4.6;
    const cw0 = X(-1) - PH, cw1 = X(1) + PH, ww0 = X(-3) - PH, lw0 = X(-2) - PH, lw1 = X(2) + PH;
    const nm = (N0 + N1) / 2, EB = -901.9, WB = -899.8;

    const fr = [-1, 0].map((i) => S(X(i) + PH, X(i + 1) - PH, S1));
    const west = [S(X(-3) + PH, X(-2) - PH, S1), S(X(-2) + PH, cw0, S1)];
    const westN = N(X(-3) + PH, X(-2) - PH, S0);
    const pS = (i: number) => S(X(i) - PH, X(i) + PH, S1 + PJ), pN = (i: number) => N(X(i) - PH, X(i) + PH, S0 - PJ);
    const [c0, c1, w0, w1, w0n] = [pS(-1), pS(1), pS(-3), pS(-2), pN(-3)];
    const fe = E(cw1, S0 - PJ, S1 + PJ), we = W(ww0, S0 - PJ, S1 + PJ);
    const linkE = E(cw1, N1, S0 - PJ), linkW = W(lw0, N1, S0 - PJ);
    const eSides = [N(cw1, cw1 + 3.6, EB - 3.2), S(cw1, cw1 + 3.6, EB + 3.2)];
    const wSides = [N(ww0 - 4, ww0, WB - 4), S(ww0 - 4, ww0, WB + 4), W(ww0 - 4, WB - 4, WB + 4)];
    const bow = 7.2;
    const labN = [-2, -1, 0, 1].map((i) => N(X(i) + (i === 0 ? bow / 2 : LP), X(i + 1) - (i === -1 ? bow / 2 : LP), N0));
    const LZ = N0 - 0.6, labP = [-2, -1, 1, 2].map((i) => N(X(i) - LP, X(i) + LP, LZ));
    const spineN = N(C - LP, C + LP, N0);
    const labS = S(cw1, lw1, N1), labE = E(lw1, N0, N1), labW = W(lw0, N0, N1);

    const walls: Wall[] = [...fr, ...west, westN, c0, c1, w0, w1, w0n, linkW, ...eSides, ...wSides, ...labN, ...labP, labS, labE, labW].map((e) => ({ e }));
    const span = (e: Edge, z: number, h: number): [number, number] => { const u = e.u(e.a[0], z); return [u - h, u + h]; };
    walls.push({ e: linkE, style: 'recess' }, { e: fe, block: [span(fe, EB, 3.2)] }, { e: we, block: [span(we, WB, 4)] });
    for (const d of s.doors) if (Math.abs(d.at[0] - C) < 10 && d.at[1] > S1 - 2) d.done = true;
    snapDoors(s, walls);

    mass(k, cw0 + 0.1, S0, cw1 - 0.1, S1, CE);
    gable(k, cw0 + 1, S0, cw1 - 1, S1, CE, CH, 'x');
    for (const e of fr) punched(k, e, 0, 5, CE, 5);
    for (const i of [-1, 0]) punched(k, N(X(i) + PH, X(i + 1) - PH, S0), 4, 5, CE, 5);
    const mid = S(C - PH, C + PH, S1);
    bands(k, mid, 1, 5, CE);
    if (k.mid) k.on(mid, () => { for (let f = 1; f < 5; f++) { win(k, 1.6, sill(f)); win(k, mid.len - 1.6, sill(f)); } });
    [-1, 1].forEach((i, j) => {
      mass(k, X(i) - PH, S0 - PJ, X(i) + PH, S1 + PJ, CE + PE);
      gable(k, X(i) - PH, S0 - PJ, X(i) + PH, S1 + PJ, CE + PE, PG, 'z');
      const e = [c0, c1][j];
      front(k, e, CE + PE, PG, 5);
      bands(k, pN(i), 4, 5, CE + PE); gableEnd(k, pN(i), CE + PE, PG);
      bay(k, e, PH, 6.0, 1.3, 5.0, CE + PE - 1.9, { step: true });
      if (k.lo) farGrid(k, e, 0, 1, 2); else groundRow(k, e, 2, 2.2);
    });
    const feTop = CE + PE;
    bands(k, fe, 0, 5, feTop); bands(k, W(cw0, S0 - PJ, S1 + PJ), 4, 5, feTop);
    bay(k, fe, fe.u(cw1, EB), 6.4, 3.6, 1.0, 23.6, { square: true });
    if (k.mid) k.on(fe, () => {
      for (const z of [S0 + 1.5, S1 - 2.5]) for (let f = 1; f < 5; f++) win(k, fe.u(cw1, z), sill(f));
    });

    mass(k, ww0 + 0.1, S0, cw0, S1, WE);
    gable(k, ww0 + 1, S0, cw0, S1, WE, WHt, 'x');
    for (const e of west) punched(k, e, 0, 4, WE);
    ribbon(k, westN, 0, 4, WE);
    ribbon(k, N(X(-2) + PH, cw0, S0), 3, 4, WE);
    const ribbons = (e: Edge, f0: number, f1: number, m = 2.2) => { for (let f = f0; f < f1; f++) ribbonAt(k, e, m, e.len - m, f); };
    [-3, -2].forEach((i, j) => {
      const z0 = i === -3 ? S0 - PJ : S0 - 0.05;
      mass(k, X(i) - PH, z0, X(i) + PH, S1 + PJ, WE + PE);
      gable(k, X(i) - PH, z0, X(i) + PH, S1 + PJ, WE + PE, PG, 'z');
      for (const e of j ? [w1] : [w0, w0n]) {
        front(k, e, WE + PE, PG, 4);
        ribbons(e, 1, 4);
        if (k.lo) farGrid(k, e, 0, 1, 3); else groundRow(k, e, 3, 1.4);
      }
    });
    bands(k, we, 0, 4, WE + PE);
    bay(k, we, we.u(ww0, WB), 8, 4, 1.0, 19.6, { square: true });

    mass(k, lw0, N0, lw1, N1, LE);
    barrel(k, lw0 - 0.3, lw1 + 0.3, N0 - 0.3, N1 + 0.3, LE, LH);
    for (const e of [...labN, labS]) ribbon(k, e, 0, 3, LE);
    [-2, -1, 1, 2].forEach((i, j) => {
      const e = labP[j], inner = Math.abs(i) === 1, top = inner ? 16.4 : 16.6, h = inner ? 3.3 : 3.0;
      const back = inner ? nm : i === -2 ? N1 : -930;
      mass(k, X(i) - LP, LZ, X(i) + LP, back, top);
      gable(k, X(i) - LP, LZ, X(i) + LP, back, top, h, 'z');
      front(k, e, top, h, 3);
      if (inner) bay(k, e, LP, 5.2, 1.5, 5.8, top - 0.9, { step: true });
      else ribbons(e, 1, 3, 1.8);
      if (i === 2) gableEnd(k, S(X(i) - LP, X(i) + LP, back), top, h, false);
      if (k.lo) farGrid(k, e, 0, 1, 2); else groundRow(k, e, 2, 1.6);
    });
    for (const e of [labE, labW]) {
      punched(k, e, 0, 3, LE, 7);
      k.on(e, () => { halfDisc(k, band, e.len / 2, LE + 0.2, 2.1, 0.05); halfDisc(k, curtainG, e.len / 2, LE + 0.2, 1.9, 0.1); });
    }

    const ST = CE + 1.6;
    k.box(brick, C - LP, -3, N0, C + LP, LE, S1 - 0.2, 'bnt');
    k.box(brick, C - LP, LE, N0, C + LP, ST, S1 - 0.2, 'bt');
    k.solid(C - LP, -3, N0, C + LP, ST, S0);
    gable(k, C - LP, N0, C + LP, nm + 2, ST, 2.4, 'z');
    gable(k, C - LP, -917, C + LP, S1 - 0.2, ST, 2.2, 'z');
    gableEnd(k, S(C - LP, C + LP, S1 - 0.2), ST, 2.2, false);
    gableEnd(k, S(C - LP, C + LP, nm + 2), ST, 2.4, false);
    gableEnd(k, N(C - LP, C + LP, -917), ST, 2.2, false);
    k.box(brick, C - LP - 0.1, ST - 1, nm + 2, C + LP + 0.1, 28.2, -917, 'b', M.membrane);
    k.parapet(band, rect(C - LP - 0.1, nm + 2, C + LP + 0.1, -917), 28.2, 0.6);
    k.hvac(C - 1.8, 28.2, -926, 2.6, 4, 1.2); k.hvac(C + 1.8, 28.2, -922, 2.6, 4, 1.2);
    stack(k, C, N0 + 3, 26, 32);
    bands(k, spineN, 3, 5, ST);
    gableEnd(k, spineN, ST, 2.4);
    bay(k, spineN, LP, bow, 3.4, 0.8, 24, { bow: true, lit: 0.6 });
    for (const e of [E(C + LP, N0, S0), W(C - LP, N0, S0)]) punched(k, e, 4, 5, ST);

    const RT = 21.4;
    for (const i of [-1, 1]) {
      const a = X(i) - PH + (i > 0 ? 0.6 : 0.3), b = X(i) + PH - (i > 0 ? 0 : 0.6);
      mass(k, a, -929, b, S0 - PJ, RT);
      gable(k, a, -929, b, S0, RT, 2.3, 'z');
      gableEnd(k, N(a, b, -929), RT, 2.3, false);
      stack(k, X(i), -926.8, 20, 29);
    }
    k.curtain(linkE, 4.8, RT - 1.2, { u0: 0.8, u1: linkE.len - 0.8, glass: curtainG, bay: 1.5, row: 1.6, lit: 0.7, frame });
    k.on(linkE, () => {
      k.relief(band, 0, RT - 0.6, linkE.len, RT, 0.15);
      for (const [a, b] of runs(linkE, 0.8, linkE.len, 2.6)) for (let u = a + 0.9; u < b - 0.7; u += 2.2) if (k.mid) win(k, u, sill(0));
    });
    mass(k, lw0, N1, lw0 + 2 * PH, S0, 16.6);
    gable(k, lw0, N1, lw0 + 2 * PH, S0, 16.6, 3.0, 'z');
    ribbon(k, linkW, 0, 3, 16.6);
    skylight(k, C - MOD + PH - 0.6, C - LP, 18.4, 2.8);
    skylight(k, C + LP, X(1) - PH + 0.6, 18.4, 2.8);
    skylight(k, lw0 + 2 * PH, cw0 + 0.3, 14.2, 2.0);

    tower(k);
    for (const w of walls) for (const d of w.e.doors) doorway(k, w, d);
  },
} satisfies Model;
