import * as THREE from 'three/webgpu';
import type { Assets } from '../../core/assets.ts';
import { Again, within } from '../../core/stream/queue.ts';
import type { ModelSpot } from './kit.ts';

interface Part { geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4 }
interface Model { parts: Part[]; tris: number; shadow: boolean }

export class Models {
  private src: Assets;
  private cache = new Map<string, Promise<Model | null>>();
  private again = new Map<string, Again>();
  private mats = new Map<THREE.Material, THREE.Material>();
  private glow: { m: THREE.MeshStandardMaterial; full: number }[] = [];
  constructor(src: Assets) { this.src = src; }

  private material(src: THREE.Material) {
    const s = src as THREE.MeshStandardMaterial;
    if (!s.name.startsWith('emissive_') || !s.emissive) return src;
    let m = this.mats.get(src) as THREE.MeshStandardMaterial | undefined;
    if (!m) { m = s.clone(); this.mats.set(src, m); this.glow.push({ m, full: s.emissiveIntensity || 1 }); }
    return m;
  }
  setNight(n: number) { for (const g of this.glow) g.m.emissiveIntensity = g.full * n; }

  private load(id: string, lod: number) {
    const key = `${id}|${lod}`;
    let p = this.cache.get(key);
    if (p) return p;
    const again = this.again.get(key) ?? new Again();
    if (!again.due) return Promise.resolve(null);
    this.cache.set(key, (p = (async () => {
      const ctl = new AbortController();
      const g = await within(this.src.gltf(id, lod ? 9 : 0, ctl.signal), again.patience, id, () => ctl.abort());
      if (!g) { if (!this.src.get || this.src.get(id)) throw new Error(`${id} did not load`); return null; }
      g.scene.updateMatrixWorld(true);
      const parts: Part[] = []; let tris = 0;
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || Array.isArray(m.material)) return;
        let geo = m.geometry;
        if (geo.attributes.tangent || geo.attributes.uv1) { geo = geo.clone(); geo.deleteAttribute('tangent'); geo.deleteAttribute('uv1'); geo.userData.shared = true; }
        parts.push({ geo, mat: this.material(m.material), local: m.matrixWorld.clone() });
        tris += (geo.index?.count ?? geo.attributes.position.count) / 3;
      });
      const size = new THREE.Box3().setFromObject(g.scene).getSize(new THREE.Vector3());
      return parts.length ? { parts, tris, shadow: Math.max(size.x, size.y, size.z) > 0.8 } : null;
    })().catch(() => { again.fail(); this.again.set(key, again); this.cache.delete(key); return null; }).then((m) => {
      if (m) this.again.delete(key);
      return m;
    })));
    return p;
  }

  wait(id: string, lod: number) { return this.again.get(`${id}|${lod}`)?.wait ?? 0; }

  async add(spots: ModelSpot[], lod: number, into: THREE.Object3D, missed?: (id: string) => void) {
    const by = new Map<string, ModelSpot[]>();
    for (const s of spots) { const q = `${s.shadow ?? ''}|${s.id}`; let l = by.get(q); if (!l) by.set(q, (l = [])); l.push(s); }
    let tris = 0; const t = new THREE.Matrix4();
    await Promise.all([...by.values()].map(async (list) => {
      const { id, shadow } = list[0];
      const m = await this.load(id, lod);
      if (!m) { if (this.again.has(`${id}|${lod}`)) missed?.(id); return; }
      tris += m.tris * list.length;
      for (const p of m.parts) {
        const im = new THREE.InstancedMesh(p.geo, p.mat, list.length);
        list.forEach((w, i) => im.setMatrixAt(i, t.fromArray(w.m).multiply(p.local)));
        im.computeBoundingSphere(); im.matrixAutoUpdate = false;
        im.castShadow = !lod && (shadow ?? m.shadow) && !p.mat.transparent; im.receiveShadow = true;
        into.add(im);
      }
    }));
    return tris;
  }
}
