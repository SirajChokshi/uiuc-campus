
import type { XZ } from '../../../core/data.ts';
import type { DriveHall } from '../gameplay/garage-halls.ts';

export const COURT = 15;
const OFF_WALL = 0.35;

type Rect = number[];
interface Plan { lanes: Rect[]; stalls: { o: number; s: number; fo: number; fs: number }[]; posts: XZ[]; lamps: XZ[]; turn: boolean; court?: Rect }

export function roomyPlan(h: DriveHall, w: number, stall: { w: number; l: number }, aisle: number): Plan {
  const { o0, o1, s0, s1 } = h, half = Math.max(aisle, w) / 2, pitch = aisle + 2 * stall.l;
  const none: Plan = { lanes: [], stalls: [], posts: [], lamps: [], turn: false };
  if (o1 - o0 < COURT + 4 || s1 - s0 < COURT) return none;

  const main = Math.min(s1 - half, Math.max(s0 + half, 0));
  const way: Rect = [o0, o1, Math.max(s0, Math.min(main, 0) - half), Math.min(s1, Math.max(main, 0) + half)];
  const roomy = s1 - main > main - s0 ? 1 : -1;
  let c0 = Math.min(s1 - COURT, Math.max(s0, roomy > 0 ? main - half : main + half - COURT)), c1 = c0 + COURT;
  if (c0 - s0 < 3) c0 = s0;
  if (s1 - c1 < 3) c1 = s1;
  const court: Rect = [o1 - COURT, o1, c0, c1];

  const lay = (turn: boolean): Plan => {
    const P = (u: number, v: number): XZ => (turn ? [v, u] : [u, v]);
    const [u0, u1, v0, v1] = turn ? [s0, s1, o0, o1] : [o0, o1, s0, s1];
    const A = aisle / 2, lanes: Rect[] = [way, court], mids: number[] = [];
    const lane = (a: number, b: number, c: number, d: number) => lanes.push(turn ? [c, d, a, b] : [a, b, c, d]);
    const fits = (c: number) => c - v0 - OFF_WALL >= A + stall.l && v1 - c - OFF_WALL >= A + stall.l;
    if (turn) {
      const n = Math.max(1, Math.floor((v1 - v0 + 0.5) / pitch));
      for (let i = 0; i < n; i++) mids.push(v0 + ((v1 - v0) * (i + 0.5)) / n);
    } else {
      mids.push(main);
      for (const dir of [-1, 1]) for (let c = main + dir * pitch; fits(c); c += dir * pitch) mids.push(c);
      mids.sort((a, b) => a - b);
      if (mids.length > 1) for (const [a, b] of [[u0, u0 + aisle], [u1 - aisle, u1]]) lane(a, b, mids[0] - A, mids[mids.length - 1] + A);
    }
    for (const c of mids) lane(u0, u1, c - A, c + A);
    const clear = (u: number, v: number, hu: number, hv: number) => {
      const [o, s] = P(u, v), [ho, hs] = P(hu, hv);
      return !lanes.some((l) => o + ho > l[0] && o - ho < l[1] && s + hs > l[2] && s - hs < l[3]);
    };
    const plan: Plan = { lanes, stalls: [], posts: [], lamps: [], turn, court };
    const count = Math.floor((u1 - u0 - 0.6) / stall.w), start = (u0 + u1) / 2 - (count * stall.w) / 2;
    mids.forEach((c, i) => {
      for (const dir of [-1, 1]) {
        const next = mids[i + dir], v = c + dir * (A + stall.l / 2);
        if (next === undefined && (dir < 0 ? c - v0 : v1 - c) - A - OFF_WALL < stall.l) continue;
        const [fo, fs] = P(0, dir);
        for (let k = 0; k < count; k++) {
          const u = start + (k + 0.5) * stall.w;
          if (!clear(u, v, stall.w / 2 + 0.1, stall.l / 2 - 0.05)) continue;
          const [o, s] = P(u, v);
          plan.stalls.push({ o, s, fo, fs });
        }
        if (next !== undefined && dir > 0) for (let k = 3; k < count - 1; k += 3) {
          const u = start + k * stall.w, sp = (c + next) / 2;
          if (clear(u, sp, 1.5, 1.5)) plan.posts.push(P(u, sp));
        }
      }
      for (let u = u0 + 3; u < u1 - 1.5; u += 6.5) plan.lamps.push(P(u, c));
    });
    const lamp = (o: number, s: number) => { if (plan.lamps.every((l) => Math.hypot(l[0] - o, l[1] - s) > 4)) plan.lamps.push([o, s]); };
    for (let o = o0 + 3; o < o1 - 1.5; o += 6.5) lamp(o, main);
    for (let s = c0 + 3.5; s < c1 - 2; s += 7) for (const o of [o1 - COURT + 4, o1 - 4]) lamp(o, s);
    return plan;
  };
  const straight = lay(false), across = lay(true);
  return across.stalls.length > straight.stalls.length * 1.3 ? across : straight;
}
