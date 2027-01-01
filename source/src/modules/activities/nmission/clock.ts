
interface Config { capture?: boolean; params?: URLSearchParams }

export const START = 12;
export const PACE = 30;

export function played(c: Config | undefined) {
  const q = c?.params;
  if (!q) return false;
  return q.has('guide') || (!c.capture && !q.has('noguide') && !q.has('perf'));
}
export const startHour = (c: Config | undefined) => (played(c) ? START : 15.75);
export const clockPace = (c: Config | undefined) => (played(c) ? PACE : 60);

export interface Hours {
  at: number;
  from: number;
  to: number;
  until: number;
}

export const OPENING: Hours = { at: START, from: 8, to: 15.5, until: 16 };
export const GRACE = 20 * 60;

export const CHAPTER_HOURS: Record<string, Hours> = {
  'story-1': { at: 13.5, from: 9, to: 16.5, until: 17 },
  'story-2': { at: 14.5, from: 9, to: 17, until: 17.25 },
  'story-3': { at: 11.5, from: 9, to: 17.25, until: 17.5 },
  'story-4': { at: 16, from: 9, to: 17.5, until: 17.75 },
  'story-5': { at: 9.5, from: 8, to: 11, until: 11.75 },
};

export const fits = (h: Hours, hour: number) => hour >= h.from && hour <= h.to;

export function share(hour: number, until: number) {
  const left = until - hour;
  return left >= 1.5 ? 1 : left <= 0.02 ? 0 : left / 1.5;
}

export function chosen(before: number, now: number) {
  const d = (((now - before) % 24) + 36) % 24 - 12;
  return d < -0.01 || d > 1.05;
}

export type Brake = (hour: number, hours: number, dt: number, skipping: boolean) => number;
const brakes = new WeakMap<object, Brake>();
export const setBrake = (env: object, b: Brake | undefined) => { if (b) brakes.set(env, b); else brakes.delete(env); };
export const braked = (env: object, hour: number, hours: number, dt: number, skipping: boolean) => { const b = brakes.get(env); return b ? b(hour, hours, dt, skipping) : hours; };
