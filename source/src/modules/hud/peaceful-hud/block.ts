import { allows, peaceful } from '../../../core/peaceful.ts';
import { markerAllowed, missionAllowed, type MissionLike } from './allowed.ts';
import { borrowOffer, borrowRefused } from '../../../core/peaceful-keys/borrow.ts';
import { borrowMark, borrowNotice } from './borrow.ts';
import { hideMoreLayers } from './layers.ts';
import { playAttack, playHint, readMark, START, stepKept, withoutLawful, type Marked } from './lawful.ts';
import { moreRough, roughEffect, roughKey, withoutFriendly } from './more.ts';

export const chaseShown = () => allows('police');
export const fightShown = () => allows('fight');

export const shownLevel = (P: { level?: number } | null | undefined) => (chaseShown() ? P?.level ?? 0 : 0);

const FRIENDLY = /\b(fight song|fighting illini|punch (bowl|card|line)|punch in|steal(ing)? (a )?base|escape room|knock knock|knock on|police (station|department|headquarters)|chase (down )?(the |your )?(runaway )?(flyers|papers|notes|balloons|leaves|bubbles|rover|kite|time|record|ghost|leader|rivals?|sunset|customer|sheet music|backup|lost)|smash(ed)? (the |your |a )?(record|time|best)|grab a bite|boxing day)\b/gi;

const ROUGH = new RegExp([
  String.raw`\b(fight(s|ing|er|ers)?|brawl(s|ing|er)?|punch(es|ing|ed)?|uppercut|shov(e|ed|ing)|tackl(e|ed|ing)|spar|sparring|boxing|melee|takedowns?|knock(ed)? ?(out|down)|counter knockdown|grab coming|dodged the grab|dodge their grabs|knock (him|her|them) out|beat (him|her|them|up)|one more hit|break free|guard up|crouch behind cover|counter-?punch|mugg(er|ing)|thugs?)\b`,
  String.raw`\b(thief|thieves|theft|steal(s|ing)?|stole|stolen|carjack(s|ed|ing)?|hotwir(e|ed|ing)|joyrid(e|er|ing)|shoplift(s|ed|ing)?|heist|robbery|robbed|break(ing)? in(to)?|broke into|pickpocket|pull (the )?(driver|rider) out|smash the window|pick the lock)\b`,
  String.raw`\b(wanted level|wanted stars?|busted|arrest(s|ed|ing)?|surrender|handcuffs?|cops|cruisers|roadblocks?|respray|spray bay|hideouts?|pursuit|pursuers?|pursuing|fugitive|suspects?|getaway|evad(e|ed|ing)|evasion|cordon|search area|lay low|lie low|spotted again|got away|escaping|escaped the|stop to hide|tyres shredded|called it in|cut off the call|that witness|a witness|tipster)\b`,
  String.raw`\b(los(e|t|ing)|shake|shaking|shook) (the )?(cops|police)\b`,
  String.raw`\b(police|officers?) (have|has|are|is|cannot|can.t|only|lost|saw|spotted|coming|following|fight)\b`,
  String.raw`\b(an officer|off your (tail|wheel)|nearly lost|shook them|slipped away|out of sight|helicopter (has|left)|heat dies down|out the other side|last warning|seconds to move)\b`,
  String.raw`\bthey (lost you|saw you|heard you|caught up|overshot|recogni[sz]ed you|cut in front|got a hand|have hold|are worn out)\b`,
  String.raw`\b(stakeout|take (him|her|them) down|ram (him|her|them)|ran over|run over|hit and run|hit a pedestrian|vandal\w*)\b`,
  String.raw`\b(grabbed!|escaped!)|^escaped$`,
  String.raw`\{(key:)?(attack|heavy|punch|melee|fight|shove|steal|block)[^}]*\}`,
].join('|'), 'i');

const NAMED = /^(route set|waypoint set|discovered|saved to your places|keepsake|you have arrived)\b/i;

const CHASE = /\b(chase|chasing|chased)\b/i;

export function wordsShown(text: string | null | undefined, friendly = false): boolean {
  if (!peaceful() || !text) return true;
  const s = String(text);
  if (NAMED.test(s)) return !/\b(hide-?out|safe ?house|chop ?shop|respray|thief|heist|getaway)\b/i.test(s);
  return calm(s, friendly, false);
}

function calm(s: string, friendly: boolean, lawful: boolean, play = friendly) {
  const t = withoutLawful(withoutFriendly(s).replace(FRIENDLY, ' '), play, lawful);
  return !ROUGH.test(t) && !moreRough(t, friendly) && (friendly || !CHASE.test(t));
}

const FRIENDLY_KINDS = new Set(['delivery', 'street_race', 'bike_race', 'tour', 'collectibles', 'taxi', 'dash', 'photo', 'discovery']);
const FRIENDLY_IDS = /^(errands-|explore-|pastimes-|quadlife-|skate-|racing-|roadtrips-|veo)/;

interface Acts<O> { active?: MissionLike | null; objective?: O | null; list?: readonly MissionLike[]; acts?: readonly MissionLike[] }
type Goal = { title?: string; text?: string };

const asks = (A: object) => typeof (A as { allowed?: unknown }).allowed === 'function';

export function actShown(A: object | null | undefined, a: MissionLike): boolean {
  if (!peaceful()) return true;
  if (A && asks(A)) return missionAllowed(A, a);
  if (FRIENDLY_IDS.test(a.id ?? '') || a.kind === 'intro' || /^(story-|intro)/.test(a.id ?? '')) return true;
  if (FRIENDLY_KINDS.has(a.kind ?? '')) return missionAllowed(A, { id: a.id, kind: a.kind });
  return missionAllowed(A, a);
}

export function goalHidden(A: Acts<Goal> | null | undefined): boolean {
  if (!peaceful() || !A) return false;
  const a = A.active, o = A.objective;
  if (a && !actShown(A, a)) return true;
  if (!o || (a && asks(A))) return false;
  return !wordsShown(o.text, !!a && (FRIENDLY_IDS.test(a.id ?? '') || FRIENDLY_KINDS.has(a.kind ?? '')));
}

export const noticeShown = (text: string | null | undefined, A?: Acts<Goal> | null) => !borrowNotice(text, !!A?.active) && wordsShown(text, !!A?.active && !goalHidden(A));

export function shownGoal<O extends Goal>(A: Acts<O> | null | undefined): O | null | undefined {
  return goalHidden(A) ? null : A?.objective;
}

const OWN = /^(vehicles:|garage:|cabby:|transit:|hud:|veo|home)/;
const ROUGH_ICON = /^(fist|punch|fight|skull|gun|knife|mask|siren|cop|thief|handcuffs)$/i;
type Mark = { id: string; kind?: string; label?: string; icon?: string };

const kept = (m: Mark) => m.id === 'vehicles:starter' || m.kind === 'police_station' || m.kind === 'home' || OWN.test(m.id);

export function markShown(m: Mark, A?: Acts<Goal> | null): boolean {
  if (!peaceful()) return true;
  if (!markerAllowed(m) || borrowMark(m, !!A?.active)) return false;
  if (kept(m)) return true;
  if (ROUGH_ICON.test(m.icon ?? '') || goalHidden(A) || /(^|[^a-z])(safehouse|safe-house|chopshop|chop-shop|getaway|heist|brawl|sparring)([^a-z]|$)/i.test(`${m.id} ${m.kind ?? ''}`)) return false;
  if (m.id === 'encounters:offer' && A?.list) {
    const a = A.list.find((q) => q.name === m.label && q.id?.startsWith('encounters-'));
    if (a) return actShown(A, a);
  }
  if (A?.active && asks(A)) return true;
  if (!m.label || wordsShown(m.label, !!A?.active)) return true;
  return namedShown(m.label, A) === true;
}

function namedShown(name: string, A: Acts<Goal> | null | undefined): boolean | undefined {
  if (!A || !asks(A)) return undefined;
  const a = (A.acts ?? A.list)?.find((q) => q.name === name);
  return a ? actShown(A, a) : undefined;
}

class Marks<T extends Mark> extends Set<T> {
  private acts: () => Acts<Goal> | null | undefined;
  constructor(acts: () => Acts<Goal> | null | undefined) { super(); this.acts = acts; }
  private shown(m: T) { return markShown(m, this.acts()); }
  override add(m: T) {
    for (const o of super[Symbol.iterator]()) if (o.id === m.id) super.delete(o);
    if (markerAllowed(m)) super.add(m);
    return this;
  }
  private now() { return new Set([...super[Symbol.iterator]()].filter((m) => this.shown(m))); }
  override [Symbol.iterator]() { return this.now()[Symbol.iterator](); }
  override values() { return this.now().values(); }
  override keys() { return this.now().keys(); }
  override entries() { return this.now().entries(); }
  override forEach(f: (v: T, v2: T, s: Set<T>) => void, self?: unknown) { for (const m of this) f.call(self, m, m, this); }
}

export function shownMarks<T extends Mark>(acts: () => Acts<Goal> | null | undefined): Set<T> {
  return peaceful() ? new Marks<T>(acts) : new Set<T>();
}

function theftMarked(t: boolean | (() => boolean) | undefined) {
  if (typeof t !== 'function') return !!t;
  try { return !!t(); } catch { return true; }
}

export function promptShown(p: { action?: string; label?: string; item?: object }, A?: Acts<Goal> | null): boolean {
  if (!peaceful()) return true;
  const item = p.item as Marked | undefined;
  if (theftMarked(item?.theft)) return false;
  const rough = readMark<string | boolean>(item?.rough, true);
  if (rough) return false;
  if (/^(heavy|punch|shove|steal|block)$/.test(p.action ?? '')) return false;
  if (rough === false) return true;
  const label = p.label ?? '', running = !!A?.active && !goalHidden(A);
  const mission = readMark<string | MissionLike | null>(item?.mission, null);
  if (mission && A && asks(A) && !missionAllowed(A, mission)) return false;
  if (p.action === 'attack' && !playAttack(label, item, running)) return false;
  const start = START.exec(label), named = start ? namedShown(start[1], A) : undefined;
  if (named !== undefined) return named;
  const id = typeof mission === 'string' ? mission : mission?.id ?? A?.active?.id;
  const friendly = running || (!!mission && !!A && asks(A));
  if (wordsShown(label, friendly)) return true;
  if (NAMED.test(label) || (friendly && !stepKept(id, label))) return false;
  return calm(label, friendly, readMark<boolean>(item?.theft, true) === false, friendly || !!item?.play);
}

export function shownPrompts<T extends { action?: string; label?: string; item?: object }>(list: T[], A?: Acts<Goal> | null): T[] {
  return peaceful() ? list.filter((p) => !borrowRefused(p.item as never, p.label ?? '') && borrowOffer(p.label ?? '', p.action) !== false && promptShown(p, A)) : list;
}

let keyActs: () => Acts<Goal> | null | undefined = () => null;
export const watchKeys = (read: () => Acts<Goal> | null | undefined) => { keyActs = read; };

export function shownKeys<T extends readonly [string, string]>(keys: T[], A: Acts<Goal> | null | undefined = keyActs()): T[] {
  if (!peaceful()) return keys;
  const friendly = !!A?.active && !goalHidden(A);
  return keys.filter(([k, l]) => {
    const key = friendly && /^attack$/i.test(k) && playHint(l) ? '' : k;
    return !roughKey(key, l, friendly) && wordsShown(`${key} ${l}`.trim(), friendly);
  });
}

export function shownEffects<T extends { name: string }>(list: readonly T[]): readonly T[] {
  return peaceful() ? list.filter((e) => !roughEffect(e.name) && wordsShown(e.name)) : list;
}

export const HIDDEN = '.gc-stars, .gc-chase, .gc-pursuit, .gc-pursuit-call, .gc-pursuer, .gc-threat, [data-threat], .gc-pmap, .fr, .fr-host, .fr-layer, .fr-card, [data-melee], [data-fight], .td-hud, .td-dock, .td-call, .td-edge, .td-ghost';

export function hideRoughLayers() {
  hideMoreLayers();
  if (!peaceful() || typeof document === 'undefined' || document.getElementById('peaceful-hud')) return;
  const st = document.createElement('style');
  st.id = 'peaceful-hud';
  st.textContent = `${HIDDEN} { display: none !important; }`;
  document.head.append(st);
}

const views = new WeakMap<object, object>();

export function shownServices<T extends { activities?: Acts<Goal> }>(S: T): T {
  if (!peaceful()) return S;
  let v = views.get(S) as T | undefined;
  if (v) return v;
  const acts = new WeakMap<object, object>();
  const view = (A: Acts<Goal>) => {
    let a = acts.get(A);
    if (!a) acts.set(A, a = new Proxy(A, {
      get: (t, k) => {
        if (k === 'objective') return shownGoal(t);
        const x = Reflect.get(t, k, t);
        return typeof x === 'function' ? x.bind(t) : x;
      },
    }));
    return a;
  };
  v = new Proxy(S, { get: (t, k) => (k === 'activities' && t.activities ? view(t.activities) : Reflect.get(t, k, t)) });
  views.set(S, v);
  return v;
}
