import type { Ctx } from '../../../../core/types.ts';
import type { AnchorPlace } from '../../../indoorlife/api.ts';
import { hourText, inHours } from '../../lore.ts';
import { promptFor } from '../../njobs/hours.ts';
import type { Ritual } from '../../plan.ts';
import type { Shop } from '../../sites.ts';

const REST = 120;

const clock = (s: number) => { const n = Math.ceil(s); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };

export class RiteRest {
  private done = new Map<string, number>();
  private ctx: Ctx;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  note(r: Ritual) { this.done.set(r.lore.id, this.ctx.time + REST); }

  why(r: Ritual, busy: boolean) {
    const { ctx } = this, l = r.lore;
    if (l.hours && !inHours(l.hours, ctx.services.env?.time ?? 12)) return `Only ${l.time || 'later'}, from ${hourText(l.hours[0])}`;
    if (busy) return 'After your current activity';
    const kept = (ctx.services.activities as { journal?: { done?: Map<string, number> } } | undefined)?.journal?.done ?? this.done;
    const left = (kept.get(l.id) ?? -1) - ctx.time;
    return left >= 0 ? `Done for now, again in ${clock(left)}` : '';
  }
}

export function shutText(s: Shop) {
  const said = promptFor([s], ''), at = said.indexOf(': closed');
  return at < 0 ? '' : `C${said.slice(at + 3)}`;
}

export function leadText(name: string, rite: boolean, there: boolean) {
  if (there) return rite ? 'This is the spot' : `You're at ${name}`;
  return rite ? 'Follow the arrows to the spot' : `Follow the arrows to ${name}`;
}

export function welcome(act: string, room: string, floor: string, menu: string) {
  const what = act.replace(/ for luck$/, ''), where = `${room}${floor ? ` (${floor})` : ''}`;
  const Menu = `${menu[0].toUpperCase()}${menu.slice(1)}`;
  return /^Rub /.test(act) ? `${what} in ${where}. ${Menu} shows the way` : `${what.replace(/[.!]+$/, '')}. Head to ${where}; ${menu} shows the way`;
}

export const listable = (p: AnchorPlace | null) => !!p && !p.absent;
