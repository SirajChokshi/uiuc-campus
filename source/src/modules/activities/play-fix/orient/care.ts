import type { XZ } from '../../../../core/data.ts';
import type { Session } from '../../packs.ts';
import type { Sites } from '../../sites.ts';

export function stopClock(s: Pick<Session, 'time'>) { if (s.time !== undefined) s.time = undefined; }

export function homeSpot(sites: Pick<Sites, 'nearby'>, here: XZ, home: XZ, yaw: number): XZ {
  const far = Math.hypot(here[0] - home[0], here[1] - home[1]) > 8;
  return far ? sites.nearby(home, 1.5, 3, yaw + 0.8) : sites.nearby(here, 2.5, 4, yaw + 0.8);
}

interface Rider { s: Session; onFoot: boolean; d(p: XZ): number }

export class Afoot {
  private quiet = 0; private what: string;
  constructor(what: string) { this.what = what; }
  tick(dt: number, o: Rider, targets: () => Iterable<XZ>) {
    if ((this.quiet -= dt) > 0 || o.onFoot || !o.s.car) return;
    this.quiet = 0.5;
    for (const t of targets()) if (o.d(t) < 12) {
      this.quiet = 12;
      o.s.hud.toast(`Hop off (${o.s.ctx.input.usingPad ? 'Y' : 'F'}) to ${this.what}`, 3);
      return;
    }
  }
}

export function shownNotes(extra: readonly string[], bought?: string): string[] {
  const last = extra[extra.length - 1];
  if (last === undefined) return [];
  return bought && bought !== last ? [bought, last] : [last];
}
