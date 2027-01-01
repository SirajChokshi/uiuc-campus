import { ADOPTED, SHARED } from './adopted.ts';

export function parseAdopt(s: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const part of s.split(',').map((q) => q.trim())) {
    if (!part || part === 'none') continue;
    const i = part.indexOf(':');
    out[i < 0 ? part : part.slice(0, i)] = i < 0 ? ['*'] : part.slice(i + 1).split('+').filter(Boolean);
  }
  return out;
}

export const ON: Record<string, string[]> = (() => {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.TPL_ADOPT || (import.meta.env?.VITE_TPL_ADOPT as string | undefined);
  return env ? parseAdopt(env) : { ...ADOPTED };
})();

export const isOn = (set: string) => !!ON[set]?.length;
export const anyOn = () => Object.keys(ON).some(isOn);

export function parseShared(s: string, base: Record<string, boolean>): Record<string, boolean> {
  const out = { ...base };
  for (const part of s.split(',').map((q) => q.trim())) {
    if (part === 'none') for (const k in out) out[k] = false;
    else if (part[0] === '-') out[part.slice(1)] = false;
    else if (part) out[part] = true;
  }
  return out;
}

export const PIECES: Record<string, boolean> = parseShared((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.TPL_SHARED || (import.meta.env?.VITE_TPL_SHARED as string | undefined) || '', SHARED);
export const shared = (piece: string) => PIECES[piece] ?? true;
export function plainPieces() { for (const k in PIECES) PIECES[k] = k !== 'cut4-light' && k !== 'cut4-windows'; }
