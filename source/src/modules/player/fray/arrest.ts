import { stakes } from '../entry-after/stakes.ts';
import type { MakePart } from './api.ts';

export const arrest: MakePart = () => stakes();
