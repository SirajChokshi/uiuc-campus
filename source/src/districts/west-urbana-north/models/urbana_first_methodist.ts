import { Edge, M, mat, rect, sides, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const stone = mat('stone', 0xb4b0a8);
const trim = mat('plain', 0xbdb9b0);
const shadeStone = mat('plain', 0x8f8b84);
const bandStone = mat('plain', 0x77756f);
const roof = mat('tile', 0x9a4c3c, { r: 0.8 });
const ridgeCap = mat('plain', 0x7c3e32, { r: 0.7 });
const gutter = mat('plain', 0x4e3a36, { r: 0.55, m: 0.3 });
const deck = mat('concrete', 0x8a8986);
const trace = mat('plain', 0xb3b2ac, { r: 0.6 });
const lead = mat('plain', 0x56585d, { r: 0.6 });
const dusk = mat('glass', 0x2f343d, { r: 0.4, m: 0.2, glow: 0.4 });
const dusk2 = mat('plain', 0x383c46, { r: 0.4, glow: 0.35 });
const glass = mat('glass', 0x4a5563, { r: 0.5, m: 0.15 });
const blue = mat('plain', 0x62708c, { r: 0.4, glow: 0.4 });
const blue2 = mat('plain', 0x52607f, { r: 0.4, glow: 0.35 });
const blue3 = mat('plain', 0x3c4868, { r: 0.4, glow: 0.3 });
const smoke = mat('plain', 0x4c535e, { r: 0.4, glow: 0.35 });
const belfryDark = mat('plain', 0x262c38);
const belfryOpen = mat('plain', 0x4a5468);
const wood = mat('wood', 0x5a3822);
const woodDark = mat('wood', 0x3a2416);
const redWood = mat('wood', 0x6a3a2c);
const verd = mat('plain', 0x4f7c6c, { r: 0.55, m: 0.3 });
const paving = mat('concrete', 0xa8a49b);

const XW = 1574.3, ZN = -322.6, ZV = -323.0, XV = 1579.2;
const TX0 = 1600.0, TX1 = 1608.2, TZ0 = -331.1, TZ1 = -322.9;
const RX0 = 1608.2, RX1 = 1620.8, RZ0 = -345.5, RZ1 = -308.6;
const LX0 = 1601.4, LZ1 = -304.8;
const SX0 = 1606.0, SX1 = 1620.8, SZ1 = -281.9;
const RC = (RX0 + RX1) / 2, TZC = (TZ0 + TZ1) / 2;

const EAVE = 12.6, RIDGE = 18.4, BELT = 3.0;
const LEAVE = 10.4, LRIDGE = 14.4, LINK = 11.6;
const BELFRY = 15.0, DECK = 25.3, TOP = 27.0;

const v3 = (p: P2, z: number): V3 => [p[0], p[1], z];

function head(c: number, ys: number, w: number, rise: number, n: number): P2[] {
  const a = w / 2, R = (a * a + rise * rise) / (2 * a), span = Math.atan2(rise, R - a), o: P2[] = [];
  for (let i = 0; i <= n; i++) { const t = (span * i) / n; o.push([c + a - R + R * Math.cos(t), ys + R * Math.sin(t)]); }
  for (let i = n - 1; i >= 0; i--) { const t = (span * i) / n; o.push([c - a + R - R * Math.cos(t), ys + R * Math.sin(t)]); }
  return o;
}
const arch = (c: number, y: number, w: number, h: number, rise: number, n: number): P2[] => [[c - w / 2, y], [c + w / 2, y], ...head(c, y + h - rise, w, rise, n)];
const fill = (k: Kit, m: Mat, p: P2[], z: number) => k.poly(m, p.map((q) => v3(q, z)));

function strip(k: Kit, m: Mat, I: P2[], O: P2[], z: number, solid = true) {
  for (let i = 0; i < I.length - 1; i++) {
    k.quad(m, v3(I[i], z), v3(O[i], z), v3(O[i + 1], z), v3(I[i + 1], z));
    if (!solid) continue;
    k.quad(m, v3(I[i], z), v3(I[i + 1], z), v3(I[i + 1], 0), v3(I[i], 0));
    k.quad(shadeStone, v3(O[i], 0), v3(O[i + 1], 0), v3(O[i + 1], z), v3(O[i], z));
  }
}
function surround(k: Kit, m: Mat, c: number, y: number, w: number, h: number, rise: number, t: number, z: number, n: number) {
  const ys = y + h - rise;
  strip(k, m, [[c + w / 2, y], ...head(c, ys, w, rise, n), [c - w / 2, y]], [[c + w / 2 + t, y], ...head(c, ys, w + 2 * t, rise + t, n), [c - w / 2 - t, y]], z, k.hi);
}
function hood(k: Kit, c: number, y: number, w: number, h: number, rise: number, z: number) {
  const ys = y + h - rise;
  strip(k, shadeStone, head(c, ys, w, rise, 5), head(c, ys, w + 0.24, rise + 0.12, 5), z);
  for (const s of [-1, 1]) k.cbox(shadeStone, c + s * (w / 2 + 0.06), ys - 0.25, z / 2, 0.2, 0.25, z, 'n');
}
const hbar = (k: Kit, c: number, y: number, w: number, t: number, z = 0.08, m = trace) => k.panel(m, c - w / 2, y - t / 2, c + w / 2, y + t / 2, z);
const vbar = (k: Kit, x: number, y0: number, y1: number, t: number, z = 0.08, m = trace) => k.panel(m, x - t / 2, y0, x + t / 2, y1, z);

const archlet = (k: Kit, m: Mat, x: number, y0: number, aw: number, ar: number, th: number, n = 2) => {
  const I = head(x, y0, aw, ar, n);
  strip(k, m, I, I.map(([a, b]): P2 => [a, b + th]), 0.085, false);
};

function tracery(k: Kit, c: number, y: number, w: number, h: number, rise: number, n: number, rows: number[], t = 0.11, bar = trace) {
  const ys = y + h - rise, a = w / 2, R = (a * a + rise * rise) / (2 * a), lw = w / n;
  const topAt = (x: number) => ys + Math.sqrt(Math.max(0, R * R - (R - a + Math.abs(x - c)) ** 2));
  if (!k.hi) {
    if (k.mid) {
      hbar(k, c, ys, w, t * 1.4, 0.08, bar);
      for (let i = 1; i < n; i++) vbar(k, c - a + lw * i, y, topAt(c - a + lw * i), t * 1.3, 0.08, bar);
      for (const r of rows) hbar(k, c, r, w, t * 1.4, 0.08, bar);
    }
    return;
  }
  hbar(k, c, ys, w, t * 1.3, 0.08, bar); hbar(k, c, y + t / 2, w, t, 0.08, bar);
  for (const r of rows) hbar(k, c, r, w, t * 1.2, 0.08, bar);
  for (let i = 0; i <= n; i++) {
    const x = c - a + lw * i, e = i === 0 ? t / 2 : i === n ? -t / 2 : 0;
    vbar(k, x + e, y, topAt(x + e), t, 0.08, bar);
    if (i === n) break;
    const m = x + lw / 2, lr = lw * 0.8;
    archlet(k, bar, m, ys - lr, lw, lr, t * 1.3, 3);
    if (topAt(m) > ys + 0.5) {
      vbar(k, m, ys, topAt(m), t * 0.7, 0.08, bar);
      for (const d of [-0.25, 0.25]) {
        const q = m + d * lw, room = topAt(q + Math.sign(q - c) * lw * 0.2) - ys;
        for (let yy = ys + lw * 0.55; yy + lw * 0.5 < ys + room; yy += lw * 1.25) archlet(k, bar, q, yy, lw / 2, lw * 0.4, t * 0.85);
      }
    }
  }
}

function greatWindow(k: Kit, c: number, y: number, w: number, h: number) {
  const rise = w * 0.85, seg = k.pick(8, 4, 2), n = 5, lw = w / n, ys = y + h - rise;
  fill(k, dusk, arch(c, y, w, h, rise, seg), k.lo ? 0.1 : 0.04);
  if (k.lo) return;
  const tr = y + (ys - y) * 0.36;
  surround(k, trim, c, y, w, h, rise, 0.24, 0.34, seg);
  tracery(k, c, y, w, h, rise, n, [tr], 0.09, lead);
  k.relief(trim, c - w / 2 - 0.24, y - 0.2, c + w / 2 + 0.24, y, 0.36);
  if (!k.hi) return;
  hood(k, c, y, w + 0.46, h + 0.23, rise + 0.23, 0.4);
  for (let i = 0; i < n; i++) {
    const x = c - w / 2 + lw * (i + 0.5);
    fill(k, dusk2, arch(x, y + 0.15, lw * 0.62, ys - y - 0.35, lw * 0.55, 2), 0.06);
  }
  hbar(k, c, (tr + ys) / 2 - 0.2, w, 0.04, 0.075, lead);
}

function smallLight(k: Kit, c: number, y: number, w: number, h: number) {
  const rise = w * 0.95, seg = k.pick(5, 3, 1), ys = y + h - rise;
  fill(k, smoke, arch(c, y, w, h, rise, seg), k.lo ? 0.1 : 0.04);
  if (k.lo) return;
  surround(k, trim, c, y, w, h, rise, 0.16, 0.2, seg);
  k.relief(trim, c - w / 2 - 0.16, y - 0.14, c + w / 2 + 0.16, y, 0.22);
  vbar(k, c, y, ys, 0.1);
  if (!k.hi) return;
  hood(k, c, y, w + 0.3, h + 0.15, rise + 0.15, 0.26);
  for (const s of [-1, 1]) archlet(k, trace, c + s * w / 4, ys - 0.1, w / 2, w * 0.5, 0.1, 3);
  vbar(k, c, ys + w * 0.35, y + h, 0.07);
}

function lancet(k: Kit, c: number, y: number, w: number, h: number) {
  const n = 3, rise = w * 0.9, seg = k.pick(5, 3, 1), lw = w / n;
  fill(k, blue, arch(c, y, w, h, rise, seg), k.lo ? 0.1 : 0.04);
  if (k.lo) return;
  const ys = y + h - rise, tr = y + (ys - y) * 0.3;
  surround(k, trim, c, y, w, h, rise, 0.2, 0.18, seg);
  tracery(k, c, y, w, h, rise, n, [tr], 0.11);
  k.relief(shadeStone, c - w / 2 - 0.22, y - 0.2, c + w / 2 + 0.22, y, 0.24);
  if (!k.hi) return;
  hood(k, c, y, w + 0.38, h + 0.19, rise + 0.19, 0.25);
  for (let i = 0; i < n; i++) {
    const x = c - w / 2 + lw * (i + 0.5), y0 = tr + 0.2, y1 = ys - 0.25, q = y1 - y0;
    fill(k, blue2, arch(x, y0, lw * 0.62, q, lw * 0.5, 2), 0.055);
    k.panel(blue3, x - lw * 0.09, y0 + q * 0.3, x + lw * 0.09, y0 + q * 0.62, 0.065);
    k.panel(blue2, x - lw * 0.3, y + 0.2, x + lw * 0.3, tr - 0.2, 0.055);
    k.panel(blue3, x - lw * 0.08, y + (tr - y) * 0.3, x + lw * 0.08, y + (tr - y) * 0.7, 0.065);
  }
}

function sash(k: Kit, c: number, y: number, w: number, h: number, cols = 2, label = true) {
  const x0 = c - w / 2, x1 = c + w / 2, y1 = y + h;
  k.panel(k.glassFor({ glass, lit: 0.25 }), x0, y, x1, y1, k.lo ? 0.1 : 0.04);
  if (k.lo) return;
  if (!k.hi) { vbar(k, c, y, y1, 0.14); hbar(k, c, y + h * 0.62, w, 0.12); return; }
  const t = 0.09;
  hbar(k, c, y + t / 2, w, t); hbar(k, c, y1 - t / 2, w, t); hbar(k, c, y + h * 0.62, w, t * 0.8);
  for (let i = 0; i <= cols; i++) vbar(k, Math.min(x1 - t / 2, Math.max(x0 + t / 2, x0 + (w * i) / cols)), y, y1, i % cols ? t * 1.3 : t);
  k.relief(trim, x0 - 0.14, y, x0, y1, 0.16); k.relief(trim, x1, y, x1 + 0.14, y1, 0.16);
  k.relief(shadeStone, x0 - 0.18, y - 0.14, x1 + 0.18, y, 0.2);
  k.relief(trim, x0 - 0.14, y1, x1 + 0.14, y1 + 0.14, 0.16);
  if (!label) return;
  k.relief(shadeStone, x0 - 0.28, y1 + 0.14, x1 + 0.28, y1 + 0.3, 0.22);
  for (const x of [x0 - 0.28, x1 + 0.14]) k.relief(shadeStone, x, y1 - 0.45, x + 0.14, y1 + 0.14, 0.22);
}

function buttress(k: Kit, c: number, w: number, steps: P2[], y0 = -3) {
  const a = c - w / 2, b = c + w / 2;
  if (k.lo) return k.box(stone, a, y0, 0, b, steps[steps.length - 1][0], steps[1][1], 'bnt');
  steps.forEach(([y1, d], i) => {
    const next = steps[i + 1]?.[1] ?? 0, r = Math.min(0.55, (d - next) * 1.6);
    k.box(stone, a, y0, 0, b, y1, d, 'bnt');
    k.quad(bandStone, [a, y1, d], [b, y1, d], [b, y1 + r, next], [a, y1 + r, next]);
    if (k.hi && y1 - y0 > 1.5) {
      const yb = y1 - 0.6;
      k.quad(bandStone, [a, yb, d + 0.1], [b, yb, d + 0.1], [b, yb + 0.3, d], [a, yb + 0.3, d]);
      k.panel(shadeStone, a, yb - 0.08, b, yb, d + 0.1);
      k.poly(shadeStone, [[b, yb - 0.08, d + 0.1], [b, yb - 0.08, d], [b, yb + 0.3, d], [b, yb, d + 0.1]]);
      k.poly(shadeStone, [[a, yb - 0.08, d], [a, yb - 0.08, d + 0.1], [a, yb, d + 0.1], [a, yb + 0.3, d]]);
    }
    if (k.hi) {
      k.poly(stone, [[b, y1, d], [b, y1, next], [b, y1 + r, next]]);
      k.poly(stone, [[a, y1, next], [a, y1, d], [a, y1 + r, next]]);
    }
    y0 = y1;
  });
}

function lantern(k: Kit, x: number, y: number, z: number) {
  if (k.lo) return;
  k.cbox(verd, x, y - 0.3, z + 0.14, 0.22, 0.07, 0.22, k.hi ? '' : 'b');
  k.cbox(M.lamp, x, y - 0.23, z + 0.14, 0.18, 0.36, 0.18, 'bt');
  if (k.hi) k.cone(verd, x, y + 0.13, z + 0.14, 0.17, 0.24, 6);
}

function stile(k: Kit, c: number, w: number, y: number, top: number, d: number) {
  k.extrude(trim, [[c - w / 2, y], [c + w / 2, y], [c + w / 2, top], [c, top + w * 0.8], [c - w / 2, top]], 0, d);
}

function stairs(k: Kit, c: number, w: number, y: number, g: number, d0: number) {
  const rise = Math.max(0.15, y - g), n = Math.max(1, Math.round(rise / 0.16)), run = 0.33, end = d0 + n * run, a = c - w / 2, b = c + w / 2, lo = g - 1;
  k.box(paving, a, lo, 0, b, y, d0, 'bn');
  k.solid(a, lo, 0, b, y, d0);
  k.ramp(a, b, d0, end, y, g);
  if (k.lo) k.quad(paving, [a, g, end], [b, g, end], [b, y, d0], [a, y, d0]);
  else for (let i = 1; i < n; i++) k.box(paving, a, lo, d0 + (i - 1) * run, b, y - (rise * i) / n, d0 + i * run, 'bn');
  if (k.lo) for (const x of [a, b]) k.polyTo(paving, [[x, lo, 0], [x, g, end], [x, y, d0], [x, y, 0]], [x < c ? -1 : 1, 0, 0]);
  return end;
}

function portal(k: Kit, c: number, y: number, w: number, h: number, headM: Mat) {
  const rise = w * 0.4, top = y + h, seg = k.pick(5, 3, 2), lh = h - rise - 0.1;
  fill(k, headM, arch(c, y, w, h, rise, seg), 0.05);
  k.panel(wood, c - w / 2, y, c + w / 2, y + lh, 0.07);
  if (k.lo) return top;
  surround(k, trim, c, y, w, h, rise, 0.36, 0.34, seg);
  if (!k.hi) return top;
  surround(k, tint(trim, 0.93), c, y, w, h, rise, 0.16, 0.42, seg);
  for (const s of [-1, 1]) k.relief(trim, c + s * w / 2, y + h - rise - 0.16, c + s * (w / 2 + 0.38), y + h - rise, 0.45);
  k.relief(woodDark, c - 0.05, y, c + 0.05, y + lh, 0.08, 0.06);
  k.relief(woodDark, c - w / 2, y + lh - 0.08, c + w / 2, y + lh + 0.08, 0.08, 0.05);
  for (const s of [-1, 1]) {
    const o = c + s * w / 2, i = c + s * 0.5;
    for (const yy of [0.35, lh - 0.5]) k.panel(M.iron, Math.min(o, i), y + yy, Math.max(o, i), y + yy + 0.08, 0.09);
    k.relief(M.iron, c + s * 0.14 - 0.03, y + 0.9, c + s * 0.14 + 0.03, y + 1.4, 0.08, 0.1);
    for (const f of [0.3, 0.55, 0.8]) vbar(k, c + s * (w / 2) * f, y + 0.5, y + lh - 0.6, 0.05, 0.09, woodDark);
  }
  for (let i = -2; i <= 2; i++) {
    const x = c + i * w * 0.17, gh = rise * (0.95 - Math.abs(i) * 0.22);
    fill(k, { ...glass, c: 0x8a8478, glow: 0.8 }, arch(x, y + lh + 0.12, 0.15, gh * 0.85, 0.12, 1), 0.07);
  }
  return top;
}

function mainPortal(k: Kit, c: number, g: number) {
  const y = g + 1.25, w = 2.3, hw = 1.75;
  const top = portal(k, c, y, w, 3.6, redWood);
  const end = stairs(k, c, 4.6, y, g, 1.4);
  for (const s of [-1, 1]) {
    k.box(stone, c + s * 2.3, g - 1, 0, c + s * 2.75, y + 0.55, end, 'bn');
    k.solid(c + s * 2.3, g - 1, 0, c + s * 2.75, y + 0.55, end);
    if (k.mid) k.box(trim, c + s * 2.25, y + 0.55, 0, c + s * 2.8, y + 0.7, end + 0.05, 'n');
    if (k.mid) { stile(k, c + s * hw, 0.6, y, top + 2.0, 0.4); lantern(k, c + s * hw, y + 2.1, 0.4); }
    k.rail(M.iron, [c + s * 0.9, y, 1.5], [c + s * 0.9, g + 0.1, end], 0.9);
    sash(k, c + s * 0.8, top + 2.05, 0.9, 1.6, 1, false);
  }
  if (k.lo) return;
  k.light([c, y + 2.8, 1.6]);
  k.relief(tint(trim, 0.88), c - 1.45, top - 1, c + 1.45, top + 1.75, 0.03);
  k.relief(shadeStone, c - 1.5, top + 0.45, c + 1.5, top + 0.65, 0.24);
  k.relief(shadeStone, c - 1.5, top + 1.65, c + 1.5, top + 1.85, 0.24);
  k.sign({ text: 'FIRST METHODIST\nEPISCOPAL CHURCH', fg: 0x5d574c, font: 'serif' }, c, top + 1.15, 2.7, 0.85, 0.05);
  if (k.hi) {
    const yl = top + 3.79;
    k.relief(shadeStone, c - 1.53, yl, c + 1.53, yl + 0.16, 0.22);
    for (const x of [c - 1.53, c + 1.39]) k.relief(shadeStone, x, yl - 0.6, x + 0.14, yl, 0.22);
  }
  if (k.hi) for (const s of [-1, 1]) {
    const disc = (r: number): P2[] => Array.from({ length: 10 }, (_, i) => [c + s * 1.17 + Math.cos(i * 0.6283) * r, top + 0.14 + Math.sin(i * 0.6283) * r]);
    k.extrude(shadeStone, disc(0.25), 0, 0.1); fill(k, trim, disc(0.18), 0.12);
  }
}

function sidePortal(k: Kit, c: number, g: number) {
  const y = g + 0.48, w = 2.0, hw = 1.6, top = portal(k, c, y, w, 3.4, woodDark);
  stairs(k, c, 3.2, y, g, 0.8);
  if (k.lo) return;
  const line: P2[] = [[c + hw, top + 0.35], [c + 0.4, top + 0.85], [c + 0.4, top + 1.3], [c - 0.4, top + 1.3], [c - 0.4, top + 0.85], [c - hw, top + 0.35]];
  k.extrude(tint(stone, 0.92), [[c - hw, top - 1.2], [c + hw, top - 1.2], ...line], 0, 0.03);
  strip(k, shadeStone, line, line.map(([x, yy], i): P2 => [x + (i === 1 || i === 2 ? 0.16 : i === 3 || i === 4 ? -0.16 : 0), yy + 0.18]), 0.2, k.hi);
  for (const s of [-1, 1]) { stile(k, c + s * hw, 0.42, y, top + 0.5, 0.42); lantern(k, c + s * hw, y + 2.0, 0.42); }
  k.light([c, y + 2.6, 1.4], 0xffc98a, 0.8, 10);
}

function plainDoor(k: Kit, c: number, g: number) {
  const y = g + 0.05, w = 1.1, h = 2.3;
  k.panel(glass, c - w / 2, y, c + w / 2, y + h, 0.05);
  k.box(paving, c - 0.9, g - 1, 0, c + 0.9, y, 0.6, 'bn');
  if (k.lo) return;
  for (const s of [-1, 1]) k.relief(trim, c + s * w / 2, y, c + s * (w / 2 + 0.2), y + h, 0.2);
  k.relief(trim, c - w / 2 - 0.2, y + h, c + w / 2 + 0.2, y + h + 0.25, 0.2);
  if (!k.hi) return;
  for (const s of [-1, 1]) vbar(k, c + s * (w / 2 - 0.05), y, y + h, 0.1);
  for (const yy of [0.1, 1.0, h - 0.05]) hbar(k, c, y + yy, w, 0.1);
}

function gableEnd(k: Kit, e: Edge, y: number, top: number, shoulder: number) {
  const L = e.len, c = L / 2;
  k.on(e, () => {
    k.extrude(stone, [[0, y], [L, y], [L, y + shoulder], [L - 0.8, y + shoulder], [c, top], [0.8, y + shoulder], [0, y + shoulder]], -0.45, 0, [], true);
    if (!k.mid) return;
    for (const s of [-1, 1]) {
      const u = c + s * (c - 0.8);
      k.beam(trim, [u, y + shoulder + 0.05, -0.2], [c, top + 0.05, -0.2], 0.7, 0.2);
      k.box(trim, Math.min(u, u + s * 0.85), y + shoulder, -0.5, Math.max(u, u + s * 0.85), y + shoulder + 0.15, 0.12);
    }
  });
}

function pitched(k: Kit, x0: number, z0: number, x1: number, z1: number, y: number, top: number, axis: 'x' | 'z') {
  const half = (axis === 'x' ? z1 - z0 : x1 - x0) / 2, L = (axis === 'x' ? x1 - x0 : z1 - z0) / 2, h = top - y, o = 0.3, yo = (-o * h) / half;
  k.at((x0 + x1) / 2, y, (z0 + z1) / 2, axis === 'x' ? 0 : Math.PI / 2, () => {
    const w = half + o;
    k.quad(roof, [-L, yo, w], [L, yo, w], [L, h, 0], [-L, h, 0]);
    k.quad(roof, [L, yo, -w], [-L, yo, -w], [-L, h, 0], [L, h, 0]);
    k.poly(stone, [[L, yo, w], [L, yo, -w], [L, h, 0]]);
    k.poly(stone, [[-L, yo, -w], [-L, yo, w], [-L, h, 0]]);
    k.quad(gutter, [-L, yo, -w], [L, yo, -w], [L, yo, w], [-L, yo, w]);
    if (!k.mid) return;
    k.box(ridgeCap, -L, h - 0.12, -0.14, L, h + 0.1, 0.14);
    for (const s of [-1, 1]) k.box(gutter, -L, yo - 0.22, s * (w - 0.3), L, yo + 0.04, s * (w + 0.08));
  });
}

function belfryWin(k: Kit, c: number) {
  const y = BELFRY + 0.2, w = 2.25, h = 9.0, rise = 2.1, ys = y + h - rise, mid = 19.5, seg = k.pick(5, 3, 1), lw = w / 3;
  fill(k, belfryDark, arch(c, y, w, h, rise, seg), 0.04);
  for (const [i, y0, y1] of [[-1, 16.2, 17.3], [0, 18.0, 18.9], [1, 20.0, 20.8], [-1, 21.0, 21.6]]) k.panel(belfryOpen, c + i * lw - lw * 0.3, y0, c + i * lw + lw * 0.3, y1, 0.06);
  hbar(k, c, mid, w, 0.45, 0.1);
  if (k.lo) { vbar(k, c, y, ys, 0.3, 0.12); return; }
  surround(k, trim, c, y, w, h, rise, 0.14, 0.22, seg);
  tracery(k, c, y, w, h, rise, 3, [17.4, (mid + ys) / 2 - 0.3], 0.14);
  for (const s of [-1, 1]) k.relief(trace, c + s * w / 6 - 0.08, y, c + s * w / 6 + 0.08, ys, 0.1, 0.04);
  k.relief(trace, c - w / 2, mid - 0.22, c + w / 2, mid + 0.22, 0.1, 0.04);
  if (!k.hi) return;
  hood(k, c, y, w + 0.26, h + 0.13, rise + 0.13, 0.26);
  for (const i of [-1, 0, 1]) archlet(k, trace, c + i * lw, mid - 0.8, lw, 0.55, 0.16);
}

function towerLight(k: Kit, c: number) {
  smallLight(k, c, 12.1, 0.9, 1.7);
  if (k.hi) k.panel(tint(trim, 0.95), c - 0.6, 10.4, c + 0.6, 11.9, 0.03);
}

function tower(k: Kit, g: number) {
  const S = sides(TX0, TZ0, TX1, TZ1), H = (TX1 - TX0) / 2, cx = TX0 + H;
  k.prism(stone, rect(TX0, TZ0, TX1, TZ1), -3, DECK, deck);
  k.solid(TX0, -3, TZ0, TX1, DECK, TZ1);
  k.prism(stone, [rect(TX0, TZ0, TX1, TZ1), rect(TX0 + 0.4, TZ0 + 0.4, TX1 - 0.4, TZ1 - 0.4)], DECK, TOP - 0.6);
  for (const e of Object.values(S)) k.on(e, () => {
    const L = e.len, c = L / 2, open = e.side === 'W' || e.side === 'N', y0 = open ? -3 : 10;
    if (open) towerLight(k, c);
    if (e.side === 'W') mainPortal(k, c, g);
    for (const s of [-1, 1]) belfryWin(k, c + s * 1.28);
    k.relief(trim, 0.6, BELFRY - 0.25, L - 0.6, BELFRY + 0.05, 0.25);
    if (k.lo) { k.panel(stone, 0, TOP - 0.6, L, TOP - 0.2, 0); return; }
    k.relief(shadeStone, 0.8, DECK, L - 0.8, DECK + 0.22, 0.12);
    for (let i = -2; i <= 2; i++) {
      const u = c + i * 1.15 + Math.sign(i) * 0.12, hw = i === 0 ? 0.55 : 0.33;
      k.box(stone, u - hw, TOP - 0.6, -0.4, u + hw, TOP, 0);
      if (k.hi) {
        k.box(trim, u - hw - 0.03, TOP, -0.43, u + hw + 0.03, TOP + 0.1, 0.03, 'b');
        k.panel(tint(trim, 0.9), u - hw + 0.12, DECK + 0.45, u + hw - 0.12, TOP - 0.2, 0.03);
        if (i < 2) k.panel(tint(trim, 0.9), u + hw + 0.1, DECK + 0.45, c + (i + 1) * 1.15 + Math.sign(i + 1) * 0.12 - (i === -1 ? 0.55 : 0.33) - 0.1, TOP - 0.8, 0.03);
      }
    }
    k.relief(trim, c - 0.1, BELFRY + 0.05, c + 0.1, TOP + 0.2, 0.24);
    if (k.hi) k.cone(trim, c, TOP + 0.2, 0.05, 0.2, 0.55, 4, true);
    for (const s of [-1, 1]) {
      const corner = c + s * (c - 0.55);
      buttress(k, corner, 1.05, [[8, 0.85], [BELFRY, 0.62], [19.4, 0.42], [22.6, 0.24]], y0);
      if (k.hi) {
        const u = corner;
        k.extrude(trim, [[u - 0.32, 22.9], [u + 0.32, 22.9], [u + 0.32, 24.6], [u, 25.8], [u - 0.32, 24.6]], 0, 0.16);
        fill(k, shadeStone, [[u - 0.16, 23.2], [u + 0.16, 23.2], [u + 0.16, 24.5], [u, 25.1], [u - 0.16, 24.5]], 0.18);
        fill(k, trim, [[u - 0.4, 21.6], [u + 0.4, 21.6], [u + 0.4, 22.2], [u, 22.9], [u - 0.4, 22.2]], 0.25);
        k.panel(shadeStone, u - 0.2, 20.2, u + 0.2, 21.5, 0.24);
      }
    }
  });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = cx + sx * (H - 0.45), z = TZC + sz * (H - 0.45);
    k.cbox(stone, x, DECK, z, 1.2, 2.5, 1.2, 'bt');
    k.lathe(tint(trim, 0.92), x, DECK + 2.5, z, [[0.8, 0], [0.08, 2.1]], 4, { flat: true, a0: Math.PI / 4, a1: Math.PI * 2 + Math.PI / 4 });
    if (k.mid) k.cbox(trim, x, DECK + 2.4, z, 1.32, 0.18, 1.32, '');
    if (k.hi) {
      k.ball(trim, x, DECK + 4.65, z, 0.13, 0.22, 0.13, 6);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a);
        for (const [yy, r] of [[3.2, 0.4], [3.8, 0.25]]) k.cbox(trim, x + ca * r, DECK + yy, z + sa * r, 0.14, 0.16, 0.14, '');
        k.face(x + ca * 0.6, z + sa * 0.6, ca, sa, () => fill(k, shadeStone, arch(0, DECK + 0.9, 0.5, 1.2, 0.45, 2), 0.02));
      }
    }
  }
}

export default {
  key: 'urbana_first_methodist',
  ids: ['osm:way/236498128'],
  name: 'Urbana First United Methodist Church',
  ref: [1573.8, -345.7, 1621.4, -281.8],
  match: /(?!)/,
  height: EAVE,
  ownCollision: true,
  view: [-1, -0.6],
  doors: [{ at: [TX0, TZC], main: true }, { at: [(XW + XV) / 2, ZV] }],
  build(k, s) {
    const naveN = new Edge([TX0, ZN], [XV, ZN]), side = new Edge([XV, ZV], [XW, ZV]), front = new Edge([XW, ZN], [XW, RZ1]);
    const naveS = new Edge([XW, RZ1], [LX0, RZ1]), tranN = new Edge([RX1, RZ0], [RX0, RZ0]), tranW = new Edge([RX0, RZ0], [RX0, TZ0]);
    const tranE = new Edge([RX1, RZ1], [RX1, RZ0]), linkW = new Edge([LX0, RZ1], [LX0, LZ1]), linkS = new Edge([LX0, LZ1], [SX0, LZ1]);
    const linkE = new Edge([RX1, LZ1], [RX1, RZ1]), lowW = new Edge([SX0, LZ1], [SX0, SZ1]), lowS = new Edge([SX0, SZ1], [SX1, SZ1]), lowE = new Edge([SX1, SZ1], [SX1, LZ1]);
    const walls = [naveN, side, front, naveS, tranN, tranW, tranE, linkW, linkS, linkE, lowW, lowS, lowE];

    const ground = (p: P2) => { const v = s.ground(p[0], p[1]); return Number.isFinite(v) ? Math.max(-1.5, Math.min(1.5, v)) : 0; };
    const lift = Math.max(-1, Math.min(0.6, ground([TX0 - 3, TZC])));
    const gAt = (e: Edge, u: number) => ground(e.at(u, 1.5)) - lift;

    const tW = sides(TX0, TZ0, TX1, TZ1).W, tN = sides(TX0, TZ0, TX1, TZ1).N, extra = new Map<Edge, number[]>();
    s.adopt([tW, tN, ...walls], 4);
    for (const d of s.doors) {
      d.done = true;
      if (d.edge === tW || d.edge === side) continue;
      if (walls.includes(d.edge) || d.edge === tN) extra.set(d.edge, [...(extra.get(d.edge) ?? []), d.u]);
    }
    const taken = (e: Edge, u: number, bw: number) => {
      const list = extra.get(e) ?? [], i = list.findIndex((q) => Math.abs(Math.min(Math.max(q, bw / 2), e.len - bw / 2) - u) <= bw / 2 + 1e-6);
      if (i < 0) return false;
      list.splice(i, 1);
      plainDoor(k, u, gAt(e, u));
      return true;
    };

    const mass = (x0: number, z0: number, x1: number, z1: number, y: number, top: Mat = stone) => {
      k.prism(stone, rect(x0, z0, x1, z1), -3, y, top);
      k.solid(x0, -3, z0, x1, y, z1);
    };
    const belt = (L: number, y = BELT) => k.relief(bandStone, 0, y, L, y + 0.32, 0.14);

    k.sink = lift;
    k.at(0, lift, 0, 0, () => {
      mass(XW, ZN, RX0 + 0.5, RZ1, EAVE);
      k.box(stone, XW, -3, ZV, XV, EAVE + 0.6, ZN, 'bs');
      k.box(stone, XW + 0.4, EAVE, ZN, XV, EAVE + 0.6, ZN + 0.6, 'bw');
      k.solid(XW, -3, ZV, XV, EAVE, ZN);
      pitched(k, XW + 0.6, ZN, RC, RZ1, EAVE, RIDGE, 'x');
      gableEnd(k, front, EAVE, RIDGE + 0.4, 0.7);

      const naveRun = (e: Edge, n: number, pipes: boolean) => k.on(e, () => {
        const L = e.len, bw = L / n;
        belt(L);
        if (k.mid) k.relief(trim, 0, EAVE - 0.8, L, EAVE - 0.6, 0.12);
        for (let i = 0; i < n; i++) {
          const u = bw * (i + 0.5);
          lancet(k, u, 4.5, 2.1, 6.8);
          if (!taken(e, u, bw)) sash(k, u, 1.0, 1.8, 1.75, 3, false);
          if (i === 0) { if (pipes && k.hi) k.box(gutter, 0.7, 0, 0, 0.86, EAVE - 0.6, 0.16, 'bnt'); continue; }
          buttress(k, bw * i, 0.85, [[3.2, 0.9], [7.8, 0.62], [10.8, 0.34]]);
          if (pipes && i % 2 === 0 && k.hi) k.box(gutter, bw * i + 0.5, 0, 0.14, bw * i + 0.66, EAVE - 0.6, 0.3, 'bnt');
        }
      });
      naveRun(naveN, 5, true);
      naveRun(naveS, 6, false);

      k.on(side, () => {
        const L = side.len, c = L / 2;
        sidePortal(k, c, gAt(side, c));
        smallLight(k, c, 8.2, 1.0, 2.4);
        buttress(k, L - 0.4, 0.8, [[3.2, 0.6], [8.0, 0.4], [11.6, 0.2]]);
        buttress(k, 0.35, 0.7, [[3.2, 0.6], [8.0, 0.4], [11.8, 0.2]]);
        const py = EAVE + 0.6;
        k.extrude(stone, [[c - 0.6, py], [c + 0.6, py], [c + 0.6, py + 0.2], [c, py + 0.6], [c - 0.6, py + 0.2]], -0.45, 0, [], true);
        for (const u of [0, L - 0.8]) k.box(stone, u, py, -0.6, u + 0.8, py + 0.7, 0);
        if (!k.mid) return;
        k.box(trim, 0.8, py, -0.5, L - 0.8, py + 0.12, 0.08);
        for (const u of [0, L - 0.8]) k.box(trim, u - 0.05, py + 0.7, -0.65, u + 0.85, py + 0.85, 0.06);
        k.relief(shadeStone, 0.7, EAVE - 0.4, L - 0.8, EAVE - 0.15, 0.16);
        if (k.hi) for (const s of [-1, 1]) k.beam(trim, [c + s * 0.65, py + 0.22, -0.22], [c, py + 0.65, -0.22], 0.6, 0.12);
      });

      k.on(front, () => {
        const L = front.len, c = L / 2;
        belt(L);
        greatWindow(k, c, 4.4, 4.3, 8.4);
        if (!taken(front, c, L) && k.mid) sash(k, c, 0.6, 2.1, 2.15, 3, false);
        for (const s of [-1, 1]) {
          const u = c + s * 4.9;
          buttress(k, c + s * 3.15, 0.9, [[3.2, 0.8], [8.0, 0.55], [12.8, 0.3]]);
          buttress(k, s < 0 ? 0.45 : L - 0.45, 0.9, [[3.2, 0.8], [8.0, 0.55], [11.8, 0.3]]);
          smallLight(k, u, 8.7, 1.05, 2.4);
          sash(k, u, 5.3, 0.95, 1.9, 1);
          if (k.mid) s < 0 ? sash(k, u, 1.7, 0.9, 1.0, 1, false) : sash(k, u, 0.7, 1.0, 2.0, 1, false);
        }
        if (!k.mid) return;
        fill(k, belfryDark, arch(c, 15.0, 0.5, 1.8, 0.45, 3), 0.06);
        surround(k, trim, c, 15.0, 0.5, 1.8, 0.45, 0.12, 0.14, 3);
        if (k.hi) { hood(k, c, 15.0, 0.74, 1.92, 0.57, 0.2); for (let i = 0; i < 7; i++) hbar(k, c, 15.15 + i * 0.2, 0.5, 0.06, 0.08, bandStone); }
      });

      const wingRun = (e: Edge, top: number, out0 = false, out1 = false) => k.on(e, () => {
        const L = e.len, n = Math.max(1, Math.round(L / 4.7)), bw = L / n, w = Math.min(2.1, bw - 1.6);
        belt(L, BELT - 0.6);
        const rows = top === EAVE ? [[3.5, 3.2], [8.0, 3.4]] : [[3.2, 2.6], [6.8, 2.6]];
        for (let i = 0; i <= n; i++) {
          if ((i === 0 && !out0) || (i === n && !out1)) continue;
          buttress(k, Math.min(L - 0.4, Math.max(0.4, bw * i)), 0.75, [[2.6, 0.7], [top - 1.3, 0.4]]);
        }
        for (let i = 0; i < n; i++) {
          const u = bw * (i + 0.5);
          if (!taken(e, u, bw) && k.mid) sash(k, u, 0.8, w - 0.5, 1.3, 2, false);
          for (const [y, h] of rows) sash(k, u, y, w, h, w > 1.8 ? 2 : 1, top === EAVE);
        }
      });

      mass(RX0, RZ0, RX1, RZ1, EAVE);
      pitched(k, RX0, RZ0 + 0.2, RX1, RZ1 - 0.2, EAVE, RIDGE, 'z');
      const R = sides(RX0, RZ0, RX1, RZ1);
      gableEnd(k, R.N, EAVE, RIDGE + 0.4, 0.7);
      gableEnd(k, R.S, EAVE, RIDGE + 0.4, 0.7);
      wingRun(tranN, EAVE, true, true); wingRun(tranW, EAVE, true, false); wingRun(tranE, EAVE, false, true);

      mass(LX0, RZ1, RX0, LZ1, LINK, deck);
      k.box(stone, RX0, -3, RZ1, RX1, LINK, LZ1, 'bnw', deck);
      k.solid(RX0, -3, RZ1, RX1, LINK, LZ1);
      k.parapet(stone, rect(LX0, RZ1, RX1, LZ1), LINK, 0.6, 0.35);
      wingRun(linkS, LINK, true, false); wingRun(linkW, LINK); wingRun(linkE, LINK);

      mass(SX0, LZ1, SX1, SZ1, LEAVE);
      pitched(k, SX0, LZ1, SX1, SZ1 - 0.2, LEAVE, LRIDGE, 'z');
      gableEnd(k, sides(SX0, LZ1, SX1, SZ1).S, LEAVE, LRIDGE + 0.35, 0.6);
      wingRun(lowW, LEAVE, false, true); wingRun(lowS, LEAVE, true, true); wingRun(lowE, LEAVE, true, false);

      tower(k, gAt(tW, tW.len / 2));
      for (const u of extra.get(tN) ?? []) k.on(tN, () => plainDoor(k, Math.min(Math.max(u, 2.3), tN.len - 2.3), gAt(tN, u)));
    });
    k.sink = 0;
  },
} satisfies Model;
