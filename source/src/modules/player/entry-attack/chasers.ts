import type { Offered } from '../brawl/lend.ts';
import type { Field } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { pick, type Mark } from '../melee/rules.ts';

type Target = Mark & { foe?: Foe; offered?: Offered; officer?: { readonly state: string } };

const SPARE = 25;

const chases = (t: Target) => t.officer?.state === 'chase';

export function preferChaser<T extends Target>(F: Field, mark: T | null, marks: readonly T[], aim: number, counter: boolean): T | null {
  if (counter || F.guarding || !marks.some(chases) || !(F.ctx.services.police?.level > 0) || F.ctx.state.health < SPARE) return mark;
  if (mark && ((mark.foe && !mark.foe.timid) || mark.offered?.opts.civilian === false)) return mark;
  const me = F.player.position, steered = F.wish()[2] > 0;
  const seen = (t: Mark) => F.ground.clearLine({ x: me.x, y: me.y + 1.2, z: me.z }, { x: t.x, y: t.y + 1.2, z: t.z });
  const ranked = marks.map((t) => (chases(t) ? { ...t, hostile: true } : t));
  let best = pick(me, aim, ranked, null, steered, seen);
  if (!best && !steered) best = pick(me, aim === F.player.yaw ? F.player.cameraYaw : F.player.yaw, ranked.filter((t) => t.hostile), null, false, seen);
  return best && chases(best) ? marks[ranked.indexOf(best)] : mark;
}
