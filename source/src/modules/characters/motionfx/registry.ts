import type { Clip } from '../anims.ts';
import { REACT } from '../climb/react/index.ts';
import type { Animator } from '../motion.ts';
import type { Rig } from '../rig.ts';

export interface PoseFrame {
  animator: Animator;
  dt: number;
  x: number; y: number; z: number; yaw: number; scale: number;
}
export type PoseHook = (rig: Rig, f: PoseFrame) => void;

export interface MotionExtension {
  clips?: Clip[] | ((library: readonly Clip[], rig: Rig) => Clip[]);
  hook?: () => PoseHook;
}

const makers: (() => PoseHook)[] = [];
export const makeHooks = (): PoseHook[] => makers.map((m) => m());

export function extend(list: Clip[], rig: Rig, exts: Iterable<MotionExtension | undefined>): Clip[] {
  makers.length = 0;
  const all = new Map(list.map((c) => [c.name, c]));
  for (const e of [REACT, ...exts]) {
    if (!e) continue;
    try {
      for (const c of (typeof e.clips === 'function' ? e.clips([...all.values()], rig) : e.clips) ?? []) if (!c.stride) all.set(c.name, c);
      if (e.hook) makers.push(e.hook);
    } catch (err) { console.warn('characters: extension', err); }
  }
  return all.size === list.length && list.every((c) => all.get(c.name) === c) ? list : [...all.values()];
}
