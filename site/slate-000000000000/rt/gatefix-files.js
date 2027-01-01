// Whether the scenery data holds an optional file, known without fetching it.

/** Path of a data file under the build, as the store of shipped scenery names it. */
function shippedPath(S, base, file) {
  const url = new URL(file, base).href, root = S.table?.root;
  if (typeof root === 'string' && url.startsWith(root)) return decodeURIComponent(url.slice(root.length));
  return `slate-000000000000/data/${file}`;
}

/**
 * `file` lies under app.base. Shipped scenery answers from its table, packed data from `world.optional`
 * (tools/cutover/gatefix/optional.mjs). `guess` stands in for data that was never packed.
 */
export async function holds(app, file, guess = true) {
  const G = globalThis;
  const S = G.__shipped ?? (G.__shippedReady ? await G.__shippedReady : null);
  if (typeof S?.has === 'function' && app?.base) return !!S.has(shippedPath(S, app.base, file));
  const known = app?.world?.optional?.[file];
  return typeof known === 'boolean' ? known : guess;
}
