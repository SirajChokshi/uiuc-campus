import type { XZ } from '../../../core/data.ts';
import { Edge, edgesOf, M, mat, rect, sides, tint, type Kit, type Mat, type P2 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0x94503f);
const tan = mat('plain', 0xb0a693, { r: 0.85 });
const cream = mat('plain', 0xd6cdb8, { r: 0.8 });
const stone = mat('stone', 0xc4b59c, { r: 0.85 });
const alu = mat('plain', 0xa9adb0, { r: 0.45, m: 0.3 });
const white = mat('plain', 0xe9e9e5, { r: 0.5 });
const post = mat('plain', 0xc2c3c0, { r: 0.5 });
const grey = mat('plain', 0x7d8285, { r: 0.7 });
const roof = mat('concrete', 0x777573);
const lightRoof = mat('concrete', 0xb9bab8);
const seam = mat('metal', 0x8f9396, { r: 0.65, m: 0.2 });
const glass = mat('glass', 0x4a5c66);
const clear = mat('glass', 0x56686c);
const solar = mat('plain', 0x232c40, { r: 0.25, m: 0.5 });
const red = mat('plain', 0xc8402e, { r: 0.5, glow: 0.3 });

const X0 = -893.6, X1 = -874.3, Z0 = 1509.5, Z1 = 1581.5;
const F = [0, 4.3, 7.55, 10.8, 14.05, 17.3];
const LOW = 5.2, WEST = 6.3, WING = 6.6;

const ORIG: XZ[] = [[-874.8, 1514.7], [-861.6, 1514.7], [-861.9, 1504], [-858.7, 1502.9], [-860.8, 1494.3], [-841.5, 1488.6], [-839, 1497.5], [-833.2, 1495.4], [-825.9, 1495.3], [-819.5, 1495.8], [-820.3, 1560.4], [-826.6, 1560.2], [-826.8, 1563.1], [-833.6, 1562.8], [-857.5, 1569.4], [-859.8, 1562.2], [-874.8, 1566]];
const REST: XZ[] = [[-909.8, 1504.4], [-889, 1504], [-889.1, 1502.1], [-873.3, 1502.2], [-873, 1514.7], [-874.8, 1514.7], [-874.8, 1510], [X0, 1510], [X0, 1532.6], [-902, 1535.7]];
const OVERHANG: XZ[] = [[-912.3, 1502.5], [-874, 1501.8], [-874, 1510], [X0, 1510], [-893.6, 1533.5], [-903.9, 1536.6]];
const EAST: XZ[] = [[-820.6, 1549.1], [-816.9, 1548.8], [-778.2, 1538], [-748.1, 1538], [-732.9, 1534.2], [-725, 1564.8], [-787.8, 1582.2], [-791.9, 1564.9], [-816.9, 1571.6], [-820.6, 1559]];

const agreed = { w: 1.9, h: 2.4, f: 0.06, stile: 0.11, sill: 0.25, head: 0.11 };
const bright = mat('plain', 0xc9cacc, { r: 0.45, m: 0.3 }), handle = mat('plain', 0xc0c2c4, { r: 0.4, m: 0.7 });
const PROUD = 0.24;
const onWall = (e: Edge, p: XZ) => { const u = e.u(...p); return { e, u, at: e.at(u, PROUD) }; };
const lobby = new Edge([-825.9, 1495.3], [-833.3, 1495.3]), north = [-827.95, -831.25].map((x) => onWall(lobby, [x, 1495.49])), wing = onWall(new Edge([-778.2, 1538], [-816.9, 1548.8]), [-792.817, 1542.276]);

function agreedDoor(k: Kit, u: number, transom = 0, z = PROUD) {
  const { w, h, f, stile, sill, head } = agreed, x0 = u - w / 2, x1 = u + w / 2, top = transom ? h + f + transom : h;
  k.panel({ ...clear, glow: 1.1 }, x0, 0, x1, top, z - 0.03);
  if (k.lo) return;
  for (const x of [x0 - f, x1]) k.relief(bright, x, 0, x + f, top + f, 0.08, z - 0.04);
  k.relief(bright, x0, top, x1, top + f, 0.08, z - 0.04);
  if (transom) k.relief(bright, x0, h, x1, h + f, 0.08, z - 0.04);
  for (const a of [x0, u]) {
    const b = a + w / 2;
    k.relief(bright, a, 0, a + stile, h, 0.04, z - 0.04); k.relief(bright, b - stile, 0, b, h, 0.04, z - 0.04);
    k.relief(bright, a, 0, b, sill, 0.04, z - 0.04); k.relief(bright, a, h - head, b, h, 0.04, z - 0.04);
    if (k.hi) k.relief(handle, a + 0.1, 1, b - 0.1, 1.07, 0.07, z);
  }
}

function hotelDoor(k: Kit, u: number, y: number, z = PROUD) {
  if (k.lo) return;
  const { f, stile, sill, head } = agreed, w = 2.2, h = 2.3, side = 1.21, top = h + f + 0.54;
  const x0 = u - w / 2, x1 = u + w / 2, l = x0 - f - side, r = x1 + f + side;
  k.at(0, y, 0, 0, () => {
    k.panel({ ...clear, glow: 1.1 }, l, 0, r, top, z - 0.03);
    for (const x of [l - f, x0 - f, x1, r]) k.relief(bright, x, 0, x + f, top + f, 0.08, z - 0.04);
    k.relief(bright, l, top, r, top + f, 0.08, z - 0.04);
    k.relief(bright, l, h, r, h + f, 0.08, z - 0.04);
    for (const x of [l, x1 + f]) k.relief(bright, x, 0, x + side, f, 0.08, z - 0.04);
    for (const a of [x0, u]) {
      const b = a + w / 2;
      k.relief(bright, a, 0, a + stile, h, 0.04, z - 0.04); k.relief(bright, b - stile, 0, b, h, 0.04, z - 0.04);
      k.relief(bright, a, 0, b, sill, 0.04, z - 0.04); k.relief(bright, a, h - head, b, h, 0.04, z - 0.04);
      k.relief(bright, a, h * 0.443, b, h * 0.478, 0.04, z - 0.04);
    }
  });
}

const freeStanding = (e: Edge) => !(e.len < 2.5 || (e.mid[0] > X0 - 1 && e.mid[0] < X1 + 0.3 && e.mid[1] > Z0 - 0.2 && e.mid[1] < Z1));

function roomWin(k: Kit, u: number, y: number, w = 1.9) {
  const h = 1.9, x0 = u - w / 2, x1 = u + w / 2;
  if (k.hi) {
    k.panel(alu, x0 - 0.07, y - 0.07, x1 + 0.07, y + h + 0.07, 0.03);
    k.relief(cream, x0 - 0.12, y - 0.2, x1 + 0.12, y - 0.06, 0.14);
  }
  k.panel(k.glassFor({ glass, lit: 0.35 }), x0, y, x1, y + h, 0.06);
  if (k.hi) { k.panel(alu, x0 + 0.52, y, x0 + 0.6, y + h, 0.09); k.panel(alu, x0, y + 1.4, x0 + 0.55, y + 1.47, 0.09); }
}

function run(k: Kit, e: Edge, u0: number, u1: number, f0: number, f1: number, d = 0) {
  if (u1 - u0 < 3) return;
  const n = Math.max(1, Math.round((u1 - u0) / 4.2)), bw = (u1 - u0) / n;
  k.on(e, () => k.at(0, 0, d, 0, () => {
    for (let f = f0; f < f1; f++) for (let i = 0; i < n; i++) {
      const u = u0 + (i + 0.5) * bw;
      if (f === 0) {
        if (!e.clear(u, 2.6, 0.6)) continue;
        if (k.mid) k.panel(cream, u - 1.45, 0.8, u + 1.45, 3.3, 0.02);
        k.win(u, 0.95, { w: 2.6, h: 2.2, frame: alu, trim: null, cols: 3, rows: 1, glass });
      } else roomWin(k, u, F[f] + 0.75);
    }
  }));
}

function bay(k: Kit, e: Edge, u0: number, u1: number) {
  k.on(e, () => {
    k.box(brick, u0, F[1] - 0.3, 0, u1, F[4] + 0.2, 0.6, 'n');
    if (k.mid) { k.box(cream, u0 - 0.05, F[4] + 0.2, 0, u1 + 0.05, F[4] + 0.4, 0.66, 'n'); k.box(cream, u0 - 0.05, F[1] - 0.4, 0, u1 + 0.05, F[1] - 0.1, 0.66, 'n'); }
  });
  run(k, e, u0 + 0.4, u1 - 0.4, 1, 4, 0.6);
}

function hotel(k: Kit) {
  const r = rect(X0, Z0, X1, Z1), S = sides(X0, Z0, X1, Z1);
  k.prism(brick, r, -3, F[4], null);
  k.prism(tan, r, F[4], F[5], roof);
  k.band(white, r, F[5] - 0.25, F[5] + 0.1, 0.9);
  k.parapet(tan, r, F[5], 0.5);
  k.solidPrism(r, -3, F[5]);
  k.band(cream, r, F[1] - 0.4, F[1] - 0.1, 0.1);
  if (k.mid) k.band(cream, r, F[4] - 0.1, F[4] + 0.1, 0.1);
  return S;
}

function west(k: Kit, e: Edge) {
  const c0 = 1552.6 - Z0, c1 = 1562.4 - Z0, j = 1533 - Z0;
  k.on(e, () => {
    k.panel(tan, c0, F[1] - 0.4, c1, F[4] + 0.1, 0.14);
    if (k.mid) for (const u of [c0 + 0.6, c1 - 1.8]) k.relief(tint(tan, 1.1), u, 6.6, u + 1.2, F[5] - 0.2, 0.25);
  });
  k.curtain(e, 0.05, 3.9, { u0: c0 + 0.3, u1: c1 - 0.3, glass: clear, frame: alu, bay: 1.5, row: 2.6, lit: 0.9, d: 0.08 });
  run(k, e, 1, j - 1, 2, 5); run(k, e, j, c0, 0, 1); run(k, e, j, c0, 4, 5);
  run(k, e, c0 + 2.2, c1 - 2.2, 2, 5, 0.14);
  run(k, e, c1 + 0.4, c1 + 12.4, 0, 1); run(k, e, c1 + 0.4, c1 + 12.4, 4, 5); run(k, e, c1 + 13, e.len - 0.5, 0, 5);
  bay(k, e, j + 0.2, c0); bay(k, e, c1, c1 + 12.8);
}

function east(k: Kit, e: Edge) {
  const j = Z1 - 1566;
  run(k, e, 1, j - 0.5, 0, 5); run(k, e, j + 1, e.len - 1, 2, 5);
  k.on(e, () => { for (let u = j + 3.6; u < e.len - 2; u += 4.2) k.panel(glass, u - 0.95, F[1] + 0.9, u + 0.95, F[1] + 2.65, 0.06); });
}

function ends(k: Kit, e: Edge, low: boolean) {
  const m = e.len / 2;
  k.on(e, () => {
    k.panel(tan, m - 0.5, low ? WEST : 0, m + 6.5, F[4], 0.05);
    if (k.mid) k.relief(brick, 0, low ? WEST : 0, 1.4, F[5] - 0.3, 0.3);
  });
  run(k, e, 1.6, m - 0.6, low ? 2 : 0, 5);
}

function glassDoor(k: Kit, u: number, y = 0, w = 2.4, d = 0.1) {
  if (k.lo) return;
  k.at(0, y, d, 0, () => {
    k.relief(alu, -w / 2 + u - 0.12, 0, u + w / 2 + 0.12, 2.65, 0.08);
    k.panel({ ...clear, glow: 1.1 }, u - w / 2, 0.1, u + w / 2, 2.5, 0.1);
    k.panel(alu, u - 0.06, 0, u + 0.06, 2.6, 0.13);
    if (k.hi) for (const s of [-0.6, 0.6]) k.panel(M.steel, u + s - 0.4, 1, u + s + 0.4, 1.08, 0.15);
  });
}

function hotelLetters(k: Kit) {
  const H = 1.2, t = 0.15, w = 0.56, gapW = 0.1, ink = mat('plain', 0xf1f1ec, { r: 0.5, glow: 0.6 });
  let x = -(5 * w + 4 * gapW) / 2;
  const st = (m: Mat, a: number, b: number, c: number, d: number) => k.box(m, x + a, b, -0.07, x + c, d, 0.07, '');
  const oval = (rx: number, ry: number) => Array.from({ length: k.pick(14, 10, 6) }, (_, i): P2 => { const q = (i / k.pick(14, 10, 6)) * Math.PI * 2; return [x + w / 2 + Math.cos(q) * rx, H / 2 + Math.sin(q) * ry]; });
  st(red, 0, 0, t, H); st(red, w - t, 0, w, H); st(red, t, 0.6, w - t, 0.75);
  x += w + gapW;
  const O = oval(w / 2 + 0.02, H / 2), I = oval(w / 2 - 0.13, H / 2 - 0.17).reverse();
  k.extrude(ink, O, -0.07, 0.07, [I], true);
  x += w + gapW;
  st(ink, 0, H - t, w, H); st(ink, (w - t) / 2, 0, (w + t) / 2, H - t);
  x += w + gapW;
  st(ink, 0, 0, t, H); for (const y of [0, 0.54, H - t]) st(ink, t, y, w - 0.04, y + t);
  x += w + gapW;
  st(ink, 0, 0, t, H); st(ink, t, 0, w - 0.04, t);
}

function driveCanopy(k: Kit) {
  const L = 13, top = 6.6, bot = 5.9;
  k.at(X0 + 0.6, 0, 1557.4, Math.atan(0.27) - Math.PI / 2, () => {
    k.box(white, -4.3, bot, 0, 4.3, top, L, 'n', tint(roof, 1.1));
    k.solid(-4.3, bot, 0, 4.3, top, L);
    const bz = 12.55, bx = 2.3;
    for (const s of [-bx, bx]) { k.cyl(post, s, -1, bz, 0.32, bot + 1, 12); k.solid(s - 0.3, -1, bz - 0.3, s + 0.3, bot, bz + 0.3); }
    const by = 4.25;
    k.box(post, -bx, by - 0.12, bz - 0.12, bx, by, bz + 0.12, '');
    if (k.mid) k.at(0, by, bz, 0, () => hotelLetters(k));
    if (k.hi) for (const zz of [3, 6.5, 11.5]) for (const s of [-1.8, 1.8]) k.box(M.lamp, s - 0.1, bot - 0.03, zz - 0.1, s + 0.1, bot, zz + 0.1, 't');
  });
  if (k.mid) k.light([-900, 5.4, 1559], 0xffd9a8, 1.2, 14);
}

function conferenceEntry(k: Kit) {
  const x0 = -833.3, x1 = -825.9, lob = 1495.3, top = 7.7, bot = 7.0;
  k.box(grey, x0, -3, lob + 0.05, x1, bot, 1507, 'b');
  const S = sides(x0, lob, x1, 1507);
  for (const e of [S.N, S.E.sub(4.7, 11.7), S.W.sub(0, 1.6)]) k.curtain(e, 0.05, bot, { glass: clear, frame: white, bay: 1.5, row: 1.4, lit: 0.9 });
  k.curtain(S.W.sub(1.6, 9), LOW, bot, { glass: clear, frame: white, bay: 1.5, row: 1.8, lit: 0.6 });
  k.curtain(S.E.sub(0, 4.7), LOW, bot, { glass: clear, frame: white, bay: 1.5, row: 1.8, lit: 0.6 });
  k.box(white, x0 - 0.1, bot, 1476.1, x1 + 0.1, top, 1507, '', tint(roof, 0.95));
  k.solid(x0, bot, 1476.1, x1, top, 1507);
  k.solid(x0, -3, lob, x1, bot, 1507);
  if (k.hi) for (let z = 1479; z < 1495; z += 3.5) for (const x of [-828.4, -830.6]) k.box(M.lamp, x - 0.1, bot - 0.03, z - 0.1, x + 0.1, bot, z + 0.1, 't');
  if (k.mid) { k.light([-829, 6.4, 1490], 0xffd9a8, 1.2, 16); k.light([-829, 6.4, 1481], 0xffd9a8, 1, 12); }
  const wa = 1483.5, wb = lob + 0.5;
  k.solid(x0, -3, wa, x0 + 0.9, bot, wb);
  k.box(stone, x0, -1, wa, x0 + 0.9, 0, wb, 'b');
  const up = 3;
  k.solid(x0, top, wa, x0 + 0.9, top + up, wb);
  if (k.lo) { k.box(stone, x0, 0, wa, x0 + 0.9, bot, wb, 'bt'); k.box(stone, x0, top, wa, x0 + 0.9, top + up, wb, 'b'); return; }
  const xm = x0 + 0.45;
  k.beam(white, [xm, top + 2, wa + 0.2], [xm, top - 0.05, wa - 5.5], 0.12);
  k.beam(white, [x1 - 0.8, top - 0.05, wa + 3.5], [x0 + 0.8, top + 2.2, wa + 6], 0.12);
  const hole = (u: number, y: number, w: number, h: number): P2[] => [[u - w / 2, y], [u - w / 2, y + h], [u + w / 2, y + h], [u + w / 2, y]];
  k.face(x0, wa, -1, 0, () => k.extrude(stone, [[0, 0], [wb - wa, 0], [wb - wa, bot], [0, bot]], -0.9, 0, [hole(1.8, 1, 0.7, 1), hole(3.3, 1, 0.7, 1), hole(5.1, 1, 1.3, 1), hole(1.8, 3.3, 0.7, 1), hole(4.2, 3.6, 0.7, 1), hole(1.8, 5.6, 0.7, 0.8), hole(5.1, 5.6, 0.7, 0.8)], true));
  k.face(x0, wa, -1, 0, () => k.extrude(stone, [[0, top], [wb - wa, top], [wb - wa, top + up], [0, top + up]], -0.9, 0, [hole(3.6, top + 0.6, 0.7, 0.8), hole(6.4, top + 0.6, 0.7, 0.8)], true));
}

function original(k: Kit) {
  k.prism(brick, ORIG, -3, LOW, roof);
  k.solidPrism(ORIG, -3, LOW);
  k.band(cream, ORIG, LOW - 0.2, LOW + 0.15, 0.1);
  k.parapet(brick, ORIG, LOW, 0.3);
  for (const e of edgesOf(ORIG)) {
    if (!freeStanding(e) || e.len < 3) continue;
    const [mx, mz] = e.mid;
    if (Math.abs(mz - 1514.7) < 0.3 || (mz < 1495.5 && mx < -825)) { k.curtain(e, 0.1, LOW - 0.4, { glass: clear, frame: white, bay: 1.6, row: 2.4, lit: 0.8 }); continue; }
    if (Math.abs(mx + 822.7) < 0.5 && mz < 1497) {
      k.on(e, () => {
        k.sign({ text: 'ILLINOIS\nCONFERENCE CENTER', fg: 0xf2f0ea, bg: null, font: 'bold', glow: 0.4 }, e.len / 2, 4.3, 5.8, 1.4, 0.12);
        if (k.mid) k.relief(cream, 0, 3.2, e.len, 3.55, 0.08);
      });
      continue;
    }
    if (mx > -821) { wings(k, e, e.u(mx, 1549), e.len); continue; }
    if (mx > -837 && mz < 1497) { k.curtain(e.sub(1, e.len - 1), 0.6, 3.6, { glass: clear, frame: white, bay: 1.4, row: 3, lit: 0.6 }); continue; }
    wings(k, e, 0, e.len);
  }
  k.box(grey, -861.5, LOW - 0.2, 1506.5, -829.5, 8.3, 1555, 'bt');
  k.hip(seam, -861.5, 1506.5, -829.5, 1555, 8.3, 3.4, 0.5, 12);
  k.solid(-861.5, LOW, 1506.5, -829.5, 10, 1555);
  k.hvac(-885, F[5], 1522, 3, 2.4, 1.4); k.hvac(-883, F[5], 1566, 2.4, 3, 1.4);
  k.hvac(-885, WEST, 1506, 5, 2.5, 1.6);
}

function wings(k: Kit, e0: Edge, u0: number, u1: number) {
  const e = e0.sub(u0, u1);
  if (e.len < 5) return;
  k.on(e, () => {
    if (k.mid) k.relief(cream, 0, 3.5, e.len, 3.8, 0.06);
    const n = Math.floor((e.len - 2) / 6), bw = (e.len - 2) / Math.max(1, n);
    for (let i = 0; i < n; i++) { const u = 1 + (i + 0.5) * bw; if (e.clear(u, 1.6, 0.6)) k.win(u, 0.9, { w: 1.6, h: 2.4, frame: alu, trim: null, glass, cols: 2, rows: 2 }); }
  });
}

function restaurant(k: Kit) {
  k.prism(brick, REST, -3, WEST - 0.7, null);
  k.solidPrism(REST, -3, WEST);
  k.prism(grey, OVERHANG, WEST - 0.7, WEST, roof, true);
  for (const e of edgesOf(REST)) {
    if (!freeStanding(e)) continue;
    if (e.len > 6) k.curtain(e, 0.5, 4.2, { u0: 1.2, u1: e.len - 1.2, glass: clear, frame: tint(white, 0.8), bay: 1.8, row: 1.85, lit: 0.7 });
  }
  const E = new Edge([-912.3, 1502.9], [-903.9, 1536.3]);
  for (let u = 0.5; u < E.len; u += 6.8) { const [x, z] = E.at(u, -0.4); k.cbox(post, x, -1, z, 0.25, WEST + 0.3, 0.25, 'bt'); }
  for (const x of [-906, -899, -892]) k.cbox(post, x, -1, 1502.8, 0.25, WEST + 0.3, 0.25, 'bt');
}

function expansion(k: Kit) {
  k.prism(brick, EAST, -3, WING, lightRoof);
  k.solidPrism(EAST, -3, WING);
  k.band(alu, EAST, WING - 0.5, WING + 0.25, 0.25);
  const inner: XZ[] = [[-782, 1542.5], [-749, 1542.5], [-736, 1539.5], [-731, 1560], [-784.5, 1575], [-786, 1560], [-790, 1559.5]];
  k.prism(tint(stone, 1.1), inner, WING, WING + 1.8, lightRoof);
  for (const e of edgesOf(EAST)) {
    if (e.len < 6 || e.mid[0] < -818) continue;
    const [mx, mz] = e.mid;
    if (Math.abs(mx + 797.5) < 1 && mz < 1550) {
      k.curtain(e, 0.4, WING - 0.8, { u0: 1, u1: e.len - 0.5, glass: clear, frame: white, bay: 1.8, row: 1.8, lit: 0.7 });
      k.on(e, () => {
        k.box(white, 1, -0.5, 0, wing.u - 4.2, 0.4, 0.1, 'nb'); k.box(white, wing.u + 4.2, -0.5, 0, e.len - 0.5, 0.4, 0.1, 'nb');
        k.panel({ ...clear, glow: 0.9 }, wing.u - 4.2, 0, wing.u + 4.2, 0.45, 0.06);
        k.box(alu, -0.4, WING - 0.8, 0, e.len + 1.5, WING + 0.25, 2, 'n');
      });
      continue;
    }
    const front = mz < 1540;
    k.on(e, () => {
      for (const y of front ? [2.4, 4.6] : [4.6]) if (k.mid) k.relief(cream, 0, y, e.len, y + 0.3, 0.03);
      const sp = front ? 3.6 : 7;
      const n = Math.floor((e.len - 3) / sp);
      for (let i = 0; i < n; i++) {
        const u = (e.len - (n - 1) * sp) / 2 + i * sp;
        if (!e.clear(u, 1, 0.8)) continue;
        if (front) { k.panel({ ...glass, glow: 0.5 }, u - 0.4, 0.6, u + 0.4, WING - 1.4, 0.06); if (k.hi) for (let y = 1.8; y < 5; y += 1.2) k.panel(cream, u - 0.4, y, u + 0.4, y + 0.07, 0.08); }
        else k.panel(glass, u - 0.6, 1.2, u + 0.6, 3.6, 0.05);
      }
    });
  }
  k.face(-763, 1542.5, 0, -1, () => k.sign({ text: 'ILLINOIS CONFERENCE CENTER', fg: 0x2a2f36, bg: null, font: 'bold' }, 0, WING + 0.95, 24, 1.5, 0.08));
  k.at(-760, WING + 1.8, 1546, 0.24, () => {
    for (let i = 0; i < 7; i++) {
      const z = i * 3, a = -17, b = 19 - i * 2.5;
      if (k.lo && i % 2) continue;
      const dep = k.lo ? 5 : 2.3;
      k.polyTo(solar, [[a, 0.15, z + dep], [b, 0.15, z + dep], [b, 0.7, z], [a, 0.7, z]], [0, 1, 0]);
      if (k.hi) for (let x = a; x <= b; x += 4.25) k.beam(alu, [x, 0.72, z], [x, 0.17, z + dep], 0.06);
    }
  });
}

export default {
  key: 'ihotel',
  name: 'iHotel & Conference Center',
  ids: ['osm:way/138383849'],
  match: /(?!)/,
  ref: [-909.8, 1488.6, -725, 1582.2],
  absorbs: [[-900, 1559], [-829.6, 1485], [-909, 1512]],
  ownsStorefronts: ['ihotel-and-conference-center'],
  ownCollision: true,
  height: 17.5,
  range: 1.3,
  view: [-0.8, -0.6],
  build(k, s) {
    const S = hotel(k);
    s.adopt(S, 1);
    west(k, S.W); east(k, S.E); ends(k, S.N, true); ends(k, S.S, false);
    original(k); restaurant(k); expansion(k); conferenceEntry(k); driveCanopy(k);
    for (const d of s.doors) {
      d.done = true;
      const p = d.raw ?? d.at;
      const n = s.surveyed && north.find((q) => Math.hypot(p[0] - q.at[0], p[1] - q.at[1]) < 1.5);
      if (n) { k.on(n.e, () => agreedDoor(k, n.u, 1.41)); continue; }
      if (s.surveyed && Math.hypot(p[0] - wing.at[0], p[1] - wing.at[1]) < 1.5) { k.on(wing.e, () => { for (const o of [-3, 0, 3]) agreedDoor(k, wing.u + o); }); continue; }
      const g = Math.min(1, Math.max(0, s.ground(...d.edge.at(d.u, 1.5))));
      const u = Math.min(Math.max(d.u, 1.4), d.edge.len - 1.4);
      if (d.edge.len < 3) continue;
      if (s.surveyed && d.main) k.on(d.edge, () => hotelDoor(k, u, g));
      else k.on(d.edge, () => glassDoor(k, u, g, d.main ? 3 : 1.9, 0.14));
    }
  },
} satisfies Model;
