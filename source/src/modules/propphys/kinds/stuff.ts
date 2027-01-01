import type { Stuff } from './types.ts';

const WORDS: [Stuff, RegExp][] = [
  ['stone', /^(concrete|cement|stone|cast_?stone|fieldstone|granite|limestone|marble|sandstone|precast|masonry|brick|aggregate|rock|cobble|terrazzo)$/],
  ['wood', /^(wood|wooden|timber|lumber|plywood|oak|pine|cedar|teak|bamboo|hardwood)$/],
  ['cardboard', /^(cardboard|carton|cartons|paper|corrugated)$/],
  ['cloth', /^(cloth|fabric|canvas|textile|burlap|cotton)$/],
  ['rubber', /^(rubber|tire|tyre)$/],
  ['plastic', /^(plastic|pvc|hdpe|polyethylene|poly|resin|resin_?lumber|vinyl|fibreglass|fiberglass|acrylic|styrofoam|foam)$/],
  ['metal', /^(metal|steel|stainless|stainless_steel|iron|cast_?iron|wrought|alumin(i)?um|alloy|galvani[sz]ed|bronze|brass|copper)$/],
  ['glass', /^(glass|glazed)$/],
];
const WHOLE: [Stuff, RegExp][] = [
  ['plastic', /fiber ?glass|fibre ?glass|recycled plastic/], ['stone', /concrete|stone|granite|marble|precast|masonry/],
  ['wood', /wood|timber/], ['metal', /metal|steel|iron|alumin|bronze|copper/], ['plastic', /plastic|vinyl|pvc/],
];

export const stuffWord = (w: string): Stuff | undefined => WORDS.find(([, re]) => re.test(w))?.[0];

export function stuffOf(v: unknown): Stuff | undefined {
  if (typeof v !== 'string' || !v) return undefined;
  for (const part of v.toLowerCase().split(/[;,/]/)) {
    const s = part.trim();
    const hit = stuffWord(s) ?? s.split(/[\s_-]+/).map(stuffWord).find(Boolean) ?? WHOLE.find(([, re]) => re.test(s))?.[0];
    if (hit) return hit;
  }
  return undefined;
}

const COLORS: Record<string, number> = { black: 0x1c1c1c, white: 0xe8e8e8, gray: 0x808080, grey: 0x808080, silver: 0xb4b4b4, red: 0xc82828, orange: 0xe87820, yellow: 0xe8c020, green: 0x2e7a3a, blue: 0x2858b0, brown: 0x6a4a30 };

export function colorOf(v: unknown): number | undefined {
  if (typeof v === 'number') return v >= 0 && v <= 0xffffff ? v : undefined;
  if (typeof v !== 'string') return undefined;
  const s = v.toLowerCase().split(';')[0].trim();
  if (/^#[0-9a-f]{6}$/.test(s)) return parseInt(s.slice(1), 16);
  for (const k in COLORS) if (s.includes(k)) return COLORS[k];
  return undefined;
}

export const words = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter(Boolean);
