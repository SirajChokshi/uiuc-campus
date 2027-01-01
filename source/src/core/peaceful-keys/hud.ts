import type { ActivePrompt } from '../interactions.ts';
import { allows, peaceful } from '../peaceful.ts';
import { keepPeaceful, promptText } from './block.ts';
import { peacefulText } from './words.ts';

const KEYED = /\[[^\]]{1,12}\]|\{key:|\b(?:press|hold|tap|click|mash)\b|^(?:[A-Z]|Space|Shift|Enter|Tab):/i;

export const shownPrompts = (list: ActivePrompt[]): ActivePrompt[] => (list?.length ? keepPeaceful(list, true) : list);

export const shownHints = (keys: [string, string][]) => (peaceful() ? keys.filter(([, l]) => promptText(l)) : keys);

export const shownNotice = (t: string) => !peaceful() || !KEYED.test(t) || peacefulText(t);

export const shownWanted = (level: number) => (allows('police') ? level : 0);
