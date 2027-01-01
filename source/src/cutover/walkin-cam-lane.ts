
import { codeLength } from '../core/hillclimb/sweep/sweep-heap-shaders.ts';
import { sides, type ShadeView, type SideHost, type SideView } from '../core/hillclimb/walkin-cam-sides.ts';
import { indoorView } from '../core/seamless/indoor-view.ts';
import { blobTaker } from '../modules/characters/r-daycar-ground.ts';
import { cut, type Any, type Lane } from './api.ts';
import { door } from './door.ts';
import { doorExt } from './door-ext.ts';
import { walkinOff } from './walkin-base-switch.ts';

type Side = 'inside' | 'outside' | 'both' | 'twice' | 'none';
interface Shown { spec: { split?: boolean | { outside?: boolean; inside?: boolean }; fade?: number }; eye: string; state?: string }
export interface Door {
  readonly usable: boolean;
  readonly state: string;
  readonly view?: Shown | null;
  prepare(o?: { hurry?: boolean; targets?: boolean }): { release(): void };
  room(): { view: SideView | null; noting?(on: boolean): void; shadow?: ShadeView | null } | null;
}
type Grounds = (x: number, y: number, z: number) => boolean;
export interface Peers {
  ext?: { side: ((root: Any, view: Any) => Side | undefined) | null; core?: { views: Any } | null } | null;
  prep?: { usable: boolean; view?(): SideView | null; grounds?: Grounds | null; binds?: { known(p: Any): boolean; take(p: Any): void; mark(p: Any): void } } | null;
  instep?: { walls?: unknown } | null;
  ahead?: { host: { usable: boolean; at?: { at: string }; people?(meshes: readonly Any[]): void; bind(p: Any, o: { colors: (string | null)[]; depth?: string; samples?: number; chars?: number; of?: Any }, haste?: 'later' | 'soon' | 'now'): Promise<void> } | null } | null;
}

const found = ((): Record<string, Any> => {
  try { return import.meta.glob(['./doorprep.ts', './instep.ts', '../core/hillclimb/walkin-ahead-host.ts'], { eager: true }); } catch { return {}; }
})();
const G = globalThis as Any;
const peers: Peers = {
  get ext() { return doorExt as NonNullable<Peers['ext']>; },
  get prep() { const p = found['./doorprep.ts']?.doorprep ?? G.__doorprep; return p?.usable ? p : null; },
  get instep() { return found['./instep.ts']?.instep ?? G.__instep ?? null; },
  get ahead() { return found['../core/hillclimb/walkin-ahead-host.ts']?.ahead ?? null; },
};

export function splits(d: Pick<Door, 'view'>) {
  const v = d.view;
  if (!v || (v.state && v.state !== 'waiting' && v.state !== 'drawing')) return false;
  const s = v.spec.split;
  return typeof s === 'boolean' ? s : s?.outside !== false || !!s?.inside;
}

const defaults = new WeakSet<object>();
export function adopt(ext: NonNullable<Peers['ext']>) {
  if (ext.side && defaults.has(ext.side)) return;
  const theirs = ext.side;
  const mine = (root: Any, view: Any) => sides.side(root, root) ?? theirs?.(root, view);
  defaults.add(mine);
  ext.side = mine;
}

export function routed(d: Pick<Door, 'view'>, ext: Peers['ext']) {
  if (sides.outdoors) return true;
  const v = d.view, batch = sides.outer();
  if (!v || !batch) return false;
  const V = ext?.core?.views;
  if (V && typeof V.routed === 'boolean' && typeof V.movers === 'function') return V.routed && !!V.movers(batch);
  return v.eye === 'outside' && (v.spec.fade ?? 1) < 1;
}

const WORTH = 4000;

export function hostOf(env: Any, r: Any, d: Door, P: Peers = {}): SideHost {
  const live = () => (d.usable ? d : null);
  const sent = new Set<string>();
  const stats = { bound: 0 };
  const street: Grounds = (x, y, z) => sides.outdoors && !!sides.among && !sides.among(x, y, z);
  return {
    housed: () => !!(env.within ?? env.housed) || live()?.state === 'drawing',
    view: () => live()?.room()?.view ?? P.prep?.view?.() ?? indoorView.view?.(r) ?? env.indoor?.ahead?.view ?? null,
    shadow: () => live()?.room()?.shadow ?? null,
    hold() {
      const h = live()?.prepare({ targets: false });
      return () => h?.release();
    },
    noting(on) {
      const room = live()?.room();
      if (room?.noting) room.noting(on); else indoorView.noting?.(on);
      const b = env.indoor?.ahead?.binds;
      if (on && b?.on) b.rank = 3;
    },
    bind(ro, done, near) {
      const H = P.ahead?.host, p = ro.pipeline, be = r.backend, U = be?.utils, rc = ro.context;
      if (!H?.usable || typeof H.bind !== 'function' || !p || typeof U?.getCurrentColorFormats !== 'function') return;
      const key = `${p.vertexProgram?.id},${p.fragmentProgram?.id}`, chars = codeLength(p.vertexProgram) + codeLength(p.fragmentProgram);
      if (chars < WORTH || sent.has(key)) return;
      const L = P.prep?.binds;
      if (L?.known(p)) return;
      sent.add(key);
      const o = { colors: Array.from(U.getCurrentColorFormats(rc)) as (string | null)[], depth: U.getCurrentDepthStencilFormat(rc) || undefined, samples: U.getSampleCountRenderContext(rc) || 1, chars, of: p };
      void done.then(() => {
        const g = be.has(p) ? be.get(p) : null;
        if (!g?.pipeline || g.error || !H.usable) { sent.delete(key); return; }
        stats.bound++; cut.notes.walkinCam = stats;
        return H.bind(g.pipeline, o, near ? 'now' : 'soon');
      }).catch(() => {});
    },
    people(meshes) { const H = P.ahead?.host; if (H?.usable) H.people?.(meshes); },
    coming() {
      const at = P.ahead?.host?.usable ? P.ahead.host.at?.at : undefined;
      return at === undefined ? undefined : at !== 'away' && at !== 'inside';
    },
    splitting() {
      const l = live(), prep = P.prep;
      if (prep && sides.outdoors && !prep.grounds) prep.grounds = street;
      if (!l?.view) return false;
      const on = splits(l);
      if ((on || sides.apart) && P.ext) adopt(P.ext);
      return on;
    },
    walls: () => P.instep?.walls ?? null,
  };
}

export function keepShadows(taker: typeof blobTaker, housed: () => boolean, out: () => boolean = () => false) {
  let mine: typeof taker.take = null;
  const wrap = (t: typeof taker.take) => {
    mine = t && ((x, y, z, r) => (!housed() || (!!sides.among && out() && !sides.among(x, y, z))) && t(x, y, z, r));
  };
  wrap(taker.take);
  Object.defineProperty(taker, 'take', { configurable: true, enumerable: true, get: () => mine, set: wrap });
}

export const lane: Lane = {
  start(ctx) {
    const env: Any = ctx.services.env;
    if (walkinOff || ctx.config.capture || !env?.movers) return;
    const d = door as unknown as Door, host = (sides.host = hostOf(env, ctx.renderer, d, peers));
    if (!peers.prep) keepShadows(blobTaker, host.housed, () => routed(d, peers.ext));
  },
};
