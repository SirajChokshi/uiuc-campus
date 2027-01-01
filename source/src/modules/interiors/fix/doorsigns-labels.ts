import type { InteriorRoom } from '../api.ts';
import { normKind } from '../kinds.ts';

const COUNT = '(?:\\d+(?:\\.\\d+)?|one|two|three|four|five|six|seven|eight)';
const NOTE = new RegExp([
  '^typical\\b', '\\btypical (?:unit|layout|floor|plan|apartment|room)',
  `\\b${COUNT}[- ]?(?:bed(?:room)?s?|bath(?:room)?s?|br|ba|bd|bdr|bdrm)\\b`,
  '\\b\\d+\\s?x\\s?\\d+\\b.*\\b(?:apartment|unit)', '\\b(?:floor ?plan|layout [a-z0-9]{1,2})\\b',
  '^(?:unidentified|unknown|unnamed|unspecified|unassigned|unoccupied|unleased|vacant|former(?:ly)?|assumed|presumed|inferred|generic|placeholder|filler|misc(?:ellaneous)?|tbd|n/a)\\b',
  '^(?:available|excess|empty|speculative|leasable)\\b.*\\b(?:space|suite|unit|storefront|retail|office)',
  '^(?:retail|commercial|tenant|lease|leasable) (?:space|unit|bay|shell)\\b',
  '\\b(?:open to (?:below|above)|no floor here|behind the office)\\b',
].join('|'), 'i');
const AREA = /\s*[([][^)\]]*(?:sq\.? ?f|\bsf\b|square f|m²|m2\b)[^)\]]*[)\]]/gi;
const LIVED = /^(apartment|bedroom|living|dining_room|bathroom)$/;
const TYPE = /\b(?:apartments?|townho(?:use|me)s?|townhouse|lofts?|lofted|studio|penthouse|dormitory|bedrooms?|sleeping|bed area|living floor|guest room|hotel room|resident room|accessible room|special unit|two-person|quad|single|double|triple|bi-level|(?:two|three)[- ](?:person|stor(?:e?y)|level))\b/i;
const NAMED = /director|president|quarters|parlou?r|drawing room/i;
const NUMBERED = /^(?:apartment|apt\.?|unit|room|rm\.?|suite|loft)\s*#?([A-Z]?\d{1,4}[A-Z]{0,2}|[A-Z])\b/i;

export interface Plaque { num: string; name: string }

const numberOf = (src: InteriorRoom) => (typeof src.number === 'string' ? src.number.trim() : typeof src.number === 'number' ? String(src.number) : '');

export function planLabel(src: InteriorRoom, host = ''): Plaque | undefined {
  if (typeof src.name !== 'string' || !src.name.trim() || src.home) return undefined;
  const raw = src.name.replace(/\s+/g, ' ').trim(), bare = raw.replace(AREA, '').trim(), text = bare.replace(/\s*[([][^)\]]*[)\]]/g, '').trim();
  const kind = normKind(src.kind, host), lived = LIVED.test(kind) || !!src.unit || /dorm|hotel|apartment|residen/.test(src.kind ?? '');
  let num = numberOf(src);
  const lead = NUMBERED.exec(text), tail = /\b(?:upper|lower|top) (?:level|floor) of (?:unit|apartment|townho(?:use|me)) #?(\w*\d\w*)/i.exec(text);
  if (lived && !num) num = lead?.[1] ?? tail?.[1] ?? /\(([A-Z]?\d{2,4}[A-Z]?)\)/.exec(bare)?.[1] ?? '';
  const rest = lead ? text.slice(lead[0].length).trim() : text;
  const described = lived && (NOTE.test(text) || !!tail || /\bon floor \d/i.test(text) || (TYPE.test(rest) && !NAMED.test(rest) && (!src.tenant || kind === 'apartment')));
  if (described) return { num, name: '' };
  if (NOTE.test(text)) {
    const n = num || (/\b([A-Z]?\d{2,4}[A-Z]?)$/.exec(text)?.[1] ?? '');
    return { num: n, name: '' };
  }
  return bare !== raw ? { num, name: bare } : undefined;
}

export function signable<T extends { src: InteriorRoom }>(r: T): T {
  const got = planLabel(r.src);
  if (!got) return r;
  const out = Object.create(r) as T;
  Object.defineProperty(out, 'src', { value: { ...r.src, name: got.name || undefined, number: got.num || undefined } });
  return out;
}
export const signableSrc = (src: InteriorRoom): InteriorRoom => signable({ src }).src;

export function signableRoom<T extends { src: InteriorRoom; label: string }>(r: T): T {
  const got = planLabel(r.src);
  if (!got) return r;
  const out = signable(r);
  Object.defineProperty(out, 'label', { value: [got.num, got.name].filter(Boolean).join(' ') });
  return out;
}
export const hasSign = (r: { src: InteriorRoom }) => { const got = planLabel(r.src); return !got || !!(got.num || got.name); };
export const shopSign = (r: { src: InteriorRoom }, tenant: string | undefined) => { const got = planLabel(r.src); return got ? got.name || tenant : r.src.name || tenant; };
