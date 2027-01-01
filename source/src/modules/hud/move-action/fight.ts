import type { Interaction } from '../../../core/interactions.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx, Services } from '../../../core/types.ts';
import { fightShown } from '../peaceful-hud/block.ts';

type S = Partial<Services>;

export const squaredUp = (S: S) => fightShown() && !!S.player?.melee?.target && S.player.mode === 'foot';

const errands = new WeakSet<Interaction>();
export function errandPrompt(i: Interaction) { errands.add(i); i.play ??= true; return i; }

const OFFER = /^(Start|Replay|Retry|Next|Go to): /;
const WAY = /^(enter|leave|exit|go (to|on|up|down|in|straight|back|through|outside)|go( up| down)?stairs|(take|ride|use) (the )?([\w-]+ )?(stairs?|stairway|staircase|elevator|lift|ramp|escalator|steps|door)\b|walk|return|head|follow|cross|continue|back to|through|climb|descend|ascend|visit)\b/i;
const ESCAPE = /^(Surrender|Stand up|Crouch behind cover|Get in the cab)$/;

export function fitsFight(i: Interaction, S: S) {
  const a = i.action ?? 'interact', rank = i.priority ?? 0;
  if (errands.has(i) || a === 'unstick') return true;
  if (a === 'jump') return !i.at;
  if (a === 'vehicle') return true;
  if (a !== 'interact') return false;
  if (rank >= 4) return true;
  const label = typeof i.label === 'function' ? i.label() : i.label;
  if (ESCAPE.test(label)) return true;
  if (OFFER.test(label)) return false;
  if (rank >= 1 && (S.activities?.active || S.activities?.objective)) return true;
  return WAY.test(label);
}

export function hushInFights(ctx: Ctx) {
  const X = ctx.interactions, S = ctx.services, all = (X as unknown as { items?: Set<Interaction> } | undefined)?.items;
  if (!(all instanceof Set) || typeof X.update !== 'function') return;
  const choose = X.update.bind(X), every = Set.prototype[Symbol.iterator];
  const fitting = function* (at: V3) {
    for (const i of every.call(all)) {
      if (i.at) {
        const p = typeof i.at === 'function' ? i.at() : i.at;
        if (Math.hypot(p.x - at.x, p.z - at.z) > (i.radius ?? 2.5) || Math.abs(p.y - at.y) > 2.5) continue;
      }
      if (typeof i.label === 'function' && i.enabled && !i.enabled()) continue;
      if (fitsFight(i, S)) yield i;
    }
  };
  X.update = (pos, input) => {
    if (!squaredUp(S)) return choose(pos, input);
    all[Symbol.iterator] = (() => fitting(pos)) as typeof every;
    try { choose(pos, input); } finally { delete (all as { [Symbol.iterator]?: unknown })[Symbol.iterator]; }
  };
}
