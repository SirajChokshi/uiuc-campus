import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Ctx } from '../../../core/types.ts';
import { readDoors } from '../int-interiors/inner-doors.ts';
import type { Doorway, Open } from './walkin-api.ts';
import { landInside, type Inside } from './walkin-cross-fit.ts';
import { raiseSoup } from './walkin-dh-seat2-model.ts';

const KEEP = 12;
type Soup = { v: Float32Array; i: Uint32Array; boxes: [] };

function soupOf(root: THREE.Object3D, [ox, oy, oz]: readonly number[]): Soup {
  root.updateMatrixWorld(true);
  const v: number[] = [], i: number[] = [], p = new THREE.Vector3();
  root.traverse((o) => {
    const m = o as THREE.Mesh, pos = m.isMesh ? m.geometry.attributes.position : undefined;
    if (!pos) return;
    const base = v.length / 3, ix = m.geometry.index;
    for (let j = 0; j < pos.count; j++) { p.fromBufferAttribute(pos, j).applyMatrix4(m.matrixWorld); v.push(p.x + ox, p.y + oy, p.z + oz); }
    for (let j = 0, n = ix ? ix.count : pos.count; j + 2 < n; j += 3) {
      const a = base + (ix ? ix.getX(j) : j), b = base + (ix ? ix.getX(j + 1) : j + 1), c = base + (ix ? ix.getX(j + 2) : j + 2);
      if (a !== b && b !== c && a !== c) i.push(a, b, c);
    }
    m.geometry.dispose();
  });
  return { v: Float32Array.from(v), i: Uint32Array.from(i), boxes: [] };
}

export class EarlyFits {
  private ctx: Ctx;
  private known = new Map<Doorway, { fit: Inside | null; n: number }>();
  private asked = new Set<Doorway>();
  private soups = new Map<Open, Promise<Soup | null>>();
  constructor(ctx: Ctx) { this.ctx = ctx; }

  private plain(d: Doorway) {
    const h = d.hero, raw = h.e?.extra?.interior as { elevators?: unknown } | undefined;
    if (!h.e?.maps?.collider || raw?.elevators) return false;
    const near = (x: number, z: number) => Math.hypot(x - d.at.x, z - d.at.z) < 10;
    return !h.spec.furniture.some((f) => f.solid && near(...f.at)) && !readDoors(raw, h.spec.origin).some((q) => q.leaves.some((l) => near(l.hinge[0], l.hinge[1])));
  }

  get(d: Doorway, n?: number) { const k = this.known.get(d); return k && (n === undefined || k.n === n) ? k.fit : undefined; }

  ask(d: Doorway) {
    const h = d.hero;
    if (this.asked.has(d) || !this.ctx.assets?.fetch || !this.plain(d)) return;
    this.asked.add(d);
    let s = this.soups.get(h);
    if (!s) {
      s = this.ctx.assets.fetch(h.e.maps!.collider).then(async (r) => (r.ok ? raiseSoup(h.spec, soupOf((await new GLTFLoader().parseAsync(await r.arrayBuffer(), '')).scene, h.spec.origin)) : null)).catch(() => null);
      this.soups.set(h, s);
      if (this.soups.size > KEEP) this.soups.delete(this.soups.keys().next().value!);
    }
    void s.then((q) => { if (q?.i.length) try { this.known.set(d, { fit: landInside(d, q), n: q.i.length }); } catch {   } });
  }
}
