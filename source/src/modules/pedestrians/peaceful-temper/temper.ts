import { allows } from '../../../core/peaceful.ts';

export const reportAllowed = () => allows('police');

export const calmBump = <L extends string | null>(level: L) => (level && !allows('fight') ? 'brush' as L : level);
export const chaseAllowed = () => allows('fight');
export const toppleAllowed = (why: string) => why === 'slip' || allows('harm');
