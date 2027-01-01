// Which trees of a u-trees layer were taken from the live game, for ycrown.js and bake/ycrown-measure.mjs.
// A tree says so with `leaf.live`, `place.trees[id].live` or `place.live`: true or an object of settings. The narrowest wins.

const obj = (v) => (v && typeof v === 'object' ? v : {});

/** Settings of a tree taken from live, or null for one of the kit's. */
export function fromLive(t, index) {
  if (!t) return null;
  const P = obj(index?.place), said = [P.live, obj(P.trees?.[t.id]).live, obj(t.leaf).live].filter((v) => v !== undefined);
  return said.at(-1) ? Object.assign({}, ...said.map(obj)) : null;
}
