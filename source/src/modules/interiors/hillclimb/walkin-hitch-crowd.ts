import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Figure, HeroCrowd, Lively } from '../hero-crowd.ts';
import type { Steps } from '../hero-pace.ts';
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';
import { measured } from '../../indoorlife/hillclimb/walkin-folk-seats.ts';
import { seatLift } from '../int-interiors/stool-seats.ts';
import { lending } from './walkin-hitch-pace.ts';
import { nearSeats } from './walkin-hitch-seats.ts';

interface Floor { l: HeroLevel; all: Figure[] }
type Open = { [K in keyof HeroCrowd]: HeroCrowd[K] } & {
  floors: Map<number, Floor>; last: { x: number; y: number; z: number }; here: number; room: unknown; level: HeroLevel | null; lively: Lively | null; changed: boolean; fresh: boolean;
  of(l: HeroLevel): Floor; choose(f: Floor): void;
};

const none = () => {};

function dresser(C: Open, ctx: Ctx, l: HeroLevel): Lively | null {
  if (C.lively || C.floors.size) return C.lively;
  const { x, y, z } = C.last, { here, room, level, changed, fresh } = C;
  try { lending(C, 'choose', none, () => lending(ctx.services.pedestrians, 'spawnNpc', () => none, () => C.open(l, l, (q) => q === l)())); }
  finally { Object.assign(C.last, { x, y, z }); Object.assign(C, { here, room, level, changed, fresh }); }
  return C.lively;
}

export function* prepareCrowd(ctx: Ctx, crowd: HeroCrowd, spec: HeroSpec, root: THREE.Object3D, here: HeroLevel, seen: (l: HeroLevel) => boolean, first = none): Steps {
  const C = crowd as unknown as Open;
  if (!(C.floors instanceof Map) || typeof C.of !== 'function' || typeof C.choose !== 'function' || !ctx.services.pedestrians?.spawnNpc) return;
  const sits = (l: HeroLevel) => spec.people.some((p) => p.level === l.level && p.anim === 'sit' && !seatLift(p));
  const levels = [here, ...spec.levels.filter((l) => l !== here && seen(l))].filter(sits);
  if (!levels.length) return;
  const L = dresser(C, ctx, levels[0]);
  if (!L?.lift) return;
  yield;
  let done = measured.get(L);
  if (!done) measured.set(L, (done = new Set()));
  for (const l of levels) {
    if (l !== here) first();
    if (done.has(l.level)) continue;
    const f = C.of(l).all.find((o) => o.p.anim === 'sit' && !seatLift(o.p));
    if (!f) continue;
    const part = yield* nearSeats(root, spec.people.filter((p) => p.level === l.level && p.anim === 'sit'));
    yield;
    lending(ctx.services.interiors, 'heroInteriors', [{ id: spec.id, object: part }], () => L.lift!(f));
    done.add(l.level);
    yield;
  }
}
