import { followNow } from '../core/door-follow.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { outside } from './build-bounds.ts';
import { collide } from './collide.ts';
import type { Carve } from './door-carve.ts';
import { doorExt } from './door-ext.ts';
import { Faces } from './door-face.ts';
import { street, type Street } from './doorprep-street.ts';
import type { Opening } from './door-geom.ts';
import { Keeper, type Hold, type PrepareOptions, type Room, type State } from './door-ready.ts';
import { Shells, type Shell, type ShellOptions } from './door-shell.ts';
import { Views, type View, type ViewEnd, type ViewSpec } from './door-view.ts';



export { MASK_H, MASK_W, MOST, openingOf, type Cover, type Eye, type Opening, type Slab } from './door-geom.ts';
export type { Carve, CarveRoom } from './door-carve.ts';
export type { Hold, PrepareOptions, Room, State } from './door-ready.ts';
export type { ShadowView } from './door-shadow.ts';
export type { Binds, Owed } from './doorprep-binds.ts';
export type { Street } from './doorprep-street.ts';
export type { Shell, ShellOptions, ShellState } from './door-shell.ts';
export type { DrawItem, SeededFrame, Side, View, ViewEnd, ViewSpec, ViewState } from './door-view.ts';

export type Why = 'starting' | 'disabled' | 'unavailable';

let ctx: Ctx | null = null, keeper: Keeper | null = null, views: Views | null = null, shells: Shells | null = null, faces: Faces | null = null;
let why: Why | null = 'starting';
const told = new Set<(r: Room) => void>(), watchers = new Set<(v: View | null) => void>(), awaited: ((ok: boolean) => void)[] = [];
const early = new Set<{ o: PrepareOptions; done: (ok: boolean) => void; real: Hold | null }>();

const inertHold: Hold = { ready: Promise.resolve(false), hurry() {}, release() {} };
const tell = (v: View | null) => { for (const f of [...watchers]) { try { f(v); } catch (e) { console.warn('[door]', e); } } };

function settle(w: Why | null) {
  why = w;
  if (w) { for (const e of early) e.done(false); early.clear(); }
  for (const f of awaited.splice(0)) f(!w);
}

function join() {
  if (keeper) return true;
  if (!ctx || why !== 'starting') return false;
  const I = (globalThis as Any).__inlight, env: Any = ctx.services.env;
  if (!I || !env?.movers || typeof env.furnish !== 'function' || typeof env.cross !== 'function') return false;
  keeper = new Keeper(ctx, env);
  views = new Views(ctx, env, I, keeper);
  views.faces = probe();
  views.changed = tell;
  views.carver.joined = (id) => shells?.idsOf(id) ?? [];
  doorExt.core = { keeper, views };
  cut.notes.door = { prep: keeper.stats, view: views.stats, split: views.splitter.stats };
  for (const f of told) keeper.onRoom(f);
  for (const e of early) { e.real = keeper.hold(e.o); void e.real.ready.then(e.done); }
  early.clear();
  settle(null);
  return true;
}

function probe(): Faces | null {
  const E: Any = cut.engine;
  if (!faces && ctx && typeof E?.hook === 'function' && E.app?.device) faces = new Faces(E, ctx.camera);
  return faces;
}

function shellHost(): Shells | null {
  if (shells || !ctx) return shells;
  const c = ctx, S: Any = c.services;
  if (typeof S.buildings?.setHidden !== 'function' || !collide.live) return null;
  return (shells = new Shells({
    buildings: S.buildings, signage: S.signage, collide,
    engine: () => ((cut.engine as Any)?.hiding ? (cut.engine as Any) : null),
    keysOf: (id) => {
      const hero = S.heroes?.get?.(id)?.id, out = [`b:${id}`];
      if (hero) out.push(`h:${hero}`);
      for (const i of (S.heroes?.insets ?? []) as Any[]) if (i.building === id && i.id !== hero) out.push(`h:${i.id}`);
      return out;
    },
    on: (e, fn) => { (c.events as Any).on(e, (p: Any) => { const id = p?.building?.id; if (id) fn(id); }); },
    settled: () => followNow(c.physics),
  }));
}

export const door = {
  get usable() { return join() && keeper!.state !== 'off'; },
  get why(): Why | null { return join() ? (keeper!.state === 'off' ? 'unavailable' : null) : why; },
  whenUsable(): Promise<boolean> { return door.why === 'starting' ? new Promise((ok) => awaited.push(ok)) : Promise.resolve(door.usable); },
  get state(): State { return join() ? keeper!.state : 'off'; },

  prepare(o: PrepareOptions = {}): Hold {
    if (join()) return keeper!.hold(o);
    if (why !== 'starting') return inertHold;
    const e = { o: { ...o }, done: (_: boolean) => {}, real: null as Hold | null };
    const ready = new Promise<boolean>((ok) => (e.done = ok));
    early.add(e);
    return { ready, hurry: () => { e.o.hurry = true; e.real?.hurry(); }, release: () => { if (early.delete(e)) e.done(false); e.real?.release(); } };
  },
  room(): Room | null { return join() ? keeper!.room() : null; },
  onRoom(fn: (r: Room) => void): () => void {
    if (join()) return keeper!.onRoom(fn);
    let off = false;
    const f = (r: Room) => { if (!off) fn(r); };
    told.add(f);
    return () => { off = true; told.delete(f); };
  },

  show(spec: ViewSpec): View {
    if (door.usable) return views!.show(spec);
    return { spec, eye: 'outside', cover: null, state: 'failed', live: false, splitting: false, onEnd(fn: (w: ViewEnd) => void) { fn('failed'); return () => {}; }, close() {} };
  },
  get view(): View | null { return views?.shown ?? null; },
  street: street as Street,
  onView(fn: (v: View | null) => void): () => void { watchers.add(fn); return () => { watchers.delete(fn); }; },

  face(o: Opening, reach = 2.5): Promise<number | null> { return probe()?.ask(o, reach) ?? Promise.resolve(null); },

  async carve(c: Carve): Promise<void> {
    if (!join()) return;
    (cut.engine as Any)?.app.carve?.prepare();
    await new Promise((ok) => setTimeout(ok, 0));
    views!.carver.make(c, true);
  },

  get shells() { return !!shellHost(); },
  shell(ids: string | string[], o?: ShellOptions): Shell {
    const s = shellHost(), list = typeof ids === 'string' ? [ids] : ids;
    if (s && list.length) return s.open(list, o);
    return { usable: false, ids: list, keys: [], state: { collision: false, scenery: false, asked: false }, also() {}, collision() {}, scenery() {}, set() {}, colliders: () => [], release() {} };
  },
  ground(x: number, z: number): boolean { return !!ctx && !outside(x, z) && collide.stands(x, z); },
};

export const doorLane = {
  start(c: Ctx) {
    const p = c.config.params;
    (globalThis as Any).__door = door;
    (globalThis as Any).__doorExt = doorExt;
    if (p.get('door') === 'off') { settle('disabled'); return; }
    ctx = c;
    if (p.get('inlight') === 'off' || p.get('inside') === 'off') { settle('disabled'); return; }
    if (!cut.engine) { settle('unavailable'); return; }
    let n = -600;
    const look = () => {
      if (join() || why !== 'starting') return;
      if (++n > 150) { settle('unavailable'); return; }
      setTimeout(look, 100);
    };
    c.events.on('game:ready', () => { n = Math.max(n, 0); });
    setTimeout(look, 0);
  },
  tick(dt: number) { if (keeper?.busy) keeper.tick(dt); },
};
