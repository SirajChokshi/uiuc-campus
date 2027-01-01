


import type { Input } from '../../../core/input.ts';
import { layout } from '../../../core/keys/layout.ts';
import { controlName } from '../../../core/keys/prompt.ts';
import { KEYS, useIn, type Act } from '../../../core/keys/scheme.ts';
import { bracketed, mark, speakOn } from './caps.ts';

const GUARD = 'Mouse2';

const guardFree = () => !KEYS.some((s) => useIn(s, 'drive') && layout.keysOf(s.id).includes(GUARD));

function fireCap(pad: boolean) {
  const own = pad ? '' : layout.keyOf('attackKey');
  if (own) return layout.name(own);
  return controlName('vehicleFire', 'drive', pad);
}

function lookCap(pad: boolean) {
  if (pad) return controlName('look', 'drive', true);
  const l = controlName('lookLeft', 'drive', false), r = controlName('lookRight', 'drive', false);
  return l.length === 1 && r.length === 1 ? l + r : [l, r].filter(Boolean).join('/');
}

export function hoseCaps(what: string, pad: boolean, refused = false): string[] {
  const n = (a: Act) => controlName(a, 'drive', pad);
  let all: string[];
  switch (what) {
    case 'spray': all = [fireCap(pad), n('interact')]; break;
    case 'switch': all = pad ? [lookCap(true), n('horn')] : [n('horn'), lookCap(false)]; break;
    case 'nozzle': all = [n('sprint'), !pad && !refused && guardFree() ? layout.name(GUARD) : '']; break;
    default: return [];
  }
  return all.filter((k, i) => k && all.indexOf(k) === i);
}

const WHAT: Record<string, string> = { E: 'spray', H: 'switch', Shift: 'nozzle' };

export function hoseWords(t: string) {
  return bracketed(t)
    .replace(/\[E\] or click\b/g, '[E]')
    .replace(/\[H\] or look to switch\b/g, '[H] to switch')
    .replace(/\[(E|H|Shift)\](?! to boost\b)/g, (_, k: string) => mark(WHAT[k]));
}

export function hoseHints(panel: object | undefined, input: Input | undefined, on: () => boolean) {
  if (!panel || !input?.controls) return;
  speakOn(panel, {
    stamp: () => (on() ? 'h' : ''),
    say: (t) => (on() ? hoseWords(t) : t),
    caps: (m, pad) => hoseCaps(m, pad, !!input.lockRefused),
  });
}
