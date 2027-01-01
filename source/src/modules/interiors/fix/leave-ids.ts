import type { HeroHop } from '../hero-spec.ts';

const twins = new WeakSet<object>(), own = new WeakSet<object>();
const same = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function noteTwins(hops: readonly HeroHop[]) {
  const seen = new Map<string, HeroHop>();
  for (const k of hops) {
    if (k.leave) own.add(k);
    const label = same(k.label);
    if (!k.leave || !label) continue;
    const key = `${k.to.level}|${label}`, had = seen.get(key);
    if (!had) { seen.set(key, k); continue; }
    twins.add(had); twins.add(k);
  }
}
export const sharesLabel = (k: HeroHop) => twins.has(k);
export const isOwn = (k: HeroHop) => own.has(k);

export function whose(s: string | undefined): 'men' | 'women' | 'all' | '' {
  const t = (s ?? '').toLowerCase();
  if (/\b(all[\s-]?genders?|gender[\s-]?(neutral|inclusive)|unisex|family|universal)\b/.test(t)) return 'all';
  const men = /\b(men|mens|men's|men’s|boys|boys'|gentlemen|male)\b/.test(t), women = /\b(women|womens|women's|women’s|girls|ladies|female)\b/.test(t);
  return men && women ? 'all' : men ? 'men' : women ? 'women' : '';
}
export function clashes(label: string | undefined, room: string | undefined) {
  const a = whose(label), b = whose(room);
  return !!a && !!b && a !== b;
}

const prompts = new WeakMap<object, string>();
export const notePrompt = <T extends object>(q: T, k: HeroHop): T => { prompts.set(q, k.id); return q; };
export const promptOf = (q: object) => prompts.get(q);
