
import { linear, mixHex, type RGB } from '../util.ts';
import { allRooms, CHAIR, CLOTH, HUNG, LEGS, PANEL, PLAIN, ROUND, SOLID, STOCK, STOOL, type Piece, type Room, type Surf } from './shopproc-rooms.ts';

export const BOX = 0, SEATS = 1, FRAME = 2;
export const GROUPS = 4;
export const FINISH_AT = 11, FINISH = 5, GROUP_AT = FINISH_AT + 4 * FINISH, GROUP = 6 + FINISH, COLS = GROUP_AT + GROUPS * GROUP;

const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const avg = (s: Surf): RGB => linear(s.mode === STOCK ? mixHex(s.c, s.alt ?? s.c, 0.5) : s.mode === PANEL ? mixHex(s.c, s.alt ?? s.c, (s.fu ?? 0.5) * 0.3) : s.c);
const modeOf = (s: Surf) => s.mode ?? PLAIN;
const cutOf = (p: Piece) => p.cut ?? SOLID;

type Put = (k: number, ...v: number[]) => void;
function finish(put: Put, at: number, s: Surf) {
  put(at, ...linear(s.c), modeOf(s));
  put(at + 1, ...linear(s.alt ?? s.c), s.glow ?? 0);
  put(at + 2, s.pu ?? 0, s.pv ?? 0, s.fu ?? 0, s.fv ?? 0);
  put(at + 3, s.v0 ?? 0, s.v1 ?? 0, s.vary ?? 0, s.x ?? 0);
  put(at + 4, ...linear(s.wall ?? s.c), s.zone ?? 0);
}

export interface Group {
  kind: number;
  z: number; hd: number; y0: number; y1: number;
  fx: number; ox: number; fw: number; w: number; pitch: number; fill: number; edge: number;
  top: number; m: number[];
  main: Surf; other: RGB;
  weight: number;
}

const zOf = (p: Piece, D: number) => (p.fz ?? 0) * D + (p.oz ?? 0);

function base(p: Piece, D: number): Group {
  return { kind: BOX, z: zOf(p, D), hd: (p.fd ?? 0) * D + p.d, y0: p.y0, y1: p.y1, fx: p.fx ?? 0.5, ox: p.ox ?? 0, fw: p.fw ?? 0, w: p.w ?? 0,
    pitch: p.pitch ?? 0, fill: p.fill ?? 1, edge: p.edge ?? 0, top: 99, m: [0, 0, 0, 0, 0, 0, 0], main: p.s, other: linear(p.s.c), weight: 1 };
}

function solid(g: Group, low: Piece, high?: Piece) {
  g.y0 = 0; g.y1 = (high ?? low).y1; g.main = low.s; g.top = 99; g.m[0] = 1;
  if (high) {
    g.top = high.y0;
    if (modeOf(low.s) !== PLAIN && modeOf(high.s) === PLAIN) g.other = linear(high.s.c);
    else { g.main = high.s; g.other = linear(low.s.c); g.m[0] = 0; }
  } else if (modeOf(low.s) === PLAIN && low.s.x) {
    g.top = low.y1 - low.s.x; g.other = linear(low.s.alt ?? low.s.c); g.m[1] = 1;
  }
  return g;
}

function group(ps: Piece[], D: number): Group {
  const top = ps.find((p) => cutOf(p) === SOLID && p.y1 - p.y0 < 0.1 && p.y0 > 0.5);
  const post = ps.find((p) => (p.w ?? 1) < 0.08 && p.y0 === 0);
  const seats = ps.filter((p) => p !== top && p !== post).sort((a, b) => zOf(a, D) - zOf(b, D));
  if (top && post && seats.length === 2) {
    const g = base(top, D), [a, b] = seats, booth = cutOf(a) === SOLID;
    g.kind = SEATS; g.y0 = 0; g.y1 = Math.max(top.y1, a.y1); g.ox = 0;
    const off = booth ? Math.abs(a.ox ?? 0) : Math.max(Math.abs(a.ox ?? 0), 0.16), dz = (zOf(b, D) - zOf(a, D)) / 2;
    g.hd = booth ? a.d : dz;
    g.w = off + (a.w ?? 0.2);
    g.top = top.y1;
    g.m = [off, booth ? 0 : dz, a.w ?? 0.2, a.y1, booth ? -1 : cutOf(a) === STOOL ? a.y1 - 0.08 : 0.4, top.w ?? 0.4, top.d];
    g.main = { c: a.s.c }; g.other = linear(top.s.c); g.weight = 1.3;
    return g;
  }
  const frame = (p: Piece, slab: number, b0: number, b1: number, bw: number, main: Surf, hung = 0): Group => {
    const g = base(p, D);
    g.kind = FRAME; g.hd = p.d > 0.5 ? p.d : 0; g.y0 = 0; g.y1 = Math.max(slab, b1); g.top = slab;
    g.m = [b0, b1, bw, g.w * 0.9, hung, 0, 0]; g.main = main; g.other = linear(p.s.c);
    return g;
  };
  const legs = ps.find((p) => cutOf(p) === LEGS);
  if (legs) {
    const rest = ps.filter((p) => p !== legs), hung = rest.find((p) => cutOf(p) === HUNG), seat = rest.find((p) => cutOf(p) === CHAIR);
    const low = rest.find((p) => p !== seat && p.y0 < 0.3);
    if (low && low.y1 < 0.3) return frame(legs, legs.y1, -1, low.y1 + 0.04, low.w ?? 0.4, low.s);
    if (low) {
      const g = solid(base(low, D), low, rest.find((p) => p !== low));
      g.other = g.other.map((v) => v * 1.5) as RGB;
      return g;
    }
    const up = hung ?? rest.find((p) => p !== seat);
    if (!up) return frame(legs, legs.y1, 99, 0, 0, legs.s);
    const g = frame(legs, legs.y1, hung ? up.y0 : Math.min(up.y0, legs.y1), up.y1, up.w ?? 0.3, up.s, hung ? 1 : 0);
    if (seat) { g.m[5] = seat.w ?? 0.25; g.m[6] = seat.y1; }
    return g;
  }
  const p = ps[0], w = p.w ?? 0.25;
  if (cutOf(p) === CHAIR) return { ...frame(p, p.y1 / 2, p.y1 / 2 + 0.02, p.y1, w * 0.92, p.s), weight: 0.8 };
  if (cutOf(p) === STOOL) return { ...frame(p, p.y1, 99, 0, 0, p.s), weight: 0.8 };
  return solid(base(p, D), p);
}

export function groupsOf(R: Room): Group[] {
  const D = R.depth, sets = new Map<number, Piece[]>();
  R.pieces.forEach((p, i) => {
    if (p.cut === ROUND || p.y1 > 10) return;
    const k = p.g ?? 100 + i;
    sets.set(k, [...(sets.get(k) ?? []), p]);
  });
  const all = [...sets.values()], flat = all.filter((s) => s.length === 1).map((s) => s[0]);
  const used = new Set<Piece>(), out: Group[] = [];
  for (const low of flat) {
    if (!low.fw || low.y0 > 0 || used.has(low)) continue;
    used.add(low);
    const near = flat.filter((p) => !used.has(p) && Math.abs(zOf(p, D) - zOf(low, D)) < 0.3);
    const high = near.find((p) => p.fw && p.y0 >= low.y1 - 0.01);
    if (high) used.add(high);
    const g = solid(base(low, D), low, high);
    const beside = near.find((p) => p.fw && p.y0 === 0);
    if (beside) {
      used.add(beside);
      const a = Math.min(g.fx - g.fw, (beside.fx ?? 0.5) - beside.fw!), b = Math.max(g.fx + g.fw, (beside.fx ?? 0.5) + beside.fw!);
      g.fx = (a + b) / 2; g.fw = (b - a) / 2;
    }
    g.weight = 1.2;
    out.push(g);
    const items = near.find((p) => p.pitch && p.y0 >= low.y1 - 0.01);
    if (items) { used.add(items); out.push({ ...base(items, D), weight: 0.7 }); }
    for (const p of near) if (!p.pitch && !p.fw) used.add(p);
  }
  for (const s of all) if (!used.has(s[0])) {
    const g = group(s, D);
    if (s[0].fd && s[0].pitch) g.weight = 2;
    out.push(g);
  }
  const rank = (g: Group) => g.weight * (1.6 - g.z / D);
  return out.sort((a, b) => rank(b) - rank(a)).slice(0, GROUPS).sort((a, b) => a.z - a.hd - (b.z - b.hd));
}

export function roomTable(rooms = allRooms()) {
  const out = new Float32Array(COLS * 4 * rooms.length);
  rooms.forEach((R, i) => {
    const put: Put = (k, ...v) => out.set(v, (i * COLS + k) * 4);
    const side = R.side ?? R.back, backLow = R.backLow ?? R.back, sideLow = R.sideLow ?? (R.side ? R.side : backLow);
    [R.back, backLow, side, sideLow].forEach((s, j) => finish(put, FINISH_AT + j * FINISH, s));
    const gs = groupsOf(R);
    gs.forEach((g, j) => {
      const at = GROUP_AT + j * GROUP;
      put(at, g.z - g.hd, g.z + g.hd, g.y0, g.y1);
      put(at + 1, g.fx, g.ox, g.fw, g.w);
      put(at + 2, 1 / (g.pitch || 8000), g.kind, g.pitch ? g.edge + 0.3 : -1e4, g.pitch ? g.fill : 2);
      put(at + 3, g.top, g.m[0], g.m[1], g.m[2]);
      put(at + 4, g.m[3], g.m[4], g.m[5], g.m[6]);
      put(at + 5, ...g.other, 0);
      finish(put, at + 6, g.main);
    });
    const a = avg(R.back), b = linear(R.floor), c = avg(side);
    const mean = [0, 1, 2].map((k) => a[k] * 0.45 + b[k] * 0.25 + c[k] * 0.3);
    const even = (0.3 / Math.max(0.05, lum(mean as RGB))) ** 0.65;
    put(0, R.depth, R.lamps * even, (R.day ?? 1) * even, R.gloss ?? 0.3);
    put(1, ...b, R.tile ?? 0.6);
    put(2, ...linear(R.ceil), R.plank ?? 0);
    put(3, ...linear(R.lamp), R.door || R.back.pv === 0.09 ? 1 : 0);
    put(4, ...R.lights);
    put(5, gs.length, R.pool ?? 0.5, R.split ?? 0, R.side ? R.sideSplit ?? 0 : R.split ?? 0);
    put(6, ...mean, R.grid ?? 0);
    put(10, ...a.map((v, k) => (v + c[k]) / 2), 0);
    const lamp = R.pieces.find((p) => p.cut === ROUND);
    put(7, lamp ? zOf(lamp, R.depth) : 0, lamp?.pitch ?? 1, lamp?.y0 ?? 99, lamp?.w ?? 0.1);
    put(8, ...linear(lamp?.s.c ?? '#000000'), lamp?.fx ?? 0.5);
    const shade = [0, 1, 2, 3].map((j) => (gs[j] && gs[j].y0 === 0 && !(gs[j].kind === BOX && gs[j].hd > 1) ? gs[j].z : -99));
    put(9, ...shade);
  });
  return out;
}
