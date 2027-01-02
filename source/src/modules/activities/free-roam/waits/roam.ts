import { hushed } from '../arrival.ts';
import { newcomer, openingAhead, openingSeen, STORY_AFTER, TURNS } from './state.ts';

interface World { time?: number; config?: { params?: URLSearchParams }; state?: { flags?: Record<string, unknown> }; services?: { activities?: unknown } }

const watchers = new WeakMap<object, Set<(dt: number) => boolean>>();

export function watchRoam(ctx: object, f: (dt: number) => boolean) {
  let s = watchers.get(ctx);
  if (!s) watchers.set(ctx, (s = new Set()));
  s.add(f);
}

export function tendRoam(ctx: object, dt: number) {
  const s = watchers.get(ctx);
  if (!s?.size) return;
  for (const f of s) {
    let on = false;
    try { on = f(dt); } catch (e) { console.warn('[activities] free roam', e); }
    if (!on) s.delete(f);
  }
}

export class RoamStart {
  private ctx: World;
  private eco?: { num(k: string): number; set(k: string, v: number): void };
  private t = 0;
  private over = false;
  began = false;
  constructor(ctx: World, eco?: RoamStart['eco']) { this.ctx = ctx; this.eco = eco; }

  due(dt: number, busy: boolean) {
    if (this.over || (this.t += dt) < 1 || busy || openingAhead(this.ctx)) return false;
    this.over = true;
    const flags = this.ctx.state?.flags ?? {};
    const had = this.eco?.num(TURNS) ?? Number(flags[`activities.${TURNS}`]);
    if (had || !newcomer(this.ctx) || (openingSeen(this.ctx) && (this.eco?.num('done.intro') || flags['activities.done.intro']))) return false;
    this.began = true;
    this.eco?.set(TURNS, 1);
    return true;
  }
  opened() { this.over = true; this.eco?.set(TURNS, 1); }
  holds(roamed: number) { return this.began && (roamed < STORY_AFTER || hushed(this.ctx)) && owed.get(this.ctx)?.() === true; }
}

const owed = new WeakMap<object, () => boolean>();
export const oweStory = (ctx: object, f: () => boolean) => { owed.set(ctx, f); };
export const storyOwed = (ctx: object) => owed.get(ctx)?.() ?? true;
