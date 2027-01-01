import { chased } from '../peaceful-cabby/index.ts';
import { fareSeat } from '../peaceful-cabby/booked.ts';
import { reach } from '../../../core/hillclimb/walkin-folk-reach.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Cabin } from '../../vehicles/api.ts';
import type { Pack } from '../packs.ts';

export const GET_OUT = 'Get out of your ride first';

type Old = { abort?(why?: string): void };
type Director = { canStart?(): boolean; packs?: (Pack & { cabsProbe?: Old })[]; cabs?: Old };
type HudApp = { travelBlock?(): string };

export function holdAboard(ctx: Ctx, aboard: () => boolean, refuse: (why: string) => unknown) {
  const S = ctx.services, A = S.activities as Director | undefined;
  const first = () => aboard() && !chased(S.police?.level) && !S.transit?.riding && ctx.state.health > 0;
  if (A && typeof A.canStart === 'function') {
    const can = A.canStart;
    A.canStart = function () {
      if (!first()) return can.call(this);
      refuse(GET_OUT);
      return false;
    };
  }
  const app = reach<{ app?: HudApp }>(ctx, 'hudoverlay')?.app;
  if (app && typeof app.travelBlock === 'function') {
    const block = app.travelBlock;
    app.travelBlock = function () {
      const why = block.call(this);
      return why && first() ? GET_OUT : why;
    };
  }
}

export function keepSeats(cabin: Cabin | undefined, who: object) {
  if (!cabin) return () => {};
  const own = Object.hasOwn(cabin, 'claim'), claim = cabin.claim;
  const kept: Cabin['claim'] = (by, role, wish) => (by !== who && role === 'fare' && !wish ? null : by === who ? fareSeat(cabin, claim.call(cabin, by, role, wish), who) : claim.call(cabin, by, role, wish));
  cabin.claim = kept;
  return () => {
    if (cabin.claim !== kept) return;
    if (own) cabin.claim = claim; else delete (cabin as Partial<Cabin>).claim;
  };
}

const OLD_PROMPTS = new Set(['Hail cab', 'Get in the cab']);

function oldPrompt(i: Interaction) {
  if (typeof i.label === 'string') return OLD_PROMPTS.has(i.label);
  if (i.at || i.priority !== 5) return false;
  const l = i.label();
  return i.action === 'vehicle' ? l === 'Get out' || l === 'Stop here' : l === 'Ride options' || l === 'Choose destination';
}

export function retireCabs(ctx: Ctx, keep: readonly Interaction[] = []) {
  const A = ctx.services.activities as Director | undefined;
  if (!A) return false;
  const pack = Array.isArray(A.packs) ? A.packs.find((p) => p && 'cabsProbe' in p) : undefined;
  const old = pack?.cabsProbe ?? A.cabs;
  if (!pack && !old) return false;
  try { old?.abort?.(); } catch (e) { console.warn('[cabby]', e); }
  if (pack) { pack.update = undefined; pack.app = undefined; pack.cabsProbe = undefined; }
  delete A.cabs;
  const items = (ctx.interactions as unknown as { items?: Set<Interaction> }).items;
  if (items instanceof Set) for (const i of [...items]) {
    let mine = false;
    if (keep.includes(i)) continue;
    try { mine = oldPrompt(i); } catch {   }
    if (mine) { i.enabled = () => false; items.delete(i); }
  }
  return true;
}
