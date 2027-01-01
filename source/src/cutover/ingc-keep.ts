
import { leftAlone, leftAloneRoot, reuse } from './ingc.ts';

type Any = any;
interface Link { live: boolean; under: Any; own: boolean; mine: Any }

const links = new WeakMap<Any, Link>(), offs = new WeakSet<() => void>();

export function keepReuses(runs: readonly Any[], of: Any): boolean {
  if (!reuse.on || leftAlone(of?.e?.id) || leftAlone(of?.spec?.id) || leftAlone(of?.b?.id) || leftAlone(of?.id)) return false;
  for (let i = 0; i < runs.length; i++) if (leftAloneRoot(runs[i].root)) return false;
  return true;
}

export const keepOn = (off: (() => void) | null): boolean => !!off && offs.has(off);

export const keepLeft = (off: () => void, runs: readonly Any[], of: Any): boolean => offs.has(off) && !keepReuses(runs, of);

function uncover(pipe: Any): void {
  for (let l = links.get(pipe.project); l && !l.live; l = links.get(pipe.project)) {
    if (l.own) pipe.project = l.under; else delete pipe.project;
    reuse.reused++;
  }
}

export function keepStrays(pipe: Any, scene: Any, host: Any): () => void {
  uncover(pipe);
  const under = pipe.project;
  const link: Link = { live: true, under, own: Object.hasOwn(pipe, 'project'), mine: null };
  link.mine = function (this: Any, o: Any, cam: Any, order: Any, list: Any, clip: Any) {
    if (link.live && o.parent === scene && host.stray(o)) return;
    return arguments.length === 5 ? under.call(this, o, cam, order, list, clip) : under.apply(this, arguments);
  };
  links.set(link.mine, link);
  pipe.project = link.mine;
  reuse.wrappers++;
  const off = () => {
    link.live = false;
    if (pipe.project === link.mine) uncover(pipe);
  };
  offs.add(off);
  return off;
}
