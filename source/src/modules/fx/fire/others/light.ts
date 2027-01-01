import type { V3 } from '../../../../core/physics.ts';
import type { Fire, FirePatch, FirePose, FireService, FireSpec } from '../api.ts';
import { KINDS, otherPatches, shapeOf, type OtherKind, type OtherSize } from './kinds.ts';
import { keepSmall } from './wisps.ts';

export type OtherAt = (V3 & { yaw?: number }) | ((pose: FirePose) => boolean);
export type OtherOpts = Partial<Omit<FireSpec, 'pose'>> & { yaw?: number; out?: V3 };

const poseOf = (at: OtherAt, yaw: number): FireSpec['pose'] =>
  typeof at === 'function' ? at : { x: at.x, y: at.y, z: at.z, yaw: Number.isFinite(at.yaw) ? at.yaw! : yaw };

const dancing = new Map<Fire, { p: FirePatch; h: number }[]>();

export function stepTongues(t: number) {
  for (const [f, list] of dancing) {
    if (!f.burning) { dancing.delete(f); continue; }
    for (let i = 0; i < list.length; i++) {
      const q = list[i];
      q.p.height = q.h * (1 + 0.14 * Math.sin(t * (5.3 + (i % 3)) + i * 2.1) + 0.08 * Math.sin(t * 9.7 + i * 5.3));
    }
  }
}

export function otherFire(fire: FireService, kind: OtherKind, at: OtherAt, size?: OtherSize, o: OtherOpts = {}): Fire {
  const had = o.owner ? fire.of(o.owner) : null;
  if (had && (o.priority ?? KINDS[kind].spec?.priority ?? 0) <= (had.spec.priority ?? 0)) { had.keep(); return had; }
  const { yaw = 0, out, ...rest } = o, k = KINDS[kind], shape = shapeOf(kind, size);
  const heat = rest.heat ?? k.spec?.heat ?? 1;
  const patches = rest.patches ?? otherPatches(kind, shape, heat, out);
  const spec: FireSpec = { fuel: k.fuel, ...k.spec, ...rest, pose: poseOf(at, yaw), patches: k.kept ? patches.map((p) => ({ ...p })) : patches };
  const f = fire.burn(spec);
  if (kind === 'steam') keepSmall(f, 0.16);
  else if (k.kept && (spec.smoke ?? 0) > 0) keepSmall(f, 0.25);
  else if (kind === 'flare') keepSmall(f, 0.3);
  if (k.kept) dancing.set(f, spec.patches!.filter((p) => p.shape === 'point' && (p.height ?? 0) > 0).map((p) => ({ p, h: p.height! })));
  if (kind === 'explosion') {
    const p: FirePose = { x: 0, y: 0, z: 0, yaw: 0 };
    if (typeof spec.pose !== 'function') Object.assign(p, spec.pose);
    else if (!spec.pose(p)) return f;
    const radius = Math.max(shape.width, shape.length) * 0.5;
    fire.burst({ x: p.x, y: p.y + radius * 0.3, z: p.z }, { fuel: spec.fuel, radius, dir: out, velocity: spec.velocity, tint: spec.tint, floor: spec.floor, density: 1.5, embers: 1.4, smoke: 1.3 });
    fire.smoke({ x: p.x, y: p.y + radius * 0.5, z: p.z }, { radius: radius * 1.1, soot: 0.9, density: 1.3, linger: 1.5, floor: spec.floor });
    f.flare(1);
  }
  return f;
}
