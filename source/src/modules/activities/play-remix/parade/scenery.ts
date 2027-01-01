import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { at } from '../../packs/jobs/roads.ts';
import type { Figure, Shift } from '../../packs/jobs/shift.ts';
import type { ThingOpts } from '../../play-real/api.ts';
import { roster } from '../../play-real/jobs/enrol.ts';
import { questWorld, type QuestSet, type QuestWorld } from '../../play-world/index.ts';

export type Piece = { kind: 'prop'; o: THREE.Object3D; at: XZ } | { kind: 'car'; v: Vehicle } | { kind: 'person'; f: Figure };

const corridor = (p: Path, r: number) => ({ path: p.points.filter((_, i) => i % 5 === 0 || i === p.points.length - 1).map((q) => q.at), r });

export class Scenery {
  private sh: Shift<unknown>; private w: QuestWorld; private set: QuestSet; private n = 0; private offs: (() => void)[] = [];
  constructor(sh: Shift<unknown>, routes: Path[]) {
    this.sh = sh; this.w = questWorld(sh.s.ctx);
    const p = routes[0], a = p.points[0].at, b = p.points[p.points.length - 1].at;
    this.set = this.w.take({ key: 'parade', area: corridor(p, 30), layout: [a, b].flat().map(Math.round).join() });
    for (const r of routes) this.set.clear({ parked: true, traffic: 'closed', buses: true, stay: false }, corridor(r, 9));
    sh.s.cleanup(() => { for (const off of this.offs) off(); });
  }

  keepAlive(l: { update(dt: number): void; readonly alive: boolean; dispose(): void }) {
    const me = () => at(this.sh.s.ctx.camera.position);
    this.set.keep('looks', { build: () => l, drop: (q) => q.dispose(), idle: (q, dt) => q.update(dt), alive: (q) => q.alive, at: me, blocks: false, after: 'stay', real: false, reuse: () => false });
  }

  seen(p: XZ) { return dist(p, this.sh.here) < 40 || this.w.seen(p, 3); }
  unseen(p: XZ, fn: () => void) { const off = this.w.unseen(p, fn, 3); this.offs.push(off); return off; }

  place(o: THREE.Object3D, p: XZ, yaw = 0, thing?: ThingOpts) {
    const g = this.sh.s.ground(p);
    o.position.set(g.x, g.y, g.z); o.rotation.y = yaw;
    this.sh.root.add(o);
    if (thing) roster(this.sh.s.ctx)?.prop(o, { kind: 'scenery', activity: this.sh.s.activity, ...thing });
    return o;
  }

  leave(p: Piece) {
    const sh = this.sh;
    switch (p.kind) {
      case 'prop': {
        if (!p.o.parent) return;
        if (!this.set.held || sh.s.sites.onRoadway(p.at)) { sh.leaveProp(p.o); return; }
        this.set.root.attach(p.o);
        this.set.keep(`p${++this.n}`, { build: () => p.o, drop: (o) => o.removeFromParent(), at: p.at, reuse: () => false, alive: (o) => !!o.parent, blocks: false });
        return;
      }
      case 'car': sh.leaveCar(p.v); return;
      case 'person': sh.linger(() => p.f.p, () => sh.drop(p.f)); return;
      default: { const never: never = p; void never; }
    }
  }
  leaveProp(o: THREE.Object3D) { this.leave({ kind: 'prop', o, at: at(o.position) }); }
}
