
import * as THREE from 'three/webgpu';
import type { Pacing } from '../core/pipelines.ts';
import { INSTANCE } from '../modules/vehicles/batch.ts';
import type { Drawn } from '../modules/vehicles/popin/gaps-own.ts';

export const PATIENCE = 240;
export const UNSEEN = 40;

export interface Body<P> { model: { lods: readonly P[] }; object: THREE.Object3D; trailer?: unknown }
export interface CoverHost<P, B, V> {
  sets: ReadonlyMap<P, B[]>;
  make(p: P, l: number, bend: boolean): B[];
  drawn(v: V, p: P): P;
  pace(): Pacing | undefined;
}

const plainBefore = THREE.Object3D.prototype.onBeforeRender, plainAfter = THREE.Object3D.prototype.onAfterRender;
const blank = new Float32Array(INSTANCE);
const quiet = new WeakMap<THREE.Object3D, number>();
function hush(this: THREE.Object3D) { const m = this as THREE.InstancedMesh; quiet.set(m, m.count); m.count = 0; }
function speak(this: THREE.Object3D) { (this as THREE.InstancedMesh).count = quiet.get(this) ?? 0; }

interface Last<P> { l: number; parts: P; at: number; held: boolean }
interface Wait { born: number; met: number; asked: number; over: boolean }

export class Cover<P, B extends Drawn, V extends Body<P>> {
  readonly stats = { held: 0, frames: 0, gaveUp: 0 };
  private host: CoverHost<P, B, V>;
  private last = new WeakMap<V, Last<P>>();
  private waits = new WeakMap<B[], Wait>();
  private done = new WeakMap<B[], THREE.InstancedMesh[]>();
  private next = new Map<B[], V>();
  private used = new Set<B[]>();
  private hushed: THREE.InstancedMesh[] = [];
  private frame = 0;
  private pace: Pacing | undefined;

  constructor(host: CoverHost<P, B, V>) { this.host = host; }

  begin() {
    this.frame++;
    this.pace = this.host.pace();
    for (const m of this.hushed) if (m.onBeforeRender === hush) { m.onBeforeRender = plainBefore; m.onAfterRender = plainAfter; delete m.userData.noOcclude; }
    this.hushed.length = 0;
    this.next.clear(); this.used.clear();
  }

  pick(v: V, l: number) {
    const pace = this.pace, lods = v.model.lods, parts = lods[l];
    if (!pace?.pacing) return l;
    const was = this.last.get(v);
    const shown = this.host.drawn(v, parts), had = this.host.sets.get(shown);
    if (had && this.done.has(had) && this.ready(had, pace)) { this.used.add(had); return this.drew(v, l, was); }
    if (was && was.parts === parts && was.at === this.frame - 1) return this.drew(v, l, was);
    const set = had ?? this.host.make(shown, l, !!v.trailer);
    if (this.ready(set, pace)) { this.used.add(set); return this.drew(v, l, was); }
    const cover = this.cover(v, l, was, pace);
    if (cover < 0) return this.drew(v, l, was);
    const now = pace.frames;
    let w = this.waits.get(set);
    if (!w) this.waits.set(set, (w = { born: now, met: now, asked: now, over: false }));
    if (w.over) return this.drew(v, l, was);
    if (w.asked !== now || w.born === now) {
      if (now - w.asked > 5) w.born = w.met = now;
      w.asked = now;
      for (const b of set) if (pace.waited(b.mesh)) { w.met = now; break; }
      if (now - w.born > PATIENCE || now - w.met > UNSEEN) { w.over = true; this.stats.gaveUp++; return this.drew(v, l, was); }
    }
    if (!was?.held) this.stats.held++;
    this.stats.frames++;
    if (!this.next.has(set)) this.next.set(set, v);
    return this.drew(v, cover, was, true);
  }

  note(v: V, l: number) { this.drew(v, l, this.last.get(v)); }

  private drew(v: V, l: number, was: Last<P> | undefined, held = false) {
    const parts = v.model.lods[l];
    if (was) { was.l = l; was.parts = parts; was.at = this.frame; was.held = held; } else this.last.set(v, { l, parts, at: this.frame, held });
    return l;
  }

  private ready(set: B[], pace: Pacing) {
    const had = this.done.get(set);
    if (had) { this.grown(set, had, pace); return true; }
    for (const b of set) if (!pace.drew(b.mesh) && (b.mesh.material as THREE.Material).visible !== false) return false;
    this.done.set(set, set.map((b) => b.mesh));
    return true;
  }

  private grown(set: B[], had: THREE.InstancedMesh[], pace: Pacing) {
    for (let i = 0; i < set.length; i++) {
      const m = set[i].mesh;
      if (m === had[i]) continue;
      pace.pass(m); had[i] = m;
    }
  }

  private cover(v: V, l: number, was: Last<P> | undefined, pace: Pacing) {
    const lods = v.model.lods, parts = lods[l];
    const can = (k: number) => {
      if (lods[k] === parts) return false;
      const set = this.host.sets.get(this.host.drawn(v, lods[k]));
      if (!set || !this.ready(set, pace)) return false;
      this.used.add(set);
      return true;
    };
    if (was && was.at === this.frame - 1 && lods[was.l] === was.parts && can(was.l)) return was.l;
    for (let k = l + 1; k < lods.length; k++) if (can(k)) return k;
    if (l === 2 && can(1)) return 1;
    return -1;
  }

  submit() {
    const pace = this.pace;
    if (!pace) return;
    for (const set of this.used) { const had = this.done.get(set); if (had) this.grown(set, had, pace); }
    this.used.clear();
    for (const [set, v] of this.next) {
      v.object.updateMatrix();
      for (const b of set) {
        const m = b.mesh;
        if (b.count || m.userData.noOcclude || pace.drew(m)) continue;
        b.add(v.object.matrix, blank);
        m.onBeforeRender = hush; m.onAfterRender = speak;
        m.userData.noOcclude = true;
        this.hushed.push(m);
      }
    }
    this.next.clear();
  }
}
