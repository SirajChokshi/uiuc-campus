import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';

const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const FLOORS = groups(GROUP.player, GROUP.ground | GROUP.static | GROUP.prop);
const WALLS = groups(GROUP.player, GROUP.static | GROUP.prop);
export const GAP = 0.4;
const MOST = 24;
const CLIMB = 0.55, GRADE = 0.28;
const BUILT = new Set(['building', 'landmark', 'home', 'stairs', 'ramp', 'static', 'interior']);

export interface Walker { readonly feet: V3; readonly vel: V3; readonly grounded: boolean; readonly underground: boolean; readonly collider: RAPIER.Collider }

export class Flight {
  readonly heights = new Float64Array(MOST + 1);
  first = 0; end = 0;
  ux = 0; uz = 0;
  private physics: Physics;
  private body: Walker;
  private hit: RAPIER.Collider | null = null;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private noGround = (c: RAPIER.Collider) => c !== this.physics.ground && c.collisionGroups() >>> 16 !== GROUP.ground;

  constructor(physics: Physics, body: Walker) { this.physics = physics; this.body = body; }

  get rise() { return this.heights[this.end] - this.heights[this.first]; }

  floor(x: number, y: number, z: number) {
    const o = this.ray.origin, d = this.ray.dir; o.x = x; o.y = y + 0.45; o.z = z; d.x = d.z = 0; d.y = -1;
    const h = this.physics.world.castRay(this.ray, 0.9, true, NS, FLOORS, this.body.collider, undefined, this.body.underground ? this.noGround : undefined);
    this.hit = h?.collider ?? null;
    return h && h.timeOfImpact > 0 ? o.y - h.timeOfImpact : NaN;
  }

  private built(c: RAPIER.Collider) {
    if (c === this.physics.ground || c.parent()) return false;
    const t = this.physics.tagOf(c);
    return t?.kind === 'ground' ? !!t.id : BUILT.has(t?.kind ?? '');
  }

  follow(f: V3, ux: number, uz: number, lead: number, whole = false, outdoors = false) {
    const H = this.heights, o = this.ray.origin, d = this.ray.dir, n = whole ? 20 : lead + 4;
    this.ux = ux; this.uz = uz;
    o.x = f.x; o.y = f.y + 1.2; o.z = f.z; d.x = ux; d.z = uz; d.y = 0;
    const wall = this.physics.world.castRay(this.ray, n * GAP, true, NS, WALLS, this.body.collider)?.timeOfImpact ?? n * GAP;
    H[0] = this.floor(f.x, f.y, f.z);
    if (Number.isNaN(H[0])) H[0] = f.y;
    let steps = 0, found = false;
    for (let i = 1; i <= n && i * GAP <= wall + 1e-6; i++) {
      const dy = (H[i] = this.floor(f.x + ux * i * GAP, H[i - 1], f.z + uz * i * GAP)) - H[i - 1];
      if (Number.isNaN(dy)) break;
      if (Math.abs(dy) > 0.04 && !(outdoors && !found && !this.built(this.hit!))) {
        if (steps && dy * this.rise < 0) break;
        if (!steps++) this.first = i - 1;
        this.end = i;
        const rise = Math.abs(this.rise);
        if (steps >= 3 && rise >= CLIMB && rise / ((i - this.first) * GAP) >= GRADE) { found = true; if (!whole) return true; }
      } else if (steps ? i - this.end > 1 : i > lead) break;
    }
    return found;
  }
}
