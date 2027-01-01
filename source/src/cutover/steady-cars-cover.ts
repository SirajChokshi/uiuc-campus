
import * as THREE from 'three/webgpu';
import type { Pacing } from '../core/pipelines.ts';
import { INSTANCE } from '../modules/vehicles/batch.ts';
import { DrawnLevels, MISSED, type DrawnRecord } from '../modules/vehicles/popin/drawn-level.ts';
import type { Drawn } from '../modules/vehicles/popin/gaps-own.ts';

export const PATIENCE = 240;
export const UNSEEN = 40;

export interface Body<P> { model: { lods: readonly P[] }; object: THREE.Object3D; trailer?: unknown }
export interface CoverHost<P, B, V> {
  sets: ReadonlyMap<P, B[]>;
  make(p: P, l: number, bend: boolean): B[];
  drawn(v: V, p: P): P;
  pace(): Pacing | undefined;
  levels?: DrawnLevels<P>;
  here?(p: P): boolean;
}

const plainBefore = THREE.Object3D.prototype.onBeforeRender, plainAfter = THREE.Object3D.prototype.onAfterRender;
const blank = new Float32Array(INSTANCE);
const quiet = new WeakMap<THREE.Object3D, number>();
function hush(this: THREE.Object3D) { const m = this as THREE.InstancedMesh; quiet.set(m, m.count); m.count = 0; }
function speak(this: THREE.Object3D) { (this as THREE.InstancedMesh).count = quiet.get(this) ?? 0; }

interface Wait { born: number; met: number; asked: number; over: boolean }

export class Cover<P, B extends Drawn, V extends Body<P>> {
  readonly stats = { held: 0, frames: 0, gaveUp: 0 };
  private host: CoverHost<P, B, V>;
  private levels: DrawnLevels<P>;
  private waits = new WeakMap<B[], Wait>();
  private done = new WeakMap<B[], THREE.InstancedMesh[]>();
  private next = new Map<B[], V>();
  private used = new Set<B[]>();
  private hushed: THREE.InstancedMesh[] = [];
  private pace: Pacing | undefined;

  constructor(host: CoverHost<P, B, V>) { this.host = host; this.levels = host.levels ?? new DrawnLevels<P>(); }

  begin() {
    if (!this.host.levels) this.levels.begin();
    this.pace = this.host.pace();
    for (const m of this.hushed) if (m.onBeforeRender === hush) { m.onBeforeRender = plainBefore; m.onAfterRender = plainAfter; delete m.userData.noOcclude; }
    this.hushed.length = 0;
    this.next.clear(); this.used.clear();
  }

  pick(v: V, l: number) {
    const pace = this.pace, lods = v.model.lods, parts = lods[l];
    if (!pace?.pacing) return l;
    const was = this.levels.of(v);
    const shown = this.host.drawn(v, parts), had = this.host.sets.get(shown);
    if (had && this.done.has(had) && this.ready(had, pace)) { this.used.add(had); return this.drew(v, l, was); }
    const set = had ?? this.host.make(shown, l, !!v.trailer);
    if (shown !== parts) this.inherit(set, parts, pace);
    if (was && was.parts === parts) { this.used.add(set); return this.drew(v, l, was); }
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

  note(v: V, l: number) { this.drew(v, l, this.levels.of(v)); }

  private drew(v: V, l: number, _was: DrawnRecord<P> | undefined, held = false) {
    return this.levels.note(v, l, this.host.drawn(v, v.model.lods[l]), held);
  }

  private inherit(set: B[], parts: P, pace: Pacing) {
    const from = this.host.sets.get(parts);
    if (from && this.ready(from, pace)) this.levels.readier.inherit(set, from, pace);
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

  private cover(v: V, l: number, was: DrawnRecord<P> | undefined, pace: Pacing) {
    const lods = v.model.lods, parts = lods[l];
    const can = (k: number) => {
      if (lods[k] === parts || this.host.here?.(lods[k]) === false) return false;
      const shown = this.host.drawn(v, lods[k]), set = this.host.sets.get(shown) ?? (shown !== lods[k] && this.host.sets.has(lods[k]) ? this.host.make(shown, k, !!v.trailer) : undefined);
      if (!set) return false;
      if (shown !== lods[k]) this.inherit(set, lods[k], pace);
      if (!this.ready(set, pace)) return false;
      this.used.add(set);
      return true;
    };
    if (was && (was.l > l || this.levels.frame - was.at <= MISSED) && can(was.l)) return was.l;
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
