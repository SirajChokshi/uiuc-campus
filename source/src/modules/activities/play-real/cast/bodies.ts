import type { Object3D } from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance, Character } from '../../../characters/api.ts';
import type { ActivityInfo } from '../../api.ts';
import type { Enrolled, Registry } from '../registry.ts';
import { claim } from './origin.ts';
import { ahead } from './gender.ts';
import { bodyRole, PARLOUR, standIn } from './roles.ts';

export const guessed = new WeakSet<object>();

const RIDING = /^(drive|ride|ride_stand|car_enter|car_exit)$/;

function aboard(ctx: Ctx, o: Object3D) {
  const cars = ctx.services.vehicles?.all;
  if (!cars?.length) return false;
  for (let p = o.parent; p && p !== ctx.scene; p = p.parent) for (let i = 0; i < cars.length; i++) if (cars[i].object === p) return true;
  return false;
}

export function enrolBodies(ctx: Ctx, reg: Registry, added?: (p: Enrolled, from: string) => void): () => void {
  const chars = ctx.services.characters;
  if (typeof chars?.create !== 'function') return () => {};
  const create = chars.create.bind(chars);
  let made: { c: Character; from: string; a: ActivityInfo | null; gone: boolean }[] = [];
  chars.create = (look?: Appearance) => {
    const from = claim(), c = create(from && look && !standIn(look) ? ahead(look, undefined, bodyRole(from, reg.activity()), chars) : look);
    if (!from || !c?.object || standIn(look, (c as { hero?: boolean }).hero)) return c;
    const m = { c, from, a: reg.activity(), gone: false }, dispose = c.dispose;
    if (typeof dispose === 'function') c.dispose = () => { m.gone = true; c.dispose = dispose; dispose.call(c); };
    made.push(m);
    return c;
  };
  return () => {
    if (!made.length) return;
    const list = made; made = [];
    for (const { c, from, a, gone } of list) {
      if (gone || reg.find(c) || c === ctx.services.player?.character) continue;
      const inner = c as { member?: { anim?: { anim?: Anim } } }, now = () => inner.member?.anim?.anim;
      let pose: Anim | undefined;
      const stays = PARLOUR.has(from), spot = c.object.position.clone();
      let face = c.object.rotation.y;
      const resume = () => {
        if (stays) { c.object.position.copy(spot); c.object.rotation.y = face; }
        if (pose) c.play(pose);
      };
      guessed.add(resume);
      const p = reg.person(c, {
        role: bodyRole(from, a), source: from, ...(a ? { activity: a } : {}),
        touchable: () => !(stays && ctx.services.player?.mode === 'locked') && !RIDING.test(now() ?? '') && !aboard(ctx, c.object),
        seize: () => { pose = now(); spot.copy(c.object.position); face = c.object.rotation.y; },
        resume,
      });
      if (p) added?.(p as Enrolled, from);
    }
  };
}
