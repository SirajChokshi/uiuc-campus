import type { XZ } from '../../../core/data.ts';
import { Edge, edgesOf, mat, mix, rect, shade, sides, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';
import { bays, block, masses, membrane, type Mass, type Span } from './_util.ts';

const brick = mat('brick', 0x6e4a3e);
const stone = mat('concrete', 0xaea698, { r: 0.8 });
const copingStone = mat('concrete', 0xbbb3a6, { r: 0.7 });
const cap = mat('plain', 0x5d5a58, { r: 0.5, m: 0.3 });
const soffit = mat('plain', 0xd9d7d0);
const alu = mat('plain', 0xb3b8bb, { r: 0.35, m: 0.45 });
const silver = mat('plain', 0xa9afb3, { r: 0.3, m: 0.6 });
const aluDark = mat('plain', 0x9da3a6, { r: 0.42, m: 0.35 });
const frost = mat('glass', 0x8c9a9a, { r: 0.2, m: 0.4, glow: 0.16 });
const frostLo = mat('glass', 0x7d8c8e, { r: 0.18, m: 0.42, glow: 0.15 });
const clear = mat('glass', 0x56707a, { m: 0.45, r: 0.12 });
const glass = mat('glass', 0x3f505a, { m: 0.45, r: 0.12 });
const roof = membrane(0xd2d1ce);
const gravel = membrane(0x9c9b98);
const pale = mat('glass', 0x8fa3a6, { r: 0.22, m: 0.35, glow: 0.28 });
const screen = mat('plain', 0x3a3d40, { r: 0.5, m: 0.4 });
const conc = mat('concrete', 0xb3afa6);
const lamp = mat('plain', 0xfff0d0, { glow: 3 });
const joint = mat('plain', 0x958d80, { r: 0.95 });
const white = mat('glass', 0xb9c0c1, { r: 0.3, m: 0.3 });
const steel = mat('plain', 0xb4b7b9, { r: 0.3, m: 0.7 });

type R4 = [number, number, number, number];
const SKIN = 0.16;

let holes: R4[] | null = null;
let deep = SKIN;

const hash = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

function flat(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, z: number) {
  k.panel(m, x0, y0, x1, y1, z, [[x0 / 8, y0 / 8], [x1 / 8, y0 / 8], [x1 / 8, y1 / 8], [x0 / 8, y1 / 8]]);
}
const lit = (g: Mat, glow: number, v = 1): Mat => ({ ...g, c: shade(g.c, v), glow });

function skin(k: Kit, m: Mat, u0: number, y0: number, u1: number, y1: number, hs: R4[], d = SKIN, z0 = 0, ends = true) {
  const cut = hs.map(([a, b, c, e]): R4 => [Math.max(a, u0), Math.max(b, y0), Math.min(c, u1), Math.min(e, y1)]).filter((h) => h[2] - h[0] > 0.01 && h[3] - h[1] > 0.01);
  const xs = [...new Set([u0, u1, ...cut.flatMap((h) => [h[0], h[2]])])].sort((a, b) => a - b);
  const z = z0 + d;
  const face = (a: number, b: number, c: number, e: number) => {
    if (e - b < 0.01) return;
    if (b < 1 && e > 4) { k.panel(m, a, b, c, 3, z); k.panel(m, a, 3, c, e, z); } else k.panel(m, a, b, c, e, z);
  };
  let run: P2[] | null = null, from = u0;
  for (let i = 0; i <= xs.length - 1; i++) {
    let segs: P2[] | null = null;
    if (i < xs.length - 1) {
      const mid = (xs[i] + xs[i + 1]) / 2;
      segs = [];
      let y = y0;
      for (const h of cut.filter((q) => q[0] < mid && q[2] > mid).sort((p, q) => p[1] - q[1])) { if (h[1] > y) segs.push([y, h[1]]); y = Math.max(y, h[3]); }
      if (y < y1) segs.push([y, y1]);
    }
    if (run && segs && run.length === segs.length && run.every((s, j) => s[0] === segs![j][0] && s[1] === segs![j][1])) continue;
    if (run) for (const [b, e] of run) face(from, b, xs[i], e);
    run = segs; from = xs[i];
  }
  const rev = tint(m, d > SKIN ? 0.85 : 0.92);
  for (const [a, b, c, e] of cut) {
    if (a > u0) k.quad(rev, [a, b, z], [a, b, z0], [a, e, z0], [a, e, z]);
    if (c < u1) k.quad(rev, [c, b, z0], [c, b, z], [c, e, z], [c, e, z0]);
    if (b > y0) k.quad(rev, [a, b, z], [c, b, z], [c, b, z0], [a, b, z0]);
    if (e < y1) k.quad(tint(m, 1.15), [a, e, z0], [c, e, z0], [c, e, z], [a, e, z]);
  }
  if (ends) {
    k.quad(m, [u0, y0, z0], [u0, y0, z], [u0, y1, z], [u0, y1, z0]);
    k.quad(m, [u1, y0, z], [u1, y0, z0], [u1, y1, z0], [u1, y1, z]);
  }
  let a = u0;
  for (const [b, , c] of [...cut.filter((h) => h[3] >= y1).sort((p, q) => p[0] - q[0]), [u1, 0, u1, 0]]) {
    if (b - a > 0.01)    k.quad(d > SKIN ? cap : m, [a, y1, z], [b, y1, z], [b, y1, z0], [a, y1, z0]);
    a = Math.max(a, c);
  }
}

function wallOn(k: Kit, e: Edge, m: Mat, y0: number, y1: number, fn: () => void, u0 = 0, u1 = e.len, d = SKIN) {
  k.on(e, () => {
    holes = []; deep = d;
    fn();
    const hs = holes; holes = null; deep = SKIN;
    if ((k.hi || (k.mid && d > SKIN)) && hs.length) skin(k, m, u0 - d, y0, u1 + d, y1, hs, d);
  });
}
const open = (x0: number, y0: number, x1: number, y1: number) => { holes?.push([x0, y0, x1, y1]); };

function mull(k: Kit, x: number, y0: number, y1: number, z: number, t = 0.07, d = 0.08, m = alu) {
  if (k.hi) k.box(m, x - t / 2, y0, z, x + t / 2, y1, z + d, 'ntb'); else if (k.mid) k.panel(m, x - t * 0.9, y0, x + t * 0.9, y1, z + 0.08);
}
function bar(k: Kit, m: Mat, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'new') {
  const b = k.buf, i0 = b.count, o = k.world([0, 0, 0]), p = k.world([0, 0, 1]);
  k.box(m, x0, y0, z0, x1, y1, z1, skip);
  const nx = p[0] - o[0], nz = p[2] - o[2];
  for (let i = i0 * 3; i < b.nor.length; i += 3) {
    const ny = b.nor[i + 1];
    if (Math.abs(ny) < 0.5) continue;
    b.nor[i] = nx; b.nor[i + 1] = 0; b.nor[i + 2] = nz;
    if (ny < 0) for (let c = 0; c < 3; c++) b.col[i + c] /= 0.8;
  }
}
function tran(k: Kit, x0: number, x1: number, y: number, z: number, t = 0.07, d = 0.06, m = alu) {
  if (k.hi) bar(k, m, x0, y - t / 2, z, x1, y + t / 2, z + d); else if (k.mid) k.panel(m, x0, y - t * 0.9, x1, y + t * 0.9, z + 0.1);
}

interface Grid { g?: Mat; bay?: number; rows: number[]; z?: number; glow?: number; frit?: (row: number) => Mat | null; t?: number; d?: number; seed?: number; even?: boolean;
    xs?: number[];
    doors?: number[];
    flush?: boolean;
    fr?: Mat }
function grid(k: Kit, x0: number, x1: number, o: Grid) {
  const ys = o.rows, y0 = ys[0], y1 = ys[ys.length - 1], z = o.z ?? 0.04, g = o.g ?? clear, glow = o.glow ?? 0.9;
  const n0 = Math.max(1, Math.round((x1 - x0) / (o.bay ?? 1.4))), xs = o.xs ?? Array.from({ length: n0 + 1 }, (_, i) => x0 + ((x1 - x0) * i) / n0);
  const n = xs.length - 1, r = ys.length - 1, seed = o.seed ?? x0 * 0.37 + y0, door = (i: number) => !!o.doors?.includes(i);
  open(x0, y0, x1, y1);
  if (k.lo) { k.panel(lit(g, glow * 0.35, 1.05), x0, y0, x1, y1, z + 0.06); return; }
  for (let j = 0; j < r; j++) {
    const f = o.frit?.(j) ?? null;
    if (!k.hi) {
      if (f) flat(k, f, x0, ys[j], x1, ys[j + 1], z);
      else flat(k, lit(g, glow * 0.3, 1.04), x0, ys[j], x1, ys[j + 1], z);
      continue;
    }
    for (let i = 0; i < n; i++) {
      const a = xs[i], w = xs[i + 1] - a, q = o.frit?.(j) ?? null, h = hash(seed + i, j);
      if (q) flat(k, tint(q, 0.97 + h * 0.06), a, ys[j], a + w, ys[j + 1], z);
      else if (o.even) flat(k, lit(g, glow * 0.13, 1.0 + j * 0.03 + h * 0.04), a, ys[j], a + w, ys[j + 1], z);
      else k.panel(lit(g, glow, 0.95 + h * 0.1), a, ys[j], a + w, ys[j + 1], z);
    }
  }
  const t = o.t ?? 0.06, d = o.d ?? 0.09, fr = o.fr ?? alu;
  if (o.flush && k.hi) {
    const f = z + d, ms = xs.map((x) => Math.min(x1 - t / 2, Math.max(x0 + t / 2, x)));
    for (const x of ms) k.box(fr, x - t / 2, y0, z, x + t / 2, y1, f, 'ntb');
    for (let i = 0; i < n; i++) {
      const a = ms[i] + t / 2, b = ms[i + 1] - t / 2;
      for (let j = 0; j <= r; j++) {
        if (j === 0 && door(i)) continue;
        const y = Math.min(y1 - t / 2, Math.max(y0 + t / 2, ys[j]));
        bar(k, fr, a, y - t / 2, z, b, y + t / 2, f);
      }
      if (door(i)) leaves(k, a, b, y0, ys[1] - t / 2, z, d);
    }
    return;
  }
  for (let i = 0; i <= n; i++) mull(k, Math.min(x1 - t / 2, Math.max(x0 + t / 2, xs[i])), y0, y1, z, t, d, fr);
  for (let j = 0; j <= r; j++) {
    const y = Math.min(y1 - t / 2, Math.max(y0 + t / 2, ys[j]));
    if (j === 0 && o.doors) { for (let i = 0; i < n; i++) if (!door(i)) tran(k, xs[i], xs[i + 1], y, z, t, d * 0.7, fr); }
    else tran(k, x0, x1, y, z, t, d * 0.7, fr);
  }
  for (const i of o.doors ?? []) leaves(k, xs[i] + t / 2, xs[i + 1] - t / 2, y0, ys[1] - t / 2, z);
}

function around(x0: number, x1: number, a: number, b: number, bay = 1.5) {
  const run = (p: number, q: number) => { const n = Math.max(1, Math.round((q - p) / bay)); return Array.from({ length: n }, (_, i) => p + ((q - p) * i) / n); };
  return { xs: [...run(x0, a), a, ...run(b, x1), x1], i: run(x0, a).length };
}

function tall(k: Kit, u: number, w: number, y0: number, y1: number, kind = 0, z = 0.04) {
  const h = y1 - y0, a = y1 - Math.min(1.2, h * 0.3), b = y0 + h * 0.42;
  const pat = [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 0, 0]][kind % 4];
  const rows = [y0, b, a, y1];
  grid(k, u - w / 2, u + w / 2, { rows, z, bay: 1.7, frit: (j) => (pat[2 - j] ? pale : null), seed: u });
  if (k.hi && !holes) k.box(aluDark, u - w / 2 - 0.03, y0 - 0.05, z - 0.04, u + w / 2 + 0.03, y0, z + 0.1, 'n');
  else if (k.hi) bar(k, aluDark, u - w / 2, y0, z, u + w / 2, y0 + 0.05, z + deep + 0.03, 'newb');
}

function eastSlot(k: Kit, u: number, w: number, y0: number, y1: number) {
  const v = hash(u, 3), rows = [y0, y0 + 1.0 + v * 0.6, (y0 + y1) / 2, y1 - 1.0 - (1 - v) * 0.5, y1];
  open(u - w / 2, y0, u + w / 2, y1);
  rows[4] = y1 - 0.14;
  grid(k, u - w / 2, u + w / 2, { rows, bay: w / 2, t: 0.1, d: 0.1, frit: (j) => (j === 0 || j === 3 ? white : null), seed: u });
  if (k.hi) bar(k, aluDark, u - w / 2, y0, 0.04, u + w / 2, y0 + 0.06, deep + 0.04, 'newb');
  if (k.mid) k.box(cap, u - w / 2, y1 - 0.14, 0, u + w / 2, y1 + 0.12, 0.24, 'nb');
}

function low(k: Kit, u: number, w: number, y1: number, y0 = 0.1, z = 0.04) {
  grid(k, u - w / 2, u + w / 2, { rows: [y0, y1 - Math.min(0.9, (y1 - y0) * 0.25), y1], z, g: glass, bay: 1.3, frit: (j) => (j === 1 ? pale : null) });
}

function leaves(k: Kit, x0: number, x1: number, y0: number, y1: number, z: number, d = 0.05) {
  const cx = (x0 + x1) / 2, s = 0.06;
  if (!k.hi) { k.panel(alu, cx - 0.06, y0, cx + 0.06, y1, z + 0.03); k.panel(alu, x0, y0, x1, y0 + 0.22, z + 0.03); return; }
  for (const [a, b] of [[x0, cx], [cx, x1]]) {
    k.box(alu, a, y0, z, a + s, y1, z + d, 'ntb');
    k.box(alu, b - s, y0, z, b, y1, z + d, 'ntb');
    k.box(alu, a + s, y1 - 0.08, z, b - s, y1, z + d, 'newt');
    k.box(alu, a + s, y0, z, b - s, y0 + 0.22, z + d, 'newb');
  }
  for (const q of [-1, 1]) {
    const x = cx + q * 0.14;
    k.cyl(steel, x, y0 + 0.8, z + d + 0.065, 0.016, 0.6, 6);
    for (const yy of [0.88, 1.3]) k.box(steel, x - 0.01, y0 + yy, z + 0.02, x + 0.01, y0 + yy + 0.02, z + d + 0.05, 'ns');
  }
}

function service(k: Kit, cx: number, y: number, w: number, leaf: Mat, h = 2.2) {
  open(cx - w / 2 - 0.06, y - 3, cx + w / 2 + 0.06, y + h + 0.06);
  k.panel(leaf, cx - w / 2, y - 0.6, cx + w / 2, y + h, 0.05);
  if (k.lo) return;
  for (const x of [cx - w / 2 - 0.03, cx + w / 2 + 0.03]) k.relief(tint(leaf, 0.8), x - 0.04, y - 0.5, x + 0.04, y + h, 0.1);
  k.relief(tint(leaf, 0.8), cx - w / 2 - 0.07, y + h, cx + w / 2 + 0.07, y + h + 0.07, 0.1);
  if (k.hi) {
    if (w > 1.4) k.panel(tint(leaf, 0.6), cx - 0.012, y, cx + 0.012, y + h, 0.06);
    k.box(steel, cx + (w > 1.4 ? 0.1 : w / 2 - 0.2), y + 1, 0.05, cx + (w > 1.4 ? 0.24 : w / 2 - 0.06), y + 1.04, 0.12, 'n');
    k.relief(screen, cx - 0.14, y + h + 0.4, cx + 0.14, y + h + 0.58, 0.14, SKIN);
    k.box(lamp, cx - 0.11, y + h + 0.38, SKIN + 0.02, cx + 0.11, y + h + 0.4, SKIN + 0.12, 't');
  }
}

function downlights(k: Kit, pts: XZ[], y: number) {
  if (k.lo) return;
  for (const [x, z] of pts) k.box(lamp, x - 0.09, y - 0.025, z - 0.09, x + 0.09, y, z + 0.09, k.hi ? 't' : 'tnsew');
}

function canopy(k: Kit, x0: number, x1: number, y: number, d: number, t = 0.28) {
  k.box(alu, x0, y, 0, x1, y + t, d, 'nb', aluDark);
  k.quad(soffit, [x0, y, 0], [x1, y, 0], [x1, y, d], [x0, y, d]);
  if (k.hi) {
    for (const x of bays(x0, x1, Math.max(2, Math.round((x1 - x0) / 2.4)))) k.box(lamp, x - 0.09, y - 0.025, d * 0.55 - 0.09, x + 0.09, y, d * 0.55 + 0.09, 't');
  }
}

function shadeFin(k: Kit, x0: number, x1: number, y: number, d = 1.4, z = 0.05) {
  if (k.lo) { k.box(alu, x0, y, z, x1, y + 0.12, z + d, 'n'); return; }
  k.box(alu, x0, y - 0.04, z + d - 0.06, x1, y + 0.2, z + d, '');
  const n = k.hi ? 6 : 4, p = (d - 0.3) / n;
  for (let i = 0; i < n; i++) {
    const q = z + 0.25 + p * (i + 0.5), h = p * 0.3;
    k.quad2(alu, [x0, y - 0.06, q + h], [x1, y - 0.06, q + h], [x1, y + 0.18, q - h], [x0, y + 0.18, q - h]);
  }
  const m = Math.max(1, Math.round((x1 - x0) / (k.hi ? 2.8 : 5)));
  for (let i = 0; i <= m; i++) {
    const x = x0 + 0.05 + ((x1 - x0 - 0.1) * i) / m;
    k.box(aluDark, x - 0.04, y - 0.16, z, x + 0.04, y - 0.06, z + d - 0.05, 'ns');
    k.beam(aluDark, [x, y + 1.0, z], [x, y + 0.1, z + d - 0.1], k.hi ? 0.04 : 0.07);
    if (k.hi) k.box(aluDark, x - 0.08, y - 0.4, z, x + 0.08, y, z + 0.12, 'n');
  }
}

function pier(k: Kit, x0: number, x1: number, y0: number, y1: number, d: number) {
  if (!k.hi) { k.box(brick, x0, y0, 0, x1, y1, d, y0 < 0 ? 'nb' : 'n', cap); return; }
  k.box(brick, x0, y0, 0, x1, y1 - 0.1, d, y0 < 0 ? 'nbt' : 'nt');
  k.box(cap, x0 - 0.03, y1 - 0.14, 0, x1 + 0.03, y1 + 0.02, d + 0.03, 'n');
}

function upper(k: Kit, u0: number, u1: number, y0: number, y1: number) {
  grid(k, u0, u1, { rows: [y0 + 0.3, y0 + 1.3, y1 - 1.5, y1 - 0.2], z: 0.08, bay: 1.35, d: 0.14, frit: (j) => (j === 2 ? pale : null) });
  open(u0, y0 - 0.1, u1, y1 + 1);
  k.relief(alu, u0, y0 - 0.1, u1, y0 + 0.3, 0.3);
  k.relief(alu, u0, y1 - 0.2, u1, y1 + 0.08, 0.28);
}

function tiled(us: number[], vs: number[], g: number, put: (a: number, b: number, c: number, d: number, i: number, j: number) => void) {
  for (let j = 0; j + 1 < vs.length; j++) {
    const b = vs[j] + (j ? g : 0), d = vs[j + 1] - (j + 2 < vs.length ? g : 0);
    if (j) put(us[0], vs[j] - g, us[us.length - 1], vs[j] + g, -1, -1);
    for (let i = 0; i + 1 < us.length; i++) {
      if (i) put(us[i] - g, b, us[i] + g, d, -1, -1);
      put(us[i] + (i ? g : 0), b, us[i + 1] - (i + 2 < us.length ? g : 0), d, i, j);
    }
  }
}

function honed(k: Kit, m: Mat, a: number, b: number, c: number, d: number, z: number, h: number) {
  const s = 0.16, u = 0.04 + (h * 0.37 % 1) * Math.max(0, 0.42 - (c - a) * s), v = 0.04 + (h * 0.71 % 1) * Math.max(0, 0.42 - (d - b) * s);
  const U = u + Math.min(0.42, (c - a) * s), V = v + Math.min(0.42, (d - b) * s);
  k.panel(m, a, b, c, d, z, [[u, v], [U, v], [U, V], [u, V]]);
}

function panels(k: Kit, u0: number, u1: number, y0: number, y1: number, z = 0, cope = true) {
  if (cope && k.mid) bar(k, copingStone, u0 - 0.04, y1 - 0.16, z - 0.3, u1 + 0.04, y1 + 0.05, z + 0.07, k.hi ? 'n' : 'nb');
  if (!k.hi) return;
  if (cope) y1 -= 0.16;
  const hs = holes ?? [];
  const n = Math.max(1, Math.round((u1 - u0) / 1.5)), m = Math.max(1, Math.round((y1 - y0) / 0.9));
  const minus = (r: R4, q: R4): R4[] => {
    if (q[0] >= r[2] || q[2] <= r[0] || q[1] >= r[3] || q[3] <= r[1]) return [r];
    const a = Math.max(r[0], q[0]), c = Math.min(r[2], q[2]), out: R4[] = [[r[0], r[1], a, r[3]], [c, r[1], r[2], r[3]], [a, r[1], c, q[1]], [a, q[3], c, r[3]]];
    return out.filter((o) => o[2] - o[0] > 0.01 && o[3] - o[1] > 0.01);
  };
  const cut = (r: R4) => hs.reduce((rs, q) => rs.flatMap((o) => minus(o, q)), [r]);
  for (const [p, q, r, s] of cut([u0, y0, u1, y1])) k.panel(joint, p, q, r, s, z + 0.02);
  const W = (u1 - u0) / n, H = (y1 - y0) / m, g = 0.01;
  for (let j = 0; j < m; j++) for (let i = 0; i <= n; i++) {
    const off = j % 2 ? W / 2 : 0, a = Math.max(u0, u0 + i * W - off), c = Math.min(u1, u0 + (i + 1) * W - off);
    if (c - a < 0.05) continue;
    const b = y0 + j * H, h = hash(i + u1, j + u0);
    const t: Mat = { ...stone, c: shade(mix(stone.c, h > 0.5 ? 0x9f9c95 : 0xb8aa96, hash(j, i) * 0.5), (j ? 0.94 : 0.88) + h * 0.1) };
    for (const [p, q, r, s] of cut([a + g, b + g, c - g, b + H - g])) honed(k, t, p, q, r, s, z + 0.025, h);
  }
}

function plinth(k: Kit, e: Edge, u0: number, u1: number, z = SKIN + 0.01) {
  if (!k.hi) return;
  const n = Math.max(1, Math.round((u1 - u0) / 4));
  for (let i = 0; i < n; i++) {
    const a = u0 + ((u1 - u0) * i) / n, b = u0 + ((u1 - u0) * (i + 1)) / n;
    const ga = k.groundAt(...e.at(a, 0.6)) + 0.3, gb = k.groundAt(...e.at(b, 0.6)) + 0.3;
    k.quad(conc, [a, -3, z], [b, -3, z], [b, gb, z], [a, ga, z]);
  }
}

function westFront(k: Kit, e: Edge, top: number, end: number) {
  const y = 4.9, g = 0.35;
  wallOn(k, e, brick, -3, top, () => {
    upper(k, 0, 11.6, y, top);
    upper(k, 31, end - 0.8, y, top);
    for (const u of [3.6, 7.2, 9.6]) pier(k, u - 0.3, u + 0.3, y, top + 0.1, 1.0);
    for (const u of [3.6, 8.8, 10.9]) low(k, u, 1, y - 0.2, g);
    open(11.6, -3, 22.4, top);
    open(22.4, -3, 31.2, 5.5);
    bays(22.4, 31, 4).forEach((u, i) => { tall(k, u - 0.4, 1.3, y + 0.8, top - 0.2, i); pier(k, u + 0.3, u + 1.0, y + 0.7, top + 0.15, 1.0); });
    for (const u of [36.3, end - 0.4]) { pier(k, u - 0.4, u + 0.4, -3, top + 0.15, 1.2); k.solid(u - 0.4, -3, 0, u + 0.4, top, 1.2); }
    for (const u of [34, 39.5]) if (u < end - 1) low(k, u, 1, y - 0.2, g);
    low(k, end + 5, 0.9, Y0, 0.5);
  });
  k.on(e, () => {
    const hs: R4[] = [];
    holes = hs;
    tall(k, 16.4, 1.3, y + 0.6, top - 0.1, 1, 0.36);
    for (const u of bays(13.6, 22, 4)) low(k, u, 1.55, y - 0.2, g, 0.36);
    holes = null;
    if (k.hi) { k.panel(brick, 11.6, -3, 22.4, top + 0.15, 0.32); skin(k, brick, 11.6, -3, 22.4, top + 0.15, hs, 0.18, 0.32); k.quad(brick, [11.6, -3, 0], [11.6, -3, 0.32], [11.6, top + 0.15, 0.32], [11.6, top + 0.15, 0]); k.quad(brick, [22.4, -3, 0.32], [22.4, -3, 0], [22.4, top + 0.15, 0], [22.4, top + 0.15, 0.32]); k.box(cap, 11.57, top + 0.02, 0, 22.43, top + 0.18, 0.53, 'n'); }
    else k.box(brick, 11.6, -3, 0, 22.4, top + 0.15, 0.32, 'nb', cap);
    k.solid(11.6, -3, 0, 22.4, top, 0.45);
  });
  const room: XZ[] = [e.at(21.6, -0.2), e.at(21.6, 2.4), e.at(23.2, 3.2), e.at(30.6, 3.2), e.at(32, -0.2)];
  k.prism(stone, room, -3, 5.7, gravel);
  k.solidPrism(room, -3, 5.6);
  const faces = edgesOf(room).filter((f) => f.side !== 'E'), main = faces.reduce((a, b) => (b.len > a.len ? b : a));
  for (const f of faces) k.on(f, () => {
    holes = [];
    if (f === main) low(k, 1.7, 1.6, 4.9, g + 0.3, 0.06);
    panels(k, 0, f.len, g - 0.3, 5.7);
    holes = null;
  });
}

function northFront(k: Kit, e: Edge, top: number) {
  const y = 4.9, at = (x: number) => e.u(x, -449.2), gy = (u: number) => k.groundAt(...e.at(u, 0.8));
  wallOn(k, e, brick, -3, top, () => {
    upper(k, 0.3, e.len, y, top);
    const du = at(-1598), dy = gy(du);
    open(du - 1.1, dy + 0.5, du + 1.1, dy + 2.3);
    k.panel(aluDark, du - 1.1, dy + 0.5, du + 1.1, dy + 2.3, 0.04);
    if (k.mid) {
      for (const s of [-0.5, 0.5]) { k.relief(steel, du + s - 0.36, dy + 0.85, du + s + 0.36, dy + 1.55, 0.12, 0.04); k.panel(screen, du + s - 0.26, dy + 1.3, du + s + 0.26, dy + 1.4, 0.17); }
      k.panel(lit(glass, 1.2), du - 0.95, dy + 1.75, du + 0.95, dy + 2.2, 0.06);
    }
    k.light([du + 2, dy + 2.4, 1.5], 0xffe2b8, 0.8, 12);
    low(k, 16, 1.0, y - 0.6, gy(16) + 0.5);
    low(k, 23, 3.4, y - 0.2, gy(23) + 0.3);
    for (const u of [e.len - 9, e.len - 4.5]) low(k, u, 1, y - 0.2, gy(u) + 0.3);
  });
  k.on(e, () => plinth(k, e, 0, e.len));
}

const Y0 = 4.8, WEST_END = 41.6;
const BAY = -1592.5, LOBBY = -1585.5, FIN = -1577.8, FRONT = -396.4, BACK = -400.8, DOOR = -1581.4, SOFFIT = 8.2;
const OVER_BOX = [[-1613.2, 1.2], [-1610.4, 1.3], [-1607.2, 1.7], [-1604.3, 1.3], [-1600.9, 1.2], [-1597.8, 1.6], [-1594.6, 1.4], [-1589.6, 1.2]];
const DEEP = 1.0;
const DECK = 0.539, HEAD = 3.5, TX0 = -1614.2, TX1 = -1576.9, TZ = -391.6;

function coping(k: Kit, q: Span, m: Mat) {
  if (k.lo) return;
  const hi = q.m.hi, o = k.hi ? SKIN + 0.05 : 0.08;
  k.on(q.e, () => {
    k.box(m, -o, hi - 0.16, -0.35, q.e.len + o, hi + 0.12, o, k.hi ? '' : 'nb');
  });
}

function roofscape(k: Kit, HW: number, HM: number) {
  k.box(aluDark, -1629.5, HW - 0.1, -411.2, -1594.6, HW + 0.45, -408.7, 'bt');
  k.quad(lit(clear, 0.3), [-1629.5, HW + 0.45, -408.7], [-1594.6, HW + 0.45, -408.7], [-1594.6, HW + 0.95, -409.95], [-1629.5, HW + 0.95, -409.95]);
  k.quad(lit(clear, 0.3), [-1594.6, HW + 0.45, -411.2], [-1629.5, HW + 0.45, -411.2], [-1629.5, HW + 0.95, -409.95], [-1594.6, HW + 0.95, -409.95]);
  k.poly(aluDark, [[-1629.5, HW + 0.45, -411.2], [-1629.5, HW + 0.45, -408.7], [-1629.5, HW + 0.95, -409.95]]);
  k.poly(aluDark, [[-1594.6, HW + 0.45, -408.7], [-1594.6, HW + 0.45, -411.2], [-1594.6, HW + 0.95, -409.95]]);
  k.box(alu, -1586.2, HM - 0.1, -413.6, -1582.8, HM + 0.6, -411, 'b', lit(clear, 0.3));
  if (k.lo) return;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) {
    const x = -1628 + i * 4 + (j % 2) * 2, z = -438 + j * 7.5;
    if (x > -1596) continue;
    if (k.hi) k.box(alu, x - 0.4, HW, z - 0.4, x + 0.4, HW + 0.35, z + 0.4, 'b', lit(pale, 0.3));
    else k.quad(aluDark, [x - 0.45, HW + 0.08, z + 0.45], [x + 0.45, HW + 0.08, z + 0.45], [x + 0.45, HW + 0.08, z - 0.45], [x - 0.45, HW + 0.08, z - 0.45]);
  }
  k.box(alu, -1591.6, HM, -410, -1590, HM + 0.8, -408.2);
  if (!k.hi) return;
  for (let x = -1629.5; x <= -1594.5; x += 34.9 / 24) for (const s of [-1, 1]) k.beam(alu, [x, HW + 0.47, -409.95 + s * 1.25], [x, HW + 0.97, -409.95], 0.06);
  for (const x of [-1585.07, -1583.93]) k.box(alu, x - 0.04, HM + 0.6, -413.6, x + 0.04, HM + 0.66, -411);
  k.cyl(aluDark, -1583.5, HM, -426, 0.6, 0.9, 12);
  k.box(aluDark, -1592.6, HM, -419.5, -1591.7, HM + 0.4, -418.6);
  k.box(aluDark, -1588.6, HM, -404.4, -1587.4, HM + 0.5, -403.6);
  for (const [x, z] of [[-1633, -441], [-1616, -441], [-1600, -441], [-1633, -428], [-1622, -402], [-1603, -402]]) k.cyl(aluDark, x, x > -1626 && z > -408 ? HM : HW, z, 0.12, 0.5, 6);
}

function terrace(k: Kit, s: Site) {
  if (!k.hi) return;
  const wire = mat('plain', 0x9a9ea0, { r: 0.4, m: 0.5 }), granite = mat('plain', 0x55575a, { r: 0.45 });
  for (const [x, z] of [[-1560.6, -403.8], [-1556.6, -403.6]]) {
    const y = s.ground(x, z);
    k.cyl(wire, x, y + 0.72, z, 0.4, 0.025, 12);
    k.cyl(wire, x, y - 0.1, z, 0.025, 0.82, 6);
    k.cyl(wire, x, y - 0.05, z, 0.22, 0.08, 8);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + x;
      k.at(x + Math.cos(a) * 0.75, y, z + Math.sin(a) * 0.75, Math.atan2(-Math.cos(a), -Math.sin(a)), () => {
        for (let j = 0; j < 4; j++) k.box(wire, -0.2, 0.44, -0.2 + j * 0.105, 0.2, 0.455, -0.13 + j * 0.105, 'b');
        for (let j = 0; j < 3; j++) k.box(wire, -0.2, 0.6 + j * 0.1, -0.23, 0.2, 0.66 + j * 0.1, -0.215, 'b');
        for (const p of [-0.2, 0.2]) {
          k.beam(wire, [p, -0.05, -0.24], [p, 0.88, -0.22], 0.02);
          k.beam(wire, [p, -0.05, 0.22], [p, 0.44, 0.2], 0.02);
          k.beam(wire, [p, 0.43, -0.23], [p, 0.43, 0.2], 0.02);
        }
      });
    }
  }
  for (const [x, z] of [[-1562.6, -401.6], [-1557.3, -401.7], [-1552.6, -402.2]]) {
    const y = s.ground(x, z);
    k.box(granite, x - 0.5, y - 0.2, z - 0.28, x + 0.5, y + 0.45, z + 0.28);
  }
}

function pave(k: Kit, x0: number, z0: number, x1: number, z1: number, y: number) {
  const top = mat('concrete', 0xb0a99d, { r: 0.9 }), seam = mat('plain', 0x858077, { r: 0.95 });
  const q = (m: Mat, a: number, b: number, c: number, d: number) => k.quad(m, [a, y, d], [c, y, d], [c, y, b], [a, y, b]);
  if (!k.hi) { q(top, x0, z0, x1, z1); return; }
  const P = 1.5, lines = (a: number, b: number) => {
    const out = [a];
    for (let i = Math.floor(a / P) + 1; i * P < b - 0.3; i++) if (i * P > a + 0.3) out.push(i * P);
    return [...out, b];
  };
  const us = lines(x0, x1), vs = lines(z0, z1);
  tiled(us, vs, 0.01, (a, b, c, d, i, j) => {
    if (i < 0) { q(seam, a, b, c, d); return; }
    const h = hash(Math.round(us[i] / P), Math.round(vs[j] / P)), u = 0.03 + h * 0.1, v = 0.03 + ((h * 7) % 1) * 0.1;
    k.quad(tint(top, 0.93 + h * 0.1), [a, y, d], [c, y, d], [c, y, b], [a, y, b], [[u, v], [u + 0.3, v], [u + 0.3, v + 0.3], [u, v + 0.3]]);
  });
}

function handrail(k: Kit, x: number, top: V3, foot: V3) {
  if (k.lo) return;
  const H = 0.9, ext = 0.35, r = 0.022, seg = k.hi ? 8 : 5;
  const a: V3 = [x, top[1] + H, top[2]], b: V3 = [x, foot[1] + H, foot[2]];
  const path: V3[] = [[x, a[1] - 0.12, a[2] - ext], [x, a[1] - 0.03, a[2] - ext], [x, a[1], a[2] - ext + 0.04], a, b, [x, b[1], b[2] + ext - 0.04], [x, b[1] - 0.03, b[2] + ext], [x, b[1] - 0.12, b[2] + ext]];
  k.tube(steel, k.hi ? path : [[x, a[1], a[2] - ext], a, b, [x, b[1], b[2] + ext]], k.hi ? r : 0.035, seg);
  for (const [y, z] of [[top[1], top[2] - 0.2], [foot[1], foot[2] + 0.2]]) {
    k.cyl(steel, x, y, z, k.hi ? r : 0.035, H, seg);
    if (k.hi) k.cyl(steel, x, y, z, 0.07, 0.015, 8);
  }
}

function approach(k: Kit, s: Site) {
  const tread = mat('concrete', 0xb6afa3, { r: 0.9 }), riser = mat('plain', 0x8c867c, { r: 0.9 }), lo = -1.5;
  for (const [x0, z0, x1, z1, skip] of [[TX0, -394.7, TX1, TZ, 'bt'], [BAY, FRONT - 0.1, FIN, -394.7, 'bts']] as [number, number, number, number, string][]) {
    pave(k, x0, z0, x1, z1, DECK);
    k.box(riser, x0, lo, z0, x1, DECK, z1, skip);
    const zc = z1 === TZ ? z1 - 0.2 : z1;
    k.solidQuad([x0, DECK, z0], [x1, DECK, z0], [x1, DECK, zc], [x0, DECK, zc]);
  }
  k.solid(TX1 - 0.1, lo, -394.7, TX1, DECK, TZ);
  const run = 0.4, n = 5, end = TZ + (n - 1) * run;
  const foot = (x: number) => Math.min(DECK - 0.2, Math.max(s.ground(x, end), s.ground(x, end + 0.4)) + 0.03);
  const level = (x: number, i: number) => DECK - ((DECK - foot(x)) * i) / n;
  const cuts = k.lo ? 4 : 16;
  for (let c = 0; c < cuts; c++) {
    const a = TX0 + ((TX1 - TX0) * c) / cuts, b = TX0 + ((TX1 - TX0) * (c + 1)) / cuts;
    for (let i = 1; i < n; i++) {
      const z = TZ + (i - 1) * run, ya = level(a, i), yb = level(b, i);
      k.quad(tread, [a, ya, z + run], [b, yb, z + run], [b, yb, z], [a, ya, z]);
      k.quad(riser, [a, lo, z + run], [b, lo, z + run], [b, yb, z + run], [a, ya, z + run]);
      if (c === 0) k.quad(riser, [a, lo, z], [a, lo, z + run], [a, ya, z + run], [a, ya, z]);
      if (c === cuts - 1) k.quad(riser, [b, lo, z + run], [b, lo, z], [b, yb, z], [b, yb, z + run]);
    }
    if (k.mid) {
      const ga = s.ground(a, end + 0.7) + 0.02, gb = s.ground(b, end + 0.7) + 0.02;
      k.quad(tread, [a, ga, end + 0.7], [b, gb, end + 0.7], [b, foot(b), end], [a, foot(a), end]);
    }
  }
  const za = TZ - run / 2, zb = end + run / 2, strips = 12;
  for (let i = 0; i < strips; i++) {
    const a = TX0 + ((TX1 - TX0) * i) / strips, b = TX0 + ((TX1 - TX0) * (i + 1)) / strips;
    k.solidQuad([a, DECK, za], [b, DECK, za], [b, foot(b), zb], [a, foot(a), zb]);
    k.solidQuad([a, foot(a), zb], [b, foot(b), zb], [b, foot(b) - 0.3, zb + 1], [a, foot(a) - 0.3, zb + 1]);
  }
  for (const x of [TX0, TX1]) k.solidQuad([x, lo, za], [x, lo, zb], [x, foot(x), zb], [x, DECK, za]);
  const zc = (-394.7 + TZ) / 2;
  let len = 4;
  for (let i = 0; i < 3; i++) len = Math.min(8, Math.max(2.5, (DECK - s.ground(TX0 - len, zc)) * 12));
  const rx = TX0 - len, ry = Math.min(DECK - 0.1, s.ground(rx, zc));
  for (const [a, ya, b, yb] of [[TX0, DECK, rx, ry], [rx, ry, rx - 1.5, Math.min(ry, s.ground(rx - 1.5, zc)) - 0.15]]) {
    const q: [V3, V3, V3, V3] = [[a, ya, -394.7], [b, yb, -394.7], [b, yb, TZ], [a, ya, TZ]], f: [V3, V3, V3, V3] = [[b, lo, TZ], [a, lo, TZ], [a, ya, TZ], [b, yb, TZ]];
    k.polyTo(tread, q, [0, 1, 0]); k.solidQuad(...q);
    k.quad(riser, ...f); k.solidQuad(...f);
  }
  for (const x of [-1611.5, -1604.5, -1597.5, -1590.5, -1583.6, -1579.2]) handrail(k, x, [x, DECK, TZ], [x, foot(x), end]);
  const post = mat('concrete', 0xcfcac0, { r: 0.7 }), kerb = mat('plain', 0x7a4038, { r: 0.85 });
  for (let x = -1610.6; x <= -1577; x += 2.4) {
    const z = -388.5, y = s.ground(x, z), w = 0.17;
    k.solid(x - w, y - 0.3, z - w, x + w, y + 0.8, z + w);
    if (k.lo) continue;
    if (k.hi) {
      k.lathe(tint(post, 0.8), x, y, z, [[0.2, -0.3], [0.2, 0.08], [0.18, 0.1]], 14);
      k.lathe(post, x, y, z, [[0.18, 0.1], [0.18, 0.7], [0.165, 0.71], [0.165, 0.74], [0.18, 0.75], [0.18, 0.82], [0.14, 0.88], [0, 0.9]], 14);
    } else k.cyl(post, x, y - 0.3, z, 0.18, 1.18, 10);
  }
  if (k.mid) for (let x = TX0; x < TX1 - 0.1; x += (TX1 - TX0) / 16) {
    const b = x + (TX1 - TX0) / 16, ya = s.ground(x, -387.95) + 0.05, yb = s.ground(b, -387.95) + 0.05;
    k.quad(kerb, [x, ya, -387.8], [b, yb, -387.8], [b, yb, -387.98], [x, ya, -387.98]);
    k.quad(kerb, [x, ya - 0.3, -387.8], [b, yb - 0.3, -387.8], [b, yb, -387.8], [x, ya, -387.8]);
  }
}

function vestibule(k: Kit, u: number, L: number, n = 3) {
  const W = 2.0, a = u - (n / 2) * W, b = u + (n / 2) * W, head = HEAD - 0.7, top = HEAD, D = 1.5, t = 0.06;
  const xs = Array.from({ length: n + 1 }, (_, i) => a + i * W);
  grid(k, a, b, { rows: [DECK, head, top], g: glass, xs, doors: xs.slice(1).map((_, i) => i), glow: 1.2, t, d: 0.06, z: -D + 0.04, flush: true });
  const lining = mat('plain', 0xa9b2b2, { r: 0.3, m: 0.1, glow: 0.25 });
  const side: Grid = { rows: [DECK, head, top], frit: () => lining, bay: D, t: 0.08, d: 0.05, z: 0, flush: true };
  k.at(a, 0, 0, Math.PI / 2, () => grid(k, 0, D, side));
  k.at(b, 0, -D, -Math.PI / 2, () => grid(k, 0, D, side));
  k.quad(mat('plain', 0xd8d4cc, { glow: 0.3 }), [a, top, -D], [b, top, -D], [b, top, 0], [a, top, 0]);
  k.quad(mat('plain', 0x4a4a4a, { r: 1 }), [a, DECK + 0.01, 0], [b, DECK + 0.01, 0], [b, DECK + 0.01, -D], [a, DECK + 0.01, -D]);
  k.quad(aluDark, [a, DECK + 0.012, 0.14], [b, DECK + 0.012, 0.14], [b, DECK + 0.012, 0], [a, DECK + 0.012, 0]);
  if (k.mid) {
    k.clearPane([[a, DECK, 0.06], [b, DECK, 0.06], [b, top, 0.06], [a, top, 0.06]], glass, 0.3);
    for (const x of xs) mull(k, x, DECK, top, 0.02, 0.08, 0.1);
    tran(k, a, b, head, 0.02, 0.1, 0.09); tran(k, a, b, top - 0.04, 0.02, 0.08, 0.09);
    for (let i = 0; i < n; i++) {
      leaves(k, xs[i] + 0.04, xs[i + 1] - 0.04, DECK, head - 0.05, 0.04, 0.05);
      if (k.hi) k.box(lamp, xs[i] + W / 2 - 0.3, top - 0.03, -D / 2 - 0.1, xs[i] + W / 2 + 0.3, top, -D / 2 + 0.1, 't');
    }
  } else k.panel(lit(glass, 0.4), a, DECK, b, top, 0.1);
  for (const [p, q] of [[0, a], [b, L]]) grid(k, p, q, { rows: [DECK, head, top], g: glass, bay: 1.2, glow: 1.0, t, d: 0.08, flush: true });
}

export default {
  key: 'neil_champaign_library', name: 'Champaign Public Library', ids: ['osm:way/139208788'], match: /(?!)/,
  ref: [-1638.9, -449.4, -1551.2, -392.2], height: 12, ownCollision: true, view: [0.6, 0.8],
  doors: [{ at: [DOOR, FRONT], main: true }],
  build(k, s) {
    if (!s.surveyed) { s.shell(k, brick, 11.6, roof); k.solidPrism(s.poly, -3, 11.6); return; }
    const HM = 13.2, HW = 11.6, zs = -394.6;
    const west = block(-1638.6, -449.2, -1594.4, -408.5, HW, brick, roof);
    const sw = block(-1638.6, -408.5, -1626.3, -395.6, HW, brick, roof);
    const ne = block(-1594.4, -449.2, -1577.1, -435.9, 10.8, brick, roof);
    const spine = block(-1594.4, -435.9, -1576.9, -408.5, HM, brick, roof);
    const front: Mass = { r: [[-1626.3, -408.5], [-1576.9, -408.5], [-1576.9, zs], [FIN, zs], [FIN, FRONT], [LOBBY, FRONT], [LOBBY, BACK], [BAY, BACK], [BAY, zs], [-1626.3, zs]], lo: -3, hi: HM, wall: brick, roof };
    const over: Mass = { r: [[BAY, BACK], [LOBBY, BACK], [LOBBY, FRONT], [FIN, FRONT], [FIN, zs], [BAY, zs]], lo: SOFFIT, hi: HM, wall: brick, roof };
    const porch = block(BAY, BACK, LOBBY, FRONT, 3.7, glass, gravel);
    const bay = (e: Edge) => e.mid[0] > BAY - 0.1 && e.mid[0] < FIN + 0.1 && e.mid[1] > BACK - 0.1 && e.mid[1] < zs - 0.1;
    const linkN: Mass = { r: [[-1577.1, -424.3], [-1553.3, -426.8], [-1551.2, -415], [-1577, -412.6]], lo: -3, hi: 5.3, wall: stone, roof: gravel };
    const linkM = block(-1577, -413, -1566.2, -409.2, 4.9, stone, roof);
    const linkS = block(-1577, -409.4, -1564.7, -400.8, 5, stone, gravel);

    const lobby = (e: Edge) => e.side === 'S' && Math.abs(e.mid[1] - FRONT) < 0.05 && e.a[0] > LOBBY - 0.1;
    const draw = k.wall;
    k.wall = (m, e, y0, y1, d) => {
      const side = e.side === 'S' && Math.abs(e.mid[1] - FRONT) < 0.05 && e.a[0] < LOBBY - 0.1;
      if ((!lobby(e) && !side) || y0 > 0) return draw.call(k, m, e, y0, y1, d);
      const u = side ? e.len / 2 : e.u(DOOR, FRONT), hw = side ? 2 : 3;
      draw.call(k, m, e, HEAD, y1, d);
      draw.call(k, m, e.sub(0, u - hw), y0, HEAD, d);
      draw.call(k, m, e.sub(u + hw, e.len), y0, HEAD, d);
    };
    const spans = masses(k, s, [west, sw, ne, spine, front, over, porch, linkN, linkM, linkS]);
    k.wall = draw;
    for (const q of spans) {
      const { e, m } = q, L = e.len, y0 = Math.max(q.from, 0), base = q.from < 0 ? -3 : q.from;
      const gy = (u: number) => k.groundAt(...e.at(u, 0.8));
      for (const d of e.doors) d.done = true;
      if (m.wall === stone) {
        k.on(e, () => {
          holes = [];
          if (m === linkS && e.side === 'E') grid(k, 0.8, 2.6, { rows: [0.4, 3.6, 4.6], g: glass, bay: 1.8, z: 0.06, frit: (j) => (j === 1 ? pale : null) });
          if (q.from < 0) panels(k, 0, L, -0.2, m.hi);
          holes = null;
        });
        continue;
      }
      if (m === porch) {
        k.on(e, () => {
          vestibule(k, L / 2, L, 2);
          k.box(alu, 0, HEAD, -0.1, L, 3.72, 0.1, 'nb');
        });
        continue;
      }
      if (m !== over) coping(k, q, cap);
      if (m === front && e.side === 'S' && e.mid[1] > -396) {
        const at = (x: number) => e.u(x, zs);
        if (e.a[0] < -1600) {
          const split = at(-1615.5);
          wallOn(k, e, brick, -3, HM, () => {
            grid(k, at(-1621.6), at(-1619.4), { rows: [0.3, 2.8, 5.2, 7.8, 10.4, 12.2, HM - 0.25], bay: 2.2, doors: [0], frit: (j) => (j === 5 ? pale : null) });
          }, 0, split - DEEP + SKIN);
          wallOn(k, e, brick, 6, HM, () => {
            OVER_BOX.forEach(([x, w], i) => { if (x < BAY) tall(k, at(x), w, 9.3, HM, [1, 2, 2, 0, 1, 2, 2][i]); });
          }, split, L - DEEP, DEEP);
          wallOn(k, e, brick, -3, 6, () => {
            const d = around(at(-1613.8), at(-1606), at(-1611.2), at(-1609));
            grid(k, at(-1613.8), at(-1606), { rows: [DECK, DECK + 2.4, 3.82], g: glass, xs: d.xs, doors: [d.i], glow: 1.0, flush: true });
            grid(k, at(-1606), at(BAY), { rows: [2.75, 3.82], g: glass, bay: 1.6, glow: 1.0, z: 0.2 });
            open(at(-1606), -3, at(BAY), 2.75);
            k.box(stone, at(-1606), -3, 0, at(BAY), 2.75, k.hi ? 0.32 : 0.3, k.hi ? 'nbs' : 'nb');
            const keep = holes; holes = [];
            panels(k, at(-1606), at(BAY), DECK, 2.75, 0.3, false);
            holes = keep;
          }, split - DEEP, L);
        }
      } else if (m === front && bay(e)) {
        if (lobby(e)) {
          const u = e.u(DOOR, FRONT), xs = [0, u - 3, u - 1, u + 1, u + 3, L];
          k.on(e, () => {
            vestibule(k, u, L);
            grid(k, 0, L, { rows: [HEAD, 4.3, 4.9, 6.6, SOFFIT], g: glass, xs, glow: 1.0, t: 0.06, d: 0.08, frit: (j) => (j === 1 ? frostLo : null), flush: true });
            k.light([u, 3.4, 3.2], 0xffd9a0, 0.8, 16);
          });
        } else if (e.side === 'W' && q.from > 0) k.on(e, () => grid(k, 0.05, L - 0.05, { rows: [3.8, 4.1, 4.9, 6.6, SOFFIT], g: glass, bay: 1.45, glow: 1.0, d: 0.12, frit: (j) => (j === 1 ? frostLo : null) }));
        else if (e.side === 'S') wallOn(k, e, brick, base, SOFFIT, () => grid(k, 0.6, L - 0.6, { rows: [4.6, 6.6, 7.6], g: glass, bay: 1.45 }), SKIN, L - SKIN);
      } else if (m === over) {
        k.cap(soffit, m.r, m.lo - 0.03, true);
        const at = (x: number) => e.u(x, zs);
        wallOn(k, e, brick, SOFFIT, HM, () => {
          grid(k, at(-1586.5), at(-1582.9), { rows: [SOFFIT, 10.0, 11.9, HM], bay: 1.2, frit: (j) => (j !== 1 ? pale : null) });
          shadeFin(k, at(-1586.5), at(-1582.9), 11.85, 1.5, 0.1);
          tall(k, at(-1579.4), 1.2, SOFFIT + 0.6, HM, 1);
          for (const [x, w] of OVER_BOX) if (x > BAY) tall(k, at(x), w, 9.3, HM, 3);
          if (k.mid) k.quad(soffit, [-DEEP, SOFFIT - 0.03, 0], [at(-1576.2), SOFFIT - 0.03, 0], [at(-1576.2), SOFFIT - 0.03, DEEP], [-DEEP, SOFFIT - 0.03, DEEP]);
        }, 0, at(-1576.2) - DEEP, DEEP);
      } else if (m === sw && q.from < 0) {
        if (e.side === 'S') wallOn(k, e, brick, -3, HW, () => {
          low(k, 0.9, 0.9, Y0, 0.5);
          grid(k, 6.6, 8.8, { rows: [0.4, 3.0, 4.0, Y0], g: glass, bay: 2.2, doors: [0], frit: (j) => (j === 2 ? pale : null) });
          low(k, 10.3, 0.9, Y0, 0.5);
        });
      } else if (m === west && (e.side === 'W' || e.side === 'N') && q.from < 0) {
      } else if (m === ne && e.side === 'E') {
        wallOn(k, e, brick, -3, m.hi, () => {
          grid(k, 1.6, 7.2, { rows: [5.2, 8.6, 10.0], bay: 1.4, frit: (j) => (j === 1 ? pale : null) });
          const y = gy(5.6);
          open(4.0, -3, 7.2, y + 3.1);
          k.panel(mat('plain', 0xc9c9c4, { r: 0.6 }), 4.0, -3, 7.2, y + 3.1, 0.04);
          if (k.hi) for (let v = y + 0.5; v < y + 3; v += 0.5) k.panel(aluDark, 4.0, v, 7.2, v + 0.025, 0.05);
          service(k, 2.2, gy(2.2), 1.8, mat('plain', 0x6a4a44, { r: 0.6 }));
          canopy(k, 0.4, 8.4, y + 3.6, 2.4, 0.34);
          k.light([4.5, y + 3.1, 1.8], 0xffe2b8, 0.7, 11);
          if (k.hi) {
            k.cyl(mat('plain', 0xd8b020, { r: 0.5 }), 7.5, y - 0.3, 0.6, 0.09, 1.4, 8);
            k.relief(mat('plain', 0xa9acad), 9.6, gy(9.8) + 0.9, 10.4, gy(9.8) + 1.8, 0.25, SKIN);
            k.box(steel, 9.98, gy(9.8) - 0.3, SKIN + 0.05, 10.03, gy(9.8) + 0.9, SKIN + 0.1, 'ntb');
          }
        });
        k.on(e, () => plinth(k, e, 8, L));
      } else if (m === ne && e.side === 'N') {
        wallOn(k, e, brick, -3, m.hi, () => {
          grid(k, 0.6, 5.0, { rows: [5.6, 6.4, 9.4, 10.5], bay: 1.45, frit: (j) => (j === 2 ? pale : null) });
          grid(k, 9.4, 11.8, { rows: [5.6, 8.4, 10.0], bay: 1.2 });
          low(k, 7.6, 1.1, 3.6, gy(7.6) + 0.9);
          low(k, 14.6, 1.1, 3.8, gy(14.6) + 0.9);
        });
        k.on(e, () => plinth(k, e, 0, L));
      } else if (e.side === 'E' && (m === front || m === spine)) {
      } else if (q.from < 0 || m.hi - y0 > 5) {
        const a = Math.max(y0 + 1, m.hi - (q.from < 0 ? 9 : 5.6)), n = Math.floor((L - 3) / 3.8);
        if (n > 0) wallOn(k, e, brick, base, m.hi, () => bays(1.5, L - 1.5, n).forEach((u, i) => tall(k, u, 1.2, a, m.hi - 0.3, i)));
      }
    }

    const east = new Edge([-1576.9, zs], [-1576.9, -435.9]), ez = (z: number) => east.u(-1576.9, z);
    wallOn(k, east, brick, -3, 5.6, () => {
      grid(k, ez(-395.8), ez(-398.2), { rows: [0.3, 2.9], g: glass, bay: 1.2, glow: 1.0 });
      grid(k, ez(-398.8), ez(-400.2), { rows: [0.3, 3.0, 5.0, 5.5], g: glass, bay: 1.4, glow: 1.0, frit: (j) => (j === 2 ? pale : null) });
      grid(k, ez(-433.4), ez(-435), { rows: [1.6, 5.6], bay: 1.6 });
      open(ez(-400.8), -3, ez(-424.3), 5.0);
    }, 0.7, east.len, 0.7);
    wallOn(k, east, brick, 5.6, HM, () => {
      const E: [number, number][] = [[-397.6, 3.2], [-403.8, 2.6], [-408.4, 2.6], [-414.4, 2.6], [-420.6, 2.0], [-428.4, 2.4]];
      for (const [z, w] of E) eastSlot(k, ez(z), w, 6.2, HM);
      eastSlot(k, ez(-434.2), 1.6, 5.6, HM);
    }, 0.7, east.len, 0.7);

    westFront(k, new Edge([-1638.6, -449.2], [-1638.6, -395.6]), HW, WEST_END);
    northFront(k, new Edge([-1594.4, -449.2], [-1638.6, -449.2]), HW);

    k.on(new Edge([-1588.2, zs], [-1576.2, zs]), () => canopy(k, 0, 12.0, SOFFIT - 0.06, 2.6, 0.28));
    k.on(new Edge([BAY, FRONT], [FIN, FRONT]), () => canopy(k, 0, FIN - BAY, HEAD, 2.8, 0.3));
    downlights(k, bays(LOBBY + 0.5, FIN - 0.5, 3).map((x): XZ => [x, -395.5]), SOFFIT - 0.03);
    approach(k, s);

    const boxR: XZ[] = [[-1614.2, zs - 0.2], [-1588.2, zs - 0.2], [-1588.2, -393.6], [-1614.2, -392.2]];
    const by0 = 3.8, by1 = 9.4;
    k.prism(aluDark, boxR, by0, by1, tint(cap, 1.3));
    k.cap(soffit, boxR, by0, true);
    k.solidPrism(boxR, by0, by1);
    const rows = [by0 + 0.08, 4.6, 5.75, 6.9, 8.05, 8.75, by1 - 0.08];
    const boxFrit = (j: number) => (j === 0 ? frostLo : j === 4 ? frost : j === 5 ? frostLo : null);
    for (const f of edgesOf(boxR)) {
      if (f.side === 'N') continue;
      k.on(f, () => {
        grid(k, 0, f.len, { rows, z: 0.03, g: mat('glass', 0x66787e, { m: 0.45, r: 0.12 }), bay: 1.3, glow: 1.4, even: true, frit: boxFrit, t: 0.055, d: 0.06, fr: silver });
        if (k.mid) for (const [lo, hi] of [[by0 - 0.02, by0 + 0.1], [by1 - 0.1, by1 + 0.02]]) bar(k, silver, -0.03, lo, 0, f.len + 0.03, hi, 0.1, 'n');
      });
    }
    downlights(k, bays(-1613.5, -1589, 10).map((x): XZ => [x, zs + 0.55]), by0);
    k.light([-1609.5, 3.2, -393], 0xffd9a0, 0.7, 12);

    const cz = -449.2 + WEST_END, ct = 11.4, cr = rect(-1639.4, cz, -1628, -394);
    k.prism(alu, cr, Y0, ct, tint(cap, 1.4));
    k.cap(soffit, cr, Y0, true);
    k.solidPrism(cr, Y0, ct);
    const C = sides(-1639.4, cz, -1628, -394), crow = [Y0 + 0.3, Y0 + 1.3, Y0 + 2.45, Y0 + 3.6, Y0 + 4.45, ct - 0.25];
    const copt: Grid = { rows: crow, z: 0.03, bay: 1.42, glow: 1.0, frit: (j) => (j === 4 ? pale : null) };
    for (const e of [C.S, C.W]) k.on(e, () => grid(k, 0.05, e.len - 0.05, copt));
    k.on(C.E, () => grid(k, 0.05, 1.6, copt));
    k.on(C.S, () => { for (const y of [Y0 + 2.4, Y0 + 4.4]) shadeFin(k, 0.05, C.S.len + 0.5, y, 1.6); });
    k.on(C.W, () => { for (const y of [Y0 + 2.4, Y0 + 4.4]) shadeFin(k, 0.3, C.W.len + 1.6, y, 1.7); });
    downlights(k, bays(-1638, -1628.5, 4).map((x): XZ => [x, -394.8]), Y0);

    roofscape(k, HW, HM);

    const P = sides(-1564.7, -414.4, -1551.8, -406);
    k.box(tint(glass, 0.8), -1566.2, -2, -414.5, -1564.7, 4.4, -409.4);
    k.prism(tint(glass, 0.8), [[-1564.7, -414], [-1551.8, -415.2], [-1551.8, -406], [-1564.7, -406]], -2, 4.4, null);
    k.solid(-1564.7, -3, -414, -1551.8, 4.8, -406);
    for (const e of [P.S, P.E]) k.on(e, () => {
      const d = e === P.S ? around(0, e.len, 1.0, 2.8, 1.6) : null;
      grid(k, 0, e.len, { rows: [0.38, 3.0, 4.4], g: glass, bay: 1.6, glow: 1.0, ...(d && { xs: d.xs, doors: [d.i] }) });
      k.relief(conc, 0, -3, e.len, 0.38, 0.1);
    });
    k.on(P.S, () => {
      k.light([2, 3.5, 1.5], 0xffd9a0, 0.8, 12);
      if (k.hi) for (const u of [4.84, 9.68, 12.85]) k.relief(aluDark, u - 0.1, 0.38, u + 0.1, 4.4, 0.22);
    });
    const slab: XZ[] = [[-1566, -414.6], [-1549.8, -416], [-1549.8, -403.8], [-1566, -403.8]];
    k.prism(alu, slab, 4.4, 4.85, mat('metal', 0xa8aaa8, { r: 0.6, m: 0.2 }));
    k.cap(soffit, slab, 4.4, true);
    downlights(k, [...bays(-1564, -1551, 5).map((x): XZ => [x, -404.9]), ...bays(-413, -407, 3).map((z): XZ => [-1550.8, z])], 4.4);
    terrace(k, s);
    for (const d of s.doors) d.done = true;
  },
} satisfies Model;
