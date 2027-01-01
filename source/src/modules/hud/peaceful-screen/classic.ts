import { peaceful } from '../../../core/peaceful.ts';
import { carAction, footAction, idAllowed, sayable, sectionAllowed, type Marked } from './rules.ts';

type Rows = [string, string][];
export type ClassicGroups = [string, Rows][];

const context = (g: string) => (/driv|bike/i.test(g) ? 'drive' : /skate/i.test(g) ? 'skate' : 'foot');

export const classicAllowed = (a: string) => !peaceful() || (idAllowed(a) && (a !== 'attack' || !!(footAction() || carAction())));

export function classicName(a: string, label: string, g = ''): string {
  if (!peaceful()) return label;
  if (a === 'attack' && (!sayable(label) || /^vehicle action$/i.test(label))) return (context(g) === 'drive' ? carAction() : footAction()) || carAction();
  if (a === 'vehicle' && context(g) === 'foot' && /\b(?:your|own) car\b|\bveo\b/i.test(label)) return 'Enter vehicle (Your car, any empty vehicle or bus)';
  return sayable(label) ? label : '';
}

export function classicGroups(groups: ClassicGroups): ClassicGroups {
  if (!peaceful()) return groups;
  const out: ClassicGroups = [];
  for (const [g, rows] of groups) {
    if (!sectionAllowed(g, g)) continue;
    const kept: Rows = [];
    for (const [a, l] of rows) {
      const label = classicAllowed(a) ? classicName(a, l, g) : '';
      if (label) kept.push([a, label]);
    }
    if (kept.length) out.push([g, kept]);
  }
  return out;
}

export function phoneGroups<G extends { title: string; rows: { label: string; keys: string[] }[]; note?: string }>(groups: G[]): G[] {
  if (!peaceful()) return groups;
  return groups.filter((g) => sectionAllowed(g.title, g.title))
    .map((g) => ({ ...g, rows: g.rows.filter((r) => r.keys.length && sayable(r.label, r as Marked)), ...(g.note && !sayable(g.note) ? { note: '' } : {}) }))
    .filter((g) => g.rows.length);
}

const CLASSIC_KEPT = 'commons-campus.keys.kept.classic.v1';

export function classicReset(k: { keyOf(a: string): string; bind(a: string, c: string): string; reset(): void }) {
  const was = k.keyOf('attack');
  if (peaceful() && was && was !== 'KeyJ') try { localStorage.setItem(CLASSIC_KEPT, localStorage.getItem(CLASSIC_KEPT) ?? was); } catch {   }
  k.reset();
}
export function classicGiveBack(k: { keyOf(a: string): string; bind(a: string, c: string): string }) {
  if (peaceful()) return;
  try {
    const was = localStorage.getItem(CLASSIC_KEPT);
    if (!was) return;
    if (k.keyOf('attack') === 'KeyJ') k.bind('attack', was);
    localStorage.removeItem(CLASSIC_KEPT);
  } catch {   }
}
