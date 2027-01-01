import type { RayHit, Tag, V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Ground } from '../melee/footing.ts';

const STATIC = 2;
const RAIL_AT = 0.9, WALL_AT = 1, CHEST = 1.25;
const RAIL = /(^|[_-])(hand|guard|stair|curb)?rail(s|ing)?($|[_-])|fence|balustrade|^(chain|guard|wood|gate)$/;
const WALL = /^(wall|curbwall|parapet|hedge|bridge|screen)$/;
const SCENERY = /^(|static|building|landmark|prop|storefront|infra|solid)$/;
const THIN = 0.5, RUNS = 0.6;

type Rays = { raycast(o: V3, dir: V3, max: number, mask?: number): RayHit | null };
type Place = Partial<Pick<Ctx, 'physics' | 'services'>>;

const o = { x: 0, y: 0, z: 0 }, e = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };

const indoors = (ctx: Place | undefined) => !!(ctx?.services?.interiors?.inside || ctx?.services?.homes?.current);

function cast(R: Rays, x: number, y: number, z: number, dx: number, dz: number, len: number) {
  o.x = x; o.y = y; o.z = z; dir.x = dx; dir.z = dz;
  return len > 0.01 ? R.raycast(o, dir, len, STATIC) : null;
}
function clear(G: Ground, a: V3, b: V3, y: number) {
  o.x = a.x; o.z = a.z; e.x = b.x; e.z = b.z; o.y = e.y = y;
  return G.clearLine(o, e, STATIC);
}
const DRESSED = /^[^:]+:([^:]+):\d+$/;
const kindOf = (t: Tag | undefined) => (t?.kind === 'prop' && t.id ? DRESSED.exec(t.id)?.[1] ?? t.kind : t?.kind ?? '');
const railed = (t: Tag | undefined) => RAIL.test(kindOf(t));

function parapet(R: Rays, a: V3, b: V3, y: number, dx: number, dz: number, d: number) {
  const near = cast(R, a.x, y, a.z, dx, dz, d);
  if (!near || near.dist < 0.02 || !SCENERY.test(kindOf(near.tag))) return false;
  const far = cast(R, b.x, y, b.z, -dx, -dz, d);
  if (!far || far.dist < 0.02 || d - near.dist - far.dist > THIN) return false;
  const mx = (near.point.x + far.point.x) / 2, mz = (near.point.z + far.point.z) / 2;
  for (const s of [-RUNS, RUNS]) {
    const x = mx - dz * s, z = mz + dx * s;
    if (!cast(R, x - dx * 0.6, y, z - dz * 0.6, dx, dz, 1.2)) return false;
  }
  return true;
}

export function railedOff(ctx: Place | undefined, G: Ground, a: V3, b: V3) {
  if (indoors(ctx)) return false;
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  if (d < 0.2) return false;
  const y = Math.max(a.y, b.y), R = ctx?.physics as Rays | undefined;
  if (!R?.raycast) return !clear(G, a, b, y + WALL_AT);
  const dx = (b.x - a.x) / d, dz = (b.z - a.z) / d;
  const low = cast(R, a.x, y + RAIL_AT, a.z, dx, dz, d);
  if (low && low.dist > 0.02 && railed(low.tag)) return true;
  const mid = cast(R, a.x, y + WALL_AT, a.z, dx, dz, d);
  if (!mid || mid.dist < 0.02) return false;
  if (railed(mid.tag) || WALL.test(kindOf(mid.tag))) return true;
  return parapet(R, a, b, y + WALL_AT, dx, dz, d);
}

const EVERY = 0.15, NEAR = 4, AGAIN = 3;
export const PATIENCE = 4;

export class Shut {
  private ctx: Place | undefined;
  private G: Ground;
  private look = 0;
  private next = 0;
  private t = 0;
  private waited = 0;
  out = false;

  constructor(ctx: Place | undefined, G: Ground) { this.ctx = ctx; this.G = G; }

  stops(me: V3, p: V3) { return !clear(this.G, p, me, Math.max(p.y, me.y) + CHEST) || railedOff(this.ctx, this.G, p, me); }

  over(me: V3, p: V3, d: number, led: boolean, dt: number) {
    if ((this.look -= dt) <= 0) { this.look = EVERY; this.out = d < NEAR && d > 0.2 && this.stops(me, p); }
    if (!this.out) {
      if (!led || d >= NEAR) this.t = this.next = 0;
      this.waited = Math.max(0, this.waited - dt);
      return false;
    }
    this.t += dt;
    if (!led) this.waited += dt;
    return this.waited > PATIENCE;
  }

  seeks() {
    if (!this.out || this.t < this.next) return false;
    this.next = this.t + AGAIN;
    return true;
  }
}
