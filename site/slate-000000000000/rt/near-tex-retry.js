// Textures whose read or raise failed are tried again while the player stays near them. Runs in the coordinator worker.
//
// A failed read left its cell waiting for textures, and a failed raise was counted as done, so both stayed that way
// until the player had left. Here the texture shown stays, the wait grows with each try, and the governor decides
// what fits. Cells are not touched.

import * as cover from './mqlod-cover.js';

const LOADING = 1, LIVE = 2, FAILED = 3;
/** Milliseconds before the first retry and the longest wait, retries of one texture, and retries under way at once. */
export const FIRST = 1000, LONGEST = 16000, TRIES = 6, FLYING = 4;
/** Milliseconds a texture has to hold before an earlier failure is forgotten. */
const RECOVERED = 60000;
/** Milliseconds before a retry that had to wait is looked at again. */
const LATER = 250;
/** Milliseconds before a retry that ran out of tries for lack of room may start again, and how often it may. */
export const ROOM_WAIT = 10000, ROUNDS = 3;
/** Milliseconds a retry may hold its place among those under way. */
const PLACE = 15000, BACKED = 5000;
/** What the decode pool answers for a texture that keeps killing its workers. */
const KILLED = 'worker: the job killed its decode workers';

/** Metres from (x, z) to cell `c`. The one distance these retries use: to the walls of a landmark where that is known. */
export const texGap = (c, x, z) => (cover.nearGap ?? cover.gap)(c, x, z);
export const backoff = (n) => Math.min(LONGEST, FIRST * 2 ** n);

/** Textures that two or more levels of one landmark share, so that losing one hides all of those levels. */
export function sharedTex(layers, cells) {
  const out = new Set(), by = new Map();
  let i = 0;
  for (const L of layers) for (const e of L.cells ?? []) {
    if (!(e.len > 0)) continue;
    const c = cells[i++];
    if (!c || !/hero|landmark/.test(L.name ?? '') || e.id === undefined || /shadow/.test(e.tier ?? '')) continue;
    const key = `${L.name}|${String(e.id).replace(/\.[^.]+$/, '')}`;
    let g = by.get(key);
    if (!g) by.set(key, (g = new Map()));
    if (!g.has(e.tier)) g.set(e.tier, new Set());
    for (const t of c.list ?? []) g.get(e.tier).add(t);
  }
  for (const g of by.values()) {
    const seen = new Set();
    for (const l of g.values()) for (const t of l) {
      if (seen.has(t)) out.add(t);
      seen.add(t);
    }
  }
  return out;
}

/**
 * H: { active, models, eye(), gov(), margin(), read(t), reload(t, done), plan(), changed(), waits(), coarse(t), shared(), restore(t), wanted(c) }
 * `read(t)` loads failed `t` again for the users it has. `waits()` is true while nothing should be retried.
 */
export function texRetries(H, clock = () => performance.now()) {
  const st = { failed: 0, raises: 0, lost: 0, retried: 0, recovered: 0, gaveUp: 0, waited: 0, again: 0, waiting: 0, flying: 0, timers: 0, tracked: 0, parked: 0 };
  const due = new Map(), flying = new Map(), past = new WeakMap(), parked = new Map();
  let timer = 0, timerAt = Infinity;

  const report = () => {
    st.waiting = due.size; st.flying = flying.size; st.timers = timer ? 1 : 0;
    st.parked = parked.size; st.tracked = due.size + flying.size + parked.size;
    H.changed();
  };
  const disarm = () => { if (timer) clearTimeout(timer); timer = 0; timerAt = Infinity; };
  const arm = (at) => {
    if (timer && timerAt <= at) return;
    disarm();
    timerAt = at;
    timer = setTimeout(look, Math.max(0, at - clock()));
    timer.unref?.();
  };
  const rearm = () => {
    let at = Infinity;
    for (const d of due.values()) if (!d.away && !d.asked) at = Math.min(at, d.at);
    if (at === Infinity) disarm(); else arm(at);
  };
  const hold = (t, on) => { if (t.mp) t.mp.owed = on; };

  function schedule(t, kind, err) {
    const now = clock(), was = past.get(t), on = was && (was.open || now - was.at < RECOVERED);
    const n = on ? was.n : 0, rounds = on ? was.rounds : 0;
    flying.delete(t);
    due.delete(t);
    parked.delete(t);
    past.set(t, { n, rounds, at: now, open: true, hurried: !!on && was.hurried });
    if (kind !== 'read') hold(t, true);
    const hopeless = err === 'empty range' || t.len === 0 || String(err).startsWith(KILLED);
    if (n >= TRIES || hopeless) {
      st.gaveUp++;
      t.texGaveUp = true;
      if (kind === 'lost' && !hopeless && rounds < ROUNDS) parked.set(t, { at: now + ROOM_WAIT * 2 ** rounds, room: H.room?.() });
      report();
      return;
    }
    due.set(t, { kind, at: now + backoff(n), since: now + backoff(n), gen: t.gen, away: false, asked: false });
    rearm();
    report();
  }

  /** Distance of each texture in `ids` to the player. Textures used only out of reach are left out. */
  function gaps(ids) {
    const [x, z] = H.eye(), margin = H.margin(), out = new Map(), seen = new Set();
    const note = (id, d) => {
      if (!ids.has(id)) return;
      seen.add(id);
      if (Number.isFinite(d) && d < (out.get(id) ?? Infinity)) out.set(id, d);
    };
    for (const c of H.active) {
      if (c.state !== LOADING && c.state !== LIVE) continue;
      const g = texGap(c, x, z), d = g < c.reach + margin || H.wanted?.(c) ? g : Infinity;
      for (const id of c.tex ?? []) note(id, d);
      for (const m of c.models ?? []) for (const id of H.models[m].tex ?? []) note(id, d);
    }
    // Stand-ins of the opening load hold textures of their own.
    for (const id of ids) if (!seen.has(id)) out.set(id, 0);
    return out;
  }

  const stuck = (t, d) => t.refs > 0 && (d.kind === 'read' ? t.state === FAILED && t.gen === d.gen : t.state === LIVE && (d.kind !== 'lost' || !!t.texLost));

  function start(t) {
    const p = past.get(t);
    p.n++; p.at = clock();
    flying.set(t, p.at);
    st.retried++;
  }

  function retryRead(t) {
    start(t);
    t.had = -1;
    if (t.mp) t.mp.busy = false;
    H.read(t);
  }

  function retryRaise(t, d) {
    const G = H.gov();
    hold(t, false);
    if (!G) {
      start(t);
      H.reload(t);
      return false;
    }
    if (H.whole(t)) {
      start(t);
      H.reload(t);
      return false;
    }
    // The governor chooses the class. The try counts once it starts one.
    d.asked = true;
    return true;
  }

  function look() {
    timer = 0; timerAt = Infinity;
    try { run(); } finally { rearm(); report(); }
  }
  function run() {
    const now = clock(), ready = [];
    for (const [t, d] of due) {
      if (!stuck(t, d)) { drop(t, d); continue; }
      if (d.asked && !t.mp.busy) { due.delete(t); hold(t, false); continue; }
      if (!d.asked && d.at <= now) ready.push(t);
    }
    for (const [t, at] of flying) {
      if (t.state === LOADING || t.mp?.busy) continue;
      if (now - at < LATER) continue;
      if (t.state === FAILED) schedule(t, 'read');
      else if (t.texLost) schedule(t, 'lost');
      else flying.delete(t);
    }
    if (ready.length && H.waits()) {
      for (const t of ready) due.get(t).at = now + LATER;
      rearm();
      return;
    }
    let ask = false;
    if (ready.length) {
      const at = gaps(new Set(ready.map((t) => t.id)));
      const [x, z] = H.eye();
      const shared = H.shared?.(), rank = (t) => (due.get(t).kind === 'raise' ? 2 : shared?.has(t.id) ? 0 : 1);
      ready.sort((a, b) => rank(a) - rank(b) || (at.get(a.id) ?? Infinity) - (at.get(b.id) ?? Infinity));
      let open = FLYING;
      for (const at of flying.values()) if (now - at < PLACE) open--;
      for (const d of due.values()) if (d.asked) open--;
      for (const t of ready) {
        const d = due.get(t);
        d.away = !Number.isFinite(at.get(t.id));
        if (d.away) { d.x = x; d.z = z; d.users = t.refs; continue; }
        if (d.kind === 'lost' && t.mp?.busy) H.unqueue?.(t);
        if (t.mp?.busy || (d.kind === 'raise' && H.coarse(t))) {
          if (!d.busy) { d.busy = true; st.waited++; }
          d.at = now + LATER;
          continue;
        }
        if (open <= 0 || (d.kind === 'raise' && H.backed?.() && now - d.since < BACKED)) { d.at = now + LATER; continue; }
        open--;
        if (d.kind === 'read') { due.delete(t); retryRead(t); }
        else if (d.kind === 'lost') { due.delete(t); start(t); H.restore(t); }
        else if (retryRaise(t, d)) ask = true;
        else due.delete(t);
      }
    }
    if (ask) {
      H.gov().texRetry();
      H.plan();
      for (const [t, d] of due) if (d.asked && !t.mp.busy) { d.asked = false; d.at = now + LATER; hold(t, true); }
    }
  }

  /** Lost textures that ran out of tries get another round once the renderer has room again. */
  function roomBack() {
    const now = clock(), room = H.room?.();
    if (!room) return;
    let any = false;
    for (const [t, k] of parked) {
      if (!t.texLost || !t.refs || t.state !== LIVE) { parked.delete(t); any = true; continue; }
      if (now < k.at || !room.ok || !(room.freed > k.room.freed || room.used < k.room.used)) continue;
      parked.delete(t);
      const p = past.get(t);
      p.n = 0; p.rounds++;
      delete t.texGaveUp;
      due.set(t, { kind: 'lost', at: now, gen: t.gen, away: false, asked: false });
      st.again++;
      any = true;
    }
    if (!any) return;
    rearm();
    report();
  }

  /** One retry worked, so the others may too. Each texture is hurried once, so that a run of failures keeps its tries. */
  function hurry(t) {
    const soon = clock() + FIRST;
    for (const [q, d] of due) {
      const p = past.get(q);
      if (q === t || d.kind === 'lost' || d.away || d.asked || d.at <= soon || p.hurried) continue;
      p.hurried = true;
      d.at = soon;
    }
  }

  function drop(t, d) {
    due.delete(t);
    if (d.kind !== 'read') hold(t, false);
  }

  function forget(t) {
    const d = due.get(t);
    if (d) drop(t, d);
    flying.delete(t);
    parked.delete(t);
    hold(t, false);
    past.delete(t);
    delete t.texGaveUp; delete t.texLost;
    if (t.mp) delete t.mp.owed;
    rearm();
    report();
  }

  return {
    stats: st,
    /** The read of `t` failed. */
    failed(t, err) {
      st.failed++;
      if (t.refs > 0) schedule(t, 'read', err);
      else forget(t);
    },
    /** A reload of live `t` failed. `t` still shows what it showed. */
    unraised(t, err) {
      if (t.texLost) {
        if (t.refs > 0) schedule(t, 'lost', err);
        else forget(t);
        return;
      }
      st.raises++;
      H.gov()?.texKept(t);
      if (t.refs > 0) schedule(t, 'raise', err);
      else forget(t);
    },
    /** The renderer holds nothing of live `t`. */
    lost(t) {
      st.lost++;
      t.texLost = true;
      t.had = -1;
      if (t.refs > 0) schedule(t, 'lost');
      else forget(t);
    },
    /** The governor is about to start a reload of `t`. */
    raising(t) {
      const d = due.get(t);
      if (!d?.asked) return false;
      due.delete(t);
      start(t);
      report();
      return true;
    },
    /** The governor chose. What it left as it was is left to it. */
    chose() {
      let any = false;
      for (const [t, d] of due) {
        if (!d.asked || t.mp.busy) continue;
        due.delete(t);
        hold(t, false);
        any = true;
      }
      if (!any) return;
      if (due.size) arm(clock());
      report();
    },
    /** A read or reload of `t` arrived. */
    landed(t) {
      delete t.texLost;
      if (flying.has(t)) hold(t, false);
      if (!flying.delete(t)) {
        const d = due.get(t);
        if (!d && !t.texGaveUp) return;
        if (d) drop(t, d);
        hold(t, false);
        delete t.texGaveUp;
      }
      parked.delete(t);
      const p = past.get(t);
      if (p) { p.open = false; p.at = clock(); }
      st.recovered++;
      hurry(t);
      if (due.size) arm(clock());
      report();
    },
    /** A reload of `t` ended without arriving or failing. */
    ended(t) {
      if (!flying.delete(t)) return;
      const p = past.get(t);
      if (p && p.n > 0) p.n--;
      if (t.refs > 0 && t.state === LIVE) { hold(t, true); due.set(t, { kind: t.texLost ? 'lost' : 'raise', at: clock() + LATER, since: clock() + LATER, gen: t.gen, away: false, asked: false }); }
      else { forget(t); return; }
      rearm();
      report();
    },
    /** Nothing uses `t` any more. */
    gone(t) {
      if (due.has(t) || flying.has(t) || past.has(t) || t.mp?.owed || t.texLost) forget(t);
    },
    /** Retries put off for distance are looked at again once the player has moved. */
    /** The reload of `t` is over. */
    idle(t) {
      const d = due.get(t);
      if (d?.busy && !d.away) { d.busy = false; d.at = clock(); arm(d.at); }
      else if (d?.asked && !t.mp?.busy) { due.delete(t); hold(t, false); arm(clock()); report(); }
    },
    moved() {
      if (parked.size) roomBack();
      if (!due.size) return;
      const [x, z] = H.eye();
      let any = false;
      for (const [t, d] of due) if (d.away && (Math.hypot(x - d.x, z - d.z) >= 8 || t.refs !== d.users)) { d.away = false; any = true; }
      if (any) rearm();
    },
  };
}
