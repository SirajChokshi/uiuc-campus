import { asksOpening, opening } from '../api.ts';

export const PATIENCE = 10;
export const STORY_AFTER = 20;
export const HOME_AFTER = 60;
const ASKED = 3;

export const TURNS = 'roam.turns', DAYLIGHT = 'roam.daylight', LESSONS_DONE = 'roam.lessons', CAR_SHOWN = 'roam.car';

interface Inner { active?: { id?: string; kind?: string } | null; introAt?: number; eco?: { num(k: string): number } }
interface World { time?: number; config?: { params?: URLSearchParams }; state?: { flags?: Record<string, unknown> }; services?: { activities?: unknown } }

const inner = (ctx: World) => ctx.services?.activities as Inner | undefined;
const read = (ctx: World, k: string) => Number(inner(ctx)?.eco?.num?.(k) ?? ctx.state?.flags?.[`activities.${k}`]) || 0;

export const inOpening = (ctx: World) => { const a = inner(ctx)?.active; return a?.id === 'intro' || a?.kind === 'intro'; };

export function openingAhead(ctx: World): boolean {
  if (inOpening(ctx)) return true;
  const at = inner(ctx)?.introAt, now = ctx.time ?? 0;
  if (typeof at === 'number' && Number.isFinite(at) && at >= 0) return at - now <= PATIENCE && now - at <= PATIENCE;
  const q = ctx.config?.params;
  return !!q && asksOpening(q) && now < ASKED && !openingSeen(ctx) && !inner(ctx)?.active;
}

export const openingSeen = (ctx: World) => read(ctx, 'done.intro') > 0 || read(ctx, 'introSeen') > 0;
export const openingSaved = (ctx: World) => opening.saved() || ctx.state?.flags?.['activities.intro.resume'] !== undefined;

export function reloadEnds(ctx: World & { services?: { activities?: { objective?: unknown } } }) {
  const a = inner(ctx) as (Inner & { objective?: unknown }) | undefined;
  if (!a?.objective) return false;
  return !(inOpening(ctx) && ctx.state?.flags?.['activities.intro.resume'] !== undefined);
}

export function newcomer(ctx: World) {
  const flags = ctx.state?.flags ?? {};
  if (read(ctx, 'done.intro')) return false;
  let n = 0;
  for (const k in flags) if (k.startsWith('activities.done.') && Number(flags[k]) > 0) n++;
  return n < 3;
}
