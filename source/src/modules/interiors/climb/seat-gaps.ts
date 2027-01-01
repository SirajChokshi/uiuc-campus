import { gi, gj, under, type Space } from './seat-colliders.js';
import { ROW_ROOM, tooNarrow } from './seat-walk.js';

const REACH = 0.45, LOW = 0.43, HIGH = 1.5;

export interface Gap { x: number; z: number; ux: number; uz: number; width: number }

const nearest = (S: Space, x: number, z: number, ux: number, uz: number, y: number) => {
  let t = Infinity;
  for (const w of S.W.across(x, z, x + ux * REACH, z + uz * REACH, y + LOW, y + HIGH)) if (w.t < t) t = w.t;
  return t * REACH;
};

export function gapAt(S: Space, owner: (i: number, j: number, y: number) => unknown, x: number, z: number, y: number): Gap | null {
  let best: Gap | null = null, nx = 0, nz = 0;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 8, ux = Math.cos(a), uz = Math.sin(a);
    const l = nearest(S, x, z, ux, uz, y), r = nearest(S, x, z, -ux, -uz, y);
    if (!Number.isFinite(l) || !Number.isFinite(r) || l + r > ROW_ROOM || (best && l + r >= best.width)) continue;
    const seat = (s: number, d: number) => !!owner(gi(x + ux * s * (d + 0.12)), gj(z + uz * s * (d + 0.12)), y + 0.8);
    if (!seat(1, l) && !seat(-1, r)) continue;
    nx = ux; nz = uz;
    best = { x: x + (ux * (l - r)) / 2, z: z + (uz * (l - r)) / 2, ux: -uz, uz: ux, width: l + r };
  }
  if (!best) return null;
  const a0 = Math.atan2(nz, nx);
  for (const d of [-0.2, -0.1, 0.1, 0.2]) {
    const ux = Math.cos(a0 + d), uz = Math.sin(a0 + d), l = nearest(S, x, z, ux, uz, y), r = nearest(S, x, z, -ux, -uz, y);
    if (l + r < best.width) best = { x: x + (ux * (l - r)) / 2, z: z + (uz * (l - r)) / 2, ux: -uz, uz: ux, width: l + r };
  }
  return best;
}

const gapFloor = (S: Space, x: number, z: number, y: number) => under(S, x, z, y + 0.42, 0.85);

const CELL = 0.1, FAR = 20, STEP = 0.42, CLIMB = 1.3;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const STEPS = [1, 2, 3].flatMap((d) => DIRS.map(([a, b]) => [a, b, d]));
const keyOf = (i: number, j: number, y: number) => `${i},${j},${Math.round(y * 3)}`;

export function roomy(S: Space, x: number, z: number, y: number) {
  for (let k = 0; k < 8; k++) if (nearest(S, x, z, Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4), y) < 0.4) return false;
  return true;
}

export interface Way { path: [number, number, number][]; over: boolean }

export function wayOut(S: Space, owner: (i: number, j: number, y: number) => { y: number } | undefined, x: number, y: number, z: number, open: (x: number, y: number, z: number) => boolean): Way | null {
  const find = (over: boolean): Way | null => {
    const todo = [{ i: 0, j: 0, y, from: -1, over: false }], seen = new Set([keyOf(0, 0, y)]);
    for (let n = 0; n < todo.length && n < 6000; n++) {
      const q = todo[n], qx = x + q.i * CELL, qz = z + q.j * CELL;
      if (n && !q.over && roomy(S, qx, qz, q.y) && open(qx, q.y, qz)) {
        const path: [number, number, number][] = [];
        let crossed = false;
        for (let k = n; k >= 0; k = todo[k].from) { path.push([x + todo[k].i * CELL, todo[k].y, z + todo[k].j * CELL]); crossed ||= todo[k].over; }
        return { path: path.reverse(), over: crossed };
      }
      for (const [a0, b0, d] of STEPS) {
        if (d > 1 && !over) continue;
        const i = q.i + a0 * d, j = q.j + b0 * d;
        if (Math.hypot(i, j) * CELL > FAR) continue;
        const u = x + i * CELL, v = z + j * CELL, seat = owner(gi(u), gj(v), q.y + 0.8) ?? owner(gi(u), gj(v), q.y + 0.4) ?? owner(gi(u), gj(v), q.y);
        let h: number | null;
        if (d > 1 && !seat === !q.over) continue;
        if (seat) {
          if (!over || seat.y - q.y > CLIMB) continue;
          h = seat.y;
          if (S.walled(qx, qz, u, v, Math.max(h, q.y))) continue;
        } else {
          h = q.over ? under(S, u, v, q.y + STEP, CLIMB + STEP) : gapFloor(S, u, v, q.y);
          if (h === null || S.walled(qx, qz, u, v, Math.max(h, q.y)) || S.W.across(qx, qz, u, v, Math.max(h, q.y) + LOW, Math.max(h, q.y) + HIGH).length) continue;
          if (S.column(u, v).some(([t]) => t > h! + STEP && t < h! + 1.6)) continue;
          let ok = true;
          for (let k = 0; k < 8 && ok; k++) {
            const c = Math.cos((k * Math.PI) / 8), s = Math.sin((k * Math.PI) / 8), l = nearest(S, u, v, c, s, h), r = nearest(S, u, v, -c, -s, h);
            if (l < 0.12 || tooNarrow(l + r)) ok = false;
          }
          if (!ok) continue;
        }
        const k = keyOf(i, j, h);
        if (seen.has(k)) continue;
        seen.add(k);
        todo.push({ i, j, y: h, from: n, over: !!seat });
      }
    }
    return null;
  };
  return find(false) ?? find(true);
}

export function intoGap(S: Space, owner: (i: number, j: number, y: number) => unknown, x: number, y: number, z: number) {
  if (!owner(gi(x), gj(z), y) && !owner(gi(x), gj(z), y - 0.5)) return null;
  for (let r = 0.1; r <= 1; r += 0.05) {
    let best: { x: number; z: number } | null = null;
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8, ux = Math.cos(a), uz = Math.sin(a), u = x + ux * r, v = z + uz * r;
      if (owner(gi(u), gj(v), y) || owner(gi(u), gj(v), y - 0.5)) continue;
      const f = under(S, u, v, y, 1.6);
      if (f === null || S.walled(x, z, u, v, y)) continue;
      const g = gapAt(S, owner, u, v, f);
      if (!g) return null;
      if (!best && !tooNarrow(g.width)) best = { x: ux, z: uz };
    }
    if (best) return best;
  }
  return null;
}
