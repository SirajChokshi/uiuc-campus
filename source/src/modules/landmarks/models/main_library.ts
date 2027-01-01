import { Edge, M, inside, mat, rect, sides, tint, type Door, type Kit, type Mat, type P2, type V3 } from '../kit.ts';
import type { Box4, Model, Site } from '../site.ts';

const brick = mat('brick', 0x96503a);
const brickD = mat('brick', 0x7a4030);
const brickS = mat('brick', 0x8d4c3a);
const stone = mat('stone', 0xd3cab6);
const trim = mat('plain', 0xd6cdba);
const trimD = mat('plain', 0xb3a994);
const slate = mat('slate', 0x878b76);
const cap = mat('plain', 0x8d918a, { r: 0.55, m: 0.3 });
const lead = mat('metal', 0xa8a59c, { r: 0.6, m: 0.25 });
const deckM = mat('plain', 0x4d4b4f);
const stackRoof = mat('plain', 0x5d5a5c);
const paleRoof = mat('plain', 0xc4c3c0);
const plant = mat('metal', 0x8c8a8c);
const connRoof = mat('slate', 0x8e8c88);
const glass = mat('glass', 0x56656a);
const archGlass = mat('glass', 0x7d8c88, { r: 0.2, m: 0.45 });
const frame = mat('plain', 0xe9e5da, { r: 0.5 });
const bronzeD = mat('plain', 0x4a3a28, { r: 0.45, m: 0.5 });
const doorG = mat('glass', 0x6a5a44, { r: 0.25, m: 0.3, glow: 1.3 });
const lawn = mat('grass', 0x5d7a3a);
const paving = mat('concrete', 0xb9b2a4);
const redPave = mat('pavers', 0x9a5a48);
const farM: Mat = { s: 'facade', c: 0x5c686c, r: 0.3, m: 0.3, glow: 0.7 };

const EAVE = 16.6, RISE = 8.2, RUN = 8.4, DECK = 22, LOW = 13.7, STACK = 23.8;
const FL = 0.8, BELT = 5.7, BAY = 6.8, O = 0.62;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function edge(ax: number, az: number, bx: number, bz: number, nx: number, nz: number) {
  const e = new Edge([ax, az], [bx, bz]);
  return e.nx * nx + e.nz * nz > 0 ? e : new Edge([bx, bz], [ax, az]);
}

function fit(s: Site, axis: 0 | 1, at: number, def: number, lo: number, hi: number) {
  if (!s.surveyed) return def;
  const r = s.poly[0], o = 1 - axis;
  let best = def, bd = Infinity;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    if (a[o] > at === b[o] > at) continue;
    const v = a[axis] + ((b[axis] - a[axis]) * (at - a[o])) / (b[o] - a[o]);
    if (v >= lo && v <= hi && Math.abs(v - def) < bd) { bd = Math.abs(v - def); best = v; }
  }
  return best;
}

function bays(len: number, n: number, margin = 0) {
  const w = (len - 2 * margin) / n;
  return Array.from({ length: n }, (_, i) => margin + w * (i + 0.5));
}

function disc(k: Kit, m: Mat, x: number, y: number, rx: number, ry: number, z: number, n = 12) {
  k.poly(m, Array.from({ length: n }, (_, i): V3 => [x + Math.cos((i / n) * Math.PI * 2) * rx, y + Math.sin((i / n) * Math.PI * 2) * ry, z]));
}

function bars(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, cols: number, rows: number, z = 0.08, t = 0.035) {
  for (let i = 1; i < cols; i++) { const x = x0 + ((x1 - x0) * i) / cols; k.panel(m, x - t, y0, x + t, y1, z); }
  for (let i = 1; i < rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; k.panel(m, x0, y - t, x1, y + t, z); }
}

function sash(k: Kit, cx: number, y: number, w: number, h: number, o: { rich?: boolean; head?: 'key' | 'hood' | 'none'; lit?: number } = {}) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h, g = k.glassFor({ glass, lit: o.lit ?? 0.4 });
  const rich = o.rich && k.hi;
  const cased = o.rich && k.mid;
  if (cased) k.panel(frame, x0 - 0.1, y, x1 + 0.1, y1 + 0.1, 0.03);
  k.panel(g, x0, y, x1, y1, cased ? 0.06 : 0.04);
  if (k.lo) return;
  if (k.hi) {
    bars(k, frame, x0, y, x1, y1, rich ? 4 : 2, rich ? Math.max(4, Math.round(h / 0.5)) : 2, rich ? 0.09 : 0.07, rich ? 0.025 : 0.04);
    if (rich) {
      k.panel(frame, x0, y + h / 2 - 0.06, x1, y + h / 2 + 0.06, 0.1);
      k.box(brickD, x0 - 0.3, y, 0, x0 - 0.09, y1 + 0.09, 0.16, 'nbtw');
      k.box(brickD, x1 + 0.09, y, 0, x1 + 0.3, y1 + 0.09, 0.16, 'nbte');
      k.box(trim, x0 - 0.3, y - 0.14, 0, x1 + 0.3, y, 0.2, 'n');
    }
  } else bars(k, frame, x0, y, x1, y1, cased ? 2 : 1, 2, 0.09, 0.06);
  const top = y1 + 0.09;
  if (o.head === 'key') {
    if (rich) {
      k.extrude(trim, [[x0 - 0.3, top], [x1 + 0.3, top], [x1 + 0.42, top + 0.4], [x0 - 0.42, top + 0.4]], 0, 0.14);
      k.extrude(trimD, [[cx - 0.13, top - 0.03], [cx + 0.13, top - 0.03], [cx + 0.18, top + 0.5], [cx - 0.18, top + 0.5]], 0.14, 0.2);
    } else if (o.rich) k.panel(trim, x0 - 0.3, top, x1 + 0.3, top + 0.4, 0.06);
    else if (k.hi) k.panel(trim, x0 - 0.15, y1, x1 + 0.15, y1 + 0.28, 0.05);
  } else if (o.head === 'hood') {
    const hw = w / 2 + 0.15;
    if (rich) {
      k.archRing(brickD, cx, top, hw, 0.4, 0.5, 0.32);
      k.archPanel(trimD, cx, top, hw * 2, 0.32, 0.12, 0.32);
      for (const s of [-1, 1]) k.box(brickD, cx + s * hw, top - 0.3, 0, cx + s * (hw + 0.45), top, 0.5, 'n');
      k.box(trim, cx - 0.14, top, 0, cx + 0.14, top + 0.76, 0.54, 'n');
    } else k.relief(brickD, cx - hw - 0.4, top, cx + hw + 0.4, top + 0.6, 0.4);
  }
}

function archWin(k: Kit, cx: number, y: number, w = 3.1, h = 6.3) {
  const r = w / 2, ys = y + h - r, g = { ...k.glassFor({ glass: archGlass }), glow: k.rnd() < 0.85 ? 0.6 : 0.35 };
  if (k.lo) return k.archPanel({ ...archGlass, c: 0xa9b0a8, glow: 0.5 }, cx, y, w, h, 0.08);
  if (!k.hi) {
    k.archPanel(trim, cx, y - 0.2, w + 0.7, h + 0.55, 0.05);
    k.archPanel(g, cx, y, w, h, 0.1);
    bars(k, frame, cx - r, y, cx + r, ys, 3, 1, 0.15, 0.06);
    k.panel(frame, cx - r, ys - 0.06, cx + r, ys + 0.06, 0.15);
    return;
  }
  k.archPanel(g, cx, y, w, h, 0.04);
  k.archRing(frame, cx, ys, r - 0.12, 0.12, 0.1);
  k.archRing(trim, cx, ys, r, 0.34, 0.26);
  k.archRing(brickD, cx, ys, r + 0.34, 0.4, 0.12);
  for (const s of [-1, 1]) {
    const a = cx + s * r;
    k.box(frame, a, y, 0, a - s * 0.12, ys, 0.1, 'nbt');
    k.box(trim, a, y, 0, a + s * 0.34, ys, 0.26, 'nbt');
    k.box(brickD, a + s * 0.34, y - 0.3, 0, a + s * 0.74, ys, 0.12, s < 0 ? 'nbte' : 'nbtw');
  }
  k.extrude(trim, [[cx - 0.2, y + h - 0.05], [cx + 0.2, y + h - 0.05], [cx + 0.28, y + h + 0.6], [cx - 0.28, y + h + 0.6]], 0, 0.32);
  k.box(trim, cx - r - 0.5, y - 0.3, 0, cx + r + 0.5, y, 0.4, 'n');
  k.panel(frame, cx - r, y, cx + r, y + 0.12, 0.08);
  bars(k, frame, cx - r, y, cx + r, ys, 6, 8, 0.07, 0.025);
  bars(k, frame, cx - r, y, cx + r, ys, 3, 1, 0.1, 0.08);
  k.panel(frame, cx - r, ys - 0.08, cx + r, ys + 0.08, 0.1);
  k.panel(frame, cx - r, y + 2.6, cx + r, y + 2.72, 0.1);
  for (const a of [0.6, 1.2, 1.94, 2.54]) {
    const ex = cx + Math.cos(a) * r, ey = ys + Math.sin(a) * r;
    const ox = 0.04 * Math.sin(a), oy = -0.04 * Math.cos(a);
    k.quad(frame, [cx + ox, ys + oy, 0.09], [ex + ox, ey + oy, 0.09], [ex - ox, ey - oy, 0.09], [cx - ox, ys - oy, 0.09]);
  }
  k.archRing(frame, cx, ys, r * 0.45, 0.07, 0.09);
  disc(k, mat('plain', 0x3d3a44, { r: 0.3 }), cx, y + 2.05, 0.3, 0.42, 0.13, 10);
}

function oculus(k: Kit, cx: number, y: number, r: number) {
  if (k.lo) return;
  const n = k.pick(14, 8, 6);
  disc(k, frame, cx, y, r + 0.16, r + 0.16, 0.04, n);
  disc(k, k.glassFor({ glass, lit: 0.5 }), cx, y, r, r, 0.08, n);
  if (k.hi) {
    bars(k, frame, cx - r, y - r, cx + r, y + r, 2, 2, 0.11);
    k.archRing(brickD, cx, y, r + 0.18, 0.3, 0.12);
    k.box(trim, cx - 0.14, y + r, 0, cx + 0.14, y + r + 0.55, 0.18, 'n');
  }
}

function cartouche(k: Kit, cx: number, y: number, s = 1) {
  if (k.lo) return;
  const sh = (f: number, z: number): V3[] => ([[0, -1], [0.5, -0.6], [0.62, 0.1], [0.55, 0.7], [0, 0.9], [-0.55, 0.7], [-0.62, 0.1], [-0.5, -0.6]] as P2[]).map(([a, b]) => [cx + a * f * s, y + b * f * s, z]);
  k.poly(trim, sh(1, 0.06));
  if (k.hi) {
    k.poly(trimD, sh(0.72, 0.1));
    k.poly(trim, sh(0.5, 0.14));
    k.box(trim, cx - 0.2 * s, y + 0.8 * s, 0, cx + 0.2 * s, y + 1.15 * s, 0.18, 'n');
  }
}

function georgian(k: Kit, e: Edge, o: { eave?: number; l?: number; r?: number; gap?: P2 } = {}) {
  const top = o.eave ?? EAVE, L = e.len, x0 = -(o.l ?? 0), x1 = L + (o.r ?? 0);
  k.on(e, () => {
    const runs = o.gap ? [[x0, o.gap[0]], [o.gap[1], x1]] : [[x0, x1]];
    for (const [a, b] of runs) {
      k.relief(stone, a, -3, b, FL, 0.12);
      k.relief(trim, a, BELT - 0.25, b, BELT + 0.25, 0.12);
    }
    if (k.lo) return k.panel(trim, 0, top - 1, L, top, 0.1);
    k.relief(trim, x0, top - 1.05, x1, top - 0.6, 0.14);
    k.box(trim, x0 - (o.l ? 0.4 : 0), top - 0.38, 0, x1 + (o.r ? 0.4 : 0), top, 0.62, 'n');
    if (k.hi) {
      k.box(trimD, x0, top - 0.6, 0, x1, top - 0.38, 0.25, 'nt');
      const n = Math.floor(L / 0.75), st = L / n;
      for (let i = 0; i < n; i++) { const u = st * (i + 0.5); k.box(tint(trim, 0.92), u - 0.11, top - 0.6, 0.25, u + 0.11, top - 0.38, 0.55, 'nt'); }
    }
  });
}

function dormer(k: Kit, x: number, zw: number, nx: number, nz: number, eave = EAVE, inset = 1.5) {
  k.face(x, zw, nx, nz, () => {
    const w = 1.4, y = eave + ((inset + O) * RISE) / (RUN + O) - 0.3, t = y + 3.3, d = 5.5, z = -inset;
    if (k.lo) {
      k.box(lead, -w, y, z - d, w, t + 0.3, z, 'bn');
      return;
    }
    k.box(lead, -w, y - 0.4, z - d, w, t, z, 'bnt');
    k.vault(lead, -w - 0.15, z - d, w + 0.15, z + 0.15, t, 0.65, 'z', frame);
    k.quad(lead, [-w - 0.15, t, z + 0.15], [-w - 0.15, t, z - d], [w + 0.15, t, z - d], [w + 0.15, t, z + 0.15]);
    k.panel(lead, -w, y, w, t, z + 0.03);
    k.panel(frame, -1.1, y + 0.45, 1.1, t + 0.1, z + 0.07);
    k.panel(k.glassFor({ glass, lit: 0.4 }), -0.9, y + 0.6, 0.9, t - 0.15, z + 0.11);
    bars(k, frame, -0.9, y + 0.6, 0.9, t - 0.15, 2, 2, z + 0.17, 0.06);
    if (k.hi) {
      bars(k, frame, -0.9, y + 0.6, 0.9, t - 0.15, 4, 6, z + 0.14, 0.022);
      for (const s of [-1, 1]) k.box(frame, s * 1.15, y + 0.2, z, s * 1.42, t, z + 0.12, 'nb');
    }
  });
}

function chimney(k: Kit, x: number, z: number, top: number, alongX: boolean) {
  const w = alongX ? 3.4 : 2, d = alongX ? 2 : 3.4, [x0, z0, x1, z1] = [x - w / 2, z - d / 2, x + w / 2, z + d / 2];
  k.box(brick, x0, EAVE, z0, x1, top, z1, 'b', M.shadow);
  if (k.lo) return;
  k.band(brickD, rect(x0, z0, x1, z1), top - 0.7, top - 0.3, 0.12);
  k.band(brickD, rect(x0, z0, x1, z1), top - 5.2, top - 4.9, 0.07);
  for (const e of Object.values(sides(x0, z0, x1, z1))) k.on(e, () => {
    const m = e.len > 2.5 ? 0.6 : 0.45;
    k.panel(tint(brick, 0.72), m, top - 4.4, e.len - m, top - 1.3, 0.04);
    if (k.hi && e.len > 2.5) k.panel(brick, e.len / 2 - 0.5, top - 4.1, e.len / 2 + 0.5, top - 1.6, 0.08);
  });
}

function mass(k: Kit, b: Box4, h: number, m = brick, roof: Mat = deckM) {
  k.box(m, b[0], -3, b[1], b[2], h, b[3], 'b', roof);
  k.solid(b[0], -3, b[1], b[2], h, b[3]);
}

function range(k: Kit, x0: number, x1: number, zE: number, zIn: number, dir: 1 | -1, eave: number, deck = DECK) {
  const zo = zE - dir * O, zr = zE + dir * RUN, top = eave + RISE, zi = zr + dir * (top - deck);
  const xa = x0 - 0.35;
  k.polyTo(slate, [[xa, eave, zo], [x1, eave, zo], [x1, top, zr], [xa, top, zr]], [0, 1, 0]);
  if (k.mid) {
    k.polyTo(trimD, [[xa, eave - 0.05, zo], [x0, eave - 0.05, zo], [x0, eave - 0.05, zE], [xa, eave - 0.05, zE]], [0, -1, 0]);
    k.beam(cap, [xa, top, zr], [x1, top, zr], 0.35, 0.25);
  }
  k.polyTo(slate, [[xa, top, zr], [x1, top, zr], [x1, deck - 0.2, zi + dir * 0.2], [xa, deck - 0.2, zi + dir * 0.2]], [0, 1, 0]);
  k.polyTo(brick, [[x0, eave, zE], [x0, top - 0.05, zr], [x0, deck, zi], [x0, eave, zi]], [-1, 0, 0]);
  k.box(brick, x0, eave, zi, x1, deck, zIn, 'be', deckM);
}

function farGrid(k: Kit, u0: number, u1: number, n: number, y0: number, y1: number, rows: number) {
  k.panel(farM, u0, y0, u1, y1, 0.08, [[0, 0], [n, 0], [n, rows], [0, rows]]);
}

function coping(k: Kit, e: Edge, h: number, m: Mat = trimD, base = 0) {
  k.on(e, () => {
    if (base <= 0) k.relief(stone, 0, -3, e.len, FL, 0.1);
    k.relief(m, 0, h - 0.45, e.len, h + 0.15, 0.15);
  });
}

function grid(k: Kit, e: Edge, y0: number, y1: number, rows: number, o: { bay?: number; w?: number; h?: number; head?: 'key' | 'none'; lit?: number } = {}) {
  const margin = 1.2, span = e.len - 2 * margin;
  if (span < 1.6 || rows < 1) return;
  const n = Math.max(1, Math.round(span / (o.bay ?? 4.2))), w = o.w ?? 1.5, sh = (y1 - y0) / rows, h = Math.min(o.h ?? 2.4, sh - 0.8);
  k.on(e, () => {
    if (k.lo) return farGrid(k, margin, e.len - margin, n, y0, y1, rows);
    for (let f = 0; f < rows; f++) for (const u of bays(span, n)) {
      const y = y0 + f * sh + (sh - h) * 0.4;
      if (y < 3.5 && !e.clear(u + margin, w, 1.8)) continue;
      sash(k, u + margin, y, w, h, { head: o.head ?? 'none', lit: o.lit });
      if (k.hi) k.panel(trim, u + margin - w / 2 - 0.1, y - 0.15, u + margin + w / 2 + 0.1, y, 0.05);
    }
  });
}

function threeStorey(k: Kit, e: Edge, n: number, o: { door?: boolean; eave?: number } = {}) {
  const top = (o.eave ?? EAVE), k3 = (top - 1.2 - BELT) / 2, margin = 0.5, us = bays(e.len, n, margin), w = Math.min(1.55, (e.len - 1) / n - 1.5);
  k.on(e, () => {
    if (k.mid) k.relief(trim, 0, BELT + k3 + 0.3, e.len, BELT + k3 + 0.5, 0.08);
    if (k.lo) {
      farGrid(k, margin, e.len - margin, n, 0.9, top - 0.6, 3);
      return;
    }
    us.forEach((u, i) => {
      if (!(o.door && i === n >> 1) && e.clear(u, w, 1.9)) sash(k, u, 1.8, w, 3.0, { rich: true, head: 'key' });
      sash(k, u, BELT + 0.4, w, k3 - 1.3, { rich: true, head: 'hood', lit: 0.5 });
      sash(k, u, BELT + k3 + 0.65, w, k3 - 1.4, { rich: true, head: 'key' });
      if (o.door && (i === (n >> 1) - 1 || i === n >> 1)) cartouche(k, (u + us[i + 1]) / 2, BELT + 2.4, 0.85);
    });
  });
  return us;
}

function hallBays(k: Kit, e: Edge) {
  georgian(k, e, { l: 0.15, r: 0.15 });
  k.on(e, () => {
    for (const u of bays(e.len, 2, 1)) {
      archWin(k, u, BELT + 1.3);
      if (e.clear(u, 2.3, 1.8)) sash(k, u, 1.6, 2.3, 3.1, { rich: true, head: 'key', lit: 0.5 });
    }
  });
}

function doorLeaves(k: Kit, cx: number, y: number, w: number, h: number) {
  const x0 = cx - w / 2, x1 = cx + w / 2;
  k.panel(doorG, x0, y, x1, y + h, 0.06);
  if (k.lo) return;
  const lf = Math.min(2.5, h);
  bars(k, bronzeD, x0, y, x1, y + lf, 2, 1, 0.12, 0.07);
  k.panel(bronzeD, x0, y + lf - 0.08, x1, y + lf + 0.1, 0.12);
  k.panel(bronzeD, x0, y, x1, y + 0.35, 0.1);
  k.panel(bronzeD, x0, y, x0 + 0.14, y + h, 0.1); k.panel(bronzeD, x1 - 0.14, y, x1, y + h, 0.1);
  if (k.hi) {
    bars(k, bronzeD, x0, y + 0.35, x1, y + lf, 4, 4, 0.1, 0.03);
    for (const s of [-1, 1]) k.box(M.bronze, cx + s * 0.2 - 0.03, y + 0.9, 0.1, cx + s * 0.2 + 0.03, y + 1.5, 0.18, 'n');
  }
}

function pavilion(k: Kit, e: Edge, apex: number, depth: number, n = 5) {
  threeStorey(k, e, n, { door: true });
  georgian(k, e, { l: 0.15, r: 0.15 });
  const L = e.len, c = L / 2, y0 = EAVE, o = 0.5, sl = (apex - y0) / c;
  k.on(e, () => {
    k.poly(brick, [[0, y0, 0], [L, y0, 0], [c, apex, 0]]);
    const yo = y0 - o * sl;
    k.quad(slate, [L + o, yo, o], [L + o, yo, -depth], [c, apex, -depth], [c, apex, o]);
    k.quad(slate, [-o, yo, -depth], [-o, yo, o], [c, apex, o], [c, apex, -depth]);
    if (k.mid) {
      k.quad(trimD, [L + o, yo - 0.03, o], [c, apex - 0.03, o], [c, apex - 0.03, 0], [L + o, yo - 0.03, 0]);
      k.quad(trimD, [-o, yo - 0.03, 0], [c, apex - 0.03, 0], [c, apex - 0.03, o], [-o, yo - 0.03, o]);
      k.beam(cap, [c, apex, o], [c, apex, -depth], 0.3, 0.22);
    }
    const t = 0.75;
    for (const s of [-1, 1]) {
      const xe = c + s * (c + o), xl = c + s * (c - 0.2);
      const q: P2[] = s > 0 ? [[c, apex - t], [xl, y0], [xe, y0], [c, apex + 0.05]] : [[c, apex - t], [c, apex + 0.05], [xe, y0], [xl, y0]];
      k.extrude(trim, q, k.lo ? 0.5 : 0, 0.5);
    }
    const wh = Math.min(3.6, apex - y0 - 2.6);
    if (k.mid) {
      k.archPanel(frame, c, y0 + 0.5, 1.75, wh + 0.12, 0.04);
      k.archPanel(k.glassFor({ glass, lit: 0.6 }), c, y0 + 0.6, 1.5, wh - 0.1, 0.08);
      if (k.hi) {
        bars(k, frame, c - 0.75, y0 + 0.6, c + 0.75, y0 + wh - 0.25, 4, 6, 0.11, 0.025);
        k.panel(frame, c - 0.03, y0 + wh - 0.25, c + 0.03, y0 + wh + 0.5, 0.11);
        k.archRing(brickD, c, y0 + 0.5 + wh - 0.75, 0.9, 0.35, 0.12);
        k.box(trim, c - 0.16, y0 + wh + 0.45, 0, c + 0.16, y0 + wh + 1.05, 0.2, 'n');
      }
      oculus(k, c - L * 0.19, y0 + 1.35, 0.55); oculus(k, c + L * 0.19, y0 + 1.35, 0.55);
    }
    doorLeaves(k, c, FL, 2, 3.3);
    const D = 0.45;
    for (const s of [-1, 1]) {
      k.relief(stone, c + s * 1.55 - 0.55, FL, c + s * 1.55 + 0.55, 4.6, D);
      if (k.hi) {
        k.box(trim, c + s * 1.6 - 0.3, FL + 0.4, D, c + s * 1.6 + 0.3, 4.3, D + 0.2, 'nb');
        k.box(trim, c + s * 1.6 - 0.4, 4.3, D, c + s * 1.6 + 0.4, 4.6, D + 0.28, 'n');
      }
    }
    k.relief(trim, c - 1.0, 4.1, c + 1.0, 4.6, 0.3);
    k.relief(trim, c - 2.3, 4.6, c + 2.3, 5.35, 0.75);
    k.steps(M.concrete, c, 4.4, FL, 1.6, 0.34);
    if (k.mid) for (const s of [-1, 1]) {
      k.box(stone, c + s * 2.2, -1, 0, c + s * 2.7, FL + 0.25, 3.3);
      k.rail(M.iron, [c + s * 2.0, FL, 1.6], [c + s * 2.0, 0.15, 3.3], 0.9);
    }
    if (k.mid) {
      for (const s of [-1, 1]) k.cbox(M.lamp, c + s * 1.6, 3.0, D + 0.3, 0.22, 0.5, 0.22, '');
      k.light([c, 3.6, 2]);
    }
  });
}

function front(k: Kit, e: Edge, recess: number) {
  const c = e.len / 2, U = (i: number) => c + i * BAY;
  k.on(e, () => {
    for (let i = -5; i <= 5; i++) {
      const u = U(i), entry = Math.abs(i) <= 1;
      if (entry) archWin(k, u, 8.0, 3.0, 5.3);
      else {
        archWin(k, u, 7.0);
        if (e.clear(u, 2.3, 1.8)) sash(k, u, 1.6, 2.3, 3.1, { rich: true, head: 'key', lit: 0.5 });
      }
      if (i === -2 || i === 1) cartouche(k, u + BAY / 2, 10.6, 1.15);
    }
    const d = recess + 0.4, top = 6.0, ow = 3.3, oh = 4.0, js = oh - ow / 2, hw = 2.75;
    const joint = mat('plain', 0x8a816e);
    for (let i = -1; i <= 1; i++) {
      const u = U(i);
      k.at(0, FL, -recess, 0, () => {
        k.arcade(stone, u - hw, u + hw, -1, top - FL, [[u, ow, oh + 1]], d);
        k.box(trim, u - hw - 0.15, top - FL - 0.25, recess, u + hw + 0.15, top - FL + 0.1, d + 0.15, 'n');
        k.archPanel(doorG, u, js - 0.1, ow, ow / 2 + 0.1, 0.05);
        doorLeaves(k, u, 0, ow - 0.3, js);
        if (k.mid) k.archRing(trim, u, js, ow / 2 - 0.22, 0.24, d - 0.12);
        k.extrude(trim, [[u - 0.25, oh - 0.1], [u + 0.25, oh - 0.1], [u + 0.4, oh + 0.8], [u - 0.4, oh + 0.8]], d - 0.2, d + 0.12);
        if (k.mid) for (const s of [-1, 1]) {
          k.box(trim, u + s * (ow / 2 - 0.18), 0, 0, u + s * (ow / 2 + 0.02), js, d - 0.14, 'nbt');
          for (let q = 0, y = -0.2; y < top - FL - 0.6; q++, y += 0.6) {
            if (q % 2 === 0) k.box(trim, u + s * (hw - 0.1), y, recess, u + s * (hw + 0.4), y + 0.55, d - 0.08, 'n');
            if (k.hi) k.panel(joint, Math.min(u + s * ow / 2, u + s * hw), y, Math.max(u + s * ow / 2, u + s * hw), y + 0.07, d + 0.03);
          }
        }
        if (k.hi) {
          for (const a of [-1.2, -0.78, -0.38, 0.38, 0.78, 1.2]) {
            const r = ow / 2, px = (rr: number, da: number): P2 => [u + Math.sin(a + da) * rr, js + Math.cos(a + da) * rr];
            k.extrude(trim, [px(r, -0.17), px(r, 0.17), px(r + 0.7, 0.17), px(r + 0.7, -0.17)], d, d + 0.06);
          }
          bars(k, bronzeD, u - 1.2, js, u + 1.2, js + 1, 5, 1, 0.1, 0.04);
          k.cbox(bronzeD, u, oh - 0.35, d * 0.6, 0.06, 0.45, 0.06);
          k.ball(M.lamp, u, oh - 0.5, d * 0.6, 0.2, 0.22, 0.2, 8);
        }
      });
      k.solid(u - hw, -1, -recess, u - ow / 2, top, 0.4); k.solid(u + ow / 2, -1, -recess, u + hw, top, 0.4);
    }
    for (const i of [-1, 0, 1]) {
      const u = U(i);
      k.relief(trim, u - 2.1, top, u + 2.1, 7.75, 0.22);
      if (k.mid) k.relief(trim, u - 2.25, 7.7, u + 2.25, 8.0, 0.42);
      if (i === 0) k.sign({ text: 'THE HOPE OF DEMOCRACY\nDEPENDS ON\nTHE DIFFUSION OF\nKNOWLEDGE AND WISDOM', fg: 0x4f473b, font: 'serif' }, u, 6.9, 3.5, 1.3, 0.25);
      else if (k.mid) {
        k.panel(trimD, u - 1.75, 6.3, u + 1.75, 7.5, 0.26);
        k.panel(trim, u - 1.6, 6.42, u + 1.6, 7.38, 0.3);
        disc(k, trimD, u, 6.9, 0.4, 0.4, 0.34);
        for (const s of [-1, 1]) k.panel(trimD, u + s * 1.0 - 0.4, 6.86, u + s * 1.0 + 0.4, 6.94, 0.34);
      }
      if (k.hi) for (const s of [-1, 1]) k.box(trimD, u + s * 2.1, 6.3, 0, u + s * 2.4, 7.5, 0.2, 'n');
    }
    k.light([c, 4.2, 2.5], 0xffc98a, 1.5, 20);
    k.light([U(-1), 3.5, 1.5], 0xffc98a, 0.8, 10); k.light([U(1), 3.5, 1.5], 0xffc98a, 0.8, 10);

    const W = 9.6, D1 = 4.2;
    k.box(paving, c - W, -1.5, -recess, c + W, FL, D1, 'bn');
    k.solid(c - W, -1.5, -recess, c + W, FL, D1);
    k.at(0, 0, D1, 0, () => k.steps(paving, c, 2 * W, FL, 0, 0.45, Math.max(0.1, k.terrain(c, 8))));
    k.box(paving, c - W - 2.6, -1.5, 0, c + W + 2.6, 0.1, 15, 'bn');
    k.solid(c - W - 2.6, -1.5, D1, c + W + 2.6, 0.1, 15);
    if (k.mid) k.quad(redPave, [c - 4.5, 0.14, 13.5], [c + 4.5, 0.14, 13.5], [c + 4.5, 0.14, 9], [c - 4.5, 0.14, 9]);
    for (const s of [-1, 1]) {
      const a = c + s * W, b = c + s * (W + 2.2);
      k.polyTo(paving, [[a, FL, 0], [b, FL, 0], [b, 0.08, D1 + 4], [a, 0.08, D1 + 4]], [0, 1, 0]);
      k.polyTo(stone, [[b, -1, 0], [b, -1, D1 + 4], [b, 0.08, D1 + 4], [b, FL, 0]], [s, 0, 0]);
      k.polyTo(stone, [[a, -1, D1], [a, -1, D1 + 4], [a, 0.08, D1 + 4], [a, 0.44, D1]], [-s, 0, 0]);
      k.ramp(Math.min(a, b), Math.max(a, b), 0, D1 + 4, FL, 0.08);
      k.rail(M.steel, [b - s * 0.1, FL, 0.3], [b - s * 0.1, 0.08, D1 + 4], 0.95);
      k.rail(M.steel, [c + s * BAY / 2, FL, D1], [c + s * BAY / 2, 0.15, D1 + 2.2], 0.95);
    }
  });
}

function rear(k: Kit, e: Edge, h: number, base = 0, o: { bay?: number; w?: number; h?: number; head?: 'key' | 'none'; storey?: number } = {}) {
  coping(k, e, h, trimD, base);
  const y0 = Math.max(base + 0.4, 1), y1 = h - 0.8, rows = Math.max(1, Math.round((y1 - y0) / (o.storey ?? 4.4)));
  if (y1 - y0 > 2.2) grid(k, e, y0, y1, rows, { head: 'key', ...o });
}

function stacks(k: Kit, e: Edge, base = 0) {
  coping(k, e, STACK, trimD, base);
  const n = Math.max(1, Math.round(e.len / 6)), bw = e.len / n;
  k.on(e, () => {
    k.relief(trimD, 0, 19.6, e.len, 19.9, 0.1);
    if (k.lo) return farGrid(k, 0, e.len, n, base + 2, 22, 3);
    for (let i = 0; i <= n; i++) {
      const u = clamp(i * bw, 0.6, e.len - 0.6);
      if (base > 0 || e.clear(u, 1.2, 1.6)) k.relief(brick, u - 0.6, Math.max(FL, base), u + 0.6, 19.6, 0.22);
    }
    for (const u of bays(e.len, n)) {
      sash(k, u, 20.8, 1.2, 1.5, { lit: 0.2 });
      for (let f = 0; f < 4; f++) {
        const y = 3 + f * 4.3;
        if (y < base + 0.8 || (f < 2 && (f + Math.round(u / bw)) % 2 === 1)) {
          if (k.hi && y >= base + 0.8) k.panel(brickD, u - 1.2, y, u + 1.2, y + 2.4, 0.04);
          continue;
        }
        if (y < 4.5 && !e.clear(u, 2, 1.8)) continue;
        sash(k, u, y + 0.4, 1.1, 1.6, { lit: 0.25, head: 'key' });
      }
    }
  });
}

function penthouse(k: Kit, b: Box4, y1: number, m: Mat = brickS, y0 = STACK) {
  k.box(m, b[0], y0, b[1], b[2], y1, b[3], 'b', stackRoof);
  if (k.lo || y1 - y0 < 2.5) return;
  k.band(trimD, rect(...b), y1 - 0.35, y1 + 0.1, 0.12);
  for (const e of Object.values(sides(...b))) {
    if (e.len < 4) continue;
    const n = Math.floor(e.len / 3.5);
    k.on(e, () => { for (const u of bays(e.len, n)) k.panel(M.darkFrame, u - 0.8, y1 - 3, u + 0.8, y1 - 1.2, 0.05); });
  }
}

function rehome(d: Door, walls: Edge[]) {
  let best: Edge | null = null, bd = Infinity, bu = 0;
  for (const e of walls) {
    if (e.len < 4) continue;
    const u = clamp(e.u(d.at[0], d.at[1]), 2, e.len - 2), p = e.at(u);
    const dist = Math.hypot(p[0] - d.at[0], p[1] - d.at[1]) + (1 - (e.nx * d.edge.nx + e.nz * d.edge.nz)) * 2;
    if (dist < bd) { bd = dist; best = e; bu = u; }
  }
  if (!best || !best.clear(bu, 2, 1.2)) { d.done = true; return; }
  d.edge = best; d.u = bu; best.doors.push(d);
}

export default {
  key: 'main_library',
  name: 'Main Library',
  ref: [-214.3, 262.3, -90.6, 355.1],
  match: /^((the|uiuc|u of i|university of illinois( at)?( urbana)?( champaign)?|university|illinois) )*main library( building| stacks| uiuc| at uiuc)?$/,
  height: 22,
  ownCollision: true,
  view: [1, 0.1],
  doors: [{ at: [-90.8, 308.8], main: true }, { at: [-90.8, 302] }, { at: [-90.8, 315.6] }, { at: [-134.6, 354.4] }, { at: [-135.6, 265.2] }, { at: [-177.2, 274.5] }, { at: [-214.3, 310.7] }],
  doorStyle: { leaf: bronzeD, trim, w: 1.9, h: 2.6 },
  build(k, s) {

    const X1 = fit(s, 0, 310, -90.8, -92, -89.5), X0 = X1 - 15.8;
    const N = fit(s, 1, -117, 265.8, 264.8, 267), S = fit(s, 1, -116, 353, 352, 355);
    const CN = clamp(fit(s, 1, -98, N - 2, 260, 268), N - 2.6, N - 1.3), CS = clamp(fit(s, 1, -98, S + 2, 350, 359), S + 1.3, S + 2.4);
    const W0 = fit(s, 0, 275, -177.2, -179, -176);
    const A0 = fit(s, 0, 311, -214.3, -217, -212), AZ0 = fit(s, 1, -200, 291, 289.5, 294), AZ1 = fit(s, 1, -200, 330.2, 327.5, 332);
    const annex = !s.surveyed || inside(s.poly[0], -160, 344);
    const L0 = fit(s, 0, 344, -181.8, -185, -170), LZ = fit(s, 1, -160, S, 346, 356.5);

    const C0 = 281.3, C1 = 297.8, C2 = 322.6, C3 = 338.6, CW = -132.6, MID = (C1 + C2) / 2;
    const A1 = -140, K0 = -136.8, Q0 = -156.6, Q1 = -146.6, Q2 = 292.4, XS = -152.4;
    const SX = -134.6, NX = -135.6, HS = 8.6, HN = 8.4, SP = S + 0.8, NP = N - 0.6, HI = EAVE + 1.2;
    const zc = clamp((CN + CS) / 2, MID - 1.2, MID + 1.2);

    const south = (x0: number, x1: number, z: number) => edge(x0, z, x1, z, 0, 1), north = (x0: number, x1: number, z: number) => edge(x0, z, x1, z, 0, -1);
    const east = (x: number, z0: number, z1: number) => edge(x, z0, x, z1, 1, 0), west = (x: number, z0: number, z1: number) => edge(x, z0, x, z1, -1, 0);

    const frontE = east(X1, CN, CS), cN = north(X0, X1, CN), cS = south(X0, X1, CS);
    const pS = south(SX - HS, SX + HS, SP), pN = north(NX - HN, NX + HN, NP);
    const s1 = south(SX + HS, X0, S), s0 = south(XS, SX - HS, S), n1 = north(NX + HN, X0, N), n0 = north(W0, NX - HN, N);
    const gN = west(W0, N, AZ0), gS = west(XS, C3 + 0.8, S);
    const aN = north(A0, W0, AZ0), aW = west(A0, AZ0, AZ1), aS = south(A0, annex ? L0 : Q1, AZ1), kW = west(Q1, AZ1, C3 + 0.8);
    const lW = west(L0, AZ1, LZ), lS = south(L0, XS, LZ);
    const walls = [frontE, cN, cS, pS, pN, s1, s0, n1, n0, gN, aN, aW, aS, ...(annex ? [lW, lS] : [gS, kW])];

    const owned: [Edge, number, number][] = [[frontE, frontE.u(X1, zc), 15], [pS, HS, 11], [pN, HN, 11]];
    const extra = ([[gN, gN.u(W0, 274.5)], [aW, aW.u(A0, 310.7)]] as [Edge, number][]).map(([e, u]): Door => {
      owned.push([e, u, 7]);
      const d: Door = { edge: e, u, main: false, done: true, at: e.at(u), home: e };
      e.doors.push(d);
      return d;
    });
    for (const d of s.doors) {
      if (owned.some(([e, u, r]) => { const p = e.at(u); return Math.hypot(p[0] - d.at[0], p[1] - d.at[1]) < r; })) d.done = true;
      else rehome(d, walls);
    }
    k.door(extra[0], { leaf: bronzeD, trim, w: 2.2, h: 3, lamps: true });
    k.door(extra[1], { leaf: M.darkFrame, trim: trimD, w: 2.4, h: 2.8, canopy: true });
    for (const d of s.doors) if (!d.done) k.door(d, d.edge === lW || d.edge === lS ? { leaf: M.darkFrame, trim: trimD, w: 1.8, h: 2.2 } : { leaf: bronzeD, trim, w: 1.9, h: 2.6 });

    const REC = 1.1, z0 = zc - BAY - 2.7, z1 = zc + BAY + 2.7;
    k.box(brick, X0, -3, CN, X1 - REC, EAVE, CS, 'bte');
    k.box(brick, X1 - REC, -3, CN, X1, EAVE, z0, 'btw');
    k.box(brick, X1 - REC, -3, z1, X1, EAVE, CS, 'btw');
    k.box(brick, X1 - REC, 5.9, z0, X1, EAVE, z1, 'tnsw');
    k.wall(brickD, east(X1 - REC, z0, z1), -1, 6);
    k.solid(X0, -3, CN, X1 - REC, EAVE, CS);
    k.solid(X1 - REC, -3, CN, X1, EAVE, z0); k.solid(X1 - REC, -3, z1, X1, EAVE, CS);
    for (const g of [-1, 1]) {
      const zm = zc + g * BAY / 2;
      k.box(brick, X1 - REC, -3, zm - 0.8, X1, 5.9, zm + 0.8, 'btw');
      k.solid(X1 - REC, -3, zm - 0.8, X1, 6, zm + 0.8);
    }
    georgian(k, frontE, { l: 0.15, r: 0.15, gap: [frontE.u(X1, z1), frontE.u(X1, z0)] });
    k.on(frontE, () => k.relief(trim, frontE.u(X1, z1), BELT - 0.25, frontE.u(X1, z0), BELT + 0.25, 0.12));
    front(k, east(X1, zc - 45, zc + 45), REC);
    hallBays(k, cN); hallBays(k, cS);
    for (const r of [west(X0, CN, N), west(X0, S, CS)]) georgian(k, r);

    const XR = X1 - RUN, RT = EAVE + RISE, XD = XR - (RT - DECK) - 0.3;
    k.box(brick, X0, EAVE, N + RUN + 2.5, XD, DECK, S - RUN - 2.5, 'b', deckM);
    k.hip(slate, XR - RUN, CN, X1, CS, EAVE, RISE, O, RUN + O);
    if (k.mid) {
      const rn = CN + RUN, rs = CS - RUN;
      k.beam(cap, [XR, RT, rn], [XR, RT, rs], 0.35, 0.25);
      for (const [zn, zo] of [[rn, CN - O], [rs, CS + O]]) for (const xo of [X1 + O, XR - RUN - O]) k.beam(cap, [XR, RT, zn], [xo, EAVE + 0.02, zo], 0.25, 0.2);
    }
    for (const dz of [0, 6.2, 14.2, 20.4, 26.6, 34.6]) for (const g of dz ? [-1, 1] : [1]) dormer(k, X1, zc + g * dz, 1, 0);
    for (const i of [-4.5, -1.5, 1.5, 4.5]) chimney(k, X1 - 3.5, zc + i * BAY, 30, true);
    dormer(k, XR, CN, 0, -1, EAVE, 1.2); dormer(k, XR, CS, 0, 1, EAVE, 1.2);
    k.box(brick, X0 - 3.2, -3, MID - 9.5, X0, DECK, MID + 9.5, 'be', deckM);
    k.solid(X0 - 3.2, -3, MID - 9.5, X0, DECK, MID + 9.5);
    for (const g of [-1, 1]) {
      const zt = MID + g * 6.5;
      k.box(brick, X0 - 3.2, DECK, zt - 3, X0 + 1, 25.5, zt + 3, 'b', deckM);
      if (k.mid) k.band(trimD, rect(X0 - 3.2, zt - 3, X0 + 1, zt + 3), 25.1, 25.6, 0.1);
      rear(k, west(X0 - 3.2, zt - 3, zt + 3), 25.5, DECK - 0.3, { w: 1.2, h: 1.5 });
    }
    rear(k, west(X0 - 3.2, MID - 9.5, MID + 9.5), DECK, 18.5);

    const XJ = XR - 0.5;
    mass(k, [XS, C3 + 0.8, X0, S], EAVE);
    mass(k, [SX - HS, S, SX + HS, SP], EAVE);
    range(k, XS, XJ, S, C3, -1, EAVE);
    k.box(brick, XS, -3, C3, X0, DECK, C3 + 0.8, 'b', deckM);
    k.solid(XS, -3, C3, X0, DECK, C3 + 0.8);
    pavilion(k, pS, EAVE + 6.4, RUN + 1.5);
    georgian(k, s1); georgian(k, s0);
    threeStorey(k, s1, 4); threeStorey(k, s0, 2);
    for (const r of [west(SX - HS, S, SP), east(SX + HS, S, SP)]) georgian(k, r);
    for (const dx of [2.2, 9.6, 15.8]) dormer(k, SX + HS + dx, S, 0, 1);
    rear(k, gS, EAVE, annex ? 3 : 0);

    mass(k, [W0, N, X0, C0], EAVE);
    mass(k, [NX - HN, NP, NX + HN, N], EAVE);
    range(k, W0, XJ, N, C0, 1, EAVE);
    const XW = NX - HN;
    k.box(brick, W0, EAVE, N, XW, HI, N + RUN, 'b');
    range(k, W0, XW, N, C0, 1, HI, 22.6);
    k.box(brick, W0, EAVE, N + RUN, XW, 22.55, C0, 'bns', deckM);
    k.polyTo(brick, [[XW, EAVE, N], [XW, HI, N], [XW, HI + RISE - 0.05, N + RUN], [XW, 22.5, N + RUN + HI + RISE - 22.6], [XW, EAVE, N + RUN + 3]], [1, 0, 0]);
    pavilion(k, pN, EAVE + 7, RUN + 1.5);
    georgian(k, n1); georgian(k, n0, { eave: HI, r: 0.15 });
    threeStorey(k, n1, 4); threeStorey(k, n0, Math.round(n0.len / 4.6), { eave: HI });
    for (const r of [west(NX - HN, NP, N), east(NX + HN, NP, N)]) georgian(k, r);
    for (const dx of [2.2, 9.8, 16.4]) dormer(k, NX + HN + dx, N, 0, -1);
    for (const f of [0.2, 0.46, 0.72]) dormer(k, W0 + (XW - W0) * f, N, 0, -1, HI);
    georgian(k, gN, { eave: HI, l: 0.15 });
    threeStorey(k, gN, Math.round(gN.len / 5), { eave: HI });
    if (k.mid) k.on(gN, () => oculus(k, gN.u(W0, N + RUN), HI + 2.6, 0.9));

    for (const g of [-1, 1]) {
      chimney(k, SX + g * (g > 0 ? HS + 5.3 : HS + 4), S - 4.4, 29, false);
      chimney(k, NX + g * (HN + 5.3), N + 4.4, g < 0 ? 31 : 29.5, false);
    }

    mass(k, [Q1, C0, A1, Q2], 19.6);
    mass(k, [-143, C0, K0, Q2], DECK);
    mass(k, [Q1, AZ1, -142.6, C3], 19.2);
    mass(k, [-142.6, AZ1, K0, C3], DECK);
    k.box(brick, -144.5, 22, N + RUN, -140.5, 24.6, C0 - 0.5, 'bn', deckM);
    mass(k, [K0, C0, CW, C1], LOW, brick, paleRoof);
    mass(k, [K0, C2, CW, C3], LOW, brick, paleRoof);
    mass(k, [A1, C1, X0, C2], LOW, brick, paleRoof);
    mass(k, [A1, Q2, K0, C1], 16.3); mass(k, [A1, C2, K0, AZ1], 16.3);
    k.box(brick, A1, LOW, MID - 6.4, X0, 16.2, MID + 6.4, 'bew');
    k.gable(connRoof, A1, MID - 6.4, X0 - 3.2, MID + 6.4, 16.2, 3.4, 'x', brick, 0.3);
    for (const g of [-1, 1]) {
      const e = g < 0 ? north(A1, X0 - 3.2, MID - 6.4) : south(A1, X0 - 3.2, MID + 6.4);
      if (k.mid) grid(k, e, LOW + 0.6, 16.2, 1, { bay: 3.5, w: 1.6, h: 1.1 });
      if (k.mid) k.box(M.steel, K0, LOW, MID + g * 9.3 - 0.8, X0 - 6, 14.8, MID + g * 9.3 + 0.8);
    }
    rear(k, west(X0, C0, C1), DECK); rear(k, west(X0, C2, C3), DECK);
    rear(k, south(CW, X0, C0), DECK); rear(k, north(CW, X0, C3), DECK);
    rear(k, north(CW, X0, C1), LOW, 0, { w: 2.2, h: 2.6, bay: 3.8 }); rear(k, south(CW, X0, C2), LOW, 0, { w: 2.2, h: 2.6, bay: 3.8 });
    rear(k, east(CW, C0, C1), LOW); rear(k, east(CW, C2, C3), LOW);
    rear(k, east(K0, C0, Q2), DECK, LOW); rear(k, east(K0, AZ1, C3), DECK, LOW);
    coping(k, east(K0, Q2, C1), 16.3, trimD, LOW); coping(k, east(K0, C2, AZ1), 16.3, trimD, LOW);
    for (const [za, zb] of [[C0, C1], [C2, C3]]) {
      k.cap(lawn, rect(CW, za, X0, zb), Math.max(0.12, s.ground((CW + X0) / 2, (za + zb) / 2) + 0.12));
    }
    rear(k, south(Q0, Q1, C0), 22.6); rear(k, north(Q0, Q1, Q2), STACK, 0, { w: 1.1, h: 1.7 }); rear(k, west(Q1, C0, Q2), 19.6);
    rear(k, kW, 19.2, annex ? 3 : 0);

    const I0 = -169.5, IT = HI + RISE - 0.3;
    mass(k, [W0, C0, I0, AZ0 + 0.1], 21);
    mass(k, [I0, N + RUN, Q0, Q2], IT);
    rear(k, west(I0, N + RUN, AZ0), IT, 21);
    rear(k, east(Q0, C0, Q2), IT, 0, { w: 1.2, h: 1.8 });
    coping(k, south(I0, Q0, Q2), IT, trimD, STACK); coping(k, west(I0, AZ0, Q2), IT, trimD, STACK);

    mass(k, [A0, AZ0, I0, AZ1], STACK, brickS, stackRoof);
    mass(k, [I0, Q2, A1, AZ1], STACK, brickS, stackRoof);
    stacks(k, aN); stacks(k, aW); stacks(k, aS);
    if (annex) stacks(k, south(L0, Q1, AZ1), 3);
    rear(k, east(A1, Q2, AZ1), STACK, 19.7, { w: 1.1, h: 1.4, bay: 5 });
    penthouse(k, [-210, 299, -192, 324], 27, plant);
    penthouse(k, [-206.5, 301.5, -200.5, 305.5], 30.4, plant, 27);
    penthouse(k, [-198, 310, -193, 321.5], 30, plant, 27);
    penthouse(k, [-180.3, 296, -172.3, 301.5], 31);
    penthouse(k, [-180.8, 303, -171.8, 309.3], 32.2);
    penthouse(k, [-180.3, 313.5, -171.8, Math.min(328, AZ1 - 0.4)], 31.8);
    penthouse(k, [-186, 308, -182, 315], 26.6, M.steel);
    penthouse(k, [-164.3, 306.3, -160.3, 312.3], 26.5, plant);
    penthouse(k, [-145.8, 309.8, -140.4, 316.3], 29);
    k.cbox(M.steel, -143, 29, 313, 2, 2.5, 2);
    for (const [x, z] of [[-156, 300], [-170, 300], [-188, 320], [-152, 322]]) k.hvac(x, STACK, z, 4, 2.5, 1.5);

    if (annex) {
      const LH = 2.9;
      mass(k, [L0, AZ1, XS, LZ], LH, brickS, paleRoof);
      mass(k, [XS, AZ1, Q1, C3], LH, brickS, paleRoof);
      for (const e of [lW, lS]) {
        coping(k, e, LH);
        if (k.mid) k.on(e, () => { for (const u of bays(e.len, Math.max(1, Math.round(e.len / 7)))) if (e.clear(u, 3, 1.6)) k.panel(M.darkFrame, u - 1.5, 1.1, u + 1.5, 2.2, 0.05); });
      }
      k.box(brickS, -156, LH, Math.min(AZ1 + 3, C3 - 3), Q1, 4.2, C3 - 0.5, 'be', paleRoof);
    }
  },
} satisfies Model;
