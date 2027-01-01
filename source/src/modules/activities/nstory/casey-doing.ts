import type { CaseyDoing } from '../companions/casey.ts';
import type { CaseyState } from './casey-state.ts';

export function caseyDoing(s: CaseyState, speaking: boolean, waving: boolean): CaseyDoing | null {
  switch (s) {
    case 'hello': return 'greeting';
    case 'racing': return 'racing';
    case 'together': case 'regroup': return speaking ? 'talking' : 'following';
    case 'unmet': return waving ? 'greeting' : 'waiting';
    case 'left': case 'sentOff': case 'door': case 'ride': return speaking ? 'talking' : 'waiting';
    case 'gone': return null;
    default: { const never: never = s; return never; }
  }
}
