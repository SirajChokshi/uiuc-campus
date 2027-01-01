import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { AgilePose } from '../../characters/api.ts';
import type { Doorway } from '../bugwalk/rebound.ts';

const ID = { x: 0, y: 0, z: 0, w: 1 };
const NO_SENSORS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const WALLS = groups(GROUP.player, GROUP.static | GROUP.prop);
const ENTERS = /^(enter|go (in|inside|through|home))\b/i;
const LOOK = 2.2, BRAKE = 14;
const ARRIVE = 1.5;
const NEAR = 3;
const SQUARE = 0.8;

interface Prompt { action: string; label: string; item: { at: V3 | (() => V3) | null } }

export class Arrival implements Doorway {
  on = false;
  private physics: Physics;
  private self: RAPIER.Collider;
  private prompts: { readonly active: readonly Prompt[] } | undefined;
  private chest = new RAPIER.Capsule(0.15, 0.25);
  private o: V3 = { x: 0, y: 0, z: 0 };
  private d: V3 = { x: 0, y: 0, z: 0 };
  private pose: AgilePose | null;
  private shown = false;

  constructor(physics: Physics, self: RAPIER.Collider, prompts: { readonly active: readonly Prompt[] } | undefined, pose: AgilePose | null) {
    this.physics = physics; this.self = self; this.prompts = prompts; this.pose = pose;
  }

  private door(): V3 | null {
    const all = this.prompts?.active;
    if (!this.on || !all) return null;
    for (let i = 0; i < all.length; i++) {
      const a = all[i];
      if (a.action !== 'interact' || !a.item.at || !ENTERS.test(a.label)) continue;
      return typeof a.item.at === 'function' ? a.item.at() : a.item.at;
    }
    return null;
  }

  ahead(f: V3, ux: number, uz: number) {
    const at = this.door();
    if (!at || Math.abs(at.y - f.y) > 2.5) return -1;
    const o = this.o, d = this.d;
    o.x = f.x - ux * 0.1; o.y = f.y + 1.3; o.z = f.z - uz * 0.1; d.x = ux; d.z = uz;
    const h = this.physics.world.castShape(o, ID, d, this.chest, 0, LOOK, true, NO_SENSORS, WALLS, this.self);
    const body = h?.collider.parent();
    if (!h || (body && !body.isFixed())) return -1;
    const n = Math.hypot(h.normal1.x, h.normal1.z);
    if (n < 0.7 || Math.abs(h.normal1.x * ux + h.normal1.z * uz) / n < SQUARE) return -1;
    const gap = Math.max(0, h.time_of_impact - 0.15);
    return Math.hypot(f.x + ux * gap - at.x, f.z + uz * gap - at.z) < NEAR ? gap : -1;
  }

  limit(gap: number) { return Math.sqrt(ARRIVE * ARRIVE + 2 * BRAKE * gap); }

  bump() {
    const p = this.pose;
    this.shown = !!p && !p.showing && p.has('wall_bump') && p.play('wall_bump', { seconds: 0.55, fade: 0.06 }) > 0;
    return this.shown;
  }
  cut() { if (this.shown && this.pose?.showing === 'wall_bump') this.pose.stop(0.15); this.shown = false; }
}
