
import * as THREE from 'three/webgpu';
import { occlusion } from '../../../core/occlusion.ts';
import { pacingOf, type Pacing } from '../../../core/pipelines.ts';
import { hushMesh, unhush } from '../../../core/popin/cost-ready.ts';

export const PATIENCE = 60;
export const UNSEEN = 3;

interface Wait { mesh: THREE.Mesh; done: () => void; born: number; met: number }

const view = new THREE.Frustum(), vp = new THREE.Matrix4();

export class Readiness {
  readonly stats = { held: 0, gaveUp: 0 };
  private find: () => Pacing | undefined;
  private found: Pacing | undefined;
  private cam: THREE.Camera;
  private waits = new Map<THREE.Mesh, Wait>();
  private held = 0;
  private step = () => {
    if (!this.waits.size) return;
    const pace = this.found!, now = pace.frames;
    for (const w of [...this.waits.values()]) {
      if (!pace.drew(w.mesh)) {
        if (pace.waited(w.mesh)) w.met = now;
        if (now - w.born <= PATIENCE && now - w.met <= UNSEEN) continue;
        this.stats.gaveUp++;
      }
      this.end(w.mesh);
    }
  };

  constructor(renderer: object, cam: THREE.Camera, find = () => pacingOf(renderer)) { this.find = find; this.cam = cam; }

  private pace() {
    if (!this.found && (this.found = this.find())) this.found.follow(this.step);
    return this.found?.pacing && !this.held ? this.found : null;
  }

  private owed(mesh: THREE.Mesh) {
    const pace = this.pace();
    if (!pace || pace.drew(mesh)) return false;
    const g = mesh.geometry, c = this.cam;
    if (!g.boundingSphere) g.computeBoundingSphere();
    view.setFromProjectionMatrix(vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
    if (!view.intersectsSphere(g.boundingSphere!)) return false;
    const b = g.boundingBox;
    return !b || !occlusion(c)?.hidesBox(b.min.x - 1, b.min.y - 1, b.min.z - 1, b.max.x + 1, b.max.y + 1, b.max.z + 1);
  }

  private wait(mesh: THREE.Mesh, done: () => void) {
    const now = this.found!.frames;
    hushMesh(mesh);
    this.waits.set(mesh, { mesh, done, born: now, met: now });
    this.stats.held++;
  }

  private end(mesh: THREE.Mesh) {
    const w = this.waits.get(mesh);
    if (!w) return;
    this.waits.delete(mesh);
    unhush(mesh); w.done();
  }

  hold(on: boolean) {
    this.held += on ? 1 : -1;
    if (on) for (const m of [...this.waits.keys()]) this.end(m);
  }

  chunk(built: Promise<void>, group: THREE.Object3D, scene: THREE.Object3D, onDispose: (f: () => void) => void) {
    let dead = false, mesh: THREE.Mesh | undefined;
    onDispose(() => { dead = true; if (mesh) this.end(mesh); });
    return built.then(() => {
      const walls = group.children.find((o) => o.name.startsWith('buildings-lod')) as THREE.Mesh | undefined;
      if (dead || !walls || !scene.children.some((o) => o.name === group.name) || !this.owed(walls)) return;
      mesh = walls;
      const rest = group.children.filter((o) => o !== walls);
      scene.add(walls);
      return new Promise<void>((ok) => this.wait(walls, () => { group.add(walls); if (rest.length) group.add(...rest); ok(); }));
    });
  }
}
