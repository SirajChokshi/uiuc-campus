import { opening } from '../../../activities/free-roam/api.ts';
import { caseyOf } from './opening-label.ts';
import type { XZ } from '../../../../core/data.ts';
import type { ActivitiesService, ActivityInfo, Medal, Objective } from '../../../activities/api.ts';
import { signOf } from '../../../activities/nhome/signs.ts';
import { activityGlyph, activityKind, catalog, leadWithOpening, type Catalog, type ShelfId } from '../../catalog.ts';
import { medalOf, withoutMedal, type Shortcut } from '../../gameplay.ts';
import { onDemand, retired } from '../../places.ts';
import { capital, dist, isXZ } from '../../util.ts';

export type Service = ActivitiesService & { readonly enRoute?: boolean };
export type Claim = (a: ActivityInfo) => boolean;

export const FAR = 80;
export const MEDALS: readonly Medal[] = ['gold', 'silver', 'bronze'];


export const enRoute = (A: Service | undefined) => !!A?.objective && A.enRoute === true;
export const engaged = (A: Service | undefined) => !!A?.objective && !enRoute(A);
export const runKey = (A: Service | undefined) => (A?.objective ? `${enRoute(A) ? 'to' : 'on'}:${A.active?.id ?? ''}` : '');
export const runHeading = (A: Service | undefined) => (enRoute(A) ? 'On the way' : 'In progress');

const num = (s: string) => Number(s.replace(/,/g, ''));
const N = String.raw`(\d[\d,]*)`;
const SHARE = new RegExp(String.raw`(?:^|[^\d:./])${N}\s*(?:/|of)\s*${N}(?![\d:./])`);

export function share(progress: string | undefined): number | null {
  const m = progress ? SHARE.exec(progress) : null;
  if (!m) return null;
  const a = num(m[1]), b = num(m[2]);
  return b > 0 && a <= b ? a / b : null;
}

export const timed = (o: Objective) => typeof o.timeLeft === 'number' && Number.isFinite(o.timeLeft);


export function offered(all: readonly ActivityInfo[] | undefined, me: XZ, claimed: Claim = () => false): ActivityInfo[] {
  const rows: { a: ActivityInfo; rank: number; d: number }[] = [];
  for (const a of all ?? []) {
    if (!a || !isXZ(a.at) || retired(a) || claimed(a)) continue;
    const any = onDemand(a);
    rows.push({ a, rank: any ? 0 : a.done ? 2 : 1, d: dist(a.at, me) });
  }
  return rows.sort((x, y) => x.rank - y.rank || x.d - y.d).map((r) => r.a);
}

export type Shelf = Catalog['shelves'][number];
export interface Board {
  list: ActivityInfo[];
  lead?: ActivityInfo;
  picks: ActivityInfo[];
  shelves: Shelf[];
  short: boolean;
}

const filler = (i: number): ActivityInfo => ({ id: `\0${i}`, name: '', kind: '\0', description: '', at: [0, 0], reward: 0, done: true });
const FILLERS = Array.from({ length: 11 }, (_, i) => filler(i));
const isFiller = (a: ActivityInfo) => a.kind === '\0';

function arrange(list: ActivityInfo[], given: readonly ActivityInfo[], me: XZ, o: Parameters<typeof catalog>[3]): Catalog {
  const c = catalog(list, given, me, o);
  if (c) return c;
  const p = catalog([...list, ...FILLERS], given, me, o)!;
  return { lead: p.lead, picks: p.picks.filter((a) => !isFiller(a)), shelves: p.shelves.map((s) => ({ ...s, list: s.list.filter((a) => !isFiller(a)) })).filter((s) => s.list.length) };
}

const shelves = new Map<string, ShelfId>();
export function shelfOf(kind: string): ShelfId {
  let s = shelves.get(kind);
  if (!s) {
    const probe: ActivityInfo = { ...filler(0), kind };
    s = arrange([probe, ...FILLERS], [], [0, 0], { anywhere: () => false, busy: true }).shelves[0]?.id ?? 'more';
    shelves.set(kind, s);
  }
  return s;
}

export function board(A: Service | undefined, me: XZ, claimed?: Claim): Board {
  const all = A?.list ?? [], list = offered(all, me, claimed);
  if (!list.length) return { list, picks: [], shelves: [], short: true };
  list.splice(0, list.length, ...leadWithOpening(list, all));
  for (const a of list) if (a.kind === 'intro') { if (caseyOf(A, a)) waits.add(a); else waits.delete(a); }
  const o = { anywhere: onDemand, wanted: A?.suggestion, busy: !!A?.objective };
  const long = catalog(list, all, me, o);
  if (long) return { list, ...long, short: false };
  const c = arrange(list, all, me, o);
  return { list, lead: c.lead, picks: [], shelves: c.shelves, short: true };
}

export function upNext(b: Board): ActivityInfo | undefined {
  return b.lead ?? b.picks[0] ?? b.list.find((a) => !a.done) ?? b.list[0];
}

const waits = new WeakSet<ActivityInfo>();

export type Group = 'At Casey' | 'Start anywhere' | 'Around campus' | 'Completed';
export const groupOf = (a: ActivityInfo): Group => (waits.has(a) ? 'At Casey' : onDemand(a) ? 'Start anywhere' : a.done ? 'Completed' : 'Around campus');

export type Order = 'near' | 'pay' | 'new';
export function grouped(list: readonly ActivityInfo[], order: Order = 'near'): { title: string; list: ActivityInfo[] }[] {
  if (order === 'pay') return list.length ? [{ title: 'Best paying', list: [...list].sort((a, b) => (b.reward || 0) - (a.reward || 0)) }] : [];
  const out: { title: string; list: ActivityInfo[] }[] = [];
  for (const a of list) {
    if (order === 'new' && a.done) continue;
    const g = groupOf(a), last = out[out.length - 1];
    if (last?.title === g) last.list.push(a); else out.push({ title: g, list: [a] });
  }
  return out;
}


export const SHELF_LOOK: Record<ShelfId, { color: string; deep: string; glyph: string; short: string }> = {
  story: { color: '#f26b1d', deep: '#b8321a', glyph: 'book', short: 'Story' },
  jobs: { color: '#2f7cf6', deep: '#1b3fa8', glyph: 'briefcase', short: 'Jobs' },
  racing: { color: '#f0434f', deep: '#9c1638', glyph: 'flag', short: 'Racing' },
  games: { color: '#9a55e8', deep: '#4f2aa8', glyph: 'trophy', short: 'Games' },
  explore: { color: '#17a67a', deep: '#0b5f63', glyph: 'compass', short: 'Explore' },
  more: { color: '#6b7a90', deep: '#36415a', glyph: 'sparkle', short: 'More' },
};
export const lookOf = (a: ActivityInfo) => SHELF_LOOK[shelfOf(a.kind)] ?? SHELF_LOOK.more;

const GLYPHS: Record<string, string> = {
  driving_school: 'steering', stunt_challenge: 'gauge', tour_guide: 'people', club_fair: 'people', errand_parcel: 'mail',
  errand_drink: 'drink', parcel_favor: 'gift', sparring: 'dumbbell', furniture_delivery: 'box', skate_session: 'skate',
  dash: 'run', friendly_sprint: 'run', sprint_chase: 'run', taxi: 'taxi', delivery: 'food', bike_time_trial: 'timer',
};
export const glyphOf = (a: ActivityInfo, fallback?: string) =>
  (Object.hasOwn(GLYPHS, a.kind) ? GLYPHS[a.kind] : undefined) ?? signOf(a.kind) ?? activityGlyph(a) ?? (fallback && fallback !== 'check' ? fallback : lookOf(a).glyph);


export const medal = (a: ActivityInfo): Medal | null => (medalOf(a) ? a.medal! : null);

export function titles(a: ActivityInfo): { title: string; kind: string } {
  const kind = activityKind(a), name = a.name || kind;
  const cut = name.indexOf(': ');
  if (cut > 0) {
    const head = name.slice(0, cut), rest = name.slice(cut + 2);
    if (rest && (head.toLowerCase() === kind.toLowerCase() || (a.kind === 'photo' && head === 'Photo challenge'))) return { title: rest, kind };
  }
  const lv = /^(.+) · (Level \d+)$/.exec(name);
  return lv ? { title: lv[1], kind: `${kind} · ${lv[2]}` } : { title: name, kind };
}

export interface About {
  text: string;
  chapter?: { series: string; n: number; of: number };
  ladder: { medal: Medal; goal: string }[];
  gold?: string;
  best?: string;
  next?: { rank: string; text: string };
  levels?: { done: number; of: number };
  level?: string;
}

const SCORE = String.raw`(\d[\d,]*)`;
export function about(a: ActivityInfo): About {
  let t = withoutMedal(a).trim();
  const r: About = { text: '', ladder: [] };
  const take = (re: RegExp, f: (m: RegExpExecArray) => void) => { const m = re.exec(t); if (m) { f(m); t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim(); } };

  take(/\s*\(([^()]+), chapter (\d+) of (\d+)\)\s*$/i, (m) => { r.chapter = { series: m[1], n: +m[2], of: +m[3] }; });
  take(/\s*For gold: (.+?)\.?\s*$/, (m) => { r.gold = capital(m[1]); });
  take(new RegExp(String.raw`\s*(?:Bronze ${SCORE}, silver|Silver) ${SCORE}, gold ${SCORE}\.`), (m) => {
    if (m[1]) r.ladder.push({ medal: 'bronze', goal: m[1] });
    r.ladder.push({ medal: 'silver', goal: m[2] }, { medal: 'gold', goal: m[3] });
  });
  if (!r.ladder.length) take(/\s*Silver at ([\d–-]+)( or better)?, gold at ([\d–-]+)\./, (m) => { r.ladder.push({ medal: 'silver', goal: m[2] ? `${m[1]}+` : m[1] }, { medal: 'gold', goal: m[3] }); });
  take(new RegExp(String.raw`\s*Your (?:best(?: here)?|record): ${SCORE}(?: \([^)]*\))?\.(?=\s|$)`), (m) => { r.best = m[1]; });
  take(/\s*Up next as ([^:.]{1,30}): (.+?)\.(?=\s+\d+ of \d+ levels|\s+All levels|$)/, (m) => { r.next = { rank: m[1], text: capital(m[2]) }; });
  take(/\s*(\d+) of (\d+) levels cleared\./, (m) => { r.levels = { done: +m[1], of: +m[2] }; });
  take(/(?:^|\s)(Easy|Medium|Hard): [^.]+\./, (m) => { r.level = m[1]; });
  r.text = t || withoutMedal(a).trim();
  return r;
}

export function pitch(text: string, most = 84): string {
  const parts = text.match(/.+?(?:[.!?]+(?=\s|$)|$)/g) ?? [text];
  let out = '';
  for (const p of parts) { if (out && (out.length >= 40 || out.length + p.length > most)) break; out += p; }
  return out.trim();
}


export type ActId = 'travel' | 'guide' | 'start' | 'route' | 'map' | 'resume';
export interface Act { id: ActId; label: string; note?: string; off?: boolean }
export interface Plan { main: Act; more: Act[]; why: string; note: string }

export function plan(A: Service, a: ActivityInfo, far: number, why: string, away: string): Plan {
  const any = onDemand(a), verb = a.done ? 'Play again' : a.kind === 'intro' && opening.saved() ? 'Resume' : 'Start';
  const map: Act = { id: 'map', label: 'Show on map' };
  if (engaged(A) && A.active?.id === a.id) return { main: { id: 'resume', label: 'Keep playing' }, more: any ? [] : [map], why: '', note: '' };

  const routed = enRoute(A), same = routed && A.active?.id === a.id, swap = routed && !same;
  const off = !!why, tail = (s: string) => (swap && !off ? (s ? `${s} · replaces your route` : 'Replaces your route') : s);
  if (!any && far > FAR) {
    const guide: Act = same && !off ? { id: 'guide', label: 'Already on the way', note: 'Your route leads here', off: true } : { id: 'guide', label: 'Guide me there', note: tail(`Follow a route for ${away}`), off };
    return { main: { id: 'travel', label: a.done ? 'Replay now' : a.kind === 'intro' && opening.saved() ? 'Resume now' : 'Start now', off }, more: [guide, map], why, note: off ? '' : tail('Travel straight to the start') };
  }
  return { main: { id: 'start', label: verb, off }, more: any ? [] : [{ id: 'route', label: 'Set route' }, map], why, note: off ? '' : tail(!any ? '' : a.kind === 'intro' && !a.done ? (opening.saved() ? 'Continues where you left off' : 'Leads you to Casey') : 'Starts wherever you are') };
}

export type RunActId = 'restart' | 'abandon' | 'travel' | 'cancel';
export interface RunAct { id: RunActId; label: string; note?: string; ask?: { title: string; text: string; action: string } }

export function runActs(A: Service, o: { restart: boolean; chased: boolean }): RunAct[] {
  const title = A.objective?.title || A.active?.name || 'this activity';
  if (enRoute(A)) {
    const a = A.active, out: RunAct[] = [];
    if (a && !a.dynamic && !o.chased) out.push({ id: 'travel', label: 'Start now', note: 'Travel straight to the start' });
    out.push({ id: 'cancel', label: 'Cancel route' });
    return out;
  }
  const out: RunAct[] = [];
  if (o.restart) out.push({ id: 'restart', label: 'Restart', ask: { title: 'Restart activity?', text: `${title} starts over from the beginning.`, action: 'Restart' } });
  out.push({ id: 'abandon', label: 'Abandon', ask: { title: 'Abandon activity?', text: `Your progress in ${title} will be lost.`, action: 'Abandon' } });
  return out;
}

export const isRetry = (q: Shortcut) => q.label.startsWith('Retry');
export const retryName = (q: Shortcut) => q.label.replace(/^Retry:?\s*/, '') || q.label;

export function placeLinks(links: readonly Shortcut[], routed: boolean) {
  const retry = links.filter(isRetry);
  let rest = links.filter((q) => !isRetry(q));
  const ride = routed ? rest.find((q) => q.label === 'My garage') : undefined;
  if (ride) rest = rest.filter((q) => q !== ride);
  return { retry, ride, rest };
}

export const packReady = (A: Service | undefined) => (A?.inventory ?? []).filter((i) => i.usable).reduce((t, i) => t + i.count, 0);


export interface Tally {
  done: number; total: number; wins: number;
  medals: Record<Medal, number>;
  won: ActivityInfo[];
  times: ActivityInfo[];
  story: { done: number; total: number };
}

export function tally(list: readonly ActivityInfo[], all: readonly ActivityInfo[] = list): Tally {
  const medals: Record<Medal, number> = { gold: 0, silver: 0, bronze: 0 }, won: ActivityInfo[] = [], times: ActivityInfo[] = [];
  let done = 0, total = 0, wins = 0;
  for (const a of list) {
    wins += a.completions ?? (a.done ? 1 : 0);
    if (!a.id.startsWith('encounters-')) { total++; if (a.done) done++; }
    const m = medal(a);
    if (m) { medals[m]++; won.push(a); }
    if (a.bestTime) times.push(a);
  }
  won.sort((a, b) => MEDALS.indexOf(a.medal!) - MEDALS.indexOf(b.medal!));
  const story = { done: 0, total: 0 };
  for (const a of all) {
    if (!a || a.kind === 'intro' || shelfOf(a.kind) !== 'story') continue;
    const c = about(a).chapter;
    if (a.done) story.done++;
    story.total = Math.max(story.total + (c ? 0 : 1), c?.of ?? 0);
  }
  story.total = Math.max(story.total, story.done);
  return { done, total, wins, medals, won, times, story };
}

export function facts(A: Service | undefined, why: string, links: readonly Shortcut[] = []): string {
  if (!A) return why;
  return [runKey(A), why, A.retryable?.id ?? '', A.reputation?.level ?? 0, A.collectibles?.found ?? 0, links.map((q) => `${q.label}${q.disabled ? '-' : ''}`).join()].join('|');
}

export function listKey(list: readonly ActivityInfo[] | undefined): string {
  let h = 0, n = 0;
  for (const a of list ?? []) {
    if (!a) continue;
    n++;
    const s = a.id;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    h = (h * 31 + (a.done ? 1 : 0) + (a.completions ?? 0) * 2 + (a.medal ? MEDALS.indexOf(a.medal) + 7 : 0)) | 0;
  }
  return `${n}.${h}`;
}

export function find(A: Service | undefined, id: unknown): ActivityInfo | undefined {
  if (typeof id !== 'string' || !id || !A) return undefined;
  const list = A.list ?? [];
  const hit = list.find((a) => a?.id === id) ?? (A.active?.id === id ? A.active : undefined);
  if (hit) return isXZ(hit.at) && hit.kind !== 'discovery' ? hit : undefined;
  const m = /^(.+)-\d+$/.exec(id);
  return m ? list.find((a) => a && onDemand(a) && a.kind === m[1] && isXZ(a.at) && !retired(a)) : undefined;
}
