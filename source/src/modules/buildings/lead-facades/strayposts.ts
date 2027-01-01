
import type { Colonnade } from '../model.ts';

export const strayPosts = (k: Colonnade, entrance: boolean) => entrance && !k.door && (k.src as { guessed?: boolean }).guessed === true;
