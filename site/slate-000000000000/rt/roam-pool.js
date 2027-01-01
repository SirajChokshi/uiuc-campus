// Texture arrays for roaming. The first array of each class fits the opening view and small extensions follow;
// all of them together stay inside the budget. Empty arrays go back after a while and sparse ones are drained
// a little each frame.

import { chunkFor, chunkLayers } from './roam-plan.js';
import { keeper } from './mqpool.js';

/** Spare bindings. */
const KEEP = 1;

const chainBytes = (f, e) => { let n = 0; for (; e >= 1; e >>= 1) n += f.startsWith('bc') ? Math.max(1, e >> 2) ** 2 * 16 : e * e * 4; return n; };

/** Bytes moved per frame while draining a sparse array, frames between looks, and milliseconds an empty array waits. */
const DRAIN = 3e6, LOOK = 30, LINGER = 5000;

function copyLevels(e, c, s, from, fl, to, tl) {
  const b = from.f.startsWith('bc') ? 4 : 1, sh = Math.log2(from.edge / c.edge);
  for (let k = s.lo; k <= s.hi; k++) {
    const w = Math.ceil(Math.max(1, c.edge >> k) / b) * b;
    e.copyTextureToTexture({ texture: from.tex, mipLevel: k + sh, origin: [0, 0, fl] }, { texture: to, mipLevel: k + sh, origin: [0, 0, tl] }, [w, w]);
  }
}

export function roamPool(T, budget, most = budget) {
  // Enough arrays to follow a shifting mix, few enough for the bindings.
  const chunk = chunkFor(most, T.n);
  const info = { chunkMB: Math.round(chunk / 1e6), made: 0, packed: 0, freed: 0, spilled: 0, refused: 0, peakMB: 0, movedMB: 0 };
  T.need = new Map(); T.extra = 0;
  for (const c of T.cls) c.used = true;
  const own = new Map(); // array -> Map(layer -> [class, slot])
  let tick = 0, frame = 0, drain = null, mix = null, packedAt = -1e9, trimmed = -1e9, first = Infinity;
  const claim = (c, l) => { const s = c.map[l]; if (!s || s.a < 0) return; const a = T.arrays[s.a]; (own.get(a) ?? own.set(a, new Map()).get(a)).set(s.l, [c, l]); };
  const store = T.store.bind(T), flush = T.flush.bind(T);
  T.store = (ci, l, data) => { const ok = store(ci, l, data); if (ok) claim(T.cls[ci], l); return ok; };

  const freeAt = () => T.arrays.indexOf(null);
  const kinOf = (a) => T.arrays.filter((x) => x && x !== a && x.edge === a.edge && x.f === a.f);
  const roomIn = (list) => list.reduce((n, x) => n + x.n - x.live, 0);
  const drop = (a) => { K.release(a); T.release(a); own.delete(a); if (drain === a) drain = null; };
  const put = (a) => {
    const l = a.free.length ? a.free.pop() : a.next++;
    a.live++; T.usedBytes += a.per; a.used = ++tick;
    return { a, l };
  };
  // The largest and fullest array first, so that small sparse ones empty.
  const best = (edge, f, not) => { let b = null; for (const a of T.arrays) if (a && a !== not && a !== drain && !K.leaving(a) && a.edge === edge && a.f === f && a.live < a.n && (!b || a.n > b.n || (a.n === b.n && a.live > b.live))) b = a; return b; };

  /** Moves up to `bytes` of a's textures into its kin. */
  const moveOut = (a, bytes) => {
    const e = T.encoder();
    let moved = 0;
    for (const [l, [c, slot]] of own.get(a) ?? []) {
      if (moved >= bytes) break;
      const x = best(a.edge, a.f, a);
      if (!x) break;
      const s = c.map[slot], at = put(x).l;
      copyLevels(e, c, s, a, l, x.tex, at);
      own.get(a).delete(l); a.free.push(l); a.live--; T.usedBytes -= a.per;
      s.a = x.id; s.l = at; claim(c, slot);
      T.mark(c, slot, s, s.lo, s.hi);
      moved += a.per;
    }
    T.submit();
    info.movedMB = Math.round((info.movedMB + moved / 1e6) * 10) / 10;
    if (!a.live) { drop(a); info.packed++; return true; }
    return false;
  };
  /** Rebuilds an array with `n` layers. */
  const resize = (a, n) => {
    K.release(a);
    const tex = T.make(a.edge, a.f, n), e = T.encoder(), map = new Map();
    let i = 0;
    for (const [l, [c, slot]] of own.get(a) ?? []) {
      const s = c.map[slot];
      copyLevels(e, c, s, a, l, tex, i);
      s.l = i; map.set(i++, [c, slot]);
      T.mark(c, slot, s, s.lo, s.hi);
    }
    T.submit();
    a.tex.destroy(); a.tex = tex; a.view = tex.createView({ dimension: '2d-array' });
    T.bytes += (n - a.n) * a.per; a.n = a.cap = n; a.next = i; a.free = []; own.set(a, map); T.version++;
    info.movedMB = Math.round((info.movedMB + (i * a.per) / 1e6) * 10) / 10;
    info.peakMB = Math.max(info.peakMB, Math.round(T.bytes / 1e6));
    info.packed++;
  };

  T.flush = () => {
    flush();
    if (drain && (T.arrays[drain.id] !== drain || roomIn(kinOf(drain)) < drain.live)) drain = null;
    if (++frame % LOOK === 0) {
      const now = performance.now();
      for (const a of T.arrays) if (a && !a.live && now - (a.emptied ?? 0) > LINGER) { drop(a); info.freed++; }
      // The sparsest array whose kin have room to spare.
      if (!drain) for (const a of T.arrays) if (a && a.live && a.live < a.n * 0.6 && roomIn(kinOf(a)) >= a.live + Math.max(1, a.n >> 3) && (!drain || a.live * a.per < drain.live * drain.per)) drain = a;
      // Failing that, the emptiest array moves into a smaller one.
      if (!drain && now - trimmed > 2 * LINGER && T.bytes < budget * 0.9 && T.bytes - T.usedBytes > Math.max(48e6, T.usedBytes * 0.15) && T.arrays.filter((a) => !a).length > 3) {
        let pick = null;
        for (const a of T.arrays) if (a && a.live && a.live < a.n * 0.6 && (a.n - a.live) * a.per >= 20e6 && (!pick || (a.n - a.live) * a.per > (pick.n - pick.live) * pick.per)) pick = a;
        const n = pick && pick.live - roomIn(kinOf(pick)) + Math.max(1, Math.ceil(pick.live * 0.1));
        if (pick && n >= 1 && T.bytes + n * pick.per <= budget) { add(freeAt(), pick.edge, pick.f, n); drain = pick; trimmed = now; }
      }
    }
    if (drain && K.leaving(drain)) drain = null;
    if (drain) moveOut(drain, DRAIN);
    K.tend(frame % LOOK === 0);
  };

  const reclaim = (need, edge) => {
    const short = () => T.bytes + need > budget || freeAt() < 0;
    for (const a of T.arrays.filter((a) => a && !a.live).sort((a, b) => (a.used ?? 0) - (b.used ?? 0))) {
      if (!short()) break;
      drop(a); info.freed++;
    }
    if (!short()) return;
    K.release();
    // Moving textures about at once costs copies, so it happens at most twice a second.
    const now = performance.now();
    if (now - packedAt < 500) return;
    packedAt = now;
    const others = T.arrays.filter((a) => a && a.live && a.edge !== edge && a.live * a.per <= 40e6 && !K.holds(a));
    const gone = others.filter((a) => roomIn(kinOf(a)) >= a.live).sort((a, b) => a.live * a.per - b.live * b.per)[0];
    if (gone) { if (drain === gone) drain = null; moveOut(gone, Infinity); return; }
    if (freeAt() < 0) return;
    const idle = (a) => (a.n - a.live) * a.per;
    let loose = others.filter((a) => idle(a) >= 8e6).sort((a, b) => idle(b) - idle(a))[0];
    // With nothing left at all, a larger array gives up its empty layers too.
    if (!loose && T.bytes + Math.min(need, 6e6) > budget) loose = T.arrays.filter((a) => a && a.live && a.edge !== edge && idle(a) >= 16e6 && !K.holds(a) && K.affords(a)).sort((a, b) => idle(b) - idle(a))[0];
    if (loose) resize(loose, loose.live);
  };

  const open = (edge, f) => {
    const per = chainBytes(f, edge), main = f === T.main;
    const kin = T.arrays.filter((a) => a && a.edge === edge && a.f === f);
    const full = Math.min(T.capOf(edge, f), main ? chunkLayers(chunk, per) : Math.max(1, Math.floor(Math.min(chunk, 8e6) / per)));
    let want = full;
    const c = T.cls.findIndex((c) => c.edge === edge);
    if (main && mix && c >= 0 && mix[c] > 0) {
      // The first arrays of a class take what the opening view needs. Well under budget they come in parts
      // that can go back one by one.
      const left = mix[c], parts = Math.max(1, Math.ceil((left * per) / first));
      want = Math.max(Math.min(full, 8), Math.min(T.capOf(edge, f), Math.ceil(left / parts)));
      if (kin.length) want = Math.max(want, full);
      mix[c] = parts > 1 ? left - want : 0;
      if (K.few) [want, mix[c]] = K.part(edge, f, per, left, kin.length, full);
    }
    if (drain && drain.edge === edge && drain.f === f) { const a = drain; drain = null; if (a.live < a.n) return a; }
    const back = K.giveBack(edge, f);
    if (back) return back;
    if (kin.length && !(main && mix && c >= 0 && mix[c] > 0)) want = K.snug(want, per);
    reclaim(want * per, edge);
    const grown = K.instead(edge, f, want);
    if (grown) return grown;
    if (K.closed(edge, f)) return null;
    const at = freeAt(), free = T.arrays.filter((a) => !a).length;
    const n = Math.min(want, Math.floor((budget - T.bytes) / per));
    if (K.few && at >= 0 && n >= 1 && (main || free > KEEP + 2)) return add(at, edge, f, n);
    if (at < 0 || free <= 3) {
      // Out of bindings: grow the smallest array of this class in place.
      const a = kin.filter((a) => T.arrays[a.id] === a && a.n < T.capOf(edge, f)).sort((a, b) => a.n - b.n)[0];
      if (a && n >= 1 && a.n * a.per <= 64e6) { resize(a, Math.min(T.capOf(edge, f), a.n + Math.max(n, Math.min(Math.floor((budget - T.bytes) / per), K.snug(a.n, per))))); return a; }
      if (at < 0) return null;
    }
    if (!main && free <= KEEP + 2) return null;
    if (n < Math.max(1, Math.min(want >> 2, 4))) return null;
    return add(at, edge, f, n);
  };
  function add(at, edge, f, n) {
    const per = chainBytes(f, edge), a = { id: at, edge, f, cap: n, n, per, live: 0, next: 0, free: [], tex: T.make(edge, f, n) };
    a.view = a.tex.createView({ dimension: '2d-array' });
    T.arrays[at] = a; T.bytes += per * n; T.version++;
    info.made++; info.peakMB = Math.max(info.peakMB, Math.round(T.bytes / 1e6));
    return a;
  }

  const K = keeper(T, { own, budget, info, add, resize, moveOut, drop, copy: copyLevels, claim, put, cancel: (a) => { if (drain === a) drain = null; } });

  T.fits = (ci, format) => !!T.cls[ci] && (!format || /bc7|rgba/.test(String(format)));
  T.place = (c, f) => {
    let a = best(c.home, f) ?? open(c.home, f);
    // Plain texels have compressed ones to fall back on.
    if (!a && f === T.main) a = K.rescue(c.home, f);
    if (!a && f === T.main) {
      a = best(c.home * 2, f);
      if (a) info.spilled++;
    }
    if (!a) { info.refused++; return null; }
    return put(a);
  };
  T.unplace = (s) => {
    if (s.a < 0) return;
    const a = T.arrays[s.a];
    own.get(a)?.delete(s.l);
    a.free.push(s.l); a.live--; T.usedBytes -= a.per; s.a = -1;
    if (!a.live) a.emptied = performance.now();
  };
  T.grow = () => {};
  T.room2Stats = (st) => { st.roamPool = info; };

  return {
    chunk,
    mix(n) {
      K.settling();
      if (mix) return;
      mix = n.map((v) => (v > 0 ? Math.ceil(v * 1.03) + 2 : 0));
      const all = mix.reduce((s, v, c) => s + v * chainBytes(T.main, T.cls[c].edge), 0);
      // At most about half the bindings.
      first = all > budget * 0.7 ? Infinity : Math.max(chunk * 2.5, all / Math.max(1, T.n / 3));
    },
    /** Moves the lower levels of texture (ci, l) into a slot of class `to`. Returns that slot, or -1. */
    lower(ci, l, to) {
      flush();
      const o = T.cls[ci]?.map[l], d = T.cls[to];
      if (!o || o.a < 0 || !d || to >= ci) return -1;
      const at = T.slot(to, T.arrays[o.a].f);
      if (at < 0) return -1;
      if (!carry(T, ci, l, to, at)) { T.drop(to, at); return -1; }
      claim(d, at);
      return at;
    },
    /** A slot of class `to` holding `top` above the levels of (ci, l), or -1. */
    raise(ci, l, to, top) {
      flush();
      const o = T.cls[ci]?.map[l];
      if (!o || o.a < 0) return -1;
      const at = T.slot(to, T.arrays[o.a].f);
      if (at < 0) return -1;
      if (!carry(T, ci, l, to, at, top)) { T.drop(to, at); return -1; }
      claim(T.cls[to], at);
      return at;
    },
  };
}

/**
 * The same over several banks. A texture that changes class is put in every bank that held it, since the
 * materials drawn from those banks stay there.
 */
export function roamBanks(B, budget) {
  const info = { chunkMB: 0, made: 0, refused: 0, peakMB: 0, banks: 1 };
  const slot = B.slot.bind(B), upload = B.upload.bind(B), drop = B.drop.bind(B);
  const banksOf = (t) => B.pools.filter((p) => t.mask & (1 << p.id));
  // Each bank keeps a binding for every class, since a texture may move to any class later.
  const shape = (p) => {
    if (p.roamed || p.n < 4) return p;
    p.roamed = true;
    const free = p.freeSlot.bind(p);
    p.freeSlot = (c, f = p.main) => {
      const homes = [...new Set(p.cls.map((o) => o.home))], has = (e) => p.arrays.some((a) => a && a.edge === e && a.f === p.main);
      if (f === p.main && !has(c.home)) return free(c, f);
      const owed = homes.filter((e) => !has(e)).length, left = p.arrays.filter((a) => !a).length;
      return left > owed ? free(c, f) : -1;
    };
    return p;
  };
  const open = B.open.bind(B);
  B.open = () => { const p = open(); return p && shape(p); };
  B.pools.forEach(shape);
  const fitsAll = (list, ci, f) => list.every((p) => { p.force = true; const ok = p.fits(ci, f); p.force = false; return ok; });
  const note = () => { info.peakMB = Math.max(info.peakMB, Math.round(B.bytes / 1e6)); info.banks = B.count; info.made = B.arrays; };
  const claim = (ci, list) => {
    const c = B.cls[ci];
    if (!c || (!c.free.length && c.next >= B.o.perClass)) return -1;
    const l = c.free.length ? c.free.pop() : c.next++;
    list[0].take(ci, l);
    c.at[l] = { home: list[0].id, mask: 1 << list[0].id }; c.live++;
    return l;
  };
  let like = null;
  B.slot = (ci, f) => {
    if (like) {
      const t = B.cls[like[0]]?.at[like[1]];
      if (t) {
        const list = [B.pools[t.home], ...banksOf(t).filter((p) => p.id !== t.home)];
        if (!fitsAll(list, ci, f)) { info.refused++; return -1; }
        const l = claim(ci, list);
        if (l >= 0) B.cls[ci].at[l].also = list.slice(1);
        return l;
      }
    }
    // New textures always go in; the planner hears how much the copies cost.
    return slot(ci, f);
  };
  B.upload = (ci, l, data) => {
    const t = B.cls[ci]?.at[l];
    if (!t?.also) { const ok = upload(ci, l, data); note(); return ok; }
    const home = B.pools[t.home];
    home.force = true;
    const ok = home.upload(ci, l, data);
    home.force = false;
    if (!ok) { info.refused++; return false; }
    for (const p of t.also) if (!B.bring(((ci << 16) | l) >>> 0, p.id)) { info.refused++; return false; }
    t.also = null; note();
    return true;
  };
  B.room2Stats = (st) => { st.roamPool = info; };
  return {
    chunk: 0, banks: true,
    /** Bytes allocated and in use over all banks. */
    usage: () => [B.bytes, B.usedBytes],
    /** The next slot taken replaces (ci, l). */
    like(ci, l) { like = ci === undefined ? null : [ci, l]; },
    lower: (ci, l, to) => (to < ci ? shift(ci, l, to) : -1),
    raise: (ci, l, to, top) => (to > ci ? shift(ci, l, to, top) : -1),
  };
  function shift(ci, l, to, top) {
    B.flush();
    const t = B.cls[ci]?.at[l];
    if (!t) return -1;
    const list = [B.pools[t.home], ...banksOf(t).filter((p) => p.id !== t.home)];
    const at = claim(to, list);
    if (at < 0) return -1;
    const u = B.cls[to].at[at];
    for (const p of list) {
      if (p !== list[0]) { p.take(to, at); u.mask |= 1 << p.id; }
      if (!carry(p, ci, l, to, at, top)) { drop(to, at); return -1; }
    }
    return at;
  }
}

/** Copies the levels of (ci, l) into the taken slot (to, at) of the same pool, below `top` new levels when given. */
function carry(T, ci, l, to, at, top) {
  const c = T.cls[ci], o = c?.map[l], d = T.cls[to];
  if (!o || o.a < 0 || (top && (c.cut || d.cut))) return false;
  const k = Math.round(Math.log2(d.edge / c.edge)), lo = Math.max(0, o.lo + k), hi = o.hi + k;
  if (hi < lo || (top && (o.lo !== 0 || top.length !== k))) return false;
  T.force = true;
  const p = T.place(d, T.arrays[o.a].f);
  T.force = false;
  if (!p) return false;
  // Making room may have moved the source.
  const src = T.arrays[o.a];
  if (p.a === src) { T.unplace({ a: p.a.id, l: p.l }); return false; }
  const s = d.map[at];
  s.a = p.a.id; s.l = p.l; s.kind = o.kind; d.pending--;
  const b = src.f.startsWith('bc') ? 4 : 1, n = b === 4 ? 16 : 4, e = T.encoder(), d0 = Math.log2(src.edge / c.edge), d1 = Math.log2(p.a.edge / d.edge);
  for (let m = lo; m <= hi; m++) {
    const w = Math.ceil(Math.max(1, d.edge >> m) / b) * b;
    e.copyTextureToTexture({ texture: src.tex, mipLevel: m - k + d0, origin: [0, 0, o.l] }, { texture: p.a.tex, mipLevel: m + d1, origin: [0, 0, s.l] }, [w, w]);
  }
  T.submit();
  if (top) top.forEach((data, m) => {
    const q = Math.ceil(Math.max(1, d.edge >> m) / b);
    T.d.queue.writeTexture({ texture: p.a.tex, mipLevel: m + d1, origin: [0, 0, s.l] }, data, { bytesPerRow: q * n, rowsPerImage: q }, [q * b, q * b, 1]);
  });
  T.mark(d, at, s, top ? 0 : lo, hi);
  return true;
}
