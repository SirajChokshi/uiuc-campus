import * as THREE from 'three/webgpu';

const PATIENCE = 6, LINGER = 0.5;

export class Rehearsal {
  private parts: THREE.Object3D[];
  private scene: THREE.Object3D;
  private cam: THREE.Camera;
  private meshes: { m: THREE.Mesh; culled: boolean; after: THREE.Object3D['onAfterRender'] }[] = [];
  private owed = new Set<THREE.Object3D>();
  private t = 0;
  private since = -1;
  private ahead = new THREE.Vector3();
  done = false;

  constructor(scene: THREE.Object3D, cam: THREE.Camera, parts: THREE.Object3D[]) { this.scene = scene; this.cam = cam; this.parts = parts; }

  update(dt: number, loaded: boolean) {
    if (this.done) return;
    if ((this.t += dt) > PATIENCE) { this.end(); return; }
    if (!loaded) return;
    if (!this.meshes.length) {
      for (const p of this.parts) {
        p.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh || !m.visible) return;
          const after = m.onAfterRender;
          this.meshes.push({ m, culled: m.frustumCulled, after });
          this.owed.add(m);
          m.frustumCulled = false;
          m.onAfterRender = (...a) => { if (a[2] === this.cam) this.owed.delete(m); after.apply(m, a); };
        });
        p.visible = true; p.scale.setScalar(0);
        this.scene.add(p);
      }
      if (!this.meshes.length) { this.end(); return; }
    } else if (!this.owed.size && (this.since = Math.max(0, this.since) + dt) > LINGER) { this.end(); return; }
    this.cam.getWorldDirection(this.ahead).multiplyScalar(2).add(this.cam.position);
    for (const p of this.parts) p.position.copy(this.ahead);
  }

  end() {
    if (this.done) return;
    this.done = true;
    for (const { m, culled, after } of this.meshes) { m.frustumCulled = culled; m.onAfterRender = after; }
    if (this.meshes.length) for (const p of this.parts) { p.removeFromParent(); p.scale.setScalar(1); }
    this.meshes = []; this.owed.clear();
  }
}
