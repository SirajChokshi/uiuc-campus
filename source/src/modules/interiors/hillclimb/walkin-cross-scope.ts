
import type { HeroSpec } from '../hero-spec.ts';

export const walkable = (s: HeroSpec): boolean => !s.behind && !!s.exits?.length;
