import type { Crossing, Street } from '../layout.ts';
import { spanOf, type Span } from '../terrainfix/roads/fork-crossings.ts';
import { clamp, hash2 } from '../util.ts';
import { BRICK, characterOf, type Character } from '../realism/roadwear-plan.ts';

export const CROSS_BASE = 32768, CELL = 4, REACH_IN = 1.5, ALONG_REACH = 1.875;
export const RAIL = 1.4;
export const MID_STEPS = 80, MID_LOW = -3;
export const BAR_REACH = 0.375, LINE_REACH = 24;
export const WIDTHS = [2.75, 3.0, 3.25, 3.5];

export const BAR = 0, RUNG = 1, LINE = 2, STOP = 3, LADDER = 4;
export const HALVES: [number, number][] = [[0.3, 1.4], [0.3, 99], [99, 0.15], [99, 0.25], [99, 0.15]];

const near = (a: number, b: number) => Math.abs(a - b) < 0.02;
const pack = (code: number, value: number) => CROSS_BASE + code * CELL + CELL / 2 + clamp(value, -REACH_IN, REACH_IN);

interface CrossingWear { age: number; seed: number; c?: Crossing; span?: Span; x: number; z: number; over: { st: Street; c: Crossing; C: Character }[] }

export function crossingWear(x: number, z: number, C: Character) {
  const i = Math.round(x * 2), j = Math.round(z * 2);
  const street = clamp(C.age * 0.8 + C.use * 0.3 - 0.05, 0, 1), own = hash2(i, j, 71) * 0.65 + hash2(Math.floor(x / 60), Math.floor(z / 60), 73) * 0.35;
  return { age: Math.round(clamp(0.02 + (street - 0.6) * 0.6 + own, 0, 1) * 7), seed: Math.floor(hash2(i, j, 72) * 16) };
}

export function crosswalkPaint(st: Street, C: Character) {
  const ln = st.e.line, ground = clamp(C.kind, 0, BRICK);
  let list: CrossingWear[] | undefined;
  const crossings = () => (list ??= st.cross.filter((c) => c.style !== 'none' && c.style !== 'surface').map((c) => {
    const S = spanOf(c), [x, z] = S ? [(S.a[0] + S.b[0]) / 2, (S.a[1] + S.b[1]) / 2] : ln.at(c.s);
    return { ...crossingWear(x, z, C), c, span: S, x, z, over: S ? S.parts.map((p) => ({ ...p, C: p.st === st ? C : characterOf(p.st) })) : [{ st, c, C }] };
  }));

  return (poly: number[][], mx: number, mz: number, s: number): number[][] | null => {
    if (poly.length !== 4) return null;
    const [A, B, , D] = poly;
    if (A[3] !== B[3] || A[2] !== D[2]) return null;
    let ax = B[0] - A[0], az = B[1] - A[1], bx = D[0] - A[0], bz = D[1] - A[1];
    const wide = Math.hypot(ax, az), long = Math.hypot(bx, bz);
    let kind = near(wide, 0.6) && near(long, 2.8) ? BAR : wide > 0.8 && wide < 2 * LINE_REACH ? (near(long, 0.3) ? LINE : near(long, 0.5) ? STOP : -1) : -1;
    if (kind < 0) return null;
    ax /= wide; az /= wide; bx /= long; bz /= long;

    let W: CrossingWear | undefined, gap = kind === STOP ? 14 : 4;
    for (const q of crossings()) {
      let d = Math.abs(q.c!.s - s);
      if (q.span) { const { a, b } = q.span, l = Math.hypot(b[0] - a[0], b[1] - a[1]); d = Math.abs(((mz - a[1]) * (b[0] - a[0]) - (mx - a[0]) * (b[1] - a[1])) / l); }
      if (d < gap) { gap = d; W = q; }
    }
    if (!W) {
      if (kind !== STOP) return null;
      const [x, z] = ln.at(s);
      W = { ...crossingWear(x, z, C), x, z, over: [] };
    }
    if (W.c?.style === 'ladder') kind = kind === BAR ? RUNG : kind === LINE || kind === LADDER ? LADDER : kind;

    let on = st, K = C, at = s, best = Infinity;
    if (kind !== STOP) for (const p of W.over) {
      const [x, z, dx, dz] = p.st.e.line.at(p.c.s), d = Math.abs((mz - z) * dx - (mx - x) * dz);
      if (d < best && p.st.laneW > 0) { best = d; on = p.st; K = p.C; at = p.c.s; }
    }
    const [cx, cz, dx, dz] = on.e.line.at(at);
    if (az * dx - ax * dz < 0) { ax = -ax; az = -az; }
    if (bx * dx + bz * dz < 0) { bx = -bx; bz = -bz; }

    const mid = ((mz - cz) * dx - (mx - cx) * dz - K.left) / on.laneW;
    const q = Math.round((mid - MID_LOW) * MID_STEPS), inside = q >= 0 && q < 1024;
    const lanes = inside ? Math.min(7, K.count) : 0;
    const shared = K.count > K.lanes.length ? K.lanes.filter((l) => l.d < 0).length : 0;
    let width = 0;
    for (let i = 1; i < WIDTHS.length; i++) if (Math.abs(WIDTHS[i] - on.laneW) < Math.abs(WIDTHS[width] - on.laneW)) width = i;
    const cu = (inside ? q : 0) + 1024 * lanes + 8192 * ground;
    const cv = kind + 8 * W.age + 64 * W.seed + 1024 * width + 4096 * (shared < 4 ? shared : 0);
    const shift = kind === LINE || kind === LADDER ? Math.sign((mx - W.x) * bx + (mz - W.z) * bz) * RAIL : 0;
    const k = REACH_IN / (kind < LINE ? BAR_REACH : LINE_REACH);
    return poly.map((p) => [p[0], p[1], pack(cu, ((p[0] - mx) * ax + (p[1] - mz) * az) * k), pack(cv, ((p[0] - mx) * bx + (p[1] - mz) * bz + shift) * (REACH_IN / ALONG_REACH)), p[4]]);
  };
}
