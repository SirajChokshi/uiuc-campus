import type { Medal } from '../../api.ts';
import type { ActiveGig, Gig, GigCategory, GigNeed, GigRecord, GigStats, GigsService } from '../../cabby-core/api.ts';

export const FAR = 400;
const ORDER: readonly GigCategory[] = ['delivery', 'moving', 'errand', 'driving', 'service', 'other'];
const RANK: Record<Medal, number> = { bronze: 1, silver: 2, gold: 3 };

export const categoryOf = (c: GigCategory): GigCategory => (ORDER.includes(c) ? c : 'other');
export const medalOf = (m: Medal | undefined): Medal | undefined => (m && Object.hasOwn(RANK, m) ? m : undefined);
export const medalName = (m: Medal) => m[0].toUpperCase() + m.slice(1);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);

export function span(sec: number): string {
  const m = Math.max(1, Math.round(num(sec) / 60));
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
}

export const about = (g: Gig) => (g.blurb ?? '').replace(/\s*Best: \w+ medal\.\s*$/, '').trim();

export function story(g: Gig): { text: string; next: string } {
  const t = about(g), m = /\s*Up next:\s*(.+)$/.exec(t);
  if (!m) return { text: t, next: '' };
  const next = m[1].trim().replace(/\.$/, '');
  return { text: t.slice(0, m.index).trim(), next: next ? next[0].toUpperCase() + next.slice(1) : '' };
}

export const spent = (sec: number) => (num(sec) < 60 ? `${Math.max(1, Math.round(num(sec)))} sec` : span(sec));

export const isHere = (g: Gig) => g.startsHere || num(g.distance) < 25;
export const isFar = (g: Gig) => !g.startsHere && num(g.distance) >= FAR;

export function findGig(gigs: GigsService, id: string): Gig | undefined {
  const a = gigs.active(), g = gigs.get(id);
  if (!a || (a.gig.id !== id && a.gig.id !== g?.id)) return g;
  return g ? { ...g, client: a.gig.client, pay: a.gig.pay, featured: false } : a.gig;
}

export interface Offer {
  state: 'open' | 'mine' | 'blocked';
  why: string;
  travel: boolean;
  noTravel: string;
}

export function offerOf(g: Gig, active: ActiveGig | null, travelBlock: string, refused = false): Offer {
  if (active?.gig.id === g.id) {
    const far = active.enRoute && !refused && isFar(g);
    return { state: 'mine', why: '', travel: far && !travelBlock, noTravel: far ? travelBlock : '' };
  }
  const said = g.blocked?.trim() ?? '';
  const why = active && (!said || /^Finish the current activity/i.test(said)) ? `Finish or quit “${active.gig.title}” first` : said;
  if (why) return { state: 'blocked', why, travel: false, noTravel: '' };
  const far = isFar(g);
  return { state: 'open', why: '', travel: far && !travelBlock, noTravel: far ? travelBlock : '' };
}

export const isGoal = (n: GigNeed) => n.kind === 'skill';
export const isMissing = (n: GigNeed) => !n.met && !isGoal(n) && n.kind !== 'rank';

export function needsOf(g: Gig): { needs: GigNeed[]; goals: GigNeed[] } {
  const all = (g.needs ?? []).filter((n) => n.label?.trim());
  return { needs: all.filter((n) => !isGoal(n)).sort((a, b) => Number(isMissing(b)) - Number(isMissing(a))), goals: all.filter(isGoal) };
}
export const goalText = (n: GigNeed) => {
  const t = n.label.replace(/^\s*gold( medal| goal)?\s*[:–—-]\s*/i, '').trim() || n.label.trim();
  return t[0].toUpperCase() + t.slice(1);
};

const refused = new WeakMap<GigsService, string>();
const watching = new WeakSet<GigsService>();
export const wasRefused = (gigs: GigsService, id: string) => refused.get(gigs) === id;

export function take(gigs: GigsService, id: string, travel: boolean): string {
  const before = gigs.active(), jump = travel && before?.gig.id === id;
  if (!watching.has(gigs)) {
    watching.add(gigs);
    gigs.subscribe((e) => { if (e.type !== 'changed') refused.delete(gigs); });
  }
  if (gigs.accept(id, travel ? { travel: true } : undefined)) { refused.delete(gigs); return ''; }
  const now = gigs.active();
  if (jump) {
    if (now?.gig.id !== id || !now.enRoute) return '';
    refused.set(gigs, id);
    return 'Can’t skip ahead right now. Follow the route to the start.';
  }
  if (now?.gig.id === id) return '';
  return gigs.get(id)?.blocked?.trim() || 'That gig isn’t available right now.';
}

export interface Past { done: number; medal?: Medal; best: number; top: number; recent: GigRecord[] }

export function pastOf(g: Gig, s: GigStats, bestTime = 0): Past {
  const recent = s.history.filter((r) => r.id === g.id), won = recent.filter((r) => r.won);
  let medal = medalOf(g.medal);
  for (const r of won) { const m = medalOf(r.medal); if (m && (!medal || RANK[m] > RANK[medal])) medal = m; }
  const times = won.map((r) => num(r.seconds)).filter((t) => t > 0);
  return {
    done: Math.max(num(g.completions), won.length), medal,
    best: num(bestTime) || (times.length ? Math.min(...times) : 0),
    top: Math.max(0, ...won.map((r) => num(r.pay))),
    recent,
  };
}

export interface Share { id: GigCategory; earned: number; done: number; share: number }
export interface Summary { earned: number; done: number; seconds: number; average: number; rate: number | null; shares: Share[] }

export function summaryOf(s: GigStats): Summary {
  const by = new Map<GigCategory, Share>();
  for (const [k, t] of Object.entries(s.byCategory ?? {})) {
    if (!t || (!num(t.earned) && !num(t.done))) continue;
    const id = categoryOf(k as GigCategory), c = by.get(id) ?? { id, earned: 0, done: 0, share: 0 };
    c.earned += num(t.earned); c.done += num(t.done); by.set(id, c);
  }
  const shares = [...by.values()].sort((a, b) => b.earned - a.earned || b.done - a.done);
  const sum = shares.reduce((t, c) => t + c.earned, 0), count = shares.reduce((t, c) => t + c.done, 0);
  for (const c of shares) c.share = sum ? c.earned / sum : count ? c.done / count : 0;
  const earned = num(s.earned), done = num(s.done), seconds = num(s.seconds);
  const won = s.history.filter((r) => r.won);
  return {
    earned, done, seconds, shares,
    average: done ? Math.round(earned / done) : 0,
    rate: s.history.length ? won.length / s.history.length : null,
  };
}

export interface Live { status: string; goal: string; progress: string; clock: number; countdown: boolean; urgent: boolean }

export function liveOf(a: ActiveGig, where: string): Live {
  const o = a.objective, left = o?.timeLeft, countdown = typeof left === 'number' && Number.isFinite(left);
  let text = o?.text?.trim() || (o?.title && o.title !== a.gig.title ? o.title : '');
  if (a.enRoute && where && /^Head to the meeting point$/i.test(text)) text = `Head to ${where}`;
  return {
    status: a.enRoute ? 'On the way' : 'In progress',
    goal: text || (a.enRoute ? `Head to ${where || 'the start'}` : 'Get the job done'),
    progress: o?.progress?.trim() ?? '',
    clock: countdown ? Math.max(0, Math.ceil(left)) : Math.floor(num(a.elapsed)),
    countdown, urgent: countdown && left <= 15,
  };
}

export const isSaved = (gigs: GigsService, id: string) => gigs.saved().some((g) => g.id === id);

export function flipSaved(gigs: GigsService, id: string): 'saved' | 'removed' | 'full' {
  const was = isSaved(gigs, id), now = gigs.toggleSaved(id);
  return now ? 'saved' : was ? 'removed' : 'full';
}

export function gigSig(g: Gig | undefined, o: Offer | null, saved: boolean): string {
  if (!g || !o) return 'gone';
  return [g.title, g.client, g.where, span(g.seconds), g.pay, g.completions, g.medal, o.state, o.why, o.travel, o.noTravel, saved, isHere(g),
    (g.needs ?? []).map((n) => `${n.label}${n.met ? 1 : 0}`).join()].join('|');
}
