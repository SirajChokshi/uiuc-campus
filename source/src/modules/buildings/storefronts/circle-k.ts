import type { XZ } from '../../../core/data.ts';
import { SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Door, Model, Wall } from '../model.ts';
import { planRoof } from '../roof.ts';
import * as G from '../realism/roofwork-gear.ts';
import { FIN, turnDeck, type Frame } from '../realism/roofwork-kit.ts';
import { cloneStyle, type Style } from '../style.ts';
import { FINISH } from './finish.ts';
import { bollard, camera, canopy, coil, conduit, downspout, enamel, gasMeter, hollow, hood, louvre, meters, roundVent, zinc } from './fittings.ts';
import { Pen, backlit, paint, tone, type Ink, type Pass } from './pen.ts';

export const CIRCLE_K = 'osm:way/620963240';
export const DECK = 6.1, PARAPET = 0.3;
const WALK = 0.211, WALK_DEPTH = 2.0;

const WALL: Ink = { c: 0xe6e3dc, s: SURF.brick_painted, fin: FINISH.masonry };
const GOLD: Ink = { c: 0xf49c1c, s: SURF.plain, fin: FINISH.boards };
const PAVE: Ink = { c: 0x9f978a, s: SURF.concrete, fin: FINISH.walk };
const iron = paint(0x2c2d2f), grey = enamel(0x9a9c9e), steel = zinc(), concrete = paint(0xb0aca4, SURF.concrete), plinth = paint(0xbdbab2);
const cap = enamel(0xd2d0ca), black = paint(0x18191b), white = paint(0xeeede8), brass = paint(0xb08d4a);
const membrane: Ink = { c: 0x4a484c, s: SURF.membrane, fin: FIN.deck };
const lamp = backlit(0xffe8c8, 2.5);

interface Faces { east: Wall; corner: Wall; north: Wall; notchW: Wall; notchN: Wall; west: Wall; south: Wall }

function facesOf<T extends { e: Wall['e'] }>(walls: T[]) {
  const find = (nx: number, nz: number, long: boolean) => walls.find(({ e }) => e.nx * nx + e.nz * nz > 0.95 && e.len > 6 === long);
  const f = {
    east: find(1, 0, true), north: find(0, -1, true), notchW: find(-1, 0, false), notchN: find(0, -1, false), west: find(-1, 0, true), south: find(0, 1, true),
    corner: walls.find(({ e }) => e.nx > 0.5 && e.nz < -0.3),
  };
  return walls.length === 7 && Object.values(f).every(Boolean) ? (f as { [K in keyof Faces]: T }) : undefined;
}

export function isCircleK(m: Model) {
  const q = m.masses[0];
  return m.masses.length === 1 && q.part < 0 && q.poly[0].length === 7 && Math.abs(m.area - 294) < 10;
}

export function arrangeCircleK(m: Model, moved: XZ[]) {
  const q = m.masses[0], d = m.detail![0], f = facesOf(d.walls);
  if (!f || d.roof.shape !== 'flat') return false;
  q.y1 = m.base + DECK; m.height = DECK;
  q.roofIn = { ...q.roofIn, parapet: PARAPET };
  d.roof = planRoof(q.poly, q.roofIn, q.y1, 0);
  d.ids.clear();
  const dress = (from: Style, wall: Surf): Style => {
    const st = cloneStyle(from);
    Object.assign(st, { exact: true, pattern: 'none', wall: { ...wall }, second: undefined, ground: undefined, top: undefined, bays: undefined, plinthH: 0, baseCourse: false, cornice: 0, bands: false, parapet: PARAPET, floors: 1, floorH: DECK });
    st.win = { ...st.win, mode: 0, floorH: DECK };
    st.feat = new Set(['no_clutter', 'no_sign']);
    d.ids.set(st, [0, 0, 0]);
    return st;
  };
  const main = dress(d.style, WALL);
  main.trim = { c: cap.c, s: SURF.plain }; main.trimGiven = true;
  d.style = main; d.winId = 0; d.elements = undefined;
  for (const w of d.walls) {
    w.style = w === f.corner ? dress(w.style, WALL) : main;
    w.bays = undefined;
  }
  m.doors = m.doors!.filter((o) => !(o.src.inferred && moved.some(([x, z]) => Math.hypot(o.src.at[0] - x, o.src.at[1] - z) < 2.2)));
  return true;
}

const DOOR = 6.4, LADDER = 4.3;

function markOutline(n: number): XZ[] {
  const K: XZ[] = [[0.775, -0.632], [0.25, 0.025], [0.635, 0.535], [0.26, 0.535], [-0.115, 0.01], [-0.115, 0.535], [-0.44, 0.535], [-0.44, -0.535], [-0.115, -0.535], [-0.115, -0.04], [0.531, -0.847]];
  const a0 = Math.atan2(-0.847, 0.531), a1 = Math.atan2(-0.632, 0.775) - 2 * Math.PI;
  for (let i = 1; i < n; i++) { const a = a0 + ((a1 - a0) * i) / n; K.push([Math.cos(a), Math.sin(a)]); }
  return K;
}

function wallSign(f: Pen, s: number, top: number) {
  const W = 1.1, y1 = top - 0.32, y0 = y1 - 1.7, yb = y0 + 0.3, d = 0.22, r = 0.035;
  const body = paint(0x8c0c16), red = backlit(0xc00c16, 1.0), lit = backlit(0xf4f3ee, 1.0), orange = backlit(0xf07808, 0.8);
  const cy = (yb + y1) / 2, R = 0.58, mark = markOutline(f.near ? 40 : f.far ? 12 : 20).map(([a, b]): XZ => [s + a * R, cy + b * R]);
  if (f.far) {
    f.face(red, s - W, s + W, yb, y1, 0.1); f.face(orange, s - W, s + W, y0, yb, 0.1); f.shape(lit, mark, 0.1, 0.16);
    return;
  }
  f.relief(body, s - W, s + W, yb, y1, 0, d);
  f.face(red, s - W + r, s + W - r, yb + r, y1 - r, d + 0.008);
  f.relief(lit, s - W, s + W, yb - 0.08, yb, 0, d + 0.01);
  f.relief(orange, s - W, s + W, y0, yb - 0.08, 0, d + 0.025);
  if (f.near) {
    const o = d + 0.03;
    f.relief(body, s - W, s + W, y1 - r, y1, d, o); f.relief(body, s - W, s + W, yb, yb + r, d, o);
    f.relief(body, s - W, s - W + r, yb + r, y1 - r, d, o); f.relief(body, s + W - r, s + W, yb + r, y1 - r, d, o);
  }
  f.shape(lit, mark, d + 0.008, d + 0.045, f.near ? paint(0xcfcfcb) : undefined);
}

function boards(f: Pen, L: number, top: number) {
  const y0 = 0.12, y1 = top - 0.25, o = 0.025, edge = 0.06;
  const panel = (a: number, lo: number, hi: number, d: number) => f.sheet(GOLD, [[a, lo, d], [L, lo, d], [L, hi, d], [a, hi, d]], [0, 0, 1]);
  if (f.far) { panel(0, 0, top, 0.05); return; }
  panel(edge, y0, y1, o);
  f.relief(cap, -0.02, edge, y0 - 0.02, y1, 0, o + 0.02);
  f.relief(cap, edge, L, y1 - 0.05, y1, 0, o + 0.015);
  f.relief(paint(0xa8641a), edge, L, y0 - 0.04, y0, 0, o + 0.005);
}

function serviceDoor(f: Pen, s: number, g: number) {
  const frame = enamel(0x77797a), leaf = enamel(0xa3a59f), y = g + 0.06, gap = paint(0x3c3e3e);
  f.slab(concrete, s - 0.95, s + 0.95, g - 0.4, y, 0, 1.3, 1);
  f.face(leaf, s - 0.48, s + 0.48, y, y + 2.13, 0.025);
  f.relief(frame, s - 0.56, s - 0.48, y, y + 2.21, 0, 0.09);
  f.relief(frame, s + 0.48, s + 0.56, y, y + 2.21, 0, 0.09);
  f.relief(frame, s - 0.48, s + 0.48, y + 2.13, y + 2.21, 0, 0.09);
  if (!f.near) return;
  f.face(gap, s - 0.48, s + 0.48, y + 2.11, y + 2.13, 0.035);
  for (const k of [-1, 1]) f.face(gap, s + k * 0.47 - 0.01, s + k * 0.47 + 0.01, y, y + 2.13, 0.035);
  f.relief(steel, s - 0.44, s + 0.44, y + 0.03, y + 0.3, 0.025, 0.035);
  f.relief(steel, s - 0.5, s + 0.5, y, y + 0.015, 0, 0.14);
  f.disc(steel, s + 0.38, y + 1.0, 0.04, 0.04, 10);
  f.tube(steel, [[s + 0.38, y + 1.0, 0.03], [s + 0.38, y + 1.0, 0.1], [s + 0.25, y + 1.0, 0.1]], 0.014, 5);
  f.disc(steel, s + 0.38, y + 1.18, 0.03, 0.04, 8);
  f.relief(steel, s - 0.4, s - 0.1, y + 1.98, y + 2.06, 0.025, 0.09);
  f.beam(steel, [s - 0.3, y + 2.07, 0.08], [s - 0.05, y + 2.16, 0.1], 0.02);
  f.text('EMPLOYEES', s, y + 1.6, 0.5, 0.24, 0.04, 0xb01828, 0xf2f2ee, ['EMPLOYEES', 'ONLY']);
  if (f.close) for (const h of [0.3, 1.05, 1.8]) f.cyl(steel, s - 0.48, 0.09, y + h, y + h + 0.11, 0.014, 0.014, 6);
}

function cage(f: Pen, s: number, o: number, y: number, head: number) {
  const w = 0.56, d = 0.4, h = 1.8, body = enamel(0xdcdcd8), tank = paint(0xd4d6d6);
  f.slab(body, s - w, s + w, y, y + 0.1, o - d, o + d, 1);
  f.slab(body, s - w, s + w, y + h - 0.48, y + h, o - d, o + d);
  f.face(paint(head), s - w + 0.05, s + w - 0.05, y + h - 0.43, y + h - 0.05, o + d + 0.01);
  f.face(paint(0x6a6c6c), s - w, s + w, y + 0.1, y + h - 0.48, o - d);
  if (!f.near) { f.slab(paint(0x9c9e9e, SURF.louver), s - w, s + w, y + 0.1, y + h - 0.48, o - d, o + d, 3); return; }
  f.text('PROPANE', s, y + h - 0.24, 0.98, 0.34, o + d + 0.02, 0xffffff, head, ['PROPANE', 'EXCHANGE']);
  for (const a of [-w, w - 0.05]) for (const b of [o - d, o + d - 0.05]) f.slab(body, s + a, s + a + 0.05, y + 0.1, y + h - 0.48, b, b + 0.05, 3);
  f.slab(body, s - 0.025, s + 0.025, y + 0.1, y + h - 0.48, o + d - 0.03, o + d + 0.01, 3);
  f.slab(body, s - w, s + w, y + 0.68, y + 0.72, o - d, o + d);
  for (const t of [y + 0.1, y + 0.72]) for (const a of [-0.33, 0, 0.33]) {
    if (f.close) {
      f.lathe(tank, s + a, o + 0.12, [[0.1, t], [0.1, t + 0.04], [0.15, t + 0.1], [0.15, t + 0.32], [0.12, t + 0.39], [0.05, t + 0.42]], 10);
      f.cyl(tank, s + a, o + 0.12, t + 0.4, t + 0.5, 0.08, 0.08, 8, false);
      f.cyl(brass, s + a, o + 0.12, t + 0.42, t + 0.48, 0.025, 0.025, 6);
      f.cyl(paint(head), s + a, o + 0.12, t + 0.17, t + 0.27, 0.153, 0.153, 10, false);
    } else {
      f.cyl(tank, s + a, o + 0.12, t, t + 0.36, 0.15, 0.15, 8, false);
      f.cyl(tank, s + a, o + 0.12, t + 0.36, t + 0.45, 0.15, 0.07, 8);
    }
  }
  const pitch = f.close ? 0.1 : 0.16;
  for (let a = -w + pitch; a < w - 0.05; a += pitch) f.face(body, s + a, s + a + 0.012, y + 0.1, y + h - 0.48, o + d + 0.005);
  for (let t = 0.3; t < h - 0.5; t += f.close ? 0.2 : 0.4) f.face(body, s - w, s + w, y + t, y + t + 0.014, o + d + 0.012);
  for (const k of [-1, 1]) f.side(paint(0x9a9c9c, SURF.louver), s + k * (w - 0.02), y + 0.1, y + h - 0.48, o - d, o + d, k);
  f.relief(brass, s + 0.03, s + 0.08, y + 0.95, y + 1.02, o + d + 0.01, o + d + 0.04);
}

function fan(f: Pen, s: number, o: number, y: number, r: number) {
  const ring = (q: number, h: number, n = 12) => Array.from({ length: n }, (_, i): P3 => [s + q * Math.cos((i / n) * 6.2832), h, o + q * Math.sin((i / n) * 6.2832)]);
  f.lathe(zinc(0x8d9092), s, o, [[r + 0.05, y], [r + 0.04, y + 0.07], [r, y + 0.08], [r - 0.01, y + 0.01]], 12);
  f.quad(hollow(0x1d1e1f), ring(r, y + 0.012), [0, 1, 0]);
  f.cyl(zinc(0x6c6f71), s, o, y + 0.01, y + 0.06, r * 0.22, r * 0.18, 8);
  for (let i = 0; i < 4; i++) {
    const t = i * 1.5708 + s, P = (a: number, k: number, h: number): P3 => [s + Math.cos(t + a) * r * k, y + h, o + Math.sin(t + a) * r * k];
    f.quad(zinc(0x707376), [P(-0.2, 0.2, 0.03), P(-0.25, 0.92, 0.03), P(0.6, 0.92, 0.055), P(0.5, 0.2, 0.05)], [0, 1, 0]);
  }
  const guard = paint(0x55585a);
  for (let i = 0; i < 4; i++) {
    const c = Math.cos(i * 0.7854) * r, q = Math.sin(i * 0.7854) * r, u = (-q / r) * 0.008, v = (c / r) * 0.008, h = y + 0.085;
    f.quad(guard, [[s - c - u, h, o - q - v], [s + c - u, h, o + q - v], [s + c + u, h, o + q + v], [s - c + u, h, o - q + v]], [0, 1, 0]);
  }
  if (f.close) for (const k of [0.45, 0.72]) f.lathe(guard, s, o, [[r * k + 0.008, y + 0.086], [r * k - 0.008, y + 0.086]], 12);
}

function condenser(f: Pen, s: number, o: number, y: number, w: number, d: number, h: number, fans: number, c: number) {
  const body = enamel(c), a = s - w / 2, b = s + w / 2, p = o - d / 2, q = o + d / 2, y0 = y + 0.12, y1 = y0 + h;
  if (!f.near) { f.slab(tone(body, 0.85), a, b, y, y1, p, q, 1); return; }
  for (const t of [a + 0.15, b - 0.15]) f.slab(steel, t - 0.04, t + 0.04, y, y0, p - 0.05, q + 0.05, 1);
  f.slab(coil(), a + 0.03, b - 0.03, y0 + 0.06, y1 - 0.08, p + 0.03, q - 0.03, 3);
  f.slab(tone(body, 0.9), a, b, y0, y0 + 0.06, p, q);
  f.slab(body, a, b, y1 - 0.08, y1, p, q);
  for (const t of [a, b - 0.06]) for (const u of [p, q - 0.06]) f.slab(body, t, t + 0.06, y0 + 0.06, y1 - 0.08, u, u + 0.06, 3);
  f.slab(tone(body, 0.96), b - 0.34, b - 0.06, y0 + 0.06, y1 - 0.08, q - 0.04, q - 0.005, 3);
  f.face(paint(0x2f4f7a), b - 0.28, b - 0.12, y1 - 0.24, y1 - 0.16, q + 0.002);
  const r = Math.min(d, w / fans) * 0.38;
  for (let i = 0; i < fans; i++) fan(f, a + (w * (i + 0.5)) / fans, o, y1, r);
  f.tube(black, [[a + 0.2, y0 + 0.15, p], [a + 0.2, y0 + 0.15, p - 0.2], [a + 0.2, y + 0.08, p - 0.3], [a + 0.2, y + 0.08, 0.5], [a + 0.2, y + 0.6, 0.25], [a + 0.2, y + 0.6, 0]], 0.035, 5);
  f.tube(paint(0x9a6a48), [[a + 0.3, y0 + 0.15, p], [a + 0.3, y0 + 0.15, p - 0.2], [a + 0.3, y + 0.08, p - 0.3], [a + 0.3, y + 0.08, 0.5], [a + 0.3, y + 0.6, 0.25], [a + 0.3, y + 0.6, 0]], 0.015, 4);
  f.relief(grey, a + 0.08, a + 0.42, y + 0.5, y + 0.7, 0, 0.1);
}

function wingAt(f: Pen, L: number) {
  const a = L - 6.8, b = L - 0.1, D = 4.0, g = f.ground((a + b) / 2, D / 2);
  return { a, b, D, g, pad: WALK, under: 3.1, top: 4.72, back: b - 1.8 };
}

function retag(m: MeshBuf, v0: number, fin: number) {
  for (let v = v0; v < m.nv; v++) m.f[v * 10 + 9] = fin;
}

function wing(f: Pen, L: number, east: Pen) {
  const { a, b, D, g, pad, under, top, back } = wingAt(f, L), wall = WALL, deck = top - 0.3;
  f.solid(a, b, g - 0.4, top, 0, D);
  if (f.col) return;
  const len = D + 0.15, lip = WALK_DEPTH - 0.02;
  east.sheet(PAVE, [[-len, WALK, -2.0], [0, WALK, -2.0], [0, WALK, lip], [-len, WALK, lip]], [0, 1, 0]);
  east.sheet(PAVE, [[-len, WALK, lip], [0, WALK, lip], [0, WALK - 0.02, WALK_DEPTH], [-len, WALK - 0.02, WALK_DEPTH]], [0, 1, 1]);
  const curb = tone(PAVE, 0.95);
  east.sheet(curb, [[-len, -0.5, WALK_DEPTH], [0, -0.5, WALK_DEPTH], [0, WALK - 0.02, WALK_DEPTH], [-len, WALK - 0.02, WALK_DEPTH]], [0, 1, 0]);
  east.sheet(curb, [[-len, -0.5, -2.0], [-len, -0.5, WALK_DEPTH], [-len, WALK, WALK_DEPTH], [-len, WALK, -2.0]], [0, 1, 0]);
  f.slab(concrete, a - 0.1, back + 0.05, g - 0.6, pad - 0.01, 0, D + 0.1, 1);
  f.slab(wall, a, back, pad - 0.02, under, 0, D, 3);
  f.slab(wall, b - 0.3, b, pad, under, D - 0.3, D, 3);
  f.slab(wall, a, b, under, top, 0, D, 2);
  if (f.far) { f.flat(membrane, a, b, 0, D, top); return; }
  f.flat(membrane, a, b, 0, D, deck);
  const t = 0.2;
  f.side(wall, b - t, deck, top, 0, D, -1); f.side(wall, a + t, deck, top, 0, D, 1);
  f.sub(0, D - t, Math.PI).face(wall, -b, -a, deck, top, 0.001);
  f.slab(cap, b - t - 0.03, b, top, top + 0.06, 0, D, 1);
  f.slab(cap, a, a + t + 0.03, top, top + 0.06, 0, D, 1);
  f.slab(cap, a + t + 0.03, b - t - 0.03, top, top + 0.06, D - t - 0.03, D, 1);
  const E = f.sub(b, D, Math.PI / 2), W = f.sub(a, 0, -Math.PI / 2);
  f.band(cap, a - 0.05, b + 0.05, top - 0.1, top + 0.06, D, 0.05);
  E.band(cap, 0, D, top - 0.1, top + 0.06, 0, 0.05);
  W.band(cap, 0, D, top - 0.1, top + 0.06, 0, 0.05);
  f.band(cap, a - 0.03, b + 0.03, under, under + 0.07, D, 0.03);
  E.band(cap, 0, D, under, under + 0.07, 0, 0.03);
  W.band(cap, 0, D, under, under + 0.07, 0, 0.03);
  const e = f.sub(back, D, Math.PI / 2), v0 = f.m.nv;
  e.fade(wall, 0, D, pad, under, 0.015, 0.92, 0.74);
  f.quad(wall, [[back, pad, 0.015], [b, pad, 0.015], [b, under, 0.015], [back, under, 0.015]], [0, 0, 1], [0.9, 0.95, 0.8, 0.74]);
  f.flat(paint(0xd8d7d2), back, b, 0, D, under - 0.005, -1);
  cage(e, 0.92, 1.15, pad, 0x3b4a78);
  cage(e, 2.1, 1.15, pad, 0x2f7fa8);
  cage(e, 3.28, 1.15, pad, 0x2f7fa8);
  f.side(wall, b - 0.305, pad, under, D - 0.3, D - 0.02, -1);
  f.sub(0, D - 0.305, Math.PI).face(wall, 0.02 - b, 0.3 - b, pad, under, 0);
  f.slab(cap, b - 0.6, b - 0.3, under - 0.06, under, 1.2, 2.8, 2);
  if (f.near) {
    e.relief(grey, 1.7, 2.5, pad + 2.05, pad + 2.65, 0.015, 0.2);
    e.tube(steel, [[2.1, pad + 2.65, 0.06], [2.1, under, 0.06]], 0.025);
  }
  retag(f.m, v0, FINISH.lit);
  f.flat(lamp, b - 0.55, b - 0.35, 1.25, 2.75, under - 0.07, -1);
  const g0 = 0.7, g1 = D - 0.7, mid = D / 2, gTop = under - 0.45;
  if (f.near) {
    W.face(hollow(), g0, g1, pad + 0.1, gTop, 0.015);
    const blade = enamel(0xa4a7a6), step = f.close ? 0.1 : 0.16;
    for (const [p, q] of [[g0 + 0.04, mid - 0.04], [mid + 0.04, g1 - 0.04]]) for (let y = pad + 0.14; y < gTop - 0.1; y += step) {
      W.quad(blade, [[p, y, 0.07], [q, y, 0.07], [q, y + step * 0.9, 0.025], [p, y + step * 0.9, 0.025]], [0, 1, 1], [1, 1, 0.8, 0.8]);
    }
  } else W.face(paint(0x8a8d8c, SURF.louver), g0, g1, pad + 0.1, gTop, 0.015);
  condenser(f, b - 1.9, 2.1, deck, 2.0, 1.0, 0.62, 2, 0xa9aca8);
  condenser(f, b - 3.85, 2.3, deck, 1.0, 1.0, 0.7, 1, 0xb4b2a8);
  condenser(f, b - 5.3, 1.9, deck, 1.1, 0.9, 0.55, 1, 0x9c9e9a);
  if (!f.near) return;
  for (const s of [g0, mid, g1]) W.relief(iron, s - 0.04, s + 0.04, pad + 0.05, gTop + 0.05, 0, 0.1);
  for (const y of [pad + 0.05, gTop - 0.03, pad + 1.3]) W.relief(iron, g0, g1, y, y + 0.08, 0, 0.09);
  for (const k of [-1, 1]) W.tube(steel, [[mid + k * 0.14, pad + 1.0, 0.06], [mid + k * 0.14, pad + 1.0, 0.16], [mid + k * 0.14, pad + 1.25, 0.16], [mid + k * 0.14, pad + 1.25, 0.06]], 0.015, 5);
  f.relief(grey, a + 0.3, a + 0.6, deck + 0.4, deck + 0.8, 0, 0.14);
  camera(E, 0.5, under + 0.6);
}

function dumpster(f: Pen, s: number, o: number, y: number) {
  const body = enamel(0x2f4a3c), rib = tone(body, 0.85);
  f.cheek(body, [[o - 0.7, y + 0.15], [o + 0.5, y + 0.15], [o + 0.72, y + 0.7], [o + 0.72, y + 1.15], [o - 0.7, y + 1.4]], s - 0.95, s + 0.95);
  for (const [p, q] of [[-0.98, -0.01], [0.01, 0.98]]) f.cheek(black, [[o - 0.74, y + 1.4], [o + 0.76, y + 1.14], [o + 0.77, y + 1.2], [o - 0.73, y + 1.46]], s + p, s + q);
  if (!f.near) return;
  for (const k of [-1, 1]) {
    f.slab(rib, s + k * 0.95, s + k * 1.1, y + 0.8, y + 0.98, o - 0.62, o + 0.66);
    f.face(black, s + Math.min(k * 0.98, k * 1.07), s + Math.max(k * 0.98, k * 1.07), y + 0.83, y + 0.95, o + 0.67);
    for (const q of [-0.55, 0.35]) f.tube(black, [[s + k * 0.75 - 0.04, y + 0.08, o + q], [s + k * 0.75 + 0.04, y + 0.08, o + q]], 0.08, 8);
  }
  for (const a of [-0.7, 0.7]) f.relief(rib, s + a - 0.03, s + a + 0.03, y + 0.7, y + 1.12, o + 0.72, o + 0.76);
  f.face(white, s - 0.6, s + 0.6, y + 0.76, y + 1.1, o + 0.73);
  f.text('NO PARKING', s, y + 0.93, 1.16, 0.3, o + 0.74, 0xb01828, 0xeeede8);
}

function yard(f: Pen, L: number) {
  const { b, D } = wingAt(f, L), s0 = b - 3.5, s1 = b, o0 = D, o1 = D + 2.75, H = 1.65, t = 0.2;
  const g = f.ground((s0 + s1) / 2, (o0 + o1) / 2), top = g + H;
  f.solid(s0, s1, g - 0.4, top, o0, o1);
  f.solid(s0 - 1.3, s0, g - 0.4, top, o1 - 0.2, o1 - 0.08);
  if (f.col) return;
  const run = (p: number, q: number, u: number, v: number) => {
    f.slab(WALL, p, q, g - 0.4, top, u, v, 1);
    if (!f.far) f.slab(cap, p - 0.03, q + 0.03, top, top + 0.06, u - 0.03, v + 0.03);
  };
  run(s0, s1, o1 - t, o1);
  run(s1 - t, s1, o0, o1 - t);
  if (f.far) return;
  f.slab(concrete, s0 - 0.3, s1 - t, g - 0.4, g + 0.04, o0, o1 - t, 1);
  const gate = f.sub(s0, o0, -Math.PI / 2), span = o1 - t - o0, leaf = enamel(0x6d716f);
  dumpster(gate.sub(span / 2, -2.0), 0, 0, g + 0.04);
  const panel = (p: Pen, u: number, v: number, o: number) => {
    p.slab(leaf, u, v, g + 0.15, top - 0.1, o - 0.03, o + 0.03);
    if (!p.near) return;
    for (const k of [-1, 1]) {
      const face = k > 0 ? p : p.sub(0, 0, Math.PI), [i, j] = k > 0 ? [u, v] : [-v, -u], w = k * o + 0.03;
      for (let x = i + 0.15; x < j - 0.1; x += 0.25) p.relief(tone(leaf, 0.9), x, x + 0.06, g + 0.2, top - 0.15, w, w + 0.015);
    }
  };
  panel(f, s0 - span / 2 + 0.05, s0 - 0.05, o0 + 0.12);
  panel(f, s0 - span / 2, s0 - 0.05, o1 - 0.14);
  for (const u of [0.05, span - 0.02]) gate.cyl(iron, u, 0, g, top + 0.05, 0.05, 0.05, 8);
}

function gear(f: Pen, s: number, o: number, r: number, draw: (k: Frame) => void, turn = 0) {
  if (!f.near) return;
  const v0 = f.m.nv, [x, y, z] = f.p(s, DECK, o), { tx, tz } = f.e;
  draw(f.frame(s, DECK, o, turn));
  turnDeck(f.m, v0, tx, tz);
  f.k.ex.roof?.later.push({ x, y, z, r, draw: (m) => { const v = m.nv; draw(f.frame(s, DECK, o, turn, true, m)); turnDeck(m, v, tx, tz); } });
}

function roof(f: Pen) {
  const deck: Surf = { c: membrane.c, s: SURF.membrane };
  if (!f.near) { if (!f.far) G.rtuFar(f.frame(2.9, DECK, -5.2), 2.4, 1.1, 1.4, 0.37, 0xb4b2a8, 0); return; }
  gear(f, 2.9, -5.2, 1.5, (k) => G.rtu(k, 2.4, 1.1, 1.4, deck, 0, 0.37, 0xb4b2a8));
  gear(f, 2.0, -7.6, 1, (k) => G.condenser(k, 0.9, 0.21), 1);
  gear(f, 3.3, -7.6, 1, (k) => G.condenser(k, 0.9, 0.21), 1);
  gear(f, 7.6, -1.8, 1, (k) => G.hatch(k, deck));
  gear(f, 10.6, -8.6, 1, (k) => G.mushroom(k, 0.38));
  gear(f, 8, -12.5, 1, (k) => G.gooseneck(k, 1.1));
  for (const [s, o] of [[2.5, -12], [12.5, -4], [6, -16.5]]) gear(f, s, o, 0.5, (k) => G.stackVent(k, 0.6));
  G.walkway(f.frame(LADDER + 0.23, DECK, -1.2, 3), 7.4, deck, 0.4);
  G.walkway(f.frame(LADDER + 0.7, DECK, -8.6), 5.2, deck, 0.6);
  G.pipeRun(f.frame(0, DECK, 0), [[1.2, -2.5], [1.2, -4.2], [2.4, -4.2], [2.4, -4.5]], 0xa8934f, 0.03, 0.14, false);
  G.drain(f.frame(6.5, DECK, -14), deck); G.drain(f.frame(11.5, DECK, -11), deck);
}

function dropSideLamp(f: Pen, d: Door) {
  const m = f.m, e = f.e, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8;
  const from = Math.max(0, m.ni - 3 * 20000);
  let n = from;
  for (let i = from; i < m.ni; i += 3) {
    let inside = true;
    for (let k = 0; k < 3 && inside; k++) {
      const v = m.idx[i + k] * 10, dx = m.f[v] - e.a[0], dz = m.f[v + 2] - e.a[1], h = m.f[v + 1] - y, o = dx * e.nx + dz * e.nz;
      inside = Math.abs(dx * e.tx + dz * e.tz - s) < 0.13 && h > -0.03 && h < 0.39 && o > -0.03 && o < 0.28;
    }
    if (!inside) { m.idx[n] = m.idx[i]; m.idx[n + 1] = m.idx[i + 1]; m.idx[n + 2] = m.idx[i + 2]; n += 3; }
  }
  m.ni = n;
}

function softenWalls(m: MeshBuf, first: number) {
  for (let v = first; v < m.nv; v++) if (m.c[v * 4 + 3] === WALL.s && m.f[v * 10 + 9] === 0) m.f[v * 10 + 9] = FINISH.masonry;
}

export function drawCircleK(k: Pass, model: Model) {
  const d = model.detail![0], F = facesOf(d.walls)!, base = model.base, top = DECK + PARAPET;
  const pen = (w: Wall) => new Pen(k, w.e, base);
  const east = pen(F.east), corner = pen(F.corner), north = pen(F.north), notchW = pen(F.notchW), notchN = pen(F.notchN), west = pen(F.west), south = pen(F.south);
  const door = model.doors?.find((o) => o.wall === F.corner);
  const { a: wingA } = wingAt(south, F.south.e.len);

  if (!k.col) softenWalls(k.m, k.first);
  if (!k.col && k.lod < 2) {
    const ring = model.masses[0].poly[0], T = base + top;
    if (k.lod === 1) k.m.paint({ c: cap.c, s: SURF.plain }).sweep(ring, [[0.05, T - 0.15], [0.05, T + 0.02], [-0.3, T + 0.02]]);
    else k.m.paint({ c: cap.c, s: SURF.plain }).sweep(ring, [[0, T - 0.26], [0.075, T - 0.175], [0.075, T - 0.15], [0.06, T - 0.14]]);
    for (const w of d.walls) {
      if (w === F.east || w === F.notchW) continue;
      const f = pen(w), L = w.e.len;
      const runs: XZ[] = w === F.corner && door ? [[0, door.s - door.w / 2 - 0.3], [door.s + door.w / 2 + 0.3, L]] : w === F.south ? [[0, DOOR - 0.56], [DOOR + 0.56, wingA]] : [[0, L]];
      for (const [a, b] of runs) if (b - a > 0.1) {
        f.face(plinth, a, b, -0.6, 0.2, 0.035);
        f.quad(plinth, [[a, 0.2, 0.035], [b, 0.2, 0.035], [b, 0.23, 0], [a, 0.23, 0]], [0, 1, 1]);
        for (const [s, q] of [[a, -1], [b, 1]]) f.side(plinth, s, -0.6, 0.2, 0, 0.035, q);
      }
    }
  }

  boards(notchW, F.notchW.e.len, top);
  wallSign(north, F.north.e.len - 2.2, top);
  wing(south, F.south.e.len, east);
  yard(south, F.south.e.len);
  if (k.lod >= 2) return;

  camera(north, 1.6, 5.0);
  bollard(north, 0.4, 0.7); bollard(north, F.north.e.len - 0.3, 0.7);

  camera(corner, 0.7, 4.9);
  if (door) {
    const y0 = door.ground + door.rise - base, y = y0 + door.h + 0.3, half = door.w / 2 + 0.45;
    if (k.lod === 0 && !k.col && door.kind === 'flush') dropSideLamp(corner, door);
    canopy(corner, door.s - half, door.s + half, y, 1.2, 0.16, cap, paint(0xdcdcd8), lamp);
    if (k.lod === 0 && !k.col && k.ex.lamps.length) k.ex.lamps[0] = corner.p(door.s, y0 + 1.9, 1.5);
    corner.relief(iron, door.s - 0.3, door.s + 0.3, y + 0.5, y + 0.86, 0, 0.03);
    corner.text('59', door.s, y + 0.68, 0.54, 0.32, 0.04, 0xf0f0ec, 0x2c2d2f);
  }

  if (notchN.near) {
    notchN.relief(grey, 0.5, 1.1, 1.0, 1.9, 0, 0.22);
    notchN.relief(tone(grey, 0.92), 0.55, 1.05, 1.05, 1.85, 0.22, 0.235);
    notchN.relief(iron, 0.97, 1.0, 1.38, 1.52, 0.235, 0.26);
    notchN.face(paint(0xe0b020), 0.7, 0.9, 1.6, 1.72, 0.245);
  }
  meters(notchN, 2.1, 1.5, 2);
  conduit(notchN, [[0.8, 1.9], [0.8, 3.0], [2.1, 3.0], [2.1, 1.7]]);

  downspout(west, 1.0, DECK, cap); downspout(west, F.west.e.len - 1.0, DECK, cap);
  louvre(west, 4.6, 4.6, 1.2, 0.8); louvre(west, 10.6, 4.6, 1.2, 0.8);
  hood(west, 13, 1.2);
  conduit(west, [[6.6, 2.14], [6.6, 3.6], [12.5, 3.6], [12.5, 2.2]], 2);
  meters(west, 9.6, 1.5, 3);
  if (west.near) {
    west.relief(grey, 6, 7.3, 0.8, 2.1, 0, 0.3);
    for (const a of [6.05, 6.67]) { west.relief(tone(grey, 0.93), a, a + 0.58, 0.86, 2.04, 0.3, 0.315); west.relief(iron, a + 0.48, a + 0.51, 1.35, 1.5, 0.315, 0.34); }
    west.face(paint(0xc8102e), 6.2, 6.45, 1.7, 1.85, 0.325);
    west.relief(tone(grey, 0.9), 5.98, 7.32, 2.1, 2.14, 0, 0.33);
  }

  const f = south, g = f.ground(DOOR, 0.5);
  serviceDoor(f, DOOR, g);
  canopy(f, DOOR - 0.9, DOOR + 0.9, g + 2.6, 0.95, 0.14, cap, paint(0xdcdcd8));
  camera(f, 7.9, 5.0);
  bollard(f, DOOR - 1.2, 1.1); bollard(f, DOOR + 1.2, 1.1);
  downspout(f, 0.8, DECK, cap);
  louvre(f, 2.4, 4.7, 1.4, 0.9);
  gasMeter(f, 2.3, 1.0);
  roundVent(f, 3.4, 2.6);
  conduit(f, [[DOOR + 0.81, g + 1.38], [DOOR + 0.81, g + 2.6]], 1, 0.015);
  if (f.near) {
    f.relief(iron, DOOR + 0.75, DOOR + 0.87, g + 1.2, g + 1.38, 0, 0.05);
    f.face(grey, DOOR + 0.77, DOOR + 0.85, g + 1.23, g + 1.35, 0.06);
    for (const s of [LADDER, LADDER + 0.46]) {
      f.tube(steel, [[s, 2.6, 0.22], [s, top + 0.7, 0.22], [s, top + 0.9, 0.12], [s, top + 0.95, -0.1], [s, top + 0.9, -0.32], [s, top + 0.7, -0.42], [s, DECK, -0.42]], 0.022, 6);
      for (const y of [3, 4.5, 5.9]) f.beam(steel, [s, y, 0], [s, y, 0.22], 0.035);
    }
    for (let y = 2.8; y < top + 0.3; y += 0.3) f.beam(steel, [LADDER, y, 0.22], [LADDER + 0.46, y, 0.22], 0.025);
    f.slab(steel, LADDER - 0.02, LADDER + 0.48, 2.6, 4.4, 0.25, 0.27);
    f.relief(brass, LADDER + 0.4, LADDER + 0.46, 3.4, 3.48, 0.27, 0.3);
  }
  if (!k.col && k.ex.roof?.ceiling === undefined) roof(f);
}
