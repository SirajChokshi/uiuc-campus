import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import type { TreeInfo } from '../../../nature/api.ts';
import { unbounded } from '../../tsl.ts';

const SHELL = /^(buildings-lod[2-9]|landmarks:far)$/;
const CAP = 4000;

function crown() {
  const v: number[] = [0, 1, 0, 0, -1, 0], idx: number[] = [], n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    v.push(Math.cos(a), i % 2 ? 0.35 : -0.2, Math.sin(a));
    const p = 2 + i, q = 2 + ((i + 1) % n);
    idx.push(0, q, p, 1, p, q);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx);
  return unbounded(g);
}

export class DistantCasters {
  private ctx: Ctx;
  private roots: THREE.Object3D[] = [];
  private on: THREE.Object3D[] = [];
  private crowns: THREE.InstancedMesh | null = null;
  private trees: TreeInfo[] = [];
  private keys: Float64Array = new Float64Array(0);
  private at = new THREE.Vector2(1e9, 1e9);
  private from: number;
  private to: number;

  constructor(ctx: Ctx, from: number, to: number) { this.ctx = ctx; this.from = from; this.to = to; }

  start() {
    const scene = this.ctx.scene, seen = new Set<THREE.Object3D>();
    scene.traverse((o) => { if (o.parent && (o.name === 'buildings.far' || SHELL.test(o.name))) seen.add(o.name === 'buildings.far' ? o : o.parent); });
    this.roots = [...seen];
    const nat = this.ctx.services.nature;
    if (!nat?.treesNear) return;
    const p = this.ctx.camera.position;
    this.trees = nat.treesNear(p.x, p.z, 20000).filter((t) => t.height > 5 && (nat.season !== 'winter' || t.evergreen));
    if (!this.trees.length) return;
    this.keys = new Float64Array(this.trees.length);
    const c = (this.crowns = new THREE.InstancedMesh(crown(), new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), CAP));
    c.name = 'env.farCrowns';
    c.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    c.count = 0; c.visible = false; c.castShadow = true; c.receiveShadow = false;
    c.frustumCulled = false; c.matrixAutoUpdate = false;
    c.raycast = () => {};
    scene.add(c);
  }

  follow(x: number, z: number) {
    const c = this.crowns;
    if (!c || Math.hypot(x - this.at.x, z - this.at.y) < 80) return;
    this.at.set(x, z);
    const all = this.trees, K = this.keys, lo = this.from ** 2, hi = this.to ** 2;
    let n = 0;
    for (let i = 0; i < all.length; i++) {
      const t = all[i], d2 = (t.x - x) ** 2 + (t.z - z) ** 2;
      if (d2 < lo || d2 > hi) continue;
      K[n++] = Math.round((Math.sqrt(d2) / (t.radius + 2)) * 64) * 262144 + i;
    }
    const pick = K.subarray(0, n);
    if (n > CAP) { pick.sort(); n = CAP; }
    const e = c.instanceMatrix.array as Float32Array;
    for (let j = 0; j < n; j++) {
      const t = all[pick[j] % 262144], k = j * 16;
      const half = t.height * (t.evergreen ? 0.42 : 0.3), r = t.radius * (t.evergreen ? 0.7 : 0.82);
      const a = (t.x * 0.37 + t.z * 0.11) % 6.283, cs = Math.cos(a) * r, sn = Math.sin(a) * r;
      e[k] = cs; e[k + 2] = -sn; e[k + 5] = half; e[k + 8] = sn; e[k + 10] = cs;
      e[k + 12] = t.x; e[k + 13] = t.y + t.height - half; e[k + 14] = t.z;
    }
    c.count = n;
    c.instanceMatrix.needsUpdate = true;
  }

  around(draw: () => void) {
    const on = this.on;
    on.length = 0;
    for (const r of this.roots) for (const o of r.children) if (!o.castShadow && o.visible && SHELL.test(o.name)) { o.castShadow = true; on.push(o); }
    if (this.crowns) this.crowns.visible = this.crowns.count > 0;
    try { draw(); } finally {
      for (const o of on) o.castShadow = false;
      on.length = 0;
      if (this.crowns) this.crowns.visible = false;
    }
  }
}
