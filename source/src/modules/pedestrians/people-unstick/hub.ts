import type { Crowd } from '../reactions/crowd.ts';
import type { Layer, MakeLayer } from './api.ts';

const hubs = new WeakMap<Crowd, Hub>();
let makers: readonly MakeLayer[] = [];

export function installLife(list: readonly MakeLayer[]) { makers = list; }

class Hub {
  readonly layers: Layer[];
  seen: { alive: boolean } | null = null;
  constructor(c: Crowd) { this.layers = makers.map((m) => m({ sim: c.sim, crowd: c })); }
  layer(name: string) { return this.layers.find((l) => l.name === name); }
}

export function lifeOf(c: Crowd): Hub | undefined {
  let h = hubs.get(c);
  if (!h && makers.length) hubs.set(c, h = new Hub(c));
  return h;
}
export function freeOn(c: Crowd, dt: number) {
  if (!makers.length) return;
  const h = lifeOf(c)!;
  if (c.sim.populating || (h.seen && !h.seen.alive && !c.sim.count)) { if (h.seen) for (const l of h.layers) l.reset?.(); h.seen = null; }
  h.seen = c.sim.populating ? null : c.sim.agents[0] ?? h.seen;
  for (const l of h.layers) l.update?.(dt);
}
