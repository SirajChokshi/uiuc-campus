import { Matrix4, MathUtils, Vector3 } from 'three/webgpu';
import { GROUP } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { RideState } from './api.ts';
import type { Glows } from './glow.ts';
import type { Car } from './vehicle.ts';

const WIDTH = 0.5, FLAT = 1.3, REACH = 8;
const from = { x: 0, y: 0, z: 0 }, DOWN = { x: 0, y: -1, z: 0 };
const m = new Matrix4(), up = new Vector3(), right = new Vector3(), back = new Vector3();

export class RideShadow {
  private ctx: Ctx;
  private ride: Readonly<RideState> | null | undefined;
  private down = new WeakSet<Car>();
  private rest = 0;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  begin() { this.ride = this.ctx.services.vehicles?.ride; }

  cast(glows: Glows, v: Car, base: Matrix4, k: number) {
    if (this.ride === undefined) return false;
    const own = this.ride?.vehicle === v ? this.ride : null;
    const roll = own ? own.lean : v.roll, a = Math.abs(roll), hop = !!own?.hopping;
        if (own?.fallen || a > 0.9) this.down.add(v);
    else if (a < 0.15 && this.down.has(v)) this.down.delete(v);
    const tipped = this.down.has(v) || (v.driver === 'none' && a > 0.4);
    if (!tipped && !own) return false;

    const { x, y, z } = v.position;
    from.x = x; from.y = y + 0.3; from.z = z;
    const hit = this.ctx.physics.raycast(from, DOWN, REACH, GROUP.ground | GROUP.static);
    const floor = hit?.point.y ?? this.ctx.services.world?.groundY(x, z, y) ?? this.ctx.geo.height(x, z);
    if (!tipped && !hop) { this.rest = MathUtils.clamp(y - floor, -0.05, 0.15); return false; }

    const drop = MathUtils.clamp(y - floor - (hop ? this.rest : 0), 0, hop ? REACH : 0.5);
    const air = hop ? MathUtils.smoothstep(drop, 0, 1.2) : 0;
    const tip = tipped ? MathUtils.smoothstep(a, 0.2, FLAT) : 0, reach = Math.sin(roll) * v.spec.h;

    const e = base.elements;
    if (hop && hit && hit.normal.y > 0.7) up.set(hit.normal.x, hit.normal.y, hit.normal.z); else up.set(e[4], e[5], e[6]);
    right.set(e[0], e[1], e[2]).projectOnPlane(up).normalize();
    back.crossVectors(right, up);
    m.makeBasis(right, up, back);
    const shift = -0.5 * reach * tip;
    m.setPosition(x + right.x * shift, y - drop + right.y * shift, z + right.z * shift);

    const fade = hop ? (1 - 0.45 * air) * (1 - MathUtils.smoothstep(drop, 2, 6)) : 1;
    const w = (WIDTH + 0.6 * Math.abs(reach) * tip) * (1 + 0.35 * air);
    glows.shadow(m, w, v.spec.l * (1 + 0.08 * air), k * fade);
    return true;
  }
}
