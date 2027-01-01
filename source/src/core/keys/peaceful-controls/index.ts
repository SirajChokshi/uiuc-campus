


import { allows } from '../../peaceful.ts';
import { borrowOffer } from '../../peaceful-keys/borrow.ts';
import { roughIn } from '../../peaceful-keys/words.ts';
import { BUTTONS, CONTEXTS, EXTRA, KEYS, useIn, type Button, type Context, type Slot, type Use } from '../scheme.ts';

export const mayFight = () => allows('fight');

const FIGHT = new Set(['heavy', 'guard', 'dodge', 'block', 'punch', 'jab', 'shove', 'throw', 'grab', 'clinch', 'counter', 'parry', 'strike', 'melee', 'fight', 'tackle', 'kick', 'haymaker', 'combo', 'attackkey', 'attack', 'vehiclefire', 'steal', 'carjack', 'hijack', 'breakin', 'takedown', 'surrender', 'ram']);
const ROUGH_ID = /punch|fight|attack|melee|shove|tackle|jab|uppercut|haymaker|brawl|clinch|counter|dodge|guard|wrestle|steal|carjack|hijack|weapon|hotwire|lockpick|breakin|shoplift|pickpocket/i;
const KNOWN = new Set<string>([...Object.keys(EXTRA), 'forward', 'back', 'left', 'right', 'sprint', 'jump', 'interact', 'vehicle', 'heal', 'horn', 'radio', 'camera', 'map', 'phone', 'unstick', 'walk', 'pause', 'lights', 'time', 'weather', 'lookLeft', 'lookRight', 'skateboard', 'slide', 'more', 'tuner', 'move', 'steer', 'pedals', 'look', 'updown']);

export const contextAllowed = (c: string) => mayFight() || c !== 'fight';

export function actionAllowed(a: string, c: Context = 'foot'): boolean {
  if (mayFight()) return true;
  if (c === 'fight') return false;
  if (a === 'attack' || a === 'vehicleFire') return c === 'drive' || c === 'game';
  if (FIGHT.has(a.toLowerCase())) return false;
  return KNOWN.has(a) || !ROUGH_ID.test(a);
}
export { actionAllowed as allowed };

export const allowedContext = (c: Context): Context => (contextAllowed(c) ? c : 'foot');

const FRIENDLY_USE: Partial<Record<Context, Use>> = { game: { does: 'attack', label: 'Play' }, skate: { does: 'interact', label: 'Trick' } };
const FRIENDLY_NAME: Record<string, string> = { attack: 'Action', attackKey: 'Action key', guard: 'Skate grab' };

function filterUse(u: Use | undefined, c: Context): Use | undefined {
  if (!u) return undefined;
  if (u.does === 'attack') return FRIENDLY_USE[c] ?? (actionAllowed('attack', c) ? { ...u, label: 'Vehicle action' } : undefined);
  if (u.does === 'more' && u.idle && !actionAllowed(u.idle, c)) return { does: 'more', label: 'Answer offer' };
  if (!actionAllowed(u.does, c) || !!roughIn(u.label)) return undefined;
  return u;
}

const PEACE_CONTEXTS: readonly Context[] = CONTEXTS.filter((c) => c !== 'fight');
const same = (a: Use | undefined, b: Use | undefined) => !!a && !!b && a.does === b.does && a.idle === b.idle && a.label === b.label;

function filter<T extends { use: Slot['use'] }>(list: readonly T[]): T[] {
  const out: T[] = [];
  for (const s of list) {
    const use: Slot['use'] = {};
    const kept = PEACE_CONTEXTS.map((c) => filterUse(useIn(s, c), c));
    const all = s.use.all && PEACE_CONTEXTS.every((c, i) => s.use[c] || same(kept[i], s.use.all)) ? s.use.all : undefined;
    if (all) use.all = all;
    PEACE_CONTEXTS.forEach((c, i) => { if (kept[i] && (!all || s.use[c])) use[c] = kept[i]; });
    if (Object.keys(use).length) out.push({ ...s, use });
  }
  return out;
}

let keys: readonly Slot[] | null = null, buttons: readonly Button[] | null = null;

export const allowedKeys = (): readonly Slot[] => (mayFight() ? KEYS : (keys ??= filter(KEYS).map((s) => (FRIENDLY_NAME[s.id] ? { ...s, name: FRIENDLY_NAME[s.id] } : s))));
export const allowedButtons = (): readonly Button[] => (mayFight() ? BUTTONS : (buttons ??= filter(BUTTONS)));
export const allowedContexts = (): readonly Context[] => (mayFight() ? CONTEXTS : PEACE_CONTEXTS);

const uses = new Map<Use, Partial<Record<Context, Use | null>>>();
export function allowedUse(c: { use: Slot['use'] }, ctx: Context): Use | undefined {
  const u = useIn(c, ctx);
  if (!u || mayFight()) return u;
  if (ctx === 'fight') return undefined;
  let m = uses.get(u);
  if (!m) uses.set(u, (m = {}));
  return (m[ctx] ??= filterUse(u, ctx) ?? null) ?? undefined;
}

export interface Marks { theft?: boolean | (() => boolean); play?: boolean; rough?: string | boolean | (() => string | boolean | undefined) }

const PLAY = /\b(?:fire|flames?|hose|spray|soak|douse|water|extinguish|put out|confetti|cannon|balloon|bubbles?|snowball|throw|toss|shoot|hoops?|basket|ball|catch|pass|disc|frisbee|darts?|bowl|play|drum|beat|note|photo|snap|camera|picture|trick|ollie|kickflip|flip|skate|paint|clean|wash|kazoo|cheer|wave|launch|aim|serve|rescue|recover|feed|sweep|hammer|fix|repair|pump|cook|pour|scoop)\b/i;
const AT_SOMEONE = /\b(?:at|hit|kick|strike|grab|push|throw|swing|slap|shove)\s+(?:him|her|them|someone|somebody|people)\b/i;
const RESCUE = /\b(?:fire ?fight\w*|fight(?:ing)? (?:the |a )?(?:fires?|flames?|blaze)|(?:snowball|water|food) ?fights?|dodg\w* (?:the )?(?:cones?|puddles?|balloons?|gusts?|confetti|obstacles?)|knock(?:ing)? down (?:the )?(?:cardboard|cutouts?|pins|cans|bottles)|(?:recover|return|find|rescue) (?:the |a |your )?stolen)\b/gi;
const PLAYFUL = /\b(?:knock(?:s|ing)? (?:down|out)|explo\w*|dodg\w*|ambush\w*|hurt\w*|injur\w*|break away|struggle)\b/gi;
const roughWords = (t: string, play: boolean) => { const s = t.replace(RESCUE, ' '); return roughIn(play ? s.replace(PLAYFUL, ' ') : s); };

export function offerAllowed(a: string, c: Context, label = '', marks?: Marks, work = false): boolean {
  if (mayFight()) return true;
  const theft = typeof marks?.theft === 'function' ? marks.theft() : marks?.theft;
  const rough = typeof marks?.rough === 'function' ? marks.rough() : marks?.rough;
  if (theft || c === 'fight' || (rough !== undefined && rough !== false)) return false;
  const play = !!marks?.play || work;
  const shared = a === 'attack' || a === 'vehicleFire';
  if (!actionAllowed(a, c) && !(shared && c === 'foot' && (rough === false || play || PLAY.test(label)))) return false;
  if (a === 'vehicle' && c === 'foot') { const b = borrowOffer(label, a); if (b !== null) return b; }
  if (rough === false) return true;
  if (AT_SOMEONE.test(label)) return false;
  const k = roughWords(label, play);
  return !k || (k === 'theft' && theft === false);
}


let lent = false, work = false;
export function friendlyWork(on: boolean) { work = on; }
export const working = () => work;
export function lendAttack(on: boolean) { lent = on; }
export const attackLent = () => lent && !mayFight();

export const sendable = (a: string, c: Context) => actionAllowed(a, c) || (lent && c === 'foot' && (a === 'attack' || a === 'vehicleFire'));

export function sentUse(c: { use: Slot['use'] }, ctx: Context): Use | undefined {
  const u = allowedUse(c, ctx);
  return !u && lent && ctx === 'foot' && useIn(c, ctx)?.does === 'attack' ? FRIENDLY_USE.game : u;
}

let situation: (() => Context) | null = null;
export function watchSituation(f: (() => Context) | null) { situation = f; }

export function situationNow(c: Context | null, driving: boolean): Context {
  if (c === 'game') return c;
  const now = situation?.() ?? (driving ? 'drive' : 'foot');
  return !c ? now : c === 'drive' && now !== 'drive' ? now : c;
}
