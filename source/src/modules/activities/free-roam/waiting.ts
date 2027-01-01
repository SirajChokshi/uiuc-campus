import type { XZ } from '../../../core/data.ts';

const KEY = Symbol.for('activities.waitingCasey');
type Kept = { [KEY]?: () => XZ | null };

export const keepWaiting = (activities: object, at: () => XZ | null) => { Object.defineProperty(activities, KEY, { value: at, configurable: true }); };
export const waitingAt = (activities: object | undefined): XZ | null => (activities as Kept | undefined)?.[KEY]?.() ?? null;
