

import * as THREE from 'three/webgpu';
import type { Pacing } from '../../../core/pipelines.ts';
import { INSTANCE } from '../batch.ts';
import { isVertices } from '../hillclimb/mem-veh-pack.ts';

type Any = any;
export interface Kin { readonly mesh: THREE.InstancedMesh; readonly count: number; add(m: THREE.Matrix4, d: Float32Array): void }

export const PATIENCE = 120;
const FEW = 4;

const plainBefore = THREE.Object3D.prototype.onBeforeRender, plainAfter = THREE.Object3D.prototype.onAfterRender;
const blank = new Float32Array(INSTANCE);
const quiet = new WeakMap<THREE.Object3D, number>();
function hush(this: THREE.Object3D) { const m = this as THREE.InstancedMesh; quiet.set(m, m.count); m.count = 0; }
function speak(this: THREE.Object3D) { (this as THREE.InstancedMesh).count = quiet.get(this) ?? 0; }

const layouts = new WeakMap<THREE.BufferGeometry, string>();
export function layoutOf(g: THREE.BufferGeometry) {
  let k = layouts.get(g);
  if (k === undefined) {
    k = g.index ? 'i' : 'n';
    for (const name of Object.keys(g.attributes).sort()) {
      const a: Any = g.attributes[name], b = a.isInterleavedBufferAttribute ? a.data : null;
      const narrow = !!b && isVertices(b);
      k += `|${name},${a.itemSize},${a.normalized ? 1 : 0},${b ? `${b.stride}:${a.offset}` : '-'},${narrow ? 'v' : a.array.constructor.name}`;
    }
    if (Object.keys(g.morphAttributes).length) k += `|m${g.id}`;
    layouts.set(g, k);
  }
  return k;
}

export function familyOf(m: THREE.Material): object {
  const x = m as Any;
  return x._ldKind !== undefined && x.colorNode ? x.colorNode : m;
}

interface Kind { ready: boolean; seen: THREE.Object3D[] }
interface Wait { b: Kin; at: THREE.Matrix4; since: number }

export class Kinship {
  readonly stats = { inherited: 0, readied: 0, forced: 0 };
  private find: () => Pacing | undefined;
  private kinds = new WeakMap<object, Map<string, Kind>>();
  private done = new WeakSet<THREE.Object3D>();
  private waits = new Map<Kin, Wait>();
  private hushed: { m: THREE.InstancedMesh; exempt: unknown }[] = [];

  constructor(find: () => Pacing | undefined) { this.find = find; }

  private get pace() { const p = this.find(); return p?.pacing ? p : undefined; }

  private kind(m: THREE.InstancedMesh): Kind {
    const mat = m.material as THREE.Material, f = familyOf(mat);
    let by = this.kinds.get(f);
    if (!by) this.kinds.set(f, (by = new Map()));
    const key = `${mat.type}${mat.side}${+mat.transparent}${+mat.depthWrite}${+(mat.alphaTest > 0)}${layoutOf(m.geometry)}`;
    let k = by.get(key);
    if (!k) by.set(key, (k = { ready: false, seen: [] }));
    return k;
  }

  private knows(k: Kind, pace: Pacing) {
    if (k.ready) return true;
    for (const m of k.seen) if (pace.drew(m)) { this.learn(k); return true; }
    return false;
  }

  private learn(k: Kind) { if (!k.ready) { k.ready = true; k.seen.length = 0; } }

  body(set: readonly Kin[]) {
    const pace = this.pace;
    for (const { mesh } of set) {
      const k = this.kind(mesh);
      if (k.ready || (pace && this.knows(k, pace))) continue;
      if (pace && pace.drew(mesh)) { this.learn(k); continue; }
      if (k.seen.length >= FEW) k.seen.shift();
      k.seen.push(mesh);
    }
  }

  adopt(b: Kin) {
    const m = b.mesh;
    if (this.done.has(m)) return true;
    const pace = this.pace;
    if (!pace || (m.material as THREE.Material).visible === false) return true;
    const k = this.kind(m);
    if (pace.drew(m)) this.learn(k);
    else if (this.knows(k, pace)) { pace.pass(m); this.stats.inherited++; }
    else {
      if (!k.seen.includes(m)) { if (k.seen.length >= FEW) k.seen.shift(); k.seen.push(m); }
      return false;
    }
    this.done.add(m);
    return true;
  }

  ready(set: readonly Kin[], from?: readonly Kin[]) {
    let i = 0;
    while (i < set.length && this.done.has(set[i].mesh)) i++;
    if (i === set.length) return true;
    const pace = this.pace;
    if (!pace) return true;
    if (from) for (const { mesh } of from) if (pace.drew(mesh)) this.learn(this.kind(mesh));
    let all = true;
    for (; i < set.length; i++) all = this.adopt(set[i]) && all;
    return all;
  }

  prepare(set: readonly Kin[], at: THREE.Matrix4, from?: readonly Kin[]) {
    if (this.ready(set, from)) return true;
    const pace = this.pace!;
    for (const b of set) if (!this.waits.has(b) && !this.adopt(b)) { this.waits.set(b, { b, at: at.clone(), since: pace.frames }); this.stats.readied++; }
    return false;
  }

  now(set: readonly Kin[], at: THREE.Matrix4, from?: readonly Kin[]) {
    if (this.prepare(set, at, from)) return true;
    const pace = this.pace!;
    let all = true;
    for (const b of set) {
      const w = this.waits.get(b);
      if (!w) continue;
      if (pace.frames - w.since > PATIENCE) { pace.pass(b.mesh); this.waits.delete(b); this.stats.forced++; }
      else all = false;
    }
    return all;
  }

  known(b: Kin) { const pace = this.pace; return !pace || this.knows(this.kind(b.mesh), pace); }

  begin() {
    for (const { m, exempt } of this.hushed) {
      if (m.onBeforeRender !== hush) continue;
      m.onBeforeRender = plainBefore; m.onAfterRender = plainAfter;
      if (exempt === undefined) delete m.userData.noOcclude; else m.userData.noOcclude = exempt;
    }
    this.hushed.length = 0;
  }

  submit() {
    if (!this.waits.size) return;
    const pace = this.pace;
    if (!pace) { this.waits.clear(); return; }
    for (const w of this.waits.values()) {
      const { b } = w, m = b.mesh;
      if (!m.parent || this.adopt(b) || pace.frames - w.since > PATIENCE * 4) {
        this.waits.delete(b);
        continue;
      }
      if (b.count) continue;
      b.add(w.at, blank);
      this.hushed.push({ m, exempt: m.userData.noOcclude });
      m.onBeforeRender = hush; m.onAfterRender = speak; m.userData.noOcclude = true;
    }
  }
}
