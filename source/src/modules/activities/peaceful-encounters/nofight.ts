import type { XZ } from '../../../core/data.ts';
import type { Step } from '../plan.ts';

export const noFight = (text: string, at: XZ): Step => ({ type: 'custom', text, at, radius: 3, script: { hide: () => true, tick: () => true } });
