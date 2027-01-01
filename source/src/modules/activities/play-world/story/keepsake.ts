import type * as THREE from 'three/webgpu';
import type { Person } from '../../packs/story/person.ts';
import type { QuestWorld } from '../index.ts';
import { bookOf, setAt } from './sets.ts';

const carried = new WeakMap<Person, () => void>();

export function carryOn(w: QuestWorld, chapter: string, p: Person, o: THREE.Object3D, tick: (dt: number) => boolean, end: () => void) {
  const set = setAt(w, chapter, p.at), id = `held${++bookOf(set).n}`;
  set.root.add(o);
  set.keep(id, {
    build: () => o, at: () => p.at, size: 1, after: 'stay', blocks: false,
    alive: () => !!o.parent && !(p.retired && p.away),
    idle: (_o, dt) => { if (!tick(dt)) set.release(id, 'now'); },
    drop: () => { carried.delete(p); end(); },
  });
  set.release(id);
  carried.set(p, () => { end(); set.release(id, 'now'); });
}
export const emptyHands = (p: Person) => carried.get(p)?.();
