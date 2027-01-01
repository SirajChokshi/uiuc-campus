import * as THREE from 'three/webgpu';
import type { Variant } from '../catalog.ts';
import type { Item } from '../layout.ts';
import type { Shape } from '../shapes.ts';
import { ageAt } from '../wear.ts';

interface Level { batches: { mesh: THREE.InstancedMesh; age?: unknown }[]; used: number; state: string }
interface Model { v: Variant; far?: Shape; levels: Level[]; state: string; used: number; reach: number; fine: number; blob?: Shape }

export interface Stock { group: THREE.Object3D; models: Model[]; lists: Item[][][]; flat: THREE.Material; shadow: boolean; clock: number }

export interface StandIn { view: THREE.Object3D; keep(): void; free(): void }

const BLANK: Shape = { pos: new Float32Array(0), nor: new Float32Array(0), col: new Float32Array(0), idx: new Uint32Array(0) };

export class StandIns {
  private stock: Stock;
  private blank = -1;
  private pads = new WeakMap<Item, Item>();
  constructor(stock: Stock) { this.stock = stock; }

  left(it: Item): Item | null {
    if (!it.apron) return null;
    let pad = this.pads.get(it);
    if (!pad) {
      const { models, lists } = this.stock;
      if (this.blank < 0) {
        const m = models[it.model];
        this.blank = models.push({ ...m, far: BLANK, blob: undefined, state: 'lost', levels: m.levels.map((l) => ({ ...l, batches: [], state: 'idle' })) }) - 1;
        lists.push([[], [], []]);
      }
      this.pads.set(it, (pad = { ...it, model: this.blank }));
    }
    return pad;
  }

  make(it: Item): StandIn | null {
    const S = this.stock, m = S.models[it.model];
    if (!m.far || !S.group.visible) return null;
    const view = new THREE.Group(), free: (() => void)[] = [];
    view.name = `streetlife.knocked.${it.kind}`;
    view.userData.static = false;
    view.position.set(it.x, it.y, it.z); view.rotation.y = it.yaw;
    const add = (o: THREE.Mesh) => { o.name = view.name; o.receiveShadow = true; o.castShadow = S.shadow; view.add(o); };
    const level = [m.levels[1], m.levels[0]].find((l) => l?.batches.length);
    if (level) {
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
      const far = m.far, g = new THREE.BufferGeometry(), tint = far.col.slice();
      for (let i = 0; i < tint.length; i++) if (i % 4 < 3) tint[i] *= it.tone;
      g.setAttribute('position', new THREE.BufferAttribute(far.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(far.nor, 3));
      g.setAttribute('tint', new THREE.BufferAttribute(tint, 4));
      g.setIndex(new THREE.BufferAttribute(far.idx, 1));
      g.computeBoundingBox();
      add(new THREE.Mesh(g, S.flat)); free.push(() => g.dispose());
    }
    S.group.add(view);
    return {
      view,
      keep: () => { m.used = S.clock; if (level) level.used = S.clock; },
      free: () => { view.removeFromParent(); for (const f of free.splice(0)) f(); },
    };
  }
}
