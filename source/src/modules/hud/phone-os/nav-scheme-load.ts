import { followScheme, type Listing, type Tables } from './nav-scheme.ts';

const core = import.meta.glob<Tables>('/src/core/keys/index.ts', { eager: true });
const screen = import.meta.glob<Listing>('/src/modules/hud/keys-screen/model.ts', { eager: true });

export const loadScheme = (input: object) => followScheme(input, Object.values(core)[0], Object.values(screen)[0]);
