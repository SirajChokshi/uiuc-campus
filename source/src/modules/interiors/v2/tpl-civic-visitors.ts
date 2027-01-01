import type { InteriorRoom } from '../api.ts';

export type Visitors = 'seated' | 'calm' | 'rehab';
const told = new WeakMap<InteriorRoom, Visitors>();
export const settleVisitors = (r: InteriorRoom, v: Visitors) => { told.set(r, v); };
export const visitorsOf = (r: InteriorRoom) => told.get(r);

export function quieted<U extends { per: number; max: number; seated: number; roam: number; chat: number; host?: unknown }>(r: InteriorRoom, u: U | null): U | null {
  const who = told.get(r);
  if (!u || !who) return u;
  if (who === 'rehab') return { ...u, per: 45, max: 5, seated: 0.4, roam: 0, chat: 0, ...('trade' in u ? { floor: true, host: 'work', outfit: 'casual', acts: ['stretch', 'stretch', 'catch_breath', 'idle'], hours: 'office', trade: 'medical', staffed: undefined } : {}) } as U;
  const still = { ...u, seated: 1, roam: 0, chat: 0, ...('floor' in u ? { floor: false } : {}), ...(u.host === 'work' ? { host: undefined } : {}) };
  return who === 'calm' ? { ...still, max: Math.min(u.max, 1), host: undefined, ...('trade' in u ? { trade: 'plain' } : {}) } : still;
}
