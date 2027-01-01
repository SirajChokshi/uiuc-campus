
import { Edge, M, circle, edgesOf, lerp, mat, offset, rect, sides, tint, type Door, type Kit, type Mat, type P2, type V3 } from '../kit.ts';
import type { Model, Site } from '../site.ts';

const buff = mat('brick', 0xbf9f76);
const cream = mat('brick', 0xd3c1a0);
const stone = mat('plain', 0xd9d2c3);
const trimGray = mat('plain', 0xa8a498);
const paint = mat('plain', 0xe8e4d8, { r: 0.6 });
const sash = mat('plain', 0xeeece6, { r: 0.5 });
const leaf = mat('plain', 0xe6e2d6, { r: 0.55 });
const glass = mat('glass', 0x3a444c);
const domeSkin = mat('plain', 0xc3c6c6, { r: 0.55, m: 0.15 });
const domeSeam = mat('plain', 0xa9adad, { r: 0.55, m: 0.15 });
const paleRoof = mat('concrete', 0xd6d8dc);
const darkRoof = mat('concrete', 0x6c6670);
const copper = mat('plain', 0x6d7f6c, { r: 0.5, m: 0.4 });
const deck = mat('wood', 0xb5a890);
const underDeck = mat('plain', 0x77705f);
const concrete = mat('concrete', 0xb3aea4);
const unit = mat('plain', 0xb9b8b2, { r: 0.5, m: 0.3 });

 
const X0 = 80.1, X1 = 102.6, X2 = 115.2, Z0 = 248.3, Z1 = 254.2, Z2 = 261.8;
const STEM0 = 88.0, STEM1 = 95.6, EAST0 = 245.4, EAST1 = 269.8;
const CX = 91.8, CZ = 249.4, HALF = 3.9, DRUM = 3.95, DOME = 4.0;
const COS8 = Math.cos(Math.PI / 8);
const BLOCK_HALF = 3.2, BLOCK_N = CZ + 1, BLOCK_S = 256.8, GALLERY = 1.1, GALLERY_S = CZ + 2.6;

const FOOT = -3;
const FLOOR = 1.1, ROOF = 4.6;
const EAST_FLOOR = 1.2, EAST_ROOF = 5.0;
const BALCONY = 5.2, CORNICE = 7.75, APEX = 12.5;
const SOFFIT = CORNICE - 0.28;

const octagon = (grow = 0): P2[] => circle(CX, CZ, (HALF + grow) / COS8, 8, undefined, Math.PI / 8);


function sashWindow(k: Kit, u: number, y: number, w = 1.0, h = 1.9) {
  k.win(u, y, { w, h, frame: sash, glass, trim: stone, head: 'flat', cols: 1, rows: 2, lit: 0.4 });
  if (k.mid && !k.hi) k.panel(sash, u - w / 2, y + h / 2 - 0.05, u + w / 2, y + h / 2 + 0.05, 0.08);
}

function basementWindow(k: Kit, u: number, top: number, w: number, h: number) {
  if (k.lo) return;
  const y = Math.max(top - h, k.terrain(u, 0.3) + 0.12);
  if (top - y < 0.35) return;
  k.win(u, y, { w, h: top - y, frame: trimGray, glass, trim: null, cols: 2, rows: 1, lit: 0.1 });
}

function airConditioner(k: Kit, u: number, y: number) {
  if (k.lo) return;
  k.box(unit, u - 0.32, y + 0.06, 0.05, u + 0.32, y + 0.46, 0.45, 'n');
  if (k.hi) for (let i = 0; i < 4; i++) k.panel(M.shadow, u - 0.25, y + 0.13 + i * 0.08, u + 0.25, y + 0.16 + i * 0.08, 0.48);
}

type DoorStyle = 'glazed' | 'slit' | 'paneled' | 'flush';

function door(k: Kit, u: number, y: number, style: DoorStyle, h = 2.6, transom = 0.5, w = 1.0) {
  const x0 = u - w / 2, x1 = u + w / 2, top = y + h, mid = top - transom;
  const lit = { ...glass, glow: 1 };
  if (k.lo) return k.panel(leaf, x0, y, x1, top, 0.06);
  const jamb = style === 'flush' ? 0.1 : 0.16;
  k.relief(leaf, x0, y, x1, mid, 0.08);
  k.relief(paint, x0 - jamb, y, x0, top, 0.16);
  k.relief(paint, x1, y, x1 + jamb, top, 0.16);
  k.relief(stone, x0 - jamb - 0.1, top, x1 + jamb + 0.1, top + 0.26, 0.16);
  if (transom > 0) {
    k.panel(lit, x0, mid, x1, top, 0.06);
    k.relief(paint, x0, mid - 0.04, x1, mid + 0.06, 0.14);
  } else k.relief(paint, x0, top - 0.1, x1, top, 0.14);
  if (!k.hi) return;
  const shade = tint(leaf, 0.86), at = (t: number) => y + (mid - y) * t;
  k.cbox(M.bronze, x1 - 0.1, y + 0.95, 0.12, 0.05, 0.14, 0.08, 'n');
  switch (style) {
    case 'glazed':
      k.panel(lit, x0 + 0.15, at(0.52), x1 - 0.15, mid - 0.18, 0.11);
      k.panel(shade, x0 + 0.15, at(0.1), x1 - 0.15, at(0.42), 0.11);
      break;
    case 'slit':
      k.panel({ ...glass, glow: 0.6 }, x0 + 0.15, at(0.35), x0 + 0.47, at(0.85), 0.11);
      break;
    case 'paneled':
      k.panel(shade, x0 + 0.16, at(0.12), x1 - 0.16, at(0.45), 0.11);
      k.panel(shade, x0 + 0.16, at(0.55), x1 - 0.16, mid - 0.22, 0.11);
      break;
    case 'flush':
      k.panel(tint(leaf, 0.93), x0 + 0.04, y + 0.02, x1 - 0.04, y + 0.25, 0.11);
      break;
    default: {
      const never: never = style;
      return never;
    }
  }
}

function stoop(k: Kit, u: number, w: number, y: number, ornate = false, d0 = 1.3) {
  const run = 0.32;
  const end = k.steps(concrete, u, w, y, d0, run, 'ground');
  if (k.lo || end <= d0) return;
  const foot = Math.min(k.terrain(u - w / 2, end), k.terrain(u, end), k.terrain(u + w / 2, end));
  for (const s of [-1, 1]) {
    const x = u + s * (w / 2 - 0.08), knee: V3 = [x, y, d0 + run * 0.5], toe: V3 = [x, Math.min(y, foot + 0.16), end - 0.1];
    k.rail(M.iron, [x, y, 0.1], knee, 0.9);
    k.rail(M.iron, knee, toe, 0.9);
    if (ornate && k.hi) {
      k.beam(M.iron, [x, y + 0.12, 0.1], [x, y + 0.12, knee[2]], 0.03);
      for (let z = 0.25; z < knee[2] - 0.05; z += 0.15) k.box(M.iron, x - 0.012, y + 0.12, z - 0.012, x + 0.012, y + 0.9, z + 0.012, 'bt');
      k.ball(M.iron, x, toe[1] + 0.96, toe[2], 0.06, 0.06, 0.06, 6);
    }
  }
}

function waterTable(k: Kit, len: number, y: number, gaps: number[]) {
  let u0 = -0.06;
  for (const u of [...gaps].sort((a, b) => a - b)) {
    if (u - 0.6 > u0) k.relief(stone, u0, y - 0.15, u - 0.6, y + 0.08, 0.08);
    u0 = u + 0.6;
  }
  k.relief(stone, u0, y - 0.15, len + 0.06, y + 0.08, 0.08);
}


interface WingWall {
  edge: Edge;
  brick: Mat;
  later: boolean;
  bay: number;
  entry: boolean;
}

function wingWall(k: Kit, { edge: e, brick, later, bay }: WingWall) {
  const L = e.len, top = later ? EAST_ROOF : ROOF, floor = later ? EAST_FLOOR : FLOOR;
  k.wall(brick, e, FOOT, top);
  k.on(e, () => {
    waterTable(k, L, floor, e.doors.map((d) => d.u));
    if (later) k.box(stone, -0.08, top - 0.2, 0, L + 0.08, top + 0.05, 0.08, 'nb');
    else {
      k.relief(tint(brick, 0.88), 0, top - 0.62, L, top - 0.5, 0.04);
      if (k.mid) k.relief(brick, -0.08, top - 0.4, L + 0.08, top - 0.22, 0.1);
      k.box(paint, -0.2, top - 0.22, 0, L + 0.2, top + 0.06, 0.22, k.hi ? 'n' : 'nb');
      if (k.hi && L > 5 && e.clear(0.35, 0.2, 1.2)) {
        k.box(copper, 0.3, k.terrain(0.35, 0.1) - 0.2, 0.08, 0.4, top - 0.4, 0.18, 'nbt');
        k.box(copper, 0.24, top - 0.45, 0.06, 0.46, top - 0.22, 0.26, 'n');
      }
    }
    if (L < 4) return;
    const n = Math.max(1, Math.round(L / bay)), sill = floor + 0.65, h = top - 0.95 - sill;
    for (let i = 0; i < n; i++) {
      const u = (L / n) * (i + 0.5);
      if (!e.clear(u, 1, 1.1)) continue;
      sashWindow(k, u, sill, 1.0, later ? h + 0.2 : h);
      if (later) {
        if (i % 2 === 1) airConditioner(k, u, sill);
        if (e.side !== 'N' && i % 2 === 0) basementWindow(k, u, floor - 0.18, 1.2, 0.8);
      } else if (i % 2 === 1 && brick === cream) basementWindow(k, u, floor - 0.4, 0.8, 0.45);
    }
  });
}

function moveDoor(d: Door, e: Edge, u: number) {
  d.edge.doors = d.edge.doors.filter((q) => q !== d);
  d.edge = e; d.u = u; e.doors.push(d);
}

function placeDoors(s: Site, walls: WingWall[], fallback: Edge) {
  const usable = walls.filter((w) => w.entry).map((w) => w.edge);
  const gap = (e: Edge, [x, z]: P2) => { const p = e.at(Math.min(Math.max(e.u(x, z), 0), e.len)); return Math.hypot(p[0] - x, p[1] - z); };
  s.adopt(usable, 5);
  for (const d of s.doors) {
    d.done = true;
    if (Math.hypot(d.at[0] - CX, d.at[1] - CZ) < 8 && d.at[1] < Z0 + 1) {
      d.edge.doors = d.edge.doors.filter((q) => q !== d);
      continue;
    }
    if (!usable.includes(d.edge)) {
      const e = usable.reduce((a, b) => (gap(b, d.at) < gap(a, d.at) ? b : a));
      if (d.at[0] > STEM1 - 1 && d.at[0] < X1 + 1 && d.at[1] > Z1 - 1 && d.at[1] < Z2) moveDoor(d, fallback, fallback.len / 2);
      else moveDoor(d, e, e.u(...d.at));
    }
    d.u = Math.min(Math.max(d.u, 1.8), d.edge.len - 1.8);
  }
  for (const e of usable) e.doors = e.doors.filter((d, i) => !e.doors.slice(0, i).some((q) => Math.abs(q.u - d.u) < 3.5));
}

function wings(k: Kit, s: Site) {
  const wall = (a: P2, b: P2, brick: Mat, o: Partial<WingWall> = {}): WingWall => ({ edge: new Edge(a, b), brick, later: false, bay: 3.6, entry: true, ...o });
  const later = (a: P2, b: P2, o: Partial<WingWall> = {}) => wall(a, b, cream, { later: true, bay: 4.2, ...o });
  const westEnd = wall([X0, Z0], [X0, Z1], buff);
  const stemEnd = wall([STEM0, Z2], [STEM1, Z2], buff, { bay: 2.5 });
  const walls = [
    wall([X1, Z0], [CX + HALF, Z0], buff, { bay: 3.3, entry: false }),
    wall([CX - HALF, Z0], [X0, Z0], buff, { bay: 3.3 }),
    westEnd,
    wall([STEM1, Z1], [X1, Z1], buff, { entry: false }),
    wall([STEM1, Z2], [STEM1, Z1], buff, { entry: false }),
    stemEnd,
    wall([X0, Z1], [X0, Z2], cream),
    wall([X0, Z2], [STEM0, Z2], cream),
    later([X2, EAST0], [X1, EAST0]),
    later([X2, EAST1], [X2, EAST0], { bay: 4.6 }),
    later([X1, EAST1], [X2, EAST1]),
    later([X1, EAST0], [X1, Z0], { entry: false }),
    later([X1, Z1], [X1, EAST1], { entry: false }),
  ];
  placeDoors(s, walls, stemEnd.edge);

  for (const w of walls) {
    wingWall(k, w);
    k.on(w.edge, () => {
      for (const d of w.edge.doors) {
        const y = w.later ? EAST_FLOOR : FLOOR, historic = w === westEnd;
        door(k, d.u, y, 'flush', historic ? 2.6 : 2.2, historic ? 0.45 : 0);
        stoop(k, d.u, historic ? 2.0 : 1.8, y, historic, historic ? 1.3 : 1.1);
        k.lantern(d.u + (d.u < w.edge.len / 2 ? 1.0 : -1.0), y + 2.1);
        k.light([d.u, y + 2.4, 1.5], 0xffc98a, 0.8, 10);
      }
    });
  }

  const old: P2[] = [[X0, Z0], [X1, Z0], [X1, Z1], [STEM1, Z1], [STEM1, Z2], [X0, Z2]];
  const east = rect(X1, EAST0, X2, EAST1);
  k.cap(paleRoof, old, ROOF);
  k.cap(darkRoof, east, EAST_ROOF);
  k.wall(cream, new Edge([X1, Z0], [X1, Z1]), ROOF - 0.1, EAST_ROOF);
  k.parapet(stone, offset(east, 0.04), EAST_ROOF, 0.15, 0.3);
  k.hvac(105, EAST_ROOF, 252.3, 1.8, 1.4, 0.6);
  k.solidPrism(old, FOOT, ROOF);
  k.solidPrism(east, FOOT, EAST_ROOF);
}


function woodRail(k: Kit, a: V3, b: V3) {
  if (k.lo) return;
  const up = (p: V3, h: number): V3 => [p[0], p[1] + h, p[2]];
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.6));
  k.beam(paint, up(a, 0.95), up(b, 0.95), 0.1, 0.06);
  if (k.hi) for (const h of [0.2, 0.58]) k.beam(paint, up(a, h), up(b, h), 0.04, 0.1);
  for (let i = 0; i <= n; i++) { const p = lerp(a, b, i / n); k.beam(paint, up(p, -0.1), up(p, 1), 0.09); }
}

function guard(k: Kit, a: V3, b: V3) {
  k.solidQuad([a[0], a[1] + 1, a[2]], [b[0], b[1] + 1, b[2]], [b[0], FOOT, b[2]], [a[0], FOOT, a[2]]);
}

function flightX(k: Kit, x0: number, x1: number, z0: number, z1: number, ya: number, yb: number) {
  k.polyTo(deck, [[x0, ya, z0], [x1, yb, z0], [x1, yb, z1], [x0, ya, z1]], [0, 1, 0]);
  for (const [z, s] of [[z0, -1], [z1, 1]]) {
    const zi = z - s * 0.12;
    k.polyTo(underDeck, [[x0, FOOT, zi], [x1, FOOT, zi], [x1, yb - 0.15, zi], [x0, ya - 0.15, zi]], [0, 0, s]);
    k.polyTo(paint, [[x0, ya - 0.2, z], [x1, yb - 0.2, z], [x1, yb + 0.03, z], [x0, ya + 0.03, z]], [0, 0, s]);
    if (k.hi && z < Z0) for (let t = 0.2; t < 0.95; t += 0.2) {
      const x = x0 + (x1 - x0) * t;
      k.box(paint, x - 0.05, FOOT, z - s * 0.11, x + 0.05, ya + (yb - ya) * t - 0.2, z - s * 0.03, 'bt');
    }
  }
  k.at(x0, 0, z0, Math.PI / 2, () => k.ramp(z0 - z1, 0, 0, x1 - x0, ya, yb));
}

function platform(k: Kit, plan: P2[], y: number) {
  k.prism(paint, plan, y - 0.2, y, deck);
  k.prism(underDeck, offset(plan, -0.12), FOOT, y - 0.2, null);
  k.solidPrism(plan, FOOT, y);
}

function accessRamp(k: Kit) {
  const w = 1.4, xTop = 96.6, xTurn = 101.0, xEnd = 102.45;
  const upper = Z0 - w;
  const front = 245.3, outer = front - w;
  const xLow = 94.9, xOut = xLow - w, zFoot = outer - 1.8;
  const foot = Math.max(FOOT + 0.5, Math.min(k.terrain(xOut, zFoot), k.terrain(xLow, zFoot), FLOOR - 0.2));
  const level = (t: number) => foot + (FLOOR - foot) * t, low = level(0.12), turn = level(0.6);
  const rail = (a: V3, b: V3) => { woodRail(k, a, b); guard(k, a, b); };

  const corners = octagon(), [c0, c1] = [corners[6], corners[7]];
  platform(k, [[c0[0], front], [xTop, front], [xTop, Z0], [c1[0], Z0], c1, c0], FLOOR);
  platform(k, rect(xTurn, outer, xEnd, Z0), turn);
  platform(k, rect(xOut, outer, xLow, front), low);
  flightX(k, xTop, xTurn, upper, Z0, FLOOR, turn);
  flightX(k, xLow, xTurn, outer, front, low, turn);

  k.polyTo(deck, [[xOut, low, outer], [xLow, low, outer], [xLow, foot - 0.05, zFoot], [xOut, foot - 0.05, zFoot]], [0, 1, 0]);
  for (const [x, s] of [[xOut, -1], [xLow, 1]]) k.polyTo(paint, [[x, FOOT, outer], [x, FOOT, zFoot], [x, foot - 0.05, zFoot], [x, low, outer]], [s, 0, 0]);
  k.ramp(xOut, xLow, outer, zFoot, low, foot - 0.05);

  rail([c0[0], FLOOR, front], [xTop, FLOOR, front]);
  rail([xTop, FLOOR, front], [xTop, FLOOR, upper]);
  rail([xTop, FLOOR, upper + 0.04], [xTurn, turn, upper + 0.04]);
  rail([xTurn, turn, upper + 0.04], [xTurn, turn, front]);
  guard(k, [xLow, low, front - 0.06], [xTurn, turn, front - 0.06]);
  woodRail(k, [xTop, low + ((turn - low) * (xTop - xLow)) / (xTurn - xLow), front - 0.06], [xTurn, turn, front - 0.06]);
  rail([xLow, low, outer + 0.04], [xTurn, turn, outer + 0.04]);
  rail([xTurn, turn, outer + 0.04], [xEnd - 0.04, turn, outer + 0.04]);
  rail([xEnd - 0.04, turn, outer + 0.04], [xEnd - 0.04, turn, EAST0]);
  guard(k, [xOut, low, front], [xOut, low, outer]);
  rail([xOut + 0.04, low, outer], [xOut + 0.04, foot, zFoot]);
  rail([xLow - 0.04, low, outer], [xLow - 0.04, foot, zFoot]);
}


function balustrade(k: Kit, L: number, y: number) {
  const h = 0.95;
  if (k.lo) return k.box(paint, 0, y, -0.12, L, y + h, 0, 'b');
  k.box(paint, 0, y + h - 0.08, -0.14, L, y + h, 0.01, '');
  k.box(paint, 0, y + 0.06, -0.12, L, y + 0.14, -0.02, 'ew');
  const n = Math.round(L / (k.hi ? 0.18 : 0.7));
  for (let i = 1; i < n; i++) {
    const u = (L * i) / n;
    if (!k.hi) { k.quad2(paint, [u - 0.06, y + 0.14, -0.07], [u + 0.06, y + 0.14, -0.07], [u + 0.06, y + h - 0.08, -0.07], [u - 0.06, y + h - 0.08, -0.07]); continue; }
    k.box(paint, u - 0.022, y + 0.14, -0.092, u + 0.022, y + h - 0.08, -0.048, 'bt');
    k.box(paint, u - 0.036, y + 0.24, -0.106, u + 0.036, y + 0.46, -0.034, 'b');
  }
}

function newelPost(k: Kit, x: number, z: number) {
  if (k.lo) return;
  k.cbox(paint, x, BALCONY, z, 0.16, 1.08, 0.16, 't');
  k.cbox(paint, x, BALCONY + 1.08, z, 0.22, 0.06, 0.22, '');
  if (k.hi) k.cbox(paint, x, BALCONY + 1.14, z, 0.1, 0.08, 0.1);
}

function scrollBracket(k: Kit, y: number) {
  k.beam(M.iron, [0, y - 0.8, 0], [0, y, 0], 0.06);
  k.beam(M.iron, [0, y - 0.7, 0], [0.95, y - 0.02, 0], 0.06);
  if (!k.hi) return;
  const curl: V3[] = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 8) * Math.PI * 1.7 + 2.2, r = 0.17 - i * 0.012;
    return [0.25 + Math.cos(a) * r, y - 0.22 + Math.sin(a) * r, 0];
  });
  k.tube(M.iron, curl, 0.022, 4, false);
}

function balcony(k: Kit) {
  const ring = (grow: number): P2[] => {
    const o = octagon(grow);
    return [[o[0][0], GALLERY_S], o[7], o[6], o[5], o[4], [o[3][0], GALLERY_S]];
  };
  const under = BALCONY - 0.3;
  k.prism(paint, ring(GALLERY), under, BALCONY, deck, true);
  if (k.hi) k.band(tint(paint, 0.94), ring(GALLERY), BALCONY - 0.1, BALCONY - 0.03, 0.04);

  const r = ring(GALLERY - 0.04);
  const path: P2[] = [[CX + BLOCK_HALF, GALLERY_S], ...r, [CX - BLOCK_HALF, GALLERY_S]];
  for (let i = 0; i < path.length - 1; i++) {
    const e = new Edge(path[i], path[i + 1]);
    k.on(e, () => balustrade(k, e.len, BALCONY));
  }
  for (const [x, z] of ring(GALLERY - 0.12)) newelPost(k, x, z > BLOCK_N ? z - 0.07 : z);

  if (k.mid) for (const [x, z] of octagon()) {
    if (z > Z0) continue;
    k.at(x, 0, z, Math.atan2(CZ - z, x - CX), () => scrollBracket(k, under));
  }
}

function frontDoor(k: Kit, c: number) {
  const y = FLOOR, top = y + 2.75;
  door(k, c, y, 'glazed', 2.75, 0.5, 1.05);
  if (k.mid) {
    const cast = tint(stone, 0.86);
    for (const s of [-1, 1]) k.relief(cast, c + s * 0.685, y, c + s * 0.86, top, 0.11);
    k.relief(cast, c - 0.92, top + 0.26, c + 0.92, top + 0.5, 0.14);
    k.box(cast, c - 1.05, top + 0.5, 0, c + 1.05, top + 0.64, 0.32, 'n');
    k.box(M.iron, c - 1.28, top + 0.05, 0.04, c - 1.04, top + 0.35, 0.26, 'n');
    k.panel(M.lamp, c - 1.24, top + 0.09, c - 1.08, top + 0.31, 0.29);
    k.relief(M.bronze, c - 1.38, y + 1.3, c - 1.02, y + 1.58, 0.05);
  }
  k.light([c, y + 2.6, 2], 0xffc98a, 1.3, 14);
  stoop(k, c, 3.2, y);
}

function lowerTower(k: Kit) {
  k.prism(buff, octagon(), FOOT, BALCONY - 0.2, deck);
  k.solidPrism(octagon(), FOOT, BALCONY);
  if (k.mid) {
    k.band(tint(buff, 0.85), octagon(), FLOOR + 2.85, FLOOR + 2.97, 0.05);
    k.band(buff, octagon(), FLOOR + 2.97, FLOOR + 3.12, 0.09);
  }

  const faces = edgesOf(octagon());
  const facing = (nx: number, nz: number) => faces.reduce((a, b) => (b.nx * nx + b.nz * nz > a.nx * nx + a.nz * nz ? b : a));
  const north = facing(0, -1), ne = facing(1, -1), nw = facing(-1, -1);
  const c = north.len / 2;
  for (const e of [north, ne, nw]) k.on(e, () => waterTable(k, e.len, FLOOR, e === nw ? [] : [c]));
  k.on(north, () => frontDoor(k, c));
  k.on(nw, () => sashWindow(k, c, FLOOR + 0.65, 1.0, 2.1));
  k.on(ne, () => {
    door(k, c, FLOOR, 'slit', 2.7, 0.5);
    k.light([c, FLOOR + 2.4, 1.2], 0xffc98a, 0.6, 8);
  });
}

function brackets(k: Kit, u0: number, u1: number) {
  if (!k.hi) return;
  for (let u = u0 + 0.3; u < u1 - 0.1; u += 0.6) k.box(paint, u - 0.04, SOFFIT - 0.14, 0, u + 0.04, SOFFIT + 0.03, 0.38, 'nt');
}

function drum(k: Kit) {
  k.lathe(buff, CX, BALCONY, CZ, [[DRUM, -0.1], [DRUM, SOFFIT - BALCONY]], 40);
  k.solidPrism(circle(CX, CZ, DRUM, 12), BALCONY, CORNICE);
  const mount = (turn: number, fn: () => void) => {
    const a = (turn * Math.PI) / 4, nx = Math.sin(a), nz = -Math.cos(a);
    k.face(CX + nx * DRUM, CZ + nz * DRUM, nx, nz, fn);
  };
  const backing = (y: number, h: number) => k.box(stone, -0.6, y, -0.15, 0.6, y + h, 0, 'n');
  for (const turn of [-2, 0, 2]) mount(turn, () => { backing(BALCONY, 1.85); door(k, 0, BALCONY, 'paneled', 1.85, 0, 0.85); });
  for (const turn of [-1, 1]) mount(turn, () => { backing(BALCONY + 0.55, 1.3); sashWindow(k, 0, BALCONY + 0.6, 0.9, 1.2); });
}

function stairBlock(k: Kit) {
  const x0 = CX - BLOCK_HALF, x1 = CX + BLOCK_HALF, over = 0.45;
  k.box(buff, x0, ROOF - 0.1, BLOCK_N, x1, SOFFIT + 0.05, BLOCK_S, 'bnt');
  k.wall(buff, new Edge([x1, BLOCK_N], [x0, BLOCK_N]), BALCONY - 0.1, SOFFIT);
  const zn = CZ + 2.2;
  k.box(paint, x0 - over, SOFFIT + 0.03, zn, x1 + over, CORNICE - 0.04, BLOCK_S + over, 'n', paleRoof);
  k.solid(x0, ROOF, BLOCK_N, x1, CORNICE, BLOCK_S);
  const f = sides(x0, BLOCK_N, x1, BLOCK_S), back = f.S.len / 2;
  k.on(f.S, () => brackets(k, 0, f.S.len));
  k.on(f.E, () => brackets(k, 0, BLOCK_S - zn - 0.6));
  k.on(f.W, () => brackets(k, zn - BLOCK_N + 0.6, f.W.len));
  k.on(f.S, () => {
    door(k, back, BALCONY, 'paneled', 1.85, 0, 0.9);
    k.box(concrete, back - 0.9, ROOF, 0, back + 0.9, BALCONY, 0.9, 'bn');
    k.box(concrete, back - 0.9, ROOF, 0.9, back + 0.9, (ROOF + BALCONY) / 2, 1.25, 'bn');
  });
  k.on(f.E, () => sashWindow(k, 1.7, BALCONY + 0.6, 0.9, 1.2));
  k.on(f.W, () => sashWindow(k, f.W.len - 1.7, BALCONY + 0.6, 0.9, 1.2));
}

function roundCornice(k: Kit) {
  const R = 4.45;
  k.lathe(tint(paint, 0.95), CX, SOFFIT, CZ, [[DRUM - 0.1, 0], [R, 0]], 40);
  k.lathe(paint, CX, SOFFIT, CZ, [[R, 0], [R + 0.04, CORNICE - SOFFIT]], 40);
  k.lathe(stone, CX, CORNICE, CZ, [[R + 0.04, 0], [DOME - 0.1, 0.03]], 40);
  for (let i = 0; k.hi && i < 48; i++) {
    const a = (i / 48) * Math.PI * 2, x = Math.cos(a) * 4.2, z = -Math.sin(a) * 4.2;
    if (Math.abs(x) < BLOCK_HALF + 0.5 && z > 2.3) continue;
    k.at(CX, SOFFIT, CZ, a, () => k.box(paint, DRUM - 0.05, -0.14, -0.04, R - 0.06, 0, 0.04, 'wt'));
  }
}


function dome(k: Kit) {
  const R = DOME, skirt = 0.6, H = APEX - CORNICE - skirt;
  const n = k.pick(12, 8, 4);
  const prof: P2[] = [[R, 0], [R, skirt]];
  for (let i = 1; i <= n; i++) { const a = (Math.PI / 2) * (i / n); prof.push([Math.cos(a) * R, skirt + Math.sin(a) * H]); }
  k.lathe(domeSkin, CX, CORNICE, CZ, prof, 48);
  if (k.mid) k.lathe(domeSeam, CX, CORNICE, CZ, [[R + 0.07, 0], [R + 0.07, 0.14], [R, 0.2]], 48);

  if (k.hi) {
    k.lathe(domeSeam, CX, CORNICE, CZ, [[R + 0.03, skirt - 0.04], [R + 0.03, skirt + 0.04]], 48);
    for (let g = 0; g < 20; g++) {
      const a = (g / 20) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const rib = prof.slice(1, -1).map(([r, y], i) => {
        const t = (Math.PI / 2) * (i / n), o = 0.03;
        return [-0.025, 0.025].map((d): V3 => [CX + c * (r + o * Math.cos(t)) - s * d, CORNICE + y + o * Math.sin(t), CZ - s * (r + o * Math.cos(t)) - c * d]);
      });
      k.grid(domeSeam, rib, { flat: true });
    }
  }

  k.at(CX, CORNICE + skirt, CZ, 2.05, () => {
    const hw = 0.6, m = k.pick(16, 10, 6), lift = 0.16, sweep = Math.PI / 2 + 0.3;
    const pt = (i: number, x: number, o: number): V3 => {
      const a = (i / m) * sweep, r = Math.sqrt(R * R - x * x);
      return [x, Math.sin(a) * (H * (r / R) + o), Math.cos(a) * (r + o)];
    };
    k.grid(tint(domeSkin, 0.95), Array.from({ length: m + 1 }, (_, i) => [pt(i, -hw, lift), pt(i, hw, lift)]));
    for (let i = 0; i < m; i++) for (const s of [-1, 1]) k.polyTo(domeSeam, [pt(i, s * hw, -0.05), pt(i + 1, s * hw, -0.05), pt(i + 1, s * hw, lift), pt(i, s * hw, lift)], [s, 0, 0]);
    k.box(domeSkin, -hw, -skirt + 0.05, R - 0.1, hw, 0, R + lift - 0.05, 'bn');
    k.rotX(Math.PI / 2 - sweep, () => k.cbox(domeSkin, 0, H - 0.3, 0.05, 1.5, 0.52, 0.55, 'b'));

    if (k.mid) {
      const v = H;
      k.cyl(M.iron, 0, v, 0, 0.03, 1.2, 6);
      k.beam(M.iron, [-0.45, v + 1.0, 0], [0.45, v + 1.0, 0], 0.04);
      k.box(M.iron, 0.25, v + 0.9, -0.02, 0.5, v + 1.12, 0.02, '');
      if (k.hi) { k.beam(M.iron, [-0.25, v + 0.7, 0], [0.25, v + 0.7, 0], 0.03); k.beam(M.iron, [0, v + 0.7, -0.25], [0, v + 0.7, 0.25], 0.03); }
    }
  });
}

export default {
  key: 'observatory',
  name: 'University of Illinois Observatory',
  ref: [80.1, 244.4, 115.2, 269.8],
  match: /^(the )?((university of illinois|u of i|uiuc|illinois|historic|astronomical|old) )*observatory( ((at|of) )?(the )?university of illinois)?( (at )?urbana champaign)?$/,
  alias: ['uiuc_observatory'],
  height: 12.6,
  ownCollision: true,
  view: [0, -1],
  doors: [{ at: [CX, 244.6], main: true }, { at: [X0, 252.6] }, { at: [91.9, Z2] }, { at: [X2, 265.2] }],
  build(k, s) {
    wings(k, s);
    lowerTower(k);
    accessRamp(k);
    balcony(k);
    stairBlock(k);
    drum(k);
    roundCornice(k);
    dome(k);
  },
} satisfies Model;
