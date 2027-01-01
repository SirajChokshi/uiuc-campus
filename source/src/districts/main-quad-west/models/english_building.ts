import { M, edgesOf, mat, rect, tint, type Edge, type Kit, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { E, N, S, W, arched, block, chimney, cornice, disc, doorway, dormer, flight, glow, handrail, leaves, mass, oculus, pediment, quoins, railing, roofA, row, sash, slab, slope, squared, type Frame } from './_kit.ts';

const brick = mat('brick', 0x8e4f3c);
const brickD = tint(brick, 0.82);
const white = mat('plain', 0xeeede6, { r: 0.6 });
const whiteD = mat('plain', 0xcfcbbf, { r: 0.6 });
const trim = mat('plain', 0xd4cab2);
const plinth = mat('stone', 0xc8bdae);
const slate = mat('slate', 0x737b7e);
const lead = mat('plain', 0x7b8083, { r: 0.5, m: 0.3 });
const green = mat('metal', 0x7d9c94, { r: 0.6, m: 0.2 });
const darkLeaf = mat('plain', 0x4a3b33, { r: 0.5 });
const redLeaf = mat('plain', 0x7a3f2e, { r: 0.5 });
const honey = mat('wood', 0xb07a3c);

const ZC = -8.6, X0 = -75.3, X1 = -56.9, ZN = -38.7, ZS = 21.7;
const XT = -54.1, TW = 7.4, TZ = [ZC - 16.3, ZC + 16.3], XB = -58.6, XC = -55.3, FL = 1.2;
const C0 = TZ[0] + TW / 2, C1 = TZ[1] - TW / 2;

const lowRows: P2[] = [[2.3, 2.45], [6.2, 2.2]], highRows: P2[] = [[2.3, 2.45], [6.2, 2.2], [10.1, 1.45]];
const win = { fr: white, sill: trim, cols: 4, rows: 4, pad: 0.13 };

function shell(k: Kit, e: Edge, top: number, belt = 5.5) {
  k.wall(plinth, e, -3, 1.2); k.wall(brick, e, 1.2, top);
  k.on(e, () => { slab(k, trim, 0, belt, e.len, belt + 0.35, 0.1); cornice(k, white, 0, e.len, top, 0.65, 0.95, 0.8, 0.3); });
}

function range(k: Kit, f: Frame, e: Edge, top: number, us: number[], rows: P2[], skip?: (u: number) => boolean) {
  shell(k, e, top);
  const doors = f.along(e).map((d) => us.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a)));
  k.on(e, () => {
    if (k.lo) {
      for (const [y, h] of rows) for (const u of us) if (h > 1.7 || e.side === 'E') sash(k, u, y, 1.2, h, win);
      return;
    }
    for (const u of us) rows.forEach(([y, h], i) => {
      if (i === 0 && doors.includes(u)) { doorway(k, u, Math.max(0, f.g(e, u)), trim, 1.8, 2.5, darkLeaf); return; }
      sash(k, u, y, 1.2, h, { ...win, rows: h < 1.7 ? 2 : 4, lintel: i === 0 ? brickD : null });
    });
  });
}

function colonnade(k: Kit) {
  const e = E(XB, C0, C1), n = 9, p = e.len / n, us = row(0, e.len, n), d = XC - XB, y0 = 10.4, y1 = 12.3;
  k.wall(tint(brick, 0.92), e, -3, y0);
  k.solid(XB, -3, C0, XT - 0.5, FL, C1);
  k.on(e, () => {
    k.box(plinth, 0, -3, 0, e.len, FL, d + 0.7, 'nb');
    k.box(white, 0, y0, 0, e.len, y1, d + 0.5, 'new');
    if (k.mid) { k.box(white, 0, y1 - 0.1, d, e.len, y1 + 0.3, d + 0.9, 'new'); k.box(whiteD, 0, y0 + 0.5, d, e.len, y0 + 0.62, d + 0.56, 'new'); }
    slope(k, slate, [[0, 14, -1.6], [e.len, 14, -1.6], [e.len, y1 + 0.3, d + 0.9], [0, y1 + 0.3, d + 0.9]]);
    for (let i = 1; i < n; i++) {
      k.column(white, p * i, FL, d, 0.47, y0 - FL, 'ionic');
      if (k.hi) disc(k, whiteD, p * i, 11.5, 0.3, d + 0.52, 0.3, 10);
    }
    us.forEach((u) => {
      if (k.lo) { k.panel(M.glass, u - 0.75, FL + 0.1, u + 0.75, 4.9, 0.06); k.panel(M.glass, u - 0.75, 6.4, u + 0.75, 9.7, 0.06); return; }
      arched(k, u, FL + 0.1, 1.6, 3.5, { fr: redLeaf, rise: 0.4, cols: 2, rows: 5, pad: 0.1, head: FL + 2.7, key: trim, ring: brickD, ringT: 0.3 });
      sash(k, u, 6.4, 1.6, 3.3, { ...win, sill: null, cols: 4, rows: 5 });
      if (k.hi) {
        k.panel(whiteD, u - 0.8, 11.15, u + 0.8, 11.85, d + 0.52);
        k.box(white, u - 0.95, 6.1, 0, u + 0.95, 6.32, 0.5, 'n');
        railing(k, M.iron, u - 0.92, u + 0.92, 6.32, 0.47, 0.95);
        railing(k, M.iron, u - p / 2 + 0.55, u + p / 2 - 0.55, FL, d, 1.05);
      }
    });
    for (const u of row(1.5, e.len - 1.5, 7)) dormer(k, white, slate, u, 13.9, -1.6, 1.7, 2, 4.5);
  });
}

function crown(k: Kit, cx: number, cz: number, hx: number, hz: number, y: number, h: number) {
  for (const e of edgesOf(rect(cx - hx, cz - hz, cx + hx, cz + hz))) k.on(e, () => {
    const c = e.len / 2, side = e.side === 'N' || e.side === 'S', dep = side ? hz : hx;
    pediment(k, c, e.len, y, h, side || e.side === 'E' ? brick : white, white, { t: 0.4, d: 0.55, over: 0.45, modillions: !side });
    for (const x of [-0.45, e.len + 0.45]) slope(k, slate, [[x, y - 0.22, 0.5], [c, y + h + 0.15, 0.5], [c, y + h + 0.15, -dep], [x, y - 0.22, 0]]);
    if (e.side === 'E' && k.mid) { disc(k, white, c, y + 0.85, 0.4, 0.06, 0.55, 10); for (const s of [-1, 1]) disc(k, white, c + s * 0.85, y + 0.45, 0.55, 0.06, 0.18, 8); }
  });
  k.lathe(lead, cx, y + 1.2, cz, [[2.1, 0], [2.1, 1.35], [2.25, 1.4], [2.25, 1.6], [1.85, 1.62]], 8, { flat: true });
  k.dome(lead, cx, y + 2.8, cz, 1.85, 1.6, 16);
  if (k.hi) for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    k.tube(trim, [0, 0.5, 1, 1.45].map((t): V3 => [cx + Math.cos(a) * Math.cos(t) * 1.88, y + 2.8 + Math.sin(t) * 1.62, cz + Math.sin(a) * Math.cos(t) * 1.88]), 0.06, 4, false);
  }
  if (k.mid) k.lathe(lead, cx, y + 4.3, cz, [[0.25, 0], [0.12, 0.2], [0.28, 0.45], [0, 0.9]], 8);
}

function tower(k: Kit, f: Frame, zc: number, out: 'N' | 'S') {
  const top = 17.5, x0 = XT - 6.8, r = rect(x0, zc - TW / 2, XT, zc + TW / 2);
  f.take(XT, zc, 5);
  for (const e of mass(k, brick, r, top)) k.on(e, () => {
    const c = e.len / 2;
    cornice(k, white, 0, e.len, top, 0.7, 1.1, 0.6, 0.7);
    if (e.side === 'W') return;
    if (k.mid) k.box(plinth, -0.05, -3, 0, e.len + 0.05, 1.2, 0.06, 'nbt');
    const ends = e.side === 'E' ? [0.6, e.len - 0.6] : [e.side === 'N' ? 0.6 : e.len - 0.6];
    if (k.mid) for (const u of ends) {
      if (k.hi) k.box(brick, u - 0.65, 1.2, 0, u + 0.65, top - 1.6, 0.12, 'nbt');
      k.box(white, u - 0.7, top - 1.6, 0, u + 0.7, top - 1.05, 0.28, 'n');
      if (k.hi) for (const s of [-1, 1]) disc(k, whiteD, u + s * 0.45, top - 1.4, 0.2, 0.3, 0.2, 8);
    }
    if (e.side !== 'E') { if (e.side === out && k.mid) oculus(k, e.side === 'N' ? 2.4 : e.len - 2.4, 14.8, 0.55, white, white, 0.55, 6, false); return; }

    const g = f.g(e, c, 2);
    const dw = 2.5, dh = 3.6, ys = FL + dh - dw / 2;
    const lw = 1.8, ld = 1.6;
    k.box(plinth, c - lw, -2, 0, c + lw, FL, ld, 'bn'); k.solid(c - lw, -2, 0, c + lw, FL, ld);
    k.box(plinth, c - lw, FL, ld - 0.25, c + lw, FL + 0.75, ld, 'b');
    for (const s of [-1, 1]) k.at(c + s * lw, 0, ld / 2, (s * Math.PI) / 2, () => handrail(k, -s * (ld / 2 - 0.08), FL, 0, g, flight(k, plinth, 0, ld, FL, g, 0, 0.32)));
    if (k.lo) { k.panel(white, c - dw / 2, FL, c + dw / 2, FL + dh, 0.1); k.panel(white, c - 0.8, 6, c + 0.8, 10.6, 0.2); return; }
    k.archPanel(glow, c, FL, dw, dh, 0.07);
    k.archRing(brickD, c, ys, dw / 2, 0.45, 0.14);
    slab(k, white, c - dw / 2, ys - 0.2, c + dw / 2, ys + 0.05, 0.12);
    for (const s of [-1, 1]) { slab(k, white, c + s * 0.85 - 0.07, FL, c + s * 0.85 + 0.07, ys, 0.12); slab(k, white, c + s * (dw / 2) - 0.07, FL, c + s * (dw / 2) + 0.07, ys, 0.12); slab(k, trim, c + s * 1.5 - 0.3, ys - 0.15, c + s * 1.5 + 0.3, ys + 0.1, 0.18); }
    leaves(k, c, FL, 1.6, ys - 0.2 - FL, white, 2, 1.1, 0.1);
    slab(k, trim, c - 0.18, FL + dh - 0.05, c + 0.18, FL + dh + 0.55, 0.2);
    if (k.hi) { k.lantern(c - 2.1, FL + 2.3, 0.4); k.lantern(c + 2.1, FL + 2.3, 0.4); }
    k.light([c, FL + 3, 1.5]);

    k.box(trim, c - 2.3, 5.75, 0, c + 2.3, 6.05, 1.15, 'n');
    k.balustrade(trim, c - 2.2, c + 2.2, 6.05, 0.98, 0.95);
    for (const s of [-1, 1]) { k.box(trim, c + s * 1.9 - 0.2, 5.15, 0, c + s * 1.9 + 0.2, 5.75, 0.8, 'nt'); k.box(tint(trim, 0.88), c + s * 2.1 - 0.12, 6.05, 0, c + s * 2.1 + 0.12, 7, 0.85, 'nb'); }
    k.box(white, c - 0.85, 6.05, 0, c + 0.85, 10.6, 0.5, 'nb');
    sash(k, c, 6.4, 1.2, 1.9, { ...win, sill: null, pad: 0, z: 0.5 });
    sash(k, c, 8.6, 1.2, 1.7, { ...win, sill: null, pad: 0, z: 0.5, cols: 3, rows: 3 });
    k.box(trim, c - 1.35, 11.05, 0, c + 1.35, 11.35, 0.55, 'n');
    if (k.hi) {
      for (const s of [-1, 1]) { k.box(M.glass, c + s * 0.86 - 0.01, 6.5, 0.1, c + s * 0.86 + 0.01, 10.2, 0.4, 'nsbt'); k.box(trim, c + s * 1.1 - 0.13, 10.2, 0, c + s * 1.1 + 0.13, 11.05, 0.4, 'nt'); }
      k.tube(trim, [-1.1, -0.55, 0, 0.55, 1.1].map((x): V3 => [c + x, 10.65 + 0.25 * x * x, 0.55]), 0.13, 5);
    } else k.box(trim, c - 1.1, 10.6, 0, c + 1.1, 11.05, 0.4, 'nt');
    arched(k, c, 12.6, 1.3, 2.5, { fr: white, key: trim, impost: trim, cols: 3, rows: 4 });
    k.box(white, c - 1.3, 12.35, 0, c + 1.3, 12.6, 0.9, 'n');
    railing(k, white, c - 1.25, c + 1.25, 12.6, 0.86, 1, 'cross');
    if (k.hi) for (const s of [-1, 1]) { k.box(white, c + s * 0.95 - 0.1, 11.9, 0, c + s * 0.95 + 0.1, 12.35, 0.5, 'nt'); k.box(white, c + s * 1.25 - 0.06, 13.55, 0, c + s * 1.25 + 0.06, 13.65, 0.9, 'n'); }
  });
  crown(k, (x0 + XT) / 2, zc, 3.4, TW / 2, top, 2.3);
}

function eastRange(k: Kit, f: Frame) {
  const top = 12.8, rise = 5.5, sl = rise / (X1 - X0) * 2;
  k.solid(X0, -3, ZN, X1, top, ZS);
  for (const [a, b] of [[ZN, TZ[0] - TW / 2], [TZ[1] + TW / 2, ZS]]) { const e = E(X1, a, b); range(k, f, e, top, row(0.3, e.len - 0.3, 3), highRows); }
  for (const e of [N(X0, X1, ZN), S(X0, X1, ZS)]) {
    const L = e.len;
    range(k, f, e, top, [2.6, 6.2, L - 6.2, L - 2.6], highRows);
    k.on(e, () => { pediment(k, L / 2, L, top, rise, brick, white, { t: 0.45, d: 0.55, over: 0.6, modillions: true }); block(k, brickD, L / 2 - 1.2, 1.2, L / 2 + 1.2, top - 1, 0.08); k.panel(brick, L / 2 - 1.1, top, L / 2 + 1.1, top + rise - 0.8, 0.03); });
    chimney(k, brick, trim, (X0 + X1) / 2, e.a[1] - e.nz * 0.6, top + 4.5, top + rise + 2.6, 2.2, 1.1);
  }
  const w = W(X0, ZN, ZS);
  k.wall(brick, w, -3, top);
  k.on(w, () => {
    cornice(k, white, 0, w.len, top, 0.5, 0.8, 0);
    if (k.hi) for (const u of row(15, 45, 6)) dormer(k, white, slate, u, top + 0.8, -1.2, 1.5, 1.7, 4);
  });
  roofA(k, slate, 'z', ZN - 0.5, ZS + 0.5, X0 - 0.6, X1 + 0.6, top + 0.12 - 0.6 * sl, top + rise + 0.15);
}

function porch(k: Kit, f: Frame, e: Edge, c: number) {
  const w = 13.6, a = c - w / 2, b = c + w / 2, d = 3.8, y = 1.15, yt = y + 6.9, g = f.g(e, c, 7);
  f.take(...e.at(c, 4), 6);
  k.on(e, () => {
    flight(k, plinth, c, w, y, g, d + 0.5);
    k.box(white, a, yt, 0, b, 9.2, d + 0.5, 'n');
    k.box(white, a - 0.3, 9.2, 0, b + 0.3, 9.55, d + 0.8, 'n', mat('plain', 0xa9b0b8));
    if (k.mid) k.box(white, a + 0.2, 4.75, 0, b - 0.2, 5.15, d + 0.2, 'n');
    const cs = [0, 1, 2, 3].map((i) => a + 0.45 + ((w - 0.9) * i) / 3);
    for (const u of cs) { k.column(white, u, y, d, 0.33, yt - y, 'doric'); if (k.hi) k.box(white, u - 0.3, y, 0, u + 0.3, yt, 0.12, 'nbt'); }
    if (k.lo) return;
    for (let i = 0; i < 3; i++) {
      railing(k, white, cs[i] + 0.33, cs[i + 1] - 0.33, 5.15, d, 1, 'cross');
      const m = (cs[i] + cs[i + 1]) / 2;
      sash(k, m, 5.3, 1.2, 2.3, { ...win, sill: null });
      if (i !== 1) sash(k, m, 2.2, 1.2, 2.2, win);
    }
    for (const s of [a + 0.45, b - 0.45]) k.at(s, 0, 0, -Math.PI / 2, () => { railing(k, white, 0.1, d - 0.3, 5.15, 0, 1, 'cross'); railing(k, white, 0.1, d - 0.3, y, 0, 1, 'cross'); });
    railing(k, white, cs[0] + 0.33, cs[0] + 2.8, y, d, 1, 'cross'); railing(k, white, cs[3] - 2.8, cs[3] - 0.33, y, d, 1, 'cross');
    k.box(brick, c - 1.7, y, 0, c + 1.7, y + 3.3, 0.9, 'nb');
    leaves(k, c, y, 2.8, 2.3, darkLeaf, 3, 0.2, 0.93);
    k.panel(glow, c - 1.4, y + 2.45, c + 1.4, y + 3.05, 0.93);
    k.light([c, 4, 2]);
  });
}

function link(k: Kit, f: Frame, e: Edge) {
  const top = 10, c = e.len / 2, g = f.g(e, c, 5);
  f.take(...e.mid, 4);
  shell(k, e, top, 5.4);
  k.on(e, () => {
    flight(k, plinth, c, 3.2, 1.15, g, 1.4);
    if (k.lo) return;
    arched(k, c, 1.15, 2.6, 2.9, { fr: white, gl: glow, rise: 0.55, head: 3.5, ring: brickD, key: trim, cols: 1, rows: 1, fan: 5 });
    leaves(k, c, 1.15, 1.7, 2.3, honey, 2, 1.2, 0.12);
    k.panel(trim, c - 1.1, 4.75, c + 1.1, 5.3, 0.12);
    sash(k, c, 6.1, 1.3, 2.4, { ...win, lintel: trim, key: trim });
    for (const s of [-1, 1]) handrail(k, c + s * 1.5, 1.15, 1.4, g, 1.4 + (1.15 - g) * 2.1);
  });
}

function westWing(k: Kit, e: Edge) {
  const top = 10, c = e.len / 2;
  shell(k, e, top, 5.6);
  k.on(e, () => {
    pediment(k, c, e.len, top, 3.3, brick, white, { t: 0.45, d: 0.55, over: 0.55 });
    if (k.mid) oculus(k, c, top + 1.25, 0.6, trim, white);
    for (const [x, d] of [[0, 1], [e.len, -1]]) quoins(k, trim, x, d, 1.2, top - 0.9, 0.8, 0.95);
    for (const u of [c - 2.9, c, c + 2.9]) { sash(k, u, 2.3, 1.1, 2.1, { ...win, cols: 3, lintel: brickD }); sash(k, u, 6.1, 1.3, 2.4, win); }
  });
}

function westBlock(k: Kit, f: Frame) {
  const x0 = -110.9, x1 = -94.3, z0 = ZC - 14.7, z1 = ZC + 14.7, top = 12.2, rise = 5.4, cx = (x0 + x1) / 2;
  f.take(x0, ZC, 4);
  const es = mass(k, brick, rect(x0, z0, x1, z1), top);
  for (const e of es) k.on(e, () => {
    slab(k, plinth, 0, -3, e.len, 1.4, 0.08);
    if (e.side === 'W') { cornice(k, white, 0, 13.1, top, 0.65, 0.95, 0.75, 0.1); cornice(k, white, 16.3, e.len, top, 0.65, 0.95, 0.75, 0.1); }
    else cornice(k, white, 0, e.len, top, 0.65, 0.95, 0, 0.6);
    if (e.side === 'N' || e.side === 'S') pediment(k, e.len / 2, e.len, top, rise, brick, white, { t: 0.45, d: 0.55, over: 0.6 });
    if (e.side !== 'W') return;
    const c = e.len / 2;
    slab(k, trim, 0, 5.6, c - 3.2, 5.95, 0.1); slab(k, trim, c + 3.2, 5.6, e.len, 5.95, 0.1);
    slab(k, trim, 0, 7, c - 2.8, 7.25, 0.12); slab(k, trim, c + 2.8, 7, e.len, 7.25, 0.12);
    for (const [x, d] of [[0, 1], [e.len, -1], [c - 3.6, -1], [c + 3.6, 1]]) quoins(k, trim, x, d, 1.4, top - 0.9, 0.85, 0.95);
    for (const s of [-1, 1]) for (const o of [-2.9, 0, 2.9]) {
      const u = c + s * 9.2 + o;
      sash(k, u, 2.6, 1.05, 2, { ...win, cols: 3, lintel: brickD });
      sash(k, u, 7.35, 1.35, 2.6, { ...win, sill: null, rows: 5 });
      if (k.mid) slab(k, trim, u - 0.8, 6.2, u + 0.8, 6.85, 0.08);
    }
    block(k, trim, c - 2.6, 1.2, c + 2.6, 5.1, 0.2);
    k.panel(tint(plinth, 0.8), c - 1.9, 1.4, c + 1.9, 4.6, 0.24);
    leaves(k, c, 1.4, 1.7, 2.6, darkLeaf, 2, 1.3, 0.27);
    block(k, trim, c - 2.85, 5.1, c + 2.85, 5.6, 0.4);
    if (k.mid) for (const s of [-1, 1]) sash(k, c + s * 3.2, 2.6, 0.35, 2, { ...win, cols: 1, pad: 0.05 });
    pediment(k, c, 9, top, 3.2, brick, white, { t: 0.45, d: 0.6, over: 0.6, modillions: true });
    arched(k, c, 7.3, 2.2, 5.8, { fr: white, ring: trim, ringT: 0.35, key: trim, cols: 3, rows: 6, sill: trim, fan: 6 });
    for (const s of [-1, 1]) {
      sash(k, c + s * 2, 7.3, 1.1, 3.7, { ...win, cols: 2, rows: 5, sill: trim, lintel: white });
      if (k.mid) slab(k, white, c + s * 1.3 - 0.14, 7.3, c + s * 1.3 + 0.14, 11.4, 0.2, 0.15);
    }
  });
  const sl = rise / (cx - x0);
  roofA(k, slate, 'z', z0 - 0.5, z1 + 0.5, x0 - 0.6, x1 + 0.6, top + 0.12 - 0.6 * sl, top + rise + 0.15);
  roofA(k, slate, 'x', x0 - 0.55, x1 + 0.4, ZC - 5, ZC + 5, top + 0.12 - 0.3, top + 3.35);
  k.on(E(x1, z0, z1), () => pediment(k, 14.7, 9, top, 3.2, brick, white, { t: 0.4, d: 0.4 }));
  for (const z of [z0 + 0.7, z1 - 0.7]) chimney(k, brick, trim, cx, z, top + 4.5, 20, 2.4, 1.1);
  k.cbox(white, cx, 16.5, ZC, 3.4, 2.6, 3.4);
  k.cbox(white, cx, 19.1, ZC, 2.8, 3, 2.8, 'bt');
  if (k.mid) for (const e of edgesOf(rect(cx - 1.4, ZC - 1.4, cx + 1.4, ZC + 1.4))) k.on(e, () => arched(k, 1.4, 19.5, 1.3, 2.2, { fr: white, cols: 2, rows: 4, pad: 0.05, gl: mat('plain', 0x55585a) }));
  k.cbox(white, cx, 22.1, ZC, 3.4, 0.35, 3.4, '');
  k.lathe(lead, cx, 22.45, ZC, [[1.75, 0], [1.65, 0.6], [1.25, 1.5], [0.65, 2.2], [0.25, 2.5], [0.22, 3], [0.06, 3.3], [0.03, 5.25]], 8, { flat: true });
}

const model: Model = {
  key: 'english_building', name: 'English Building', ids: ['osm:way/137490832'], match: /(?!)/,
  ref: [-111.2, -39.1, -51.9, 26.1], height: 12.8, view: [1, 0], ownCollision: true,
  doorStyle: { trim, leaf: darkLeaf },
  build(k, s) {
    squared(k, s, -81.5, -6.5, 0.0175, (f) => {
      eastRange(k, f); colonnade(k);
      tower(k, f, TZ[0], 'N'); tower(k, f, TZ[1], 'S');
      westBlock(k, f);
      const lx = -106.4, ww = -107.4, sp = 10, rise = 3.3;
      for (const n of [-1, 1]) {
        const zo = n < 0 ? ZN : ZS, zw = ZC + n * 18.9, zb = ZC + n * 14.7, zi = ZC + n * 16.6;
        const lo = Math.min(zo, zw), hi = Math.max(zo, zw), cl = Math.min(zw, zb), ch = Math.max(zw, zb);
        k.solidPrism(rect(ww, lo, X0, hi), -3, sp); k.solid(lx, -3, cl, X0, sp, ch);
        const front = n < 0 ? N(ww, X0, zo) : S(ww, X0, zo);
        const pc = n > 0 ? -92.5 - ww : -100, us = n < 0 ? row(0.6, front.len - 0.6, 8) : [4, pc + 9.2, pc + 12.2, pc + 15.2];
        range(k, f, front, sp, us, lowRows);
        if (n > 0) porch(k, f, front, pc);
        k.on(front, () => { for (const u of row(2, front.len - 2, 6)) dormer(k, white, slate, u, sp + 0.9, -1.3, 1.5, 1.7, 4.4); });
        westWing(k, W(ww, lo, hi));
        link(k, f, W(lx, cl, ch));
        k.wall(brick, n < 0 ? S(ww, lx, zw) : N(ww, lx, zw), -3, sp);
        const zm = (lo + hi) / 2, sl = rise / ((hi - lo) / 2), ih = Math.abs(zi - zm);
        const yo = sp + 0.12 - 0.6 * sl, yi = sp + rise + 0.15 - ih * sl;
        if (n < 0) roofA(k, slate, 'x', ww - 0.5, X0 + 6, zo - 0.6, zi, yi, sp + rise + 0.15, zm, yo);
        else roofA(k, slate, 'x', ww - 0.5, X0 + 6, zi, zo + 0.6, yo, sp + rise + 0.15, zm, yi);
        const inner = n < 0 ? S(lx, X0, zi) : N(lx, X0, zi);
        k.wall(brick, inner, 5, yi - 0.1);
        if (k.hi) k.on(inner, () => { for (const u of row(13, inner.len - 1, 4)) { const v = n < 0 ? u : inner.len - u; dormer(k, white, slate, v, sp + 1.4, -0.6, 1.3, 1.3, 3.6); } });
      }
      const a0 = -94.3, am = (a0 + X0) / 2, z0 = ZC - 15, z1 = ZC + 15;
      k.cap(mat('concrete', 0x77767a), rect(a0, ZC - 17, X0, ZC + 17), 5.6);
      k.solid(a0, -3, ZC - 17, X0, 6, ZC + 17);
      const yA = (x: number) => 9.9 - Math.abs(x - am) * 0.36;
      for (const [p, q, m] of [[a0, am - 2, green], [am - 2, am, mat('glass', 0x8a9aa2)], [am, am + 2, mat('glass', 0x8a9aa2)], [am + 2, X0, green]] as const)
        slope(k, m, [[p, yA(p), z0], [q, yA(q), z0], [q, yA(q), z1], [p, yA(p), z1]]);
    });
  },
};
export default model;
