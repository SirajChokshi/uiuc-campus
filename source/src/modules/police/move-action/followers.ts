import type { Appearance, Character } from '../../characters/api.ts';
import type { OfficerInfo } from '../api.ts';
import { personaFor } from '../people-cops/persona.ts';

interface Follower { readonly position: { x: number; y: number; z: number }; readonly yaw: number; readonly n: number; readonly sees: boolean; readonly down?: boolean; readonly ch?: Character; readonly look?: Appearance }

const NONE: readonly OfficerInfo[] = Object.freeze([]);
const views = new WeakMap<Follower, OfficerInfo>();
const lists = new WeakMap<readonly Follower[], { of: Follower[]; out: readonly OfficerInfo[] }>();

function view(r: Follower): OfficerInfo {
  let v = views.get(r);
  if (!v) {
    const o = r.position;
    views.set(r, (v = Object.freeze({
      id: -1 - r.n,
      position: Object.freeze({ get x() { return o.x; }, get y() { return o.y; }, get z() { return o.z; } }),
      get gender() { return personaFor(null, r.ch?.appearance ?? r.look, r.ch, -1 - r.n).gender; },
      get name() { return personaFor(null, r.ch?.appearance ?? r.look, r.ch, -1 - r.n).name; },
      get look() { return r.ch?.appearance ?? r.look; },
      get yaw() { return r.yaw; },
      get state() { return r.down ? 'down' : r.sees ? 'chase' : 'search'; },
    })));
  }
  return v;
}

export function followers(squad: readonly Follower[] | null | undefined): readonly OfficerInfo[] {
  if (!squad?.length) return NONE;
  let l = lists.get(squad);
  if (!l || l.of.length !== squad.length || l.of.some((r, i) => r !== squad[i])) lists.set(squad, (l = { of: squad.slice(), out: Object.freeze(squad.map(view)) }));
  return l.out;
}
