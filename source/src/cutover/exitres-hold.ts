
import { yawForward } from '../core/geo.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';

export const NEAR = 20, LET_GO = 28;
const OUT = 2, EYE = 2.2;
const AFTER = 3;
const SWAP = 4;

export interface Way { x: number; z: number; y?: number; nx: number; nz: number }
export interface Site { keys: string[]; ways: Way[] }
export interface Baked { building(id: string): { shells: readonly string[]; keys: readonly string[]; exits: readonly { doors: readonly { axes: { x: number; y: number; z: number; nx: number; nz: number } }[] }[] } | undefined }

const wayOf = (e: Any): Way | null => {
  if (!e?.at || !Number.isFinite(e.at[0] + e.at[1])) return null;
  const [nx, nz] = yawForward(Number.isFinite(e.yaw) ? e.yaw : 0);
  return { x: e.at[0], z: e.at[1], nx, nz, ...(Number.isFinite(e.doorY) && { y: e.doorY }) };
};

export function siteOf(ctx: Ctx, baked: Baked | null): Site | null {
  const S: Any = ctx.services, b = S.interiors?.inside?.building;
  if (!b?.id) return null;
  const keys = new Set<string>(), ways: Way[] = [];
  const own = (id: string) => {
    keys.add(`b:${id}`);
    const hero = S.heroes?.get?.(id)?.id;
    if (hero) keys.add(`h:${hero}`);
    for (const i of (S.heroes?.insets ?? []) as Any[]) if (i.building === id) keys.add(`h:${i.id}`);
  };
  own(b.id);
  const A = S.interiors.authoredSurvey, B = A?.inside ? baked?.building(A.id) : undefined;
  if (B) {
    for (const id of B.shells ?? []) own(id);
    for (const k of B.keys ?? []) keys.add(k);
    for (const x of B.exits ?? []) for (const d of x.doors ?? []) ways.push({ x: d.axes.x, y: d.axes.y, z: d.axes.z, nx: d.axes.nx, nz: d.axes.nz });
  }
  if (!ways.length) {
    let list: Any[] | undefined;
    try { list = S.interiors.offeredDoors?.(b.id) ?? S.interiors.waysIn?.(b.id, true) ?? S.buildings?.entrances?.(b); } catch { list = undefined; }
    for (const e of list?.length ? list : b.entrances ?? []) { const w = wayOf(e); if (w) ways.push(w); }
  }
  return ways.length ? { keys: [...keys], ways } : null;
}

export class ExitHold {
  readonly stats = { holds: 0, held: false };
  private ctx: Ctx;
  private E: Any;
  private site: () => Site | null;
  private now: Site | null = null;
  private of: unknown = null;
  private way: Way | null = null;
  private left = 0;

  constructor(ctx: Ctx, E: Any, site: () => Site | null) { this.ctx = ctx; this.E = E; this.site = site; }

  private drop() { if (this.way) this.E.release(); this.way = null; this.stats.held = false; }

  tick(dt: number) {
    const S: Any = this.ctx.services, p = S.player?.position, inside = S.interiors?.inside;
    if (!p) return;
    if (!inside) {
      this.of = this.now = null;
      if (this.way && (this.left -= dt) <= 0) this.drop();
      return;
    }
    if (this.of !== inside) { this.of = inside; this.drop(); try { this.now = this.site(); } catch (e) { this.now = null; console.warn('[exitres]', e); } }
    if (!this.now) return;
    const cost = (w: Way) => Math.hypot(w.x - p.x, w.z - p.z) + (w.y === undefined ? 0 : Math.max(0, Math.abs(w.y - p.y) - 2) * 4);
    let best = this.way, low = best ? cost(best) - SWAP : Infinity;
    for (const w of this.now.ways) { const c = cost(w); if (c < low) { low = c; best = w; } }
    if (!best) return;
    const d = cost(best);
    if (d > (this.way ? LET_GO : NEAR)) { this.drop(); return; }
    this.left = AFTER;
    if (best === this.way) return;
    this.way = best;
    const x = best.x + best.nx * OUT, z = best.z + best.nz * OUT, y = best.y ?? this.ctx.geo?.height?.(x, z) ?? p.y;
    this.E.hold(this.now.keys, [x, y + EYE, z]);
    this.stats.holds++; this.stats.held = true;
  }
}
