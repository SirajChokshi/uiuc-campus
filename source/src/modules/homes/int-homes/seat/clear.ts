import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import type { Estate } from '../../estate.ts';
import type { P3 } from '../../meta.ts';
import { entryOf, fixtureOf, gap, shownModel, type Fixture } from '../play/fixture.ts';
import type { StageSpot } from '../play/stage.ts';

const SOFT = /sofa|couch|loveseat|settee|sectional|armchair|arm_chair|club|lounge|recliner/i;
const STEP = 0.05;
const SIDE = 0.7, FORWARD = 0.25, BACK = 0.1, LAP = 0.3;
const THROW = 0.08, DIP = 0.08;
const TOLERATED = 0.04;
const HIPS = 0.05, PERCH = 0.2;
const HIGH = 0.58;

const BESIDE = 0.5;
const LEAN = 0.1;

export interface Clear { target: P3; covered: number; was: number; ahead: number }

export function readSeat(f: Pick<Fixture, 'patch' | 'h'>, yaw: number) {
  const [fx, fz] = yawForward(yaw), at = (a: number, s: number) => f.patch.top(fx * a - fz * s, fz * a + fx * s, f.h - 0.25, f.h + 0.6);
  const levels: number[] = [];
  for (let a = -0.05; a <= 0.31; a += STEP) for (let s = -0.2; s <= 0.21; s += STEP) {
    const y = at(a, s);
    if (y !== null && Math.abs(y - f.h) < 0.1) levels.push(y);
  }
  const cushion = levels.length >= 6 ? levels.sort((p, q) => p - q)[levels.length >> 1] : f.h;
  const memo = new Map<number, number | null>();
  const read = (i: number, j: number) => {
    const k = i * 100 + j;
    let y = memo.get(k);
    if (y === undefined) memo.set(k, (y = at(i * STEP, j * STEP)));
    return y;
  };
  const raised = (y: number | null) => y !== null && y > cushion + THROW;
  const rests = (y: number | null) => y !== null && y >= cushion - DIP;
  return {
    cushion,
    covered(i: number, j: number) {
      let n = 0, all = 0;
      for (let a = HIPS / STEP - 1; a <= LAP / STEP; a++) for (let s = -3; s <= 3; s++) { all++; if (raised(read(i + a, j + s))) n++; }
      return n / all;
    },
    holds(i: number, j: number) {
      for (let a = 0; a <= PERCH / STEP; a++) for (let s = -4; s <= 4; s++) {
        const y = read(i + a, j + s);
        if (!rests(y) || (Math.abs(s) > 3 && raised(y))) return false;
      }
      for (let a = -3; a <= 0; a++) for (const s of [-5, -4, 4, 5]) {
        const y = read(i + a, j + s);
        if (!rests(y) || (Math.abs(j + s) > 4 && raised(y) && raised(read(i + 2, j + s)))) return false;
      }
      return true;
    },
  };
}

const known = new WeakMap<object, WeakMap<object, Clear | null>>();
const moved = new WeakMap<object, Clear>();

export const seatedAt = (sp: { target: P3 }) => moved.get(sp)?.target ?? sp.target;
export const leanBack = (sp: object) => Math.min(LEAN, Math.max(0, moved.get(sp)?.ahead ?? 0));

export function clearSeat(e: Estate, sp: StageSpot, others: readonly P3[] = [], busy: readonly XZ[] = []): Clear | null {
  const model = shownModel(e);
  if (!model) return null;
  let seen = known.get(model);
  if (!seen) known.set(model, (seen = new WeakMap()));
  let found = seen.get(sp);
  if (found === undefined) {
    const item = entryOf(e, sp)?.item;
    if (typeof item !== 'string' || !SOFT.test(item)) return null;
    const f = fixtureOf(e, sp);
    if (!f.patch.count) return null;
    found = find(f, sp, others);
    seen.set(sp, found);
  }
  const crowds = (x: number, z: number) => busy.some((b) => {
    const d = Math.hypot(b[0] - sp.target[0] - x, b[1] - sp.target[2] - z);
    return d < BESIDE && d < Math.hypot(b[0] - sp.target[0], b[1] - sp.target[2]);
  });
  const seat = found && crowds(found.target[0] - sp.target[0], found.target[2] - sp.target[2]) ? find(fixtureOf(e, sp), sp, others, crowds) : found;
  if (seat) moved.set(sp, seat); else moved.delete(sp);
  return seat;
}

function find(f: Fixture, sp: StageSpot, others: readonly P3[], crowds?: (x: number, z: number) => boolean): Clear | null {
  if (f.h > HIGH) return null;
  const yaw = sp.yaw ?? 0, [fx, fz] = yawForward(yaw), seat = readSeat(f, yaw), was = seat.covered(0, 0);
  if (was <= TOLERATED) return null;
  const near = others.filter((o) => o !== sp.target && Math.abs(o[1] - sp.target[1]) < 0.5).map((o) => [o[0] - sp.target[0], o[2] - sp.target[2]]);
  let best: Clear | null = null, top = was - TOLERATED;
  for (let i = -BACK / STEP; i <= FORWARD / STEP; i++) for (let j = -SIDE / STEP; j <= SIDE / STEP; j++) {
    const a = i * STEP, s = j * STEP, x = fx * a - fz * s, z = fz * a + fx * s;
    if ((f.box && gap(f.box, x, z) > 0) || crowds?.(x, z)) continue;
    if (near.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 0.35 && Math.hypot(ox - x, oz - z) < Math.hypot(ox, oz))) continue;
    const covered = seat.covered(i, j), cost = covered + Math.hypot(a * 1.5, s) * 0.2;
    if (cost >= top || !seat.holds(i, j)) continue;
    top = cost;
    best = { target: [sp.target[0] + x, sp.target[1], sp.target[2] + z], covered, was, ahead: a };
  }
  return best;
}
