import type { KindDef } from './api.ts';
import { POOL } from './kit.ts';
import { CORE } from './core.ts';
import { KINDS as LOADS } from './loads/index.ts';
import { KINDS as ROUTES } from './routes/index.ts';
import { KINDS as TWISTS } from './twists/index.ts';

export const SLICES: Record<string, KindDef[]> = { core: CORE, loads: LOADS, routes: ROUTES, twists: TWISTS };
export const KINDS: KindDef[] = Object.values(SLICES).flat();
export const sliceOf = (id: string) => Object.keys(SLICES).find((s) => SLICES[s].some((k) => k.id === id)) ?? '';
export const defOf = (id: string) => KINDS.find((k) => k.id === id);
for (const k of KINDS) if (k.share) for (const c of k.cargo ?? []) if (!POOL.some((q) => q.id === c.id)) POOL.push(c);
