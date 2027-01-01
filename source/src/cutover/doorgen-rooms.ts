import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { Carves, isFloor, type FloorCarve } from './doorgen-carve.ts';
import { Estimate, type Left, type Want } from './doorgen-left.ts';
import { Cleared, type ClearOptions, type Pits } from './doorgen-pits.ts';
import { Swap, type Side } from './doorgen-swap.ts';

const G = globalThis as Any;
const NONE: Left = { total: 0, build: 0, view: 0, shaders: 0, targets: 0, passes: 0 };

let on = false, carves: Carves | null = null, swap: Swap | null = null, est: Estimate | null = null, joined = false, lent = false;
const cleared = new Cleared();
const early: FloorCarve[] = [];
const told = new Set<(s: Side) => void>();

function join() {
  if (!on) return false;
  const I = G.__inlight;
  if (!joined && I) {
    joined = true;
    cleared.join(I);
    cleared.warm();
    if (Carves.can(I)) { carves = new Carves(cut.ctx!, I); cut.notes.doorgen.carve = carves.stats; }
    for (const c of early.splice(0)) carves?.ahead(c);
  }
  const K = G.__doorExt?.core?.keeper;
  if (!lent && typeof K?.hold === 'function') {
    lent = true;
    const hold = K.hold;
    K.hold = (o: Want = {}) => est!.lend(hold.call(K, o), o);
    est!.watch(K);
  }
  return joined;
}

function wrap(o: Any, k: string) {
  const f = o?.[k];
  if (typeof f !== 'function') return;
  o[k] = (w: Want = {}) => { join(); return est!.lend(f.call(o, w), w); };
}

export const rooms = {
  clear(c: Pits, o?: ClearOptions): (() => void) | null { return on ? cleared.clear(c, o) : null; },
  cleared,

  async carve(c: FloorCarve): Promise<void> {
    if (!on || !c?.building) return;
    await new Promise((ok) => setTimeout(ok, 0));
    if (join()) carves?.ahead(c);
    else if (early.push(c) > 4) early.shift();
  },

  swap: {
    get side(): Side { return swap?.side ?? 'outside'; },
    get asked(): Side { return swap?.asked ?? 'outside'; },
    get next(): Side { return swap?.next ?? 'outside'; },
    get immediate() { return swap?.immediate ?? true; },
    on(fn: (s: Side) => void) { told.add(fn); return () => { told.delete(fn); }; },
    when(side?: Side, most?: number): Promise<boolean> { return swap ? swap.when(side, most) : Promise.resolve(false); },
  },

  left(w: Want = {}): Left { join(); return est ? est.of(w) : { ...NONE }; },
  expect(f: (w: Want) => number) { est?.more.add(f); return () => { est?.more.delete(f); }; },
};

export function startRooms(ctx: Ctx, door: Any) {
  const q = ctx.config.params, env: Any = ctx.services.env;
  if (on || !cut.engine || !env?.movers || typeof env.render !== 'function' || q.get('inlight') === 'off' || q.get('inside') === 'off') return;
  on = true;
  cleared.terrain = (x, z) => ctx.geo.height(x, z);
  swap = new Swap(env); est = new Estimate(env);
  swap.on((s) => { for (const f of [...told]) { try { f(s); } catch (e) { console.warn('[doorgen]', e); } } });
  Object.assign((cut.notes.doorgen ??= {}), { cleared: cleared.stats, swap: swap.stats });
  const D = door ?? G.__door;
  if (D) {
    wrap(D, 'prepare');
    const carve = D.carve;
    D.carve = (c: Any) => (isFloor(c) || typeof carve !== 'function' ? rooms.carve(c) : carve.call(D, c));
  }
  ctx.events.on('game:ready', () => {
    wrap(G.__instep, 'hold');
    join();
  });
}

export function tickRooms() {
  if (!on) return;
  if (!joined || !lent) join();
  est!.tick();
}
