type Tags = Record<string, string> | undefined;
export type Stuff = 'wood' | 'stone' | 'metal';

const STUFF: [Stuff, RegExp][] = [['wood', /wood|timber/], ['stone', /concrete|stone|granite|limestone|marble|precast/], ['metal', /metal|steel|iron|alumin|bronze|copper/]];
export const STUFF_TAGS: Record<Stuff, string[]> = { wood: ['wood', 'wooden', 'timber'], stone: ['concrete', 'stone', 'granite', 'limestone'], metal: ['metal', 'steel', 'iron', 'galvanized'] };
export function stuffOf(t: Tags): Stuff | undefined {
  for (const v of t?.material?.toLowerCase().split(';') ?? []) for (const [k, re] of STUFF) if (re.test(v)) return k;
  return undefined;
}

const COLORS: Record<string, number> = { black: 0x1c1c1c, white: 0xf0f0f0, gray: 0x808080, silver: 0xb4b4b4, red: 0xc82828, orange: 0xe87820, yellow: 0xe8c020, green: 0x2e7a3a, blue: 0x2858b0, brown: 0x6a4a30 };
export function paintOf(t: Tags): number | undefined {
  const v = (t?.colour ?? t?.color)?.toLowerCase().split(';')[0].trim().replace('grey', 'gray');
  if (!v) return undefined;
  if (/^#[0-9a-f]{6}$/.test(v)) return parseInt(v.slice(1), 16);
  for (const k in COLORS) if (v.includes(k)) return COLORS[k];
  return undefined;
}
export function colorName(c: number) {
  const off = (q: number) => ((q >> 16) - (c >> 16)) ** 2 + (((q >> 8) & 255) - ((c >> 8) & 255)) ** 2 + ((q & 255) - (c & 255)) ** 2;
  let best = 'black';
  for (const k in COLORS) if (off(COLORS[k]) < off(COLORS[best])) best = k;
  return best;
}
export const vivid = (c: number) => Math.max(c >> 16, (c >> 8) & 255, c & 255) - Math.min(c >> 16, (c >> 8) & 255, c & 255) > 70;
export const isBackless = (t: Tags) => t?.backrest === 'no' || t?.backrest === 'false' || (!t?.backrest && stuffOf(t) === 'stone');
export const capacityOf = (t: Tags) => parseInt(t?.capacity ?? '', 10) || 0;
export const isWave = (t: Tags) => /wave|serpentine/.test(t?.bicycle_parking ?? '');

export const yes = (v: string | undefined) => /^(yes|true|1)$/i.test(v ?? '');
export const surveyed = (t: Tags) => !!t && !!(t.lamp_use || t.lamp_mount || t.lamp_type || t.fixtures || t.banner || t.signal_pole);
export const fixturesOf = (t: Tags) => parseInt(t?.fixtures ?? '', 10) || 0;
export const poleType = (p: { kind?: string; tags?: Tags }) => (p.kind === 'signal_pole' ? p.tags?.pole_type || 'post' : p.tags?.signal_pole || undefined);

export type Finish = 'bare' | 'black' | 'green';
export function finishOf(t: Tags): Finish | undefined {
  const v = (t?.colour ?? t?.color ?? '').toLowerCase();
  return /natural|galv|silver|alumin/.test(v) ? 'bare' : /black/.test(v) ? 'black' : /green/.test(v) ? 'green' : undefined;
}
export function bulbOf(t: Tags): number | undefined {
  const v = (t?.lamp_type ?? '').toLowerCase().split('/')[0];
  return /hps|sodium/.test(v) ? 0xffa54a : /led/.test(v) ? 0xeaf0ff : /^ind/.test(v) ? 0xfff0d6 : /mercury/.test(v) ? 0xcfe8e0 : undefined;
}
export const isShare = (p: { kind?: string; tags?: Tags } | undefined) => /share|rental/.test(p?.kind ?? '') || yes(p?.tags?.bike_share);
