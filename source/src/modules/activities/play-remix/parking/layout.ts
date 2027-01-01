import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { VehicleKind } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { flip, type Aisle, type Bay, type Pose } from '../../packs/roadtrips/lot.ts';
import { local, type Rng } from '../../packs/roadtrips/routes.ts';
import type { Box } from '../../packs/roadtrips/rules.ts';
import type { SpotSpec } from './drills.ts';

export type Free = (at: XZ, yaw: number, w: number, l: number) => boolean;
export interface Neighbour extends Pose { kind: VehicleKind; box: Box; odd?: boolean;   faces?: number }
export interface Spot extends Bay {
  spec: SpotSpec; round: number; id: number;
    inward: number;
  hood: Neighbour[];
    clutter: XZ[];
    watcher?: XZ;
}
export interface Layout { start: Pose; stand: Pose[]; spots: Spot[]; aisle: { a: Pose; length: number; reach: number } }

export const SIZE: Partial<Record<VehicleKind, Box>> = { sedan: { w: 1.92, l: 4.95 }, hatchback: { w: 1.86, l: 4.7 }, suv: { w: 2.0, l: 5.1 }, pickup: { w: 2.08, l: 6.35 }, sports: { w: 2.08, l: 5.0 } };
const FILL: VehicleKind[] = ['sedan', 'hatchback', 'sedan', 'suv'];

const STAND = 12;

export const standBy = (a: Aisle): Pose => ({ at: local(a.origin, a.yaw, STAND - 2), yaw: a.yaw });

const halfAcross = (b: Box, turn: number) => (b.w * Math.abs(Math.cos(turn)) + b.l * Math.abs(Math.sin(turn))) / 2;

export function layDrill(aisle: Aisle, rounds: { specs: SpotSpec[]; car: Box }[], rng: Rng, free: Free, queue = 0): Layout {
  const spots: (Spot & { reach: number })[] = [], legs = [aisle, flip(aisle)];
  const start: Pose = { at: local(aisle.origin, aisle.yaw, 1), yaw: aisle.yaw };
  const stand: Pose[] = [];
  const taken: { at: XZ; r: number }[] = [];
  if (queue) {
    const mid = STAND;
    for (const k of [1, -1]) {
      const row = aisle.rows.get(k)!.filter((q) => Math.abs(q.u - mid) < 16).sort((a, b) => a.u - b.u);
      const got: Pose[] = [];
      for (const { st } of row) {
        const at = local(st.at, st.yaw, -0.6);
        if (got.some((g) => dist(g.at, at) < 4.5) || !free(at, st.yaw, 2.4, 5.2)) continue;
        got.push({ at, yaw: wrapAngle(st.yaw + Math.PI) });
        if (got.length === queue) break;
      }
      if (got.length === queue) { stand.push(...got); break; }
    }
    for (const g of stand) taken.push({ at: g.at, r: 4.5 });
  }
  const clear = (p: XZ, r: number) => spots.every((q) => dist(q.at, p) > r + q.reach) && taken.every((q) => dist(q.at, p) > r + q.r);
  const fill = (): VehicleKind => FILL[Math.floor(rng() * FILL.length)];

  const square = (A: Aisle, at: number, k: number, spec: SpotSpec, car: Box): (Spot & { reach: number }) | null => {
    for (const { u, st } of A.rows.get(k)!.filter((q) => Math.abs(q.u - at) < 3).sort((m, n) => Math.abs(m.u - at) - Math.abs(n.u - at))) {
      const c = local(st.at, st.yaw, -0.5 - Math.max(0, car.l - 4.6) / 2);
      if (!clear(c, 5.6) || !free(c, st.yaw, car.w + 0.8, car.l + 0.3)) continue;
      const oddSide = rng() < 0.5 ? 1 : -1, hood: Neighbour[] = [];
      for (const j of [-1, 1]) {
        const odd = spec.quirk !== 'plain' && j === oddSide;
        const kind: VehicleKind = odd ? (spec.quirk === 'hog' ? 'pickup' : spec.quirk === 'classic' ? 'sports' : 'sedan') : fill(), box = SIZE[kind]!;
        const turn = odd && spec.quirk === 'crooked' ? j * 0.2 : 0;
        const across = car.w / 2 + spec.room + halfAcross(box, turn);
        const deep = odd && spec.quirk === 'hog' ? -0.9 : 0.8;
        const p = local(c, st.yaw, deep, j * across), yaw = wrapAngle(st.yaw + turn);
        if (free(p, yaw, box.w, box.l)) hood.push({ at: p, yaw, kind, box, odd, faces: -j });
      }
      if (!hood.length || (spec.tier !== 'easy' && hood.length < 2)) continue;
      const cones: XZ[] = spec.quirk === 'clutter' ? [] : [-1, 1].map((j) => local(c, st.yaw, car.l / 2 + 0.9, j * 1.2));
      const clutter: XZ[] = spec.quirk === 'clutter' ? [local(c, st.yaw, car.l / 2 + 1.0, 0), local(c, st.yaw, -car.l / 2 - 0.2, oddSide * (car.w / 2 + spec.room - 0.45))] : [];
      const o = hood.find((h) => h.odd);
      const watcher = o && (spec.quirk === 'classic' || spec.quirk === 'clutter') ? local(o.at, st.yaw, o.box.l / 2 + 1.0, 0) : undefined;
      return {
        spec, round: 0, id: 0, inward: st.yaw, hood, clutter, watcher, move: spec.move, at: c, yaw: spec.move === 'back' ? wrapAngle(st.yaw + Math.PI) : st.yaw,
        w: car.w + Math.min(1.1, spec.room), l: car.l + 0.9, reach: car.w / 2 + spec.room + 1.6, side: k, u,
        gate: { at: local(A.origin, A.yaw, u + (spec.move === 'back' ? 6.5 : -8), -k * 1.2), yaw: A.yaw }, cars: hood, cones,
      };
    }
    return null;
  };
  const curb = (A: Aisle, at: number, k: number, spec: SpotSpec, car: Box): (Spot & { reach: number }) | null => {
    const row = A.rows.get(k)!;
    if (![0, 6, -6].every((d) => row.some((q) => Math.abs(q.u - at - d) < 3.5))) return null;
    const c = local(A.origin, A.yaw, at, k * (A.half + 1.4)), gap = car.l + spec.room;
    if (!clear(c, 8) || !free(c, A.yaw, 3.2, gap + 10)) return null;
    const hood: Neighbour[] = [-1, 1].map((j) => ({ at: local(c, A.yaw, j * (gap / 2 + 2.5)), yaw: A.yaw, kind: 'sedan', box: SIZE.sedan! }));
    return { spec, round: 0, id: 0, inward: A.yaw, hood, clutter: [], move: 'parallel', at: c, yaw: A.yaw, w: car.w + 0.8, l: car.l + 1.8, reach: 7, side: k, u: at,
      gate: { at: local(A.origin, A.yaw, at + 6.5, k * Math.max(0, A.half - 1.7)), yaw: A.yaw }, cars: hood,
      cones: [-3, 0, 3].map((f) => local(c, A.yaw, f, k * (car.w / 2 + 1.2))) };
  };
  const n = rounds.length;
  rounds.forEach(({ specs, car }, r) => {
    const home = queue ? Math.min(aisle.length - 8, STAND + [18, 28, 38, 24][r % 4]) : 14 + ((aisle.length - 26) * r) / Math.max(1, n - 1);
    let side = rng() < 0.5 ? 1 : -1;
    for (const spec of specs) {
      const make = spec.move === 'parallel' ? curb : square;
      const [lo, hi] = spec.move === 'parallel' ? [10, aisle.length - 11] : spec.move === 'back' ? [5, aisle.length - 9] : [10, aisle.length - 4];
      let got: ReturnType<typeof square> = null;
      for (let d = 0; d < aisle.length && !got; d += 1.4) for (const s of d ? [1, -1] : [1]) {
        const u = home + s * d;
        if (u < 0 || u > aisle.length) continue;
        const from = queue ? STAND : 0, order = u >= from ? [0, 1] : [1, 0];
        for (const leg of order) {
          const at = leg ? aisle.length - u : u;
          if (at < lo || at > hi) continue;
          for (const k of [side, -side]) if ((got = make(legs[leg], at, leg ? -k : k, spec, car))) { side = -k; break; }
          if (got) break;
        }
        if (got) break;
      }
      if (got) { got.round = r; got.id = spots.length; spots.push(got); }
    }
  });
  return { start, stand, spots, aisle: { a: { at: aisle.origin, yaw: aisle.yaw }, length: aisle.length, reach: aisle.half + 6.5 } };
}
