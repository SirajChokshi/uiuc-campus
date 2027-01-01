import * as THREE from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { FireBurst } from '../api.ts';
import { FireBatch } from '../batch.ts';
import type { FireLayer, FireWorld, LiveFire } from '../layer.ts';
import { Bursts } from './burst.ts';
import { FlameState, Layout, LONG_COST, TONGUES_COST, costOf, leanOf } from './layout.ts';
import { BED_VECS, FLAME_VECS, bedMaterial, flameMaterial } from './material.ts';
import { FlamePool } from './pool.ts';
import { rampTexture } from './ramp.ts';
import { rehearse } from './rehearse.ts';

const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);
const ease = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

const cost = (f: LiveFire) => {
  let sum = 0, n = 0;
  for (const p of f.patches) if (p.heat > 0.005 && p.caught > 0) { sum += costOf(p); if (p.shape !== 'point' && p.shape !== 'jet') n++; }
  return n ? sum + TONGUES_COST + (f.radius > 4 ? LONG_COST : 0) : sum;
};

class Flames implements FireLayer {
  readonly meshes: THREE.Mesh[];
  readonly textures: THREE.Texture[];
  private flames: FireBatch;
  private beds: FireBatch;
  private pool: FlamePool;
  private layout: Layout;
  private bursts = new Bursts();
  private states = Array.from({ length: 64 }, () => new FlameState());
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4();
  private sphere = new THREE.Sphere();
  private lean = { x: 0, y: 0, z: 0 };
  private frame = 0;
  private owed = 0;

  constructor(w: FireWorld) {
    const ramp = rampTexture(), k = Math.max(0.6, w.density);
    this.flames = new FireBatch('flames', flameMaterial(w, ramp), Math.round(600 * k), FLAME_VECS, 21, 6);
    this.beds = new FireBatch('bed', bedMaterial(w, ramp), Math.round(120 * k), BED_VECS, 20, 1, true);
    this.pool = new FlamePool(this.flames.max);
    this.layout = new Layout(this.pool);
    this.meshes = [this.beds.mesh, this.flames.mesh];
    this.beds.mesh.receiveShadow = this.flames.mesh.receiveShadow = false;
    this.textures = [ramp];
  }

  prepare(w: FireWorld) { rehearse(w, this.pool, this.layout, this.bursts, this.states[0]); }

  private stateOf(f: LiveFire) {
    let free: FlameState | null = null;
    for (const s of this.states) {
      if (s.id === f.id) return s;
      if (!free || s.seen < free.seen) free = s;
    }
    const s = free!;
    s.id = f.id; s.phase = f.seed * 3; s.flow = f.seed; s.bed = 0; s.show = 0; s.detail = 1; s.spawned = 0; s.fresh = true; s.body.fresh = true; s.body.join.fill(0); s.body.tongue.fill(0);
    return s;
  }

  private inView(f: LiveFire) {
    const r = f.radius + Math.max(3, f.height * 1.5) + 1;
    this.sphere.center.set(f.x, f.y + f.height * 0.5, f.z);
    this.sphere.radius = r;
    return this.frustum.intersectsSphere(this.sphere);
  }

  step(dt: number, w: FireWorld) {
    this.frame++;
    this.pool.count = 0; this.beds.count = 0;
    const cam = w.ctx.camera as THREE.Camera | undefined;
    if (cam) this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, (cam as THREE.PerspectiveCamera).reversedDepth);
    let burning = 0, total = 0;
    for (const f of w.fires) {
      if (f.heat <= 0.005 || !f.shown) continue;
      burning += f.heat;
      if (f.seen === false || f.lod <= 0) continue;
      total += cost(f);
    }
    this.owed += dt * 12 * burning;
    const owed = Math.floor(this.owed);
    w.stats.spawnedFire += owed;
    this.owed -= owed;
    this.bursts.step(dt, this.pool, w);
    const most = this.pool.max;
    for (const f of w.fires) {
      const s = this.stateOf(f);
      s.seen = this.frame;
      leanOf(f, w, this.lean);
      s.phase += dt * f.puff;
      s.flow += dt * (1.4 + 0.3 * f.puff + f.douse * 0.3);
      if (s.flow > 1000) s.flow -= 1000;
      s.bed = Math.max(f.heat, s.bed - dt * (f.ending ? 0.6 : 0.15));
      if (f.ending) s.bed = Math.min(s.bed, 1 - f.out);
      const want = f.shown ? clamp01(f.lod * 5) : 0, detail = 0.35 + 0.65 * clamp01(f.lod * 1.1);
      if (s.fresh) {
        s.lx = this.lean.x; s.ly = this.lean.y; s.lz = this.lean.z; s.detail = detail;
        s.show = f.prewarm || f.age > 0.3 ? want : 0;
        s.fresh = false;
      }
      s.lx = ease(s.lx, this.lean.x, 4, dt); s.ly = ease(s.ly, this.lean.y, 4, dt); s.lz = ease(s.lz, this.lean.z, 4, dt);
      s.detail = ease(s.detail, detail, 3, dt);
      s.show = f.shown ? ease(s.show, want, 6, dt) : 0;
      if (s.show < 0.01 || f.seen === false || (cam && !this.inView(f))) continue;
      const own = cost(f);
      const share = Math.floor(((most - this.pool.count) * own) / Math.max(1, total));
      total -= own;
      this.layout.view = cam ? this.frustum : null;
      this.layout.fire(f, s, w, Math.min(most, this.pool.count + Math.min(Math.ceil(own) + 4, Math.max(share, f.patches.length))), dt);
      this.layout.bed(f, s, this.beds);
    }
    w.stats.flames += this.pool.count;
  }

  sync(w: FireWorld) {
    this.pool.write(this.flames, w.cam.x, w.cam.y, w.cam.z);
    this.beds.upload();
  }

  burst(at: V3, o: FireBurst, w: FireWorld) { this.bursts.add(at, o, w); }

  holds(id: number) { return this.states.some((s) => s.id === id && s.bed > 0.02 && s.show > 0.01); }

  sweep() { this.bursts.clear(); }

  clear() {
    for (const s of this.states) { s.id = 0; s.seen = 0; s.bed = 0; }
    this.bursts.clear();
    this.pool.count = this.flames.count = this.beds.count = 0;
    this.flames.upload(); this.beds.upload();
  }
}

export const createLayer = (w: FireWorld): FireLayer => new Flames(w);
