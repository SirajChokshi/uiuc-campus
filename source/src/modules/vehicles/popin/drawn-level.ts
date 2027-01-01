import * as THREE from 'three/webgpu';
import type { Pacing } from '../../../core/pipelines.ts';
import { INSTANCE } from '../batch.ts';

export const FORGET = 600;
export const MISSED = 6;
export const SHOWING = 30;

export interface Batch { readonly mesh: THREE.InstancedMesh; readonly count: number; add(m: THREE.Matrix4, d: Float32Array): void }
export interface DrawnRecord<P> {
  l: number;
  parts: P;
  shown: P;
  at: number;
  held: boolean;
  used: boolean;
}

const plainBefore = THREE.Object3D.prototype.onBeforeRender, plainAfter = THREE.Object3D.prototype.onAfterRender;
const blank = new Float32Array(INSTANCE);
const quiet = new WeakMap<THREE.Object3D, number>();
function hush(this: THREE.Object3D) { const m = this as THREE.InstancedMesh; quiet.set(m, m.count); m.count = 0; }
function speak(this: THREE.Object3D) { (this as THREE.InstancedMesh).count = quiet.get(this) ?? 0; }

export const canDraw = (b: Batch, pace: Pacing) => pace.drew(b.mesh) || (b.mesh.material as THREE.Material).visible === false;

export class Readier {
  private hushed: THREE.InstancedMesh[] = [];
  private now = new Map<Batch, THREE.Matrix4>();
  private done = new WeakMap<readonly Batch[], THREE.InstancedMesh[]>();

  ready(set: readonly Batch[], pace: Pacing) {
    const had = this.done.get(set);
    if (had) { this.grown(set, had, pace); return true; }
    for (let i = 0; i < set.length; i++) if (!canDraw(set[i], pace)) return false;
    this.done.set(set, set.map((b) => b.mesh));
    return true;
  }

  private grown(set: readonly Batch[], had: THREE.InstancedMesh[], pace: Pacing) {
    for (let i = 0; i < set.length; i++) {
      const m = set[i].mesh;
      if (m === had[i]) continue;
      pace.pass?.(m); had[i] = m;
    }
  }

  inherit(set: readonly Batch[], from: readonly Batch[], pace: Pacing) {
    if (set === from || set.length !== from.length || !this.ready(from, pace)) return;
    for (let i = 0; i < set.length; i++) if (set[i].mesh.material !== from[i].mesh.material) return;
    for (let i = 0; i < set.length; i++) if (!pace.drew(set[i].mesh)) pace.pass?.(set[i].mesh);
    this.ready(set, pace);
  }

  ask(set: readonly Batch[], at: THREE.Matrix4, pace: Pacing) {
    if (this.ready(set, pace)) return true;
    for (const b of set) if (!canDraw(b, pace) && !this.now.has(b)) this.now.set(b, at);
    return false;
  }

  submit(pace: Pacing) {
    for (const [b, at] of this.now) {
      const m = b.mesh;
      if (canDraw(b, pace) || m.userData.noOcclude || !m.parent) continue;
      if (!b.count) { b.add(at, blank); m.onBeforeRender = hush; m.onAfterRender = speak; }
      m.userData.noOcclude = true;
      this.hushed.push(m);
    }
    this.now.clear();
  }

  clear() {
    for (const m of this.hushed) {
      if (m.onBeforeRender === hush) { m.onBeforeRender = plainBefore; m.onAfterRender = plainAfter; }
      delete m.userData.noOcclude;
    }
    this.hushed.length = 0; this.now.clear();
  }
}

export class DrawnLevels<P> {
  frame = 0;
  readonly readier = new Readier();
  private last = new WeakMap<object, DrawnRecord<P>>();
  private full = new WeakMap<object, number>();

  begin() { this.frame++; this.readier.clear(); }

  of(v: { model: { lods: readonly P[] } }): DrawnRecord<P> | undefined {
    const r = this.last.get(v);
    if (!r) return undefined;
    const lods = v.model.lods;
    if (lods[r.l] !== r.parts) {
      const k = lods.lastIndexOf(r.parts);
      if (k < 0) { this.last.delete(v); return undefined; }
      r.l = k;
    }
    return this.frame - r.at <= FORGET ? r : undefined;
  }

  shows(m: { lods: readonly P[] }) {
    const at = this.full.get(m.lods[0] as object);
    return at !== undefined && this.frame - at <= SHOWING;
  }

  showsOn(v: { model: { lods: readonly P[] } }) {
    const r = this.last.get(v), lods = v.model.lods;
    return !!r && r.l === 0 && r.parts === lods[0] && r.parts !== lods[1] && this.frame - r.at <= SHOWING;
  }

  drawn(v: { model: { lods: readonly P[] } }) {
    const r = this.last.get(v);
    return !!r && this.frame - r.at <= MISSED;
  }

  lowered(v: { model: { lods: readonly P[] } }, shown: P) {
    const r = this.last.get(v);
    if (r && r.l === 0) { r.l = 1; r.parts = v.model.lods[1]; r.shown = shown; r.held = false; }
  }

  beside(v: { model: { lods: readonly P[] } }) {
    const r = this.last.get(v);
    if (r && r.l === 0 && r.parts === v.model.lods[0] && r.parts !== v.model.lods[1]) this.full.set(r.parts as object, this.frame);
  }

  note(v: { model: { lods: readonly P[] } }, l: number, shown: P = v.model.lods[l], held = false) {
    const parts = v.model.lods[l], r = this.last.get(v);
    if (l === 0 && parts !== v.model.lods[1]) this.full.set(parts as object, this.frame);
    if (r) { r.l = l; r.parts = parts; r.shown = shown; r.at = this.frame; r.held = held; }
    else this.last.set(v, { l, parts, shown, at: this.frame, held, used: false });
    return l;
  }
}
