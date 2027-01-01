
import type { AssetEntry } from '../../../core/assets.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { InteriorFloor, InteriorRoom } from '../api.ts';
import { gap, levelOf, roomIn, type HeroHop, type HeroSpec, type Place } from '../hero-spec.ts';
import { floorLabel } from '../plan.ts';
import { withFill } from '../sc-fill/spec.ts';

export function offerAtBank(I: { add(q: Interaction): () => void }, here: readonly HeroHop[], q: Interaction): () => void {
  const doors: Place[] = [];
  for (const o of here) if (!doors.some((d) => gap(d.at, o.at.at) < 0.5)) doors.push(o.at);
  const offs = doors.map((d, i) => I.add(i ? { ...q, at: { x: d.at[0], y: d.y, z: d.at[1] } } : q));
  return () => offs.forEach((off) => off());
}

type RawLink = { id?: unknown; back?: unknown; mode?: unknown; from?: unknown; level?: unknown; to?: unknown };
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

function authored(e: AssetEntry | null | undefined, k: HeroHop): string {
  const raw = e?.extra?.interior as { links?: unknown } | undefined, links = raw && withFill(raw).links;
  if (!Array.isArray(links)) return '';
  const mine = (links as (RawLink | null)[]).filter((q, i) => q && q.mode === 'leave' && ((typeof q.id === 'string' && q.id) || `link${i}`) === k.id) as RawLink[];
  const from = (q: RawLink) => (typeof q.from === 'number' ? q.from : q.level);
  return text((mine.find((q) => from(q) === k.at.level && (q.to ?? k.at.level) === k.to.level) ?? (k.id === 'onward' && !k.label ? undefined : mine[0]))?.back);
}

const LEAD = /^(?:(?:go|walk|head|come|ride|climb|return|back|enter)(?: (?:back|up|down|upstairs|downstairs))*|(?:take )?(?:the )?(?:elevator|lift|stairs?|ramp)(?: (?:back|up|down))*|up|down|upstairs|downstairs)?\s*(?:back )?(?:to|into|in to)\s+|^enter\s+/i;
const INVENTORY = String.raw`C\d{3,4}[A-Z]?(?:/C?\d{3,4}[A-Z]?)*`;
const CODES = new RegExp(String.raw`\b${INVENTORY}\b\s*`, 'g');
const NOUN = /(?:lobby|hall|hallway|corridor|atrium|foyer|vestibule|gallery|concourse|commons|lounge|entrance|entry|entryway|ballroom|auditorium|theater|theatre|library|rotunda|bridge|balcony|mezzanine|tunnel|walkway|aisle|passage|passageway|spine|narthex|nave|floor|level|basement|rooftop|roof|desk|area|room|bay|space|wing|terrace|deck|museum|center|centre|stacks|courtyard|plaza|arcade|annex|display|landing|stairs?|stairwell|staircase|computers)$/i;
const CORE = /(?:^|\s)(?:stairs?|stairwell|staircase|stairway|stair (?:hall|tower)|elevators?|elevator (?:hall|lobby|lounge|landing|bank)|lifts?|landing)$/i;
const PASSAGE = /(?:^|\s)(?:corridor|hallway|passage|passageway|walkway|aisle)$/i;

function plain(name: string): string {
  let n = name.replace(/\s*\([^)]*\)/g, '').replace(CODES, '').split(' / ')[0].trim();
  n = n.replace(/^\d{3,4}[A-Z]?\s+(?=[A-Za-z])/, '').replace(/(?<!\b(?:room|suite|gym|gate))\s+\d{3,4}[A-Z]?$/i, '');
  n = n.replace(/((?:corridor|hall|hallway|bay|lobby|gallery)),? (north|south|east|west)$/i, '$2 $1');
  return n.replace(/[\s,:-]+$/, '').trim();
}

function place(n: string): string {
  if (/^the /i.test(n)) return `the ${n.slice(4)}`;
  if (/^\p{Lu}\p{Ll}+['’]s? /u.test(n) && !/^(?:children|men|women)/i.test(n)) return n;
  const head = n.split(/\s+(?:and|&|of|for|to)\s+/i)[0];
  if (!NOUN.test(head) && !NOUN.test(n.split(/\s+(?:and|&)\s+/i)[0])) return n;
  return `the ${/^\p{Lu}\p{Ll}+$/u.test(n) ? n.toLowerCase() : n}`;
}

function storey(s: HeroSpec, level: number): string {
  const n = floorLabel(levelOf(s, level)?.floor ?? ({ level } as InteriorFloor)).replace(/\s*\([^)]*\)/g, '').replace(/^(lower|upper|main)$/i, '$1 level');
  return /^(?:floor|level) \w{1,3}$/i.test(n) ? n : `the ${/^\w+(?: \w+)?$/.test(n) ? n.toLowerCase() : n}`;
}

export function returnLabel(s: HeroSpec, e: AssetEntry | null | undefined, k: HeroHop, at: Place, from: number): string {
  const climbs = from !== at.level, said = authored(e, k).replace(LEAD, '').replace(CODES, '').trim();
  if (said && !(climbs && /^(?:corridor|hallway|passage|walkway)$/i.test(said))) return `Back to ${place(said)}`;
  const l = levelOf(s, at.level), r: InteriorRoom | undefined = l ? roomIn(l, ...at.at, at.y)?.room : undefined;
  const n = plain(text(r?.name));
  if (climbs && (!n || /stair|elevat/.test(r!.kind ?? '') || CORE.test(n) || PASSAGE.test(n))) return `Back to ${storey(s, at.level)}`;
  return `Back to ${n ? place(n) : 'the main hall'}`;
}
