
import type * as THREE from 'three/webgpu';
import type { Fades } from '../../../core/popfade.ts';
import { keepCasting, setSlice, type Owned, type Slice } from '../scene.ts';
import { noticedMesh, standIn } from './fade-common.ts';

interface Spot { m: { id: string }; group: THREE.Object3D; base: Slice }
interface Leaving { mesh: THREE.Mesh; free: () => void }

const MOST = 24;

const gone = (mesh: THREE.Mesh) => { mesh.removeFromParent(); mesh.geometry.dispose(); };

export class FacadeFades {
  private fades: Fades;
  private cam: THREE.Camera;
  private off: (id: string) => boolean;
  private untrack = new Map<THREE.BufferAttribute, () => void>();
  private running = new Map<string, THREE.Object3D>();
  private leaving: Leaving | null = null;
  private arriving: THREE.Mesh | null = null;

  constructor(fades: Fades, cam: THREE.Camera, off: (id: string) => boolean) { this.fades = fades; this.cam = cam; this.off = off; }

  track(o: Owned, track: (o: Owned) => () => void) {
    const drop = track(o), attr = o[0]?.[1].attr;
    if (!attr) return drop;
    const once = () => { if (this.untrack.delete(attr)) drop(); };
    this.untrack.set(attr, once);
    return once;
  }

  leave(s: Spot, mesh: THREE.Mesh, drop: () => void) {
    this.finish(s.m.id);
    if (!s.group.parent || !noticedMesh(this.fades, this.cam, mesh) || this.off(s.m.id)) return false;
    const attr = mesh.geometry.index;
    if (attr) this.untrack.get(attr)?.();
    this.leaving = { mesh, free: () => { drop(); gone(mesh); } };
    return true;
  }

  arrive(id: string, mesh: THREE.Mesh) { this.finish(id); this.arriving = mesh; }

  changed(id: string, base: Slice) {
    const next = base.replaced ? this.arriving : null, old = this.leaving;
    this.arriving = this.leaving = null;
    const lead = next ?? old?.mesh;
    if (!lead) return;
    const group = lead.parent;
    if (!group || this.running.size >= MOST || this.off(id) || (next && !noticedMesh(this.fades, this.cam, next))) { old?.free(); return; }

    let from: THREE.Object3D | null = old?.mesh ?? null, to: THREE.Object3D | null = next, undo = () => {};
    if (!from || !to) {
      const host = group.children.find((o) => (o as THREE.Mesh).geometry?.index === base.attr) as THREE.Mesh | undefined;
      const idx = base.saved ?? (base.attr.array as Uint16Array | Uint32Array).subarray(base.start, base.end);
      if (!host || !idx.length) { old?.free(); return; }
      const part = standIn(host, idx.slice(), lead.geometry);
      group.add(part.mesh);
      undo = part.free;
      if (next) from = part.mesh;
      else {
        to = part.mesh;
        base.replaced = true; setSlice(base, false);
        keepCasting(base);
        undo = () => { part.free(); base.replaced = false; setSlice(base, this.off(id)); };
      }
    }
    this.running.set(id, to!);
    const stop = () => this.finish(id);
    group.addEventListener('removed', stop);
    this.fades.swap(from, to, { always: true, covers: true, done: () => { group.removeEventListener('removed', stop); this.running.delete(id); undo(); old?.free(); } });
  }

  finish(id: string) { const o = this.running.get(id); if (o) this.fades.finish(o); }
  get busy() { return this.running.size; }
}
