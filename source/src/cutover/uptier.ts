


import type { Quality } from '../core/types.ts';

export const UPSCALER_OFF: readonly Quality[] = ['medium', 'high'];

const NAME = 'gc-up2';
const names = (s: string | null) => (s ?? '').split(/[+.,\s]+/).filter(Boolean);

export function tierQuery(eng: string | null, quality: string, params: URLSearchParams, off: readonly string[] = UPSCALER_OFF): string | null {
  const said = params.get('uptier');
  if (said === 'on' || said === '1' || !(said === 'off' || said === '0' || off.includes(quality))) return eng;
  if (!eng) return `off=${NAME}`;
  const q = new URLSearchParams(eng), now = names(q.get('off'));
  if (now.includes(NAME) || names(q.get('on')).includes(NAME)) return eng;
  q.set('off', [...now, NAME].join(','));
  return q.toString().replaceAll('%2C', ',');
}
