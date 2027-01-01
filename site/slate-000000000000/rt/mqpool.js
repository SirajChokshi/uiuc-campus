// Keeps the roaming texture arrays (roam-pool.js) from refusing textures while memory is left.
//
// Where the pool would refuse, `rescue` makes room: it grows an array of that size, joins two arrays of one size to
// free a binding, or gives back idle layers of other sizes. Each such step copies a bounded amount at once.
//
// Devices that grant few bindings also keep their arrays few. There, `tend` makes room ahead of need: before a size
// fills up, one of its arrays moves into a larger one over several frames, through the one binding kept for that.
// Near the memory budget, extensions come smaller there and idle layers go back a few megabytes a frame.
// Devices with ample bindings are left alone until a texture would be refused.

/** Bindings below which arrays are kept few. */
const FEW = 20;
/** Bytes copied at once by a rescue, and by one that has no other way; milliseconds before trying again in vain. */
const QUICK = 64e6, MOST = 128e6, AGAIN = 250;
/** The same while a place loads behind a cover: milliseconds without a frame, or after the planner announced one. */
const COVERED = 256e6, STILL = 1500, SETTLE = 3000;
/** Growth of an array, as a share of it and at most in bytes. */
const GROW = 0.3, STEP = 64e6;
/** Bytes moved per frame while growing ahead, and the share of a size's layers left free below which that starts. */
const SLICE = 8e6, LOW = 0.15;
/** Share of the budget by which both arrays of such a move may exceed it for the moment. */
const OVER = 0.08;
/** Bytes of the smaller array a large size opens with. */
const TAIL = 24e6;

/** Share of the budget from which memory counts as tight, and bytes of an extension then. */
const TIGHT = 0.88, SNUG = 20e6;
/** Near the budget: idle bytes worth giving back, bytes kept free per size, bytes copied per byte freed, and
 * milliseconds between two such moves. */
const WORTH = 12e6, HEAD = 8e6, RATIO = 1, PAUSE = 2000;
/** In a crowded pool in play: most bytes one array gives up or takes on at once for want of memory, and how many
 * bytes a step must free or add for each byte it copies. Without this, sizes near the budget trade layers back and forth. */
const CALM = 48e6, YIELD = 0.25;

/** Whether a pool of `n` bindings should keep few arrays per size. */
export const crowded = (n) => n < FEW;

const chainBytes = (f, e) => { let n = 0; for (; e >= 1; e >>= 1) n += f.startsWith('bc') ? Math.max(1, e >> 2) ** 2 * 16 : e * e * 4; return n; };

/**
 * P: the pool's { own, budget, info, add, resize, moveOut, drop, copy(e, c, s, from, fl, to, tl), claim, put, cancel(a) }.
 */
export function keeper(T, P) {
  const { own, budget, info } = P;
  const few = crowded(T.n), failed = new Map();
  let job = null, drawn = -1e9; // job: { from, to }, `from` moves into the larger `to`
  let mixed = -1e9;
  const covered = () => { const t = performance.now(); return t - drawn > STILL || t - mixed < SETTLE; };
  const live = () => T.arrays.filter(Boolean);
  const kin = (edge, f) => live().filter((a) => a.edge === edge && a.f === f);
  const freeAt = () => T.arrays.indexOf(null);
  const room = () => budget - T.bytes;
  const held = (a) => a.live * a.per, idle = (a) => (a.n - a.live) * a.per;
  const movable = (a) => (own.get(a)?.size ?? 0) === a.live;
  const step = (a) => Math.max(1, Math.min(Math.ceil(STEP / a.per), Math.max(Math.ceil(a.n * GROW), Math.ceil((a.f === T.main ? 16e6 : 4e6) / a.per))));
  const empty = () => { for (const a of live()) if (!a.live && a !== job?.to) { P.drop(a); info.freed++; } };

  /** Moves up to `bytes` of `a` into `b`. */
  function pour(a, b, bytes = Infinity) {
    const e = T.encoder();
    let moved = 0;
    for (const [l, [c, slot]] of own.get(a) ?? []) {
      if (moved >= bytes || b.live >= b.n) break;
      const s = c.map[slot], at = P.put(b).l;
      P.copy(e, c, s, a, l, b.tex, at);
      own.get(a).delete(l); a.free.push(l); a.live--; T.usedBytes -= a.per;
      s.a = b.id; s.l = at; P.claim(c, slot);
      T.mark(c, slot, s, s.lo, s.hi);
      moved += a.per;
    }
    T.submit();
    info.movedMB = Math.round((info.movedMB + moved / 1e6) * 10) / 10;
    if (!a.live) { P.drop(a); info.packed++; return true; }
    return false;
  }
  const stop = () => { job = null; };
  const here = (a) => T.arrays[a.id] === a;
  const valid = (j) => here(j.from) && (j.into ? j.into.reduce((n, a) => n + (here(a) ? a.n - a.live : 0), 0) >= j.from.live : here(j.to) && j.to.n - j.to.live >= j.from.live);
  function work(bytes) {
    const j = job;
    if (!j.into) return pour(j.from, j.to, bytes);
    for (const b of j.into) {
      if (!here(b) || b.live >= b.n) continue;
      const was = held(j.from);
      if (pour(j.from, b, bytes)) return true;
      if ((bytes -= was - held(j.from)) <= 0) break;
    }
    return false;
  }
  const finish = () => { if (!job) return; const j = job; stop(); if (!j.into && valid(j)) pour(j.from, j.to); };

  /** Bindings left over once every size has one and one stays for growing ahead. */
  function spare(edge) {
    let n = -1;
    for (const a of T.arrays) if (!a) n++;
    for (const c of T.cls) if (c.home !== edge && !T.arrays.some((a) => a && a.edge === c.home && a.f === T.main)) n--;
    return n;
  }

  /** Whether adding `more` layers to `a` at once is not worth the copy. */
  const meagre = (a, more) => few && !covered() && held(a) > 16e6 && more * a.per < held(a) * YIELD;

  /** In a crowded pool, the array to take a layer of (edge, f) from in place of opening another, or null. */
  function instead(edge, f, want) {
    if (!few) return null;
    const back = giveBack(edge, f);
    if (back) return back;
    if (job?.from.edge === edge && job.from.f === f) {
      const { from, to } = job;
      if (to.n - to.live > from.live) return to;
      // The rest moves now only if that is cheap; otherwise it goes on over the next frames.
      if (held(from) > CALM && !covered()) return null;
      finish();
    }
    const list = kin(edge, f);
    if (!list.length) return null;
    const per = list[0].per, main = f === T.main, cap = T.capOf(edge, f);
    let a = null;
    for (const x of list) if (x.n < cap && movable(x) && (!a || x.live < a.live)) a = x;
    if (!a) return null;
    const left = spare(edge);
    if (main ? left > 0 && list.length < 2 : left > 0 && held(a) > 16e6) return null;
    if (held(a) > (covered() ? COVERED : QUICK)) {
      // Too large to copy at once. Only a size with nowhere smaller to go borrows the kept binding.
      if (freeAt() < 0 || !main || edge !== T.cls[0].home) return null;
      const n = Math.min(cap, Math.floor(room() / per), Math.ceil(16e6 / per));
      return n >= 1 ? P.add(freeAt(), edge, f, n) : null;
    }
    const more = Math.min(cap - a.n, Math.floor(room() / per), Math.max(step(a), Math.min(want, Math.ceil(STEP / per))));
    if (more < 1 || (edge !== T.cls[0].home && main && meagre(a, more))) return null;
    P.cancel(a); P.resize(a, a.n + more);
    return a;
  }

  /** The cheapest pair of arrays of one size that fit into one. */
  function pair(edge, f, more, only, most) {
    let pick = null;
    const seen = new Set();
    for (const x of live()) {
      const k = x.edge + x.f, mine = x.edge === edge && x.f === f;
      if (seen.has(k) || (only && !mine)) continue;
      seen.add(k);
      const [a, b] = kin(x.edge, x.f).filter(movable).sort((p, q) => p.live - q.live);
      if (!b) continue;
      const need = a.live + b.live + (mine ? more : 0);
      if (need > T.capOf(x.edge, x.f) || (need - a.n - b.n) * x.per > room()) continue;
      const cost = held(a) + (need > b.n ? held(b) : 0);
      if (cost <= most && (!pick || cost < pick.cost)) pick = { a, b, need, cost };
    }
    return pick;
  }
  function join({ a, b, need }) {
    P.cancel(a); P.cancel(b);
    if (need > b.n) P.resize(b, need);
    pour(a, b);
    return b;
  }

  /** Gives back idle layers of other sizes until `bytes` are free. */
  function squeeze(bytes, edge, f, most) {
    const calm = few && most <= QUICK && !covered();
    if (room() >= bytes) return true;
    empty();
    const L = live().filter((a) => (a.edge !== edge || a.f !== f) && a.n > a.live && movable(a)).sort((a, b) => idle(b) / (held(b) + 4e6) - idle(a) / (held(a) + 4e6));
    let spent = 0;
    for (const a of L) {
      if (room() >= bytes) break;
      const cost = held(a);
      if (T.arrays[a.id] !== a || spent + cost > most) continue;
      if (calm && (cost > CALM || idle(a) < cost * YIELD)) continue;
      if (kin(a.edge, a.f).reduce((n, x) => n + (x === a ? 0 : x.n - x.live), 0) >= a.live) { P.cancel(a); P.moveOut(a, Infinity); }
      else if (idle(a) >= Math.min(bytes, 2e6)) { P.cancel(a); P.resize(a, a.live); }
      else continue;
      spent += cost;
    }
    return room() >= bytes;
  }

  function find(edge, f, per, most) {
    const cap = T.capOf(edge, f);
    empty();
    if (room() < per && !squeeze(per, edge, f, most)) return null;
    const fits = (n) => Math.max(0, Math.min(n, Math.floor(room() / per)));
    const a = kin(edge, f).filter((x) => x.n < cap && movable(x)).sort((x, y) => x.live - y.live)[0];
    if (a && held(a) <= most) {
      if (most <= QUICK && edge !== T.cls[0].home && meagre(a, fits(step(a)))) return null;
      P.cancel(a); P.resize(a, Math.min(cap, a.n + fits(step(a)))); return a;
    }
    const n = Math.max(1, fits(Math.ceil(12e6 / per)));
    if (few && a && freeAt() >= 0 && most < COVERED && edge !== T.cls[0].home) return null;
    if (freeAt() < 0) {
      const p = pair(edge, f, n, true, most);
      if (p) return join(p);
      const q = pair(edge, f, 0, false, most);
      if (!q) return null;
      join(q);
    }
    return fits(n) >= 1 ? P.add(freeAt(), edge, f, Math.min(cap, fits(n))) : null;
  }

  /** An array of (edge, f) with a free layer where the pool found none, or null. */
  function rescue(edge, f) {
    const k = edge + f, now = performance.now(), per = chainBytes(f, edge);
    if (now - (failed.get(k) ?? -1e9) < AGAIN) return null;
    finish();
    const had = kin(edge, f).find((a) => a.live < a.n);
    if (had) return had;
    // Losing a texture of the smallest size is worse than a longer copy; others can wait in a smaller size.
    const last = edge === T.cls[0].home;
    const a = find(edge, f, per, QUICK) ?? (last && !covered() ? find(edge, f, per, MOST) : null) ?? (covered() || (last && few) ? find(edge, f, per, COVERED) : null);
    if (a) { info.rescued = (info.rescued ?? 0) + 1; failed.delete(k); } else failed.set(k, now);
    return a;
  }

  /** Starts moving an array of a size about to fill into a larger one. */
  function ahead() {
    empty();
    if (spare(-1) < 0) {
      // The kept binding was taken: join two arrays to have it back.
      // Only cheaply, and with room to spare, so that the binding is not taken again at once.
      const p = pair(-1, '', 0, false, MOST);
      if (!p) return;
      if (p.need > p.b.n) {
        const more = Math.min(T.capOf(p.b.edge, p.b.f) - p.need, Math.max(0, Math.floor(room() / p.b.per) - Math.max(0, p.need - p.a.n - p.b.n)), step(p.b));
        if (held(p.b) > CALM || (held(p.b) > 16e6 && more * p.b.per < held(p.b) * YIELD)) return;
        p.need += more;
      }
      P.cancel(p.a); P.cancel(p.b);
      if (p.need > p.b.n) P.resize(p.b, p.need);
      job = { from: p.a, to: p.b };
      return;
    }
    let pick = null, low = Infinity;
    for (const c of T.cls) {
      const L = kin(c.home, T.main);
      if (!L.length) continue;
      const n = L.reduce((s, a) => s + a.n, 0), left = L.reduce((s, a) => s + a.n - a.live, 0), per = L[0].per;
      const share = left / n;
      if ((share >= LOW && left * per > 12e6) || left * per > 40e6 || share >= low) continue;
      const cap = T.capOf(c.home, T.main);
      const a = L.filter((x) => x.n < cap && x.live && movable(x)).sort((x, y) => x.live - y.live)[0];
      // While another array may be opened, or this one is cheap to grow at once, nothing is needed ahead.
      if (!a || spare(c.home) > 0 || held(a) <= QUICK / 2) continue;
      const more = Math.min(cap - a.n, Math.floor(room() / per), Math.max(step(a), Math.min(Math.ceil(n * 0.2), Math.ceil((STEP * 1.5) / per))));
      if (more < Math.max(1, Math.ceil(6e6 / per)) || T.bytes + (a.n + more) * per > budget * (1 + OVER)) continue;
      pick = [a, a.n + more]; low = share;
    }
    if (!pick) return;
    const [from, n] = pick;
    P.cancel(from);
    job = { from, to: P.add(freeAt(), from.edge, from.f, n) };
    info.ahead = (info.ahead ?? 0) + 1;
  }

  let eased = -1e9;
  const tight = () => few && T.bytes > budget * TIGHT;
  /** An array being emptied for its idle layers serves again when its size needs room. */
  function giveBack(edge, f) {
    const a = job?.into && job.from.edge === edge && job.from.f === f ? job.from : null;
    if (!a) return null;
    stop();
    return a.live < a.n ? a : null;
  }
  /** Near the budget, gives back idle layers of the array where that costs least. */
  function ease() {
    if (!tight()) return;
    empty();
    if (performance.now() - eased < PAUSE) return;
    let pick = null, best = 0;
    const groups = new Map();
    for (const a of live()) { const k = a.edge + a.f; (groups.get(k) ?? groups.set(k, []).get(k)).push(a); }
    for (const L of groups.values()) {
      const per = L[0].per, extra = L.reduce((n, a) => n + a.n - a.live, 0) - Math.max(1, Math.round(HEAD / per));
      if (extra * per < WORTH) continue;
      for (const a of L) {
        if (!a.live || !movable(a)) continue;
        const gain = Math.min(extra, a.n), n = a.n - gain;
        if (gain * per < WORTH || a.live > gain * RATIO) continue;
        if (n > 0 && (freeAt() < 0 || (few && spare(-1) <= 0) || T.bytes + n * per > budget)) continue;
        const score = (gain * per) / (held(a) + 8e6);
        if (score > best) { best = score; pick = { a, L, n }; }
      }
    }
    if (!pick) return;
    const { a, L, n } = pick, rest = L.filter((x) => x !== a).sort((x, y) => y.n - x.n);
    P.cancel(a);
    const to = n > 0 ? P.add(freeAt(), a.edge, a.f, n) : null;
    job = { from: a, to, into: to ? [...rest, to] : rest };
    info.eased = (info.eased ?? 0) + 1; eased = performance.now();
  }

  return {
    few, rescue, instead, giveBack,
    /** Layers of an extension of `want` layers: fewer near the budget. */
    snug: (want, per) => (tight() ? Math.min(want, Math.max(2, Math.floor(SNUG / per))) : want),
    /** Whether a crowded pool should open no further array of (edge, f) now. */
    closed(edge, f) {
      if (!few) return false;
      const L = kin(edge, f);
      return L.some((a) => a.n < T.capOf(edge, f)) && (spare(edge) <= 0 || (f === T.main && L.length >= 2));
    },
    /** Of `left` layers expected for a size with `had` arrays: [layers of the next, layers after it]. */
    part(edge, f, per, left, had, full) {
      const cap = T.capOf(edge, f), tail = Math.max(2, Math.floor(TAIL / per));
      // A large lasting part and a small one that is cheap to grow.
      if (!had && left > tail * 3 && spare(edge) > 1) { const n = Math.min(cap, left - tail); return [n, left - n]; }
      const n = Math.min(cap, Math.max(left, Math.min(full, 8)));
      return [n, Math.max(0, left - n)];
    },
    /** A settle has begun. */
    settling() { mixed = performance.now(); },
    /** Once a frame; `look` now and then. */
    tend(look) {
      drawn = performance.now();
      if (job && !valid(job)) stop();
      if (!job && look) { if (few) ahead(); if (!job) ease(); }
      if (job && work(job.into ? SLICE / 2 : SLICE)) stop();
    },
    /** Whether `a` is being emptied. */
    leaving: (a) => job?.from === a,
    /** Ends what is under way with `a`, or with any array. A move to a larger array survives a shortage elsewhere. */
    release(a) { if (job && (a ? job.from === a || job.to === a : job.into || !few)) stop(); },
    /** Whether `a` takes part in a move under way. */
    holds: (a) => !!job && (job.from === a || job.to === a),
    /** Whether shrinking `a` at once is affordable in a crowded pool. */
    affords: (a) => !few || covered() || (held(a) <= CALM && idle(a) >= held(a) * YIELD),
  };
}
