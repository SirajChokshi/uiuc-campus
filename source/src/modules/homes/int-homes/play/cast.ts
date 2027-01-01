import type { ModelInfo } from '../../../characters/api.ts';

export interface Persona { name: string; style: string; top: string }

const KNOWN: Record<string, Persona> = {
  chr_player_f: { name: 'Nora', style: 'Jacket and jeans', top: 'Jacket' },
  chr_player_m: { name: 'Owen', style: 'Hoodie and jeans', top: 'Hoodie' },
  chr_player_varsity: { name: 'Caleb', style: 'Varsity jacket', top: 'Jacket' },
};
const NAMES = {
  female: ['Tessa', 'Clara', 'Ivy', 'Hazel', 'Maren', 'Lucia'],
  male: ['Silas', 'Jonah', 'Elliot', 'Adrian', 'Ruben', 'Callum'],
  any: ['Parker', 'Devon', 'Harper', 'Sasha', 'Kendall', 'Blair'],
};
const TOPS: [RegExp, string][] = [
  [/\bhood(ie|ed)\b/, 'Hoodie'], [/\bovershirt\b/, 'Overshirt'], [/\b(jacket|blazer|bomber|varsity)\b/, 'Jacket'], [/\b(coat|parka)\b/, 'Coat'],
  [/\b(sweater|jumper|cardigan|sweatshirt|fleece)\b/, 'Sweater'], [/\b(t-shirt|tee|shirt|polo|blouse)\b/, 'Shirt'],
];
const BOTTOMS = /\b(jeans|chinos|shorts|skirt|joggers|trousers|khakis)\b/;

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const hash = (s: string) => { let n = 7; for (const c of s) n = (n * 31 + c.charCodeAt(0)) >>> 0; return n; };
const worn = (name: string) => /\b(?:in|wearing)\s+(?:an?\s+)?([^()]+?)\s*\)?\s*$/i.exec(name)?.[1] ?? '';

export function castOf(models: ModelInfo[], entry: (id: string) => { tags?: string[]; extra?: Record<string, unknown> } | undefined): Persona[] {
  const taken = new Set(models.flatMap((m) => (KNOWN[m.id] ? [KNOWN[m.id].name] : [])));
  return models.map((m, i) => {
    if (KNOWN[m.id]) return KNOWN[m.id];
    const e = entry(m.id), tags = e?.tags ?? [], label = (m.name || '').toLowerCase(), words = `${label} ${tags.join(' ')} ${m.id.replace(/_/g, ' ')}`.toLowerCase();
    const sex = m.sex ?? (/\b(female|woman|girl)\b|_f$/.test(`${words} ${m.id}`) ? 'female' : /\b(male|man|guy)\b|_m$/.test(`${words} ${m.id}`) ? 'male' : 'any');
    const given = e?.extra?.display_name, pool = NAMES[sex], k = hash(m.id) % pool.length;
    const name = typeof given === 'string' && given.trim() && !taken.has(given.trim()) ? given.trim()
      : [...pool.slice(k), ...pool.slice(0, k), ...(sex === 'any' ? [] : NAMES.any)].find((n) => !taken.has(n)) ?? `Student ${i + 1}`;
    taken.add(name);
    const top = (TOPS.find(([re]) => re.test(label)) ?? TOPS.find(([re]) => re.test(words)))?.[1];
    const said = worn(m.name || ''), bottom = BOTTOMS.exec(words)?.[1];
    let style = cap(said.length <= 28 ? said : '') || top || '';
    if (style && bottom && !BOTTOMS.test(style.toLowerCase())) style += ` and ${bottom}`;
    return { name, style, top: top ?? 'Top' };
  });
}
