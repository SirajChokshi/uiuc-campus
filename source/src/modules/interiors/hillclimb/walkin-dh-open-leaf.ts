import { LEVEL, SILL } from './walkin-dh.ts';
import { floorUnder, headKept, riseAt, spanOf, surface, type Rise } from './walkin-dh-open.ts';

interface Leaf { s0: number; s1: number; side: number }
export interface Hung { a: number; half: number; y0: number; y1: number; kind: 'swing' | 'slide'; leaves: readonly Leaf[] }

export interface Seat { dy: number; k: number;   only: number;   inn: number[]; out: number[] }

const CATCH = 0.04;
const TURN = (88 * Math.PI) / 180, ROOMY = (65 * Math.PI) / 180;

export const floorAt = (R: Rise, a: number) => (R.risers.length ? floorUnder(R, a) : R.in);

export function clearTurn(F: Hung, foot: number, side: number, at: (s: number, a: number) => number): number[] {
  return F.leaves.map((L) => {
    const w = L.s1 - L.s0, h = L.side < 0 ? L.s0 : L.s1, dir = -L.side;
    for (let th = 0.1; th < TURN + 0.1 - 1e-6; th += 0.1) {
      const q = Math.min(th, TURN);
      const c = Math.cos(q), n = Math.sin(q);
      for (const u of [0.35, 0.65, 0.97]) {
        const d = F.half + n * w * u;
        if (d < F.half + 0.08) continue;
        if (at(h + dir * c * w * u, F.a + side * d) > foot + CATCH) return Math.max(0, th - 0.1);
      }
    }
    return TURN;
  });
}

export function seatLeaves(F: Hung, R: Rise, head?: number, ground?: (s: number, a: number) => number, free?: { inn: readonly number[]; out: readonly number[] }): Seat | null {
  const was = Math.min(F.y0, 0), floor = floorAt(R, F.a);

  if (R.taken !== undefined) return null;
  const S = R.risers.length && Math.abs(floor - R.in) > SILL ? spanOf(R, was, F.y1, floor, head) : null;
  const dy = S ? S.y0 - was : 0, k = S ? (S.y1 - S.y0) / (F.y1 - was) : 1;
  const foot = was + dy;
  if (R.risers.length ? Math.abs(R.in - R.out) <= SILL + 1e-6 : R.out - foot <= SILL) return null;
  const at = (_s: number, a: number) => (R.risers.length ? surface(R, a) : a > F.a ? (ground ? ground(_s, a) : R.out) : R.in);
  const none = F.leaves.map(() => TURN);
  const inn = F.kind === 'swing' ? clearTurn(F, foot, -1, at) : none, out = F.kind === 'swing' ? clearTurn(F, foot, 1, at) : none;
  const i = Math.min(...inn), o = Math.min(...out);
  if (!dy && i >= TURN && o >= TURN) return null;
  const wi = Math.min(i, ...(free?.inn ?? [])), wo = Math.min(o, ...(free?.out ?? []));
  const only = o < i && o < ROOMY && wi > o ? -1 : i < o && i < ROOMY && wo > i ? 1 : 0;
  return { dy, k, only, inn, out };
}

export function seatAt(d: Parameters<typeof riseAt>[0], F: Hung & { f: { x: number; y: number; z: number; nx: number; nz: number } }, head?: number, ground?: (x: number, z: number, y: number) => number | undefined, free?: { inn: readonly number[]; out: readonly number[] }, lifted?: number): Seat | null {
  const f = F.f, R = riseAt(d, f);
  if (!R) return null;
  if (lifted !== undefined) R.lifted = lifted;
  let g: ((s: number, a: number) => number) | undefined;
  if (ground && !R.risers.length && R.out > LEVEL) {
    const mid = (F.leaves[0].s0 + F.leaves[F.leaves.length - 1].s1) / 2, row: number[] = [];
    for (let i = 0; i < 6; i++) { const a = F.a + 0.3 + i * 0.2, y = ground(f.x + f.nx * a - f.nz * mid, f.z + f.nz * a + f.nx * mid, f.y + R.out); row.push(y === undefined ? R.out : Math.min(y - f.y, R.out + 0.3)); }
    g = (_s, a) => row[Math.max(0, Math.min(5, Math.round((a - F.a - 0.3) / 0.2)))];
  }
  const top = headKept(R) ?? head;
  return seatLeaves(F, R, top === undefined ? undefined : top - f.y, g, free);
}

export function landingUnder(d: Parameters<typeof riseAt>[0], F: Hung & { f: { x: number; y: number; z: number; nx: number; nz: number } }): number {
  const R = riseAt(d, F.f);
  if (!R?.risers.length || R.taken !== undefined) return NaN;
  const y = floorUnder(R, F.a);
  return y - R.in > SILL ? y : NaN;
}
