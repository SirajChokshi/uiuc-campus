import type { Enclosed } from '../core/enclosure-view.ts';
import type { Any } from './api.ts';
import { GRACE, type Hold, type HoldOptions, type TargetInfo, type Targets } from './instep-targets.ts';


export type { Hold, HoldOptions, TargetInfo };

const none = (): TargetInfo => ({ bytes: 0, held: 0, measured: false, width: 0, height: 0, holds: 0, grace: GRACE, left: 0 });
const never = Promise.resolve(false);
const idleHold = (): Hold => ({ ready: never, wants: false, left: 0, targets: () => never, hurry() {}, release() {} });

export const bound: { targets: Targets | null; walls: Enclosed | null } = { targets: null, walls: null };

export const instep = {
  get usable() { return !!bound.targets; },
  targets: (): TargetInfo => bound.targets?.info() ?? none(),
  hold: (o?: HoldOptions): Hold => bound.targets?.hold(o) ?? idleHold(),
  get walls() { return bound.walls; },
};
(globalThis as Any).__instep = instep;

export function joinDoor(door: Any, ext: Any) {
  const T = bound.targets;
  if (!T || !door || !ext || ext.targets || typeof door.targets === 'function' || typeof door.prepare !== 'function') return;
  let last: Hold | null = null;
  ext.targets = (o: HoldOptions) => (last = T.hold({ ...o, targets: true }, true));
  const prepare = door.prepare.bind(door);
  door.targets = instep.targets;
  door.prepare = (o: HoldOptions = {}) => {
    const base = prepare({ ...o, targets: false });
    let hurry = !!o.hurry, live = true, part: { h: Any; mine: Hold | null; ready: Promise<boolean> } | null = null;
    const take = () => {
      last = null;
      const h = prepare({ ...o, hurry, targets: true });
      const p = { h, mine: last as Hold | null, ready: Promise.resolve(h.ready) as Promise<boolean> };
      return (part = p);
    };
    const give = () => { if (part) { part.h.release(); part = null; } };
    if (o.targets !== false) take();
    const both = (): Promise<boolean> => {
      const p = part;
      if (!p) return Promise.resolve(base.ready);
      return p.ready.then((ok) => (!live ? false : part !== p ? both() : ok));
    };
    let ready = both();
    return Object.defineProperties({ ...base }, Object.getOwnPropertyDescriptors({
      get ready() { return ready; },
      get wants() { return !!part; },
      get left() { return Math.max(+base.left || 0, part ? Math.max(+part.h.left || 0, part.mine?.left ?? 0) : 0); },
      targets(on: boolean) {
        if (!live) return never;
        if (!!on !== !!part) { if (on) take(); else give(); ready = both(); }
        return ready;
      },
      hurry() { hurry = true; base.hurry(); part?.h.hurry(); },
      release() { if (!live) return; live = false; give(); base.release(); },
    }));
  };
}
