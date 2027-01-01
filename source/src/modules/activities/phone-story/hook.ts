import type { XZ } from '../../../core/data.ts';
import { allows } from '../../../core/peaceful.ts';
import type { ActivitiesService } from '../api.ts';
import { handOff, type Invite } from '../nhome/turns.ts';
import { readKept, takeUnfinished } from '../nsave/unfinished.ts';
import { idAllowed } from '../peaceful-missions/saves.ts';
import type { PackHost } from '../packs.ts';
import { quietHeld, skipItems } from '../play-story/bridge.ts';
import { nightOwed } from '../play-story/morning.ts';
import { link, texterFor, type StoryChapter, type StoryPort } from './link.ts';

interface Loop {
  guided?: boolean; going?: boolean; gap?: number; idle?: number; celebrating?: boolean;
  endedAt?: XZ; calledAt?: XZ; seenMark?: XZ | null; passed?: Set<string>;
  lead?: { a: { id: string }; view?: { eyebrow?: string } };
  nudge?: { readonly on: boolean };
  b?: { free?(): boolean };
}
type Inner = ActivitiesService & { flow?: Loop; introAt?: number; enRoute?: boolean };

const HANDOFF_HOLD = 60;

export function storyPort(h: PackHost, chapters: readonly { id: string }[], places: readonly (string | undefined)[]): StoryPort | null {
  const list: StoryChapter[] = [];
  for (const [i, c] of chapters.entries()) {
    const a = h.activities.find((q) => q.id === c.id);
    if (!a) return null;
    list.push({ id: a.id, name: a.name, about: a.description, at: [a.at[0], a.at[1]], reward: a.reward, place: places[i] ?? '' });
  }
  const ctx = h.ctx, A = () => ctx.services.activities as Inner | undefined, flow = () => A()?.flow;
  const retryable = (id: string) => A()?.retryable?.id === id;
  const unfinished = () => {
    const id = readKept(ctx.state.flags['activities.unfinished'])?.id ?? '';
    return !h.active && list.some((c) => c.id === id) ? id : '';
  };
  return {
    ctx, chapters: list,
    completions: (id) => h.completions(id),
    recall: (k) => h.eco.num(`story.${k}`),
    nightOwed: () => nightOwed(h.eco),
    opening() {
      if (h.active?.id === 'intro' || (A()?.introAt ?? -1) >= 0) return 'ahead';
      return h.completions('intro') || h.eco.num('introSeen') || h.eco.num('story.invited') ? 'over' : 'none';
    },
    introduced: () => h.completions('intro') > 0 && /transfer student/i.test(h.activities.find((q) => q.id === 'intro')?.description ?? '') && Math.hypot(h.here[0] - list[0].at[0], h.here[1] - list[0].at[1]) < 300,
    get guided() { return !!flow()?.guided; },
    suggestions: () => flow()?.nudge?.on ?? true,
    active: () => h.active?.id ?? '',
    enRoute: () => !!A()?.enRoute,
    blocked() {
      const S = ctx.services;
      if ((S.police?.level ?? 0) > 0) return allows('police') ? 'Lose the police first' : 'Not right now';
      if (S.transit?.riding) return 'Get off the bus first';
      if (h.active && !A()?.enRoute) return 'Finish what you’re doing first';
      const f = flow();
      return f?.going || f?.b?.free?.() === false ? 'Not right now' : '';
    },
    busy: () => !!flow()?.celebrating || quietHeld(),
    walkable() { const v = h.car; return !v ? 200 : v.kind === 'bike' || v.kind === 'scooter' ? 500 : 900; },
    unfinished, retryable,
    resumes: (id) => idAllowed(id) && ctx.state.flags[`activities.story.cp.${id}`] !== undefined,
    go(id) {
      const f = flow();
      if (!idAllowed(id)) return;
      if (retryable(id) && A()?.retry?.()) return;
      if (f?.lead?.a.id === id && unfinished() === id && takeUnfinished(f)) return;
      h.start(id, true);
    },
    wayPast(id) {
      if (!retryable(id)) return null;
      const item = skipItems(id, () => !!A()?.retry?.())[0];
      return item?.run ? () => item.run!() : null;
    },
    hold(secs) {
      const f = flow();
      if (!f) return;
      if (f.lead && f.lead.view?.eyebrow !== 'Left unfinished') f.lead = undefined;
      f.endedAt = f.calledAt = undefined;
      f.idle = 0; f.gap = Math.max(f.gap ?? 0, secs);
    },
    chosen(id) {
      const f = flow();
      if (!f) return;
      f.seenMark = ctx.state.waypoint;
      f.endedAt = f.calledAt = undefined;
      f.passed?.add(id);
      if (f.lead?.a.id === id && f.lead.view?.eyebrow !== 'Left unfinished') { f.lead = undefined; f.idle = 0; f.gap = Math.max(f.gap ?? 0, 60); }
      if (h.eco.num('story.wp')) h.eco.set('story.wp', undefined);
    },
  };
}

export function linkStory(h: PackHost, chapters: readonly { id: string }[], bases: readonly { stop: { name: string } }[]) {
  try { link().port = storyPort(h, chapters, bases.map((b) => b.stop.name)) ?? undefined; } catch (e) { console.warn('[story] phone', e); link().port = undefined; }
}

export function textInvite(h: PackHost, i: number) {
  const t = texterFor(h.ctx);
  if (!t) return false;
  try { return t.invite(i); } catch (e) { console.warn('[story] phone', e); return false; }
}

export function handOffText(h: PackHost, i: Invite) {
  if (!texterFor(h.ctx)) return handOff(h.ctx, i);
  return handOff(h.ctx, { ...i, id: '', mark: () => {}, tell: () => { link().port?.hold(HANDOFF_HOLD); i.tell(); } });
}
