import type { XZ } from '../../../core/data.ts';
import { M, mat, rect, tint, type Edge, type Kit, type Mat } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { E, N, S, W, bar, block, cornice, doorway, farGrid, flat, flight, handrail, leaves, oculus, pediment, roofA, row, sash, slab, slope, squared, type Frame } from './_kit.ts';

const brick = mat('brick', 0x945a4a);
const brickD = tint(brick, 0.84);
const stone = mat('stone', 0xd6d0c2);
const stoneD = mat('stone', 0xbdb6a6);
const trim = mat('plain', 0xddd7c8);
const carved = mat('plain', 0xc4bba7);
const tile = mat('tile', 0x8a988a);
const fr = mat('plain', 0xe6e4de, { r: 0.5 });
const dark = mat('plain', 0x3c4446, { r: 0.5 });
const wood = mat('wood', 0x4a2a1c);
const amber = mat('plain', 0x5a4c38, { r: 0.3, glow: 1.5 });
const granite = mat('concrete', 0x9a9a96);

const STAIR = 6.6;
const AXIS = -103.94;
const BELT = 5.4, F2 = 5.75, F3 = 10.3, FRIEZE = 13.6, EAVE = 15.3;
const XW = -121.4, XE = -58.75, ZN = -127.5, ZN2 = -82.5, ZS = -68.15, XW2 = -123, XE2 = -54.6, IW = -100.8, IE = -76.4, ZC = -88;

const outline: XZ[] = [[XW, ZN], [-103.15, ZN], [-103.15, -120.5], [IW, -120.5], [IW, ZC], [IE, ZC], [IE, -120.5], [-75.05, -120.5], [-75.05, ZN], [XE, ZN], [XE, ZN2], [XE2, ZN2], [XE2, ZS], [XW2, ZS], [XW2, ZN2], [XW, ZN2]];

function front(k: Kit, f: Frame, e: Edge, n: number, portal?: 'east' | 'west') {
  const m = n > 10 ? 0.7 : n > 3 ? 0.9 : 1.6, pitch = (e.len - 2 * m) / n, mid = n >> 1;
  const bays = [m];
  for (let i = 0; i < n; i++) {
    const shift = portal ? e.u(-90, AXIS) - e.len / 2 : 0, run = mid - 1;
    bays.push(bays[i] + pitch + (i < run ? shift / run : i >= n - run ? -shift / run : 0));
  }
  const us = bays.slice(1).map((b, i) => (b + bays[i]) / 2);
  const isDoor = new Set<number>(portal ? [mid - 1, mid, mid + 1] : []);
  if (portal) f.take(...e.at(us[mid]), 30);
  const side = portal ? [] : f.along(e);
  for (const d of side) isDoor.add(us.reduce((b, u, i) => (Math.abs(u - d) < Math.abs(us[b] - d) ? i : b), 0));
  k.wall(stone, e, -3, BELT); k.wall(brick, e, BELT, EAVE);
  k.on(e, () => {
    slab(k, stoneD, 0, -1, e.len, 1.3, 0.12);
    block(k, trim, -0.2, BELT - 0.4, e.len + 0.2, BELT + 0.05, 0.35);
    cornice(k, trim, 0, e.len, EAVE, 0.85, EAVE - FRIEZE, 0.75, 0.3);
    if (k.lo) { farGrid(k, us, pitch, 1.7, 2.5); farGrid(k, us, pitch, F2 + 0.2, 2.45, 2, F3 - F2 + 0.2); return; }
    if (k.hi) k.box(trim, 0, FRIEZE + 0.55, 0, e.len, FRIEZE + 0.75, 0.2, 'ntew');
    const pw = Math.min(0.5, (pitch - 1.7) / 2);
    us.forEach((u, i) => {
      if (!isDoor.has(i)) sash(k, u, 1.7, 1.4, 2.5, { fr: dark, sill: trim, cols: 1, rows: 2, pad: 0.06 });
      else if (!portal) {
        const g = Math.max(0, f.g(e, u));
        doorway(k, u, g + 0.3, trim, 1.7, 2.6, wood); flight(k, granite, u, 2.4, g + 0.3, f.g(e, u), 0.8);
      }
      sash(k, u, F2, 1.3, 2.45, { fr, cols: 1, rows: 2, pad: 0.1 });
      sash(k, u, F3, 1.3, 2.4, { fr, sill: trim, cols: 1, rows: 2, pad: 0.1 });
      if (k.hi) { k.box(brick, u - 0.8, 8.65, 0, u + 0.8, 9.8, 0.05, 'n'); k.panel(brickD, u - 0.62, 8.82, u + 0.62, 9.62, 0.06); }
    });
    for (let i = 0; i <= n; i++) {
      const last = i === 0 || i === n, u = i === 0 ? 0.55 : i === n ? e.len - 0.55 : bays[i], w = last ? 0.6 : pw;
      if (k.hi) {
        k.box(brick, u - w, BELT, 0, u + w, FRIEZE - 0.2, 0.22, 'nbt');
        k.box(trim, u - w - 0.06, FRIEZE - 0.25, 0, u + w + 0.06, FRIEZE + 0.1, 0.3, 'n');
        flat(k, carved, [[u - 0.12, FRIEZE - 1.9], [u + 0.12, FRIEZE - 1.9], [u + 0.34, FRIEZE - 0.75], [u + 0.4, FRIEZE - 0.3], [u - 0.4, FRIEZE - 0.3], [u - 0.34, FRIEZE - 0.75]], 0.27);
        if (!portal || Math.abs(i - (mid + 0.5)) > 2.1) k.box(trim, u - 0.22, BELT - 0.85, 0, u + 0.22, BELT - 0.4, 0.2, 'nt');
      } else {
        k.panel(brick, u - w, BELT, u + w, FRIEZE, 0.14);
        k.panel(carved, u - 0.25, FRIEZE - 1.5, u + 0.25, FRIEZE, 0.17);
      }
      const a = 0.8;
      flat(k, carved, [[u - 0.28, EAVE], [u + 0.28, EAVE], [u + 0.16, EAVE + 0.4], [u, EAVE + 0.58], [u - 0.16, EAVE + 0.4]], a);
    }
    if (!portal) return;
    const c = us[mid], hw = pitch * 1.5, g = f.g(e, c, 3.5), y = portal === 'east' ? Math.min(1.2, g + 0.8) : g + 0.05;
    for (const i of [mid - 1, mid, mid + 1]) {
      const u = us[i], dw = 1.85, top = Math.min(4.85, y + 3.75);
      k.panel(M.shadow, u - dw / 2 - 0.08, y, u + dw / 2 + 0.08, top + 0.08, 0.16);
      leaves(k, u, y, dw - 0.15, 2.4, wood, 2, 0.45, 0.18);
      const t0 = y + 2.55, h = top - t0;
      k.panel(amber, u - dw / 2 + 0.08, t0, u + dw / 2 - 0.08, top, 0.19);
      if (k.hi) for (const o of [-0.42, 0.42]) {
        const x = u + o, q = 0.42;
        bar(k, M.iron, [x - q, t0], [x + q, top], 0.03, 0.22); bar(k, M.iron, [x - q, top], [x + q, t0], 0.03, 0.22);
        bar(k, M.iron, [x, t0], [x, top], 0.03, 0.22); bar(k, M.iron, [x - q, t0 + h / 2], [x + q, t0 + h / 2], 0.03, 0.22);
      }
    }
    for (let i = 0; i < 4; i++) {
      const u = c - hw + pitch * i, d = 0.5;
      if (portal === 'west') { k.box(trim, u - 0.4, y, 0, u + 0.4, 4.6, 0.3, 'nbt'); continue; }
      k.box(carved, u - 0.4, y, 0, u + 0.4, 6.05, d, 'nb');
      if (k.hi) { k.panel(tint(carved, 0.88), u - 0.2, y + 1, u + 0.2, 3.6, d + 0.01); k.panel(tint(carved, 0.88), u - 0.2, 4, u + 0.2, 4.9, d + 0.01); k.box(carved, u - 0.48, 4.95, 0, u + 0.48, 5.3, d + 0.1, 'n'); }
      const fan: [number, number][] = Array.from({ length: 9 }, (_, j) => { const a = Math.PI * (j / 8); return [u + Math.cos(a) * 0.5, 6.25 + Math.sin(a) * 0.85]; });
      k.extrude(carved, [[u - 0.3, 6.05], [u + 0.3, 6.05], ...fan], 0.1, 0.4);
      if (k.hi) for (const a of [0.6, 1.1, 1.57, 2.04, 2.54]) bar(k, tint(carved, 0.82), [u, 6.2], [u + Math.cos(a) * 0.42, 6.25 + Math.sin(a) * 0.75], 0.025, 0.42);
    }
    k.light([c, y + 3.2, 1.6], 0xffc98a, 1.2, 16);
    if (portal === 'east') {
      const end = flight(k, granite, c, STAIR, y, g, 1.0);
      for (const s of [-1, 1]) handrail(k, c + (s * pitch) / 2, y, 1.0, g, end);
    } else {
      const d = 2.7, a = c - hw - 0.4, b = c + hw + 0.4, cy = Math.max(4.4, y + 4);
      k.box(M.iron, a, cy, 0, b, cy + 0.3, d, 'n');
      for (const u of row(a, b, 4)) {
        k.beam(M.iron, [u, 8.4, 0.2], [u, cy + 0.3, d - 0.15], 0.05);
        if (k.hi) k.ball(M.lamp, u, cy - 0.25, d - 0.5, 0.2, 0.2, 0.2, 8);
      }
      if (k.hi) for (const u of row(a, b, 22)) flat(k, M.iron, [[u - 0.15, cy + 0.3], [u + 0.15, cy + 0.3], [u, cy + 0.55]], d);
    }
  });
}

function farPortal(k: Kit, f: Frame, e: Edge, east: boolean) {
  if (!k.lo) return;
  k.on(e, () => {
    const c = e.u(-90, AXIS), g = f.g(e, c, 3.5), hw = ((e.len - 1.4) / 15) * 1.5;
    if (east) {
      const y = Math.min(1.2, g + 0.8);
      flight(k, granite, c, STAIR, y, g, 1.0);
      k.panel(amber, c - hw, y, c + hw, y + 3.6, 0.15);
    } else k.box(M.iron, c - hw - 0.4, g + 4.05, 0, c + hw + 0.4, g + 4.35, 2.7, 'n');
  });
}

function gableEnd(k: Kit, e: Edge, ridge: number, rows: number[][], vent: boolean) {
  const c = e.u(ridge, ZN), hw = Math.min(c, e.len - c);
  k.wall(brick, e, -3, EAVE);
  k.on(e, () => {
    pediment(k, c, hw * 2, EAVE, 3.8, brick, trim, { t: 0.45, d: 0.45, over: 0.5, modillions: !vent });
    for (const x of [0, e.len - 1.1]) { slab(k, stone, x, -1, x + 1.1, BELT, 0.12); block(k, trim, x - 0.1, FRIEZE + 0.6, x + 1.2, EAVE, 0.5); }
    if (vent && k.mid) { flat(k, stoneD, [[c - 2.6, EAVE + 1.8], [c + 2.6, EAVE + 1.8], [c + 1, EAVE + 2.6], [c - 1, EAVE + 2.6]], 0.04); if (k.hi) for (let i = 1; i < 5; i++) { const hw = 2.6 - i * 0.3; bar(k, trim, [c - hw, EAVE + 1.8 + i * 0.15], [c + hw, EAVE + 1.8 + i * 0.15], 0.03, 0.06); } }
    if (k.mid) oculus(k, c, EAVE + 0.9, 0.6, fr, fr, 0.45, 2, false);
    [1.6, 6, 10.5].forEach((y, i) => { for (const u of rows[i]) sash(k, u, y, 1.1, 2.3, { fr, sill: trim, cols: 1, rows: 2, pad: 0.08, lintel: brickD }); });
  });
}

function court(k: Kit, f: Frame, e: Edge, y0: number, stair = false) {
  k.wall(brick, e, y0, EAVE + 0.4);
  k.on(e, () => {
    slab(k, brickD, 0, EAVE, e.len, EAVE + 0.4, 0.1);
    const doors = f.along(e);
    const o = { fr, sill: trim, cols: 1, rows: 2, pad: 0.07 };
    if (stair) {
      const c = doors[0] ?? e.len / 2, g = f.g(e, c);
      for (const [y, h] of [[4.6, 2.4], [8.4, 2.4], [12, 1.3]]) sash(k, c, y, 2.4, h, { ...o, cols: 3, rows: h > 2 ? 2 : 1 });
      if (k.lo) return;
      doorway(k, c, g, trim, 1.6, 2.5, wood);
      for (const s of [-1, 1]) k.box(trim, c + s * 1.25 - 0.3, -1, 0, c + s * 1.25 + 0.3, g + 3, 0.35, 'nb');
      k.quad(tile, [c - 1.8, g + 3.1, 1.5], [c + 1.8, g + 3.1, 1.5], [c + 1.8, g + 3.8, 0], [c - 1.8, g + 3.8, 0]);
      k.quad(tile, [c - 1.8, g + 3.75, 0], [c + 1.8, g + 3.75, 0], [c + 1.8, g + 3.05, 1.5], [c - 1.8, g + 3.05, 1.5]);
      return;
    }
    const n = Math.max(1, Math.round((e.len - 1.2) / 2.35)), pitch = (e.len - 1.2) / n, us = row(0.6, e.len - 0.6, n);
    if (k.lo) { farGrid(k, us, pitch, 6.4, 2.2, 2, 4.1); return; }
    for (const u of us) for (const y of [1.6, 6.6, 10.7]) if (y > y0 + 0.5) sash(k, u, y, 1.05, 2.2, o);
  });
}

function hall(k: Kit, f: Frame) {
  const z0 = -110.3, z1 = -95.5, h0 = 5.7, h1 = 7.9, mem: Mat = mat('concrete', 0xc4c6c7);
  slope(k, mem, [[IW, h0, z0], [IE, h0, z0], [IE, h1, z1], [IW, h1, z1]]);
  const a = N(IW, IE, z0);
  k.wall(brick, a, -3, h0); k.wall(brick, S(IW, IE, z1), -3, h1);
  f.take(-88, -112.7, 5);
  k.box(brick, -90.65, -3, -112.7, -85.4, 5.9, z0, 'bs', mem);
  k.solid(IW, -3, z0, IE, h0, z1); k.solid(-90.65, -3, -112.7, -85.4, 5.9, z0);
  k.on(N(-90.65, -85.4, -112.7), () => sash(k, 2.6, 1.2, 3.8, 2.3, { fr, sill: trim, cols: 4, rows: 2 }));
  k.on(a, () => {
    slab(k, brickD, 0, h0 - 0.35, a.len, h0, 0.1);
    for (const u of [2.7, 6.2, 17.4, 21.2]) sash(k, u, 1.4, 2.1, 2.1, { fr, sill: trim, cols: 2, rows: 2 });
  });
}

const model: Model = {
  key: 'henry_administration', name: 'Henry Administration Building', ids: ['osm:way/220347990'], match: /(?!)/,
  ref: [-122.7, -127.9, -54.1, -67.5], height: EAVE, view: [1, 0], ownCollision: true,
  doorStyle: { trim, leaf: wood },
  build(k, s) {
    squared(k, s, -88.4, -97.7, 0.019, (f) => {
      k.solidPrism(outline, -3, EAVE);
      const east = E(XE, ZN, ZN2), west = W(XW, ZN, ZN2);
      front(k, f, east, 15, 'east'); farPortal(k, f, east, true);
      front(k, f, west, 15, 'west'); farPortal(k, f, west, false);
      front(k, f, S(XW2, XE2, ZS), 22);
      front(k, f, E(XE2, ZN2, ZS), 3); front(k, f, W(XW2, ZN2, ZS), 3);
      for (const e of [N(XE, XE2, ZN2), N(XW2, XW, ZN2)]) {
        k.wall(stone, e, -3, BELT); k.wall(brick, e, BELT, EAVE);
        k.on(e, () => { block(k, trim, 0, BELT - 0.4, e.len, BELT + 0.05, 0.35); cornice(k, trim, 0, e.len, EAVE, 0.85, EAVE - FRIEZE, 0, 0.5); });
      }
      const re = (XE - 75.05) / 2, rw = (XW - 103.15) / 2;
      gableEnd(k, N(-75.05, XE, ZN), re, [[7.5, 8.85], [7.5, 8.85], [7.5, 8.85]], true);
      gableEnd(k, N(XW, -103.15, ZN), rw, [[7.6, 9.6, 12, 15.6], [6.6, 8.1, 10.2, 11.7, 13.8, 15.3], [7.2, 10.4, 11.9, 14.4]], false);

      court(k, f, E(-103.15, ZN, -120.5), -3, true); court(k, f, W(-75.05, ZN, -120.5), -3, true);
      for (const e of [N(-103.15, IW, -120.5), N(IE, -75.05, -120.5)]) k.wall(brick, e, -3, EAVE + 0.4);
      for (const [a, b, y] of [[-120.5, -110.3, -3], [-110.3, -95.5, 5.5], [-95.5, ZC, -3]]) { court(k, f, E(IW, a, b), y); court(k, f, W(IE, a, b), y); }
      court(k, f, N(IW, IE, ZC), -3);
      hall(k, f);
      k.cap(M.concrete, rect(IW, -95.5, IE, ZC), 0.4);

      const o = 0.7, top = EAVE + 3.8, sl = 3.8 / (XE - re);
      roofA(k, tile, 'z', ZN - 0.4, -75, re - (XE - re) - o, XE + o, EAVE - o * sl, top, re);
      const sw = 3.8 / (rw - XW);
      roofA(k, tile, 'z', ZN - 0.4, -75, XW - o, IW + 0.3, EAVE - (IW + 0.3 - rw - (rw - XW)) * sw, top, rw, EAVE - o * sw);
      k.cap(brickD, outline, EAVE - 0.1);
      k.hip(tile, XW2, -85, XE2, ZS, EAVE, 4.2, o, 7.4);
      k.cap(tile, rect(IW, ZC + 4.5, IE, -77), EAVE + 4.1);
      slope(k, tile, [[IW, EAVE + 0.4, ZC], [IE, EAVE + 0.4, ZC], [IE, EAVE + 4.1, ZC + 4.5], [IW, EAVE + 4.1, ZC + 4.5]]);
      if (k.mid) for (const [x, z] of [[-106.5, -117], [-74, -114], [-68.5, -85]]) k.cbox(tile, x, 17, z, 1.6, 2.4, 2.4);
    });
  },
};
export default model;
