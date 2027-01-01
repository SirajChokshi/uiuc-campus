import type { PadLayout } from '../../core/input.ts';
import type { ActivePrompt, Interaction, Interactions } from '../../core/interactions.ts';
import type { Services } from '../../core/types.ts';
import type { ActivitiesService, ActivityInfo, DiscoveryInfo, Medal } from '../activities/api.ts';
import type { AudioBus, AudioService } from '../audio/api.ts';
import { engaged } from '../activities/ncol2/enroute.ts';
import { h, icon, text } from './dom.ts';
import { classicGroups } from './peaceful-screen/classic.ts';
import { learnFriendly } from './peaceful-screen/rules.ts';
import { padFor } from './pad.ts';


type S = Partial<Services>;
const has = (f: unknown) => typeof f === 'function';


const MEDAL_COLOR: Record<Medal, string> = { bronze: '#d58a54', silver: '#c9d3df', gold: '#f7bb45' };

export function medalOf(a: ActivityInfo): { name: string; color: string } | null {
  const m = a.medal;
  return m && Object.hasOwn(MEDAL_COLOR, m) ? { name: m[0].toUpperCase() + m.slice(1), color: MEDAL_COLOR[m] } : null;
}

export function medalTag(m: { name: string; color: string }, below = '', lead = '') {
  const tag = h('span', 'gc-medal', icon('trophy'), lead ? `${lead}${m.name} medal` : m.name);
  tag.style.color = m.color;
  tag.title = `${m.name} medal`;
  return below ? h('span', 'gc-medal-col', tag, text('span', '', below)) : tag;
}

export const withoutMedal = (a: ActivityInfo) => (medalOf(a) ? (a.description || '').replace(/\s*Best: \w+ medal\.\s*$/, '') : a.description || '');

export interface Shortcut { label: string; detail: string; icon: string; color: string; run: () => void; disabled?: boolean }

export function shortcuts(S: S, prompts?: Interactions): Shortcut[] {
  const A = S.activities, out: Shortcut[] = [];
  if (!A) return out;
  const again = has(A.retry) ? A.retryable : null;
  if (again) {
    const why = (S.police?.level ?? 0) > 0 ? 'Lose the police first' : '';
    out.push({ label: `Retry: ${again.name}`, detail: why || 'Try again from the start', icon: 'flag', color: '#ef5a62', disabled: !!why, run: () => { A.retry!(); } });
  }
  const r = A.reputation;
  if (has(A.openProgress) && r) out.push({ label: hasActivitiesKey(A) ? 'Reputation and gear' : 'Reputation', detail: `Level ${r.level} · ${r.title}`, icon: 'trophy', color: MEDAL_COLOR.gold, run: () => A.openProgress!() });
  const garage = S.vehicles && garagePrompt(prompts);
  if (garage) {
    const why = engaged(A) ? 'Finish or abandon the current activity first' : '';
    out.push({ label: 'My garage', detail: why || 'Your cars, auto shops and stunt records', icon: 'car', color: '#3fc7c0', disabled: !!why, run: () => garage.run() });
  }
  return out;
}

const behind = (A: ActivitiesService | undefined) => (A as { flow?: { menuKey?: unknown; canRestart?: unknown } } | undefined)?.flow;

function garagePrompt(prompts: Interactions | undefined) {
  const all = (prompts as { items?: unknown } | undefined)?.items;
  if (all instanceof Set) for (const i of all as Set<Interaction>) if (i.action === 'horn' && !i.at && /garage/i.test(String(i.label))) return i;
}

export function restart(S: S): (() => boolean) | null {
  const A = S.activities;
  if (!A?.objective || !has(A.retry) || (S.police?.level ?? 0) > 0) return null;
  const can = behind(A)?.canRestart;
  if (typeof can === 'boolean' ? !can : !A.active || A.active.kind === 'intro') return null;
  return () => A.retry!();
}


export interface VolumeControl { label: string; lo: number; hi: number; get: () => number; put: (v: number) => void }

export function volumeControls(audio: AudioService | undefined): VolumeControl[] {
  if (!audio || !has(audio.getBusVolume) || !has(audio.setBusVolume)) return [];
  const make = (label: string, buses: AudioBus[]): VolumeControl => ({
    label, lo: 0, hi: 1.5,
    get: () => { const v = audio.getBusVolume(buses[0]); return Number.isFinite(v) ? Math.min(1.5, Math.max(0, v)) : 1; },
    put: (v) => { for (const b of buses) audio.setBusVolume(b, v); },
  });
  return [make('Music volume', ['music']), make('Effects volume', ['sfx', 'ambience', 'ui', 'stinger'])];
}


type Rows<A> = [A | string, string][];
const GARAGE = 'garage', ACTIVITIES = 'activities';
const keyOf: Record<string, string> = { [GARAGE]: 'horn', [ACTIVITIES]: 'radio' };

export function hasActivitiesKey(A: ActivitiesService | undefined) {
  return has(A?.openProgress) && has(behind(A)?.menuKey);
}

const canBail = (V: S['vehicles']) => has(V?.holdDriver);

export function withControls<A extends string>(groups: [string, Rows<A>][], S: S, prompts?: Interactions): [string, Rows<string>][] {
  learnFriendly(S);
  return classicGroups(allControls(groups, S, prompts));
}
function allControls<A extends string>(groups: [string, Rows<A>][], S: S, prompts?: Interactions): [string, Rows<string>][] {
  const foot: Rows<string> = [];
  if (hasActivitiesKey(S.activities)) foot.push([ACTIVITIES, 'Activities menu']);
  if (S.vehicles && garagePrompt(prompts)) foot.push([GARAGE, 'My garage']);
  if (has(S.activities?.useItem)) foot.push(['heal', 'Quick heal']);
  const rides = !!S.vehicles && (S.vehicles.ride !== undefined || canBail(S.vehicles));
  if (!foot.length && !rides) return groups;
  const out: [string, Rows<string>][] = [];
  for (const [g, rows] of groups) {
    if (g === 'On foot') {
      const i = rows.findIndex(([a]) => a === 'interact') + 1;
      out.push([g, [...rows.slice(0, i), ...foot, ...rows.slice(i)]]);
    } else out.push([g, rows]);
    if (g === 'Driving' && rides) out.push(['Bikes', [['jump', 'Hop'], ['interact', 'Skid'], ['sprint', 'Sprint']]]);
  }
  return out;
}

export const boundAs = (a: string) => keyOf[a] ?? a;

export function withPadControls(groups: [string, PadLayout, Rows<string>][], S: S, prompts?: Interactions): [string, PadLayout, Rows<string>][] {
  const all = withControls(groups.map(([g, , rows]): [string, Rows<string>] => [g, rows]), S, prompts);
  return all.map(([g, rows]) => [g, groups.find((q) => q[0] === g)?.[1] ?? 'drive', rows.map(([a, l]): [string, string] => [a, a === GARAGE ? `${l} (hold)` : l])]);
}

export function padButton(a: string, layout: PadLayout) {
  if (a === GARAGE) return padFor('vehicle', 'foot', true);
  if (a === 'heal') return 'LT';
  if (a === 'slide') return 'B';
  if (a === ACTIVITIES) return padFor('radio', 'drive', true);
  return padFor(a, layout, true);
}

export function withExit(shown: ActivePrompt[], list: readonly ActivePrompt[], V: S['vehicles']): ActivePrompt[] {
  const p = canBail(V) ? list.find((q) => q.action === 'vehicle' && q.label && !q.item?.at) : undefined;
  return p && !/^Stay\b/.test(p.label) ? [...shown.slice(0, 1), p] : shown;
}


export const tellsOf = (d: DiscoveryInfo, who: string, s: string) => d.name === who && d.description.replace(/\s+/g, ' ').includes(s.trim().replace(/\s+/g, ' ').slice(0, 40));
