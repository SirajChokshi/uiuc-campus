import type { Interaction, Interactions } from '../../../core/interactions.ts';
import type { Ctx } from '../../../core/types.ts';
import { CATALOGS } from '../../activities/goods.ts';
import { idlePastime } from '../ncarin2/pastimes.ts';

interface Hunt { readonly level: number; readonly searching: boolean; readonly arrest?: number }

export function hunted(p: Hunt | null | undefined) {
  return !!p && p.level > 0 && (!p.searching || (p.arrest ?? 0) > 0);
}

const SHOPS = [...new Set(Object.values(CATALOGS).map((c) => `${c.verb} `))];
const PASTIME = /^(Say hi$|Sit\b|Take a seat|Toss a nut|High five$|Take their photo$|Answer "|Answer the cheer|Request a song|Listen to a ghost story|Rub .+ for luck$)/;

export function pastime(i: Interaction) {
  if ((i.action ?? 'interact') !== 'interact') return false;
  const rank = i.priority ?? 0;
  if (rank > 2) return false;
  const label = typeof i.label === 'function' ? i.label() : i.label;
  if (/^(Start|Replay): /.test(label)) return true;
  if (rank >= 1) return false;
  return PASTIME.test(label) || idlePastime(label) || SHOPS.some((v) => label.startsWith(v));
}

export function withholdPastimes(ctx: Ctx) {
  const I: Interactions = ctx.interactions, S = ctx.services;
  I.withhold = (i) => hunted(S.police) && !S.homes?.current && pastime(i);
}
