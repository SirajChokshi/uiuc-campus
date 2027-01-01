import type { XZ } from '../../../core/data.ts';
import type { HudService } from '../../hud/api.ts';
import { dist } from '../graph.ts';

export function softenCut(hud: Pick<HudService, 'fade'>, from: XZ, to: XZ, seated: boolean) {
  if (!seated || dist(from, to) < 15) return false;
  void hud.fade(1, 0);
  void hud.fade(0, 0.6);
  return true;
}
