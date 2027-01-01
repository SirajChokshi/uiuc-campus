
import type * as THREE from 'three/webgpu';

export const OUT_S = 5;
export const OUT_M = 30;

type Held = (o: THREE.Object3D) => boolean;
interface Home { here: unknown; away(x: number, z: number): number }
type Root = THREE.Object3D & { detailOf?: Home };

export class KeptHome {
  readonly stats = { spared: 0 };
  private scene: THREE.Object3D;
  private late: { held?: Held };
  private mine = new WeakSet<Held>();
  private home: Root | null = null;
  private left = -Infinity;
  private now = 0;
  private x = 0;
  private z = 0;

  constructor(scene: THREE.Object3D, late: { held?: Held }) { this.scene = scene; this.late = late; }

  follow(p: { x: number; z: number }, now: number) {
    this.now = now; this.x = p.x; this.z = p.z;
    this.find();
  }

  join() {
    const held = this.late.held;
    if (!held || this.mine.has(held)) return;
    const mine: Held = (o) => {
      if (!held(o)) return false;
      if (!this.holds(o)) return true;
      this.stats.spared++;
      return false;
    };
    this.mine.add(mine);
    this.late.held = mine;
  }

  private find() {
    const was = this.home?.detailOf;
    if (!was?.here) for (const o of this.scene.children as Root[]) if (o.detailOf?.here) { this.home = o; break; }
    if (this.home?.detailOf?.here) this.left = this.now;
  }

  private holds(o: THREE.Object3D) {
    this.find();
    const h = this.home?.detailOf;
    if (!h || (!h.here && (this.now - this.left > OUT_S || h.away(this.x, this.z) > OUT_M))) return false;
    while (o.parent && o.parent !== this.scene) o = o.parent;
    return o === this.home;
  }
}
