import { peaceful, type Rough } from '../../../core/peaceful.ts';
import type { ActivityInfo } from '../api.ts';
import type { Plan, Step } from '../plan.ts';
import { barred, friendlyName, roughName, roughText } from './rough.ts';

const KEPT = new Set(['delivery', 'errand_parcel', 'errand_drink', 'errand_books', 'bookrun', 'furniture_delivery', 'bike_share', 'car_errand', 'parade_escort', 'paramedic', 'firefighter']);
const KEPT_ID = /^(jobs-(medic|fire|parade|moving)|errands-|delivery)/;
const ROUGH: Record<string, Rough> = { pursuit: 'police', repo: 'theft', repossession: 'theft', getaway: 'theft', joyride_chase: 'theft' };
const ROUGH_WORK = /(?:^|[_-])(job|jobs|gig|gigs|shift|work|repo|repossession|pursuit|heist|getaway|bounty|theft|steal|carjack|carjacking|joyride|vigilante|bouncer|police|smuggling|smuggle|hitman|security)(?:[_-]|$)/i;
const NOT_GIG = /^(encounters?|random|street[_-]?events?|story|campaign|racing|races?|pastimes?|sports?|explore|exploration|skate|sparring|cabby|cabs|taxi|tutorial|intro|home)([-_:]|$)/i;

type Work = (a: ActivityInfo) => boolean;
let work: Work = () => false;
let seen = new WeakMap<object, Seen>();
export const knowWork = (f: Work) => { work = f; seen = new WeakMap(); };

interface Seen { kind: string; name: string; desc: string; rough: Rough | null }
function judge(a: ActivityInfo): Rough | null {
  const kind = String(a.kind ?? ''), id = String(a.id ?? '');
  if (Object.hasOwn(ROUGH, kind)) return ROUGH[kind];
  if (KEPT.has(kind)) return KEPT_ID.test(id) ? null : roughName(id);
  const named = roughName(kind) ?? roughName(id);
  if (named) return named;
  const title = roughText(a.name);
  if (title) return title;
  return friendlyName(kind) ? null : roughText(a.description);
}

export function roughGig(a: ActivityInfo | null | undefined): Rough | null {
  if (!a || typeof a !== 'object') return null;
  const c = seen.get(a);
  if (c && c.kind === a.kind && c.name === a.name && c.desc === a.description) return c.rough;
  let rough = judge(a);
  if (rough && !work(a) && (NOT_GIG.test(String(a.id ?? '')) || NOT_GIG.test(String(a.kind ?? '')) || !ROUGH_WORK.test(`${a.id}_${a.kind}`) || !(a.reward > 0))) rough = null;
  seen.set(a, { kind: a.kind, name: a.name, desc: a.description, rough });
  return rough;
}

export const gigBlocked = (a: ActivityInfo | null | undefined) => peaceful() && barred(roughGig(a));

export const gigIdBlocked = (id: string, title = '') => peaceful() && !KEPT_ID.test(id) && !NOT_GIG.test(id) && barred(roughName(id) ?? roughText(title));

export const listingBlocked = (g: { id: string; kind: string; title: string; blurb?: string; pay?: number }) =>
  peaceful() && barred(judge({ id: g.id, kind: g.kind, name: g.title, description: g.blurb ?? '' } as ActivityInfo));

export const stepRough = (s: Step): Rough | null => roughText(s.text) ?? roughText(s.act);

export function planRough(a: ActivityInfo, plan: Plan | null | undefined): Rough | null {
  if (!plan || !work(a) || KEPT.has(a.kind) || friendlyName(a.kind)) return null;
  if (plan.vehicle?.kind === 'police') return 'police';
  for (const s of plan.steps ?? []) { const r = stepRough(s); if (r) return r; }
  return null;
}

const plans = new WeakSet<object>();
export function planBlocked(a: ActivityInfo, plan: Plan | null | undefined) {
  if (!peaceful()) return false;
  if (gigBlocked(a)) return true;
  if (!barred(planRough(a, plan))) return false;
  if (!plans.has(a)) { plans.add(a); hidden++; }
  return true;
}

export const gigHidden = (a: ActivityInfo | null | undefined) => peaceful() && !!a && (plans.has(a) || gigBlocked(a));

let hidden = 0;
const lists = new WeakMap<object, { n: number; hidden: number; list: unknown[] }>();
export function peacefulGigs<T extends ActivityInfo>(list: T[]): T[] {
  if (!peaceful()) return list;
  const c = lists.get(list);
  if (c && c.n === list.length && c.hidden === hidden) return c.list as T[];
  const out = list.filter((a) => !gigHidden(a));
  lists.set(list, { n: list.length, hidden, list: out });
  return out;
}
