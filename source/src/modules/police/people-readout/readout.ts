
import type { Ctx } from '../../../core/types.ts';
import type { ChaseGauge, ChaseStatus } from '../api.ts';
import { gauge } from '../nhome/gauge.ts';
import type { Chase, Threat } from '../pursuit/api.ts';
import { RESPONSE } from '../wanted.ts';

export const CLEAR = 'Clear of the search';

export function urgent(was: Threat | string | null, next: Threat | string): Threat | string {
  if (!was) return next;
  return typeof was === 'string' && typeof next !== 'string' ? next : was;
}

export const outranks = (t: Threat | string, g: ChaseGauge | undefined) => typeof t !== 'string' || !g?.threat;

export function unsay(c: Chase, outside: boolean | null) {
  if (outside === false && c.status.help === CLEAR) c.status.help = undefined;
}

export function sayClear(c: Chase, outside: boolean | null) {
  const s = c.status, w = c.h.wanted;
  if (outside && !s.help && w.searching && !w.gaveUp && !c.h.indoors) s.help = CLEAR;
}

interface Stock { report?(): void; scrambleOn?: boolean; holding?: boolean; rate?: number }

export function follow(c: Chase, on: () => boolean) {
  const ctx: Ctx = c.ctx, t = c.tac as unknown as Stock;
  ctx.events?.on?.('police:search', (e) => {
    const w = c.h.wanted, s: ChaseStatus = c.status;
    if (!on() || !w.level || c.h.indoors || e.searching !== w.searching || (s.state === 'searching') === w.searching) return;
    if (typeof t.report === 'function') t.report();
    else {
      s.state = w.searching ? 'searching' : c.h.seen ? 'chasing' : 'losing';
      if (w.searching && (t.rate ?? 0) > 0) s.left = ((1 - w.escape) * RESPONSE[w.level].cooldown) / t.rate!;
    }
    s.help = s.warn = undefined;
    if (s.gauge && typeof t.report === 'function') {
      if (!w.searching && 'scrambleOn' in t) t.scrambleOn = w.level >= 3 && ctx.services.player.mode === 'foot' && c.h.everSeen && !w.gaveUp && !ctx.services.activities?.active;
      gauge(c.tac);
    }
  });
}

const TIMELY: Record<string, number> = {
  'squad-parallel': 3, cutoff: 5, 'cordon-round': 3, 'ride-exit': 4, 'ride-post': 2.5, 'swap-pass': 3, baited: 4,
};
export const SOON = 2.5;
const KEEP = 5;

export interface Lesson { key: string; text: string; s: number; at: number; search?: boolean; mode?: string }

const timely = (key: string) => TIMELY[key] !== undefined;

export function meant(c: Chase, key: string, text: string, s: number): Lesson {
  return { key, text, s, at: c.ctx.time, search: !!c.h.wanted.searching, mode: c.ctx.services.player.mode };
}

const fits = (c: Chase, l: Lesson) => l.search === !!c.h.wanted.searching && l.mode === c.ctx.services.player.mode;

export function again(c: Chase, list: Lesson[], key: string, text: string) {
  const l = list.find((o) => o.key === key);
  if (!l) return false;
  Object.assign(l, meant(c, key, text, l.s));
  return true;
}

export function due(c: Chase, list: Lesson[], since: number, gap: number, wait: number): Lesson | null {
  const now = c.ctx.time;
  for (let i = list.length - 1; i >= 0; i--) {
    const l = list[i], age = now - l.at, life = TIMELY[l.key];
    if (age < 0 || (life !== undefined ? age >= life || !fits(c, l) : age >= wait * KEEP)) list.splice(i, 1);
  }
  if (!list.length) return null;
  let i = since >= SOON ? list.findIndex((l) => timely(l.key) && fits(c, l)) : -1;
  if (i < 0 && since >= gap) i = list.findIndex((l) => fits(c, l) && !c.idle);
  return i < 0 ? null : list.splice(i, 1)[0];
}

export function room(c: Chase, list: Lesson[], most: number) {
  if (list.length < most) return true;
  const i = list.findIndex((l) => !fits(c, l));
  if (i < 0) return false;
  list.splice(i, 1);
  return true;
}
