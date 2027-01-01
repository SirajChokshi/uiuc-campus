import { yawForward, type Geo } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER, type Physics } from '../../../core/physics.ts';
import type { Kind, Variant } from '../catalog.ts';
import type { Item } from '../layout.ts';
import { gearBlock, juts, passable } from '../move-green/wallgear.ts';

const FIRM = new Set<Kind>(['cart', 'litter_bin', 'crates']);
const PASS = 1.2;
const WALKERS = groups(GROUP.prop, GROUP.player);

export function firm(it: Item, v: Variant, geo: Pick<Geo, 'buildingAt'>) {
  if (!FIRM.has(it.kind)) return false;
  if (!it.host) return true;
  const [fx, fz] = yawForward(it.yaw);
  for (const o of [0.6, PASS]) if (geo.buildingAt(it.x + fx * (v.d / 2 + o), it.z + fz * (v.d / 2 + o))) return false;
  return true;
}

export class Footing {
  private physics: Physics;
  private geo: Pick<Geo, 'buildingAt'>;
  private cols = new Map<Item, RAPIER.Collider>();
  private known = new WeakMap<Item, boolean>();

  constructor(physics: Physics, geo: Pick<Geo, 'buildingAt'>) { this.physics = physics; this.geo = geo; }

  get size() { return this.cols.size; }

  update(items: readonly Item[], list: readonly Variant[], x: number, z: number, reach: number) {
    const live = new Set<Item>();
    for (const it of items) {
      if (Math.abs(it.x - x) > reach || Math.abs(it.z - z) > reach) continue;
      const v = list[it.model], gear = !FIRM.has(it.kind);
      if (gear && !juts(it, v)) continue;
      let ok = this.known.get(it);
      if (ok === undefined) this.known.set(it, (ok = gear ? passable(this.physics, this.geo, it, v) : firm(it, v, this.geo)));
      if (!ok) continue;
      live.add(it);
      if (this.cols.has(it)) continue;
      if (gear) { this.cols.set(it, gearBlock(this.physics, it, v)); continue; }
      const w = v.w * 0.85, d = v.d * 0.85, h = v.h;
      const desc = RAPIER.ColliderDesc.cuboid(w / 2, (h + 0.3) / 2, d / 2).setTranslation(it.x, it.y + (h - 0.3) / 2, it.z)
        .setRotation({ x: 0, y: Math.sin(it.yaw / 2), z: 0, w: Math.cos(it.yaw / 2) });
      const c = this.physics.addStatic(desc, { kind: it.kind, id: `streetlife:${Math.round(it.x * 10)},${Math.round(it.z * 10)}` }, GROUP.prop);
      c.setCollisionGroups(WALKERS);
      this.cols.set(it, c);
    }
    for (const [it, c] of this.cols) if (!live.has(it)) { this.physics.remove(c); this.cols.delete(it); }
  }
}
