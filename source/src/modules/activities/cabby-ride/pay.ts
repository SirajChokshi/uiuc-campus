import type { Verdict } from '../cabby-core/parts.ts';
import type { LiveRun, Result } from '../missions/flow.ts';
import { ROLL_CAP } from '../nhome/talents.ts';
import { judged, type Part } from '../nplay/goals.ts';
import { STUDY } from '../nplay/study.ts';
import type { Session } from '../packs.ts';
import { kept } from '../play-real/dock.ts';

type Row = [string, string];
interface Run { paid: number; bonus: number; time?: number; given: number; plan: { reward: number; bonus?: number } }
interface TalentRun { r: object; payout(pay: number): [string, number][]; has(id: 'roll'): boolean; power(id: 'roll'): number }
interface Loop { score(r: LiveRun, pay: number): Result; talents?: { run?: TalentRun; streak: number }; cause?: [string, string]; cards?: { jolt?(): void } }
interface Inner { flow?: Loop; parts?: { note(amount: number, t: number): void } }

const inner = (s: Session) => s.ctx.services?.activities as unknown as Inner | undefined;
export const loopOf = (s: Session) => inner(s)?.flow;
export const runOf = (s: Session) => (s as Session & { run?: Run }).run;

export const starsOf = (n: number) => Math.max(1, Math.min(5, Math.round(Number.isFinite(n) ? n : 3)));
export const starText = (n: number) => { const k = starsOf(n); return '★'.repeat(k) + '☆'.repeat(5 - k); };
export const noteFor = (v: Verdict) => `${starText(v.stars)} · ${v.tip > 0 ? `$${v.tip} tip` : 'No tip'}`;

export interface Bill {
  verdict: Verdict;
  extras: [string, number][];
  docked: number;
  studied: boolean;
}

const whole = (v: number) => (Number.isFinite(v) ? Math.max(0, v) : 0);

export function bill(s: Session, v: Verdict): Bill {
  const run = runOf(s), base = whole(v.total);
  const docked = run ? Math.round(base * (1 - Math.max(0, Math.min(1, kept(run))))) : 0;
  const extras: [string, number][] = [];
  const desk = loopOf(s)?.talents, t = desk?.run;
  if (desk && t && run && t.r === run) {
    try {
      for (const [name, n] of t.payout(base - docked)) if (n > 0) extras.push([name, Math.round(n)]);
      const roll = Math.min(ROLL_CAP, desk.streak);
      const n = t.has('roll') && roll > 0 ? Math.round((base - docked) * t.power('roll') * roll) : 0;
      if (n > 0) extras.push([`On a roll ×${desk.streak + 1}`, n]);
    } catch (e) { console.warn('[cabby] talents', e); }
  }
  let more = extras.reduce((a, [, n]) => a + n, 0);
  const earned = base - docked + more, studied = earned > 0 && !!s.eco.num?.('prepared');
  if (studied) {
    const n = Math.max(1, Math.min(STUDY.most, Math.round(earned * STUDY.share)));
    extras.push(['Well prepared', n]); more += n;
  }
  if (!docked && !more && base === v.total) return { verdict: v, extras, docked, studied };
  let fare = whole(v.fare), tip = whole(v.tip), bonus = whole(v.bonus), left = docked;
  const take = (x: number) => { const k = Math.min(x, left); left -= k; return x - k; };
  tip = take(tip); bonus = take(bonus); fare = take(fare);
  return { verdict: { ...v, fare, tip, bonus: bonus + more, total: base - docked + more }, extras, docked, studied };
}

export function rowsOf(b: Bill): Row[] {
  const v = b.verdict, more = b.extras.reduce((a, [, n]) => a + n, 0), own = v.bonus - more;
  const rows: Row[] = [['Fare', `$${v.fare}`]];
  if (v.tip > 0) rows.push(['Tip', `$${v.tip}`]);
  if (own > 0) rows.push(['Bonus', `$${own}`]);
  for (const [name, n] of b.extras) rows.push([name, `$${n}`]);
  if (b.docked > 0) rows.push(['Docked', `−$${b.docked}`]);
  return rows;
}

const bills = new WeakMap<object, Bill>();
const hooked = new WeakSet<object>();

function guard(f: Loop | undefined) {
  if (!f || typeof f.score !== 'function') return false;
  if (hooked.has(f)) return true;
  hooked.add(f);
  const score = f.score;
  f.score = function (r, pay) {
    const b = bills.get(r);
    if (!b) return score.call(f, r, pay);
    bills.delete(r);
    r.paid = whole(b.verdict.total);
    const res = score.call(f, r, pay);
    const own = rowsOf(b), named = new Set(own.map(([k]) => k));
    const rest = res.rows.filter(([k, val]) => !named.has(k) && !(res.extra && /^\+\$/.test(val)));
    res.rows.splice(0, res.rows.length, ...own, ...rest);
    res.extra = 0;
    return res;
  };
  return true;
}

export function settleUp(s: Session, b: Bill) {
  const v = b.verdict, total = whole(v.total), run = runOf(s), d = inner(s);
  s.score = Math.min(1, Math.max(0, Number.isFinite(v.score) ? v.score : whole(v.quality)));
  s.note = noteFor(v);
  s.plan.reward = 0; s.plan.bonus = undefined; s.bonus = 0;
  if (b.studied) s.eco.set('prepared', undefined);
  if (typeof d?.flow?.score !== 'function') {
    const parts: Part[] = rowsOf(b).map(([label, text]) => ({ label, v: 1, best: 1, step: 1, show: () => text }));
    judged(s, parts, () => 1);
  }
  if (run) {
    run.given = 0;
    if (guard(d?.flow)) { bills.set(run, b); run.paid = 0; } else run.paid = total;
    d?.parts?.note?.(total, s.ctx.time);
  }
  s.eco.earn(total, s.activity?.name || 'Cabby');
  s.ctx.events.emit('activity:tip', { activity: s.activity, stars: starsOf(v.stars), tip: whole(v.tip) });
}
