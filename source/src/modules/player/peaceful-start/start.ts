import { allows } from '../../../core/peaceful.ts';

export const peacefulStarts = () => allows('fight');

const STARTS = new Set(['fight', 'intervene', 'shove']);
const HOSTILE = new Set(['confront', 'shove', 'fight']);

export const peacefulRefuses = (kind: string) => !allows('fight') && STARTS.has(kind);

export const peacefulRetort = <R extends string>(answer: R): R | 'complain' => (!allows('fight') && HOSTILE.has(answer) ? 'complain' : answer);

export const peacefulNoOffer = (): (() => void) => () => {};

export const peacefulSpares = (cause: string) => !allows('fight') && cause === 'punch';

export const peacefulUnreported = (cause: string) => peacefulSpares(cause) || (!allows('harm') && cause === 'vehicle');

export const peacefulBump = <L extends string>(level: L): L | 'bump' => (!allows('fight') && (level === 'shove' || level === 'bowl') ? 'bump' : level);
