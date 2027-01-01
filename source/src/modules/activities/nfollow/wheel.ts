import { storyWho } from '../nstory/persona.ts';
import type { XZ } from '../../../core/data.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Person } from '../packs/story/person.ts';
import type { Char, Stage } from '../packs/story/stage.ts';
import { ownDoor } from './owndoor.ts';

export function ownerOut(st: Stage, who: Char, v: Vehicle): Person | null {
  const d = ownDoor(st.ctx, v, (q) => st.s.sites.blocked(q));
  if (!d) return null;
  const at: XZ = [d.at.x, d.at.z], was = st.get(who);
  if (was) { if (!was.seat) return null; was.alight(at, v.yaw); }
  const p = was ?? st.cast(storyWho(who, st.ctx.services.characters), at);
  if (p.stepOut(v)) return p;
  if (!was) st.exit(who);
  return null;
}
