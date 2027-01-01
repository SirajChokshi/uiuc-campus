import * as THREE from 'three/webgpu';
import { disposeTree } from '../../../core/chunks.ts';
import { Kit } from '../kit.ts';
import type { Item } from '../site.ts';

export const isHung = (it: Pick<Item, 'kind' | 'footing' | 'collide' | 'lamps' | 'host'>) =>
  it.footing === 'overhead' && !it.collide.length && !it.lamps.length && !it.host && /^(pole|.*banner.*|.*basket.*)$/.test(it.kind);

interface Cell { lod: number; group: THREE.Object3D }
interface Host {
  near(x: number, z: number, r: number): Item[];
  cellOf(it: Item): Cell | null;
  hasModel(id: string): boolean;
  meshes(k: Kit, into: THREE.Object3D): (() => void)[];
  models(spots: Kit['models'], lod: number, into: THREE.Object3D): Promise<unknown>;
}

const key = (x: number, y: number, z: number) => `${Math.fround(x)},${Math.fround(y)},${Math.fround(z)}`;
const NONE = new THREE.Matrix4().makeScale(0, 0, 0);

function hide(k: Kit, { lod, group }: Cell) {
  const by = new Map<string, Set<string>>();
  const spots = (name: string) => { let s = by.get(name); if (!s) by.set(name, (s = new Set())); return s; };
  for (const [name, b] of k.bufs) { const s = spots(lod && !name.startsWith('@') ? '@solid' : name); for (let i = 0; i < b.pos.length; i += 3) s.add(key(b.pos[i], b.pos[i + 1], b.pos[i + 2])); }
  for (const q of k.pictures) for (const p of q.p) spots(q.spec.id).add(key(p[0], p[1], p[2]));
  for (const q of k.labels) for (const p of q.p) spots('@label').add(key(p[0], p[1], p[2]));
  const undo: (() => void)[] = [];
  for (const o of group.children as THREE.Mesh[]) {
    const im = o as THREE.InstancedMesh;
    if (im.isInstancedMesh) {
      if (!k.models.length) continue;
      const m = new THREE.Matrix4();
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        const e = m.elements;
        if (!k.models.some((s) => Math.hypot(s.m[12] - e[12], s.m[13] - e[13], s.m[14] - e[14]) < 0.4)) continue;
        const was = m.clone();
        im.setMatrixAt(i, NONE); im.instanceMatrix.needsUpdate = true;
        undo.push(() => { im.setMatrixAt(i, was); im.instanceMatrix.needsUpdate = true; });
      }
      continue;
    }
    const s = by.get(o.name), I = o.geometry?.index;
    if (!s || !I) continue;
    const P = o.geometry.attributes.position.array, A = I.array, mine = new Uint8Array(P.length / 3), was: number[] = [];
    for (let v = 0; v < mine.length; v++) if (s.has(key(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]))) mine[v] = 1;
    for (let t = 0; t + 2 < A.length; t += 3) if (mine[A[t]] && mine[A[t + 1]] && mine[A[t + 2]]) { was.push(t, A[t + 1], A[t + 2]); A[t + 1] = A[t + 2] = A[t]; }
    if (!was.length) continue;
    I.clearUpdateRanges(); I.needsUpdate = true;
    undo.push(() => { for (let i = 0; i < was.length; i += 3) { A[was[i] + 1] = was[i + 1]; A[was[i] + 2] = was[i + 2]; } I.clearUpdateRanges(); I.needsUpdate = true; });
  }
  return () => { for (const u of undo) u(); };
}

export class Hung {
  private host: Host;
  private away = new Map<Item, { cell: Cell | null; show: () => void }>();
  constructor(host: Host) { this.host = host; }

  private draw(it: Item, lod: number) {
    const k = new Kit(lod);
    k.hasModel = this.host.hasModel;
    k.begin(it.x, it.y, it.z, it.yaw, it.id);
    it.draw(k);
    return k;
  }

  built(items: readonly Item[], cell: Cell) {
    if (!this.away.size) return;
    for (const it of items) {
      const a = this.away.get(it);
      if (a) { a.cell = cell; a.show = hide(this.draw(it, cell.lod), cell); }
    }
  }

  take(x: number, z: number, into: THREE.Object3D): (() => void) | null {
    const list = this.host.near(x, z, 0.3).filter((it) => isHung(it) && !this.away.has(it) && Math.hypot(it.x - x, it.z - z) <= 0.3);
    if (!list.length) return null;
    const back = list.map((it) => {
      const cell = this.host.cellOf(it), a = { cell, show: () => {} };
      this.away.set(it, a);
      let gone = false, drop: (() => void)[] = [];
      const g = new THREE.Group();
      g.name = 'dressing:hung';
      if (cell) {
        const k = this.draw(it, cell.lod);
        a.show = hide(k, cell);
        drop = this.host.meshes(k, g);
        if (k.models.length) void this.host.models(k.models, cell.lod, g).then(() => { if (gone) disposeTree(g); });
        into.add(g);
      }
      return () => {
        gone = true; this.away.delete(it);
        if (a.cell && a.cell === this.host.cellOf(it)) a.show();
        g.removeFromParent(); disposeTree(g); for (const d of drop) d();
      };
    });
    return () => { for (const b of back) b(); };
  }
}
