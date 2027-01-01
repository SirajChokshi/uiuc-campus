
type Chord = Pick<KeyboardEvent, 'code' | 'altKey' | 'ctrlKey' | 'metaKey'>;

const STRAY = /^(Slash|Quote|Backspace|PageUp|PageDown|Home|End)$/;
const ALT = /^Alt(Left|Right)$/;

export type Claim = 'play' | 'move' | 'none';

export interface Judged { claim: Claim; keep: boolean }

export function judge(e: Chord, owns: boolean, alt: boolean): Judged {
  const k = e.code ?? '';
  if (e.metaKey) return { claim: 'none', keep: false };
  if (/^F\d+$/.test(k)) return { claim: e.ctrlKey || (e.altKey && !alt) ? 'none' : 'play', keep: false };
  if (e.altKey && (k === 'Tab' || k === 'Escape')) return { claim: 'none', keep: false };
  if (ALT.test(k)) return { claim: e.ctrlKey && !owns ? 'none' : 'play', keep: owns || k === 'AltLeft' };
  if (e.altKey && alt) return { claim: 'play', keep: true };
  if (e.altKey) return { claim: 'none', keep: !e.ctrlKey && (owns || STRAY.test(k) || /^(Key|Arrow|Digit)/.test(k)) };
  if (e.ctrlKey) return { claim: 'move', keep: false };
  return { claim: 'play', keep: owns || STRAY.test(k) };
}

export const isAlt = (k: string) => ALT.test(k);
