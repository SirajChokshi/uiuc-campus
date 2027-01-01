
import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Figure, Lively } from '../../interiors/hero-crowd.ts';
import type { HeroSpec } from '../../interiors/hero-spec.ts';
import { seatLift } from '../../interiors/int-interiors/stool-seats.ts';

import { nearSeats } from '../../interiors/hillclimb/walkin-hitch-seats.ts';

export const measured = new WeakMap<Lively, Set<number>>();

export function* measureAhead(ctx: Ctx, spec: HeroSpec, root: THREE.Object3D, lively: Lively | null, figures: Figure[]): Generator<void> {
  const I = ctx.services.interiors;
  if (!lively?.lift || !I) return;
  let done = measured.get(lively);
  if (!done) measured.set(lively, (done = new Set()));
  for (const f of figures) {
    const level = f.p.level;
    if (done.has(level) || f.p.anim !== 'sit' || seatLift(f.p)) continue;
    const part = yield* nearSeats(root, spec.people.filter((p) => p.level === level && p.anim === 'sit'));
    yield;
    const own = Object.getOwnPropertyDescriptor(I, 'heroInteriors');
    Object.defineProperty(I, 'heroInteriors', { value: [{ id: spec.id, object: part }], configurable: true });
    try { lively.lift(f); } finally { if (own) Object.defineProperty(I, 'heroInteriors', own); else delete (I as { heroInteriors?: unknown }).heroInteriors; }
    done.add(level);
    yield;
  }
}
