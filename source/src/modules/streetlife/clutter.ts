import * as THREE from 'three/webgpu';
import type { RAPIER } from '../../core/physics.ts';
import type { PropPhysService } from '../propphys/api.ts';
import { specOf, type Variant } from './catalog.ts';
import type { Item } from './layout.ts';
import type { Shape } from './shapes.ts';
import { ageAt } from './wear.ts';

type Taken = { view: THREE.Object3D; restore(): void } | null;

interface Host {
  cols: Map<Item, RAPIER.Collider>;
  list: readonly Variant[];
  reach: number;
  lift(it: Item): Taken;
  drop(c: RAPIER.Collider): void;
}

export class Loose {
  private to: Pick<PropPhysService, 'add'> | undefined;
  private h: Host;
  private offered = new Map<Item, () => void>();
  private away = new Set<Item>();
  private at = { x: 0, z: 0 };

  constructor(to: Pick<PropPhysService, 'add'> | undefined, h: Host) { this.to = to; this.h = h; }

  holds(it: Item) { return this.away.has(it); }

  around(x: number, z: number) { this.at.x = x; this.at.z = z; }

  offer(it: Item, collider: RAPIER.Collider) {
    if (!this.to || specOf(it.kind).wall) return;
    const v = this.h.list[it.model], id = `streetlife:${Math.round(it.x * 10)},${Math.round(it.z * 10)}`;
    const off = this.to.add('streetlife', { id, kind: it.kind, model: v.id, x: it.x, y: it.y, z: it.z, yaw: it.yaw, size: { x: v.w, y: v.h, z: v.d }, collider, take: () => {
      const got = this.offered.has(it) && !this.away.has(it) ? this.h.lift(it) : null;
      if (!got) return null;
      this.away.add(it);
      return { view: got.view, restore: () => {
        if (!this.away.delete(it)) return;
        got.restore();
        const r = this.h.reach;
        if (Math.abs(it.x - this.at.x) <= r && Math.abs(it.z - this.at.z) <= r) return;
        this.pull(it);
        this.h.drop(collider); this.h.cols.delete(it);
      } };
    } });
    if (off) this.offered.set(it, off);
  }

  pull(it: Item) {
    const off = this.offered.get(it);
    if (off) { this.offered.delete(it); off(); }
  }
}

interface Detail { batches: { mesh: THREE.InstancedMesh; age?: unknown }[]; used: number }

export class Lifted {
  readonly away = new WeakSet<Item>();
  private pins = new Map<Detail, number>();
  pinned(l: Detail) { return this.pins.has(l); }

  make(it: Item, parent: THREE.Object3D, far: Shape, flat: THREE.Material, level: Detail | undefined, shadow: boolean, clock: () => number, changed: () => void): Taken {
    const view = new THREE.Group(), free: (() => void)[] = [];
    view.name = `streetlife.loose.${it.kind}`;
    view.userData.static = false;
    view.position.set(it.x, it.y, it.z); view.rotation.y = it.yaw;
    const add = (o: THREE.Mesh) => { o.name = view.name; o.receiveShadow = true; o.castShadow = shadow; view.add(o); };
    if (level) {
      this.pins.set(level, (this.pins.get(level) ?? 0) + 1);
      free.push(() => { const n = this.pins.get(level)! - 1; level.used = clock(); if (n) this.pins.set(level, n); else this.pins.delete(level); });
      const w = ((((it.x * 7.13 + it.z * 3.71) % 1) + 1) % 1) * 0.06 - 0.03;
      for (const b of level.batches) {
        const src = b.mesh.geometry, g = b.age ? new THREE.BufferGeometry() : src;
        if (b.age) {
          for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
          g.setIndex(src.index); g.boundingSphere = src.boundingSphere; g.boundingBox = src.boundingBox;
          g.setAttribute('age', new THREE.InstancedBufferAttribute(new Float32Array([0.1 + 0.9 * ageAt(it.x, it.z), ageAt(it.z * 1.7, it.x * 0.6)]), 2));
        }
        const o = new THREE.InstancedMesh(g, b.mesh.material, 1);
        o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array([it.tone + w, it.tone, it.tone - w]), 3);
        o.computeBoundingSphere();
        add(o); free.push(() => o.dispose());
      }
    } else {
      const g = new THREE.BufferGeometry(), tint = far.col.slice();
      for (let i = 0; i < tint.length; i++) if (i % 4 < 3) tint[i] *= it.tone;
      g.setAttribute('position', new THREE.BufferAttribute(far.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(far.nor, 3));
      g.setAttribute('tint', new THREE.BufferAttribute(tint, 4));
      g.setIndex(new THREE.BufferAttribute(far.idx, 1));
      g.computeBoundingBox();
      add(new THREE.Mesh(g, flat)); free.push(() => g.dispose());
    }
    parent.add(view);
    this.away.add(it); changed();
    return { view, restore: () => { this.away.delete(it); view.removeFromParent(); for (const f of free.splice(0)) f(); changed(); } };
  }
}
