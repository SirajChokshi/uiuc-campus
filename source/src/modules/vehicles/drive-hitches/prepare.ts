
import type { InterleavedBufferAttribute } from 'three';
import { advance, type Steps } from '../dooranim/steps.ts';
import type { Model, Part } from '../model.ts';
import { restoreAhead } from '../packed.ts';
import type { Car } from '../vehicle.ts';
import { buildOf } from '../wreck/dents/book.ts';
import { heavyAhead } from '../wreck/dents/heavy.ts';
import { glazingAhead } from '../wreck/glass/heavy-layout.ts';
import { isHeavy } from '../wreck/kinds.ts';
import { fitOf } from '../wreck/lamps/fit.ts';
import { panelsOf } from '../wreck/lamps/signage.ts';
import { wiringOf } from '../wreck/lamps/wiring.ts';
import type { Stage } from '../wreck/state.ts';
import { siftAhead } from './split.ts';

const NEAR = 60, BUDGET = 0.6, LOOKS = 12;

function* unpack(parts: Part[] | undefined, glass: boolean): Steps {
  for (const p of parts ?? []) {
    const b = !!p.glass === glass && (p.geo?.attributes.position as InterleavedBufferAttribute | undefined)?.data;
    if (b) yield* restoreAhead(b);
  }
}

const known = new WeakSet<Model>();

function* prepare(v: Car, m: Model): Steps {
  const spec = v.spec, kind = v.kind, fine = m.lods[0], mid = m.lods[1];
  if (!known.has(m)) {
    yield* heavyAhead(spec, buildOf(spec), kind, m);
    yield;
    if (m.head && m.tail) {
      yield* unpack(mid ?? fine, false);
      fitOf(m);
      yield;
      const hl = spec.l / 2;
      wiringOf(m, hl, spec.w / 2, [spec.w * 0.36, 0.9, -hl], [spec.w * 0.36, 0.9, hl]);
    }
    if (m.sign?.geo) panelsOf(m.sign.geo);
    known.add(m);
    yield;
  }
  if (m.lods[0] !== fine) return;
  yield* unpack(fine, true);
  yield* glazingAhead(m, spec);
  yield;
  if (m.lods[0] !== fine) return;
  const l = fine !== mid ? 0 : 1;
  if (m.lods[l]) yield* siftAhead(m.lods[l], l ? 0.36 : 0.28);
}

export class Prepare {
  private eye: { x: number; z: number };
  private done = new WeakMap<Model, Part[]>();
  private job: Steps | null = null;
  private of: Part[] | null = null;
  private next = 0;

  constructor(stage: Stage) { this.eye = stage.ctx.camera.position; }

  frame(cars: readonly Car[]) {
    if (!this.job) {
      for (let i = 0; i < LOOKS && i < cars.length && !this.job; i++) {
        if (this.next >= cars.length) this.next = 0;
        this.look(cars[this.next++]);
      }
      if (!this.job) return;
    }
    if (advance(this.job, BUDGET)) { this.job = null; this.of = null; }
  }

  release(parts: Part[]) { if (this.of === parts) { this.job = null; this.of = null; } }

  private look(v: Car) {
    const m = v.model, p = v.position;
    if (!m?.lods?.[0] || !v.spec) return;
    const dx = p.x - this.eye.x, dz = p.z - this.eye.z;
    if (dx * dx + dz * dz > NEAR * NEAR) return;
    if (this.done.get(m) === m.lods[0] || v.waiting || v.trailer || v.articulated || m.stream?.state === 'loading' || !isHeavy(v)) return;
    this.done.set(m, (this.of = m.lods[0]));
    this.job = prepare(v, m);
  }
}
