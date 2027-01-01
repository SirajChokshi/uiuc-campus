
import type { V3 } from '../../../core/physics.ts';
import { Following } from '../blur/frontroom.ts';
import type { Load } from '../hero.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { doorsOf, shutDoors } from '../int-interiors/inner-doors.ts';
import { swap } from './walkin-folk-stand.ts';

type Leaf = { fresh: boolean; shut(): void; update(dt: number, p: V3, sees?: (x: number, y: number, z: number) => boolean): void };

export class EarlyDress {
  private spec: HeroSpec; private load: Load;
  private leaves: Leaf[];
  private t = 0;
  private sees: (x: number, y: number, z: number) => boolean;
  private eye: V3 = { x: 0, y: 0, z: 0 };

  constructor(spec: HeroSpec, load: Load, cast: (o: V3, d: V3, max: number) => number) {
    this.spec = spec; this.load = load;
    this.leaves = doorsOf(spec) as unknown as Leaf[];
    this.sees = (x, y, z) => {
      const o = { x: this.eye.x, y: this.eye.y + 1.2, z: this.eye.z }, dx = x - o.x, dy = y - o.y, dz = z - o.z, d = Math.hypot(dx, dy, dz);
      return d < 0.05 || cast(o, { x: dx / d, y: dy / d, z: dz / d }, d) === Infinity;
    };
  }

  set(at: V3) {
    if (!this.load.group.parent) Following.follow(this.load.group, at, 1.6);
    this.load.panes?.update();
    for (const d of this.leaves) d.fresh = false;
  }

  update(dt: number, p: V3, doors: boolean) {
    this.eye = p;
    if (doors) for (const d of this.leaves) d.update(dt, p, this.sees);
    if ((this.t -= dt) > 0) return;
    this.t = 1;
    if (this.load.panes?.any) this.load.panes.update();
  }

  hold() {
    const undo = this.leaves.flatMap((d) => [swap(d, 'shut', () => {}), swap(d, 'update', () => {})]);
    return () => { for (const u of undo) u(); };
  }

  clear() { if (this.leaves.length && !this.load.group.parent) shutDoors(this.spec); }
}
