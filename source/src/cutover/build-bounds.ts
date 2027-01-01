
import type { Bounds } from '../core/data.ts';
import type { Ctx } from '../core/types.ts';
import { edged } from './bringup-edge.ts';

export type Box = [minX: number, minZ: number, maxX: number, maxZ: number];
export interface District {
  name: string; drop?: string; play: Box; detail?: Box; gameplay?: Box; start?: [number, number, number];
  hold?: Box;
}

declare const __CUT_DISTRICT__: District | null | undefined;

export function districtOf(params: URLSearchParams, built: District | null = typeof __CUT_DISTRICT__ === 'undefined' ? null : __CUT_DISTRICT__ ?? null): District | null {
  const asked = params.get('cutbox');
  built = edged(built);
  if (asked === 'off') return null;
  if (built && (asked === 'play' || asked === 'detail' || asked === 'gameplay')) return { ...built, hold: built[asked] ?? built.play };
  const b = asked?.split(',').map(Number);
  if (b?.length === 4 && b.every(Number.isFinite) && b[0] < b[2] && b[1] < b[3]) return { name: 'asked', play: b as Box, ...built, hold: b as Box };
  return built;
}

let box: Bounds | null = null;
export const playBounds = <T extends Bounds | undefined>(world: T): T => (box ?? world) as T;
export const outside = (x: number, z: number, margin = 0) => !!box && (x < box.minX + margin || x > box.maxX - margin || z < box.minZ + margin || z > box.maxZ - margin);

const LANDING = 8;
export function landing(x: number, z: number): [number, number] | null {
  if (!box || !outside(x, z)) return null;
  const fit = (v: number, a: number, b: number) => Math.min(b - LANDING, Math.max(a + LANDING, v));
  return [fit(x, box.minX, box.maxX), fit(z, box.minZ, box.maxZ)];
}

export function confine(d: District | null) {
  const b = d?.hold ?? d?.play;
  box = b ? { minX: b[0], minZ: b[1], maxX: b[2], maxZ: b[3] } : null;
}

const GRACE = 0.5;

export function guardBounds(ctx: Ctx, stats: { returned: number }) {
  let away = 0, busy = false;
  return (dt: number) => {
    const S = ctx.services, p = S.player;
    if (!box || !p || busy || ctx.chunks.settling) return;
    const { x, z } = p.position;
    if (!outside(x, z, -1)) { away = 0; return; }
    if ((away += dt) < GRACE) return;
    away = 0; busy = true; stats.returned++;
    const [tx, tz] = landing(x, z)!;
    void (async () => {
      try {
        if (p.mode === 'ride') await S.transit?.alight?.();
        await p.teleport(tx, tz, p.yaw);
      } catch (e) { console.warn('[bounds]', e); } finally { busy = false; }
    })();
  };
}
