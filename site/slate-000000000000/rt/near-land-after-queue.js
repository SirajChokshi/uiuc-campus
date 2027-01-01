// Keeps the buildings hurried after a landing from waiting behind the decodes and uploads of farther scenery.

const TEX = new Set(['tex', 'untex', 'lower', 'mxfar']), CELL = new Set(['cell', 'uncell', 'reach']), MODEL = new Set(['model', 'unmodel', 'boot-levels']);
const FREE = new Set(['uncell', 'untex', 'unmodel']);
const FIRST = new Set(['lod', 'mix']);
const PASS = new Set(['skip', 'cut', 'error', 'boot-add', 'boot-drop', 'boot-model', 'boot-unmodel', 'boot-done']);
const keyOf = (c) => (TEX.has(c.op) ? `t${c.id}` : CELL.has(c.op) ? `c${c.id}` : MODEL.has(c.op) ? `m${c.id}` : '');

/**
 * Moves the queued uploads of cells `ids`, most urgent first, and their textures ahead in `q` from `qi` on.
 * `plain(id)`: whether that cell draws no models. `ahead(id)`: cells that keep their place in front of them.
 * The commands of one cell or texture keep their order. Evictions and anything unknown stay ahead.
 */
export function uploadSoon(q, qi, ids, plain, ahead) {
  if (!ids?.length || q.length - qi < 2) return 0;
  const want = new Set(ids), last = new Map(), tex = new Map(), done = new Set();
  let end = qi;
  for (; end < q.length; end++) {
    const c = q[end];
    if (!keyOf(c) && !FIRST.has(c.op) && !PASS.has(c.op)) break;
    if (c.op === 'uncell' && last.has(c.id)) break;
    if (c.op !== 'cell' || c.more) continue;
    if (last.has(c.id) || done.has(c.id)) break;
    done.add(c.id);
    if (!c.tex || !plain(c.id) || !(want.has(c.id) || ahead(c.id))) continue;
    last.set(c.id, end);
    tex.set(c.id, c.tex);
  }
  const mine = ids.filter((id) => last.has(id));
  if (!mine.length) return 0;
  const top = Math.max(...mine.map((id) => last.get(id)));
  const need = new Set(mine.flatMap((id) => [...tex.get(id)]));
  const front = [], rest = [], moved = new Map(), kept = new Set();
  for (const [id, l] of last) if (l < top && !want.has(id)) { kept.add(id); for (const t of tex.get(id)) need.add(t); }
  const gone = new Set();
  for (let i = qi; i <= top; i++) {
    const c = q[i], k = keyOf(c);
    if (FIRST.has(c.op)) { front.push(c); continue; }
    if (TEX.has(c.op) && need.has(c.id)) { front.push(c); continue; }
    if (CELL.has(c.op)) {
      if (kept.has(c.id) && i <= last.get(c.id)) { front.push(c); continue; }
      if (want.has(c.id) && last.has(c.id) && i <= last.get(c.id)) {
        if (!moved.has(c.id)) moved.set(c.id, []);
        moved.get(c.id).push(c);
        continue;
      }
    }
    if (FREE.has(c.op) && !gone.has(k)) { front.push(c); continue; }
    if (k) gone.add(k);
    rest.push(c);
  }
  let k = qi;
  for (const c of front) q[k++] = c;
  for (const id of mine) for (const c of moved.get(id)) q[k++] = c;
  for (const c of rest) q[k++] = c;
  return mine.length;
}

/** Orders the upload queue of the loader when `ids` are hurried. */
export function soonUploads(app) {
  let seen = null, len = 0, was = '';
  const plain = (id) => { const c = app.cover.index.cells[id]; return !!c && !c.e.insts && !c.e.iobjects?.length; };
  return (q, qi, ids, x, z, before = []) => {
    if (!ids?.length || !app.cover?.index) return;
    const key = `${ids}|${before}`;
    if (q === seen && q.length === len && key === was) return;
    seen = q; len = q.length; was = key;
    const first = new Set(before);
    const ahead = (id) => {
      const c = app.cover.index.cells[id];
      if (!c) return false;
      if (first.has(id)) return true;
      const d = Math.hypot(Math.max(Math.abs(c.x - x) - c.h, 0), Math.max(Math.abs(c.z - z) - c.h, 0));
      return !!c.layer.named || (c.layer.ground && d < 100) || (c.layer.owns && !c.coarse.length && d < 100) || (!c.layer.owns && !c.layer.ground && d < 60);
    };
    uploadSoon(q, qi, ids, plain, ahead);
  };
}

/** The decode queue to serve next. Textures of hurried buildings go ahead of geometry that can wait. */
export function decodeSoon(geoQ, texQ) {
  if (!geoQ.length) return texQ;
  if (!texQ.length) return geoQ;
  let t = Infinity;
  for (const j of texQ) if (j.owner.prio < t) t = j.owner.prio;
  if (!(t < -20.05)) return geoQ;
  let mine = false;
  for (const j of texQ) if (j.owner.afterLand && j.owner.prio <= t) mine = true;
  if (!mine) return geoQ;
  for (const j of geoQ) if (j.owner.prio <= t) return geoQ;
  return texQ;
}
