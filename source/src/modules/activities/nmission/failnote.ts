import { named } from '../keys-offers/words.ts';
export const failNote = (why: string, retryable: boolean, onScreen: boolean) => (retryable && !onScreen ? `${why} · Retry from your phone (${named('phone', 'P')})` : why);
