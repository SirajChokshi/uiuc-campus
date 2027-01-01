
import { EYE, NUM, SHAPES, seeRoom, type RoomRow, type ShapeName } from './room.ts';

type V3 = [number, number, number];
type Out = [number, number, number, number, number];
interface Glass { s: string; glow?: number }

const OCCUPANCY = 0.55;
const ENTRANCE = 1;
const AUTHORED = 0.7;
const DRAWN_SHEET = 1.4;
const SHEET_TILE = 24;
const ROOMS = 4, FLOORS = 6;

function hash(x: number, y: number, s = 0) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  h = Math.imul(h, 2246822519); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

const DOOR_CELL = 14;

const PANE_LIT = [0.187, 0.122, 0.181, 0.114, 0.132, 0.126, 0.126, 0.118, 0.186, 0.166, 0.147, 0.21, 0.166, 0.121, 0.208, 0.208];
const CURTAIN_LIT = [0.157, 0.052, 0.012, 0.125, 0.109, 0.012, 0.045, 0.174];
const SHEET_LIT = [0.146, 0.077, 0.12, 0.062, 0.068, 0.134, 0.082, 0.113, 0.113, 0.061, 0.146, 0.09, 0.083, 0.127, 0.069, 0.139, 0.132, 0.089, 0.106, 0.061, 0.069, 0.146, 0.084, 0.121];

export const FACADE_WIN = [0.28, 0.22, 0.72, 0.8];
export const SPANDREL = 0.16;
export const SHEET_GRID = [ROOMS, FLOORS];

function baked(shape: ShapeName, x: number, y: number, row: RoomRow) {
  const s = SHAPES[shape];
  return seeRoom(NUM, s, x, y, (x - EYE[0]) / EYE[2], (y - EYE[1]) / EYE[2], 0.012, row);
}

function meanOf(shape: ShapeName, row: RoomRow) {
  let day = 0, glow = 0;
  const n = 24;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const r = baked(shape, (i + 0.5) / n, (j + 0.5) / n, row); day += r.day; glow += r.glow; }
  return [day / (n * n), glow / (n * n)];
}

export interface Rooms { shape: ShapeName; first: number; rows: RoomRow[]; gain: number }

function furnish(shape: ShapeName, first: number, lit: number[], shade: number, share: number, salt: number, lobby = 99): Rooms {
  let day = 0;
  const rows = lit.map((l, i): RoomRow => {
    const spread = (k: number) => (i * k + salt * 0.37) % 1;
    const hall = i >= lobby ? 1 : 0, drop = !hall && spread(0.618) < share ? 0.15 + 0.45 * spread(0.755) : 0;
    const row: RoomRow = [1, drop, hash(i, salt, 83), hall];
    const [d, g] = meanOf(shape, row);
    day += d / lit.length;
    row[0] = (l / g) * (shape === 'curtain' ? 1.07 : 1);
    return row;
  });
  return { shape, first, rows, gain: shade / day };
}

const paneRooms = () => furnish('pane', 0, PANE_LIT, 0.86, 0.6, 1, DOOR_CELL);
const curtainRooms = () => furnish('curtain', 32, CURTAIN_LIT, 1.03, 0.5, 3);
const sheetRooms = () => furnish('sheet', 40, SHEET_LIT, 1, 0.4, 4);

export function furnishAll(facade: (i: number, j: number) => number) {
  const bays = Array.from({ length: 16 }, (_, i) => facade(i & 3, i >> 2));
  return {
    pane: (panes ??= paneRooms()),
    facade: furnish('facade', 16, bays.map((b) => (b < 0.4 ? (0.25 + b) * 0.62 : 0)), 1, 0.5, 2),
    curtain: (walls ??= curtainRooms()),
    sheet: (sheets ??= sheetRooms()),
  };
}

let panes: Rooms | null = null, walls: Rooms | null = null, sheets: Rooms | null = null;

export function paneTexel(u: number, v: number, o: Out) {
  const i = Math.min(3, Math.floor(u * 4)), j = Math.min(3, Math.floor(v * 4));
  panes ??= paneRooms();
  const r = baked('pane', Math.min(1, Math.max(0, (u * 4 - i - 0.02) / 0.96)), Math.min(1, Math.max(0, (v * 4 - j - 0.02) / 0.96)), panes.rows[j * 4 + i]);
  o[0] = r.day * panes.gain; o[2] = r.matte * MATTE; o[4] = r.glow;
}

export const MATTE = 0.3;

export function facadeTexel(i: number, j: number, x: number, y: number, rooms: Rooms, o: Out) {
  const [x0, y0, x1, y1] = FACADE_WIN;
  const r = baked('facade', Math.min(1, Math.max(0, (x - x0) / (x1 - x0))), Math.min(1, Math.max(0, (y - y0) / (y1 - y0))), rooms.rows[j * 4 + i]);
  o[0] = r.day * rooms.gain; o[2] = r.matte * MATTE; o[4] = r.glow;
}

export function curtainTexel(u: number, v: number, o: Out) {
  const row = Math.min(3, Math.floor(v * 4)), col = Math.min(1, Math.floor(u * 2));
  walls ??= curtainRooms();
  const r = baked('curtain', u * 2 - col, (v * 4 - row - SPANDREL) / (1 - SPANDREL), walls.rows[row * 2 + col]);
  o[0] = r.day * walls.gain; o[2] = r.matte * MATTE; o[4] = r.glow;
}

export function sheetGlow(u: number, v: number) {
  const f = Math.min(FLOORS - 1, Math.floor(v * FLOORS)), y = v * FLOORS - f;
  const s = (u * ROOMS + (f % 2) * 0.5) % ROOMS, r = Math.floor(s);
  sheets ??= sheetRooms();
  return baked('sheet', s - r, y, sheets.rows[f * ROOMS + r]).glow;
}

export const SHEET_MARK = 2;

export const curtainLight = (lit: number) => lit * 1.4;
export const roomLight = (lit: number) => Math.min(0.2, lit * 0.09);


interface Draw { share: number; lo: V3; hi: V3; nx: number; nz: number; spans: [number, number, number][] }
const draws = new WeakMap<object, Draw>();

export function drawn<T extends Glass>(m: T, share: number): T {
  draws.set(m, { share, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], nx: 0, nz: 0, spans: [] });
  return m;
}

function spot(lo: V3, hi: V3, nx: number, nz: number, seed: number, k: number) {
  const x = (lo[0] + hi[0]) / 2, y = (lo[1] + hi[1]) / 2, z = (lo[2] + hi[2]) / 2;
  const along = Math.floor(x * nz - z * nx + 0.37), up = Math.floor(y + 0.61), deep = Math.floor((x * nx + z * nz) / 6 + 0.5);
  const side = Math.round(Math.atan2(nx, nz) * 2);
  return hash(along, up, (deep * 31 + side * 977 + k * 7919 + (seed & 0xffff)) | 0);
}

const warm = (g: number) => g > 0 && g < 2;

interface Buf { pos: number[]; nor: number[]; uv: number[]; srf: number[] }

export function lightFace(b: Buf, base: number, m: Glass, pane: boolean, seed: number) {
  const end = b.pos.length / 3;
  if (end <= base) return;
  const g = m.glow ?? 0, d = draws.get(m);
  if (!pane && !d && !warm(g)) return;
  const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = base; i < end; i++) for (let c = 0; c < 3; c++) { const v = b.pos[i * 3 + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; }
  let nx = b.nor[base * 3], nz = b.nor[base * 3 + 2];
  const l = Math.hypot(nx, nz) || 1;
  nx /= l; nz /= l;
  const door = !d && warm(g) && g >= ENTRANCE;
  if (pane) {
    const cell = door ? DOOR_CELL + (spot(lo, hi, nx, nz, seed, 2) < 0.5 ? 0 : 1) : Math.floor(spot(lo, hi, nx, nz, seed, 2) * DOOR_CELL);
    for (let i = base; i < end; i++) { b.uv[i * 2] += (cell & 3) / 4; b.uv[i * 2 + 1] += (cell >> 2) / 4; }
  } else {
    const h = hi[1] - lo[1], upright = Math.abs(b.nor[base * 3 + 1]) < 0.3;
    const floor = Math.floor(lo[1] / 2 + 0.5);
    for (let i = base; i < end; i++) {
      const x = b.pos[i * 3], y = b.pos[i * 3 + 1], z = b.pos[i * 3 + 2];
      if (upright) {
        b.uv[i * 2] = (x * nz - z * nx) / SHEET_TILE;
        b.uv[i * 2 + 1] = h > 0.5 && h < 6 ? (floor + (y - lo[1]) / h) / FLOORS : y / SHEET_TILE;
        b.srf[i * 4 + 2] += SHEET_MARK;
      } else { b.uv[i * 2] = x / SHEET_TILE; b.uv[i * 2 + 1] = (z + y) / SHEET_TILE; }
    }
  }
  if (!d) {
    const out = !warm(g) ? g : !pane ? Math.sqrt(g) * 0.9 : door ? g : g * AUTHORED;
    for (let i = base; i < end; i++) b.srf[i * 4 + 3] = out;
    return;
  }
  const L = lo.map((v, c) => Math.min(v, d.lo[c])) as V3, H = hi.map((v, c) => Math.max(v, d.hi[c])) as V3;
  if (d.spans.length && Math.hypot(H[0] - L[0], H[1] - L[1], H[2] - L[2]) > 9) {
    const out = choose(lo, hi, nx, nz, d.share, seed) * (pane ? 1 : DRAWN_SHEET);
    for (let i = base; i < end; i++) b.srf[i * 4 + 3] = out;
    return;
  }
  if (!d.spans.length) { d.nx = nx; d.nz = nz; }
  d.lo = L; d.hi = H; d.spans.push([base, end, pane ? 1 : DRAWN_SHEET]);
  const out = choose(L, H, d.nx, d.nz, d.share, seed);
  for (const [s, e, gain] of d.spans) for (let i = s; i < e; i++) b.srf[i * 4 + 3] = out * gain;
}

function choose(lo: V3, hi: V3, nx: number, nz: number, share: number, seed: number) {
  return spot(lo, hi, nx, nz, seed, 0) < share * (share >= 1 ? 1 : OCCUPANCY) ? 0.5 + 0.7 * spot(lo, hi, nx, nz, seed, 1) : 0;
}

export function fitsPane(w: number, h: number, m: Glass) {
  const g = m.glow ?? 0;
  if (w < 0.05 || h < 0.05) return false;
  if (w <= 5 && h <= 7) return true;
  return w <= 8 && h <= (g >= ENTRANCE && !draws.has(m) ? 10 : 8);
}

export function curtainShift(x: number, y: number, z: number, seed: number): [number, number] {
  const i = Math.floor(x + 0.37), j = Math.floor(z + 0.61) * 131 + Math.floor(y + 0.5);
  return [Math.floor(hash(i, j, seed & 0xffff) * 4), Math.floor(hash(i, j, (seed & 0xffff) + 1) * 4)];
}
