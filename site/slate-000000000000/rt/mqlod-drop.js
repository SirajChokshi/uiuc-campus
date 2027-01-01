// Uploads queued for the place a jump leaves, which the evictions of that jump undo.

const KEY = { cell: 'c', uncell: 'c', reach: 'c', model: 'm', 'boot-levels': 'm', unmodel: 'm', tex: 't', lower: 't', mxfar: 't', untex: 't' };
const UNDOES = { uncell: 'cell', unmodel: 'model', untex: 'tex' };
const NEUTRAL = new Set(['lod', 'mix', 'error', 'boot-drop', 'boot-unmodel', 'skip', 'cut', 'boot-done']);

/**
 * Returns the indexes of `q` from `from` on that can be left out. `held(c)`: whether the renderer has any of what
 * eviction `c` removes.
 */
export function deadUploads(q, from, held) {
  const open = new Map(), out = [], evicted = new Set();
  let wall = from - 1;
  for (let i = from; i < q.length; i++) {
    const c = q[i], kind = KEY[c.op];
    if (!kind) { if (!NEUTRAL.has(c.op)) wall = i; continue; }
    const k = kind + c.id;
    if (!UNDOES[c.op]) { (open.get(k) ?? open.set(k, []).get(k)).push(i); continue; }
    const list = open.get(k) ?? [];
    open.delete(k);
    const drop = list.filter((j) => q[j].op !== 'reach'), was = evicted.has(k);
    evicted.add(k);
    if (!drop.length || drop[0] < wall) continue;
    const whole = (!held(c) || was) && q[drop[0]].op === UNDOES[c.op] && !q[drop[drop.length - 1]].more;
    if (!whole && c.op === 'uncell' && !q[drop[drop.length - 1]].more) drop.pop();
    out.push(...drop);
    if (whole) out.push(i);
  }
  return out;
}
