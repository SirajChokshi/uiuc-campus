import { doorway } from '../../../core/hillclimb/walkin-view-hooks.ts';
import type { PartMaker } from './walkin-api.ts';
import { viewPart } from './walkin-view.ts';

const make: PartMaker = (w) => {
  const o = doorway.offer;
  if (!o) return null;
  const part = viewPart(w, o.door, o.peers);
  if (o.notes) o.notes.walkinView = part.shell.stats;
  return part;
};
export default make;
