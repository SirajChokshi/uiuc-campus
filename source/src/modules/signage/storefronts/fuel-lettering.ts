import type { Station } from '../../world/fuel/plan.ts';
import { lettered } from '../../world/storefronts/fuel-lettering.ts';
import type { Frontage } from '../layout.ts';

export function dropLettered(f: Frontage, s: Station) {
  if (!lettered(s)) return false;
  if (f.extras) f.extras = f.extras.filter((x) => x.ctl.canopy !== s.canopy);
  return true;
}
