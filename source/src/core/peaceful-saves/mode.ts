
export type Rec = Record<string, unknown>;
export const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
export const plain = (k: string) => k.toLowerCase().replace(/[-_\s]/g, '');

const MODE = /^(is|in)?peaceful(mode|play|flag|on|off|enabled|setting|state|game)?$/;
const MAYBE = /p[-_\s]?e[-_\s]?a[-_\s]?c[-_\s]?e[-_\s]?f[-_\s]?u[-_\s]?l/i;

export const isModeKey = (k: string) => MAYBE.test(k) && k.split(/[.:/]/).some((part) => MODE.test(plain(part)));

export function stripMode(o: unknown, depth = 0): boolean {
  if (!o || typeof o !== 'object' || depth > 12) return false;
  let hit = false;
  if (Array.isArray(o)) {
    for (const v of o) hit = stripMode(v, depth + 1) || hit;
    return hit;
  }
  const r = o as Rec;
  for (const k of Object.keys(r)) {
    if (isModeKey(k)) { delete r[k]; hit = true; continue; }
    const v = r[k];
    if (typeof v === 'string') {
      const w = stripModeText(v, depth + 1);
      if (w !== v) { r[k] = w; hit = true; }
    } else hit = stripMode(v, depth + 1) || hit;
  }
  return hit;
}

export function stripModeText(v: string, depth = 0): string {
  if (!MAYBE.test(v)) return v;
  const c = v.trimStart()[0];
  if (c !== '{' && c !== '[') return v;
  try {
    const o: unknown = JSON.parse(v);
    return stripMode(o, depth) ? JSON.stringify(o) : v;
  } catch { return v; }
}

export const settingsText = (o: object) => {
  const copy = { ...o };
  stripMode(copy);
  return JSON.stringify(copy);
};
export function storedSettings(key: string): string | null {
  const raw = localStorage.getItem(key);
  if (raw === null) return raw;
  const clean = stripModeText(raw);
  if (clean !== raw) try { localStorage.setItem(key, clean); } catch {   }
  return clean;
}
