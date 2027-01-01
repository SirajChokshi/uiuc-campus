import { GOLD } from '../missions/career.ts';
import { digScore, huntScore, orientScore, paceScore } from '../packs/explore/rules.ts';
import { idAllowed } from '../peaceful-missions/saves.ts';
import { clock } from '../store.ts';

export const GOALS: Record<string, string> = {
  'explore-compass': 'beat the course’s target with little or no help from Mikko',
  'explore-hunt': 'at most one wrong guess and no hints',
  'explore-guide': 'answer every question right and keep the group happy',
  'explore-treasure': 'at most one wasted dig, found without delay',
  'explore-lantern': 'earn tonight’s goodwill, bring about 40% of your flame to each lantern and keep moving',
  'jobs-medic': 'get patients to care in good shape and drive smoothly',
  'jobs-pursuit': 'stop suspects quickly with clean takedowns and good calls',
  'jobs-parade': 'stay in line, cheer every crowd and catch most stars',
  'jobs-fire': 'handle each call without setbacks and with time to spare',
  'jobs-moving': 'deliver the cargo 90% intact',
};

export const withGoal = (id: string, text: string) => (GOALS[id] && idAllowed(id) ? `${text} For gold: ${GOALS[id]}.` : text);
export function addGoal(a: { id: string; description: string }) { if (GOALS[a.id] && !a.description.includes('For gold:')) a.description = withGoal(a.id, a.description); }

export interface Part {
  label: string;
  v: number;
  best: number;
  step: number;
  show(v: number): string;
  aim?(v: number): string;
}
type Row = [string, string];
const kept = new WeakMap<object, { rows: Row[]; short: Row[] }>();
const unit = (v: number) => Math.min(1, Math.max(0, v));

const pct = (v: number) => `${Math.round(v * 100)}%`;
const time = (v: number, best: number, label = 'Time'): Part => ({ label, v, best, step: 5, show: (t) => clock(Math.floor(t)), aim: (t) => `<${clock(t)}` });
const count = (label: string, v: number, best = 0): Part => ({ label, v, best, step: 1, show: (n) => String(Math.round(n)), aim: (n) => (best ? `${Math.round(n)}+` : n < 0.5 ? '0' : `≤${Math.round(n)}`) });
const share = (label: string, v: number, best = 1): Part => ({ label, v, best, step: 0.05, show: pct, aim: (k) => (best ? `${pct(k)}+` : k <= 0 ? '0%' : `≤${pct(k)}`) });

function needed(parts: Part[], i: number, score: (v: number[]) => number) {
  const p = parts[i], vs = parts.map((q) => q.v), up = p.best > p.v ? 1 : -1;
  const wins = (v: number) => { vs[i] = v; return score(vs) >= GOLD - 1e-9; };
  if (!wins(p.best)) return undefined;
  let at = p.best;
  for (let n = 1; n < 400; n++) {
    const next = Math.round((p.best - up * n * p.step) * 1000) / 1000;
    if ((next - p.v) * up <= 0 || !wins(next)) break;
    at = next;
  }
  return at;
}

export function judged(key: object, parts: Part[], score: (v: number[]) => number, actual?: number) {
  const rows: Row[] = parts.map((p) => [p.label, p.show(p.v)]), vs = parts.map((p) => p.v), now = score(vs);
  const short: Row[] = rows.map(([a, b]) => [a, b]);
  if (now < GOLD && (actual === undefined || Math.abs(unit(now) - unit(actual)) < 0.01)) {
    const gain = (i: number) => score(vs.map((v, j) => (j === i ? parts[i].best : v))) - now;
    const order = parts.map((_, i) => i).filter((i) => gain(i) > 1e-6).sort((a, b) => gain(b) - gain(a));
    for (const i of order) {
      const t = needed(parts, i, score), p = parts[i];
      if (t !== undefined) { short[i][1] += ` · gold ${(p.aim ?? p.show)(t)}`; kept.set(key, { rows, short }); return; }
    }
    for (const i of order.slice(0, 2)) short[i][1] += ` · gold ${(parts[i].aim ?? parts[i].show)(parts[i].best)}`;
  }
  kept.set(key, { rows, short });
}

export function explain(key: object | undefined, medal: string | undefined, rows: Row[]) {
  const k = key && kept.get(key);
  if (!k || !medal) return;
  rows.unshift(...(medal === 'gold' ? k.rows : k.short));
}

const whole = (t: number) => Math.floor(t / 5) * 5;

export function orientJudged(key: object, t: number, par: number, limit: number, strays: number, helped: number, f: (t: number, par: number, limit: number, strays: number, helped: number) => number) {
  judged(key, [time(t, whole(par)), count('Wrong controls', strays), ...(helped ? [count('Help asked', helped)] : [])], ([a, b, c = 0]) => f(a, par, limit, b, c));
}
export function huntJudged(key: object, guesses: number, hints: readonly number[], f: (g: number, h: readonly number[]) => number) {
  judged(key, [count('Wrong guesses', guesses), count('Hints', hints.length)], ([g, h]) => f(g, hints.slice(0, h)));
}
export function tourJudged(key: object, mood: number, right: number, asked: number, f: (mood: number, right: number, asked: number) => number) {
  const m = share('Group mood', mood);
  if (!asked) { judged(key, [m], ([a]) => f(a, 0, 0)); return; }
  judged(key, [m, { ...count('Right answers', right, asked), show: (n) => `${n}/${asked}`, aim: (n) => `${n}/${asked}` }], ([a, b]) => f(a, b, asked));
}
export function digJudged(key: object, misses: number, t: number, par: number, f: (m: number, t: number, par: number) => number) {
  judged(key, [count('Wasted digs', misses), time(t, whole(par))], ([m, a]) => f(m, a, par));
}
export function lanternJudged(key: object, low: number, t: number, par: number, pace: (t: number, par: number, limit: number) => number) {
  const c = unit;
  judged(key, [share('Lowest flame', low, 0.45), time(t, whole(par))], ([l, a]) => c(0.5 * c((l - 0.1) / 0.35) + 0.5 * pace(a, par, par * 2) + 0.15));
}

interface Tally { par: number; limit: number; strays: number; helped: number; guesses: number; hints: number[]; mood: number; correct: number; asked: number; misses: number; low: number }
const TOURS = [(m: number, r: number, n: number) => unit(m * 0.6 + (n ? r / n : 1) * 0.4), (m: number, r: number, n: number) => unit(m * 0.45 + (n ? r / n : 1) * 0.5)];

export function outingJudged(s: { activity: { id: string }; elapsed: number }, outing: object, score: number) {
  const o = outing as Tally, t = s.elapsed;
  switch (s.activity.id) {
    case 'explore-compass': orientJudged(s, t, o.par, o.limit, o.strays, o.helped, orientScore); break;
    case 'explore-hunt': huntJudged(s, o.guesses, o.hints, huntScore); break;
    case 'explore-guide': tourJudged(s, o.mood, o.correct, o.asked, TOURS.find((f) => Math.abs(f(o.mood, o.correct, o.asked) - unit(score)) < 0.01) ?? TOURS[0]); break;
    case 'explore-treasure': digJudged(s, o.misses, t, o.par, digScore); break;
    case 'explore-lantern': lanternJudged(s, o.low, t, o.par, paceScore); break;
  }
}

const legs = new WeakMap<object, number[][]>();
export function leg(key: object, ...v: number[]) { const l = legs.get(key) ?? []; l.push(v); legs.set(key, l); }
const mean = (key: object, i: number) => { const l = legs.get(key) ?? []; return l.reduce((t, v) => t + v[i], 0) / (l.length || 1); };
const sum = (key: object, i: number) => (legs.get(key) ?? []).reduce((t, v) => t + v[i], 0);

export function medicJudged(key: object, fit: number, full: number, wear: number, f: (fit: number, wear: number) => number) {
  const seen = mean(key, 0), part = share('Patient condition', seen, Math.ceil(full * 20 - 1e-6) / 20);
  judged(key, [part, share('Jolt damage', wear, 0)], ([c, w]) => f(c === seen ? fit : Math.min(1, c / full), w));
}
export function chaseJudged(key: object, nerve: number, f: (seconds: number) => number, actual?: number) {
  const n = legs.get(key)?.length || 1;
  judged(key, [time(mean(key, 0), Math.floor(nerve * 0.7 / 5) * 5, n > 1 ? 'Average chase' : 'Chase'), count('Rough stops', sum(key, 1))], ([t, r]) => f(t) + 0.1 * (1 - r / n), actual);
}
export function fireJudged(key: object, actual?: number) {
  const n = legs.get(key)?.length || 1;
  judged(key, [share('Time left', mean(key, 0), 0.4), count('Fires spread', sum(key, 1))], ([t, s]) => Math.min(1, Math.max(0, t / 0.4)) - (s * 0.1) / n, actual);
}
export function paradeJudged(key: object, held: number, cheered: number, crowds: number, got: number, stars: number, f: (k: number, c: number, s: number) => number) {
  const of = (label: string, v: number, n: number): Part => ({ ...count(label, v, n), show: (x) => `${x}/${n}`, aim: (x) => `${x}/${n}` });
  judged(key, [share('Time in line', held), of('Crowds cheered', cheered, crowds), ...(stars ? [of('Stars', got, stars)] : [])], ([k, c, s]) => f(k, c / crowds, stars ? s / stars : 1));
}
export function moveJudged(key: object, avg: number) { judged(key, [share('Cargo intact', avg)], ([a]) => (a - 0.3) / 0.75); }
