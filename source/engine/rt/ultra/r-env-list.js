
import * as LIST from './list.js';

export const CYCLE = [
  ['r-env', [], ['gi', 'r-taa']],
  ['r-tod', ['gi'], ['r-taa', 'r-refl']],
  ['r-wet', [], ['r-taa', 'r-refl']],
  ['r-night', [], ['r-sky', 'r-env-sky', 'r-shadow', 'r-post']],
  ['r-env-sky', ['r-sky'], ['r-shadow', 'r-ao', 'r-post']],
];

export function enlist(list, lanes) {
  for (const [name] of CYCLE) { const i = list.indexOf(name); if (i >= 0) list.splice(i, 1); }
  for (const [name, after, before] of CYCLE) {
    const a = after.find((n) => list.includes(n)), b = before.find((n) => list.includes(n));
    list.splice(a ? list.indexOf(a) + 1 : b ? list.indexOf(b) : name === 'r-env' ? 0 : list.length, 0, name);
    if (lanes) lanes[name] ??= { plugins: [name], layers: [], drop: [], keys: [], low: {} };
  }
}
enlist(LIST.PLUGINS, LIST.LANES);
