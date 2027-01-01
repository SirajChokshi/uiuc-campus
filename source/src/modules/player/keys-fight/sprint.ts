import { BUTTONS, useIn } from '../../../core/keys/scheme.ts';

export const SPRINT_BUTTON: number = BUTTONS.find((b) => useIn(b, 'foot')?.does === 'sprint')?.b ?? -1;
