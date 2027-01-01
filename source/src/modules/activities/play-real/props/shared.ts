import { InstancedMesh, Object3D, type BufferGeometry, type Material, type Mesh } from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import type { RealService, Thing, ThingOpts } from '../api.ts';
import { attached } from './frame.ts';

let taker: ((o: Object3D, what: string) => void) | null = null;

export function carried<T extends Object3D>(o: T, what: string): T { taker?.(o, what); return o; }

interface Batch { mesh: InstancedMesh; spots: Object3D[]; things: Thing[]; whole: Mesh; split: boolean }

const batches = new WeakMap<RealService, Batch[]>();
const enrols = new WeakMap<RealService, (o: Object3D, opts: ThingOpts) => Thing | null>();

export class Shared {
  private ctx: Ctx; private real: RealService;
  private mine = new Map<Thing, number>();
  private wait = 0;

  constructor(ctx: Ctx, real: RealService) {
    this.ctx = ctx; this.real = real;
    batches.set(real, []);
    enrols.set(real, (o, opts) => this.enrol(o, opts));
    taker = (o, what) => { this.enrol(o, { kind: 'exempt', what, source: 'missions' }); };
  }

  private enrol(o: Object3D, opts: ThingOpts) {
    const t = this.real.thing(o, opts);
    if (t) this.mine.set(t, 0);
    return t;
  }

  update(dt: number) {
    if (!this.mine.size || (this.wait -= dt) > 0) return;
    this.wait = 0.5;
    for (const [t, away] of this.mine) {
      if (!t.alive) { this.mine.delete(t); continue; }
      if (attached(t.object, this.ctx.scene)) { if (away) this.mine.set(t, 0); continue; }
      if (away < (t.kind === 'exempt' && this.real.activity() ? 600 : 2)) { this.mine.set(t, away + 0.5); continue; }
      this.mine.delete(t); t.remove();
    }
    const list = batches.get(this.real)!;
    for (let i = list.length - 1; i >= 0; i--) if (!attached(list[i].whole, this.ctx.scene)) { list[i].mesh.dispose(); list.splice(i, 1); }
  }

  lateUpdate() {
    const list = batches.get(this.real)!;
    for (const b of list) {
      if (!b.split) {
        if (!b.things.some((t) => t.down)) continue;
        b.split = true; b.whole.visible = false; b.mesh.visible = true;
      }
      for (let i = 0; i < b.spots.length; i++) { b.spots[i].updateMatrix(); b.mesh.setMatrixAt(i, b.spots[i].matrix); }
      b.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

export function apart(ctx: Ctx, whole: Mesh, shape: () => BufferGeometry, spots: readonly [number, number, number][], what: string, more: ThingOpts = {}) {
  const real = ctx.services?.real, list = real && batches.get(real), enrol = real && enrols.get(real);
  if (!list || !enrol || !whole.parent) return;
  const geo = shape();
  const mesh = new InstancedMesh(geo, whole.material as Material, spots.length);
  mesh.castShadow = whole.castShadow; mesh.receiveShadow = whole.receiveShadow;
  mesh.frustumCulled = false; mesh.visible = false;
  whole.parent.add(mesh);
  const b: Batch = { mesh, spots: [], things: [], whole, split: false };
  if (!geo.boundingBox) geo.computeBoundingBox();
  const box = geo.boundingBox!, size = { x: box.max.x - box.min.x, y: box.max.y - box.min.y, z: box.max.z - box.min.z };
  for (const [x, y, z] of spots) {
    const o = new Object3D();
    o.position.set(x, y, z); whole.parent.add(o);
    const t = enrol(o, { kind: 'scenery', what, source: 'missions', size, ...more });
    b.spots.push(o); if (t) b.things.push(t);
  }
  list.push(b);
}
