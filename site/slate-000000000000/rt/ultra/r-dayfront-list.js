// Adds the facade plugin to the engine's list, leaving rt/ultra/list.js alone.
// ?without=r-dayfront leaves out the plugin and the layer it shades.
import * as LIST from './list.js';

const NAME = 'r-dayfront', P = LIST.PLUGINS;
if (!P.includes(NAME)) {
  const i = P.indexOf('r-mat');
  P.splice(i >= 0 ? i + 1 : Math.max(0, P.indexOf('r-post')), 0, NAME);
}
if (LIST.SCENERY && !LIST.SCENERY.includes(NAME)) LIST.SCENERY.push(NAME);
LIST.LANES[NAME] ??= { plugins: [NAME], layers: ['u-r-dayfront'], drop: [], keys: [], low: {} };
