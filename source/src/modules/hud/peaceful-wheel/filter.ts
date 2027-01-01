import type { Act, Context } from '../../../core/keys/scheme.ts';
import type { Page, Slice } from '../../../core/keys/wheel.ts';
import { allows, peaceful, type Rough } from '../../../core/peaceful.ts';
import { missionSeam, type Work } from './seams.ts';
import { PLAY_ACT, roughAct, roughId, roughWords } from './words.ts';

export type RoughMark = Rough | boolean | (() => Rough | boolean | undefined);
export type Activity = string | Work;

export interface Marks {
  rough?: RoughMark;
  theft?: boolean | (() => boolean);
  play?: boolean;
  activity?: Activity;
}

export interface Judge {
  allowed(a: Activity): boolean | undefined;
  named(name: string): Work | undefined;
  playing(): boolean;
  verdict(s: Slice, c: Context, page: Page): boolean | undefined;
  dress(s: Slice, c: Context, page: Page): Slice;
  settle(list: Slice[], c: Context, page: Page): Slice[];
}

let judge: Judge | null = null;
export const judgeWith = (j: Judge | null) => { judge = j; };

const FRIENDLY_IDS = /^(?:errands-|explore-|pastimes-|quadlife-|skate-|racing-|roadtrips-|veo|jobs-(?:medic|care|fire|moving|parade)|garage-showoff|story-|intro|encounters-(?:sprint|relay|search|challenge|lift|stranded))/;
const FRIENDLY_KINDS = new Set(['delivery', 'street_race', 'bike_race', 'tour', 'collectibles', 'taxi', 'dash', 'photo', 'discovery', 'paramedic', 'firefighter']);
const ROUGH_MISSION = /(?:^|[-_:])(?:fight|fights|brawl|spar|sparring|bout|boxing|boxer|scuffle|duel|melee|punch|theft|thief|steal|stolen|heist|carjack|joyride|joyrider|repo|shoplift|chase|pursuit\w*|patrol|stakeout|sting|takedown|prankster|getaway|escape|evade|fugitive|raid|raiders|ambush|assault|mayhem|rampage|demolition|smash|vandal|garage-pickup)(?:[-_:]|$)/i;

export function activityAllowed(a: Activity): boolean {
  if (!peaceful()) return true;
  try {
    const said = judge?.allowed(a);
    if (said !== undefined) return said;
    if (missionSeam.missionAllowed) return missionSeam.missionAllowed(a) !== false;
    const w = typeof a === 'string' ? { id: a } : a;
    if (FRIENDLY_IDS.test(w.id)) return true;
    if (ROUGH_MISSION.test(`${w.id}-${w.kind ?? ''}`)) return false;
    if (FRIENDLY_KINDS.has(w.kind ?? '')) return true;
    return !roughWords(w.name) && !roughWords(w.description);
  } catch { return false; }
}

const START = /^(?:Start|Replay|Retry|Restart|Continue|Resume|Join|Play|Accept|Begin|Next|Up next|Again|Go to)(?: now)?: ?(.+?)(?: · .*)?$/i;

export function namedAllowed(t: string | undefined): boolean | undefined {
  if (!t) return undefined;
  const m = START.exec(t), w = judge?.named(m ? m[1] : t);
  if (w) return activityAllowed(w);
  if (!m) return undefined;
  return roughWords(m[1]) || roughId(m[1]) ? false : undefined;
}

const KNOWN = new Set(['skate', 'heal', 'map', 'phone', 'camera', 'walk', 'unstick', 'garage', 'lights', 'activities', 'cabby', 'cabby-accept', 'cabby-skip', 'cabby-stop', 'own-car', 'own-recover', 'horn', 'radio-page']);
const ROUGH_ICONS = new Set(['fist', 'punch', 'police', 'wanted', 'weapon', 'gun', 'bomb', 'skull', 'handcuffs', 'knife', 'sword', 'fight', 'attack', 'lockpick', 'chase']);

const markOf = <T>(m: T | (() => T | undefined) | undefined) => (typeof m === 'function' ? (m as () => T | undefined)() : m);

export function sliceBlocked(s: Slice, c: Context = 'foot', page: Page = 'actions'): boolean {
  if (!peaceful()) return false;
  try {
    const theft = markOf(s.theft), mark = markOf(s.rough);
    if (theft === true) return !allows('theft');
    if (mark === true) return true;
    if (mark) return !allows(mark);
    if (s.activity !== undefined && !activityAllowed(s.activity)) return true;
    const said = judge?.verdict(s, c, page);
    if (said !== undefined) return said;
    if (mark === false) return false;
    return roughSlice(s, c, theft !== false);
  } catch { return true; }
}

export function roughSlice(s: Slice, c: Context, theft: boolean): boolean {
  const act = s.act as string | undefined, play = !!s.play || c === 'game' || c === 'skate' || !!judge?.playing();
  const a = roughAct(act);
  if (a && !allows(a)) return true;
  const known = KNOWN.has(s.id) || s.activity !== undefined;
  if (!known) {
    const r = roughId(s.id, theft, play);
    if (r && !allows(r)) return true;
  }
  if (ROUGH_ICONS.has(s.icon)) return true;
  for (const t of [s.label, s.short, s.detail, s.off, s.confirm, s.badge]) {
    if (!t) continue;
    const n = namedAllowed(t);
    if (n !== undefined) { if (!n) return true; continue; }
    if (s.activity !== undefined) continue;
    const r = roughWords(t, theft, play);
    if (r && !allows(r)) return true;
  }
  if (act === 'attack' || act === 'vehicleFire') return !play && !PLAY_ACT.test(`${s.label} ${s.detail ?? ''}`);
  return false;
}

interface Guard { run?: () => void; act?: Act; c: Context; page: Page; root: Slice; rootGuard?: Guard; dropped: boolean }
const guards = new WeakMap<Slice, Guard>();
const guarded = new WeakSet<() => void>();

function originOf(s: Slice): Slice {
  const g = guards.get(s);
  if (!g) return s;
  const r = g.rootGuard ?? g;
  const o = { run: r.run, act: r.act } as Slice;
  for (const k of Object.keys(g.root)) if (k !== 'run' && k !== 'act') (o as unknown as Record<string, unknown>)[k] = (g.root as unknown as Record<string, unknown>)[k];
  return o;
}

function judged(was: Slice, c: Context, page: Page): Slice | null {
  try {
    const out = judge ? judge.dress(was, c, page) : was;
    return sliceBlocked(out, c, page) ? null : out;
  } catch (e) { console.warn('[controls] wheel', e); return null; }
}

export function sliceMay(s: Slice): boolean {
  if (!peaceful()) return true;
  const g = guards.get(s);
  if (!g) return !!judged(s, 'foot', 'actions');
  if (g.dropped || g.rootGuard?.dropped) return false;
  return !!judged(originOf(s), g.c, g.page);
}

function lock(s: Slice, g: Guard) {
  const runDesc = Object.getOwnPropertyDescriptor(s, 'run'), actDesc = Object.getOwnPropertyDescriptor(s, 'act');
  if (!Object.isExtensible(s) || runDesc?.configurable === false || actDesc?.configurable === false) return false;
  const run = () => { if (sliceMay(s)) g.run?.call(g.root); };
  guarded.add(run);
  Object.defineProperty(s, 'run', {
    configurable: true, enumerable: true,
    get: () => (g.run ? run : undefined),
    set: (f: (() => void) | undefined) => { if (!f || !guarded.has(f)) g.run = f; },
  });
  Object.defineProperty(s, 'act', {
    configurable: true, enumerable: true,
    get: () => (sliceMay(s) ? g.act : undefined),
    set: (a: Act | undefined) => { g.act = a; },
  });
  guards.set(s, g);
  return true;
}

function disarm(s: Slice, c: Context, page: Page) {
  const g = guards.get(s);
  if (g) { g.dropped = true; g.c = c; g.page = page; return; }
  lock(s, { run: s.run, act: s.act, c, page, root: s, dropped: true });
}

function arm(s: Slice, out: Slice, c: Context, page: Page): Slice {
  let g = guards.get(s);
  if (!g) {
    g = { run: s.run, act: s.act, c, page, root: s, dropped: false };
    if (!lock(s, g)) g = { run: s.run, act: s.act, c, page, root: { ...s }, dropped: false };
  }
  const root = g.rootGuard ?? g;
  root.dropped = false; root.c = c; root.page = page;
  const copy = { ...out };
  lock(copy, { run: out.run, act: out.act, c, page, root: root.root, rootGuard: root, dropped: false });
  return copy;
}

const handed = new Map<string, Slice[]>();
let filtered = 0;
export const filteredRadio = () => filtered;

export function peacefulSlices(all: Slice[], c: Context, page: Page): Slice[] {
  const last = new Map<string, Slice>();
  let gone = 0;
  for (const s of all) {
    if (!s) continue;
    const out = judged(originOf(s), c, page);
    if (out) { last.set(s.id, arm(s, out, c, page)); continue; }
    gone++;
    disarm(s, c, page);
    const before = last.get(s.id);
    if (before && !before.run) { disarm(before, c, page); last.delete(s.id); }
  }
  if (page === 'radio') filtered = gone;
  const list = [...last.values()].sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
  const out = (judge ? judge.settle(list, c, page) : list).map((s) => (guards.has(s) ? s : arm(s, s, c, page)));
  const ids = new Set(out.map((s) => s.id));
  for (const s of handed.get(page) ?? []) if (!ids.has(s.id)) disarm(s, c, page);
  handed.set(page, out);
  return out;
}
