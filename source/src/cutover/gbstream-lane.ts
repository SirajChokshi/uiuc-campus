import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { canFree, freeStreamed, gbStreamStats, watchOpened } from './gbstream.ts';

const opened = new Set<string>(), watched = new WeakSet<object>(), done = new WeakSet<object>();
let lib: Any;

function watch(l: Any) {
  lib = l;
  if (!l || watched.has(l) || typeof l.surfaces !== 'function' || typeof l.surface !== 'function') return;
  watched.add(l);
  watchOpened(l, opened);
}

function install(ctx: Ctx) {
  const r = ctx.renderer as Any;
  if (!canFree(r) || done.has(r)) return;
  done.add(r);
  freeStreamed(r, () => (lib && watched.has(lib) ? lib : null), opened);
  cut.notes.gbstream = gbStreamStats;
}

export const lane: Lane = {
  open(ctx: Ctx) {
    const G = globalThis as Any;
    watch(G.__insideMaterials);
    Object.defineProperty(G, '__insideMaterials', { configurable: true, enumerable: true, get: () => lib, set: watch });
    install(ctx);
  },
  start: install,
};
