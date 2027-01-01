// Landmarks while roaming. Wraps the governor of roam-plan.js once the opening hold is over.
//   - A landmark in reach with no level ready gets its coarsest level before other scenery, after a landing and
//     nearby road. Waiting moves it up, so that none waits for ever.
//   - That level stays while it is the only one. Where it failed, the next finer level takes its place.
//   - Once it is in, a few landmarks ahead of the car get their mid level early.
import { coverOf, coverReady } from './steady-cover-plan.js';

const IDLE = 0, LOADING = 1, LIVE = 2, FAILED = 3;
/** Bands of priority: behind the landing order of mqlod-land.js and ahead of every read of the governor (-20.02). */
const ROAD = -20.9, COARSE = -20.8, MID = -20.3, OVERDUE = -20.95, LANDED = -21;
const LANDMARK = /hero|landmark/, LEVELS = ['near', 'mid', 'far'];
/** Metres of nearby road. */
const STREET = 100;
/** Seconds of waiting that outweigh the whole spread of distances. */
const AGE = 3;
/** Seconds a landmark waits before it goes ahead of nearby road as well. */
const LONG = 8;
/** Mid levels hurried at once, their bytes, seconds looked ahead, metres at most, and seconds between grants. */
export const MIDS = 2, MID_BYTES = 2.5e6;
const LOOK = 12, FURTHEST = 350, GAP = 0.4;
/** Bytes a second of the link that mid levels may take, and the share of its reach a mid level may lie aside. */
const MID_RATE = 0.3e6, ASIDE = 0.6;
/** Bytes between two landmark reads that travel together, bytes of one such read, and bytes not worth cutting off. */
const BRIDGE = 64 << 10, SHORT = 768 << 10, CRUMB = 32 << 10;

const gap = (c, x, z) => Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z0) - c.half, 0));
const on = (c) => c.state === LOADING || c.state === LIVE;

const hurried = (w) => !w.dead && w.owner?.prio > LANDED && w.owner.prio < -20.05 && (w.owner.prio > ROAD + 0.06 || w.owner.prio < ROAD - 0.03);

/**
 * The part of span `s` that hurried landmarks need, around the most urgent of them, and what is left on either
 * side. Null when the span is small enough or carries a landing or nearby road.
 * `planned`: [{ off, len }] the span was planned for.
 */
export function landmarkCut(s, planned = []) {
  let best = null;
  for (const w of s.wait) {
    if (w.dead) continue;
    if (w.owner?.prio < -20.05 && !hurried(w)) return null;
    if (hurried(w) && (!best || w.owner.prio < best.owner.prio)) best = w;
  }
  if (!best) return null;
  const ours = s.wait.filter(hurried).sort((a, b) => a.off - b.off);
  let lo = best.off, hi = best.off + best.len;
  for (let grew = true; grew;) {
    grew = false;
    for (const w of ours) {
      const a = Math.min(lo, w.off), b = Math.max(hi, w.off + w.len);
      const bridge = w.owner.prio === best.owner.prio ? 2 * BRIDGE : BRIDGE;
      if ((a === lo && b === hi) || w.off - hi > bridge || lo - w.off - w.len > bridge || b - a > SHORT) continue;
      lo = a; hi = b; grew = true;
    }
  }
  const all = planned.concat(s.wait.filter((w) => !w.dead));
  for (let grew = true; grew;) {
    grew = false;
    for (const w of all) {
      if (w.off >= hi || w.off + w.len <= lo) continue;
      const a = Math.min(lo, w.off), b = Math.max(hi, w.off + w.len);
      if (a !== lo || b !== hi) { lo = a; hi = b; grew = true; }
    }
  }
  if (s.hi - s.lo - (hi - lo) <= CRUMB) return null;
  const part = (a, b) => {
    const list = all.filter((w) => w.off >= a && w.off + w.len <= b);
    if (!list.length) return null;
    return { lo: Math.min(...list.map((w) => w.off)), hi: Math.max(...list.map((w) => w.off + w.len)), wait: s.wait.filter((w) => !w.dead && w.off >= a && w.off + w.len <= b) };
  };
  return { cut: part(lo, hi), rest: [part(s.lo, lo), part(hi, s.hi)].filter(Boolean) };
}

/** The levels of every landmark, coarsest first, and which cells are road. */
export function landmarkLevels(layers, cells, I = coverOf()) {
  const by = new Map(), road = new Uint8Array(cells.length);
  const add = (key, c, rank) => {
    let b = by.get(key);
    if (!b) by.set(key, (b = new Map()));
    if (!b.has(rank)) b.set(rank, []);
    b.get(rank).push(c);
  };
  let i = 0;
  for (const L of layers) {
    const hero = LANDMARK.test(L.name ?? ''), ground = !!L.ground || /road|ground/.test(L.name ?? '');
    for (const e of L.cells ?? []) {
      if (!(e.len > 0)) continue;
      const c = cells[i++], k = I?.cells[c.id];
      if (I ? k.layer.ground && !k.side && !k.part : ground) road[c.id] = 1;
      if (!hero) continue;
      if (I) {
        if (k.part || k.side) continue;
        const roots = I.root(c.id);
        add(Math.min(...roots), c, roots.includes(c.id) ? 1e3 : k.rank);
      } else {
        const m = /^(.+)\.(\d+)$/.exec(e.id ?? ''), rank = LEVELS.indexOf(e.tier === 'full' ? 'near' : e.tier);
        if (m && rank >= 0) add(`${L.name}|${m[1]}`, c, +m[2]);
      }
    }
  }
  const list = [...by.values()].map((b) => ({ levels: [...b.keys()].sort((p, q) => q - p).map((k) => b.get(k)), since: -1, midSince: -1 }));
  return { list, road };
}

export const landmarks = (govern, clock = () => performance.now() / 1000) => (H, B, cfg, opening) => {
  const layers = cfg.homehop?.layers;
  if (H.mqkeep || !layers) return govern(H, B, cfg, opening);
  const { cells, texs } = H, I = coverOf(), { list, road } = landmarkLevels(layers, cells, I);
  const of = new Map();
  for (const b of list) for (const l of b.levels) for (const c of l) of.set(c, b);
  const roads = cells.filter((c) => road[c.id]);
  const st = { owed: 0, kept: 0, fell: 0, mids: 0, forced: 0, ms: 0, most: 0 };
  const prio = new Map(), granted = new Set(), extra = new Set(), brought = new Set();
  let x = 0, z = 0, played = false, live = false, placed = false, grantedAt = -1e9, timer = 0, credit = MID_BYTES, paid = 0, planned = 0, due = false;
  const [x0, z0, x1, z1] = B.box ?? [-1e9, -1e9, 1e9, 1e9];

  const ready = (c) => c.state === LIVE && (!I || coverReady(c.id));
  const failed = (c) => {
    if (c.state === FAILED) return true;
    // Until it is ready, the level that took its place stays.
    if (c.retrying && !ready(c)) return true;
    return c.state === LIVE && !ready(c) && c.list.some((t) => texs[t].state === FAILED);
  };
  const whole = (l) => l.every(ready);
  const bare = (b) => !b.levels.some(whole);
  const rootOf = (b) => b.levels.find((l) => !l.some(failed)) ?? b.levels.find((l) => l.some((c) => c.retrying) && !l.some((c) => c.state === FAILED)) ?? null;
  const inReach = (b, ex, ez) => b.levels[0].some((c) => gap(c, ex, ez) < c.reach);
  /** Whether the coarsest level left can be drawn from here. */
  const shows = (b, l, ex, ez) => (l === b.levels[0] || I ? inReach(b, ex, ez) : l.some((c) => gap(c, ex, ez) < c.reach));
  const only = (c, ex, ez) => {
    const b = of.get(c);
    if (!live || !b || !on(c) || failed(c)) return false;
    const l = rootOf(b);
    return !!l?.includes(c) && shows(b, l, ex, ez) && !b.levels.some((o) => o !== l && whole(o));
  };
  const keeps = (c) => {
    if (!only(c, x, z)) return false;
    st.kept++;
    return true;
  };
  const lift = (c) => {
    const p = prio.get(c);
    if (p === undefined) return;
    const q = Math.min(p, opening()?.prio?.(c) ?? p);
    if (q < c.prio) c.prio = q;
  };

  const views = new WeakMap(), NONE = {};
  function view() {
    const O = opening() ?? NONE;
    if (!live) return opening();
    let v = views.get(O);
    if (!v) {
      v = Object.create(O);
      v.prio = (c) => O.prio?.(c) ?? prio.get(c) ?? null;
      v.wants = (c) => extra.has(c) || !!O.wants?.(c);
      v.keeps = (c) => only(c, x, z) || extra.has(c) || !!O.keeps?.(c);
      views.set(O, v);
    }
    return v;
  }
  /** Plans again where the eye stands still. A driving car has the governor plan often enough. */
  const again = (now) => {
    due ||= !!now;
    if (timer || !cfg.homehop.plan) return;
    timer = setTimeout(() => { timer = 0; if (due || clock() - planned > 0.35) cfg.homehop.plan(); }, 400);
    timer.unref?.();
  };

  const G = govern({
    ...H,
    start(c) { lift(c); H.start(c); if (prio.has(c)) { lift(c); H.hurry(c); } },
    hurry(c) { lift(c); H.hurry(c); },
    stop(c) { return keeps(c) || (live && extra.has(c)) ? false : H.stop(c); },
  }, B, cfg, view);
  G.stats.landmarks = st;
  G.landmarkKeeps = (c, ex, ez) => {
    if (!only(c, ex, ez)) return false;
    st.kept++;
    return true;
  };
  G.landmarkWants = (c) => {
    const b = of.get(c);
    if (!live || !b || !inReach(b, x, z)) return false;
    return extra.has(c) || b.levels[0].includes(c) || (bare(b) && b.levels.find((l) => !l.some(failed))?.includes(c) === true);
  };
  const { plan, keep, ready: landed, gone } = G;
  G.keep = (c) => keep(c) || keeps(c);
  G.ready = (c) => { landed(c); if (prio.has(c) && of.has(c)) again(true); };
  G.gone = (c) => { gone(c); if (of.has(c)) again(true); };

  function choose(vx, vz, o) {
    const now = clock(), owed = [], mids = [], O = opening();
    planned = now; due = false;
    prio.clear(); extra.clear();
    credit = Math.min(MID_BYTES, credit + Math.max(0, now - paid) * MID_RATE); paid = now;
    const speed = Math.min(Math.hypot(vx, vz), B.speed ?? 35), moving = !o.hold && speed > 3 && o.lead > 0;
    const ux = moving ? vx / speed : 0, uz = moving ? vz / speed : 0, far = Math.min(Math.max(speed, 15) * LOOK, FURTHEST);
    for (const b of list) {
      const l = rootOf(b);
      if (!l || !shows(b, l, x, z)) { b.since = b.midSince = -1; granted.delete(b); brought.delete(b); continue; }
      if (bare(b)) {
        if (b.since < 0) b.since = now;
        const age = now - b.since, d = gap(l[0], x, z) / Math.max(1, b.levels[0][0].reach);
        owed.push({ b, l, age, score: d - age / AGE });
        continue;
      }
      b.since = -1;
      const k = b.levels.indexOf(l), mid = b.levels[k + 1];
      if (!mid || k + 1 === b.levels.length - 1 || mid.some((c) => failed(c) && (!c.retrying || c.state === FAILED))) { b.midSince = -1; granted.delete(b); brought.delete(b); continue; }
      const c = mid[0], along = (c.x - x) * ux + (c.z0 - z) * uz, side = Math.abs((c.x - x) * uz - (c.z0 - z) * ux);
      const reach = c.reach + cfg.margin, a = Math.min(along, far);
      const ahead = moving && along >= -c.half && gap(c, Math.min(x1, Math.max(x0, x + ux * a)), Math.min(z1, Math.max(z0, z + uz * a))) < reach;
      if (b.levels.slice(k + 1).some(whole)) {
        // Loaded ahead of its reach, it stays until the car is there.
        if (granted.has(b)) brought.add(b);
        if (brought.has(b) && (ahead || !moving) && gap(c, x, z) >= reach) for (const o of mid) extra.add(o);
        else brought.delete(b);
        b.midSince = -1; granted.delete(b);
        continue;
      }
      if (!moving && granted.has(b)) { mids.push({ b, mid, score: -1e3 }); continue; }
      if (!ahead || side > reach * ASIDE) { b.midSince = -1; granted.delete(b); continue; }
      if (b.midSince < 0) b.midSince = now;
      const age = now - b.midSince, pace = Math.max(speed, 15), enter = Math.max(0, along - Math.sqrt(Math.max(0, reach * reach - side * side))) / pace;
      mids.push({ b, mid, score: along / pace + side / 15 + enter - 2 * age });
    }
    owed.sort((p, q) => p.score - q.score);
    owed.forEach(({ b, l, age }, i) => {
      const p = !i && age > LONG ? OVERDUE : COARSE + (0.4 * i) / owed.length;
      for (const c of l) if (c.state !== LIVE) { prio.set(c, p); extra.add(c); }
    });
    st.owed = owed.length;
    st.fell = owed.filter(({ b, l }) => l !== b.levels[0]).length;
    if (owed.length || mids.length) for (const c of roads) {
      if (c.state === LIVE || c.state === FAILED) continue;
      const d = Math.min(gap(c, x, z), gap(c, x + ux * speed * 2, z + uz * speed * 2));
      if (d < STREET) prio.set(c, ROAD + (0.05 * d) / STREET);
    }

    mids.sort((p, q) => granted.has(q.b) - granted.has(p.b) || p.score - q.score);
    let n = 0, bytes = 0;
    for (const { b, mid } of mids) {
      if (n >= MIDS) break;
      const w = mid.reduce((s, c) => s + (c.weight ?? c.len ?? 0), 0);
      if (!granted.has(b)) {
        if (mid.some((c) => O?.holds?.(c)) || (n && bytes + w > MID_BYTES) || credit < Math.min(w, MID_BYTES) || now - grantedAt < GAP) continue;
        granted.add(b); grantedAt = now; credit -= w; st.mids++;
      }
      for (const c of mid) if (c.state !== LIVE) { prio.set(c, MID + 0.1 * n); extra.add(c); }
      n++; bytes += w;
    }
    if (owed.length || mids.length) again();
  }

  G.plan = (px, py, pz, vx, vz, t, o) => {
    const O = opening();
    if (!O?.holding && (O?.active || !H.booting())) played = true;
    live = played && !O?.holding;
    if (!(o.hold && !o.jump && placed)) { x = px; z = pz; }
    placed = true;
    if (!live) return plan(px, py, pz, vx, vz, t, o);
    if (o.jump) { granted.clear(); brought.clear(); for (const b of list) b.midSince = -1; }
    const t0 = performance.now();
    choose(vx, vz, o);
    let spent = performance.now() - t0;
    const r = plan(px, py, pz, vx, vz, t, o);
    const t1 = performance.now();
    for (const [c, p] of prio) {
      if (c.state === IDLE && extra.has(c) && !O?.holds?.(c)) {
        // The governor left it out for room or distance.
        c.d = gap(c, x, z);
        c.prio = O?.prio?.(c) ?? p;
        c.est = c.g.slice();
        H.start(c);
        st.forced++;
      }
      if (c.state === LOADING) { lift(c); H.hurry(c); }
    }
    spent += performance.now() - t1;
    st.ms = +(st.ms + spent).toFixed(2);
    st.most = Math.max(st.most, +spent.toFixed(2));
    return r;
  };
  return G;
};
