// Adds the daytime plugins to the engine's list, leaving rt/ultra/list.js alone.
import * as LIST from './list.js';

const DAY = [['r-daycar-ground', 'r-ao'], ['r-daycar-props', 'r-daycar-ground']];
for (const [name, after] of DAY) {
  const P = LIST.PLUGINS;
  if (!P.includes(name)) {
    const i = P.indexOf(after);
    P.splice(i >= 0 ? i + 1 : Math.max(0, P.indexOf('r-post')), 0, name);
  }
  if (LIST.SCENERY && !LIST.SCENERY.includes(name)) LIST.SCENERY.push(name);
  LIST.LANES[name] ??= { plugins: [name], layers: [], drop: [], keys: [], low: {} };
}
