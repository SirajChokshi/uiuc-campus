
function shippedPath(S, base, file) {
  const url = new URL(file, base).href, root = S.table?.root;
  if (typeof root === 'string' && url.startsWith(root)) return decodeURIComponent(url.slice(root.length));
  return `slate/data/${file}`;
}

export async function holds(app, file, guess = true) {
  const G = globalThis;
  const S = G.__shipped ?? (G.__shippedReady ? await G.__shippedReady : null);
  if (typeof S?.has === 'function' && app?.base) return !!S.has(shippedPath(S, app.base, file));
  const known = app?.world?.optional?.[file];
  return typeof known === 'boolean' ? known : guess;
}
