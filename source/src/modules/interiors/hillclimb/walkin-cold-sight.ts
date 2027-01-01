
import type * as THREE from 'three/webgpu';
import { ModelOccluders } from '../../../core/hillclimb/frame/frvis-occluders.ts';
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import type { Beside, Occlusion } from '../../../core/occlusion.ts';

type Any = any;

export class Through implements Beside {
  readonly revision = 0;
  private O: Any;
  private b: readonly number[];
  private shows: (o: THREE.Object3D) => boolean;
  private hides0: Occlusion['hidesAt'];
  private own: boolean;
  private on = false;
  private gathering = false; private spared = false;

  constructor(O: Occlusion, b: readonly number[], shows: (o: THREE.Object3D) => boolean) {
    this.O = O; this.b = b; this.shows = shows;
    this.hides0 = O.hidesAt; this.own = Object.hasOwn(O, 'hidesAt');
  }

  private within(A: ArrayLike<number>, o: number) {
    const b = this.b;
    return A[o + 3] > b[0] && A[o] < b[3] && A[o + 5] > b[2] && A[o + 2] < b[5] && A[o + 4] > b[1] && A[o + 1] < b[4] && A[o + 3] - A[o] < 200;
  }

  private test = (A: Float64Array | Float32Array, o: number, hint: number) => {
    if (this.on && (this.spared || !this.gathering) && this.within(A, o)) return false;
    return this.hides0.call(this.O, A, o, hint);
  };

  aim() { return this.on && !!this.O.active; }
  hides() { return false; }
  judge(o: THREE.Object3D) { this.spared = this.shows(o); return -1; }

  set(want: boolean) {
    const O = this.O;
    if (want === this.on) return;
    this.on = want;
    if (want) {
      O.hidesAt = this.test;
      if (!O.beside) { O.beside = this; O.hold?.(null); }
    } else {
      if (O.hidesAt === this.test) { if (this.own) O.hidesAt = this.hides0; else delete O.hidesAt; }
      if (O.beside === this) { O.beside = null; O.hold?.(null); }
    }
  }

  gather<T>(run: () => T): T {
    if (!this.on || this.O.beside !== this) return run();
    this.gathering = true; this.spared = false;
    try { return run(); } finally { this.gathering = this.spared = false; }
  }
}

export class KeptWalls {
  private hooks = new Hooks();
  private P: { update(off?: boolean): void };
  constructor(P: { update(off?: boolean): void } = ModelOccluders.prototype) { this.P = P; }
  keep(on: boolean) {
    if (on === this.hooks.on) return;
    if (on) { const was = this.P.update; this.hooks.put(this.P, 'update', function (this: unknown) { was.call(this, false); }); }
    else this.hooks.off();
  }
}
