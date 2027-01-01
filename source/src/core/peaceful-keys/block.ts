import type { ActivePrompt, Interaction } from '../interactions.ts';
import { allows, peaceful, type Rough } from '../peaceful.ts';
import { lawfulRows, theftRefused, widenGuard, type Deed } from '../peaceful-theft/guard.ts';
import type { Ctx } from '../types.ts';
import { skipStrangers, strangerRide, watchRides } from './rides.ts';
import { borrowOffer, borrowRefused, markBorrow } from './borrow.ts';
import { missionSeam } from './seams.ts';
import { keepLift, roughLeft, withoutChase, withoutRooms } from './ways.ts';
import { roughBesidesTheft, roughIn, withoutFriendly } from './words.ts';

export type RoughMark = Rough | boolean | (() => Rough | boolean | undefined);
interface Offer extends Deed { rough?: RoughMark; action?: string; at?: unknown }

const ROUGH_ACTIONS = new Set(['punch', 'heavy', 'heavyPunch', 'kick', 'shove', 'tackle', 'grab', 'fight', 'block', 'dodge', 'steal', 'carjack', 'takedown', 'surrender', 'ram']);
const ATTACK = new Set(['attack', 'attackKey', 'guard', 'vehicleFire']);
const PLAY = /\b(?:hose|spray|soak|douse|water|extinguish|put out|confetti|cannon|balloon|bubbles?|snowball|throw|toss|shoot|hoops?|basket|ball|kick|swing|catch|pass|disc|frisbee|dart|bowl|strike|play|drum|beat|note|photo|snap|camera|picture|trick|ollie|shove-it|shoveit|shuvit|spike|serve|volley|kickflip|flip|manual|grind|grab|skate|paint|clean|wash|ring|kazoo|horn|cheer|wave|launch|aim|fire|blast|serve|hit|tap|stop the|press|go|start|use|pick|collect|feed|sweep|hammer|fix|repair|pump|cook|pour|scoop|cut|open)\b/i;
const BARE = /^(?:hit|kick|strike|slap|block|guard|hide|chase|escape|grab|push them|counter|charge|mug|bust|wanted|heat|trap|lookout|backup|bluff|scare|intimidate|bout|duel)$/i;
const BARE_PLAY = /^(?:hit|kick|strike|block|grab|chase|charge|counter|duel|hide)$/i;
const PLACES = /^(?:Enter|Leave|Exit|Go (?:in|on|to|up|down)|Back to|Return to|Walk to|Take (?:the )?(?:elevator|stairs|escalator)|Talk to|Say hi|Board|Bus to|Get off|Sit|Stand up|Order at|Shop at|Check arrivals)\b/;
const START = /^(?:Start|Replay|Retry|Continue|Resume|Join|Play|Accept|Begin|Next|Again)(?: now)?: ?(.+?)(?: · .*)?$/;
const STARTS = /^(?:Start|Replay|Retry|Continue|Resume|Join|Play|Accept|Begin|Start now|Play again|Try again)$/i;
const LEAVES = /^(?:Cancel|Close|Back|Leave|Not now|Later|Quit|Abandon|Decline|No|Never mind|Give up)\b/i;
const THEFT_LATER = /\b(?:stop breaking in|thie(?:f|ves)|stolen|theft|heist|getaway|joyrid\w*|loot|repo|repossess\w*|chop shop|carjack\w*|hijack\w*|robbery|robbers?|burglar\w*|mugger|shoplift\w*)\b/i;
const RECOVER = /\b(?:recover|return|find|rescue|report|clean up)\b/i;

interface Work { id: string; name: string; kind: string; description?: string }
interface Works { active?: Work | null; list?: readonly Work[]; acts?: readonly Work[]; allowed?(w: string | Work): boolean }

let ctx: Ctx | null = null;
const works = () => ctx?.services?.activities as unknown as Works | undefined;
const named = new Map<string, Work>();
let namedAt = -1, namedN = -1;

export function watchPeace(c: Ctx) {
  ctx = c;
  named.clear(); namedAt = namedN = -1;
  watchRides(c);
}

export function peaceStep() { if (peaceful()) { skipStrangers(); const items = (ctx?.interactions as unknown as { items?: Set<Interaction> } | undefined)?.items; if (items) markBorrow(everyPrompt(items)); } }

function work(name: string) {
  const A = works(), list = A?.acts ?? A?.list ?? [], t = Math.floor(ctx?.time ?? 0);
  if (t !== namedAt || list.length !== namedN) {
    named.clear();
    for (const w of list) named.set(w.name, w);
    namedAt = t; namedN = list.length;
  }
  return named.get(name);
}

function allowed(w: Work) {
  const A = works();
  try { return A?.allowed ? A.allowed(w) !== false : missionSeam.missionAllowed ? missionSeam.missionAllowed(w) : true; } catch { return true; }
}

function friendlyWork() {
  const a = works()?.active;
  if (!a || !allowed(a)) return false;
  return !!(works()?.allowed || missionSeam.missionAllowed) || !roughIn(a.name);
}

const fighting = () => !!(ctx?.services?.player as { melee?: { target?: unknown } } | undefined)?.melee?.target;

function lawful(label: string, play: boolean, theftJudged: boolean): boolean {
  const start = START.exec(label), w = start ? work(start[1]) : undefined;
  if (w && !allowed(w)) return false;
  if (w && (works()?.allowed || missionSeam.missionAllowed)) return true;
  if (!start) label = withoutRooms(label);
  if (PLACES.test(label) && !/\b(?:chase|police after)\b/i.test(label)) return true;
  const r = roughBesidesTheft(label, play || !!start);
  if (r && !allows(r)) return false;
  if (!theftJudged && THEFT_LATER.test(label) && !RECOVER.test(label) && roughIn(label) === 'theft' && !allows('theft')) return false;
  const bare = label.trim();
  return !BARE.test(bare) || (BARE_PLAY.test(bare) && (play || friendlyWork()));
}

export function promptText(label: string): boolean {
  if (!peaceful() || !label) return true;
  const b = borrowOffer(label, 'vehicle');
  if (b !== null) return b;
  return !theftRefused({ label }) && lawful(label, false, false);
}

type Step = string | { id: string; name?: string; kind?: string };
const missionOf = (i: Offer): Step | null | undefined => {
  const m = (i as { mission?: Step | (() => Step | null | undefined) }).mission;
  return (typeof m === 'function' ? m() : m) ?? works()?.active;
};
function withoutFriendlyChase(i: Offer, label: string): string {
  if (!missionSeam.stepAllowed) return label;
  const m = missionOf(i), id = typeof m === 'string' ? m : m?.id;
  if (!m || !id) return label;
  const A = works();
  if (A?.allowed ? A.allowed(m as Work | string) === false : !missionSeam.missionAllowed?.(typeof m === 'string' ? { id, name: id, kind: '' } : m)) return label;
  const rest = withoutChase(id, label);
  return rest !== label && !roughLeft(withoutRooms(rest)) && missionSeam.stepAllowed(id, label) ? rest : label;
}

const labelOf = (i: Offer) => String((typeof i.label === 'function' ? i.label() : i.label) ?? '');

export function blocked(i: Offer): boolean {
  if (!peaceful()) return false;
  try {
    const mark = typeof i.rough === 'function' ? i.rough() : i.rough;
    const theft = typeof i.theft === 'function' ? i.theft() : i.theft;
    if (theft === true) return !allows('theft');
    if (mark === false) return false;
    if (mark === true) return true;
    if (mark) return !allows(mark);
    if (theftRefused(i)) return true;
    const action = i.action ?? 'interact', play = !!i.play || friendlyWork();
    const label = play ? withoutFriendlyChase(i, labelOf(i)) : labelOf(i);
    if (ROUGH_ACTIONS.has(action)) return true;
    if (/^break free$/i.test(label.trim())) return action === 'jump' || fighting();
    if (!lawful(label, play, theft === false)) return true;
    const a = works()?.active;
    if (play && a && missionSeam.stepAllowed && !missionSeam.stepAllowed(a.id, withoutFriendly(label))) return true;
    if (action === 'vehicle') return (theft !== false || !label) && strangerRide(label, !i.at);
    if (ATTACK.has(action)) return !play && !PLAY.test(label) && !friendlyWork();
    return false;
  } catch { return false; }
}

widenGuard(blocked);

export function peacefulRows<T extends Offer & { run: () => void }>(rows: T[], play = false, title = ''): T[] {
  if (!peaceful()) return rows;
  keepLift(title, rows);
  const w = work(title.replace(/ · .*$/, ''));
  const gone = w ? !allowed(w) : false;
  return lawfulRows(rows, play).filter((r) => {
    const l = labelOf(r);
    let mark: unknown;
    try { mark = typeof r.rough === 'function' ? r.rough() : r.rough; } catch { mark = true; }
    if (mark === false || LEAVES.test(l)) return true;
    if (gone && STARTS.test(l)) return false;
    const named = work(l);
    return !named || allowed(named);
  });
}

class PeacefulSet extends Set<Interaction> {
  override *values(): Generator<Interaction, undefined, unknown> {
    for (const i of super.values()) if (!blocked(i)) yield i;
    return undefined;
  }
  override [Symbol.iterator]() { return this.values(); }
  override *keys(): Generator<Interaction, undefined, unknown> { return yield* this.values(); }
  override *entries(): Generator<[Interaction, Interaction], undefined, unknown> { for (const i of this.values()) yield [i, i]; return undefined; }
  override forEach(f: (v: Interaction, v2: Interaction, s: Set<Interaction>) => void, self?: unknown) {
    for (const i of this.values()) f.call(self, i, i, this);
  }
  all() { return super.values(); }
}

export const promptSet = (): Set<Interaction> => (peaceful() ? new PeacefulSet() : new Set());
export const everyPrompt = (s: Set<Interaction>): Iterable<Interaction> => (s instanceof PeacefulSet && !Object.hasOwn(s, Symbol.iterator) ? s.all() : s);

export function mayShow(p: ActivePrompt, drawn = false) {
  if (!p.item) return promptText(p.label);
  const was = () => blocked({ label: p.label, rough: p.item.rough, theft: p.item.theft, play: p.item.play, action: p.item.action, at: p.item.at });
  let now = '';
  try { now = labelOf(p.item); } catch { return !was(); }
  if (drawn && now !== p.label) {
    try { if (p.item.enabled && !p.item.enabled()) return !was(); } catch { return !was(); }
  }
  return !blocked(p.item) && (p.label === now || !was());
}

export function keepPeaceful(list: ActivePrompt[], drawn = false): ActivePrompt[] {
  if (!peaceful()) return list;
  const shows = (p: ActivePrompt) => !borrowRefused(p.item, p.label) && borrowOffer(p.label, p.action) !== false && mayShow(p, drawn);
  for (let k = 0; k < list.length; k++) if (!shows(list[k])) return list.filter(shows);
  return list;
}
