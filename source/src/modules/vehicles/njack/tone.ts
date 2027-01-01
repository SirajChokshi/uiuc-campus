import type { SayKind } from '../../pedestrians/api.ts';

export const toneOf = (scared: readonly string[], calm: readonly string[]) => (text: string): SayKind =>
  scared.includes(text) ? 'panic' : calm.includes(text) ? 'chatter' : 'annoyed';
