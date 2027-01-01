import * as THREE from 'three/webgpu';
import { pacingOf, type Pacing } from '../../../core/pipelines.ts';
import { INSTANCE } from '../batch.ts';

export const PATIENCE = 300;
export const UNSEEN = 60;

export interface Drawn { readonly mesh: THREE.InstancedMesh; readonly count: number; add(m: THREE.Matrix4, d: Float32Array): void }
export interface Ridden<P> { model: { lods: readonly P[]; doorTime?: number }; object: THREE.Object3D; trailer?: unknown; flap?: number; leaves?: { active: boolean } | null }

const plainBefore = THREE.Object3D.prototype.onBeforeRender, plainAfter = THREE.Object3D.prototype.onAfterRender;
const blank = new Float32Array(INSTANCE);

const quiet = new WeakMap<THREE.Object3D, number>();
function hush(this: THREE.Object3D) { const m = this as THREE.InstancedMesh; quiet.set(m, m.count); m.count = 0; }
function speak(this: THREE.Object3D) { (this as THREE.InstancedMesh).count = quiet.get(this) ?? 0; }

export class OwnLevel<P, B extends Drawn, V extends Ridden<P>> {
  readonly stats = { held: 0, frames: 0, gaveUp: 0 };
  private sets: ReadonlyMap<P, B[]>;
  private make: (p: P, l: number, bend: boolean) => B[];
  private drawn: (v: V, p: P) => P;
  private find: () => Pacing | undefined;
  private pace: Pacing | undefined;
  private car: V | null = null;
  private parts: P | null = null;
  private l = 0;
  private next: B[] | null = null;
  private kept: B[] | null = null;
  private born = 0;
  private met = 0;
  private asked = false;
  private hushed: THREE.InstancedMesh[] = [];
  private up: V | null = null;

  constructor(renderer: object, sets: ReadonlyMap<P, B[]>, make: (p: P, l: number, bend: boolean) => B[], drawn: (v: V, p: P) => P, find = () => pacingOf(renderer)) {
    this.sets = sets; this.make = make; this.drawn = drawn; this.find = find;
  }

  static through<P, B extends Drawn, V extends Ridden<P>, M extends { lods: readonly P[] }>(chooser: { pick(m: M, l: number): number } | null, make: () => OwnLevel<P, B, V>) {
    if (!chooser) return null;
    const own = make(), pick = chooser.pick;
    chooser.pick = (m, l) => {
      const due = pick.call(chooser, m, l), v = own.up;
      if (!v) return due;
      own.up = null;
      return v.model.lods === m.lods ? own.pick(v, due) : due;
    };
    return own;
  }

  at(v: V) { this.up = v; }

  pick(v: V, l: number): number {
    const pace = (this.pace ??= this.find());
    if (!pace?.pacing) return l;
    const lods = v.model.lods, parts = lods[l];
    this.asked = true;
    if (v !== this.car) { this.car = v; this.parts = null; this.next = null; }
    if (this.parts === parts) { this.l = l; this.next = null; return l; }
    const set = this.make(this.drawn(v, parts), l, !!v.trailer);
    const open = !v.trailer && !v.model.doorTime && (!!v.leaves?.active || (v.flap ?? 0) > 0), ready = this.ready(set, pace);
    if (!open && ready) return this.take(parts, l);
    const cover = this.cover(v, l, pace), ajar = open && cover < 2;
    if (cover < 0 || (ready && !ajar)) return this.take(parts, l);
    const now = pace.frames;
    if (this.next !== set) { this.next = set; this.born = this.met = now; this.stats.held++; }
    if (ajar) this.met = now;
    else for (const b of set) if (pace.waited(b.mesh)) { this.met = now; break; }
    if (now - this.born > PATIENCE || now - this.met > UNSEEN) { this.stats.gaveUp++; return this.take(parts, l); }
    this.parts = lods[cover]; this.l = cover; this.stats.frames++;
    this.kept = ajar ? this.sets.get(this.drawn(v, this.parts)) ?? null : null;
    return cover;
  }

  private take(parts: P, l: number) { this.parts = parts; this.l = l; this.next = null; return l; }

  private ready(set: readonly B[], pace: Pacing) {
    for (const b of set) if (!pace.drew(b.mesh) && (b.mesh.material as THREE.Material).visible !== false) return false;
    return true;
  }

  private cover(v: V, l: number, pace: Pacing) {
    const lods = v.model.lods;
    if (this.parts !== null) return lods[this.l] === this.parts && this.sets.has(this.drawn(v, this.parts)) ? this.l : -1;
    const k = l + 1, set = k < lods.length && lods[k] !== lods[l] ? this.sets.get(this.drawn(v, lods[k])) : undefined;
    return set && this.ready(set, pace) ? k : -1;
  }

  submit() {
    for (const m of this.hushed) { m.onBeforeRender = plainBefore; m.onAfterRender = plainAfter; delete m.userData.noOcclude; }
    this.hushed.length = 0; this.up = null;
    if (!this.asked) { this.car = this.parts = this.next = this.kept = null; return; }
    this.asked = false;
    const v = this.car, pace = this.pace;
    if (!this.next || !v || !pace) return;
    v.object.updateMatrix();
    this.prepare(this.next, v.object.matrix, pace);
    if (this.kept) this.prepare(this.kept, v.object.matrix, pace);
  }

  private prepare(set: readonly B[], at: THREE.Matrix4, pace: Pacing) {
    for (const b of set) {
      if (pace.drew(b.mesh)) continue;
      if (!b.count) {
        b.add(at, blank);
        b.mesh.onBeforeRender = hush; b.mesh.onAfterRender = speak;
      }
      b.mesh.userData.noOcclude = true;
      this.hushed.push(b.mesh);
    }
  }
}
