import { fightShown, wordsShown } from '../peaceful-hud/block.ts';
import { roughPay } from '../peaceful-hud/more.ts';

const RIDER = /^(Tip|Reputation bonus|Level \d+ reward)$/;
const FIND = /^(Discovery|Keepsake|Driving stunts)$/;
const rank = (why: string) => (!why ? 0 : RIDER.test(why) ? 1 : FIND.test(why) ? 2 : 3);

export class Payout {
  private parts = new Map<string, number>();

  add(d: number, reason: string | undefined, joined: boolean) {
    if (!joined) this.parts.clear();
    const why = reason ?? '';
    this.parts.set(why, (this.parts.get(why) ?? 0) + Math.abs(d));
    let best = why;
    for (const [k, v] of this.parts) {
      const by = rank(k) - rank(best);
      if (by > 0 || (by === 0 && v > this.parts.get(best)!)) best = k;
    }
    return best;
  }
}

const books = new WeakMap<object, Payout>();
export function payoutLabel(owner: object, d: number, reason: string | undefined, joined: boolean) {
  if (reason && !fightShown() && (roughPay(reason) || !wordsShown(reason))) reason = undefined;
  let b = books.get(owner);
  if (!b) books.set(owner, (b = new Payout()));
  return b.add(d, reason, joined);
}
