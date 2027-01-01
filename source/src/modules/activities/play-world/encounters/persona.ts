import type { Anim, Appearance } from '../../../characters/api.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Stage } from '../../packs/encounters/stage.ts';
import { castName, stampLook } from '../persona.ts';
import { lookOf } from '../../packs/encounters/common.ts';

const hooked = new WeakSet<object>();

export function stampStage(st: Stage, role = 'stranger') {
  if (hooked.has(st) || typeof st.person !== 'function') return;
  hooked.add(st);
  const person = st.person.bind(st);
  st.person = (name: string, at: XZ, yaw: number, look: Appearance, pose?: Anim, free?: boolean) => {
    const who = stampLook(look, { ...lookOf(name, look), name, role: look.role || role }, st.ctx.services.characters);
    return person(castName(name, who), at, yaw, who, pose, free);
  };
}
