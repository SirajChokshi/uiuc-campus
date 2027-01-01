import { allows } from '../../../../core/peaceful.ts';
import type { Person, Role } from '../../play-real/api.ts';

const KEPT = /^(jobs-(medic|care|fire|moving|parade|delivery)|garage)/;

export const shielded = (id: string | undefined) => !!id && KEPT.test(id) && !allows('harm');

export function shield<T extends Person | null | undefined>(p: T): T {
  if (!p || allows('harm')) return p;
  p.touchable = () => false;
  if (p.role === 'foe') p.role = 'extra';
  if (p.opts) p.opts.ownFight = false;
  return p;
}

export const friendlyRole = (role: Role): Role => (role === 'foe' && !allows('harm') ? 'extra' : role);
