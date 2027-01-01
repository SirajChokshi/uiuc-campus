import type { Flavor, XZ } from '../../../../core/data.ts';
import type { DiscoveryInfo } from '../../../activities/api.ts';
import { flavorWhen, leads, topicStyle } from '../../flavor.ts';
import type { Spot } from '../../places.ts';
import { capital, dist, isXZ } from '../../util.ts';

export const HERE = 25;
export const NOW = 3;

export interface Topic {
  name: string;
  found: DiscoveryInfo[];
  total: number;
  loose: number;
}

export interface Journal {
  found: number;
  total: number;
  now: DiscoveryInfo[];
  later: DiscoveryInfo[];
  topics: Topic[];
  unseen: Topic[];
  loose: number;
}

export const placeOf = (d: DiscoveryInfo) => d.place || d.name;
export const placed = (d: DiscoveryInfo): d is DiscoveryInfo & { at: XZ } => isXZ(d.at);

export function topicsOf(all: readonly DiscoveryInfo[]): Topic[] {
  const by = new Map<string, Topic>();
  for (const d of all) {
    let t = by.get(d.group);
    if (!t) by.set(d.group, (t = { name: d.group, found: [], total: 0, loose: 0 }));
    t.total++;
    if (d.found) t.found.push(d); else if (!placed(d)) t.loose++;
  }
  return [...by.values()];
}

export function journalOf(all: readonly DiscoveryInfo[], me: XZ): Journal {
  const topics = topicsOf(all);
  return {
    found: all.reduce((n, d) => n + (d.found ? 1 : 0), 0),
    total: all.length,
    now: leads(all.filter((d) => d.available && !d.held), me, NOW),
    later: leads(all.filter((d) => !d.available), me, 99),
    topics: topics.filter((t) => t.found.length),
    unseen: topics.filter((t) => !t.found.length),
    loose: topics.reduce((n, t) => n + t.loose, 0),
  };
}

export function signature(all: readonly DiscoveryInfo[]) {
  let found = 0, open = 0;
  for (let i = 0; i < all.length; i++) {
    const d = all[i];
    if (d.found) found = (found * 31 + i + 1) | 0;
    else if (d.available && placed(d)) open = (open * 31 + i + 1) | 0;
  }
  return `${all.length}:${found}:${open}`;
}

export function firstTab(all: readonly DiscoveryInfo[], asked?: unknown) {
  if (asked === 'finds' || asked === 'explore') return asked;
  return all.some((d) => d.found) ? 'finds' : 'explore';
}

export function linked(all: readonly DiscoveryInfo[], entry: unknown) {
  return entry ? all.find((d) => d.id === entry) : undefined;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function percent(found: number, total: number) {
  if (total <= 0 || found <= 0) return 0;
  return found >= total ? 100 : Math.min(99, Math.max(1, Math.round((found / total) * 100)));
}

export function cheer(found: number, total: number) {
  if (!found) return 'Start your journal';
  if (found >= total) return 'Every story found';
  const k = found / total;
  return k < 0.1 ? 'A fine start' : k < 0.3 ? 'Settling in' : k < 0.5 ? 'Well on your way' : k < 0.75 ? 'More than halfway' : k < 0.9 ? 'You know this place' : 'Almost there';
}

export const START_NOTE = 'Walk up to campus landmarks and linger to learn their stories. Every discovery pays.';
export const looseNote = (n: number) => (n === 1 ? '1 more saying or habit is picked up by finishing activities.' : `${n} more sayings and habits are picked up by finishing activities.`);
export const laterNote = (n: number) => plural(n, 'place');

export function missingNote(t: Topic) {
  const left = t.total - t.found.length, out = left - t.loose;
  if (left <= 0) return '';
  if (!out) return `${left} more to pick up by finishing activities.`;
  if (!t.loose) return `${left} more to find around campus.`;
  return `${left} more to go: ${out} around campus and ${t.loose} picked up by finishing activities.`;
}

export const leadLine = (d: DiscoveryInfo) => [d.group, d.hint && 'Inside', d.time && capital(d.time)].filter(Boolean).join(' · ');

export const leadText = (d: DiscoveryInfo) => d.hint || 'Spend a moment exploring nearby.';

export const away = (m: number, fmt: (m: number) => string) => (m <= HERE ? 'Here' : fmt(m));

export type Act = 'route' | 'travel' | 'map';
export function actsFor(d: DiscoveryInfo, far: number, lead: boolean): Act[] {
  if (!placed(d)) return [];
  if (lead) return ['route', 'map'];
  return far <= HERE ? ['map'] : ['route', 'travel', 'map'];
}

export function spotFor(d: DiscoveryInfo & { at: XZ }, lead: boolean): Spot {
  const [icon, color] = topicStyle(d.group);
  const base = { id: `lore:${d.id}`, cat: 'area' as const, name: placeOf(d), at: d.at, color, weight: 4 };
  return lead ? { ...base, detail: d.found ? d.group : `Something to discover · ${d.group}`, icon: 'book' } : { ...base, notes: d.description, detail: d.group, icon };
}

export interface Fact { kind: 'when' | 'hour'; label: string; text: string }

export function factsOf(d: DiscoveryInfo, flavor: readonly Flavor[] | undefined): Fact[] {
  const f = Array.isArray(flavor) ? flavor.find((q) => q?.id === d.id) : undefined;
  const when = f ? flavorWhen(f) : '', out: Fact[] = [];
  if (when) out.push({ kind: 'when', label: 'When', text: typeset(when) });
  if (d.time && placed(d)) out.push({ kind: 'hour', label: 'Found', text: capital(d.time) });
  return out;
}

export function neighbours(all: readonly DiscoveryInfo[], d: DiscoveryInfo) {
  const list = all.filter((q) => q.group === d.group && (q.found || q.id === d.id)), i = list.findIndex((q) => q.id === d.id);
  return { at: i, of: list.length, prev: i > 0 ? list[i - 1] : undefined, next: i >= 0 ? list[i + 1] : undefined };
}

export const far = (d: DiscoveryInfo, me: XZ) => (placed(d) ? dist(d.at, me) : Infinity);

export function typeset(s: string) {
  return (s ?? '').replace(/\s+/g, ' ').trim()
    .replace(/(^|[\s([{—–-])"/g, '$1“').replace(/"/g, '”')
    .replace(/(^|[\s([{“])'(?=\d0s)/g, '$1’')
    .replace(/(^|[\s([{“—])'/g, '$1‘').replace(/'/g, '’')
    .replace(/\s+--?\s+/g, ' — ')
    .replace(/(\d|\b[ap]\.m\.)-(?=\d|noon|midnight)/g, '$1–')
    .replace(/\b(noon|midnight)-(?=\d|noon|midnight)/gi, '$1–')
    .replace(/\.\.\./g, '…');
}

const BREAK = /(?<=[.!?]["”’)]?)(?<!\b(?:St|Jr|Sr|Dr|Mt|No|vs|Mr|Ms|Prof|[A-Za-z])\.|\ba\.m\.|\bp\.m\.)\s+(?=["“‘A-Z0-9])/;

export function paragraphs(s: string): string[] {
  const t = typeset(s);
  if (t.length < 230) return t ? [t] : [];
  const parts = t.split(BREAK);
  if (parts.length < 3) return [t];
  let cut = 1, best = Infinity, run = 0;
  for (let i = 0; i < parts.length - 1; i++) {
    run += parts[i].length + 1;
    if (Math.abs(run - t.length / 2) < best) { best = Math.abs(run - t.length / 2); cut = i + 1; }
  }
  return [parts.slice(0, cut).join(' '), parts.slice(cut).join(' ')];
}

export const dropCap = (s: string) => s.length > 120 && /^[B-HJ-Z][a-z]|^[AI][a-z]/.test(s);
