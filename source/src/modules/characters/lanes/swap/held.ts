import * as THREE from 'three/webgpu';
import { fadesFor } from '../../../../cutover/portsight-fade.ts';
import { fadeCode } from '../../../../cutover/portsight-fade-shader.ts';
import { NB } from '../../rig.ts';
import type { Drawable } from '../../roster.ts';
import { swapStats } from './stats.ts';

const IDLE = 300;
const OPEN = 1000, W = NB * 8;

type Run = { code: number; waiting: boolean; arriving: boolean; t: number; root?: object; saw?(ready: boolean, plain: boolean): void };
type Fading = THREE.Object3D & { _fade?: Run | null };
export interface Dissolves { readonly on: boolean; appear(o: THREE.Object3D, opts?: { seconds?: number; always?: boolean; covers?: boolean }): void; vanish(o: THREE.Object3D, opts?: { seconds?: number; always?: boolean; covers?: boolean }): void; finish(o: THREE.Object3D): void }
interface Item { key: string; list: Drawable[] }
interface Left { item: Item; pose: Float32Array; data: Float32Array; x: number; y: number; z: number; yaw: number; slot: number; frame: number; by: object }

const sceneOf = (o: THREE.Object3D) => { let r = o; while (r.parent) r = r.parent; return r; };

export class HeldRows {
  private free = new Map<string, THREE.Group[]>();
  private busy: THREE.Group[] = [];
  private parent: THREE.Object3D;
  private idle = new WeakMap<THREE.Group, number>();
  private fading = new Set<THREE.Group>();
  private failed = new WeakSet<THREE.Group>();
  private shown = new WeakSet<THREE.Group>();
  private owner = new WeakMap<THREE.Group, object | null>();
  private frame = 0;
  private kept = 0;
  readonly left = new Map<object, Left>();
  fades: Dissolves | null = null;
  constructor(parent: THREE.Object3D) { this.parent = parent; }
  get size() { return this.kept; }

  begin() {
    this.frame++;
    for (const g of this.busy) { g.visible = false; this.free.get(g.name)!.push(g); this.idle.set(g, this.frame); }
    this.busy.length = 0;
    for (const [k, l] of this.left) if (this.frame - l.frame > 60) this.left.delete(k);
    if (this.frame % 60) return;
    for (const [k, pool] of this.free) {
      let n = 0;
      for (const g of pool) if (this.frame - (this.idle.get(g) ?? 0) < IDLE) pool[n++] = g; else this.drop(g);
      pool.length = n;
      if (!n) this.free.delete(k);
    }
  }
  show(slot: number, h: Item, x: number, y: number, z: number, yaw: number, share = 1, who: object | null = null) {
    let pool = this.free.get(h.key);
    if (!pool) this.free.set(h.key, (pool = []));
    let k = pool.length - 1;
    if (who) for (let i = k; i >= 0; i--) if (this.owner.get(pool[i]) === who) { k = i; break; }
    let g: THREE.Group | undefined = k >= 0 ? pool.splice(k, 1)[0] : undefined;
    if (g && this.owner.get(g) !== who) { if (this.fading.has(g)) this.whole(g); this.shown.delete(g); this.failed.delete(g); }
    if (g) this.owner.set(g, who);
    if (g && (g.children[0] as THREE.Mesh).material !== h.list[0].material) { this.drop(g); g = undefined; }
    if (!g) {
      g = new THREE.Group(); g.name = h.key;
      for (const d of h.list) { const o = new THREE.Mesh(d.geometry, d.material); o.receiveShadow = true; g.add(o); }
      this.parent.add(g);
      this.owner.set(g, who);
      this.kept++; swapStats.heldPools++; swapStats.heldMade++;
    }
    for (let i = 0; i < g.children.length; i++) { const o = g.children[i] as THREE.Mesh; o.userData.slot = slot; o.geometry = h.list[i].geometry; }
    g.position.set(x, y, z); g.rotation.y = yaw; g.visible = true; g.updateMatrixWorld(true);
    this.busy.push(g);
    this.dissolve(g, share);
    return g;
  }
  end() {
    if (!this.fading.size) return;
    for (const g of this.fading) if (this.idle.get(g) === this.frame && !this.busy.includes(g)) { this.whole(g); this.shown.delete(g); }
  }
  note(who: object, by: object, item: Item, pose: Float32Array, o: number, data: Float32Array, x: number, y: number, z: number, yaw: number, slot: number) {
    let l = this.left.get(who);
    if (!l) this.left.set(who, (l = { item, by, pose: new Float32Array(W), data: new Float32Array(48), x, y, z, yaw, slot, frame: 0 }));
    for (let i = 0; i < W; i++) l.pose[i] = pose[o + i];
    for (let i = 0; i < 48; i++) l.data[i] = data[slot * 48 + i];
    l.item = item; l.by = by; l.x = x; l.y = y; l.z = z; l.yaw = yaw; l.slot = slot; l.frame = this.frame;
  }
  drawn(who: object) { return this.left.get(who)?.frame === this.frame; }
  private dissolve(g: THREE.Group, share: number) {
    if (share >= 1) { if (this.fading.has(g)) this.whole(g); this.failed.delete(g); this.shown.add(g); return; }
    const F = this.fades ?? fadesFor({ scene: sceneOf(this.parent) } as never);
    let run = (g.children[0] as Fading)._fade;
    if (this.fading.has(g) && !run) { this.fading.delete(g); this.failed.add(g); }
    if (!this.fading.has(g)) {
      if (!F.on || this.failed.has(g)) { g.visible = share >= 0.5; return; }
      const o = { seconds: OPEN, always: true, covers: true };
      if (this.shown.has(g)) F.vanish(g, o); else F.appear(g, o);
      run = (g.children[0] as Fading)._fade;
      if (!run) { g.visible = share >= 0.5; return; }
      this.fading.add(g);
    }
    run!.t = run!.arriving ? Math.min(share, 0.999) : Math.max(1 - share, 0.001);
    run!.code = fadeCode(Math.min(share, 0.999), true);
    swapStats.heldFaded++;
  }
  private whole(g: THREE.Group) {
    const F = this.fades ?? fadesFor({ scene: sceneOf(this.parent) } as never);
    F.finish(g);
    this.fading.delete(g);
  }
  private drop(g: THREE.Group) {
    if (this.fading.has(g)) this.whole(g);
    g.removeFromParent();
    this.kept--; swapStats.heldPools--;
  }
  dispose() {
    for (const g of this.busy) this.drop(g);
    for (const pool of this.free.values()) for (const g of pool) this.drop(g);
    this.free.clear(); this.busy = []; this.left.clear();
  }
}

export const fadingOwn = new Map<THREE.Object3D, Dissolves>();
const seenOwn = new Set<THREE.Object3D>();
export function sweepOwn() {
  if (fadingOwn.size) for (const [g, F] of fadingOwn) if (!seenOwn.has(g)) { F.finish(g); fadingOwn.delete(g); }
  seenOwn.clear();
}
export function ownShare(g: THREE.Object3D, share: number) {
  const F = fadesFor({ scene: sceneOf(g) } as never);
  let run = (g.children[0] as Fading | undefined)?._fade;
  if (run && run.root && run.root !== g) { fadingOwn.delete(g); return; }
  if (run && !fadingOwn.has(g)) return;
  seenOwn.add(g);
  if (share >= 1 || !F.on || !g.children.length) {
    const f = fadingOwn.get(g);
    if (f) { f.finish(g); fadingOwn.delete(g); }
    g.visible = share >= 0.5;
    return;
  }
  if (!run) {
    if (fadingOwn.delete(g)) { g.visible = share >= 0.5; return; }
    g.visible = true;
    F.appear(g, { seconds: OPEN, always: true, covers: true });
    run = (g.children[0] as Fading)._fade;
    if (!run) { g.visible = share >= 0.5; return; }
    fadingOwn.set(g, F);
  }
  g.visible = true;
  run.t = Math.min(share, 0.999);
  run.code = fadeCode(Math.min(share, 0.999), true);
  swapStats.heldFaded++;
}
