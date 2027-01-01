
export const CABBY_SETTLE = 120, GIGS_SETTLE = 360;
export const APART = 240;
export const CALM = 20;
export const EVERY = 15 * 60;
export const OFFER_FOR = 180;
export const AFTER_OTHERS = 100, YIELD = 180;
export const GIVE_UP = 3;

export class Lull {
  private last = -Infinity;
  private other = -Infinity;
  open(now: number, calm: number) { return calm >= CALM && (now < this.last || now - this.last >= APART) && this.since(now) >= AFTER_OTHERS; }
  spoke(now: number) { this.last = now; }
  heard(at: number) { if (at > this.other) this.other = at; }
  since(now: number) { return now < this.other ? Infinity : now - this.other; }
}

export interface PitchMemory {   at: number;   passed: number; n: number; recent: string[] }

export function readMemory(v: unknown): PitchMemory {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<PitchMemory>;
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0);
  return { at: num(o.at), passed: Math.min(GIVE_UP - 1, Math.floor(num(o.passed))), n: Math.floor(num(o.n)), recent: Array.isArray(o.recent) ? o.recent.filter((r) => typeof r === 'string').slice(0, 4) : [] };
}

export const wait = (passed: number) => EVERY * Math.min(3, 1 + passed * 0.5);

export function pitchDue(m: PitchMemory, played: number, sat: number): boolean {
  if (m.passed >= GIVE_UP) return false;
  const since = played >= m.at ? played - m.at : sat;
  return since >= wait(m.passed) && sat >= GIGS_SETTLE;
}

export function pitched(m: PitchMemory, id: string, played: number): PitchMemory {
  return { at: played, passed: m.passed, n: m.n + 1, recent: [id, ...m.recent.filter((r) => r !== id)].slice(0, 4) };
}
