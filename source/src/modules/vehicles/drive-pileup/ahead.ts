
import type { InterleavedBufferAttribute } from 'three';
import { advance, type Steps } from '../dooranim/steps.ts';
import type { Model, Part } from '../model.ts';
import { restoreAhead } from '../packed.ts';
import type { Car } from '../vehicle.ts';
import { layoutOf } from '../wreck/glass/layout.ts';
import { fitOf } from '../wreck/lamps/fit.ts';
import { coarseWheels } from '../wreck/limp/pack.ts';

const NEAR = 50, BUDGET = 0.5, LOOKS = 8;

function* unpack(parts: Part[], glass: boolean | null): Steps {
  for (const p of parts) {
    if (glass !== null && !!p.glass !== glass) continue;
    const b = (p.geo?.attributes.position as InterleavedBufferAttribute | undefined)?.data;
    if (b) yield* restoreAhead(b);
  }
}

function* measure(m: Model, spec: Car['spec'], first: boolean): Steps {
  const fine = m.lods[0], mid = m.lods[1] ?? fine;
  if (first && m.head && m.tail) { yield* unpack(mid, false); fitOf(m); yield; }
  if (m.lods[0] !== fine) return;
  yield* unpack(fine, true);
  layoutOf(m, spec);
  yield;
  if (spec.axles) { yield* unpack(fine, null); coarseWheels(fine); }
}

export class Ahead {
  private eye: { x: number; y: number; z: number };
  private done = new WeakMap<Model, Part[]>();
  private job: Steps | null = null;
  private next = 0;

  constructor(eye: { x: number; y: number; z: number }) { this.eye = eye; }

  frame(cars: readonly Car[]) {
    if (!this.job) {
      for (let i = 0; i < LOOKS && i < cars.length && !this.job; i++) {
        if (this.next >= cars.length) this.next = 0;
        this.look(cars[this.next++]);
      }
      if (!this.job) return;
    }
    if (advance(this.job, BUDGET)) this.job = null;
  }

  private look(v: Car) {
    const m = v.model, e = this.eye, p = v.position;
    if (!m?.lods?.[0] || v.spec.two || v.trailer || v.articulated || v.waiting) return;
    const dx = p.x - e.x, dz = p.z - e.z;
    if (dx * dx + dz * dz > NEAR * NEAR) return;
    const was = this.done.get(m);
    if (was === m.lods[0] || m.stream?.state === 'loading') return;
    this.done.set(m, m.lods[0]);
    this.job = measure(m, v.spec, !was);
  }
}
