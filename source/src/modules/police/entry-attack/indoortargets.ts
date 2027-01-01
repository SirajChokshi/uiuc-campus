import { peacefulStarts } from '../../player/peaceful-start/start.ts';

import { yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import { SPARE } from '../footcops/grip.ts';
import type { Scuffle } from '../footcops/scuffle.ts';
import type { Host } from '../tactics/host.ts';

interface Follower { readonly position: V3; readonly ch: Character; readonly n: number; readonly sees: boolean; readonly direct: boolean; readonly down: boolean }

export class IndoorTargets {
  private ctx: Ctx;
  private h: Host;
  private scuffle: Scuffle;
  private inside: () => { readonly squad: readonly Follower[] } | null;
  private held = new Map<Follower, () => void>();

  constructor(ctx: Ctx, h: Host, scuffle: Scuffle, inside: () => { readonly squad: readonly Follower[] } | null) {
    this.ctx = ctx; this.h = h; this.scuffle = scuffle; this.inside = inside;
  }

  update() {
    const squad = this.h.indoors ? this.inside()?.squad : undefined;
    if (!squad?.length && !this.held.size) return;
    for (const [r, off] of this.held) if (!squad?.includes(r)) { off(); this.held.delete(r); }
    const M = this.ctx.services.player?.melee;
    if (!squad || !M?.offer || !peacefulStarts()) return;
    for (const r of squad) {
      if (this.held.has(r)) continue;
      const id = -1 - r.n;
      this.held.set(r, M.offer({
        position: r.position, key: r, hostile: true,
        character: () => r.ch,
        open: () => this.open(r),
        lend: () => null,
        runOver: () => true,
        react: (p) => {
          this.scuffle.attacked({ x: p.from.x, y: p.from.y, z: p.from.z, yaw: yawFromDir(p.dirX, p.dirZ), combo: p.heavy ? 2 : Math.min(2, p.combo - 1), move: p.move, officer: id, absorbs: true });
          return this.scuffle.has(r) ? 'fight' : 'miss';
        },
      }, { crime: false, vehicles: false }));
    }
  }

  private open(r: Follower) {
    const h = this.h, w = h.wanted;
    return r.sees && r.direct && !r.down && h.indoors && !h.bust && w.level > 0 && !w.gaveUp && this.ctx.state.health >= SPARE && !!this.inside()?.squad.includes(r);
  }

  clear() { for (const off of this.held.values()) off(); this.held.clear(); }
}
