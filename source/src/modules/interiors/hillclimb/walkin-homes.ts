
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';

export const DOORSTEP = 14;
export const NEXT_DOOR = 14;

const near = (d: XZ, x: number, z: number) => (d[0] - x) ** 2 + (d[1] - z) ** 2 < DOORSTEP * DOORSTEP;

interface Home { buildingId: string; outside?: { at: XZ } }

export class HomeSteps {
  private ctx: Ctx;
  private homes: ReadonlyMap<string, Home> | undefined;
  private doors: XZ[] = [];
  private known = -1;
  private left: XZ | null = null;

  constructor(ctx: Ctx, homes: ReadonlyMap<string, Home> | undefined) {
    this.ctx = ctx; this.homes = homes;
    ctx.events?.on('interior:exit', (e) => {
      const p = ctx.services?.player?.position;
      this.left = p && e?.building && homes?.has(e.building.id) ? [p.x, p.z] : null;
    });
  }

  private list(): XZ[] {
    const n = this.homes?.size ?? 0;
    if (n === this.known) return this.doors;
    this.known = n; this.doors = [];
    for (const h of this.homes?.values() ?? []) {
      let own: readonly Entrance[] = [];
      try {
        const b: Building | undefined = this.ctx.geo?.buildings?.get(h.buildingId);
        if (b) own = this.ctx.services?.buildings?.entrances(b) ?? [];
      } catch {   }
      for (const e of own) if (e?.at) this.doors.push(e.at);
      if (!own.length && h.outside?.at) this.doors.push(h.outside.at);
    }
    return this.doors;
  }

  on(x: number, z: number) {
    const l = this.list();
    for (let i = 0; i < l.length; i++) if (near(l[i], x, z)) return true;
    return !!this.left && near(this.left, x, z);
  }
}

export const reachFromStep = (steps: HomeSteps, x: number, z: number, far: number) => (far > NEXT_DOOR && steps.on(x, z) ? NEXT_DOOR : far);
