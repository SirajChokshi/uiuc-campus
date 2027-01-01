import type { Object3D } from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import { holdGround } from '../../vehicles/njobs/held.ts';

const within = (o: Object3D | null, root: Object3D) => { while (o && o !== root) o = o.parent; return !!o; };

export function holdFor(ctx: Ctx, o: Object3D, w: number, l: number, yaw = 0) {
  holdGround(ctx.services.vehicles, o.position.x, o.position.z, yaw, w, l, () => within(o, ctx.scene));
}
