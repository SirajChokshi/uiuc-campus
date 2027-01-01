import * as THREE from 'three/webgpu';

type Made = { dispose(): void } | THREE.Object3D;
interface Pose { o: THREE.Object3D; parent: THREE.Object3D | null; m: THREE.Matrix4; visible: boolean; inst?: Float32Array }

export class Tape {
  private made: Made[] = [];
  private at = -1;
  private poses: Pose[] = [];
  readonly late: THREE.Object3D[] = [];
  private sealed = false;
  broken = false;
  private spare: { dispose(): void }[] = [];

  get replaying() { return this.at >= 0; }

  take<T extends Made>(make: () => T, kind?: abstract new (...a: any[]) => unknown): T {
    if (this.at >= 0) {
      const old = this.made[this.at++];
      if (old && (!kind || old instanceof kind)) return old as T;
      this.broken = true;
      this.at = -1;
    }
    const o = make();
    if (!this.sealed) this.made.push(o);
    else if ((o as THREE.Object3D).isObject3D) this.late.push(o as THREE.Object3D);
    else this.spare.push(o as { dispose(): void });
    return o;
  }
  seal(root: THREE.Object3D) {
    this.at = -1;
    if (this.sealed && !this.broken) return;
    this.sealed = true; this.broken = false;
    this.poses = [];
    root.traverse((o) => {
      if (o === root) return;
      o.updateMatrix();
      const inst = (o as THREE.InstancedMesh).isInstancedMesh ? Float32Array.from((o as THREE.InstancedMesh).instanceMatrix.array) : undefined;
      this.poses.push({ o, parent: o.parent, m: o.matrix.clone(), visible: o.visible, inst });
    });
  }
  get ready() { return this.sealed; }

  rewind(part: (o: THREE.Object3D) => void = (o) => o.removeFromParent()) {
    for (const o of this.late.splice(0)) part(o);
    for (const p of this.poses) {
      if (p.parent && p.o.parent !== p.parent) p.parent.add(p.o);
      p.m.decompose(p.o.position, p.o.quaternion, p.o.scale);
      p.o.visible = p.visible;
      if (p.inst) { const i = (p.o as THREE.InstancedMesh).instanceMatrix; (i.array as Float32Array).set(p.inst); i.needsUpdate = true; }
    }
    this.at = 0;
  }
  dispose() { for (const o of this.spare.splice(0)) o.dispose(); }
}
