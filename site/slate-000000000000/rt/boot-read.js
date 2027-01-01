// Range reads of the loader's coordinator, from the opening view through play. The host limits requests a minute,
// so reads travel together: those known ahead are planned into long spans, the rest are gathered for a moment,
// and fetched bytes are kept for a while because the fill and later raises ask for the same neighbourhoods.

const K = 1024;
/** Requests in the last minute between which this reader trades bytes and waiting for fewer requests. */
import { afterReads } from './near-land-after-read.js';
const CALM = 100, TIGHT = 300;
import { landmarkCut } from './roam-landmarks.js';

const CACHE = 64 << 20, STORE = 24 << 20, AHEAD = 96 << 20, EARLY = 128 << 20;
/** Over a laid-out scenery part of the cache holds single ranges saved from dropped spans, so that small ones
 * and those fetched ahead outlive the bytes around them. */
const SAVED = 32 << 20, SPANS = 40 << 20;

/** Spans planned ahead. A few megabytes of bridged gaps buy back many requests, and most of what is bridged
 * for the opening view is read by the fill anyway. */
export const HOLD = { gap: 256 * K, most: 8e6, span: 6 << 20 };
export const FILL = { gap: 1024 * K, most: 28e6, span: 3 << 20 };
/** The same over a scenery laid out by need, where gaps hold mostly what the fill reads next. */
export const HOLD_LAID = { gap: 768 * K, most: 8e6, span: 8 << 20, credit: 0.8, early: 12e6, reach: 2 << 20 };
export const FILL_LAID = { gap: 1536 * K, most: 24e6, span: 3 << 20 };
/** After a jump to another place. */
export const JUMP = { gap: 1536 * K, most: 14e6, span: 12 << 20 };

const PHASES = {
  hold: { wait: 40, gap: 128 * K, wide: 256 * K, span: 4 << 20, reads: 6 },
  fill: { wait: 150, gap: 256 * K, wide: 512 * K, span: 3 << 20, reads: 5 },
  play: { wait: 30, slow: 1000, gap: 96 * K, wide: 256 * K, span: 3 << 20, reads: 6 },
};
/** In play over a laid-out scenery. Reads with seconds to spare gather longer, since each batch looks ahead. */
const ROAM = { wait: 60, slow: 2500, gap: 384 * K, wide: 768 * K, most: 1e6, reach: 1 << 20, span: 6 << 20, reads: 6 };

const order = (p, q) => (p.f < q.f ? -1 : p.f > q.f ? 1 : p.off - q.off);

/**
 * Groups ranges into spans. `list`: [{ f, off, len, rank }]. The narrowest gaps are bridged first, each up to
 * `gap` and all together up to `most` bytes.
 * `later`: ranges that will be read after these. Their bytes inside a gap cost only `1 - credit` of their size,
 * and at most `early` of them are taken ahead of time.
 * Entries marked `maybe` join a span beside real reads but never make one of their own.
 */
export function spansOf(list, { gap, most = Infinity, least = 16 * K, span = 6 << 20, later = null, credit = 0.8, early = Infinity, reach = gap }) {
  const a = list.slice().sort(order);
  if (later || a.some((e) => e.maybe)) return spansAhead(a, { gap, most, least, span, later: later ?? [], credit, early, reach });
  let cut = gap;
  if (most < Infinity) {
    const gaps = [];
    let hi = 0;
    for (let i = 0; i < a.length; i++) {
      if (i && a[i].f === a[i - 1].f) { const g = a[i].off - hi; if (g > least && g <= gap) gaps.push(g); hi = Math.max(hi, a[i].off + a[i].len); }
      else hi = a[i].off + a[i].len;
    }
    gaps.sort((p, q) => p - q);
    cut = least;
    let spent = 0;
    for (const g of gaps) { if ((spent += g) > most) break; cut = g; }
  }
  const out = [];
  let s = null;
  for (const e of a) {
    if (!s || s.f !== e.f || e.off - s.hi > cut || (e.off + e.len - s.lo > span && e.off >= s.hi)) out.push((s = { f: e.f, lo: e.off, hi: e.off + e.len, rank: e.rank ?? 0, list: [] }));
    s.hi = Math.max(s.hi, e.off + e.len); s.rank = Math.min(s.rank, e.rank ?? 0); s.list.push(e);
  }
  return out;
}

function spansAhead(a, { gap, most, least, span, later, credit, early, reach }) {
  const L = later.slice().sort(order);
  let li = 0;
  /** Bytes of later ranges inside [lo, hi). Called in ascending order. */
  const inside = (f, lo, hi) => {
    while (li < L.length && (L[li].f < f || (L[li].f === f && L[li].off < lo))) li++;
    let n = 0, end = lo;
    for (; li < L.length && L[li].f === f && L[li].off < hi; li++) {
      const e = L[li], to = Math.min(hi, e.off + e.len);
      if (to > end) { n += to - Math.max(end, e.off); end = to; }
    }
    return n;
  };
  const segs = [];
  let s = null;
  for (const e of a) {
    if (s && s.f === e.f && e.off <= s.hi) { s.hi = Math.max(s.hi, e.off + e.len); s.list.push(e); if (!e.maybe) s.real = true; continue; }
    const n = { f: e.f, lo: e.off, hi: e.off + e.len, list: [e], real: !e.maybe, cost: Infinity, free: 0, join: false };
    if (s && s.f === e.f) {
      const g = e.off - s.hi;
      n.free = L.length && g <= reach ? inside(e.f, s.hi, e.off) : 0;
      n.cost = g - n.free * credit;
    }
    segs.push((s = n));
  }
  let spent = 0, ahead = 0;
  for (const n of segs.filter((q) => q.cost <= gap).sort((p, q) => p.cost - q.cost)) {
    if (n.cost > least && spent + n.cost > most) continue;
    if (n.free && ahead + n.free > early && n.cost + n.free * credit > least) continue;
    spent += n.cost; ahead += n.free; n.join = true;
  }
  const out = [];
  for (let i = 0; i < segs.length;) {
    let j = i + 1;
    while (j < segs.length && segs[j].join) j++;
    let first = i, last = j - 1;
    while (first <= last && !segs[first].real) first++;
    while (last >= first && !segs[last].real) last--;
    if (first <= last) {
      // Guesses at either end come along as far as `reach`.
      const lo = segs[first].lo, hi = segs[last].hi;
      while (first > i && lo - segs[first - 1].lo <= reach) first--;
      while (last < j - 1 && segs[last + 1].hi - hi <= reach) last++;
      let g = null;
      for (let k = first; k <= last; k++) {
        const q = segs[k];
        if (!g || q.hi - g.lo > span) out.push((g = { f: q.f, lo: q.lo, hi: q.hi, rank: Infinity, list: [], real: false }));
        g.hi = q.hi;
        if (q.real) g.real = true;
        for (const e of q.list) { g.list.push(e); if (!e.maybe) g.rank = Math.min(g.rank, e.rank ?? 0); }
      }
    }
    i = j;
  }
  return out.filter((g) => g.real);
}

export async function fetchSpan(url, lo, hi, count) {
  for (let i = 0; ; i++) {
    let pause = 200 * (i + 1);
    try {
      count?.();
      const r = await fetch(url, { headers: { range: `bytes=${lo}-${hi - 1}` }});
      if (r.status === 429) pause = Math.min(10000, Math.max(1000, (+r.headers.get('retry-after') || 0) * 1000) * (i + 1));
      if (!r.ok) { const e = new Error(`${url}: ${r.status}`); e.final = r.status < 500 && r.status !== 429; e.busy = r.status === 429; throw e; }
      const b = await r.arrayBuffer();
      if (r.status === 200) return b.slice(lo, hi);
      if (b.byteLength !== hi - lo) throw new Error(`${url}: short read`);
      return b;
    } catch (e) {
      if (e.final || i >= (e.busy ? 4 : 2)) throw e;
      await new Promise((ok) => setTimeout(ok, pause));
    }
  }
}

/** H: { files, S }. */
export function reader(H, base) {
  const origin = new URL(base).origin + '/';
  const own = (src) => src.len > 0 && !!H.files[src.f]?.startsWith(origin);
  const spans = new Map(); // f -> spans planned, on their way or held
  const pools = [{ set: new Set(), n: 0, most: CACHE }, { set: new Set(), n: 0, most: STORE }];
  let store = -1, unread = 0, reading = 0, phase = 'hold', P = PHASES.hold;
  let queue = [], loose = [], timer = 0, due = Infinity, deferred = null, near = null, busy = () => false;
  const sent = [];
  let tight = false, beside = 0;
  let more = null, linkFrom = 0, linkBytes = 0, roam = false, likely = null, landing = 0;
  const guessed = new Set();
  // Saved ranges by file and offset, and the same in order of age.
  const kept = new Map(), saved = new Set(), small = new Set();
  let savedBytes = 0, worth = null;
  const key = (f, off) => f * 4294967296 + off;
  const piece = (f, off, len) => { const p = kept.get(key(f, off)); return p && p.b.byteLength === len ? p : null; };
  const has = (f, off, len) => !!piece(f, off, len) || !!find(f, off, len);
  const tier = (p) => (p.stay ? small : saved);
  function unsave(p) { kept.delete(p.k); tier(p).delete(p); savedBytes -= p.b.byteLength; }
  function save(s) {
    for (const [off, len, stay] of worth(s.f, s.lo, s.hi, s.read)) {
      const k = key(s.f, off);
      if (kept.has(k)) continue;
      const p = { k, b: s.buf.slice(off - s.lo, off - s.lo + len), stay };
      kept.set(k, p); tier(p).add(p); savedBytes += len;
      if (!s.read?.has(off)) s.used += Math.min(len, s.buf.byteLength - s.used);
    }
    // Larger ranges go first: each small one saves as much.
    for (const set of [saved, small]) for (const p of set) { if (savedBytes <= SAVED) break; unsave(p); }
  }

  const of = (f) => spans.get(f) ?? spans.set(f, []).get(f);
  const find = (f, off, len) => { for (const s of spans.get(f) ?? []) if (off >= s.lo && off + len <= s.hi && !(tight && s.slow && !s.buf)) return s; return null; };
  const make = (f, lo, hi, rank) => { const s = { f, lo, hi, rank, buf: null, wait: [], begun: false, used: 0, owed: 0 }; of(f).push(s); return s; };
  const pool = (s) => pools[(typeof store === 'function' ? store(s.f) : s.f === store) ? 1 : 0];
  function drop(s) {
    const l = of(s.f), i = l.indexOf(s);
    if (i >= 0) l.splice(i, 1);
    s.gone = true;
    const p = pool(s);
    if (p.set.delete(s)) { if (worth && p.most) save(s); p.n -= s.buf.byteLength; unread -= s.owed; H.S.waste += Math.max(0, s.buf.byteLength - s.used); s.buf = null; }
  }
  function give(s, w) {
    if (w.dead) return;
    if (worth) (s.read ??= new Set()).add(w.off);
    s.used += Math.min(w.len, s.buf.byteLength - s.used);
    const o = Math.min(w.len, s.owed); s.owed -= o; unread -= o;
    w.done(s.buf.slice(w.off - s.lo, w.off - s.lo + w.len));
  }
  function land(s, b) {
    const p = pool(s);
    if (phase === 'play' && !s.jump) s.owed = 0;
    s.buf = b; p.set.add(s); p.n += b.byteLength; unread += s.owed;
    const w = s.wait; s.wait = [];
    for (const x of w) give(s, x);
    trim();
  }
  function trim() {
    for (const p of pools) {
      const most = phase === 'play' && !(roam && performance.now() < landing) ? (worth && p.most ? SPANS : p.most) : Math.max(p.most, EARLY);
      if (p.n <= most) continue;
      // What has been used up goes first.
      for (const o of p.set) { if (p.n <= most) break; if (o.owed <= 0 && o.used >= o.buf.byteLength * 0.8) drop(o); }
      for (const o of p.set) { if (p.n <= most) break; if (o.owed <= 0 || (phase === 'play' && !o.jump)) drop(o); }
    }
  }
  function pressure() {
    const now = performance.now();
    while (sent.length && now - sent[0] > 60000) sent.shift();
    return Math.min(1, Math.max(0, (sent.length - CALM) / (TIGHT - CALM)));
  }
  const mix = (a, b) => a + (b - a) * pressure();
  let routing = false;
  /** Sends the landmark reads of `s` alone and queues the rest of it again. */
  function cutOut(s) {
    if (phase === 'hold' || tight || s.jump || !H.landmarkCut?.()) return s;
    const r = landmarkCut(s, s.planned);
    if (!r) return s;
    const owed = s.owed, whole = s.hi - s.lo;
    for (const q of r.rest) {
      const o = make(s.f, q.lo, q.hi, s.rank);
      o.loose = s.loose; o.wait = q.wait; o.owed = (owed * (q.hi - q.lo)) / whole;
      o.planned = s.planned?.filter((w) => w.off >= q.lo && w.off + w.len <= q.hi);
      if (o.loose && !o.wait.length) drop(o); else queue.push(o);
    }
    s.lo = r.cut.lo; s.hi = r.cut.hi; s.wait = r.cut.wait; s.owed = (owed * (s.hi - s.lo)) / whole;
    return s;
  }

  function start(s) {
    s.begun = true;
    if (!reading++) { linkFrom = performance.now(); linkBytes = 0; }
    fetchSpan(H.files[s.f], s.lo, s.hi, () => { H.S.requests++; sent.push(performance.now()); }).then((b) => {
      H.S.fetched += b.byteLength;
      // The planner looks further ahead on a slow link.
      linkBytes += b.byteLength;
      const took = (performance.now() - linkFrom) / 1000;
      if (linkBytes > 1e6 && took > 0.05) { H.S.rate += (Math.min(phase === 'play' ? 12e6 : 200e6, Math.max(1e6, linkBytes / took)) - H.S.rate) * 0.3; linkFrom = performance.now(); linkBytes = 0; }
      land(s, b);
    }, (e) => {
      const w = s.wait; s.wait = []; drop(s);
      for (const x of w) if (!x.dead) x.done(null, e.message);
    }).finally(() => { reading--; pump(); });
  }
  const after = afterReads({ make, start: (s) => start(s), join: (s, w) => join(s, w), spans, on: () => phase !== 'hold' && !tight });
  const joinWhole = join;
  join = (s, w) => {
    if (w.owner?.afterLand && !s.buf) {
      const o = after.leaves(s, w);
      if (!o) return;
      if (o !== s) return join(o, w);
    }
    joinWhole(s, w);
  };
  function pump() {
    after.escape();
    while (reading < P.reads + beside && queue.length) {
      let best = -1, top = Infinity;
      for (let i = 0; i < queue.length; i++) {
        const s = queue[i];
        s.wait = s.wait.filter((w) => !w.dead);
        if (s.jump && performance.now() > landing && !s.wait.some((w) => !w.owner?.ride)) { drop(s); queue.splice(i--, 1); for (const w of s.wait) w.done(null); continue; }
        if (tight && !s.jump && !s.wait.some((w) => !w.owner?.ride && (w.owner?.prio ?? 0) < -21)) continue;
        if (!s.wait.length && ((unread > AHEAD && !(s.jump && unread < EARLY)) || s.loose)) { if (s.loose) { drop(s); queue.splice(i--, 1); } continue; }
        let r = s.rank;
        for (const w of s.wait) r = Math.min(r, -1e6 + (w.owner?.prio ?? 0));
        if (r < top) { top = r; best = i; }
      }
      if (best < 0) return;
      if (phase === 'play' && top > -1e6 + 2.5 && !queue[best].jump && busy()) { setTimeout(pump, 100); return; }
      start(queue.splice(best, 1)[0]);
    }
  }

  function later(ms) { const at = performance.now() + ms; if (at < due) { clearTimeout(timer); due = at; timer = setTimeout(send, ms); } }
  /** Seconds of slack. The governor sends every raise as urgent; one that is not late yet can wait a moment. */
  const slack = (w) => (roam && phase === 'play' && w.owner?.type === 'tex' && w.owner.state === 2 && w.owner.mp && !w.owner.mp.late ? 3.3 : w.owner?.prio ?? 0);
  function gather(w) {
    loose.push(w);
    const p = slack(w);
    // `p` is roughly the seconds before the read is needed.
    later(P.slow && p > 2.5 ? (roam ? Math.min(P.slow, Math.max(400, (p - 2.5) * 1000)) : P.slow) : P.wait);
  }
  const startWhole = start;
  start = (s) => startWhole(cutOut(s));
  function send() {
    timer = 0; due = Infinity;
    const list = [];
    for (const w of loose) {
      if (w.dead) continue;
      const s = find(w.f, w.off, w.len);
      if (s) join(s, w); else if (piece(w.f, w.off, w.len)) route(w); else list.push(w);
    }
    loose = [];
    const have = new Set(list.map((w) => `${w.f}:${w.off}`));
    if (more && list.length && phase !== 'hold' && !tight) {
      // Reads certain to follow soon join this batch.
      for (const { src, owner } of more()) {
        const k = `${src.f}:${src.off}`;
        if (have.has(k) || guessed.has(k) || !own(src) || has(src.f, src.off, src.len)) continue;
        have.add(k);
        if (!roam) guessed.add(k);
        list.push({ f: src.f, off: src.off, len: src.len, owner, done() {}, dead: false, guess: true, maybe: roam && phase === 'play' });
      }
    }
    if (likely && list.length && phase === 'play' && !tight) {
      for (const src of likely()) {
        const k = `${src.f}:${src.off}`;
        if (have.has(k) || !own(src) || has(src.f, src.off, src.len)) continue;
        have.add(k);
        list.push({ f: src.f, off: src.off, len: src.len, done() {}, dead: false, guess: true, maybe: true });
      }
    }
    const gap = tight ? 256 * K : mix(P.gap, P.wide);
    for (const g of spansOf(list, { gap, span: tight ? 2 << 20 : P.span, ...(P.most && !tight && { most: (P.most + list.reduce((n, w) => n + (w.maybe ? 0 : w.len), 0) * 0.1) * (1 + pressure()), reach: P.reach }) })) {
      let lo = g.lo, hi = g.hi;
      if (near && phase === 'play' && !tight) [lo, hi] = near(g.f, lo, hi, pressure(), (off, len) => !!find(g.f, off, len));
      const s = make(g.f, lo, hi, 0);
      s.loose = true; s.wait = g.list.filter((w) => !w.guess);
      if (!s.wait.length) s.loose = false;
      queue.push(s);
    }
    pump();
  }
  function join(s, w) {
    if (s.buf) {
      const p = pool(s); p.set.delete(s); p.set.add(s);
      queueMicrotask(() => { if (s.buf) give(s, w); else if (!w.dead) gather(w); });
    } else { s.wait.push(w); if (!s.begun && !routing) pump(); }
  }

  return {
    phase(p) {
      phase = p; P = p === 'play' && roam ? ROAM : PHASES[p];
      if (p === 'off') { P = PHASES.play; phase = 'play'; for (const q of pools) q.most = 0; p = 'play'; }
      if (p === 'play') {
        queue = queue.filter((s) => s.wait.length || (drop(s), false));
        for (const q of pools) for (const s of q.set) s.owed = 0;
        unread = 0; trim();
      }
      pump();
    },
    /** While on, reads bridge short gaps only and those nobody waits for hold back. */
    tight(on) { if (tight && !on) { tight = false; pump(); } tight = on; if (!on) beside = 0; },
    /** Sends reads held back for a landing that have become urgent since. */
    wake() { if (tight && queue.length) pump(); },
    /** Lets go of long spans not begun, so that a landing reads only what it needs. */
    narrow() {
      const moved = [];
      for (const s of queue) if (s.fresh && performance.now() - s.fresh > 5000) s.fresh = 0;
      beside = Math.min(reading, 3);
      queue = queue.filter((s) => {
        if (s.begun || s.loose || (s.jump && (s.fresh || s.wait.some((w) => !w.dead && (w.owner?.prio ?? 0) < -21)))) return true;
        drop(s);
        for (const w of s.wait) if (!w.dead) moved.push(w);
        return false;
      });
      for (const l of spans.values()) for (const s of l.slice()) {
        if (!s.begun || s.buf || s.jump || s.hi - s.lo < 1e6) continue;
        s.slow = true;
        s.wait = s.wait.filter((w) => w.dead || (w.owner?.prio ?? 0) >= -21 || (moved.push(w), false));
      }
      for (const w of moved) gather(w);
      pump();
    },
    /** Sends waiting reads now if one of them has become urgent. */
    hurry() { if (timer && due - performance.now() > P.wait && loose.some((w) => !w.dead && slack(w) <= 2.5)) later(0); },
    /** f() lists ranges likely to be read in the next seconds. Turns on the wider gathering of a laid-out scenery.
     *  keep(f, lo, hi, read) lists [off, len, stay], the ranges of a dropped span worth holding on to. */
    foresee(f, keep) { likely = f; roam = true; worth = keep ?? null; },
    /** Lets the reads hurried after a landing leave long reads. */
    escape: () => after.escape(),
    /** f() lists [{ src, owner }] that will be read shortly. */
    expectSoon(f) { more = f; },
    /** near(f, lo, hi, pressure, has) widens a span read in play. */
    widen(f) { near = f; },
    /** While f() holds, reads that can wait do. */
    hold(f) { busy = f; },
    /** The file of small copies, kept apart. */
    store(f) { store = f; },
    count(n) { for (let i = 0; i < n; i++) sent.push(performance.now()); },
    /** A span another worker is fetching. */
    expect(f, lo, hi) { const s = make(f, lo, hi, 0); s.begun = true; return s; },
    arrive(s, b) { if (!s.gone) land(s, b); },
    forget(s) { if (s.gone || s.buf) return; const w = s.wait; s.wait = []; drop(s); for (const x of w) if (!x.dead) gather(x); },
    defer() { deferred = []; },
    resume() { const was = deferred; deferred = null; if (was) for (const w of was) if (!w.dead) route(w); },
    waits: (src) => !!deferred?.some((w) => w.f === src.f && w.off === src.off && w.len === src.len),
    /** list: [{ src, rank }]. Fetches them in the background, lowest rank first. */
    plan(list, o, jump = false) {
      const was = (deferred ?? []).concat(jump ? loose.filter((w) => !w.dead) : []);
      if (jump) {
        loose = []; landing = performance.now() + 15000;
        setTimeout(() => { if (performance.now() < landing - 50) return; for (const s of pools[0].set) s.owed = 0; unread = 0; trim(); pump(); }, 15100);
      }
      deferred = null;
      const seen = new Map();
      const add = (src, rank) => {
        if (!own(src) || has(src.f, src.off, src.len)) return;
        const k = `${src.f}:${src.off}:${src.len}`, had = seen.get(k);
        if (had) had.rank = Math.min(had.rank, rank); else seen.set(k, { f: src.f, off: src.off, len: src.len, rank });
      };
      for (const e of list) add(e.src, e.rank);
      for (const w of was) add(w, -1e5);
      for (const g of spansOf([...seen.values()], o)) {
        const s = make(g.f, g.lo, g.hi, g.rank);
        s.jump = jump; s.fresh = jump && tight ? performance.now() : 0;
        s.owed = g.list.reduce((n, e) => n + e.len, 0);
        s.planned = g.list;
        queue.push(s);
      }
      routing = !!H.landmarkCut?.() && phase !== 'hold';
      for (const w of was) route(w);
      if (routing && loose.length) loose = loose.filter((w) => { const s = !w.dead && find(w.f, w.off, w.len); if (s) join(s, w); return !s; });
      routing = false;
      pump();
    },
    /** A handle, or null when the read stays with the loader. */
    take(src, owner, done) {
      if (!own(src)) return null;
      const w = { f: src.f, off: src.off, len: src.len, owner, done, dead: false };
      H.S.ranges++;
      if (guessed.size) guessed.delete(`${src.f}:${src.off}`);
      if (deferred && !has(src.f, src.off, src.len)) deferred.push(w); else route(w);
      return w;
    },
  };

  function route(w) {
    const p = kept.size ? piece(w.f, w.off, w.len) : null;
    if (p) {
      if (p.stay) { small.delete(p); small.add(p); } else unsave(p);
      const b = p.stay ? p.b.slice(0) : p.b;
      queueMicrotask(() => { if (!w.dead) w.done(b); });
      return;
    }
    const s = find(w.f, w.off, w.len);
    if (s) { join(s, w); s.onWant?.(); return; }
    gather(w);
  }
}
