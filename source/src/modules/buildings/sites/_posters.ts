import type { DecalGroup } from '../../decals/api.ts';

let ask: (id: string) => boolean = () => false;
export function answerPosters(f: (id: string) => boolean) { ask = f; }

const NONE: DecalGroup = { count: 0, visible: false, add: () => null, ground: () => null, track: () => 0, scatter: () => 0, cast: () => null, clear() {} };

export const posterGroup = (g: DecalGroup, id: string): DecalGroup => (ask(id) ? NONE : g);
