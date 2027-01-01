import { INDOOR_JOG, JOG } from '../../../player/feel/drive.ts';
import type { Person, Role } from '../api.ts';

const PAST_JOG = 0.7;

export const charging = (speed: number, indoors = false) => speed >= (indoors ? INDOOR_JOG : JOG) + PAST_JOG;

export function charges(player: object | undefined, speed: number) {
  const p = player as { indoors?: boolean; cam?: { spacious?: number } } | undefined;
  return charging(speed, !!p?.indoors && (p.cam?.spacious ?? 0) < 0.6);
}

const leaving = new WeakMap<object, () => boolean>();
export const letLeave = (p: Person, when: () => boolean) => { leaving.set(p, when); };

export function passes(p: Person & { fresh: boolean }) {
  if (leaving.get(p)?.()) return true;
  return !!p.body && p.seized && !!p.yielding && !p.fresh;
}

const beside = new WeakSet<object>();
export const postBeside = (p: Person) => { beside.add(p); };
export const roadRole = (p: Person): Role => (beside.has(p) ? 'ally' : p.role);
