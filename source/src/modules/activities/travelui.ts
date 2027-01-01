import type { XZ } from '../../core/data.ts';
import type { HudService } from '../hud/api.ts';
import type { ActivityInfo } from './api.ts';

export function tripCover(hud: HudService, a: ActivityInfo, to: XZ, retry = false, title = a.name) {
  const c = hud.trip?.({
    kind: 'mission', title, to, color: a.color, icon: a.kind, note: a.description ? { kicker: 'The job', text: a.description } : undefined,
    kicker: retry ? 'Trying again' : undefined,
    brisk: retry,
  });
  return c && ((sec: number, ok: boolean) => {
    if (!ok) c.cancel();
    void hud.fade(0, sec);
    return c.lifting;
  });
}
