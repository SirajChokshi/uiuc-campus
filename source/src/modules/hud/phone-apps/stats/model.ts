import type { ActivitiesService, ActivityInfo, Medal, Reputation } from '../../../activities/api.ts';
import { RANKS, rankPrize } from '../../../activities/missions/career.ts';
import { activityGlyph, activityKind, catalog, type ShelfId } from '../../catalog.ts';
import { tally } from '../../nmission/tally.ts';
import { distance, duration, grouped, isXZ, money, speedIn, speedUnit, timer } from '../../util.ts';

type Flags = Record<string, unknown> | undefined;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
export const statOf = (flags: Flags, k: string) => num(flags?.[`hud.${k}`]);
const share = (a: number, b: number) => (b > 0 ? Math.min(1, Math.max(0, a / b)) : 0);
export const pct = (v: number) => `${v > 0 && v < 0.01 ? '<1' : v < 1 && v > 0.99 ? '99' : Math.round(v * 100)}%`;


export interface Rank { title: string; at: number; unlocks?: string }
export interface Step extends Rank { level: number; prize: number; state: 'past' | 'now' | 'next' | 'later' }
export interface Standing {
  level: number; title: string; points: number;
  into: number; span: number; left: number;
  fill: number; top: boolean;
  bonus: string;
  next?: Step;
  ladder: Step[];
}

export function ranksOf(A: ActivitiesService | undefined): readonly Rank[] {
  const r = (A as { flow?: { career?: { ranks?: unknown } } } | undefined)?.flow?.career?.ranks;
  return Array.isArray(r) && r.length && r.every((k) => k && typeof k.title === 'string' && Number.isFinite(k.at)) ? r : RANKS;
}

export function standingOf(r: Reputation | null | undefined, ranks: readonly Rank[] = RANKS): Standing | null {
  if (!r || !Number.isFinite(r.level)) return null;
  const level = Math.max(1, Math.round(r.level)), points = num(r.points), from = num(r.from);
  const top = !(typeof r.next === 'number' && Number.isFinite(r.next) && r.next > from);
  const span = top ? 0 : r.next! - from, into = Math.max(0, points - from);
  const here = ranks[level - 1], after = ranks[level];
  const known = !!here && here.at === from && (top ? !after : after?.at === r.next);
  const ladder = known ? ranks.map((k, i): Step => ({
    title: i + 1 === level && r.title ? r.title : k.title, at: k.at, unlocks: k.unlocks, level: i + 1, prize: i ? rankPrize(i + 1) : 0,
    state: i + 1 < level ? 'past' : i + 1 === level ? 'now' : i + 1 === level + 1 ? 'next' : 'later',
  })) : [];
  const bonus = Math.round(num(r.payBonus) * 100);
  return {
    level, title: r.title || `Level ${level}`, points, into, span, left: top ? 0 : Math.max(0, Math.ceil(r.next! - points)),
    fill: top ? 1 : share(into, span), top, bonus: bonus > 0 ? `+${bonus}%` : '', next: ladder[level], ladder,
  };
}


export const MEDALS: readonly Medal[] = ['gold', 'silver', 'bronze'];
export const medalName = (m: Medal) => m[0].toUpperCase() + m.slice(1);
const isMedal = (m: unknown): m is Medal => MEDALS.includes(m as Medal);
const slotOf = (a: ActivityInfo) => (a.dynamic && !(a as { themed?: boolean }).themed ? a.kind : a.id);

export interface Award { id: string; medal: Medal; name: string; kind: string; glyph: string; best?: string; wins: number; a?: ActivityInfo }
export interface Medals { gold: number; silver: number; bronze: number; total: number; list: Award[] }

export function medalsOf(list: readonly ActivityInfo[], flags: Flags, hidden: readonly ActivityInfo[] = []): Medals {
  const by = new Map<string, Award>();
  const put = (id: string, medal: Medal, a?: ActivityInfo) => {
    const kind = a ? activityKind(a) : 'Activity', best = a?.bestTime || num(flags?.[`activities.best.${id}`]);
    by.set(id, { id, medal, name: a?.name || 'Earlier activity', kind, glyph: (a && activityGlyph(a)) || 'trophy', best: best ? timer(best) : undefined, wins: Math.max(1, a?.completions || num(flags?.[`activities.done.${id}`])), a });
  };
  const named = new Map<string, ActivityInfo>();
  for (const a of [...hidden, ...list]) if (a) named.set(slotOf(a), a);
  for (const k in flags) {
    if (!k.startsWith('activities.medal.')) continue;
    const m = MEDALS[3 - num(flags[k])], id = k.slice(17);
    if (m) put(id, m, named.get(id));
  }
  for (const a of list) if (a && isMedal(a.medal) && !by.has(slotOf(a))) put(slotOf(a), a.medal, a);
  const all = [...by.values()].sort((x, y) => MEDALS.indexOf(x.medal) - MEDALS.indexOf(y.medal) || Number(!x.a) - Number(!y.a) || x.name.localeCompare(y.name));
  const n = (m: Medal) => all.filter((w) => w.medal === m).length;
  return { gold: n('gold'), silver: n('silver'), bronze: n('bronze'), total: all.length, list: all };
}


const LOOKS: Record<ShelfId, { glyph: string; color: string }> = {
  story: { glyph: 'book', color: 'orange' }, jobs: { glyph: 'briefcase', color: 'blue' }, racing: { glyph: 'flag', color: 'red' },
  games: { glyph: 'trophy', color: 'purple' }, explore: { glyph: 'compass', color: 'green' }, more: { glyph: 'star', color: 'gray' },
};
const ORDER = Object.keys(LOOKS) as ShelfId[];

export interface Category { id: string; name: string; glyph: string; color: string; done: number; total: number; fill: number; list: ActivityInfo[] }

const street = (a: ActivityInfo) => a.id.startsWith('encounters-');
const counted = (list: readonly ActivityInfo[]) => list.filter((a) => a && a.kind !== 'discovery');

export function categoriesOf(list: readonly ActivityInfo[]): Category[] {
  const fixed = counted(list).filter((a) => !street(a)).map((a) => (isXZ(a.at) ? a : { ...a, at: [0, 0] as [number, number] }));
  if (!fixed.length) return [];
  const pad = Array.from({ length: Math.max(0, 12 - fixed.length) }, (_, i): ActivityInfo => ({ id: `\0${i}`, name: '', kind: '', description: '', at: [0, 0], reward: 0, done: true }));
  const shelves = catalog([...fixed, ...pad], [], [0, 0], { anywhere: () => true, busy: true })?.shelves ?? [];
  return shelves.map((s): Category => {
    const own = s.list.filter((a) => !a.id.startsWith('\0')).sort((x, y) => Number(!!y.done) - Number(!!x.done));
    const done = own.filter((a) => a.done).length, look = LOOKS[s.id] ?? { glyph: s.icon, color: s.color };
    return { id: s.id, name: s.name, ...look, done, total: own.length, fill: share(done, own.length), list: own };
  }).filter((c) => c.total).sort((x, y) => ORDER.indexOf(x.id as ShelfId) - ORDER.indexOf(y.id as ShelfId));
}

export interface Ring { id: 'activities' | 'keepsakes' | 'discoveries' | 'medals' | 'gold'; label: string; value: number; goal: number; fill: number }

export function ringsOf(s: { done: number; total: number; keepsakes?: Count; discoveries?: Count; medals: Medals }): Ring[] {
  const out: Ring[] = [];
  const add = (id: Ring['id'], label: string, c?: Count) => { if (c && c.total > 0 && out.length < 3) out.push({ id, label, value: c.found, goal: c.total, fill: share(c.found, c.total) }); };
  add('activities', 'Activities', { found: s.done, total: s.total });
  add('keepsakes', 'Keepsakes', s.keepsakes);
  add('discoveries', 'Discoveries', s.discoveries);
  add('gold', 'Gold medals', { found: Math.min(s.medals.gold, s.total), total: s.total });
  add('medals', 'Medals', { found: Math.min(s.medals.total, s.total), total: s.total });
  return out;
}


export interface Figure { id: string; label: string; value: string; glyph: string; color: string; stars?: number }
export interface Group { id: string; title: string; rows: Figure[] }
interface Count { found: number; total: number }

const TALLY: Record<string, [string, string]> = { 'Activities completed': ['check', 'green'], 'Total wins': ['trophy', 'orange'], 'Street encounters won': ['people', 'teal'] };

export interface Input { flags: Flags; money: number; metric: boolean; A?: ActivitiesService }
export interface Summary {
  rep: Standing | null; medals: Medals; categories: Category[]; rings: Ring[]; groups: Group[];
  done: number; total: number; wins: number; played: string;
}

function hiddenOf(A: ActivitiesService | undefined): readonly ActivityInfo[] {
  try { const l = (A as { flow?: { d?: { list?(): unknown } } } | undefined)?.flow?.d?.list?.(); return Array.isArray(l) ? l : []; } catch { return []; }
}

export function summarize({ flags, money: cash, metric, A }: Input): Summary {
  const s = (k: string) => statOf(flags, k);
  const list = counted(A?.list ?? []), fixed = list.filter((a) => !street(a));
  const rows = tally(list, flags, s('completed'));
  const done = fixed.filter((a) => a.done).length, total = fixed.length;
  const wins = num((rows.find(([k]) => k === 'Total wins') ?? rows[0])?.[1]);
  const stories = A?.discoveries ?? [], c = A?.collectibles;
  const keepsakes = c?.total ? { found: c.found, total: c.total } : undefined;
  const discoveries = stories.length ? { found: stories.filter((d) => d.found).length, total: stories.length } : undefined;
  const medals = medalsOf(list, flags, hiddenOf(A));
  const of = (q: Count) => `${q.found} / ${q.total}`;
  const fig = (id: string, label: string, value: string | number, glyph: string, color: string): Figure => ({ id, label, value: String(value), glyph, color });
  const wanted = Math.max(0, Math.min(5, Math.round(s('wanted'))));
  const played = duration(s('played'));
  const groups: Group[] = [
    { id: 'time', title: 'Overall', rows: [fig('played', 'Time played', played, 'clock', 'purple')] },
    { id: 'move', title: 'Getting Around', rows: [
      fig('walked', 'On foot', distance(s('walked'), metric), 'walk', 'pink'),
      fig('driven', 'Driven', distance(s('driven'), metric), 'car', 'blue'),
      fig('topSpeed', 'Top speed', `${Math.round(speedIn(s('topSpeed'), metric))} ${speedUnit(metric)}`, 'gauge', 'orange'),
      fig('rides', 'Bus rides', s('rides'), 'bus', 'green')] },
    { id: 'play', title: 'Activities', rows: rows.map(([k, v]) => fig(k, k, v, ...(TALLY[k] ?? ['star', 'indigo']))) },
    { id: 'explore', title: 'Exploring', rows: [
      fig('visited', 'Buildings visited', s('visited'), 'building', 'indigo'),
      ...(keepsakes ? [fig('keepsakes', 'Keepsakes found', of(keepsakes), 'gem', 'teal')] : []),
      ...(discoveries ? [fig('discoveries', 'Discoveries', of(discoveries), 'book', 'purple')] : [])] },
    { id: 'money', title: 'Money', rows: [
      fig('balance', 'Balance', money(cash), 'wallet', 'indigo'),
      fig('earned', 'Earned', money(s('earned')), 'arrow-up', 'green'),
      fig('spent', 'Spent', money(s('spent')), 'bag', 'orange')] },
    { id: 'trouble', title: 'Trouble', rows: [
      { ...fig('wanted', 'Highest wanted level', wanted ? `${wanted} of 5` : 'None', 'star-fill', 'red'), stars: wanted },
      fig('busted', 'Times busted', s('busted'), 'shield', 'blue')] },
  ];
  return { rep: standingOf(A?.reputation, ranksOf(A)), medals, categories: categoriesOf(list), rings: ringsOf({ done, total, keepsakes, discoveries, medals }), groups, done, total, wins, played };
}

export const figure = (s: Summary, id: string) => { for (const g of s.groups) for (const r of g.rows) if (r.id === id) return r; return undefined; };

export function parts(v: string): string[] {
  return /^[\d.,]+ [a-z/]+( [\d.,]+ [a-z/]+)?$/.test(v) ? v.split(' ') : [v];
}

export const offered = (w: Award, list: readonly ActivityInfo[] = []) => list.find((a) => a && slotOf(a) === w.id);

export const replayable = (a: ActivityInfo) => !(a.done && (a.kind === 'intro' || a.kind === 'collectibles'));

export const n = (v: number) => grouped(Math.round(v));

export function signature({ flags, money: cash, metric, A }: Input) {
  const r = A?.reputation, c = A?.collectibles;
  return [r?.points, r?.level, r?.next, c?.found, statOf(flags, 'completed'), cash, metric, Math.floor(statOf(flags, 'played') / 15)].join('|');
}

const GRADED = ['street_race', 'delivery', 'photo', 'basketball', 'bike_race', 'dash', 'taxi', 'field_goals', 'skate_session', 'disc_catch', 'volleyball', 'bike_time_trial', 'orienteering_challenge'];

export function medalChances(list: readonly ActivityInfo[], max = 3): ActivityInfo[] {
  const out: ActivityInfo[] = [];
  for (const k of GRADED) {
    const a = list.find((q) => q && q.kind === k && !street(q) && !q.medal);
    if (a) out.push(a);
    if (out.length === max) break;
  }
  return out;
}
