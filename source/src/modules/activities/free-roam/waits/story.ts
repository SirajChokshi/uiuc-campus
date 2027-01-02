import type { XZ } from '../../../../core/data.ts';
import type { Invite } from '../../nhome/turns.ts';
import { hushed } from '../arrival.ts';
import { oweStory, watchRoam } from './roam.ts';
import { openingAhead, openingSeen, STORY_AFTER } from './state.ts';

const AFTER_OPENING = 12;

export interface StorySide {
  ctx: Parameters<typeof openingAhead>[0] & { events: { on(k: 'activity:start', f: (e: { activity: { id: string } }) => void): unknown } };
  eco: { num(k: string): number; set(k: string, v: number | undefined): void };
  chapters: readonly string[];
  done(id: string): boolean;
  begun?(): boolean;
  guided(): boolean;
  calm(): boolean;
  allowed(): boolean;
  send(): void;
}

export function inviteRoamer(s: StorySide) {
  let t = 0, calm = 0, lost = false;
  const owed = () => !s.eco.num('story.invited') && !s.chapters.some(s.done);
  const settle = () => { s.eco.set('story.invited', 1); if (s.eco.num('intro.invite')) s.eco.set('intro.invite', undefined); };
  if (owed() && s.begun?.()) settle();
  oweStory(s.ctx, owed);
  s.ctx.events.on('activity:start', ({ activity }) => { if (s.chapters.includes(activity.id) && owed()) settle(); });
  watchRoam(s.ctx, (dt) => {
    if (!owed()) {
      if (s.eco.num('intro.invite')) s.eco.set('intro.invite', undefined);
      return true;
    }
    if (!s.guided()) return true;
    if (openingAhead(s.ctx) || !s.calm()) { calm = 0; return true; }
    t += dt; calm += dt;
    if (hushed(s.ctx) || calm < 3 || t < (lost || openingSeen(s.ctx) ? AFTER_OPENING : STORY_AFTER) || !s.allowed()) return true;
    settle();
    lost = false; t = 0; calm = 0;
    s.send();
    return true;
  });
  drops.set(s.ctx, (id) => { if (s.chapters.includes(id) || s.chapters.some(s.done)) return; lost = true; s.eco.set('story.invited', undefined); });
}

const drops = new WeakMap<object, (id: string) => void>();
export function keepInvite(ctx: object, i: Invite): Invite {
  if (!drops.has(ctx)) return i;
  return { ...i, lost: (id) => drops.get(ctx)?.(id) };
}
