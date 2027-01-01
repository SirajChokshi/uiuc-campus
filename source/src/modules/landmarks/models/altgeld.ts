import { Edge, M, circle, edgesOf, mat, mix, offset, rect, sides, tint, type Door, type Kit, type Mat, type P2, type Side, type V3 } from '../kit.ts';
import type { Model, Site } from '../site.ts';

const stone = mat('rough', 0x96816c);
const warm = mat('rough', 0x9a7c62);
const base = mat('rough', 0x7c6e60);
const trim = mat('plain', 0xb09a80);
const dress = mat('plain', 0x9a8670);
const mould = mat('plain', 0x85725e);
const cream = mat('plain', 0xcdbb9c);
const tile = mat('tile', 0xa8543d, { r: 0.75 });
const ridgeM = mat('plain', 0x93483a, { r: 0.75 });
const capStone = mat('plain', 0x8f877c);
const coneM = mat('slate', 0x9a8f81, { r: 0.85 });
const verd = mat('plain', 0x4f7f74, { r: 0.6, m: 0.2 });
const gutter = mat('plain', 0x6d746c, { r: 0.55, m: 0.3 });
const glass = mat('glass', 0x2c3840);
const frame = mat('plain', 0xd8cdb8, { r: 0.5 });
const darkFrame = mat('plain', 0x4a4038, { r: 0.5 });
const deck = mat('concrete', 0xc4c8c8);
const dark = mat('plain', 0x26211c);
const oak = mat('wood', 0x4e3424);
const bronzeM = mat('plain', 0x4f4334, { m: 0.4, r: 0.5 });
const stairM = mat('stone', 0xa89e90);
const bell = mat('bronze', 0x8a6a40, { m: 0.4, glow: 0.4 });
const chamber = mat('plain', 0x4a4036, { glow: 1.1 });
const attic = mat('plain', 0x3a322b);
const glowFar = mat('plain', 0x2c2620, { glow: 0.8 });
const doorGlass = mat('glass', 0x2a3036, { glow: 0.5 });
const fanGlass = mat('glass', 0x1f2429, { glow: 0.3 });

const TX = -90.3, TZ = -225.8, TH = 3.7, TB = 4.85;
const GX = -100.7, GZ = -229.4, GH = 6.7;
const NX = -110.6, NZ = -227.5, NR = 3.2;
const SX = -110.3, SZ = -188.3, SR = 2.85;
const EAVE = 14.4, LOW = 12.8;
const PEAK = 20.8;

const WX = -126.7, WZ0 = -224.4, WZ1 = -209.3;
const CX0 = -110.7, CX1 = -81.6, CZ1 = -187.4;
const EX = -75.8, EZ0 = -222.9;
const QX0 = -119.0, QX1 = -81.1, QZ0 = -183.9, QZ1 = -172.2;
const SLOPE = (PEAK - EAVE) / (GX - CX0), FOOT = PEAK - GH * SLOPE;
const DECK = 17.1;

const PI = Math.PI;
const arc = (cx: number, cy: number, r: number, n: number, ry = r, a0 = 0, a1 = PI): P2[] =>
  Array.from({ length: n + 1 }, (_, i): P2 => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * ry]; });
const at3 = (p: P2[], z: number): V3[] => p.map(([x, y]) => [x, y, z]);
const disc = (cx: number, cy: number, r: number, n: number) => arc(cx, cy, r, n, r, 0, PI * 2).slice(0, n);
const head = (cx: number, y: number, w: number, spring: number, n = 8): P2[] => [[cx - w / 2, y], [cx + w / 2, y], ...arc(cx, spring, w / 2, n)];
const hole = (k: Kit, cx: number, y: number, w: number, spring: number): P2[] => head(cx, y, w, spring, k.pick(w < 1 ? 6 : 10, w < 1 ? 4 : 6, 3));
const box2 = (x0: number, y0: number, x1: number, y1: number): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function bar(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, w: number, z: number) {
  const l = Math.hypot(x1 - x0, y1 - y0), ox = (-(y1 - y0) / l) * w / 2, oy = ((x1 - x0) / l) * w / 2;
  k.quad(m, [x0 - ox, y0 - oy, z], [x1 - ox, y1 - oy, z], [x1 + ox, y1 + oy, z], [x0 + ox, y0 + oy, z]);
}

function ring(k: Kit, m: Mat, cx: number, cy: number, r0: number, r1: number, z0: number, z1: number, n = k.pick(12, 6, 4), a0 = 0, a1 = PI, inner = true) {
  const I = arc(cx, cy, r0, n, r0, a0, a1), O = arc(cx, cy, r1, n, r1, a0, a1);
  const p = (q: P2, z: number): V3 => [q[0], q[1], z];
  for (let i = 0; i < n; i++) {
    k.quad(m, p(I[i], z1), p(O[i], z1), p(O[i + 1], z1), p(I[i + 1], z1));
    if (k.hi && z1 > z0) {
      k.quad(m, p(O[i], z0), p(O[i + 1], z0), p(O[i + 1], z1), p(O[i], z1));
      if (inner) k.quad(m, p(I[i], z1), p(I[i + 1], z1), p(I[i + 1], z0), p(I[i], z0));
    }
  }
}

function roll(k: Kit, m: Mat, cx: number, cy: number, r: number, t: number, z: number, n = 12) {
  if (!k.hi) { ring(k, m, cx, cy, r - t, r + t, z, z, 6); return; }
  const path = arc(cx, cy, r, n);
  k.tube(m, at3(path, z), t, 5, false);
}

function voussoirs(k: Kit, m: Mat, cx: number, cy: number, r0: number, r1: number, n: number, d = 0.1, rich = true, half = 99) {
  const vm = mat('plain', mix(m.c, 0xc4aa8c, 0.22));
  const q = (t: number, r: number, z: number): V3 => {
    const c = Math.cos(t), rr = Math.min(r, half / Math.max(Math.abs(c), 1e-3));
    return [cx + c * rr, cy + Math.sin(t) * rr, z];
  };
  if (!k.hi) {
    if (!k.mid) return;
    for (let i = 0; i < 6; i++) { const a = (PI * i) / 6, b = (PI * (i + 1)) / 6; k.quad(vm, q(a, r0, 0.06), q(a, r1, 0.06), q(b, r1, 0.06), q(b, r0, 0.06)); }
    return;
  }
  const joint = mat('plain', mix(m.c, 0x3a3028, 0.3));
  if (rich) for (let i = 0; i < 12; i++) { const a = (PI * i) / 12, b = (PI * (i + 1)) / 12; k.quad(joint, q(a, r0, 0.04), q(a, r1 * 0.97, 0.04), q(b, r1 * 0.97, 0.04), q(b, r0, 0.04)); }
  const gap = (rich ? 0.014 : 0.025) / r1;
  for (let i = 0; i < n; i++) {
    const a = (PI * i) / n + gap, b = (PI * (i + 1)) / n - gap, ro = r1 * (i % 2 ? 0.985 : 1);
    const mm = tint(vm, 0.95 + k.rnd() * 0.14), z = d * (0.8 + k.rnd() * 0.4);
    k.quad(mm, q(a, r0, z), q(a, ro, z), q(b, ro, z), q(b, r0, z));
    if (rich) {
      k.quad(mm, q(a, ro, 0), q(b, ro, 0), q(b, ro, z), q(a, ro, z));
      k.quad(mm, q(a, r0, z), q(b, r0, z), q(b, r0, 0), q(a, r0, 0));
      k.quad(mm, q(a, r0, 0), q(a, ro, 0), q(a, ro, z), q(a, r0, z));
      k.quad(mm, q(b, ro, 0), q(b, r0, 0), q(b, r0, z), q(b, ro, z));
    } else k.quad(mm, q(a, r0, z), q(b, r0, z), q(b, r0, 0), q(a, r0, 0));
  }
}

function colonette(k: Kit, m: Mat, x: number, y0: number, y1: number, z: number, r: number, rings: number[] = [], seg = 6) {
  if (k.lo) return;
  if (!k.hi) { k.box(m, x - r, y0, z - r, x + r, y1, z + r, 'nbt'); return; }
  const h = y1 - y0, c = Math.min(0.3, h * 0.16);
  const p: P2[] = [[r * 1.45, 0], [r, 0.16]];
  for (const q of rings) p.push([r, q - y0 - 0.07], [r * 1.4, q - y0], [r, q - y0 + 0.07]);
  p.push([r, h - c], [r * 1.65, h - 0.07], [r * 1.65, h]);
  k.lathe(m, x, y0, z, p, seg, { a0: PI - 0.5, a1: PI * 2 + 0.5 });
}

function pierced(k: Kit, m: Mat, outline: P2[], holes: [P2[], number, Mat?][], d: number, rim = false) {
  k.extrude(m, outline, 0, 0, holes.map((h) => h[0]));
  strip(k, outline, holes, rim ? d : 0, m);
}
function strip(k: Kit, outline: P2[], holes: [P2[], number, Mat?][], rim: number, m: Mat) {
  const run = (p: P2[], d: number, mm: Mat, inward: boolean) => {
    for (let i = 0; i < p.length; i++) {
      let [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length];
      if (inward) [ax, ay, bx, by] = [bx, by, ax, ay];
      k.quad(mm, [ax, ay, -d], [bx, by, -d], [bx, by, 0], [ax, ay, 0]);
    }
  };
  if (rim > 0) run(outline, rim, m, false);
  for (const [h, d, mm] of holes) run(h, d, mm ?? tint(m, 0.85), true);
}

function pair(k: Kit, cx: number, y: number, w: number, spring: number, z: number) {
  const r = w / 2, g = k.glassFor({ glass, lit: 0.4 });
  k.poly(cream, at3(hole(k, cx, y, w, spring), z));
  const lw = r * 0.52, ls = spring - 0.12, off = r * 0.43, lr = r * 0.3;
  const lun = tint(cream, 0.62);
  for (const s of [-1, 1]) {
    const c = cx + s * off;
    k.panel(g, c - lw / 2, y + 0.06, c + lw / 2, ls, z + 0.04);
    if (k.lo) continue;
    k.poly(lun, at3(arc(c, spring + 0.06, lr, k.pick(8, 4, 3)), z + 0.04));
    k.panel(frame, c - lw / 2, y + (ls - y) * 0.5, c + lw / 2, y + (ls - y) * 0.5 + 0.08, z + 0.08);
    if (k.hi) {
      k.panel(frame, c - lw / 2, y + 0.06, c - lw / 2 + 0.06, ls, z + 0.12); k.panel(frame, c + lw / 2 - 0.06, y + 0.06, c + lw / 2, ls, z + 0.12);
      k.poly(tint(cream, 0.78), at3(arc(c, spring + 0.06, lr * 0.6, 6), z + 0.08));
      ring(k, tint(cream, 1.05), c, spring + 0.06, lr, lr + 0.06, z, z + 0.08, 8);
    }
  }
  if (k.lo) return;
  const oy = spring + r * 0.55;
  if (k.hi) {
    ring(k, tint(cream, 0.75), cx, oy, r * 0.12, r * 0.19, z, z + 0.07, 12, 0, PI * 2);
    k.box(cream, cx - r, ls, z, cx + r, spring + 0.05, z + 0.16, 'n');
    k.box(cream, cx - 0.17, y, z, cx + 0.17, ls, z + 0.1, 'nbt');
    colonette(k, tint(cream, 1.04), cx, y, ls, z + 0.1, 0.09);
    for (const s of [-1, 1]) k.box(cream, cx + s * (r - 0.14), y, z, cx + s * r, ls, z + 0.14, 'nbt');
  } else k.poly(lun, at3(disc(cx, oy, r * 0.17, 6), z + 0.04));
}

function sash(k: Kit, cx: number, y: number, w: number, h: number, cols = 2, tr: Mat = trim, fr: Mat = frame, bars = 1) {
  const g = k.glassFor({ glass, lit: 0.3 }), x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h;
  k.panel(g, x0, y, x1, y1, 0.04);
  if (k.lo) return;
  if (k.hi) {
    k.panel(dark, x0, y1 - 0.12, x1, y1, 0.08);
    k.box(tr, x0 - 0.09, y, 0, x0, y1, 0.14, 'nbt'); k.box(tr, x1, y, 0, x1 + 0.09, y1, 0.14, 'nbt');
    k.box(tr, x0 - 0.14, y - 0.16, 0, x1 + 0.14, y, 0.2, 'n');
    k.box(mould, x0 - 0.14, y1, 0, x1 + 0.14, y1 + 0.24, 0.16, 'new');
    for (let i = 1; i <= bars; i++) { const yy = y + (h * i) / (bars + 1); k.panel(fr, x0, yy - 0.04, x1, yy + 0.04, 0.08); }
    for (let i = 1; i < cols; i++) { const x = x0 + (w * i) / cols; k.box(tr, x - 0.07, y, 0, x + 0.07, y1, 0.12, 'nbt'); }
  } else {
    k.panel(tr, x0 - 0.12, y - 0.16, x1 + 0.12, y, 0.08);
    if (cols > 1) k.panel(tr, cx - 0.07, y, cx + 0.07, y1, 0.08);
  }
}

function transomed(k: Kit, cx: number, y: number, w: number, h: number) {
  const t = 0.75;
  sash(k, cx, y, w, h, 1, trim, frame);
  const y0 = y + h + 0.3;
  k.panel(trim, cx - w / 2, y0, cx + w / 2, y0 + t, 0.04);
  if (k.hi) {
    k.box(mould, cx - w / 2 - 0.14, y0 + t, 0, cx + w / 2 + 0.14, y0 + t + 0.22, 0.14, 'new');
    k.panel(tint(trim, 0.75), cx - w / 2, y0 + t - 0.1, cx + w / 2, y0 + t, 0.08);
  }
}

function arched(k: Kit, wall: Mat, cx: number, y: number, w: number, h: number, paired = false, lit = false, reach = 0.4) {
  const g = k.glassFor({ glass, lit: 0.3 }), r = w / 2, ys = y + h - r;
  const ty = lit ? mat('plain', 0xa9aaa0, { r: 0.4, glow: g.glow ? 0.5 : 0 }) : tint(cream, 0.92);
  k.panel(g, cx - r, y, cx + r, ys, 0.04);
  k.poly(ty, at3(arc(cx, ys, r, k.pick(6, 4, 3)), 0.04));
  if (k.lo) return;
  if (paired) {
    if (k.hi) k.box(trim, cx - 0.08, y, 0, cx + 0.08, ys, 0.12, 'nbt'); else k.panel(trim, cx - 0.08, y, cx + 0.08, ys, 0.08);
  }
  if (k.hi) {
    const jm = lit ? mould : cream;
    k.box(jm, cx - r - 0.1, y, 0, cx - r, ys, 0.14, 'nbt'); k.box(jm, cx + r, y, 0, cx + r + 0.1, ys, 0.14, 'nbt');
    k.box(jm, cx - r - 0.16, y - 0.16, 0, cx + r + 0.16, y, 0.2, 'n');
    k.box(jm, cx - r - 0.14, ys - 0.1, 0, cx + r + 0.14, ys + 0.04, 0.17, 'new');
    k.panel(frame, cx - r, y + (ys - y) * 0.5, cx + r, y + (ys - y) * 0.5 + 0.08, 0.08);
    voussoirs(k, wall, cx, ys, r, r + reach, 9, 0.1, paired);
  } else {
    ring(k, mat('plain', mix(wall.c, 0xc4aa8c, 0.22)), cx, ys, r, r + reach, 0.08, 0.08, 4);
    k.panel(cream, cx - r - 0.12, y - 0.16, cx + r + 0.12, y, 0.08);
  }
}

function course(k: Kit, m: Mat, u0: number, u1: number, y: number, h: number, d: number, ext = 0) {
  const a = u0 - ext, b = u1 + ext;
  if (k.lo) { k.panel(m, u0, y, u1, y + h, 0.1); return; }
  const t = y + h * 0.65;
  k.quad(m, [a, y, d], [b, y, d], [b, t, d], [a, t, d]);
  k.quad(m, [a, t, d], [b, t, d], [u1, y + h, 0], [u0, y + h, 0]);
  k.quad(m, [u0, y, 0], [u1, y, 0], [b, y, d], [a, y, d]);
  if (k.hi) {
    k.poly(m, [[u0, y, 0], [a, y, d], [a, t, d], [u0, y + h, 0]]);
    k.poly(m, [[u1, y + h, 0], [b, t, d], [b, y, d], [u1, y, 0]]);
  }
}

function dentils(k: Kit, m: Mat, u0: number, u1: number, y: number, step = 0.5, d = 0.24, h = 0.24) {
  if (!k.hi) return;
  const n = Math.max(1, Math.round((u1 - u0) / step)), s = (u1 - u0) / n;
  for (let i = 0; i < n; i++) {
    const c = u0 + (i + 0.5) * s, a = c - s * 0.25, b = c + s * 0.25, t = y + h;
    k.quad(m, [a, y, d * 0.4], [b, y, d * 0.4], [b, t, d], [a, t, d]);
    k.poly(m, [[b, y, 0], [b, t, 0], [b, t, d], [b, y, d * 0.4]]);
    k.poly(m, [[a, y, d * 0.4], [a, t, d], [a, t, 0], [a, y, 0]]);
  }
}

function roof(k: Kit, x0: number, z0: number, x1: number, z1: number, y: number, h: number, axis: 'x' | 'z', h0: number, h1: number, o: { over?: number; flat?: number; top?: Mat; end?: Mat } = {}) {
  const over = o.over ?? 0.4, m = tile;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const L = (axis === 'x' ? x1 - x0 : z1 - z0) / 2, W = (axis === 'x' ? z1 - z0 : x1 - x0) / 2;
  k.at(cx, y, cz, axis === 'x' ? 0 : -PI / 2, () => {
    const run = o.flat ?? W, s = h / run, yo = -over * s, w = W + over;
    const a = -L - (h0 > 0 ? over : 0), b = L + (h1 > 0 ? over : 0);
    const ra = -L + h0, rb = L - h1, rw = W - run;
    k.quad(m, [a, yo, w], [b, yo, w], [rb, h, rw], [ra, h, rw]);
    k.quad(m, [b, yo, -w], [a, yo, -w], [ra, h, -rw], [rb, h, -rw]);
    const endFace = (xe: number, xr: number, sg: number, hipRun: number) => {
      if (hipRun > 0) k.polyTo(m, rw > 0.01 ? [[xe, yo, w], [xe, yo, -w], [xr, h, -rw], [xr, h, rw]] : [[xe, yo, w], [xe, yo, -w], [xr, h, 0]], [sg, 1, 0]);
      else if (o.end) k.polyTo(o.end, rw > 0.01 ? [[xe, 0, W], [xe, 0, -W], [xe, h, -rw], [xe, h, rw]] : [[xe, 0, W], [xe, 0, -W], [xe, h, 0]], [sg, 0, 0]);
      if (hipRun > 0 && k.mid) {
        for (const q of [-1, 1]) k.beam(ridgeM, [xe, yo + 0.05, q * w], [xr, h + 0.05, q * rw], 0.26);
        if (over > 0) k.polyTo(gutter, [[xe, yo - 0.2, -w], [xe, yo - 0.2, w], [xe, yo, w], [xe, yo, -w]], [sg, 0, 0]);
      }
    };
    endFace(a, ra, -1, h0); endFace(b, rb, 1, h1);
    if (rw > 0.01) k.quad(o.top ?? m, [ra, h, rw], [rb, h, rw], [rb, h, -rw], [ra, h, -rw]);
    else if (k.mid && rb - ra > 0.1) k.beam(ridgeM, [ra, h + 0.05, 0], [rb, h + 0.05, 0], 0.28);
    if (k.mid && over > 0) {
      k.quad(tint(stone, 0.7), [a, yo - 0.2, -w], [b, yo - 0.2, -w], [b, yo - 0.2, w], [a, yo - 0.2, w]);
      for (const q of [-1, 1]) k.polyTo(gutter, [[a, yo - 0.2, q * w], [b, yo - 0.2, q * w], [b, yo, q * w], [a, yo, q * w]], [0, 0, q]);
    }
  });
}

const groundAt = (k: Kit, x: number, z: number) => { const g = k.terrain(x, z); return Number.isFinite(g) ? Math.max(-3, Math.min(2.2, g)) : 0; };

function finial(k: Kit, m: Mat, x: number, y: number, z: number, h: number) {
  const t = Math.max(0.1, h * 0.15);
  k.cbox(m, x, y - 0.1, z, t, h + 0.1, t, k.lo ? 'bt' : 'b');
  k.cbox(m, x, y + h * 0.55, z, h * 0.62, t, t * 0.8, '');
  if (k.hi) k.cbox(m, x, y + h * 0.56, z, t * 0.8, t * 0.85, h * 0.62, '');
}

function steppedCone(k: Kit, m: Mat, x: number, y: number, z: number, r: number, h: number, n: number, seg: number, flat = false, a0 = 0, curve = 1, lipK = 0.06) {
  const N = k.pick(n, Math.ceil(n / 2), 1), R = (t: number) => r * (1 - t) ** curve, o = { flat, a0, a1: a0 + PI * 2 };
  if (N === 1) { k.lathe(m, x, y, z, [[r, 0], [R(0.5), h / 2], [0, h]], seg, o); return; }
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, lip = r * lipK * (1 - t0 * 0.5);
    k.lathe(i % 2 ? tint(m, 0.92) : m, x, y, z, [[R(t0) + lip, h * t0], [R(t0) + lip, h * (t0 + 0.2 / N)], [R(t1), h * t1]], seg, o);
  }
}

function vent(k: Kit, x: number, y: number, z: number, nx: number, nz: number, w = 1.6, h = 0.9) {
  if (k.lo) return;
  k.face(x, z, nx, nz, () => {
    k.box(gutter, -w / 2, -0.4, -2.4, w / 2, h, 0, 'bn');
    k.gable(gutter, -w / 2, -2.4, w / 2, 0, h, 0.35, 'z', gutter, 0.1);
    k.panel(dark, -w / 2 + 0.12, 0.1, w / 2 - 0.12, h - 0.1, 0.04);
    if (k.hi) for (let j = 1; j < 4; j++) k.panel(gutter, -w / 2 + 0.12, (h * j) / 4, w / 2 - 0.12, (h * j) / 4 + 0.07, 0.08);
  }, y);
}

function tower(k: Kit) {
  const B = rect(TX - TB, TZ - TB, TX + TB, TZ + TB), bw0 = 7.9;
  k.box(stone, TX - TB, -3, TZ - TB, TX + TB, bw0, TZ + TB, 'bt');
  k.solid(TX - TB, -3, TZ - TB, TX + TB, 8.6, TZ + TB);
  k.solid(TX - TH - 0.6, 8, TZ - TH - 0.6, TX + TH + 0.6, 31, TZ + TH + 0.6);
  k.band(dress, B, 7.8, 8.05, 0.14);
  const ledge = (h0: number, y0: number, h1: number, y1: number, m: Mat) => {
    const c = (h: number, y: number): V3[] => [[TX - h, y, TZ + h], [TX + h, y, TZ + h], [TX + h, y, TZ - h], [TX - h, y, TZ - h]];
    const A = c(h0, y0), C = c(h1, y1);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k.quad(m, A[i], A[j], C[j], C[i]); }
  };
  ledge(TB + 0.14, 8.05, TB - 0.1, 8.2, dress);
  ledge(TB - 0.1, 8.2, TH - 0.1, 8.95, mat('plain', mix(verd.c, 0x6f6a60, 0.45)));
  const bs = sides(TX - TB, TZ - TB, TX + TB, TZ + TB);
  for (const sd of ['N', 'E'] as Side[]) k.on(bs[sd], () => {
    for (const o of [-1.1, 1.1]) { sash(k, TB + o, 1.2, 0.95, 1.6, 1, dress, frame); sash(k, TB + o, 4.8, 1.0, 2.1, 1, dress, frame); }
    course(k, mould, 0, 2 * TB, 3.55, 0.3, 0.16, sd === 'N' ? 0.1 : 0);
    course(k, mould, 0, 2 * TB, 0.75, 0.25, 0.14, sd === 'N' ? 0.08 : 0);
    if (sd === 'N') {
      k.relief(tint(verd, 0.9), TB - 1.6, 3.45, TB + 1.6, 4.15, 0.32);
      if (k.hi) for (let i = 0; i < 6; i++) { const x = TB - 1.5 + (i * 3) / 6; k.panel(tint(verd, 1.12), x + 0.06, 3.55, x + 0.44, 4.05, 0.36); }
    }
  });

  const F = sides(TX - TH, TZ - TH, TX + TH, TZ + TH), L = 2 * TH, c = TH;
  const sill = 15.0, bw = 1.2, sp = 1.68, spring = 24.5, asill = 27.1, aw = 0.66, asp = 0.98, aspr = 29.0;
  const bays = [-1, 0, 1].map((i) => c + i * sp), arcs = [-2, -1, 0, 1, 2].map((i) => c + i * asp);
  const D = 1.05, lit = mat('plain', 0x85725e, { glow: 0.22 }), tr = [16.9, 18.9, 20.9, 22.9];
  if (k.lo) k.box(stone, TX - TH, 8, TZ - TH, TX + TH, 31, TZ + TH, 'bt');
  else {
    const i = TH - D + 0.05;
    k.box(chamber, TX - i, sill - 0.4, TZ - i, TX + i, sill, TZ + i, 'nsewb');
    k.cap(chamber, rect(TX - i, TZ - i, TX + i, TZ + i), 26.5, true);
    k.cap(attic, rect(TX - i, TZ - i, TX + i, TZ + i), 26.9);
    k.cap(attic, rect(TX - i, TZ - i, TX + i, TZ + i), 30.8, true);
    chime(k, sill);
  }
  k.light([TX, 20.5, TZ - TH - 1.5], 0xffb870, 0.5, 11);
  k.light([TX + TH + 1.5, 20.5, TZ], 0xffb870, 0.4, 11);

  for (const sd of ['N', 'E', 'S', 'W'] as Side[]) k.on(F[sd], () => {
    const wy = 9.1, ww = 2.1, ws = 11.35;
    if (k.lo) {
      for (const u of bays) k.archPanel(glowFar, u, sill, bw, spring - sill + bw / 2, 0.08);
      for (const u of arcs) k.panel(attic, u - aw / 2, asill, u + aw / 2, aspr + 0.25, 0.08);
      if (sd !== 'S') pair(k, c, wy, ww, ws, 0.06);
      k.panel(dress, 0, 14.2, L, 14.9, 0.1); k.panel(dress, 0, 26.6, L, 27.0, 0.1); k.panel(dress, 0, 30.5, L, 31.2, 0.3);
      return;
    }
    const low = sd === 'S';
    const win = hole(k, c, wy, ww, ws);
    pierced(k, stone, box2(0, 8, L, 14.4), low ? [] : [[win, 0.45]], 0.45);
    const open = [...bays.map((u) => hole(k, u, sill, bw, spring)), ...arcs.map((u) => hole(k, u, asill, aw, aspr))];
    const upper = box2(0, 14.4, L, 31.1);
    pierced(k, stone, upper, open.map((o): [P2[], number, Mat] => [o, D, o[0][1] > 26 ? attic : chamber]), D);
    k.at(L, 0, -D, PI, () => {
      const flip = (o: P2[]) => o.map(([x, y]): P2 => [L - x, y]).reverse();
      k.extrude(chamber, box2(D, 14.4, L - D, 26.5), 0, 0, open.slice(0, 3).map(flip));
      k.extrude(attic, box2(D, 26.5, L - D, 30.8), 0, 0, open.slice(3).map(flip));
    });
    if (!low) {
      pair(k, c, wy, ww, ws, -0.45);
      voussoirs(k, stone, c, ws, ww / 2 + 0.02, 2.0, 15, 0.12);
      ring(k, dress, c, ws, 2.02, 2.14, 0, 0.16);
      for (const s of [-1, 1]) {
        k.relief(dress, c + s * 1.17 - 0.12, wy, c + s * 1.17 + 0.12, ws - 0.1, 0.1);
        k.relief(dress, c + s * 1.05, ws - 0.12, c + s * 2.7, ws + 0.06, 0.16);
      }
    }
    k.relief(dress, 0.8, 14.15, L - 0.8, 14.55, 0.34);
    k.relief(dress, 0.8, 14.55, L - 0.8, sill, 0.22);
    for (const u of bays) {
      voussoirs(k, stone, u, spring, bw / 2 + 0.04, 1.08, 11, 0.1, true, sp / 2 - 0.01);
      roll(k, dress, u, spring, bw / 2, 0.07, -0.08, 8);
      k.box(lit, u - 0.08, sill, -0.5, u + 0.08, spring - 0.6, -0.36, 'bt');
      for (const y of tr) k.box(lit, u - bw / 2, y, -0.52, u + bw / 2, y + 0.14, -0.34, 'ew');
      const plate: P2[] = head(u, spring - 0.7, bw, spring, k.pick(8, 4, 4));
      if (k.hi) {
        k.extrude(dress, plate, -0.48, -0.34, [...[-1, 1].map((s) => head(u + s * 0.29, spring - 0.62, 0.44, spring - 0.22, 5)), disc(u, spring + 0.28, 0.15, 8)], true);
        for (const s of [-1, 1]) colonette(k, dress, u + s * (bw / 2 - 0.04), sill, spring, -0.12, 0.09, [18.0, 21.2], 5);
        for (const f of [-0.4, -0.22, 0.22, 0.4]) k.quad2(M.iron, [u + f - 0.02, sill, -0.6], [u + f + 0.02, sill, -0.6], [u + f + 0.02, tr[0], -0.6], [u + f - 0.02, tr[0], -0.6]);
      } else k.extrude(dress, plate, -0.4, -0.4, [], true);
    }
    for (const i of [-1.5, -0.5, 0.5, 1.5]) colonette(k, trim, c + i * sp, sill, spring, 0.06, 0.14, [18.0, 21.2]);
    course(k, dress, 0.8, L - 0.8, 26.6, 0.45, 0.24);
    if (k.hi) dentils(k, dress, 1.1, L - 1.1, 26.38, 0.3, 0.16, 0.22);
    for (const u of arcs) voussoirs(k, stone, u, aspr, aw / 2 + 0.02, 0.66, 7, 0.08, false, asp / 2 - 0.01);
    for (let i = -2.5; i <= 2.5; i++) if (k.hi) {
      colonette(k, trim, c + i * asp, asill, aspr, 0.02, 0.1, [], 5);
      if (Math.abs(i) < 2) k.box(dress, c + i * asp - 0.07, asill, -0.45, c + i * asp + 0.07, aspr, -0.3, 'bt');
    }
    dentils(k, dress, 1, L - 1, 29.95, 0.3, 0.16, 0.18);
    k.relief(dress, 0.8, 30.13, L - 0.8, 30.25, 0.22);
    if (k.hi) dentils(k, dress, 1, L - 1, 30.25, 0.45, 0.48, 0.65);
    else k.relief(tint(dress, 0.85), 1, 30.25, L - 1, 30.9, 0.3);
    k.relief(trim, 0, 30.9, L, 31.2, 0.58);
  });

  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = TX + sx * TH, z = TZ + sz * TH, r = 1.12;
    k.lathe(stone, x, 8.1, z, [[r, 0], [r * 0.95, 23]], 18);
    if (k.mid) {
      k.lathe(dress, x, 8.1, z, [[r + 0.1, 0], [r + 0.1, 0.85], [r - 0.01, 0.98]], 18);
      k.lathe(dress, x, 14.15, z, [[r - 0.03, 0], [r + 0.1, 0.08], [r + 0.1, 0.35], [r - 0.04, 0.45]], 18);
    }
    k.lathe(dress, x, 30.8, z, [[r - 0.07, 0], [r + 0.06, 0.12], [r - 0.02, 0.28], [r + 0.32, 0.85], [r + 0.32, 1.02], [r + 0.1, 1.05]], 18);
    if (k.hi) for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; k.at(x + Math.cos(a) * (r + 0.2), 31.28, z + Math.sin(a) * (r + 0.2), -a, () => k.cbox(trim, 0, 0, 0, 0.2, 0.26, 0.2, 'wt')); }
    const N = k.pick(6, 4, 0), y0 = 31.82, H = 2.5;
    if (!N) k.lathe(capStone, x, y0, z, [[r + 0.3, 0], [0.15, H]], 12);
    for (let i = 0; i < N; i++) {
      const R = (t: number) => 0.2 + (r + 0.05) * (1 - t) ** 1.35, a = (H * i) / N, b = (H * (i + 1)) / N;
      k.lathe(i % 2 ? tint(capStone, 0.93) : capStone, x, y0, z, [[R(i / N) + 0.08, a], [R(i / N) + 0.06, a + 0.1], [R((i + 1) / N), b]], 14);
    }
    if (k.mid) k.lathe(capStone, x, y0 + H - 0.05, z, [[0.24, 0], [0.13, 0.15], [0.13, 0.25], [0.24, 0.38], [0.2, 0.52], [0.04, 0.62]], 8);
    if (k.mid) finial(k, capStone, x, y0 + H + 0.5, z, 0.5);
  }

  const e = TH + 0.25, y0 = 31.2, tip = 40.6;
  k.box(dress, TX - e - 0.3, 31.0, TZ - e - 0.3, TX + e + 0.3, y0 - 0.03, TZ + e + 0.3, 'b');
  const C: V3[] = [[TX - e, y0, TZ + e], [TX + e, y0, TZ + e], [TX + e, y0, TZ - e], [TX - e, y0, TZ - e]], T: V3 = [TX, tip, TZ];
  for (let i = 0; i < 4; i++) {
    k.poly(tile, [C[i], C[(i + 1) % 4], T]);
    if (k.hi) {
      const n = 24, path: V3[] = [], rad: number[] = [];
      for (let j = 0; j <= n * 2; j++) {
        const t = (j - (j % 2 ? 0.15 : 0)) / (n * 2);
        path.push([C[i][0] + (T[0] - C[i][0]) * t, C[i][1] + (T[1] - C[i][1]) * t + 0.05, C[i][2] + (T[2] - C[i][2]) * t]);
        rad.push(j % 2 ? 0.11 : 0.19);
      }
      k.tube(ridgeM, path, rad, 4, false);
    } else if (k.mid) k.beam(ridgeM, C[i], T, 0.24);
  }
  if (k.mid) k.lathe(ridgeM, TX, tip - 0.5, TZ, [[0.3, 0], [0.14, 0.5], [0.24, 0.65], [0.12, 0.8]], 8);
  finial(k, ridgeM, TX, tip + 0.25, TZ, 0.95);
}

function chime(k: Kit, sill: number) {
  const wood = mat('wood', 0x5a4634, { glow: 0.6 });
  const tiers = [19.4, 22.6];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cbox(wood, TX + sx * 2.4, sill, TZ + sz * 2.4, 0.2, 8.0, 0.2, 'bt');
  for (const y of tiers) for (const o of [-1.7, 0, 1.7]) {
    k.cbox(wood, TX, y, TZ + o, 5.4, 0.22, 0.2, 'ew');
  }
  for (const y of tiers) for (const o of [-2.4, 2.4]) k.cbox(wood, TX + o, y - 0.24, TZ, 0.2, 0.24, 5.2, 'ns');
  for (const y of [17.6, 20.8]) for (const s of [-1, 1]) for (const q of [-1, 1]) {
    k.beam(wood, [TX + q * 2.3, y, TZ + s * 2.4], [TX + q * 1.3, y + 1.5, TZ + s * 2.4], 0.14);
    k.beam(wood, [TX + s * 2.4, y, TZ + q * 2.3], [TX + s * 2.4, y + 1.5, TZ + q * 1.3], 0.14);
  }
  const spots: [number, number, number, number][] = [];
  for (const o of [-1.7, 1.7]) { spots.push([o, 0, tiers[0], 1.35], [-0.9 * Math.sign(o), o, tiers[0], 1.1]); for (const p of [-1.7, 0, 1.7]) spots.push([p, o, tiers[1], 0.85 - Math.abs(p) * 0.05]); }
  spots.push([0, 0, tiers[0], 1.2]);
  for (const p of [-1.8, -0.6, 0.6, 1.8]) spots.push([p, 0, tiers[1], 0.62]);
  spots.forEach(([x, z, y, d], i) => {
    if (!k.hi && i % 3) return;
    if (k.hi && i === 0) for (const y of tiers) k.cbox(M.lamp, TX, y + 0.22, TZ + 0.4, 0.5, 0.12, 0.3, '');
    const r = d / 2, b = y - d * 0.85;
    k.lathe(bell, TX + x, b, TZ + z, k.hi ? [[r, 0], [r * 0.7, d * 0.3], [r * 0.55, d * 0.72], [0.05, d * 0.86]] : [[r, 0], [r * 0.4, d * 0.85]], 10);
  });
}

function front(k: Kit) {
  const L = 2 * GH, c = GH, apex = PEAK + 0.2, foot = FOOT + 0.2;
  const g = groundAt(k, GX, GZ - 3), sill = Math.max(1.1, Math.min(2.4, g + 0.16)), r0 = 1.7, spr = sill + 2.75;
  const lift = Math.max(0, sill - 1.3);
  const depth = 1.0;
  k.box(stone, GX - GH, -3, GZ + depth, GX + GH, EAVE, WZ0 + 0.5, 'bnt');
  k.solid(GX - GH, -3, GZ + depth, GX + GH, EAVE, WZ0 + 0.5);
  k.solid(GX - GH, -3, GZ, GX - r0, EAVE, GZ + depth); k.solid(GX + r0, -3, GZ, GX + GH, EAVE, GZ + depth);
  k.solid(GX - r0, -3, GZ, GX + r0, sill, GZ + depth);
  k.solid(GX - r0, spr + r0, GZ, GX + r0, EAVE, GZ + depth);

  k.face(GX + GH, GZ, 0, -1, () => {
    const outline: P2[] = [[0, -3], [L, -3], [L, foot], [c, apex], [0, foot]];
    const ups = [c - 3.72, c, c + 3.72], wy = 8.8 + lift * 0.5, ww = 2.36, ws = wy + 2.75;
    const side = [c - 4.3, c + 4.3], sw = 0.85, ss = spr + 0.25, sy = ss - 1.1;
    const slits = [-1.5, -0.5, 0.5, 1.5].map((i) => c + i * 0.9), s0 = 14.9, s1 = 17.0;
    if (k.lo) {
      k.extrude(stone, outline, -depth, 0, [], true);
      k.archPanel(doorGlass, c, sill, r0 * 2, spr - sill + r0, 0.08);
      for (const u of ups) pair(k, u, wy, ww, ws, 0.06);
      for (const u of side) k.archPanel(glass, u, sy, sw, ss - sy + sw / 2, 0.08);
      k.panel(trim, 0, 7.4 + lift * 0.5, L, 8.2 + lift * 0.5, 0.1);
      for (const u of slits) k.panel(glass, u - 0.21, s0, u + 0.21, s1, 0.08);
    } else {
      const hs: [P2[], number][] = [[head(c, sill, r0 * 2, spr, k.pick(16, 8, 4)), depth], ...ups.map((u): [P2[], number] => [hole(k, u, wy, ww, ws), 0.45]),
        ...side.map((u): [P2[], number] => [hole(k, u, sy, sw, ss), 0.35]), ...slits.map((u): [P2[], number] => [box2(u - 0.21, s0, u + 0.21, s1), 0.3])];
      pierced(k, stone, outline, hs, depth, true);
      k.at(L, 0, -depth, PI, () => k.extrude(stone, [[0, EAVE - 0.1], [L, EAVE - 0.1], [L, foot], [c, apex], [0, foot]], 0, 0));
      portal(k, c, sill, spr, r0, depth);

      for (const u of side) {
        const inner = k.glassFor({ glass, lit: 0.6 });
        k.poly(inner, at3(hole(k, u, sy, sw, ss), -0.35));
        k.panel(darkFrame, u - sw / 2, ss - 0.05, u + sw / 2, ss + 0.08, -0.3);
        voussoirs(k, stone, u, ss, sw / 2 + 0.08, 1.3, 13, 0.1);
        ring(k, trim, u, ss, sw / 2, sw / 2 + 0.1, 0, 0.08, k.pick(8, 4, 4));
        ring(k, dress, u, ss, 1.31, 1.41, 0, 0.13, k.pick(12, 6, 4));
        const p0 = 1.25 + lift;
        k.panel(tint(trim, 1.02), u - 0.56, p0, u + 0.56, sy, 0.04);
        for (const s of [-1, 1]) k.relief(trim, u + s * (sw / 2), sy, u + s * 0.56, ss, 0.08);
        k.relief(trim, u - 0.42, sy - 0.14, u + 0.42, sy, 0.12);
        k.relief(bronzeM, u - 0.34, p0 + 0.55, u + 0.34, p0 + 1.05, 0.09);
        k.panel(bronzeM, u - 0.17, p0 + 0.15, u + 0.17, p0 + 0.45, 0.08);
      }
      for (const [a, b] of [[0, side[0] - 0.56], [side[0] + 0.56, c - 2.2], [c + 2.2, side[1] - 0.56], [side[1] + 0.56, L]]) k.relief(dress, a, spr - 0.02, b, spr + 0.2, 0.12);

      const f0 = 7.35 + lift * 0.5, fh = 0.75, pw = 2.3;
      k.relief(dress, 0, f0 - 0.14, L, f0, 0.16);
      k.panel(trim, c - pw, f0, c + pw, f0 + fh, 0.06);
      k.relief(dress, c - pw - 0.12, f0, c - pw, f0 + fh, 0.12); k.relief(dress, c + pw, f0, c + pw + 0.12, f0 + fh, 0.12);
      k.sign({ text: 'LAW BUILDING', fg: 0x86765f, font: 'serif' }, c, f0 + fh / 2, 4.0, 0.52, 0.1);
      for (const [a, b] of [[0, c - pw - 0.12], [c + pw + 0.12, L]]) {
        k.panel(tint(trim, 0.86), a, f0, b, f0 + fh, 0.04);
        const q = fh / 3, n = Math.floor((b - a) / q), w = (b - a) / n;
        for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2) {
          const x = a + i * w, y = f0 + j * q;
          if (k.hi) k.box(trim, x + 0.01, y + 0.01, 0.04, x + w - 0.01, y + q - 0.01, 0.1, 'newb'); else k.panel(trim, x, y, x + w, y + q, 0.08);
        }
      }
      course(k, mould, 0, L, f0 + fh, 0.4, 0.3);

      ups.forEach((u, i) => {
        pair(k, u, wy, ww, ws, -0.45);
        const ro = i === 1 ? 1.95 : 1.85;
        voussoirs(k, stone, u, ws, ww / 2 + 0.02, ro, 17, 0.12, true, 1.85);
        ring(k, dress, u, ws, ro + 0.01, ro + 0.1, 0, 0.15, k.pick(12, 6, 4), 0.3, PI - 0.3, false);
      });
      const imp = [0.9, ...ups.flatMap((u) => [u - ww / 2, u + ww / 2]), L - 0.9];
      for (let i = 0; i < imp.length; i += 2) k.relief(dress, imp[i], ws - 0.12, imp[i + 1], ws + 0.04, 0.16);

      for (const u of slits) {
        k.panel(k.glassFor({ glass, lit: 0.3 }), u - 0.21, s0, u + 0.21, s1, -0.3);
        if (k.hi) for (let j = 1; j < 5; j++) k.panel(darkFrame, u - 0.21, s0 + (j * 2.1) / 5, u + 0.21, s0 + (j * 2.1) / 5 + 0.06, -0.26);
      }
      k.relief(dress, c - 1.85, s0 - 0.18, c + 1.85, s0, 0.14); k.relief(dress, c - 1.85, s1, c + 1.85, s1 + 0.22, 0.1);
      if (k.hi) for (let i = -2; i <= 2; i++) colonette(k, dress, c + i * 0.9, s0, s1, 0.03, 0.08, [], 5);
      const oy = 18.9;
      k.poly(tint(mould, 0.6), at3(disc(c, oy, 0.26, k.pick(12, 8, 6)), 0.04));
      ring(k, dress, c, oy, 0.26, 0.42, 0, 0.12, k.pick(12, 8, 6), 0, PI * 2);
    }
    k.light([c, spr + 0.3, 1.0], 0xffc98a, 0.7, 12);

    for (const sg of [-1, 1]) {
      k.beam(dress, [c + sg * (GH + 0.15), foot - 0.05, -0.45], [c, apex + 0.05, -0.45], 1.2, 0.32);
      k.cbox(dress, c + sg * GH, foot - 0.6, -0.3, 0.7, 0.6, 1.1, '');
      if (k.hi) {
        k.beam(mould, [c + sg * GH, foot - 0.25, 0.04], [c, apex - 0.25, 0.04], 0.14, 0.1);
        for (let i = 1; i < 16; i++) { const t = (i / 16) * GH, x = c + sg * t, y = apex - t * SLOPE - 0.55; k.box(dress, x - 0.12, y, 0, x + 0.12, y + 0.2, 0.1, 'n'); }
      }
    }
    k.cbox(dress, c, apex - 0.2, -0.4, 0.7, 0.6, 1.1, '');
    if (k.mid) k.lathe(dress, c, apex + 0.4, -0.4, [[0.25, 0], [0.16, 0.12], [0.34, 0.4], [0.28, 0.62], [0, 0.75]], 10);
    else k.cbox(dress, c, apex + 0.4, -0.4, 0.5, 0.6, 0.5);

    const end = k.steps(stairM, c, 5.0, sill, 0.9, 0.36);
    const fg = k.terrain(c, end), fy = Number.isFinite(fg) ? Math.min(sill, fg) : 0;
    if (end > 1.2) for (const sg of [-1, 1]) {
      const x = c + sg * 2.8;
      for (const [za, zb, t] of [[0, 1.5, sill + 0.05], [1.5, end, Math.max(fy + 0.5, sill - 0.6)]]) {
        k.box(base, x - 0.3, -3, za, x + 0.3, t, zb, 'bnt');
        k.box(dress, x - 0.35, t, za, x + 0.35, t + 0.16, zb + 0.05, 'n');
        k.solid(x - 0.3, -3, za, x + 0.3, t + 0.16, zb);
      }
      k.rail(M.iron, [c + sg * 1.1, sill, 0.9], [c + sg * 1.1, fy + 0.1, end - 0.2], 0.9);
    }
  });
}

function portal(k: Kit, c: number, sill: number, spr: number, r0: number, depth: number) {
  const ro = Math.min(3.15, 7.15 - spr + 0.1);
  voussoirs(k, stone, c, spr, r0 + 0.12, Math.max(ro, 2.5), 25, 0.13);
  roll(k, trim, c, spr, r0 + 0.06, 0.09, 0.06, 16);
  const orders = k.hi ? 3 : 2, dz = depth - 0.08, dr = r0 - 0.3;
  for (let i = 0; i < orders; i++) {
    const ri = r0 - ((i + 1) * 0.3) / orders, z1 = -0.12 - (i * 0.72) / orders;
    const n = k.pick(14, 6, 4), R = r0 + 0.05;
    const o: P2[] = [[c - R, sill], [c - ri, sill], ...arc(c, spr, ri, n, ri, PI, 0), [c + ri, sill], [c + R, sill], ...arc(c, spr, R, n)];
    k.extrude(i % 2 ? dress : trim, o, -depth, z1);
    if (k.hi) {
      roll(k, trim, c, spr, ri + 0.03, 0.08, z1 + 0.02);
      for (const sg of [-1, 1]) colonette(k, trim, c + sg * (ri + 0.03), sill, spr - 0.1, z1 + 0.02, 0.08);
    }
  }
  for (const sg of [-1, 1]) {
    colonette(k, trim, c + sg * (r0 + 0.12), sill, spr - 0.2, 0.1, 0.13, [], 8);
    k.relief(trim, c + sg * (r0 + 0.3), sill, c + sg * (r0 + 0.55), spr - 0.2, 0.08);
    k.relief(trim, c + sg * (r0 - 0.05), spr - 0.22, c + sg * 2.3, spr + 0.04, 0.3);
    if (k.hi) k.box(dress, c + sg * (r0 - 0.3), spr - 0.14, -depth, c + sg * r0, spr + 0.04, 0, 'sn');
  }
  const z = -dz, hd = spr - 0.3;
  k.poly(fanGlass, at3(head(c, hd, r0 * 2, spr, k.pick(12, 6, 4)), z));
  k.panel(doorGlass, c - r0, sill, c + r0, hd, z);
  k.box(dark, c - r0, hd - 0.2, z, c + r0, hd + 0.04, z + 0.12, 'nb');
  const dw = 0.85;
  for (const sg of [-1, 1]) {
    const a = Math.min(c, c + sg * dw), b = Math.max(c, c + sg * dw), m = (a + b) / 2;
    k.box(oak, a + 0.01, sill, z, b - 0.01, hd - 0.2, z + 0.08, 'nb');
    k.box(dark, c + sg * dw, sill, z, c + sg * (dw + 0.12), hd - 0.2, z + 0.1, 'nb');
    k.panel(doorGlass, m - 0.2, sill + 0.45, m + 0.2, hd - 0.45, z + 0.12);
    if (k.hi) k.box(M.steel, c + sg * 0.12 - 0.02, sill + 0.8, z + 0.08, c + sg * 0.12 + 0.02, sill + 1.5, z + 0.18, 'n');
  }
  if (k.hi) {
    const n = 26, bars = mat('plain', 0x4c5054, { r: 0.5 });
    for (let i = 1; i < n; i++) {
      const t = (PI * i) / n, co = Math.cos(t), si = Math.sin(t);
      bar(k, bars, c + co * 0.45, spr + si * 0.45, c + co * dr, spr + si * dr, 0.035, z + 0.04);
    }
    ring(k, bars, c, spr, 0.42, 0.5, z + 0.04, z + 0.08, 8);
    ring(k, M.iron, c, spr, dr - 0.08, dr, z, z + 0.1, 12);
    const chars = [...'MATHEMATICS'], rr = 0.98, span = 2.35;
    const adv = chars.map((q) => (q === 'M' ? 1.35 : q === 'I' ? 0.55 : 1)), tot = adv.reduce((p, q) => p + q, 0);
    chars.forEach((ch, i) => {
      const t = PI / 2 + span / 2 - (span * (adv.slice(0, i).reduce((p, q) => p + q, 0) + adv[i] / 2)) / tot;
      k.at(c + Math.cos(t) * rr, spr + Math.sin(t) * rr, z + 0.13, 0, () => k.rotZ(t - PI / 2, () => k.sign({ text: ch, fg: 0xd8c690, font: 'serif', glow: 0.3 }, 0, 0, 0.28, 0.28, 0)));
    });
  }
  k.cbox(M.iron, c, spr + 0.2, -0.5, 0.03, dr - 0.2, 0.03, 'bt');
  if (k.hi) k.ball(M.lamp, c, spr + 0.08, -0.5, 0.15, 0.15, 0.15, 10); else k.cbox(M.lamp, c, spr - 0.05, -0.5, 0.24, 0.26, 0.24, '');
}

function octagon(cx: number, cz: number, r: number) { return circle(cx, cz, r, 8, r, PI / 8); }

function turretNW(k: Kit) {
  const P = octagon(NX, NZ, NR), top = 15.0;
  k.prism(stone, P, -3, top, null);
  k.solidPrism(P, -3, top);
  k.band(tint(stone, 0.85), P, -3, 2.9, 0.12);
  k.band(dress, P, 2.9, 3.2, 0.2);
  k.band(mould, P, 8.1, 8.5, 0.26);
  k.band(dress, P, top - 0.4, top, 0.34);
  k.prism(mat('plain', mix(verd.c, 0x8a8a80, 0.5)), offset(P, 0.42), top, top + 0.2, dress, k.mid);
  for (const e of edgesOf(P)) {
    const [mx, mz] = e.at(e.len / 2, 0.8);
    if (mz > WZ0 || (mx > GX - GH && mz > GZ)) continue;
    k.on(e, () => {
      const u = e.len / 2, w = 0.85;
      k.at(0, 0, 0.12, 0, () => sash(k, u, 0.5, 0.7, 1.6, 1, dress, darkFrame, 0));
      sash(k, u, 3.5, w, 2.5, 1, trim); sash(k, u, 6.4, w, 1.0, 1, trim, frame, 0);
      sash(k, u, 9.1, w, 2.5, 1, cream);
      k.poly(tint(cream, 0.7), at3(arc(u, 11.95, w / 2, k.pick(8, 4, 3)), 0.04));
      if (k.mid) k.panel(trim, u - 0.55, 12.0 - 0.15, u + 0.55, 11.97, 0.18);
      voussoirs(k, stone, u, 11.95, w / 2 + 0.02, 0.95, 9, 0.1, false);
      dentils(k, dress, 0.05, e.len - 0.05, top - 0.7, 0.4, 0.26, 0.3);
    });
  }
  steppedCone(k, coneM, NX, top + 0.2, NZ, NR + 0.4, 4.3, 14, 8, true, PI / 8, 1, 0.03);
  if (k.mid) k.lathe(dress, NX, top + 4.2, NZ, [[0.3, 0], [0.12, 0.3], [0.12, 0.5], [0.22, 0.65], [0, 1.0]], 10);
}

function turretStair(k: Kit) {
  const P = octagon(SX, SZ, SR), top = 16.9;
  k.prism(stone, P, -3, top, dress);
  if (k.mid) k.cap(dress, offset(P, 0.27), top - 0.01, true);
  k.solidPrism(P, -3, top);
  k.band(base, P, -3, 3.8, 0.1);
  k.band(mould, P, 3.8, 4.1, 0.2);
  k.band(dress, P, 13.0, 13.4, 0.24);
  k.band(dress, P, top - 0.3, top, 0.3);
  edgesOf(P).forEach((e, i) => k.on(e, () => {
    const u = e.len / 2;
    k.archPanel(k.glassFor({ glass, lit: 0.4 }), u, 14.0, 0.65, 1.7, 0.05);
    voussoirs(k, stone, u, 15.375, 0.33, 0.68, 7, 0.08, false);
    if (e.nx < 0.1 && i % 2 === 0) sash(k, u, 6 + (i % 4), 0.6, 1.7, 1, dress);
    dentils(k, dress, 0.05, e.len - 0.05, top - 0.52, 0.35, 0.16);
  }));
  k.lathe(tile, SX, top, SZ, [[SR + 0.3, 0], [0, 5.3]], 8, { flat: true, a0: PI / 8, a1: PI / 8 + PI * 2 });
  if (k.mid) for (const [x, z] of offset(P, 0.28)) k.beam(ridgeM, [x, top, z], [SX, top + 5.3, SZ], 0.16);
  if (k.mid) finial(k, ridgeM, SX, top + 5.2, SZ, 0.7);
}

type Kind = 'arch' | 'twin' | 'fan' | 'pair' | 'one' | 'tall';
type Row = [sill: number, h: number, w: number, kind: Kind];
interface Wall { e: Edge; top: number; m: Mat; rows: Row[]; bay?: number; y0?: number; plinth?: number; gap?: number; every?: boolean }

const OLD: Row[] = [[4.9, 2.3, 1.3, 'tall'], [9.9, 2.7, 1.6, 'twin']];
const EAST: Row[] = [[4.2, 2.1, 1.0, 'one'], [7.3, 3.0, 1.05, 'fan'], [11.0, 2.2, 1.0, 'one']];
const SHORT: Row[] = [[4.4, 3.2, 1.4, 'arch'], [8.8, 2.3, 1.55, 'pair']];

function opening(k: Kit, m: Mat, u: number, [y, h, w, kind]: Row) {
  switch (kind) {
    case 'arch': arched(k, m, u, y, w, h); break;
    case 'twin': arched(k, m, u, y, w, h, true, false, 0.48); break;
    case 'fan': arched(k, m, u, y, w, h, false, true, 0.36); break;
    case 'pair': sash(k, u, y, w, h); break;
    case 'one': sash(k, u, y, w, h, 1, mould); break;
    case 'tall': transomed(k, u, y, w, h); break;
    default: { const never: never = kind; return never; }
  }
}

function impost(k: Kit, us: number[], L: number, r: number, y: number) {
  let a = 0;
  for (const b of [...us.map((u) => u - r), L]) {
    if (b > a + 0.05) k.panel(dress, a, y - 0.08, b, y + 0.1, 0.08);
    a = b + 2 * r;
  }
}

const COURT: Row[] = [[4.6, 3.4, 1.3, 'arch'], [9.4, 2.4, 1.55, 'pair']];

const clearOf = (e: Edge, u: number, w: number) => e.clear(u, w, 1.5);

function wingWall(k: Kit, w: Wall) {
  const { e, top, m, rows } = w, L = e.len, y0 = w.y0 ?? -3, pl = w.plinth ?? 3.9;
  const margin = Math.min(1.3, L / 4), span = L - 2 * margin, n = span < 1.2 ? 0 : Math.max(1, Math.round(span / (w.bay ?? 3.0))), bw = span / Math.max(n, 1);
  let us = Array.from({ length: n }, (_, i) => margin + bw * (i + 0.5));
  if (w.gap) { const per = w.gap, half = L / 2 - 0.9, st = (half - 1) / per; us = []; for (let i = 0; i < per; i++) us.push(1 + st * (i + 0.5), L - 1 - st * (per - i - 0.5)); }
  const cut = k.mid ? recessOf(e) : undefined;
  if (cut) k.on(e, () => pierced(k, m, box2(0, y0, L, top), [[box2(cut.u - 1.3, cut.y, cut.u + 1.3, cut.y + 3.1), 0.9]], 0.9));
  else k.wall(m, e, y0, top);
  k.on(e, () => {
    if (y0 < 0) {
      let a = 0;
      for (const b of [...e.doors.map((d) => d.u - 1.5).sort((p, q) => p - q), L]) {
        if (b > a + 0.05) { k.relief(base, a, -3, b, pl, 0.06); course(k, mould, a, b, pl, 0.32, 0.22, 0.05); }
        a = Math.max(a, b + 3.0);
      }
    }
    for (let i = 1; i < rows.length; i++) if (k.mid) course(k, mould, 0, L, rows[i][0] - 0.45, 0.26, 0.14, 0.05);
    course(k, mould, 0, L, top - 0.75, 0.4, 0.32, 0.1);
    dentils(k, mould, 0.1, L - 0.1, top - 1.03, 0.5, 0.26, 0.28);
    if (k.lo) {
      const N = us.length;
      if (N && rows.length) {
        const a = rows[0][0] - 0.6, b = rows[rows.length - 1][0] + rows[rows.length - 1][1] + 0.6, cnt = w.gap ? N + 1 : N;
        k.panel({ s: 'facade', c: glass.c, r: 0.3, m: 0.3, glow: 0.5 }, margin, a, L - margin, b, 0.12, [[0, 0], [cnt, 0], [cnt, rows.length], [0, rows.length]]);
      }
      return;
    }
    if (rows === OLD && us.length) impost(k, us, L, 0.9, OLD[1][0] + OLD[1][1] - 0.8);
    us.forEach((u, i) => {
      const free = clearOf(e, u, 1.4);
      if (y0 < 0 && free && w.every !== undefined && (w.every || i % 2 === 1) && us.length > 1) {
        k.at(0, 0, 0.06, 0, () => sash(k, u, pl - 2.4, w.every ? 1.05 : 1.1, 1.6, 1, mould, w.every ? frame : darkFrame));
      }
      for (const r of rows) if (free || r[0] > 5.2) opening(k, m, u, r);
    });
    if (k.hi && L > 9 && y0 < 0) {
      const pipes = [0.5, L - 0.5];
      if (w.every && us.length > 6) pipes.push((us[1] + us[2]) / 2, (us[us.length - 3] + us[us.length - 2]) / 2);
      for (const u of pipes) if (e.clear(u, 0.2, 1.8)) {
        k.box(M.iron, u - 0.06, 0, 0.24, u + 0.06, top - 1.5, 0.36, 'nbt');
        k.box(verd, u - 0.15, top - 1.55, 0, u + 0.15, top - 1.05, 0.42, 'n');
      }
    }
  });
}

let REC: { e: Edge; u: number; y: number } | undefined;
const recessOf = (e: Edge) => (REC?.e === e ? REC : undefined);

function leaves(k: Kit, u: number, y: number, w: number, h: number, z: number, leaf: Mat, n = 2) {
  k.panel(doorGlass, u - w / 2, y, u + w / 2, y + h, z);
  if (!k.hi) return;
  const lw = w / n, top = Math.min(h, 2.3);
  for (let i = 0; i < n; i++) {
    const a = u - w / 2 + i * lw, b = a + lw, t = y + top;
    k.relief(leaf, a, y, a + 0.12, t, 0.08, z); k.relief(leaf, b - 0.12, y, b, t, 0.08, z);
    k.relief(leaf, a + 0.12, y, b - 0.12, y + 0.3, 0.08, z); k.relief(leaf, a + 0.12, t - 0.12, b - 0.12, t, 0.08, z);
    k.relief(M.steel, a + 0.15, y + 1, b - 0.15, y + 1.06, 0.14, z);
  }
  if (h > top + 0.1) k.relief(leaf, u - w / 2, y + top, u + w / 2, y + top + 0.1, 0.08, z);
}

function porch(k: Kit, d: Door) {
  d.done = true;
  k.on(d.edge, () => {
    const u = d.u, g = groundAt(k, u, 2.5), y = g + 0.32, W = 1.6, P = 1.3, ev = y + 4.9, pk = ev + 1.3;
    const r = 0.8, spr = y + 2.4;
    k.solid(u - W, -3, 0, u + W, ev, P);
    k.at(u, 0, P, 0, () => {
      const o: P2[] = [[-W, -3], [W, -3], [W, ev], [0, pk], [-W, ev]];
      if (k.lo) { k.extrude(stone, o, -P, 0); k.archPanel(doorGlass, 0, y, 1.6, 3.2, 0.08); }
      else {
        pierced(k, stone, o, [[hole(k, 0, y, 1.6, spr), 0.8, tint(dress, 0.7)]], P, true);
        k.poly(doorGlass, at3(arc(0, spr, r, 8), -0.8));
        leaves(k, 0, y, 1.6, spr - y, -0.8, oak, 1);
        voussoirs(k, stone, 0, spr, r + 0.02, r + 0.5, 11, 0.1);
        if (k.hi) k.cbox(M.lamp, 0, spr + 0.2, -0.5, 0.2, 0.2, 0.2, '');
      }
      k.gable(tile, -W, -P, W, 0, ev, pk - ev + 0.06, 'z', stone, 0.15);
      for (const s of [-1, 1]) k.beam(dress, [s * (W + 0.15), ev - 0.05, 0.1], [0, pk + 0.07, 0.1], 0.45, 0.24);
      k.steps(M.concrete, 0, 2.4, y, 0.4);
      k.light([0, ev - 1, 1.2]);
    });
  });
}

function stoop(k: Kit, d: Door, m: Mat) {
  let y = 0;
  k.on(d.edge, () => { y = groundAt(k, d.u, 3) + 1.28; });
  k.door(d, { w: 1.8, h: 3.1, y, arch: true, trim, leaf: oak });
  k.on(d.edge, () => {
    const u = d.u;
    if (k.lo) k.archPanel(doorGlass, u, y, 1.8, 3.1, 0.08);
    k.at(0, 0, 0.02, 0, () => voussoirs(k, m, u, y + 2.2, 1.25, 1.65, 13, 0.1));
    const end = k.steps(stairM, u, 2.6, y, 1.1, 0.32), fg = k.terrain(u, end);
    if (end > 1.4) for (const s of [-1, 1]) k.rail(M.iron, [u + s * 1.2, y, 1.1], [u + s * 1.2, (Number.isFinite(fg) ? fg : 0) + 0.1, end - 0.2], 0.95);
    k.light([u, y + 3, 1.5], 0xffc98a, 0.9, 12);
  });
}

function wings(k: Kit, s: Site) {
  const E = (ax: number, az: number, bx: number, bz: number) => new Edge([ax, az], [bx, bz]);
  const linkW = -102.5, linkE = -92.5, backW = -108.6;
  const wN: Wall = { e: E(NX - 1.2, WZ0, WX, WZ0), top: EAVE, m: stone, rows: OLD, bay: 2.5, every: true };
  const wW: Wall = { e: E(WX, WZ0, WX, WZ1), top: EAVE, m: stone, rows: OLD, gap: 2, every: false };
  const wS: Wall = { e: E(WX, WZ1, CX0, WZ1), top: EAVE, m: stone, rows: OLD, every: false };
  const court: Wall = { e: E(CX0, WZ1, CX0, SZ - 1.5), top: EAVE, m: stone, rows: COURT, every: false };
  const qN: Wall = { e: E(CX0 + 0.5, QZ0, QX0, QZ0), top: LOW, m: warm, rows: SHORT, plinth: 3.6, every: false };
  const qE: Wall = { e: E(QX1, QZ1, QX1, CZ1), top: LOW, m: warm, rows: SHORT, plinth: 3.6, every: false, bay: 3 };
  const eS: Wall = { e: E(CX1, WZ1, EX, WZ1), top: EAVE, m: stone, rows: OLD, bay: 3.4 };
  const eE: Wall = { e: E(EX, WZ1, EX, EZ0), top: EAVE, m: stone, rows: OLD, gap: 2 };
  const walls: Wall[] = [
    wN, wW, wS, court, qN,
    { e: E(QX0, QZ0, QX0, QZ1), top: LOW, m: warm, rows: SHORT, plinth: 3.6, every: false },
    { e: E(QX0, QZ1, QX1, QZ1), top: LOW, m: warm, rows: SHORT, plinth: 3.6, every: false },
    qE,
    { e: E(CX1, CZ1, CX1, WZ1), top: EAVE, m: warm, rows: EAST, bay: 2.15, plinth: 3.5 },
    eS, eE,
    { e: E(EX, EZ0, TX + TB, EZ0), top: EAVE, m: stone, rows: OLD, bay: 2.5 },
  ];

  const kind = new Map<Door, 'porch' | 'flat' | 'stoop' | 'plain'>();
  const hosts = walls.map((w) => w.e);
  REC = undefined;
  for (const d of s.doors) {
    d.edge.doors = d.edge.doors.filter((q) => q !== d);
    const [x, z] = d.at;
    if (Math.abs(x - GX) < 8 && z < GZ + 4) { d.done = true; continue; }
    let best = hosts[0], bd = Infinity;
    const pad = (e: Edge) => Math.min(1.8, e.len / 2), fit = (e: Edge) => Math.max(pad(e), Math.min(e.len - pad(e), e.u(x, z)));
    for (const e of hosts) {
      const p = e.at(fit(e));
      const dist = Math.hypot(p[0] - x, p[1] - z) + (1 - (e.nx * d.home.nx + e.nz * d.home.nz)) * 3;
      if (dist < bd) { bd = dist; best = e; }
    }
    d.edge = best; d.u = fit(best);
    let t: 'porch' | 'flat' | 'stoop' | 'plain' = 'plain';
    if (Math.hypot(x + 112.5, z + 184) < 4) { d.edge = qN.e; d.u = qN.e.u(-114.6, QZ0); t = 'porch'; }
    else if (!REC && Math.hypot(x + 110.6, z + 207.8) < 4) { d.edge = court.e; d.u = 1.9; t = 'flat'; REC = { e: d.edge, u: d.u, y: groundAt(k, CX0 - 1.2, WZ1 + 1.9) }; }
    else if (Math.hypot(x + 81.6, z + 185.6) < 4) { d.edge = qE.e; d.u = qE.e.u(QX1, -185.8); t = 'stoop'; }
    else if ((best === wW.e || best === eE.e) && Math.abs(d.u - best.len / 2) < 2.4) d.u = best.len / 2 + (d.u < best.len / 2 ? -2.4 : 2.4);
    if (d.edge.doors.some((q) => Math.abs(q.u - d.u) < 3.4)) { d.done = true; continue; }
    d.edge.doors.push(d); kind.set(d, t);
  }

  const mass = (m: Mat, x0: number, z0: number, x1: number, z1: number, top: number, cap: Mat | null = null) => {
    k.box(m, x0, -3, z0, x1, top, z1, cap ? 'b' : 'bt', cap ?? undefined);
    k.solid(x0, -3, z0, x1, top, z1);
  };
  const i = 0.05;
  mass(stone, WX + i, WZ0 + i, CX0 + 1.5, WZ1 - i, EAVE - i);
  const rx = REC ? CX0 + 1.0 : CX0 + i, rz = WZ1 + 3.4;
  mass(stone, CX0 + i, EZ0 + i, CX1 - i, WZ1 + 0.4, EAVE - i);
  mass(stone, rx, WZ1 + 0.4, CX1 - i, rz, EAVE - i);
  mass(stone, CX0 + i, rz, CX1 - i, CZ1 - i, EAVE - i);
  mass(stone, CX1 - 1, EZ0 + i, EX - i, WZ1 - i, EAVE - i);
  mass(warm, QX0 + i, QZ0 + i, QX1 - i, QZ1 - i, LOW - i);
  mass(warm, -92, CZ1 + i, QX1 - i, QZ0 + 0.5, LOW - i);
  mass(stone, backW, CZ1 - 0.5, linkW, QZ0 + 0.5, LOW - 0.1);
  mass(stone, CX0, CZ1 - 2, backW, QZ0 + 0.02, 5.0, M.membrane);
  mass(warm, linkE, CZ1 - 0.5, -91.9, QZ0 + 0.5, LOW - 0.1);
  mass(warm, linkW, CZ1 - 0.5, linkE, QZ0 + 0.5, 5.4, M.membrane);
  k.wall(warm, E(QX1, CZ1, CX1, CZ1), -3, LOW);
  k.wall(stone, E(backW, CZ1, backW, QZ0), 5, LOW - 0.1);
  for (const w of walls) wingWall(k, w);
  wingWall(k, { e: E(linkW, CZ1, linkE, CZ1), top: EAVE, m: warm, rows: [[8.6, 2.6, 1.5, 'pair']], y0: 5 });
  wingWall(k, { e: E(linkE, CZ1, CX1, CZ1), top: EAVE, m: warm, rows: [], y0: LOW - 0.5 });
  wingWall(k, { e: E(CX0, CZ1, linkW, CZ1), top: EAVE, m: stone, rows: [], y0: LOW - 0.5 });
  wingWall(k, { e: E(linkE, QZ0, linkW, QZ0), top: LOW, m: warm, rows: [[8.4, 2.3, 1.5, 'pair']], y0: 5 });

  const wz = (WZ1 - WZ0) / 2, ez = (WZ1 - EZ0) / 2, qz = (QZ1 - QZ0) / 2;
  roof(k, WX, WZ0, GX, WZ1, EAVE, 4.6, 'x', wz, 0);
  roof(k, GX, EZ0, EX, WZ1, EAVE + 0.03, 3.9, 'x', 0, ez);
  const run = GX - CX0;
  k.quad(tile, [GX, PEAK, GZ + 0.5], [GX, PEAK, -221], [GX - GH, FOOT, -221], [GX - GH, FOOT, GZ + 0.5]);
  k.quad(tile, [GX, PEAK, -221], [GX, PEAK, GZ + 0.5], [GX + GH, FOOT, GZ + 0.5], [GX + GH, FOOT, -221]);
  if (k.mid) k.beam(ridgeM, [GX, PEAK + 0.05, GZ + 0.5], [GX, PEAK + 0.05, -221], 0.28);
  roof(k, CX0, -221, GX + run, CZ1, EAVE, PEAK - EAVE, 'z', 0, run * 0.85, { over: 0.35, end: stone });
  for (const sg of [-1, 1]) {
    const x = GX + sg * GH;
    k.polyTo(stone, [[x, EAVE, GZ + 1], [x, EAVE, -221], [x, FOOT, -221], [x, FOOT, GZ + 1]], [sg, 0, 0]);
  }
  roof(k, -102, -220.5, CX1, CZ1, EAVE + 0.06, DECK - EAVE - 0.06, 'z', 6, 6, { over: 0.35, flat: 4.6, top: deck });
  if (k.mid) k.parapet(ridgeM, rect(-102 + 4.6, -214.5, CX1 - 4.6, CZ1 - 6), DECK - 0.1, 0.4, 0.3);
  k.cap(deck, rect(-96, TZ + TH, TX + TH, EZ0 + 1), EAVE + 0.08);
  roof(k, QX0, QZ0, QX1, QZ1, LOW, 3.7, 'x', qz, qz);
  roof(k, backW, CZ1 - 3, linkW, QZ0 + 4, LOW - 0.1, 1.6, 'z', 0, 0, { over: 0.2 });
  k.box(warm, linkE, LOW - 0.2, CZ1, QX1, LOW + 0.15, QZ0 + 0.4, 'b', M.membrane);
  if (k.mid) k.box(mould, QX1 - 0.3, LOW, CZ1, QX1 + 0.05, LOW + 0.5, QZ0 + 0.2);
  vent(k, -116.5, EAVE + 4.6 * (2.6 / wz), WZ0 + 2.6, 0, -1);
  vent(k, CX0 + 4, EAVE + 4 * SLOPE, -200, -1, 0);
  const vx = CX1 - 3.2, vy = EAVE + 0.06 + ((DECK - EAVE) * 3.2) / 4.6;
  vent(k, vx, vy, CZ1 - 11, 1, 0, 1.4, 0.8); vent(k, vx, vy, WZ1 + 5, 1, 0, 1.4, 0.8);

  for (const [x, z, sg] of [[WX, (WZ0 + WZ1) / 2, 1], [EX, (EZ0 + WZ1) / 2, -1]] as const) {
    const a = x - sg * 0.3, b = x + sg * 1.0;
    k.box(stone, a, -3, z - 0.8, b, 8.8, z + 0.8);
    k.box(stone, x - sg * 0.2, 8.8, z - 0.65, b, 18.6, z + 0.65);
    if (k.mid) k.box(mould, a - sg * 0.06, 8.7, z - 0.86, b, 8.95, z + 0.86);
    k.box(mould, x - sg * 0.28, 18.2, z - 0.73, b + sg * 0.08, 18.4, z + 0.73, '');
    k.solid(a, -3, z - 0.8, b, 18.6, z + 0.8);
  }

  for (const w of walls) for (const d of w.e.doors) {
    const t = kind.get(d) ?? 'plain';
    switch (t) {
      case 'porch': porch(k, d); break;
      case 'stoop': stoop(k, d, w.m); break;
      case 'flat':
        if (REC) stepFree(k, d, REC.y);
        break;
      case 'plain': {
        let y = 0;
        k.on(d.edge, () => { y = groundAt(k, d.u, 2) + 0.48; });
        k.door(d, { w: 1.9, h: 3.2, y, arch: true, trim, leaf: oak });
        k.on(d.edge, () => { k.steps(M.concrete, d.u, 3.0, y, 0.9); });
        break;
      }
      default: { const never: never = t; return never; }
    }
  }
}

function stepFree(k: Kit, d: Door, y: number) {
  d.done = true;
  k.on(d.edge, () => {
    const u = d.u;
    if (k.lo) { k.panel(doorGlass, u - 1.3, y, u + 1.3, y + 3.1, 0.08); k.solid(u - 1.4, -3, -1, u + 1.4, y, 0); return; }
    k.panel(dark, u - 1.3, y, u + 1.3, y + 3.1, -0.9);
    leaves(k, u, y, 1.8, 2.6, -0.86, M.darkFrame);
    k.relief(trim, u - 1.7, y - 1, u - 1.3, y + 3.1, 0.15); k.relief(trim, u + 1.3, y - 1, u + 1.7, y + 3.1, 0.15);
    k.relief(trim, u - 1.8, y + 3.1, u + 1.8, y + 3.55, 0.22);
    k.relief(dress, u - 1.9, y + 3.55, u + 1.9, y + 3.7, 0.32);
    if (k.hi) k.cbox(M.lamp, u, y + 3.0, -0.45, 0.5, 0.08, 0.3, '');
    k.light([u, y + 3, 1.2], 0xffc98a, 0.9, 12);
  });
}

export default {
  key: 'altgeld',
  name: 'Altgeld Hall',
  ref: [-126.7, -230.9, -75.6, -172.1],
  match: /^(the )?(john p(eter)? )?altgeld( hall)?$/,
  alias: ['altgeld_hall'],
  height: 32,
  range: 1.3,
  ownCollision: true,
  view: [-0.6, -1],
  doors: [{ at: [GX, -230], main: true }, { at: [-112.5, -184.3] }, { at: [-111.1, -207.8] }, { at: [-81.1, -185.6] }],
  doorStyle: { arch: true, trim, leaf: oak },
  build(k, s) {
    tower(k);
    front(k);
    turretNW(k);
    turretStair(k);
    wings(k, s);
  },
} satisfies Model;
