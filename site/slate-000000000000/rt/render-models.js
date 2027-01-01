// The model table of render.js and the count of clusters that instances show, kept up to date at less cost.
// Both give the same numbers as working everything out afresh each time.

/** Metres kept clear of an edge, so that rounding never hides a crossing. */
const slack = (d) => 1e-6 + d * 1e-9;
/** Within NEAR metres of an edge, and beyond FAR metres, the distance is worked out with Math.hypot. */
const NEAR = 1e-4, FAR = 1e6;
/** Instances counted together. */
const GROUP = 16;

/**
 * Counts, for each piece, the clusters its instances show from the eye: those of every level of the instance's
 * model whose band holds the distance, where the instance's own band holds it too.
 * `models` is the renderer's Map of model id to { levels: [{ near, far, nC }] }.
 *
 * Instances are counted in small groups. Each count also finds how far the eye can go before an instance of the
 * group crosses an edge. Until the eye has gone that far or one of their models changed, the group keeps its count.
 */
export function shownCount(models, nModel) {
  const pieces = new Set();
  /** Per model id: the groups that use it, and its levels as near, far and clusters. */
  const users = new Array(nModel).fill(null), bands = new Array(nModel).fill(null);
  const moved = new Set();

  /** Reads the levels of model `id`. True when they differ from those read before. */
  const read = (id) => {
    const ls = models.get(id)?.levels, was = bands[id];
    if (!ls?.length) { bands[id] = null; return was !== null; }
    let b = was, differs = false;
    if (was?.length !== ls.length * 3) { bands[id] = b = new Float64Array(ls.length * 3); differs = true; }
    for (let i = 0, k = 0; i < ls.length; i++, k += 3) {
      const l = ls[i];
      if (b[k] !== l.near || b[k + 1] !== l.far || b[k + 2] !== l.nC) { b[k] = l.near; b[k + 1] = l.far; b[k + 2] = l.nC; differs = true; }
    }
    return differs;
  };

  /** Counts group g of piece P from (ex, ez). */
  function count(P, g, ex, ez) {
    const at = P.at, ids = P.ids, stop = Math.min(ids.length, (g + 1) * GROUP);
    let shown = 0, room = Infinity;
    for (let i = g * GROUP; i < stop; i++) {
      const b = bands[ids[i]];
      if (b === null) continue;
      const o = i * 4, near = at[o + 2], far = at[o + 3], dx = at[o] - ex, dz = at[o + 1] - ez;
      // The stretch [lo, hi) of distances over which this instance shows the same. Close to an edge the distance
      // is taken exactly as the renderer takes it.
      let dd = Math.sqrt(dx * dx + dz * dz), lo, hi, c;
      for (let exact = false; ; exact = true) {
        lo = -Infinity; hi = Infinity; c = 0;
        if (dd < near) hi = near;
        else if (dd >= far) lo = far;
        else if (dd === dd) {
          lo = near; hi = far;
          for (let k = 0; k < b.length; k += 3) {
            const a = b[k], z = b[k + 1];
            if (!(z > a)) continue;
            if (dd < a) { if (a < hi) hi = a; }
            else if (dd >= z) { if (z > lo) lo = z; }
            else { c += b[k + 2]; if (a > lo) lo = a; if (z < hi) hi = z; }
          }
        }
        if (exact || (dd - lo > NEAR && hi - dd > NEAR && dd < FAR)) break;
        dd = Math.hypot(dx, dz);
      }
      if (dd !== dd) continue;
      shown += c;
      const r = Math.min(dd - lo, hi - dd) - slack(dd);
      if (r < room) room = r;
    }
    const G = P.g, q = g * 4;
    P.sum += shown - G[q + 3];
    G[q] = ex; G[q + 1] = ez; G[q + 2] = room; G[q + 3] = shown;
  }

  const api = {
    get size() { return pieces.size; },
    /** u: the instance records of piece h as loaded, 16 words each. */
    add(h, u, modelBase = 0) {
      const f = new Float32Array(u.buffer, u.byteOffset, u.length), n = u.length >> 4;
      const at = new Float32Array(n * 4), ids = new Uint32Array(n);
      let k = 0;
      for (let t = 0; t < n * 16; t += 16) {
        const id = (u[t + 12] + modelBase) >>> 0, near = f[t + 14], far = f[t + 15] > 0 ? f[t + 15] : 1e30;
        // An empty band, or one that is no number, never shows.
        if (id >= nModel || !(far > near)) continue;
        ids[k] = id;
        at[k * 4] = f[t + 3]; at[k * 4 + 1] = f[t + 11]; at[k * 4 + 2] = near; at[k * 4 + 3] = far;
        k++;
      }
      const groups = Math.ceil(k / GROUP), G = new Float64Array(groups * 4), P = { h, at, ids: ids.subarray(0, k), g: G, groups, sum: 0, gone: false };
      for (let g = 0; g < groups; g++) G[g * 4 + 2] = -1;
      for (let i = 0, g = 0; i < k; g++) {
        for (const stop = Math.min(k, i + GROUP); i < stop; i++) {
          const id = ids[i];
          let s = users[id];
          if (!s) { users[id] = s = { list: [], gone: 0 }; read(id); }
          const l = s.list;
          if (l[l.length - 2] !== P || l[l.length - 1] !== g) l.push(P, g);
        }
      }
      h.late = P;
      pieces.add(P);
    },
    drop(h) {
      const P = h.late;
      if (!P || !pieces.delete(P)) return;
      P.gone = true;
      const ids = P.ids;
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i], s = users[id];
        if (!s) continue;
        const l = s.list;
        // Groups of dropped pieces are swept out once they are half of the list.
        if (++s.gone * 4 < l.length) continue;
        let n = 0;
        for (let j = 0; j < l.length; j += 2) if (!l[j].gone) { l[n++] = l[j]; l[n++] = l[j + 1]; }
        l.length = n; s.gone = 0;
        if (!n) { users[id] = bands[id] = null; moved.delete(id); }
      }
    },
    /** The levels of model `id` changed. */
    moved(id) { if (users[id]) moved.add(id); },
    /** Brings h.shown of every piece up to date for an eye at (ex, ez). Returns the change of their sum. */
    count(ex, ez) {
      if (moved.size) {
        for (const id of moved) {
          if (!read(id)) continue;
          const s = users[id].list;
          for (let j = 0; j < s.length; j += 2) s[j].g[s[j + 1] * 4 + 2] = -1;
        }
        moved.clear();
      }
      let sum = 0;
      for (const P of pieces) {
        const G = P.g;
        for (let g = 0, q = 0; g < P.groups; g++, q += 4) {
          const room = G[q + 2];
          if (room > 0) {
            const dx = ex - G[q], dz = ez - G[q + 1];
            if (dx * dx + dz * dz < room * room) continue;
          }
          count(P, g, ex, ez);
        }
        const h = P.h;
        sum += P.sum - h.shown; h.shown = P.sum;
      }
      return sum;
    },
    clear() {
      for (const P of pieces) { P.h.late = null; for (const id of P.ids) users[id] = bands[id] = null; }
      pieces.clear(); moved.clear();
    },
  };
  if (models instanceof ModelMap) models.heard.push(api.moved);
  return api;
}

/** Rows of models this far apart are sent separately. */
const APART = 1024;

/** The renderer's Map of models. It notes each id set or deleted, for modelTable, and tells shownCount. */
export class ModelMap extends Map {
  constructor() { super(); this.log = []; this.heard = []; }
  set(id, m) { this.log.push(id, super.has(id) ? 2 : 1); super.set(id, m); this.moved(id); return this; }
  delete(id) {
    if (!super.delete(id)) return false;
    this.log.push(id, 0);
    this.moved(id);
    return true;
  }
  /** The levels of model `id` changed in place. */
  moved(id) { for (let i = 0; i < this.heard.length; i++) this.heard[i](id); }
}

/**
 * Fills the model rows and the level rows after them in the renderer's table, with the levels in the order of
 * `models`, a ModelMap. Changes inside the levels of a model are told with models.moved(id).
 * Only models that changed, and those whose levels shift, are laid out again. Only stretches that differ from what
 * the table holds are sent: send(at, words, n) writes words[at, at + n) at word `at` from the first model row.
 * The table starts zeroed.
 */
export function modelTable(models, nModel, nLevel, send) {
  const L0 = nModel * 8, buf = new ArrayBuffer((L0 + nLevel * 4) * 4), u = new Uint32Array(buf), f = new Float32Array(buf);
  const rb = new ArrayBuffer(32), ru = new Uint32Array(rb), rf = new Float32Array(rb);
  // Ids in the order of the Map, -1 where one left. `at` and `end`: the levels of each.
  const order = [], place = new Int32Array(nModel).fill(-1), at = new Int32Array(nModel), end = new Int32Array(nModel);
  const owed = new Set(), dirty = [], left = new Set();
  let holes = 0, top = 0, k0 = Infinity, k1 = -1;

  const put = (id) => {
    const o = id * 8;
    let same = true;
    for (let j = 0; j < 8; j++) if (u[o + j] !== ru[j]) { u[o + j] = ru[j]; same = false; }
    if (!same) dirty.push(id);
  };
  const zero = (id) => { ru.fill(0); put(id); };

  /** Lays out model `id` from level k. Returns the level after it. */
  function lay(id, k) {
    const m = models.get(id), ls = m.levels, first = k;
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9, n0 = Infinity, f0 = 0;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i];
      if (!l.nC || k >= nLevel) continue;
      const a = l.lo, b = l.hi, q = L0 + k * 4;
      x0 = Math.min(x0, a[0]); y0 = Math.min(y0, a[1]); z0 = Math.min(z0, a[2]);
      x1 = Math.max(x1, b[0]); y1 = Math.max(y1, b[1]); z1 = Math.max(z1, b[2]);
      ru[0] = l.ca; ru[1] = l.nC; rf[2] = l.near; rf[3] = l.far;
      if (u[q] !== ru[0] || u[q + 1] !== ru[1] || u[q + 2] !== ru[2] || u[q + 3] !== ru[3]) {
        u[q] = ru[0]; u[q + 1] = ru[1]; u[q + 2] = ru[2]; u[q + 3] = ru[3];
        if (k < k0) k0 = k;
        if (k > k1) k1 = k;
      }
      k++;
      n0 = Math.min(n0, l.near); f0 = Math.max(f0, l.far);
    }
    at[id] = first; end[id] = k;
    if (k === first) { zero(id); return k; }
    rf[0] = (x0 + x1) / 2; rf[1] = (y0 + y1) / 2; rf[2] = (z0 + z1) / 2;
    rf[3] = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
    ru[4] = first; ru[5] = k - first; rf[6] = m.shared && n0 <= 0 ? -m.shared : n0; rf[7] = f0;
    put(id);
    return k;
  }

  models.heard.push((id) => { if (models.has(id)) owed.add(id); });
  return {
    /** The rows of model `id` in the table were zeroed. */
    cleared(id) {
      u.fill(0, id * 8, id * 8 + 8);
      left.delete(id);
      if (models.has(id)) owed.add(id);
    },
    write() {
      if (!models.size) return;
      let from = Infinity;
      const log = models.log;
      for (let i = 0; i < log.length; i += 2) {
        const id = log[i], what = log[i + 1];
        if (what === 0) {
          const p = place[id];
          order[p] = -1; place[id] = -1; holes++;
          if (p < from) from = p;
          left.add(id);
          if (id === top - 1) top = 0;
        } else {
          if (what === 1) { place[id] = order.length; at[id] = -1; order.push(id); left.delete(id); }
          owed.add(id);
        }
      }
      log.length = 0;
      for (const id of owed) if (place[id] >= 0 && place[id] < from) from = place[id];
      for (const id of top ? owed : models.keys()) if (place[id] >= 0 && id >= top) top = id + 1;
      if (from < order.length) {
        let k = 0;
        for (let p = from - 1; p >= 0; p--) if (order[p] >= 0) { k = end[order[p]]; break; }
        for (let p = from; p < order.length; p++) {
          const id = order[p];
          if (id < 0) continue;
          k = at[id] === k && !owed.has(id) ? end[id] : lay(id, k);
        }
      }
      owed.clear();
      if (holes > 1024 && holes > order.length / 2) {
        let n = 0;
        for (const id of order) if (id >= 0) { place[id] = n; order[n++] = id; }
        order.length = n; holes = 0;
      }
      // Rows past the last model keep what the table holds until a later model lies beyond them.
      if (left.size) for (const id of left) if (id < top) { zero(id); left.delete(id); }
      if (dirty.length) {
        dirty.sort((a, b) => a - b);
        let a = dirty[0], b = a;
        for (let i = 1; i <= dirty.length; i++) {
          const id = i < dirty.length ? dirty[i] : Infinity;
          if (id - b > APART) { send(a * 8, u, (b - a + 1) * 8); a = id; }
          b = id;
        }
        dirty.length = 0;
      }
      if (k1 >= k0) send(L0 + k0 * 4, u, (k1 - k0 + 1) * 4);
      k0 = Infinity; k1 = -1;
    },
  };
}
