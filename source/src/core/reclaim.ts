import { keptForReturn } from './hillclimb/walkin-street-keep.ts';
import type * as THREE from 'three/webgpu';
import { heldForReturn } from './seamless/leave-ahead.ts';

type Any = any;

const EVERY = 0.5, GRACE = 5, PARKED = 30;
const SLICE = 2;

const expected = new WeakSet<object>();
export function expect(root: object): () => void { expected.add(root); return () => { expected.delete(root); }; }

export class Reclaim {
  readonly stats = { released: 0, waiting: 0, returned: 0 };
  private r: Any;
  private scene: THREE.Object3D;
  private all: Set<Any> | null = null;
  private clock = 0;
  private due = 0;
  private freed = -1;
  private gone = new WeakSet<object>();
  private parked = new WeakSet<object>();

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Object3D) {
    const r: Any = (this.r = renderer), objects = r._objects;
    this.scene = scene;
    if (objects?._renderObjects instanceof Set && r._geometries) this.all = objects._renderObjects;
  }

  tick(dt: number) { this.clock += dt; }

  sweep() {
    if (!this.all) return;
    const freed = this.r._attributes?.disposeVersion ?? 0;
    if (this.clock < this.due && freed === this.freed) return;
    this.due = this.release(SLICE, 1) ? this.clock : this.clock + EVERY;
    this.freed = freed;
  }

  flush() { if (this.all) this.release(Infinity, 0); }

  private attached(o: THREE.Object3D) {
    let n = o;
    while (n.parent !== null) n = n.parent;
    return n === this.scene || expected.has(n);
  }

  private release(budget: number, patience: number) {
    const t = performance.now(), geometries = this.r._geometries;
    let waiting = 0, more = false;
    const bg = this.r._background, sky = bg?.has?.(this.scene) ? bg.get(this.scene).backgroundMesh : null;
    for (const ro of this.all!) {
      if (ro.scene !== this.scene || ro.bundle || ro.object === sky) continue;
      if (ro.known !== true) {
        ro.known = true;
        if (this.gone.delete(ro.object)) { this.parked.add(ro.object); this.stats.returned++; }
      }
      if (this.attached(ro.object)) { ro.left = undefined; continue; }
      ro.left ??= this.clock;
      const dropped = ro._bindings != null && !geometries.has(ro.geometry);
      const wait = dropped ? 0 : patience * (this.parked.has(ro.object) ? PARKED : GRACE);
      if (this.clock - ro.left < wait) { waiting++; continue; }
      if (!dropped && patience && (heldForReturn(ro) || keptForReturn(ro))) { ro.left = this.clock; waiting++; continue; }
      if (more || (more = performance.now() - t > budget)) { waiting++; continue; }
      ro.dispose();
      this.gone.add(ro.object);
      this.stats.released++;
    }
    this.stats.waiting = waiting;
    return more;
  }
}
