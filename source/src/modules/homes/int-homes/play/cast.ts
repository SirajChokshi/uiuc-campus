import { authoredGender, decideGender, firstName, nameFits, type Gender, type ModelInfo } from '../../../characters/api.ts';

export interface Persona { name: string; style: string; top: string; gender?: Gender }

const KNOWN: Record<string, Persona> = {
  chr_player_f: { name: 'Nora', style: 'Jacket and jeans', top: 'Jacket' },
  chr_player_m: { name: 'Owen', style: 'Hoodie and jeans', top: 'Hoodie' },
  chr_player_varsity: { name: 'Caleb', style: 'Varsity jacket', top: 'Jacket' },
};
const NAMES = ['Tessa', 'Clara', 'Ivy', 'Hazel', 'Maren', 'Lucia', 'Silas', 'Jonah', 'Elliot', 'Adrian', 'Ruben', 'Callum', 'Parker', 'Devon', 'Harper', 'Sasha', 'Kendall', 'Blair'];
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
    const e = entry(m.id), tags = e?.tags ?? [], label = (m.name || '').toLowerCase(), words = `${label} ${tags.join(' ')} ${m.id.replace(/_/g, ' ')}`.toLowerCase();
    const shown = authoredGender({ ...m, gender: m.gender ?? e?.extra?.gender, sex: m.sex ?? e?.extra?.sex, tags });
    if (KNOWN[m.id]) return { ...KNOWN[m.id], ...(shown && { gender: shown }) };
    const given = e?.extra?.display_name;
    const gender = decideGender({ model: shown, name: typeof given === 'string' ? given : null, seed: m.id });
    const pool = NAMES.filter((n) => !taken.has(n));
    const drawn = firstName(gender, hash(m.id), pool);
    const name = typeof given === 'string' && given.trim() && !taken.has(given.trim()) && nameFits(given.trim(), gender) ? given.trim()
      : pool.includes(drawn) ? drawn : `Student ${i + 1}`;
    taken.add(name);
    const top = (TOPS.find(([re]) => re.test(label)) ?? TOPS.find(([re]) => re.test(words)))?.[1];
    const said = worn(m.name || ''), bottom = BOTTOMS.exec(words)?.[1];
    let style = cap(said.length <= 28 ? said : '') || top || '';
    if (style && bottom && !BOTTOMS.test(style.toLowerCase())) style += ` and ${bottom}`;
    return { name, style, top: top ?? 'Top', ...(shown && { gender: shown }) };
  });
}
