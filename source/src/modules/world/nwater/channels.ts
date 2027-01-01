import type { Bounds } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { WorldService } from '../api.ts';
import type { Model } from '../model.ts';
import { watersOf } from '../realism/water-site.ts';

interface Reach {
  readonly kind: string;
  readonly edge: string;
  level(x: number, z: number): number;
  sample(x: number, z: number): { readonly depth: number };
}
export interface Channels {
  readonly b: Bounds;
  at(x: number, z: number): Reach | undefined;
  gone(x: number, z: number): boolean;
}
interface Ground { ground(x: number, z: number, near?: number): { y: number; key: string; st?: unknown } }

const FLUSH = 0.04;
const BURIED = 4;
const UNDER = 1.5;

export function serveChannels(w: WorldService, M: Ground, C: Channels | undefined) {
  if (!C) return;
  const { minX, minZ, maxX, maxZ } = C.b, before = w.surfaceAt;
  const inside = (x: number, z: number) => x >= minX && x <= maxX && z >= minZ && z <= maxZ;
  const covers = (level: number, g: { y: number; st?: unknown }, y: number | undefined) => {
    if (y !== undefined && g.y - y > UNDER && y <= level + FLUSH) return level - y < BURIED;
    return !g.st && g.y <= level + FLUSH && level - g.y < BURIED;
  };
  const dry = (r: Reach | undefined) => (!r || r.edge === 'natural' || r.edge === 'mown' ? 'dirt' : 'concrete');

  w.surfaceAt = (x, z, y) => {
    if (!inside(x, z)) return before(x, z, y);
    const r = C.at(x, z);
    if (r) {
      const g = M.ground(x, z, y);
      return covers(r.level(x, z), g, y) ? 'water' : g.key === 'water' ? dry(r) : g.key;
    }
    const k = before(x, z, y);
    return k === 'water' && C.gone(x, z) ? dry(undefined) : k;
  };
  w.channelAt = (x, z, y) => {
    if (!inside(x, z)) return null;
    const r = C.at(x, z);
    if (!r) return null;
    const level = r.level(x, z);
    if (!covers(level, M.ground(x, z, y), y)) return null;
    return { level, depth: r.sample(x, z).depth, still: r.kind === 'pond' || r.kind === 'pool', pool: r.kind === 'pool' };
  };
}

export function openChannels(ctx: Ctx, M: Model) {
  const w = ctx.services.world;
  if (w) serveChannels(w, M, (watersOf(M) as { channels?: Channels }).channels);
}
