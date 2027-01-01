// Completes the scenery around the player before the opening load lets play begin. The opening load brings only
// what its first views need, so a player who turned or set off could find buildings without their walls.
//
// Once the opening set is in, every cell within WIDE metres loads whole, with all levels of its models. Buildings
// and landmarks there get their finest level too, even beyond its own reach, so that it is ready before the player
// walks up. The wait for that is capped. What is still on its way then arrives in play.
import { CAP } from './boot-cap.js';

/** Metres around the player. */
export const NEAR = 150;
/** Metres around the player completed before play. */
export const WIDE = 250;
/** Longest wait in ms once the opening set is in, however often the player is moved meanwhile. */
export const PATIENCE = CAP;
/** Metres the player may move before the neighbourhood is chosen again. */
const AGAIN = 20;
/** Metres beyond WIDE that the other half of a split level may lie, and that fine levels are kept. */
const SLACK = 40;
/** Milliseconds between looks for cells not started, and looks without progress before those are left to play. */
const LOOK = 250, TRIES = 6;

const IDLE = 0, LOADING = 1, LIVE = 2;
const BUILDINGS = /facade|hero|landmark/;
const LEVELS = new Set(['full', 'close', 'near', 'mid', 'far']);
const COARSE = /far|mid|distant|impostor/;

/** Order in which the neighbourhood loads: roads, coarse levels, walls, trees, props and signs. Walls come before what hangs on them. */
export function rankOf(c) {
  const L = c.sc?.L?.name ?? '', tier = c.sc?.e?.tier ?? '', hangs = /furn|sign|prop|detail|dayfront/.test(L);
  if (/road|ground/.test(L)) return 0;
  if (COARSE.test(tier)) return hangs ? 1.5 : 1;
  if (BUILDINGS.test(L) && !hangs) return 2;
  if (/tree/.test(L)) return 2.5;
  return hangs ? 3 : 4;
}

const gap = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));

/** Cell -> the cells of the same level of its buildings, itself included. */
export function levelsOf(cells) {
  const groups = new Map(), of = new Map();
  for (const c of cells) {
    const L = c.sc?.L?.name, e = c.sc?.e;
    if (!L || !e || !BUILDINGS.test(L) || !LEVELS.has(e.tier)) continue;
    const keys = [];
    for (const [k] of [...(e.objects ?? []), ...(e.iobjects ?? [])]) {
      const key = `${L}|${String(k).replace(/^o:/, '')}|${e.id ?? e.tier}`;
      keys.push(key);
      const g = groups.get(key);
      if (g) g.push(c); else groups.set(key, [c]);
    }
    of.set(c, keys);
  }
  return (c) => {
    const keys = of.get(c);
    if (!keys) return null;
    const out = new Set([c]);
    for (const k of keys) for (const o of groups.get(k)) out.add(o);
    return out;
  };
}

/**
 * Planner side. H: { cells, models, plan, changed, due?(c), eye?() }.
 * K: { trimmed, partial, top(c, ids), whole(m), reads? } of the opening load. `reads` (mqtier.js) fetches ahead and
 * names the model levels that can show.
 */
export function nearPlan(H, K) {
  let at = null, cells = new Set(), models = new Set(), capped = false, timer = 0, look = 0;
  let shown = new Map();
  const flyingOf = new Set();
  let until = 0, tries = 0, refused = false, levels = null, ahead = new Set(), topped = new Map();
  const st = { cells: 0, capped: 0, seq: 0, ahead: 0, refused: 0 };

  /** Models of cell `c` that stand within reach of the neighbourhood or show from it. */
  function modelsOf(c) {
    const u = c.binst;
    if (!u || !c.allModels || ahead.has(c) || levels?.(c) || /sign/.test(c.sc?.L?.name ?? '') && gap(c, at[0], at[1]) <= NEAR) return c.allModels ?? [];
    const f = new Float32Array(u.buffer, u.byteOffset, u.length), out = new Set();
    for (let i = 0; i < u.length; i += 16) {
      if (u[i + 12] >= c.nModel) continue;
      const far = f[i + 15] > 0 && f[i + 15] < 1e8 ? f[i + 15] : 1e9;
      const d = Math.hypot(f[i + 3] - at[0], f[i + 11] - at[1]);
      // Lighter tiers scale the distances at which bands begin and end.
      const k = K.lod > 0 ? K.lod : 1;
      if (f[i + 14] / Math.max(1, k) <= WIDE + 20 && (d <= NEAR + 20 || d < far / Math.min(1, k) + SLACK)) out.add(c.modelBase + u[i + 12]);
    }
    return [...out];
  }
  /** The levels of each model of `c` wanted now, or null for all. */
  const wanted = (c) => (K.reads && !ahead.has(c) && !levels?.(c) ? K.reads.levels(c) : null);
  /** Counts a load for `o` until it ends. Loads of what was let go meanwhile end unheard. */
  const fly = (o) => {
    const w = { o, gen: o.gen, bgen: o.bgen };
    flyingOf.add(w);
    return () => flyingOf.delete(w);
  };
  const alive = ({ o, gen, bgen }) => (o.levels ? o.refs !== 0 && o.state !== IDLE && o.bgen === bgen : o.state === LIVE && o.gen === gen);
  const whole = (id, some) => {
    const m = H.models[id];
    if (!m) return;
    models.add(id);
    const ks = some?.get(m), had = shown.get(id);
    if (!ks || had === null) shown.set(id, null);
    else shown.set(id, new Set([...(had ?? []), ...ks]));
    if (!K.partial.has(m)) return;
    const want = shown.get(id);
    if (want && [...want].every((k) => m.bgot?.has(k))) return;
    const end = fly(m);
    K.whole(m, () => { end(); H.changed(); }, want);
  };
  const top = (c) => {
    const ids = modelsOf(c), some = wanted(c);
    for (const id of ids) whole(id, some);
    topped.set(c, c.gen ?? 0);
    const end = fly(c);
    K.top(c, ids, () => {
      if (at && c.state === LIVE) for (const id of ids) whole(id, some);
      end(); H.changed();
    });
  };
  const due = (c) => ahead.has(c) || !H.due || H.due(c);
  const fresh = (c) => topped.get(c) !== (c.gen ?? 0);
  const count = () => {
    for (const w of flyingOf) if (!alive(w)) flyingOf.delete(w);
    let n = flyingOf.size, idle = 0;
    for (const c of cells) {
      if (c.state === LOADING) n++;
      else if (c.state === IDLE) { if (due(c)) idle++; }
      else if (c.state === LIVE && fresh(c)) n++;
    }
    return { n, idle };
  };
  const owed = () => { const { n, idle } = count(); return n + (refused ? 0 : idle); };

  /** Cells the planner put off are asked for again. */
  function again() {
    look = 0;
    if (!at || capped) return;
    const { n, idle } = count();
    for (const c of cells) if (c.state === LIVE && fresh(c)) top(c);
    if (idle) {
      H.plan();
      const now = count();
      if (now.n || !now.idle) { tries = 0; refused = false; }
      else if (++tries >= TRIES && !refused) { refused = true; st.refused = now.idle; H.changed(); }
    } else { tries = 0; refused = false; }
    if (n || idle) { look = setTimeout(again, LOOK); look.unref?.(); }
  }
  const watch = () => { if (!look && at && !capped) { look = setTimeout(again, LOOK); look.unref?.(); } };
  const cap = () => {
    if (capped || !at) return;
    const was = owed();
    capped = true; clearTimeout(timer); clearTimeout(look); look = 0;
    if (was) st.capped++;
    H.changed();
  };

  return {
    st,
    get on() { return !!at; },
    /** While the opening set loads: fetches the neighbourhood's bytes behind its own. */
    early(x, z) { if (!at && K.reads) K.reads.foresee(x, z, (levels ??= levelsOf(H.cells)), 1000, K.close?.map); },
    begin(x, z, id, patience = PATIENCE) {
      st.seq = id;
      const now = performance.now();
      if (!until) {
        until = now + patience;
        timer = setTimeout(cap, Math.max(0, patience - 200));
        timer.unref?.();
      }
      if (!at || Math.hypot(x - at[0], z - at[1]) > AGAIN) {
        at = [x, z];
        levels ??= levelsOf(H.cells);
        cells = new Set(); ahead = new Set(); topped = new Map();
        for (const c of H.cells) {
          if (gap(c, x, z) > WIDE) continue;
          cells.add(c);
          const same = levels(c);
          if (same) for (const o of same) if (gap(o, x, z) <= WIDE + SLACK) cells.add(o);
        }
        for (const c of cells) if (levels(c) && H.due && !H.due(c)) ahead.add(c);
        for (const c of K.close?.map.keys() ?? []) { cells.add(c); ahead.delete(c); }
        st.cells = cells.size; st.ahead = ahead.size; st.refused = 0;
        tries = 0; refused = false;
        K.reads?.foresee(x, z, levels, undefined, K.close?.map);
        for (const c of cells) if (c.state === LIVE) top(c);
      }
      H.plan();
      watch();
      H.changed();
    },
    /** The shared allowance of the scenery changed. */
    allow(ms) {
      if (!at || !until || capped) return;
      until = performance.now() + ms;
      clearTimeout(timer);
      timer = setTimeout(cap, Math.max(0, ms - 200));
      timer.unref?.();
    },
    has: (c) => cells.has(c),
    rank: (c) => (cells.has(c) && !ahead.has(c) ? rankOf(c) : -1),
    /** layer -> [resident, due] */
    layers() {
      const out = {};
      for (const c of cells) {
        if (!due(c) && c.state === IDLE) continue;
        const r = (out[c.sc?.L?.name ?? ''] ??= [0, 0]);
        r[1]++;
        if (c.state === LIVE && !fresh(c)) r[0]++;
      }
      return out;
    },
    model: (id) => models.has(id),
    /** Levels of model `id` wanted now, or null for all. */
    some: (id) => shown.get(id) ?? null,
    /** Whether `c` is a fine level of a building wanted before it comes into its own reach. */
    ahead: (c) => ahead.has(c),
    /** Models a cell starting now loads. */
    choose(c) {
      if (!cells.has(c)) return null;
      const ids = modelsOf(c), some = wanted(c);
      for (const id of ids) whole(id, some);
      return ids;
    },
    landed(c) { if (cells.has(c)) top(c); },
    stopped(c) { topped.delete(c); watch(); },
    owed: () => {
      if (capped) return 0;
      const n = owed();
      if (n) watch();
      return n;
    },
    /** Whether `c` is still loading after the wait ran out. */
    capped: (c) => capped && c.state === LOADING && cells.has(c),
    get left() { const { n, idle } = count(); return n + idle; },
    end() {
      clearTimeout(timer); clearTimeout(look); look = 0;
      if (at) { const { n, idle } = count(); st.left = n + idle; st.layers = this.layers(); }
      at = null; cells = new Set(); models = new Set(); topped = new Map(); shown = new Map();
      levels = null;
    },
    /** After the hold, lets go of fine levels the player has left behind. */
    follow(x, z) { for (const c of ahead) if (gap(c, x, z) > WIDE + SLACK) ahead.delete(c); },
  };
}

/** Resolves when `job` does or after `ms`. */
export function capped(job, ms) {
  let t;
  return Promise.race([job, new Promise((ok) => { t = setTimeout(ok, ms); })]).finally(() => clearTimeout(t));
}
