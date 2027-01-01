import type { Gender } from '../../characters/api.ts';
import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import type { Activity, Plan } from '../plan.ts';
import { rngFrom } from '../sites.ts';
import { usable } from './places.ts';

export interface Sample {
  ok: boolean;
  vehicle?: string;
  needsRide: boolean;
  clock: number;
  timed: boolean;
  par?: number;
  from?: XZ;
  metres: number;
  stops: number;
  scripted: boolean;
  pay: number;
  bonus: boolean;
  site?: { name: string; at: XZ };
  speaker?: string;
  gender?: Gender;
  text: string;
}

export const NO_SAMPLE: Sample = { ok: false, needsRide: false, clock: 0, timed: false, metres: 0, stops: 0, scripted: false, pay: 0, bonus: false, text: '' };

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const point = (p: unknown): p is XZ => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

export function readPlan(p: Plan | null | undefined, origin: XZ): Sample {
  const steps = (p?.steps ?? []).filter((s) => s && point(s.at));
  if (!p || !steps.length) return NO_SAMPLE;
  const sc = p.script;
  const from = point(p.from) ? p.from : undefined;
  let cur = from ?? origin, metres = 0, clock = num(p.time), pay = num(p.reward), stops = 0;
  for (const s of steps) {
    const d = dist(cur, s.at);
    metres += d;
    if (d > 8 || s.type !== 'gate') stops++;
    cur = s.at;
    clock += num(s.time);
    pay += num(s.pay);
  }
  if (num(p.course?.length)) metres = p.course!.length;
  const first = steps[0], sited = steps.find((s) => usable(s.site?.name));
  const said = first.intro?.[0] ?? first.done?.[0];
  const speaker = said?.replace(/\s*\((text|phone|radio|call)\)$/i, '').replace(/^text from /i, '').trim();
  const gender = first.npc?.appearance.gender;
  return {
    ok: true, vehicle: p.vehicle?.kind, needsRide: !p.vehicle && steps.some((s) => s.type === 'stop'),
    clock, timed: clock > 0 || !!sc?.timeout, par: num(sc?.par) || undefined, from,
    metres, stops, scripted: !!(sc?.tick || sc?.begin) || steps.some((s) => s.type === 'custom' || !!s.script),
    pay, bonus: num(p.bonus) > 0,
    site: sited?.site ? { name: sited.site.name, at: sited.at } : undefined,
    speaker: speaker && !/^(customer|dispatch|you|your)\b/i.test(speaker) && speaker.length < 32 ? speaker : undefined,
    ...(gender ? { gender } : {}),
    text: steps.slice(0, 3).map((s) => s.text ?? '').join('. '),
  };
}

export class Sampler {
  private done = new Map<string, Sample>();
  private queue: Activity[] = [];
  private queued = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private origin: (a: Activity) => XZ;
  private drained: () => void;
  private now: () => number;
  budget: number;

  constructor(origin: (a: Activity) => XZ, drained: () => void, now: () => number, budget = 3) {
    this.origin = origin; this.drained = drained; this.now = now; this.budget = budget;
  }

  get(id: string) { return this.done.get(id); }
  get pending() { return this.queue.length; }

  private origins = new Map<string, XZ>();
  moved(a: Activity, far: number) { const o = this.origins.get(a.id); return !!o && dist(o, this.origin(a)) > far; }
  forget(id: string) { this.done.delete(id); this.origins.delete(id); }

  take(a: Activity): Sample {
    const had = this.done.get(a.id);
    if (had) return had;
    this.origins.set(a.id, this.origin(a));
    let s = NO_SAMPLE;
    if (typeof a.plan === 'function') {
      try { const o = this.origin(a); s = readPlan(a.plan(o, -1, rngFrom(a.id)), o); } catch (e) { console.warn(`[gigs] ${a.id}`, e); }
    }
    this.done.set(a.id, s);
    return s;
  }

  want(list: readonly Activity[]) {
    for (const a of list) if (!this.done.has(a.id) && !this.queued.has(a.id)) { this.queued.add(a.id); this.queue.push(a); }
    if (!this.queue.length || this.timer !== undefined) return;
    this.slice();
    if (this.queue.length) this.later();
  }

  private slice() {
    const end = this.now() + this.budget;
    do {
      const a = this.queue.shift();
      if (!a) break;
      this.queued.delete(a.id);
      this.take(a);
    } while (this.queue.length && this.now() < end);
  }

  private later() {
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.slice();
      if (this.queue.length) this.later(); else this.drained();
    }, 30);
    (this.timer as { unref?: () => void }).unref?.();
  }
}
