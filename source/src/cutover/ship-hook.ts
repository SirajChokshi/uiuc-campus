
import type { PackIndex } from '../core/packs.ts';

export const shipHook: { opened?: (base: string, packs: PackIndex | undefined, why?: unknown) => void } = {};
export const shipOpened = (base: string, packs: PackIndex | undefined, why?: unknown) => shipHook.opened?.(base, packs, why);
