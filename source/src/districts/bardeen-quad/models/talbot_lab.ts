import type { XZ } from '../../../core/data.ts';
import { M, edgesOf, mat, type Edge, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';
import { E, N, S, W, flight, glassDoor, groundAt, pane, slab } from './_shared.ts';

const brick = mat('brick', 0x7c4338);
const brickN = mat('brick', 0x935440);
const stone = mat('plain', 0xcfc2a8);
const stoneD = mat('plain', 0xbcb096);
const glass = mat('glass', 0x4c5a62);
const fr = mat('plain', 0xe8e4da, { r: 0.5 });
const acM = mat('plain', 0xc4c2ba);
const roof = mat('concrete', 0x6a6668);
const hallRoof = mat('metal', 0xa6a6a8, { r: 0.6, m: 0.2 });
const leaf = mat('plain', 0x26272a, { r: 0.5 });
const doorGlass = mat('glass', 0x46525a, { glow: 1.2 });
const pull = mat('plain', 0xc4c6c6, { r: 0.4, m: 0.6 });

const XW = -124, XE = -59.4, ZN = -515, ZS = -457.8, WI = -108.6, EI = -74.8, HN = -493, HS = -471.8;
const BELT = 8, TOP = 17.2, CZ = -485.4;
const FLOOR = 0.9;

const g = (k: Kit): Mat => k.glassFor({ glass, lit: 0.3 });

function lower(k: Kit, c: number, y: number, w = 1.9, h = 2.2) {
  pane(k, g(k), fr, c - w / 2, y, c + w / 2, y + h, 5, 6, 0.04, 0.025);
  if (k.mid) slab(k, stone, c - w / 2 - 0.1, y - 0.15, c + w / 2 + 0.1, y, 0.12);
  if (k.hi && k.rnd() < 0.4) ac(k, c, y);
}
const ac = (k: Kit, c: number, y: number) => k.box(acM, c - 0.4, y + 0.05, 0, c + 0.4, y + 0.5, 0.4, 'n');

function upper(k: Kit, c: number, w = 2) {
  const y0 = BELT + 0.3, ys = 14.6, r = w / 2;
  if (k.lo) {
    k.panel(stone, c - r - 0.15, y0, c + r + 0.15, ys + r * 0.8, 0.06);
    k.panel(g(k), c - r, y0 + 0.15, c + r, y0 + 2.6, 0.14);
    k.panel(g(k), c - r, 12.7, c + r, ys + r * 0.6, 0.14);
    return;
  }
  k.archPanel(stone, c, y0, w + 0.36, ys - y0 + r + 0.18, 0.03);
  pane(k, g(k), fr, c - r, y0 + 0.15, c + r, y0 + 2.6, 5, 6, 0.06, 0.025);
  k.archPanel(g(k), c, 12.7, w, ys - 12.7 + r, 0.06);
  slab(k, stoneD, c - r - 0.1, y0 + 2.75, c + r + 0.1, 12.6, 0.1);
  k.relief(stone, c - 0.16, ys + r - 0.1, c + 0.16, ys + r + 0.6, 0.12);
  if (k.hi) {
    for (let i = 0; i <= 5; i++) { const x = c - r + (w * i) / 5; k.panel(fr, x - 0.03, 12.7, x + 0.03, ys + (i % 5 ? r * 0.8 : 0), 0.09); }
    for (let y = 12.7; y <= ys + 0.5; y += 0.48) { const hw = y > ys ? Math.sqrt(r * r - (y - ys) ** 2) : r; k.panel(fr, c - hw, y, c + hw, y + 0.05, 0.095); }
    if (k.rnd() < 0.6) ac(k, c, 12.7);
    if (k.rnd() < 0.5) ac(k, c, y0 + 0.15);
  }
}

function narrow(k: Kit, c: number, y: number, w = 1.2, h = 2.1) {
  pane(k, g(k), fr, c - w / 2, y, c + w / 2, y + h, 3, 6, k.lo ? 0.1 : 0.04, 0.025);
  if (k.lo) return;
  slab(k, stone, c - w / 2 - 0.1, y - 0.15, c + w / 2 + 0.1, y, 0.12);
  if (k.hi) for (const o of [-0.5, 0, 0.5]) k.box(stone, c + o - 0.11, y + h + 0.05, 0, c + o + 0.11, y + h + 0.55, 0.08, 'n');
}

function quoins(k: Kit, e: Edge, left = true, right = true) {
  if (k.lo) return;
  k.on(e, () => {
    for (const [on, u, d] of [[left, 0, 1], [right, e.len, -1]] as const) {
      if (!on) continue;
      const run = (a: number, b: number) => {
        if (!k.hi) return k.panel(stone, Math.min(u, u + d * 0.6), a, Math.max(u, u + d * 0.6), b, 0.05);
        let i = 0;
        for (let y = a; y < b - 0.4; y += 0.55, i++) { const l = i % 2 ? 0.45 : 0.7; k.box(stone, u, y, 0, u + d * l, y + 0.5, 0.06, 'n'); }
      };
      run(0.8, 3.4); run(BELT + 0.4, TOP - 0.9);
    }
  });
}

function panedDoors(k: Kit, c: number, y: number) {
  const w = 0.99, h = 2.55, f = 0.06, z = 0.08, x0 = c - w, x1 = c + w, t0 = y + h + f, t1 = t0 + 0.73;
  k.panel(leaf, c - 1.1, y, c + 1.1, y + 3.4, z);
  const bar = (a: number, b: number, p: number, q: number, d = 0.02) => k.panel(leaf, a, b, p, q, z + d);
  for (const a of [x0, c]) {
    const l = a + w * 0.17, r = a + w * 0.83, b = y + h * 0.13, t = y + h * 0.92;
    k.panel(doorGlass, l, b, r, t, z + 0.01);
    if (!k.hi) continue;
    const m = (l + r) / 2;
    bar(m - 0.018, b, m + 0.018, t, 0.03);
    for (let j = 1; j < 5; j++) { const v = b + ((t - b) * j) / 5; bar(l, v - 0.018, r, v + 0.018, 0.035); }
    const px = c + (a < c ? -0.09 : 0.09);
    k.box(pull, px - 0.018, y + 0.85, z, px + 0.018, y + 1.25, z + 0.07, 'n');
  }
  k.panel(doorGlass, x0, t0, x1, t1, z + 0.01);
  if (!k.hi) return;
  for (let i = 1; i < 8; i++) { const x = x0 + (2 * w * i) / 8; bar(x - 0.018, t0, x + 0.018, t1, 0.03); }
  for (let j = 1; j < 3; j++) { const v = t0 + (0.73 * j) / 3; bar(x0, v - 0.018, x1, v + 0.018, 0.035); }
}

function front(k: Kit, s: Site, e: Edge, east: boolean) {
  const c = e.u(e.a[0], CZ), half = 6.6, gg = groundAt(s, e, c, 6), dy = Math.max(gg + 0.9, FLOOR);
  const side = s.doors.find((d) => Math.abs((d.raw ?? d.at)[0] - e.a[0]) < 3 && Math.abs((d.raw ?? d.at)[1] - CZ) > 5 && Math.abs((d.raw ?? d.at)[1] - CZ) < 28);
  const su = side ? e.u(...(side.raw ?? side.at)) : -99;
  quoins(k, e);
  k.on(e, () => {
    for (const d of [-1, 1]) {
      const len = (d < 0 ? c : e.len - c) - half - 1.2, p = len / 5;
      for (let i = 0; i < 5; i++) {
        const u = c + d * (half + p * (i + 0.5));
        upper(k, u);
        lower(k, u, 4.9);
        if (Math.abs(u - su) > p / 2) lower(k, u, 1);
        else {
          const gy = groundAt(s, e, u), sy = east ? Math.max(gy + 0.5, FLOOR) : gy + 0.5;
          glassDoor(k, u, sy, 1.6, 2.5, leaf);
          slab(k, stone, u - 1.1, sy + 2.5, u + 1.1, sy + 2.9, 0.25);
          flight(k, M.concrete, u, 2.6, sy, gy, 1.2);
        }
      }
    }
    slab(k, stone, 0, BELT - 0.25, e.len, BELT + 0.2, 0.2);
    slab(k, stone, 0, -3, e.len, 0.7, 0.08);
    k.box(brick, c - half - 0.3, TOP - 0.5, -0.6, c + half + 0.3, TOP + 1.1, 0.15);
    k.box(stone, c - half + 0.2, TOP + 0.9, 0, c + half - 0.2, TOP + 1.5, 0.25);
    k.box(stone, c - 1.6, TOP + 1.5, 0, c + 1.6, TOP + 1.9, 0.25);
    if (k.mid) k.archPanel(stone, c, TOP + 1.8, 0.9, 1.2, 0.27);
    slab(k, stone, c - half, 15.3, c + half, TOP - 0.5, 0.18);
    k.relief(stone, c - half - 0.5, TOP - 0.6, c + half + 0.5, TOP, 0.6);
    for (const o of [-6, -2.5, 2.5, 6]) {
      slab(k, stone, c + o - 0.45, BELT + 0.2, c + o + 0.45, 15.3, 0.15);
      if (k.hi) { k.box(stone, c + o - 0.6, 14.9, 0, c + o + 0.6, 15.35, 0.25, 'n'); k.box(stoneD, c + o - 0.55, BELT + 0.2, 0, c + o + 0.55, BELT + 0.7, 0.2, 'n'); }
    }
    if (k.lo) {
      k.panel(g(k), c - 1.2, 10.5, c + 1.2, 14.5, 0.1);
      for (const d of [-4.25, 4.25]) for (const [y, h] of [[8.6, 1.9], [12.3, 2], [5.2, 1.8], [1.15, 2]]) narrow(k, c + d, y, 1.2, h);
    }
    if (k.mid) {
      k.archPanel(stone, c, 10.4, 2.8, 4.7, 0.03); k.archPanel(g(k), c, 10.5, 2.4, 4.4, 0.06);
      slab(k, stoneD, c - 0.15, 14.8, c + 0.15, 15.4, 0.12);
      slab(k, stone, c - 1.35, 8.6, c + 1.35, 10.3, 0.1);
      if (east) k.sign({ text: 'ARTHUR NEWELL\nTALBOT\nLABORATORY', fg: 0x5e564a, bg: 0xcfc2a8 }, c, 9.45, 2.5, 1.4, 0.17);
      if (k.hi) {
        for (let i = 1; i < 6; i++) k.panel(fr, c - 1.2 + i * 0.4 - 0.03, 10.5, c - 1.2 + i * 0.4 + 0.03, 13.8, 0.09);
        for (let y = 10.9; y < 14; y += 0.5) k.panel(fr, c - 1.2, y, c + 1.2, y + 0.05, 0.095);
      }
      for (const d of [-4.25, 4.25]) {
        narrow(k, c + d, 8.6, 1.1, 1.9); narrow(k, c + d, 12.3, 1.1, 2); narrow(k, c + d, 5.2, 1.1, 1.8);
        if (k.hi) { k.box(stone, c + d - 0.45, 11, 0, c + d + 0.45, 11.9, 0.12, 'n'); k.relief(stoneD, c + d - 0.3, 11.15, c + d + 0.3, 11.7, 0.18); }
        k.panel(stone, c + d - 0.95, 1, c + d + 0.95, 3.4, 0.03);
        pane(k, g(k), fr, c + d - 0.7, 1.15, c + d + 0.7, 3.15, 3, 4, 0.06);
      }
    }
    const cy = dy + 4.3;
    k.box(stone, c - 2.3, cy, 0, c + 2.3, cy + 0.9, 0.9, 'n');
    k.relief(stone, c - 2.1, dy, c - 1.1, cy, 0.15); k.relief(stone, c + 1.1, dy, c + 2.1, cy, 0.15);
    k.relief(stone, c - 1.1, dy + 3.4, c + 1.1, cy, 0.15);
    k.at(c, 0, 0, 0, () => k.gable(stoneD, -2.5, -0.2, 2.5, 1.05, cy + 0.9, 1, 'z', stone, 0.05));
    if (k.lo) k.panel(mat('glass', 0x46525a, { glow: 1.2 }), c - 1.05, dy, c + 1.05, dy + 3.4, 0.1);
    if (k.mid) {
      for (const d of [-1.75, 1.75]) { k.column(stone, c + d, dy, 0.6, 0.3, 4.3, 'ionic'); k.solid(c + d - 0.3, dy, 0, c + d + 0.3, cy, 0.9); }
      panedDoors(k, c, dy);
      if (east) k.sign({ text: 'MATERIALS TESTING', fg: 0x5e564a, bg: 0xcfc2a8 }, c, cy + 0.35, 3.6, 0.45, 0.93);
      k.light([c, cy - 0.5, 2]);
    }
    const end = flight(k, M.concrete, c, 3.4, dy, gg, 1.6);
    for (const d of [-1, 1]) {
      const x0 = c + d * 1.7, x1 = c + d * 2.3;
      k.box(brick, x0, gg - 1, 0, x1, dy + 0.6, end);
      k.box(stone, x0 - 0.05 * d, dy + 0.6, 0, x1 + 0.05 * d, dy + 0.75, end + 0.05);
    }
  });
}

function wingEnd(k: Kit, e: Edge) {
  quoins(k, e);
  k.on(e, () => {
    const c = e.len / 2;
    slab(k, stone, 0, BELT - 0.25, e.len, BELT + 0.2, 0.2);
    slab(k, stone, 0, -3, e.len, 0.7, 0.08);
    upper(k, c, 1.9);
    if (k.mid) k.archPanel(stone, c, 15.9, 1.4, 0.6, 0.05);
    lower(k, c, 4.9, 1.8); lower(k, c, 1, 1.8);
    for (const o of [-4.3, 4.3]) for (const y of [1, 4.9, 8.7, 12.8]) lower(k, c + o, y, 1.5, 2);
  });
}

function annexRamp(k: Kit, s: Site) {
  const cuts: [XZ, XZ][] = [[[-69.4, -455.8], [-71.9, -452.9]], [[-68.3, -454.4], [-70.5, -451.6]], [[-67, -453.2], [-69, -450.7]], [[-65.6, -452.1], [-67.1, -449.8]], [[-63.95, -451.2], [-65.2, -448.95]]];
  const mid = cuts.map(([l, r]): XZ => [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2]), last = cuts.length - 1;
  const foot = Math.min(0, Math.max(...cuts[last].map((q) => s.ground(...q))) + 0.13), run = [0];
  for (let i = 1; i <= last; i++) run.push(run[i - 1] + Math.hypot(mid[i][0] - mid[i - 1][0], mid[i][1] - mid[i - 1][1]));
  const edge = cuts.map((q, i) => q.map(([x, z]): V3 => [x, (foot * run[i]) / run[last], z]));
  const xz = (p: V3): XZ => [p[0], p[2]], down = (p: V3): V3 => [p[0], -3, p[2]];
  const [l0, r0] = edge[0], landing: XZ[] = [[-74.2, ZS - 0.1], [-71.6, ZS - 0.1], xz(l0), xz(r0), [-74.2, -454.6]];
  k.prism(M.concrete, landing, -3, 0);
  k.solidPrism(landing, -3, 0);
  const span = (a: V3[], b: V3[]) => {
    k.solidQuad(a[0], a[1], b[1], b[0]);
    k.polyTo(M.concrete, [a[0], a[1], b[1], b[0]], [0, 1, 0]);
    for (const i of [0, 1]) k.polyTo(M.concrete, [down(a[i]), down(b[i]), b[i], a[i]], [a[i][0] - a[1 - i][0], 0, a[i][2] - a[1 - i][2]]);
  };
  for (let i = 1; i <= last; i++) span(edge[i - 1], edge[i]);
  const end = edge[last], toe = (p: V3): V3 => { const x = p[0] + 0.87, z = p[2] + 0.49; return [x, Math.min(p[1], s.ground(x, z)) - 0.05, z]; };
  span(end, [toe(end[0]), toe(end[1])]);
  if (k.lo) return;
  const inset = (i: number, j: number): V3 => { const p = edge[i][j], q = edge[i][1 - j], t = 0.1 / Math.hypot(q[0] - p[0], q[2] - p[2]); return [p[0] + (q[0] - p[0]) * t, p[1], p[2] + (q[2] - p[2]) * t]; };
  k.rail(M.steel, [-71.65, 0, ZS + 0.1], inset(0, 0), 0.9);
  for (let i = 1; i <= last; i++) for (const j of [0, 1]) k.rail(M.steel, inset(i - 1, j), inset(i, j), 0.9);
}

export default {
  key: 'talbot_lab',
  name: 'Talbot Laboratory',
  ids: ['osm:way/137624127'],
  match: /(?!)/,
  ref: [-124.3, -515.6, -59.3, -449],
  height: 17,
  ownCollision: true,
  view: [1, 0],
  doors: [{ at: [XE, CZ], main: true }, { at: [XW, CZ] }],
  build(k, s) {
    const H: XZ[] = [[XW, ZN], [WI, ZN], [WI, HN], [EI, HN], [EI, ZN], [XE, ZN], [XE, ZS], [EI, ZS], [EI, HS], [WI, HS], [WI, ZS], [XW, ZS]];
    k.prism(brick, H, -3, TOP - 0.4, roof);
    k.solidPrism(H, -3, TOP);
    k.band(stone, H, TOP - 0.9, TOP - 0.2, 0.4);
    if (k.mid) { k.parapet(brick, H, TOP - 0.4, 0.5); for (const e of edgesOf(H)) k.on(e, () => slab(k, stoneD, 0, TOP + 0.05, e.len, TOP + 0.2, 0.04)); }
    k.gable(hallRoof, -106, -491, -78, -476, TOP - 0.5, 3.2, 'x', hallRoof, 0);

    front(k, s, E(XE, ZN, ZS), true);
    front(k, s, W(XW, ZN, ZS), false);
    for (const e of [N(XW, WI, ZN), N(EI, XE, ZN), S(XW, WI, ZS), S(EI, XE, ZS)]) wingEnd(k, e);

    const plain = { w: 1.5, h: 2, cols: 3, rows: 4, frame: fr, glass, trim: stone, bay: 4.2 };
    const blk = (x0: number, z0: number, x1: number, z1: number, h: number) => { k.box(brick, x0, -3, z0, x1, h, z1, 'b', roof); k.solid(x0, -3, z0, x1, h, z1); };
    blk(-106.6, -515.4, -77.6, -500, 3.4);
    blk(WI, -500, EI, HN, 7);
    blk(-106.5, HS, -95.2, -459.1, 7.3);
    for (const e of [E(WI, ZN, -500), W(EI, ZN, -500)]) k.facade(e, 7.5, TOP - 1, { ...plain, storey: 4.3 });
    k.facade(N(WI, EI, HN), 7.5, TOP - 1, { ...plain, storey: 4.3 });
    k.facade(E(WI, HS, ZS), 8, TOP - 1, { ...plain, storey: 4.3 });
    k.facade(S(WI, -89.4, HS), 7.5, TOP - 1, { ...plain, storey: 4.3 });
    k.facade(S(-106.5, -95.2, -459.1), 0, 7, { ...plain, storey: 3.5, trim: null });
    k.facade(E(-95.2, HS, -459.1), 0, 7, { ...plain, storey: 3.5, trim: null });
    if (k.mid) { k.hvac(-116, TOP - 0.4, -505); k.hvac(-67, TOP - 0.4, -466); k.hvac(-116, TOP - 0.4, -468); k.hvac(-92, 3.4, -508, 5, 3, 1.5); }

    const A: XZ[] = [[-89.45, HS], [EI, HS], [-73.95, ZS], [-73.95, -454.1], [-76.7, -451.1], [-81, -453.1], [-85.5, -454.3], [-89.2, -454.8]];
    const AH = 12.5;
    k.prism(brickN, [A[0], A[1], A[2], [-73.95, -454.9], [-74.5, -455.1], [-76.9, -451.19], ...A.slice(5)], -3, AH, mat('concrete', 0xa9a7a5));
    k.solidPrism(A, -3, AH);
    for (const e of edgesOf(A)) {
      if (e.len < 5 || e.side === 'N' || (e.side === 'E' && e.mid[1] < ZS)) continue;
      k.facade(e, 4, 11.5, { w: 3.6, h: 2.4, bay: 6, cols: 4, rows: 1, storey: 3.8, frame: M.darkFrame, trim: null, glass: mat('glass', 0x4a5c66) });
    }
    const link = W(-89.4, -466, -458);
    k.curtain(link, 0.5, 11.5, { glass: mat('glass', 0x4f626c), frame: M.darkFrame, u0: 1, u1: 5 });
    const tower: XZ[] = [[-76.7, -451.1], [-74.4, -455], [-71, -452.4], [-73, -449]];
    k.prism(brickN, tower, -3, 0.4, null);
    k.prism(M.darkFrame, tower, 13, 13.2);
    k.solidPrism(tower, -3, 13.2);
    k.glassRoom(tower, 0.4, 13, { open: (e) => e.side === 'E' || e.side === 'S', wall: brickN, sill: 0.4, glass: mat('glass', 0x6a828e), frame: M.darkFrame, bay: 1.3, row: 3, lit: 1 });
    const de = E(-73.95, ZS, -454.1);
    const sill = s.surveyed ? 0 : groundAt(s, de, de.len / 2);
    k.on(de, () => glassDoor(k, de.len / 2, sill, 1.9, 2.6));
    if (s.surveyed) annexRamp(k, s);
    for (const d of s.doors) d.done = true;
  },
} satisfies Model;
