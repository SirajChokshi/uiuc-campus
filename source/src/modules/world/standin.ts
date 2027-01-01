import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import { putMatrix, type Inst, type Piece } from './bake.ts';
import { describeModel, fenceGive, giveOf } from './breakable.ts';
import type { SignQuad } from './build-props.ts';
import { litModel, looseLook } from './douse.ts';
import { lampSort } from './lamp-release.ts';
import type { Barrier, Item } from './props.ts';
import { levelAt } from './realism/proprender-plan.ts';
import { push } from './util.ts';

export interface Copy {
  o: Inst & { away?: boolean }; shadow: boolean;
  size?: THREE.Box3;
  look(): { key: string; meshes: readonly THREE.Mesh[]; wear?: (m: THREE.Mesh) => THREE.Material };
}

interface Slots { until: number; meshes: THREE.InstancedMesh[]; far?: Piece[]; lens?: Piece[] }
interface Shell { lods: Slots[]; near?: unknown; lamps: Piece[]; light?: unknown; stream?: unknown }
export interface Placed extends Inst { p: Shell; away?: boolean; live?: unknown }
interface Named { id: string; lamp?: string; casts: boolean; size?: THREE.Box3 }

const DENSE = 30_000;
const triangles = (b: Slots) => b.meshes.reduce((n, m) => n + (m.geometry.index?.count ?? 0) / 3, 0);
const held = (b: Slots) => b.meshes.length > 0 || !!b.far?.length || !!b.lens?.length;
const enlisted = new WeakSet<object>(), waiting = new WeakMap<object, Placed[]>();
const isPost = (w: object) => (w as Item).kind === 'post_lamp' || enlisted.has(w);

export class Loosened<O extends Placed> {
  private named = new Map<Shell, Named>();
  private copies = new Map<object, O[]>();
  private signs = new Map<object, SignQuad[]>();
  private spares = new WeakMap<Piece[], Map<number, THREE.Mesh>>();
  private watching = new Set<StandIn>();
  private alone: (pieces: Piece[], paint: number) => THREE.Mesh;
  private eye = { x: 0, z: 0 };

  constructor(alone: (pieces: Piece[], paint: number) => THREE.Mesh) { this.alone = alone; }

  name(e: AssetEntry, shells: Shell[]) {
    if (e.extra?.signal) return;
    const about = describeModel(e), id = litModel(e) ? '' : about, lamp = `${e.id}#${lampSort(e, about.split('#')[1])}`, s = e.scale?.size_m;
    const casts = !!s && (s[1] >= 0.6 || (s[1] > 0.25 && Math.max(...s) > 6));
    shells.forEach((p, i) => this.named.set(p, { id, lamp, casts, size: i || !s ? undefined : new THREE.Box3(new THREE.Vector3(-s[0] / 2, 0, -s[2] / 2), new THREE.Vector3(s[0] / 2, s[1], s[2] / 2)) }));
  }
  hang(shell: Shell, box: THREE.Box3) { this.named.set(shell, { id: '', casts: false, size: box }); }
  add(o: O) {
    const w = o.owner as Item | undefined, n = this.named.get(o.p);
    if (!w || !n) return;
    if ('pts' in w) { if (n.id && fenceGive(w as unknown as Barrier, n.id)) push(this.copies, w, o); return; }
    if (isPost(w) && !n.lamp) { if (this.copies.has(w)) push(this.copies, w, o); return; }
    const id = isPost(w) ? n.lamp : n.id;
    if (id && giveOf(w, id)) push(this.copies, w, o);
  }
  gather(key: object, list: O[]) {
    for (const o of list) if (!this.named.has(o.p)) this.named.set(o.p, { id: '', casts: false });
    this.copies.set(key, list);
  }
  label(o: O, q: SignQuad) { if (o.owner && this.copies.has(o.owner)) push(this.signs, o.owner, q); }
  labels(owner: object) { return this.signs.get(owner) ?? []; }

  model(owner: object) {
    const l = this.copies.get(owner);
    if (l && isPost(owner)) return l.some((o) => o.live || o.p.lamps.length) ? '' : this.named.get(l[0].p)!.lamp ?? '';
    return !l || l.some((o) => o.live || o.p.light || o.p.lamps.length || o.p.lods.some((b) => b.lens)) ? '' : this.named.get(l[0].p)!.id;
  }
  of(owner: object, shadows: boolean): Copy[] {
    return (this.copies.get(owner) ?? []).map((o) => {
      const n = this.named.get(o.p)!;
      return { o, size: n.size, shadow: o.p.stream ? shadows && n.casts : !!o.p.near, look: () => this.look(o) };
    });
  }

  private look(o: O): ReturnType<Copy['look']> {
    const L = o.p.lods;
    if (!L.length) return { key: '', meshes: [] };
    let i = o.p.stream ? levelAt(L, Math.hypot(o.x - this.eye.x, o.z - this.eye.z)) : 0;
    if (i < L.length - 1 && triangles(L[i]) > DENSE && held(L[i + 1])) i++;
    const b = L.slice(i).find(held) ?? L.slice(0, i).reverse().find(held);
    if (!b) return { key: '', meshes: [] };
    const post = !!o.owner && isPost(o.owner), paint = post ? o.paint ?? 0 : 0;
    if (!b.meshes.length && !b.lens?.length) { const s = this.spare(b.far!, paint); return { key: `far${s.geometry.id}`, meshes: [s] }; }
    const key = b.meshes.map((m) => `${m.geometry.id}/${(m.material as THREE.Material).id}`).join();
    if (!post) return { key, meshes: b.meshes };
    const lens = b.lens?.length ? this.spare(b.lens, 0) : undefined, wear = (m: THREE.Mesh) => (m === lens ? (m.material as THREE.Material) : looseLook(m as THREE.InstancedMesh, paint));
    return lens ? { key: `${key}/${lens.geometry.id}`, meshes: [...b.meshes, lens], wear } : { key, meshes: b.meshes, wear };
  }
  private spare(pieces: Piece[], paint: number) {
    let all = this.spares.get(pieces);
    if (!all) this.spares.set(pieces, (all = new Map()));
    let s = all.get(paint);
    if (!s) all.set(paint, (s = this.alone(pieces, paint)));
    return s;
  }

  note(o: O) {
    const k = (o.owner as Item | undefined)?.kind;
    if (k !== 'lamp' && k !== 'lot_lamp' && k !== 'post_lamp') return;
    const l = waiting.get(o.owner!);
    if (l) l.push(o); else waiting.set(o.owner!, [o]);
  }
  lampOf(owner: object) { const o = waiting.get(owner)?.[0]; return (o && this.named.get(o.p)?.lamp) || ''; }
  enlist(owner: object) {
    enlisted.add(owner); this.copies.set(owner, waiting.get(owner) as O[]);
    return this.model(owner) !== '';
  }
  watch(c: StandIn) { this.watching.add(c); return () => { this.watching.delete(c); c.strip(); }; }
  changed() { for (const c of this.watching) c.dress(); }
  move(x: number, z: number) {
    if (Math.hypot(x - this.eye.x, z - this.eye.z) < 4) return;
    this.eye = { x, z }; this.changed();
  }
}

export class StandIn {
  private c: Copy; private into: THREE.Object3D;
  private at = new THREE.Matrix4();
  private key?: string;
  private worn: THREE.Mesh[] = [];

  constructor(c: Copy, into: THREE.Object3D) {
    this.c = c; this.into = into;
    const a = new Float32Array(16); putMatrix(a, 0, c.o);
    this.at.fromArray(a);
    this.dress();
  }

  strip() { for (const m of this.worn) m.removeFromParent(); this.worn = []; this.key = undefined; }

  dress() {
    const { key, meshes, wear } = this.c.look();
    if (key === this.key) return;
    this.strip();
    this.key = key;
    this.worn = meshes.map((im) => {
      const m = new THREE.Mesh(im.geometry, wear ? wear(im) : im.material);
      this.at.decompose(m.position, m.quaternion, m.scale);
      m.receiveShadow = true; m.castShadow = this.c.shadow; m.name = 'world.loose';
      this.into.add(m);
      return m;
    });
  }

  measure(inv: THREE.Matrix4, box: THREE.Box3) {
    const rel = new THREE.Matrix4().multiplyMatrices(inv, this.at);
    if (!this.worn.length && this.c.size) box.union(this.c.size.clone().applyMatrix4(rel));
    for (const m of this.worn) if (m.geometry.boundingBox) box.union(m.geometry.boundingBox.clone().applyMatrix4(rel));
  }
}
