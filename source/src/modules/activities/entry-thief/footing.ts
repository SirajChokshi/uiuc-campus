import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import { thiefFightAllowed } from '../peaceful-encounters/rules.ts';
import type { Person, Stage } from '../packs/encounters/stage.ts';
import { fightingSpot, patchAt } from './ground.ts';

export class MakeRoom {
  private looked = false;
  private t = 0;
  private settle = 0;
  busy(st: Stage, p: Person, me: XZ, dt: number, moving: () => void) {
    if (!peacefulStarts()) return false;
    if (!this.looked) {
      if (!thiefFightAllowed()) return false;
      this.looked = true;
      const to = fightingSpot(patchAt(st.ctx, st.host.sites, p.position.y), p.pos, me);
      if (!to) return false;
      p.play('guard').goTo(to, 4.6);
      this.settle = 0.3;
      moving();
      return true;
    }
    if (!p.moving) return (this.settle -= dt) > 0;
    if ((this.t += dt) < 3.5) return true;
    p.stop();
    return false;
  }
}

export function handOver(st: Stage, p: Person) {
  const ch = p.ch, me = st.ctx.services.player.position;
  ch?.lookAt?.(null);
  return () => p.ch?.lookAt?.(() => (!p.moving && !p.hidden && dist(p.pos, [me.x, me.z]) < 14 ? { x: me.x, y: me.y + 1.6, z: me.z } : null));
}

export function keepUp(p: Person) { p.pos[0] = p.position.x; p.pos[1] = p.position.z; }
