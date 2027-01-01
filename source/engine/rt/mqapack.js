import { prepack } from './geopack-codec.js';
import { regrouped } from './gc/wcrown-geo.js';

export function crownOnce([r, move], j, usage, regroup = regrouped) {
  const out = regroup([r, move], j), [o, list] = out;
  if (!j.geopack) return out;
  if (!o.parts[0].geopack) prepack(o.parts, list);
  if (o.g) o.g = usage(o.parts);
  return out;
}
