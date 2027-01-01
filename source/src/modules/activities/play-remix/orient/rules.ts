import { keepVariant } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import { bearing, clamp, gap, paceScore, turn, wrap360 } from '../../packs/explore/rules.ts';

export type Mode = 'score' | 'rival' | 'drift' | 'shadow';
export const MODES: readonly Mode[] = ['rival', 'score', 'drift', 'shadow'];

export const modeFor = (n: number, forced?: string | null): Mode => keepVariant('explore-compass', MODES.find((m) => m === forced?.trim()) ?? MODES[Math.max(0, n) % MODES.length], MODES);

export const ROTATION: readonly (Mode | 'pace')[] = ['rival', 'score', 'pace', 'drift', 'shadow'];
export const courseFor = (n: number, forced?: string | null): Mode | 'pace' => keepVariant('explore-compass', ROTATION.find((m) => m === forced?.trim()) ?? ROTATION[Math.max(0, n) % ROTATION.length], ROTATION);

export const legTime = (d: number) => (d * 1.2) / 5.5 + 4;

export function rate(points: number, silver: number, gold: number) {
  if (points >= gold) return clamp(0.8 + (0.2 * (points - gold)) / Math.max(1, gold * 0.3));
  if (points >= silver) return 0.5 + (0.3 * (points - silver)) / Math.max(1, gold - silver);
  return 0.15 + 0.35 * clamp(points / Math.max(1, silver));
}

export const SCORE = { clock: 160, grace: 30, perSecond: 1, flash: 20 };
export const worth = (d: number) => (d < 95 ? 10 : d < 140 ? 20 : d < 185 ? 30 : 40);
export const lateCost = (over: number) => Math.ceil(Math.max(0, over)) * SCORE.perSecond;

export interface Priced { at: XZ; points: number;   back?: number;   until?: number; extra?: number }
export const valueAt = (f: Priced, t: number) => f.points + (f.until !== undefined && t <= f.until ? f.extra ?? 0 : 0);

export const homeTime = (f: Priced, home: XZ) => legTime(f.back ?? gap(f.at, home));

export function bestNext<T extends Priced>(from: XZ, home: XZ, flags: readonly T[], t: number, left: number, pace = 1): T | null {
  let best: T | null = null, top = 0;
  const back = legTime(gap(from, home)) * pace;
  for (const f of flags) {
    const ret = homeTime(f, home), go = (gap(from, home) < 5 ? ret : legTime(gap(from, f.at))) * pace, cost = go + ret * pace;
    if (cost > left) continue;
    const v = valueAt(f, t + go) / Math.max(5, cost - back);
    if (v > top) { top = v; best = f; }
  }
  return best;
}

export function bestTour<T extends Priced>(from: XZ, home: XZ, flags: readonly T[], t: number, left: number, pace = 1): { tour: T[]; points: number } {
  let best = { tour: [] as T[], points: 0, t: 0 };
  const tour: T[] = [], used = flags.map(() => false);
  const cost = flags.map((a) => flags.map((b) => legTime(gap(a.at, b.at)) * pace)), back = flags.map((f) => homeTime(f, home) * pace);
  const first = flags.map((f, i) => (gap(from, home) < 5 ? back[i] : legTime(gap(from, f.at)) * pace));
  let budget = 20000;
  const go = (at: number, spent: number, points: number) => {
    if (points > best.points || (points === best.points && spent < best.t)) best = { tour: [...tour], points, t: spent };
    if (--budget < 0) return;
    for (let i = 0; i < flags.length; i++) {
      if (used[i]) continue;
      const arrive = spent + (at < 0 ? first[i] : cost[at][i]);
      if (arrive + back[i] > left) continue;
      used[i] = true; tour.push(flags[i]);
      go(i, arrive, points + valueAt(flags[i], t + arrive));
      used[i] = false; tour.pop();
    }
  };
  go(-1, 0, 0);
  return { tour: best.tour, points: best.points };
}

export const parPoints = (home: XZ, flags: readonly Priced[], clock: number, pace = 1) => bestTour(home, home, flags, 0, clock, pace).points;

export function facing<T extends { at: XZ }>(from: XZ, heading: number, list: readonly T[], now?: T | null): T | null {
  let best: T | null = null, low = Infinity;
  for (const f of list) {
    const off = Math.abs(turn(heading, bearing(from, f.at))) + gap(from, f.at) * 0.04 - (f === now ? 12 : 0);
    if (off < low) { low = off; best = f; }
  }
  return best;
}

export const RIVAL = { rich: 30, safe: 20, second: 10, pace: 5.4, blunder: 7 };
export type Form = 'flying' | 'steady' | 'winded';
export const FORM: Record<Form, { pace: number; word: string }> = { flying: { pace: 8.4, word: 'Sven is flying' }, steady: { pace: 6.4, word: 'Sven looks steady' }, winded: { pace: 4.6, word: 'Sven is winded' } };
export const forkPoints = (rich: boolean, beaten: boolean) => (!rich ? RIVAL.safe : beaten ? RIVAL.second : RIVAL.rich);
export const rivalPace = (ahead: number, base = RIVAL.pace) => base * clamp(1 - ahead / 300, 0.9, 1.1);

export const SHADOW = { full: 25, shared: 10, near: 15, pace: 6.2, tired: 3.2, burst: 9, rest: 8, fooled: 14, hidden: 3, search: 7 };

export class Tail {
  winded = 0; ran = 0; unseen = 0; searching = 0;
  get pace() { return this.winded > 0 ? SHADOW.tired : SHADOW.pace; }
  tick(dt: number, d: number, seen: boolean, moving: boolean): 'winded' | 'lost' | 'found' | '' {
    if (this.searching > 0) { if ((this.searching -= dt) <= 0 || (seen && d < 25)) { this.searching = 0; this.unseen = 0; return 'found'; } return ''; }
    this.unseen = !seen && d > 12 ? this.unseen + dt : 0;
    if (this.unseen > SHADOW.hidden) { this.searching = SHADOW.search; this.unseen = 0; return 'lost'; }
    if (this.winded > 0) { this.winded = Math.max(0, this.winded - dt); return ''; }
    this.ran = moving && d > 6 ? this.ran + dt : Math.max(0, this.ran - dt);
    if (this.ran > SHADOW.burst) { this.ran = 0; this.winded = SHADOW.rest; return 'winded'; }
    return '';
  }
}
export const copying = (d: number, fooled: boolean) => !fooled && d < SHADOW.near;
export const shadowPoints = (copied: boolean) => (copied ? SHADOW.shared : SHADOW.full);

export const DRIFT = { rate: 1.6, rush: 3.2, most: 70, settle: 2, post: 35 };
export class Drift {
  off = 0;
  steady = 0;
  still = 0;
  fixes = 0;
  private sign: number; private t = 0;
  constructor(sign = 1) { this.sign = sign < 0 ? -1 : 1; }
  get share() { return Math.abs(this.off) / DRIFT.most; }
  tick(dt: number, speed: number, rushing: boolean) {
    this.t += dt;
    if (this.steady > 0) { this.steady = Math.max(0, this.steady - dt); this.off = 0; this.still = 0; return false; }
    if (speed < 0.6) {
      if (Math.abs(this.off) < 4) { this.still = 0; return false; }
      if ((this.still += dt) < DRIFT.settle) return false;
      this.reset(); this.fixes++;
      return true;
    }
    this.still = 0;
    const wobble = 1 + 0.35 * Math.sin(this.t * 0.7);
    this.off = clamp(this.off + this.sign * (rushing ? DRIFT.rush : DRIFT.rate) * wobble * dt, -DRIFT.most, DRIFT.most);
    return false;
  }
  reset(steady = 0) { this.off = 0; this.still = 0; this.steady = steady; this.sign = -this.sign; }
  read(heading: number) { return wrap360(heading + this.off); }
}

 
export const timedScore = (t: number, par: number, limit: number, lost: number) => clamp(0.35 + 0.65 * paceScore(t, par, limit * 0.85) - lost);
export function goldTime(par: number, limit: number, lost = 0) {
  const k = (0.8 + lost - 0.35) / 0.65;
  return k > 1 ? 0 : par + (1 - k) * Math.max(1, limit * 0.85 - par);
}
