
import type { Ctx } from '../core/types.ts';
import { clearFloor, clearStats, sunkFor, terrain } from '../modules/interiors/hillclimb/walkin-dh-cut-clear.ts';
import { Table, doorsteps, type Packed } from '../modules/interiors/hillclimb/walkin-dh-cut-doors.ts';
import { outside, type OutsidePit } from '../modules/interiors/hillclimb/walkin-dh-cut-hook.ts';
import type { Any } from './api.ts';

export const FILE = 'walkin/doorsteps.bin';

export interface Clearing { clear(c: { prisms: readonly OutsidePit[] }, o?: { take?: 'ground' | 'all'; by?: string; outside?: boolean }): (() => void) | null }

export const stats = { buildings: 0, routed: 0, clear: clearStats };

export function install(table: Table | null, G: Clearing | null) {
  doorsteps.table = table;
  stats.buildings = table?.size ?? 0;
  outside.apart = true;
  if (table) {
    outside.known = () => true;
    outside.door = (id, at) => { const s = table.door(id, at); return s ? { x: s.x, z: s.z, nx: s.nx, nz: s.nz, width: s.width, y: s.y, source: s.from === 'shop' ? 'storefront' : 'shell' } : null; };
    outside.surface = (x, z, near) => table.surface(x, z, near);
  }
  if (G) outside.clear = (pits, take) => G.clear({ prisms: pits }, { take, by: 'walkin-dh' });
}

export const readTable = (buf: ArrayBuffer): Table => new Table(JSON.parse(new TextDecoder().decode(buf)) as Packed);

export function route(G: Clearing, engine: () => boolean = () => false) {
  const was = G.clear;
  G.clear = (c, o) => {
    if ((c as Any)?.ground && o?.by === 'interiors' && !o.take) {
      stats.routed++;
      if (engine()) { (c as Any).alone = true; return () => {}; }
      return was.call(G, c, { ...o, take: 'ground', by: 'walkin-dh' });
    }
    return was.call(G, c, o);
  };
}

export function follow(ctx: Ctx, open?: WeakSet<object>, I: Any = ctx.services.interiors) {
  if (typeof I?.wire !== 'function') return null;
  if (open) terrain.open = open;
  const wire = I.wire;
  I.wire = function (l: Any) {
    const r = wire.call(this, l);
    if (l?.plan && l.R?.b && !l.homes?.length) try { l.off.push(clearFloor(ctx, l)); } catch (e) { console.warn('[walkin] could not clear the ground', e); }
    return r;
  };
  let seen: Any = null;
  return () => {
    const h = (globalThis as Any).__inwalk?.held;
    if (!h?.st || h === seen || !h.engine) return;
    seen = h;
    try { sunkFor(ctx, h.st.plan, h.R.b, h.st.y); } catch {   }
  };
}

export function rejoin(I: Any, C: Any): boolean {
  if (!I || !C || C.I !== I || typeof C.draw !== 'function' || !Object.hasOwn(I, 'seed')) return false;
  if (I.seed.rejoined || Object.getOwnPropertyDescriptor(I, 'seed')?.get) return true;
  const seed = I.seed;
  const mine: Any = (t: Any) => {
    const n = C.stats.frames, ok = seed.call(I, t);
    if (ok && C.on && C.stats.held && C.stats.frames === n) try { C.draw(t); } catch (e) { C.on = false; console.warn('[walkin] ground clearing is off', e); }
    return ok;
  };
  mine.rejoined = true;
  I.seed = mine;
  return true;
}

export function cutter(G: Clearing, patio: () => ((c: { prisms: readonly OutsidePit[]; alone?: boolean }, end: () => void) => () => void) | undefined, engine: () => boolean): Clearing {
  return {
    clear(c, o) {
      const P = patio();
      if (o?.take === 'ground' && P && engine()) return P({ prisms: c.prisms, alone: true }, () => {});
      return G.clear(c, o);
    },
  };
}
