import type { MotionExtension } from '../motionfx/registry.ts';
import lane0 from './home/extend.ts';
import lane1 from './sit/extend.ts';
import lane2 from './parade/extend.ts';

const lanes: MotionExtension[] = [lane0, lane1, lane2];
const extension: MotionExtension = {
  clips(library, rig) {
    const all = new Map(library.map((c) => [c.name, c]));
    for (const l of lanes) {
      try {
        for (const c of (typeof l.clips === 'function' ? l.clips([...all.values()], rig) : l.clips) ?? []) all.set(c.name, c);
      } catch (err) { console.warn('characters: climb extension', err); }
    }
    return [...all.values()];
  },
  ...(lanes.some((l) => l.hook) ? { hook: () => { const hs = lanes.flatMap((l) => (l.hook ? [l.hook()] : [])); return (r, f) => { for (const h of hs) h(r, f); }; } } : {}),
};
export default extension;
