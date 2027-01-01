// Residency and texture detail for free roaming. Runs inside load-plan.js in place of its own plan.
// Nothing here knows a route. What is resident follows the camera and stays inside fixed budgets:
//   - lookahead follows the camera's real movement and stops at the edge of the district
//   - each texture takes the smallest class its surroundings need, seen from every side
//   - when room runs short, cells kept for a return go first, then cells loaded ahead, then texture detail,
//     and last the least important cells in reach
import * as preset from './preset-load.js';
import { landmarks } from './roam-landmarks.js';
import { CLASSES, classOf } from './format.js';
import { index, place, scan, spotDemand } from './roam-demand.js';
import { heldSet, nearby } from './scale-index.js';
import { STRAY as ADRIFT, finder, keeper } from './exitres-plan.js';
import { crampRecovery } from './roam-cramp.js';

const IDLE = 0, LOADING = 1, LIVE = 2;
/** Share of each geometry arena filled; the rest absorbs fragmentation. */
const FILL = 0.9;
/** Share of the texture budget planned for, and the share below which trimming ends. */
const HIGH = 0.97, LOOSE = 0.94;
/** Seconds looked ahead for texture detail, metres at most, and metres of slack all round. */
const SOON = 3.5, FURTHEST = 80, REST = 6;
/**
 * Hysteresis. A resident level is wanted until demand falls `STICK` times below it, counts `KEEP` times as much as
 * one still to fetch, and under pressure a new level must be wanted `ENTER` times over.
 */
const STICK = 2, KEEP = 3, ENTER = 1.1;
/** Seconds before unneeded detail goes, and the share of the budget below which it stays. */
const PATIENCE = 10, CALM = 0.9;
/** Extra demand taken when a texture is raised, so that it is raised less often. */
const AHEAD = 1.3;
/** Raises under way at once, and raises and bytes per second. */
const FLYING = 16, RATE = 120, FLOW = 80e6;
/** Seconds between looks at demand, and metres moved before one is due. */
const EVERY = 1, STEP = 5;
/** Steps by which level distances are drawn in when geometry runs short, before any cell is given up. */
const LODS = [1, 1.15, 1.3, 1.5, 1.75, 2, 2.4];
/** While geometry is well inside its budget, cells stay this many metres, or this share of their reach, longer. */
const LINGER = 40, LINGER_SHARE = 0.1, ROOMY = 0.8;
/** How much nearer a waiting cell must be to displace a resident one. */
const SWAP = 0.8;

export const chain = (c, plain) => { let n = 0; for (let e = CLASSES[c]; e >= 1; e >>= 1) n += plain ? e * e * 4 : Math.max(1, e >> 2) ** 2 * 16; return n; };
const BC = CLASSES.map((_, c) => chain(c, false)), RAW = CLASSES.map((_, c) => chain(c, true));

/** Bytes of one extension array, as roam-pool.js makes them. The first array of each class is sized to the opening view. */
export const chunkFor = (budget, slots) => Math.max(12e6, Math.min(32e6, budget / Math.max(4, slots - 4)));
export const chunkLayers = (chunk, per) => Math.max(1, Math.min(2048, Math.floor(chunk / per)));

export const dist = (c, x, z) => { const dx = Math.max(Math.abs(x - c.x) - c.half, 0), dz = Math.max(Math.abs(z - c.z0) - c.half, 0); return Math.sqrt(dx * dx + dz * dz); };
const sum = (g) => g[0] * 32 + g[1] * 4 + g[2] * 64 + g[3] * 64;

/** Guessed arena use [verts, idx, clusters, insts] of a piece entry. */
export function guessGeo(p, packed) {
  const nv = p.verts ?? (p.insts && !p.tris ? 0 : (p.raw ?? (p.len ?? 0) * 3) / 40), nt = p.tris ?? nv * 0.7;
  return [(nv * (packed ? 17 : 32)) / 32, (nt * 3 * (packed ? 1.05 : 2)) / 4, (p.clusters ?? nv / 120) * 1.15, p.insts ?? 0];
}

/** Fastest real travel in m/s, metres a step may cover regardless, and the quickest gain in speed in m/s². */
const FASTEST = 90, NUDGE = 2.5, GAIN = 25;

/** Whether a step of `d` metres in `dt` seconds is a placement. */
export const hopped = (d, dt) => d > NUDGE && d > FASTEST * Math.max(dt, 1 / 60);

/**
 * Velocity of what the planner follows. A placement, whether by a settle or by a step no vehicle could make,
 * counts as standing, so that being put somewhere loads nothing ahead.
 */
export function tracker() {
  let x0 = 0, z0 = 0, t0 = -1, vx = 0, vz = 0, placed = 0;
  return {
    get placed() { return placed; },
    /** Returns [vx, vz]. */
    at(x, z, t, still, hop) {
      const dt = t - t0, dx = x - x0, dz = z - z0, d = Math.hypot(dx, dz);
      if (still || hop || t0 < 0 || dt < 0 || hopped(d, dt)) {
        if (!still && t0 >= 0) placed++;
        vx = vz = 0;
      } else if (dt > 1e-3) {
        const k = 1 - Math.exp(-dt / 0.4);
        let ax = ((dx / dt) - vx) * k, az = ((dz / dt) - vz) * k;
        // Slowing is believed at once; speeding up only as fast as a vehicle can.
        const a = Math.hypot(ax, az), most = GAIN * dt;
        if (a > most && Math.hypot(vx + ax, vz + az) > Math.hypot(vx, vz)) { ax *= most / a; az *= most / a; }
        vx += ax; vz += az;
      } else if (d > 0.01) return [vx, vz];
      x0 = x; z0 = z; t0 = t;
      return [vx, vz];
    },
  };
}

/**
 * H: { cells, models, texs, active, start, stop, hurry, full, reload(t, done), lower(t, cls) | null, changed(), booting() }
 * B: { box, speed, geo: [verts, idx, clusters, insts], tex: bytes, focal, fixed, plain }
 */
export const governor = (H, B, cfg, opening = () => null) => (cfg.homehop ? cfg.homehop.wrap(govern, H, B, cfg, opening, cfg.homehop) : govern(H, B, cfg, opening));
function govern(H, B, cfg, opening) {
  const coarse = (t) => !!opening()?.coarse?.(t);
  const { cells, models, texs, active } = H;
  const [x0, z0, x1, z1] = B.box ?? [-1e9, -1e9, 1e9, 1e9];
  const clampX = (x) => Math.min(x1, Math.max(x0, x)), clampZ = (z) => Math.min(z1, Math.max(z0, z));
  let budget = B.tex;
  const room = B.geo.map((n) => n * FILL), whole = (B.space ?? sum(B.geo)) * FILL;
  let space = whole;
  const uncramp = crampRecovery(whole);
  const st = { raised: 0, lowered: 0, shed: 0, held: 0, cut: 0, short: 0, late: 0, back: 0, jumps: 0, over: 0, geo: 0, peakGeo: 0, tex: 0, peakTex: 0, scale: 1, reach: 1, lod: 1, peakLod: 1, thinned: 0, partial: 0, whole: 0 };
  const geo = [0, 0, 0, 0], add = [0, 0, 0, 0];
  const want = new Float32Array(texs.length), here = new Float32Array(texs.length), tw = new Float32Array(texs.length), th = new Float32Array(texs.length);
  let easedG = 0, flow = FLOW, eye = [0, 0, 0], ax = 0, az = 0, now = 0, focal = B.focal, k = 1, used = 0, reach = 1;
  let looked = -1e9, lx = 1e9, lz = 1e9, dirty = true, flying = 0, queue = [], credit = RATE, paid = 0, owed = false, mark = 0;
  // Learned ratio of real to guessed vertex bytes.
  let fix = 1, seenG = 0, seenR = 0;

  const seen = new Float32Array(texs.length), ts = new Float32Array(texs.length), vis = new Float32Array(texs.length).fill(1), got = [0, 0, 0];
  let lead = 0, fx = 0, fz = 0;
  const told = [];
  for (const t of texs) {
    t.mp = { to: Math.max(0, t.cls), cut: 0, busy: false, since: -1, late: false };
    if (t.spots && !t.whole) {
      const S = new Float32Array(t.spots.reduce((a, s) => a + s.length, 0));
      let o = 0; for (const s of t.spots) { S.set(s, o); o += s.length; }
      t.spots = S; told.push(t);
    } else t.spots = null;
  }
  // Normal and surface maps show less than colour.
  const kindW = (t) => (t.kind === 'color' ? 1 : 0.8);
  // The exterior of the building the player is about to leave.
  const pin = keeper(finder(cfg.homehop?.layers ?? [], cells), models, texs), there = [0, 0, 0];
  st.exitres = pin.stats;
  function spot(t) {
    spotDemand(t.spots, eye[0], eye[1], eye[2], lead, fx, fz, got, ax, az); want[t.id] = got[0]; here[t.id] = got[1]; seen[t.id] = got[2];
    if (pin.on && pin.tex.has(t.id)) {
      spotDemand(t.spots, pin.at[0], pin.at[1], pin.at[2], lead, fx, fz, there);
      want[t.id] = Math.max(want[t.id], there[0]); here[t.id] = Math.max(here[t.id], there[1]); seen[t.id] = Math.max(seen[t.id], there[2]);
    }
  }
  /** Share of the trimming a texture takes: the least visible give way first. */
  const weigh = (t) => { vis[t.id] = kindW(t) * (0.7 + 0.6 * Math.min(1, Math.sqrt(seen[t.id] / 0.5))); };
  const size = (t, c) => (c < 0 ? 0 : (B.plain || (t.raw ?? t.want === 'rgba') ? RAW : BC)[c]);
  // Memory comes in whole arrays per class.
  const PER = B.plain ? RAW : BC, CH = PER.map((p) => chunkLayers(B.chunk ?? chunkFor(B.tex, 24), p));
  const n = [0, 0, 0, 0], m = [0, 0, 0, 0];
  let extra = 0;
  // Arrays fill unevenly; half an extension per class is allowed for.
  const alloc = (N) => { let s = extra; for (let c = 0; c < 4; c++) if (N[c] > 0) s += (N[c] + CH[c] / 2) * PER[c]; return s; };
  const tally = (N, t, c, d) => { if (c >= 0) N[c] += d; };
  const after = (c, to) => { n[c]--; n[to]++; const s = alloc(n); n[c]++; n[to]--; return s; };
  const clsOf = (t) => (t.cls < 0 ? -1 : Math.min(t.cls, t.mp.to));
  const held = (t) => t.refs > 0 || t.state === LOADING;
  const need = (t, s = 1) => (B.fixed || t.whole ? t.cls : Math.min(t.cls, classOf(want[t.id] * focal * s)));
  /** How much it would show to give up class c of a texture. */
  const shows = (t, c) => (t.whole || pin.own(t) ? 8 : Math.min(6, (want[t.id] * focal) / CLASSES[c - 1])) * vis[t.id];
  /** The class a texture should have: what it needs, less the levels trimming took. */
  const goalOf = (t, s = 1) => { const c = need(t); return t.mp.cut ? Math.max(0, c - t.mp.cut) : s > 1 ? need(t, s) : c; };

  // ---- geometry
  const gOf = (o, i) => (i === 0 && !o.real ? o.g[0] * fix : o.g[i]);
  function learn(o, g) {
    if (!o.real && o.g[0] > 0) { seenG += o.g[0]; seenR += g[0]; if (seenG > 1e5) fix = Math.min(1.6, Math.max(0.4, seenR / seenG)); }
    o.g = g; o.real = true;
  }
  const kept = heldSet(models, texs, !!H.tracks);
  function count() {
    geo.fill(0); used = 0; n.fill(0); extra = 0;
    for (const c of active) {
      if (c.state !== LOADING && c.state !== LIVE) continue;
      const e = (c.est ??= [0, 0, 0, 0]);
      for (let i = 0; i < 4; i++) geo[i] += e[i] = gOf(c, i);
      if (c.state === LOADING && !c.piece && c.uses) for (const m of c.uses) { const M = models[m]; if (!M.refs && M.mark !== mark) { M.mark = mark; for (let i = 0; i < 3; i++) geo[i] += gOf(M, i); } }
    }
    mark++;
    for (const m of kept.models()) { m.in = m.refs > 0; if (m.in) for (let i = 0; i < 3; i++) geo[i] += gOf(m, i); }
    for (const t of kept.texs()) if (held(t) && !t.mp.waiting) take(t, clsOf(t), 1);
  }
  function take(t, c, d) {
    if (c < 0) return;
    used += d * size(t, c); n[c] += d;
    if (!B.plain && (t.raw ?? t.want === 'rgba')) extra += d * (RAW[c] - BC[c]);
  }
  const move = (t, c, to) => { take(t, c, -1); take(t, to, 1); };
  function cost(c) {
    for (let i = 0; i < 4; i++) add[i] = gOf(c, i);
    for (const m of c.uses ?? []) { const M = models[m]; if (!M.refs) for (let i = 0; i < 3; i++) add[i] += gOf(M, i); }
    return add;
  }
  // The three arenas share one budget; instances have a fixed table.
  const fits = (a, share = 1) => sum(geo) + sum(a) <= space * share && (!a[3] || geo[3] + a[3] <= room[3]);
  const over = () => sum(geo) > space || geo[3] > room[3];
  // ---- level distances
  let li = 0, shown = 1, lodAt = -1e9;
  const fixed = cfg.preset && B.base > 1 ? B.base : 0;
  const lods = H.lod ? (fixed ? preset.steps(LODS, fixed) : LODS) : [1];
  /** Reach of a cell with level distances scaled by `s`. */
  const reachAt = (c, s) => (fixed ? preset.reachAt(c, s, fixed) : s === 1 ? c.reach : Math.min(c.reach, c.ends === undefined ? c.reach / s : c.ends / s + c.past));
  const R = (c) => reachAt(c, lods[li]);
  const rank = (c) => (pin.has(c) ? 0 : c.d / Math.max(R(c), 1));
  const on = (c) => c.state === LOADING || c.state === LIVE;
  function endsOf(c) {
    if (!c.band) return;
    let f = c.band.far;
    const I = c.band.inst;
    for (let i = 0; i < I.length; i += 2) {
      const M = I[i] < c.nModel ? models[c.modelBase + I[i]] : null;
      if (!M) continue;
      let top = 0;
      for (const l of M.levels) top = Math.max(top, Math.min(l.far > 0 ? l.far : 1e9, l.ends ?? 1e9));
      f = Math.max(f, Math.min(I[i + 1], top));
    }
    // Room for cross-fades, and for group points outside the cell's square.
    const b = c.band.box ?? [c.x, c.z0, c.x, c.z0];
    c.past = 8 + Math.hypot(Math.max(0, c.x - b[0] - c.half, b[2] - c.x - c.half), Math.max(0, c.z0 - b[1] - c.half, b[3] - c.z0 - c.half));
    c.ends = (f * 1.1) / (B.base ?? 1);
    c.band = null;
  }
  const show = (s) => { if (s !== shown) { shown = s; H.lod(s); } st.lod = s; st.peakLod = Math.max(st.peakLod, s); };
  // The WebGL2 renderer names its own ceiling.
  if (fixed && H.lod && cfg.preset.most) lods.splice(0, lods.length, ...LODS.filter((s) => s === 1 || s * fixed <= cfg.preset.most));
  /** Draws level distances in one step and lets go of cells that then show nothing. */
  function coarsen(keep) {
    // Stand-ins of a staged first load count on the distances they were chosen for.
    if (li >= lods.length - 1 || opening()?.holding) return false;
    li++; lodAt = now; dirty = true;
    show(Math.max(shown, lods[li]));
    for (const c of [...active]) if (c !== keep && on(c) && c.d >= R(c) + cfg.margin && !opening()?.keeps?.(c) && !pin.has(c)) { if (H.stop(c) !== false) st.thinned++; }
    count();
    return true;
  }

  // ---- demand
  function look(all) {
    want.fill(0); here.fill(0); seen.fill(0);
    const [x, y, z] = eye;
    for (const c of active) {
      if (!c.rows || (c.state !== LOADING && c.state !== LIVE)) continue;
      if (c.ix?.R !== c.rows) c.ix = index(c.rows);
      const I = c.ix, b = I.b;
      // Distant cells are looked at again once the eye has covered a tenth of the way.
      const d = Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3]));
      if (all || !(Math.hypot(x - I.x, y - I.y, z - I.z) < Math.max(1, (d - 40) * 0.1))) {
        scan(c.rows, x, y, z, ax, az, tw, th, ts);
        for (let i = 0; i < I.ids.length; i++) { const id = I.ids[i]; I.w[i] = tw[id]; I.h[i] = th[id]; I.s[i] = ts[id]; tw[id] = th[id] = ts[id] = 0; }
        I.x = x; I.y = y; I.z = z;
      }
      for (let i = 0; i < I.ids.length; i++) { const id = I.ids[i]; if (I.w[i] > want[id]) want[id] = I.w[i]; if (I.h[i] > here[id]) here[id] = I.h[i]; seen[id] += I.s[i]; }
    }
    if (pin.on) {
      pin.gather();
      for (const c of pin.cells.keys()) if (c.rows && on(c)) scan(c.rows, pin.at[0], pin.at[1], pin.at[2], 0, 0, want, here);
    }
    for (const t of told) if (t.refs > 0) spot(t);
    looked = now; lx = eye[0]; lz = eye[2]; dirty = false;
  }
  /** Rows of a cell once its models are measured. */
  function rowsOf(c) {
    if (!c.own) return;
    if (!c.inst?.length) { c.rows = c.own; return; }
    c.rows = place(c.own, c.inst, (i) => (i < c.nModel ? models[c.modelBase + i]?.levels : null), c.grid);
  }

  function lower(t, to) {
    const c = clsOf(t);
    if (to >= c) return;
    move(t, c, to);
    t.mp.to = to; t.mp.since = -1;
    if (t.state !== LIVE) return; // fitted on arrival
    st.lowered++;
    if (H.lower) { if (!t.texLost) t.had = to; H.lower(t, to); } else if (!t.texLost) ask(t);
  }
  const heldOff = new Set(), asks = new WeakMap();
  function ask(t) { t.mp.busy = true; if (asks.get(t) === true) return; asks.set(t, true); queue.push(t); }
  /** Counts `t` at the class it shows. */
  function texKept(t) {
    const c = clsOf(t);
    if (c < 0 || !(t.had >= 0) || c === t.had || B.fixed) return;
    move(t, c, t.had);
    t.mp.to = t.had; t.mp.since = -1;
    t.mp.short = true;
  }
  /** A queued raise that cannot start now is given back, so that it is chosen again. */
  function putOff(t) {
    if (t.state !== LIVE || t.had === clsOf(t)) return;
    texKept(t);
    heldOff.add(t);
    st.putOff = (st.putOff ?? 0) + 1;
  }
  function lookOff() {
    for (const t of heldOff) {
      if (t.state !== LIVE || !t.refs) { heldOff.delete(t); continue; }
      if (coarse(t) || t.mp.busy) continue;
      heldOff.delete(t);
      if (t.had < 0 || B.fixed) { ask(t); pump(); }
      owed = true;
    }
  }
  function landed(t) {
    if (t.state !== LIVE || t.mp.owed || t.texLost) return;
    const c = clsOf(t);
    if (t.had === c) { t.mp.short = false; return; }
    if (t.had < 0 || (t.had > c && !H.lower)) { ask(t); return; }
    if (t.had > c) { H.lower(t, c); t.had = c; return; }
    texKept(t);
  }
  function pump() {
    const most = H.booting() ? 48 : FLYING;
    while (flying < most && queue.length) {
      const t = queue.shift();
      if (t.texLost || t.state !== LIVE || t.had === clsOf(t) || coarse(t)) { t.mp.busy = false; asks.delete(t); if (!t.texLost) putOff(t); H.idle?.(t); continue; }
      flying++;
      H.raising?.(t);
      const mine = {};
      asks.set(t, mine);
      H.reload(t, () => {
        flying--;
        if (asks.get(t) === mine) { asks.delete(t); t.mp.busy = false; landed(t); H.idle?.(t); }
        owed = true; pump(); H.changed();
      });
    }
  }
  const heapOf = () => {
    const heap = [];
    return {
      get size() { return heap.length; },
      push(v, t) { const e = [v, t]; let i = heap.push(e) - 1; while (i) { const j = (i - 1) >> 1; if (heap[j][0] <= v) break; heap[i] = heap[j]; i = j; } heap[i] = e; },
      pop() {
        const top = heap[0], e = heap.pop();
        if (heap.length) { let i = 0; for (;;) { let j = 2 * i + 1; if (j >= heap.length) break; if (j + 1 < heap.length && heap[j + 1][0] < heap[j][0]) j++; if (heap[j][0] >= e[0]) break; heap[i] = heap[j]; i = j; } heap[i] = e; }
        return top;
      },
    };
  };

  /**
   * Chooses each texture's class. A resident level counts for more than one still to be fetched, so levels stay
   * put unless another texture needs the room clearly more. Over budget, levels go one at a time from whichever
   * texture shows it least.
   */
  const setCut = (t, c) => { if (c < t.mp.cut) t.mp.freed = now; t.mp.cut = c; };
  function trim(live, hard) {
    m.fill(0);
    for (const t of live) tally(m, t, (t.mp.need = need(t)), 1);
    const full = alloc(m);
    st.demand = m.reduce((s, v, c) => s + v * PER[c], extra);
    const free = full <= budget * (k < 1 && !hard ? LOOSE : HIGH);
    m.fill(0);
    for (const t of live) {
      const p = t.mp, c = clsOf(t), res = t.state === LIVE || (t.state === LOADING && !p.waiting);
      // What is resident and still of some use is the starting point.
      p.res = res ? c : -1;
      let g = p.need;
      if (res && c > g && !hard) g = Math.min(c, need(t, STICK));
      else if (res && c < g && !hard && !free && need(t, 1 / ENTER) <= c) g = c;
      p.goal = g; tally(m, t, g, 1);
    }
    let sum = alloc(m);
    if (free && sum <= budget * HIGH) { for (const t of live) t.mp.cut = 0; k = 1; return; }
    const limit = budget * (free ? HIGH : (HIGH + LOOSE) / 2);
    if (sum > budget * HIGH) {
      const H2 = heapOf(), score = (t, c) => shows(t, c) * (c <= t.mp.res ? KEEP : 1);
      for (const t of live) if (t.mp.goal > 0) H2.push(score(t, t.mp.goal), t);
      while (sum > limit && H2.size) {
        const t = H2.pop()[1], c = t.mp.goal--;
        m[c]--; m[c - 1]++; sum = alloc(m);
        if (c > 1) H2.push(score(t, c - 1), t);
      }
    }
    for (const t of live) setCut(t, Math.max(0, t.mp.need - t.mp.goal));
    k = free ? 1 : Math.min(0.999, sum / full);
  }

  /** Brings what is held under `limit`, least visible first. */
  function squeeze(live, limit) {
    if (alloc(n) <= limit) return;
    const list = live.filter((t) => clsOf(t) > 0 && !t.mp.busy && !t.mp.waiting && !coarse(t));
    for (let round = 0; round < 3 && alloc(n) > limit; round++) {
      for (const t of list) t.mp.miss = clsOf(t) > 0 ? shows(t, clsOf(t)) : Infinity;
      list.sort((a, b) => a.mp.miss - b.mp.miss);
      for (const t of list) {
        if (alloc(n) <= limit) break;
        const c = clsOf(t), g = goalOf(t);
        if (c > 0 && (round > 0 || c > g)) lower(t, round > 0 ? c - 1 : g);
      }
    }
  }

  function choose(hard, keep) {
    if (B.fixed) return;
    const live = texs.filter((t) => t.refs > 0 && t.cls >= 0 && t.state !== 3);
    for (const t of live) weigh(t);
    trim(live, hard && !keep);
    const roomy = k === 1 && alloc(n) < budget * CALM;
    const ups = [], idle = [];
    for (const t of live) {
      const p = t.mp, c = clsOf(t), goal = p.goal;
      if (t.state === LOADING) { if (goal < c && !p.waiting) lower(t, goal); continue; }
      if (t.texLost) { if (t.state === LIVE && !p.busy && !coarse(t) && goal < c) lower(t, goal); continue; }
      if (t.state !== LIVE || p.busy || coarse(t)) continue;
      if ((p.hold > now || p.owed) && goal > c) continue;
      if (p.owed && goal < c && !H.lower) continue;
      const due = t.whole ? goal : Math.min(goal, classOf(here[t.id] * focal * 0.7));
      if (!hard && c < due) { if (!p.late) { p.late = true; st.late++; if (now - (p.freed ?? -99) < 3) st.back++; } } else p.late = false;
      if (p.hold > 0 && p.hold <= now) p.hold = 0;
      if (goal > c) { p.since = -1; ups.push(t); continue; }
      p.short = false;
      if (goal === c) { p.since = -1; continue; }
      if (p.cut) { lower(t, goal); continue; }
      if (p.since < 0) { p.since = now; p.spare = goal; }
      p.spare = Math.max(p.spare, goal);
      if (!roomy && now - p.since > PATIENCE) lower(t, p.spare); else idle.push(t);
    }
    squeeze(live, budget * 0.98);
    // The most visible shortfall goes first.
    for (const t of ups) t.mp.miss = shows(t, clsOf(t) + 1) * (t.mp.late ? 4 : 1);
    ups.sort((a, b) => b.mp.miss - a.mp.miss);
    const dt = Math.max(0, now - paid); paid = now;
    credit = Math.min(RATE * 2, credit + dt * RATE); flow = Math.min(FLOW * 2, flow + dt * FLOW);
    let left = hard ? Infinity : Math.min(Math.floor(credit), RATE - flying - queue.length);
    owed = false;
    let sorted = false;
    for (const t of ups) {
      if (left <= 0 || (!hard && flow <= 0)) { owed = true; break; }
      const c = clsOf(t), fitsIn = (q) => after(c, q) <= budget * HIGH, goal = t.mp.goal;
      let to = k < 1 || hard ? goal : Math.max(goal, need(t, AHEAD));
      if (to > goal && !fitsIn(to)) to = goal;
      if (!fitsIn(to)) {
        // Give up detail kept only out of patience, least missed first.
        if (!sorted) { sorted = true; for (const o of idle) o.mp.miss = shows(o, clsOf(o)); idle.sort((a, b) => b.mp.miss - a.mp.miss); }
        while (idle.length && !fitsIn(to)) { const o = idle.pop(); if (o.mp.since >= 0 && !o.mp.busy) lower(o, o.mp.goal); }
        while (to > c && !fitsIn(to)) to--;
      }
      if (to <= c) continue;
      move(t, c, to);
      t.mp.to = to; st.raised++; left--; credit = Math.max(0, credit - 1); if (!hard) flow -= size(t, to) - size(t, c);
      ask(t);
    }
    H.chose?.();
    st.short = 0;
    for (const t of live) if (clsOf(t) < t.mp.need) st.short++;
    st.scale = +k.toFixed(3);
    pump();
  }

  const around = nearby(cells, active, cfg.margin);

  return {
    stats: st,
    note: kept.note,
    /** Holds the finest exterior of `h.keys` as seen from `h.at`, or lets go with null (exitres-plan.js). */
    exitres(h) { pin.set(h); owed = dirty = true; lx = 1e9; },
    /** Whether a live texture may change class. */
    moves: (t) => !B.fixed && t.cls >= 0,
    pending: () => flying + queue.length,
    raised: () => st.raised,

    texKept,
    /** Takes back a queued raise of lost `t`. */
    texUnqueue(t) {
      if (asks.get(t) !== true) return;
      asks.delete(t);
      queue = queue.filter((q) => q !== t);
      t.mp.busy = false;
    },
    texRoom: () => ({ ok: alloc(n) <= budget * 0.98, used: used, freed: st.lowered + (st.unheld ?? 0) }),
    texLanded(t) { if (!asks.has(t) && !coarse(t)) { landed(t); if (queue.length) pump(); } },
    texRetry() { owed = true; looked = -1e9; },
    texWhole(t) {
      if (t.state !== LIVE || t.mp.busy) { H.unraised?.(t); return; }
      t.mp.busy = true; flying++;
      const mine = {};
      asks.set(t, mine);
      H.reload(t, () => {
        flying--;
        if (asks.get(t) === mine) { asks.delete(t); t.mp.busy = false; landed(t); H.idle?.(t); }
        owed = true; pump(); H.changed();
      });
    },
    texHeld: coarse,
    /** A texture is about to load for the first time. */
    admit(t) {
      if (t.cls < 0) return;
      if (t.spots) spot(t);
      weigh(t);
      if (!t.mp.surveyed) t.mp.cut = 0;
      t.mp.surveyed = false;
      let c = goalOf(t);
      if (!B.fixed) for (; c > 0; c--) { n[c]++; const s = alloc(n); n[c]--; if (s <= budget * 0.98) break; }
      t.mp.to = c; t.mp.since = -1; t.mp.late = false; t.mp.busy = false; t.mp.short = false;
      if (asks.get(t) !== true) asks.delete(t);
      heldOff.delete(t);
      take(t, c, 1);
    },
    /** Failed `t` is read again for the users it has. */
    readmit(t) {
      if (t.cls < 0) return;
      take(t, clsOf(t), -1);
      t.mp.surveyed = false;
    },
    /** The class a texture should have on arrival. */
    landing(t, c) { return Math.min(c, clsOf(t)); },
    settle(t) { if (t.had !== clsOf(t) || goalOf(t) > clsOf(t)) owed = true; },
    /** Bytes the banks need per byte planned for, copies and slack included. */
    overhead(o) { const b = (B.whole ?? B.tex) / Math.min(2.5, Math.max(1, o)); if (Math.abs(b - budget) > budget * 0.05) { budget = b; owed = true; } },
    /** The arenas are too broken up for what was planned. */
    cramp() { const was = space; space = Math.max(whole * 0.8, space - whole * 0.04); uncramp.cramped(was, now, space); st.cramped = (st.cramped ?? 0) + 1; st.space = space; st.uncramp = uncramp.stats; },
    /** Room in the arenas, for giving back what cramp() took. */
    arena(r) { uncramp.told(r, now); },
    zoom(f) { if (f > 0 && Math.abs(f - focal) > focal * 0.1) { focal = f; owed = true; } },
    /** The renderer stored another class than asked. */
    kept(t, c) { if (t.state === LIVE && !t.texLost) { t.had = t.mp.to = c; t.mp.hold = now + 10; st.refused = (st.refused ?? 0) + 1; } },
    /** The renderer could not lower a texture in place. */
    again(t) { if (t.texLost) return; if (t.state === LIVE && !t.mp.busy) { t.had = -1; ask(t); pump(); } else if (t.state === LIVE) t.had = -1; },

    /** A cell's geometry is in. */
    measured(c, r) {
      if (r.g) learn(c, r.g);
      if (r.ends && c.ends === undefined) c.band = r.ends;
      if (r.rows) { c.own = r.rows; c.inst = r.inst; }
      c.rows = c.own;
      if (c.own) scan(c.own, eye[0], eye[1], eye[2], ax, az, want, here);
    },
    /** Whether `c` is due from (x, z) at the present level distances. */
    wants: (c, x, z) => dist(c, x, z) < R(c),
    /** Chooses classes afresh, as at the end of a settle. */
    refresh() { count(); look(true); choose(true); count(); },
    /** A model's geometry is in. */
    model(m, got) {
      const g = [0, 0, 0, 0];
      got.forEach((r, i) => { if (!r) return; if (r.rows) m.levels[i].rows = r.rows; if (r.ends) m.levels[i].ends = r.ends.far; if (r.g) for (let j = 0; j < 3; j++) g[j] += r.g[j]; });
      if (got.some((r) => r?.g)) learn(m, g);
      for (const c of m.by ?? []) if (c.inst?.length && c.models.includes(m.id)) {
        const mine = [];
        for (let i = 0; i < c.inst.length; i += 7) if (c.modelBase + c.inst[i + 4] === m.id) for (let j = 0; j < 7; j++) mine.push(c.inst[i + j]);
        scan(place(new Float32Array(0), mine, () => m.levels, c.grid), eye[0], eye[1], eye[2], ax, az, want, here);
      }
    },
    /** Whether missing levels of a model that cell c uses fit now. */
    modelRoom(c, g, counted) {
      if (opening?.()?.holding || H.full(c)) return false;
      if (reach < 1 && !pin.has(c) && rank(c) >= reach * 0.97) return false;
      if (!counted) count();
      return fits(g);
    },
    /** Level k of model m came back. */
    modelMend(m, k, r) {
      const l = m.levels[k];
      if (r.rows) l.rows = r.rows;
      if (r.ends) l.ends = r.ends.far;
      if (r.g && m.real) for (let i = 0; i < 3; i++) m.g[i] += r.g[i];
      for (const c of active) {
        if (!c.placed || !c.inst?.length || !c.models?.includes(m.id)) continue;
        rowsOf(c);
        if (c.rows) scan(c.rows, eye[0], eye[1], eye[2], ax, az, want, here);
      }
      dirty = owed = true;
    },
    /** The renderer holds nothing of level k of model m. */
    modelLost(m, k) {
      const g = m.levels[k].g;
      if (g && m.real) for (let i = 0; i < 3; i++) m.g[i] = Math.max(0, m.g[i] - g[i]);
    },
    uses(c, m) { (m.by ??= new Set()).add(c); },
    /** Whether a cell whose real size is now known may stay. */
    keep(c) {
      if (c.counted) return true;
      c.counted = true;
      for (let i = 0; i < 4; i++) geo[i] += c.g[i] - (c.est?.[i] ?? 0);
      for (const i of c.models) { const M = models[i]; if (M.g && !M.in) { M.in = true; kept.mark(M); for (let j = 0; j < 3; j++) geo[j] += gOf(M, j); } }
      if (sum(geo) <= space * 1.04 && geo[3] <= room[3] * 1.05) return true;
      count();
      if (sum(geo) <= space * 1.04 && geo[3] <= room[3] * 1.05) return true;
      endsOf(c);
      while (over() && coarsen(c)) if (c.d >= R(c) + cfg.margin && !pin.has(c)) { st.thinned++; return false; }
      if (!over()) return true;
      // Cells that matter less make way; failing that this one waits.
      const V = [...active].filter((v) => v !== c && (v.state === LOADING || v.state === LIVE) && rank(v) * SWAP > rank(c)).sort((p, q) => rank(q) - rank(p));
      while (V.length && over()) { for (let j = 0; j < 4 && V.length; j++) { const v = V.shift(); if (H.stop(v) !== false) { reach = Math.min(reach, rank(v)); st.cut++; } } count(); }
      easedG = now; dirty = true;
      if (!over() || pin.has(c)) return true;
      reach = Math.max(0.1, Math.min(reach, rank(c))); st.cut++;
      return false;
    },
    /** All of a cell's dependencies are known. */
    ready(c) {
      for (const m of c.models) models[m].by?.delete(c);
      c.uses = c.models;
      if (c.ends === undefined) endsOf(c);
      if (!c.placed || !c.rows || c.rows === c.own) { rowsOf(c); c.placed = true; }
      dirty = true;
    },
    gone(c) { st.unheld = (st.unheld ?? 0) + 1; c.counted = false; for (const m of c.models ?? []) models[m].by?.delete(c); },
    /** Whether `c` is within its own reach from the eye. */
    due: (c) => dist(c, eye[0], eye[2]) < R(c) + cfg.margin,
    /** Whether a cell must be measured. */
    fresh: (c) => !c.own,

    /** Chooses the shared scale before held-back textures load. */
    survey() {
      for (const c of active) if (c.state === LOADING && c.inst?.length) rowsOf(c);
      look();
      const live = texs.filter((t) => t.refs > 0 && t.cls >= 0 && t.state !== 3);
      for (const t of live) weigh(t);
      if (!B.fixed) {
        trim(live, true);
        const mix = [0, 0, 0, 0];
        for (const t of live) { if (t.mp.waiting) t.mp.surveyed = true; mix[goalOf(t)]++; }
        // A staged first load brings the rest of what is in reach soon after.
        const O = opening();
        if (O?.holding) {
          const later = new Set();
          for (const c of cells) if (c.list.length && dist(c, eye[0], eye[2]) < c.reach + cfg.margin) for (const i of c.list) { const t = texs[i]; if (!t.refs && t.cls >= 0) later.add(t); }
          const more = [0, 0, 0, 0];
          for (const t of later) { if (t.spots) spot(t); more[need(t)]++; }
          // Over budget the final mix is unknown until then.
          if (alloc(mix.map((v, c) => v + more[c])) <= budget * HIGH) for (let c = 0; c < 4; c++) mix[c] += more[c];
        }
        H.mix?.(mix);
      }
      count();
    },
    /** `survey` before the geometry is in, over what is held and `more`. Returns the textures it chose for. */
    foresee(more) {
      for (const c of active) if (c.state === LOADING && c.inst?.length) rowsOf(c);
      look();
      const live = texs.filter((t) => t.refs > 0 && t.cls >= 0 && t.state !== 3), set = new Set(live), out = [];
      for (const t of more) if (!set.has(t) && t.cls >= 0 && t.state !== 3) { set.add(t); live.push(t); if (t.spots) spot(t); }
      for (const t of live) weigh(t);
      if (!B.fixed) {
        trim(live, true);
        for (const t of live) if (t.mp.waiting || t.state === IDLE || t.parked) { t.mp.surveyed = true; out.push(t); }
      }
      count();
      return out;
    },
    /** Once everything asked for at a settle is in, shares the budget out again. */
    finish() {
      count(); look(true);
      // Keep the levels just chosen, so that arriving does not reshuffle them.
      if (k < 1) for (const t of texs) if (t.refs > 0 && t.state === LIVE && t.cls >= 0 && !(t.lsoft && t.raw === undefined) && !t.mp.short && !t.mp.owed) t.mp.cut = Math.max(t.mp.cut, need(t) - clsOf(t));
      choose(true, k < 1); count(); report();
    },

    plan(x, y, z, vx, vz, t, { lead: secs, rate, jump, dir, hold }) {
      now = t;
      // While the camera only passes through, detail stays as it is.
      if (hold && !jump && looked > -1e8) [x, y, z] = eye;
      eye = [x, y, z];
      if (pin.on && Math.hypot(pin.at[0] - x, pin.at[2] - z) > ADRIFT) pin.set(null);
      if (jump) { st.jumps++; k = 1; reach = 1; for (const t of texs) t.mp.cut = 0; if (H.lod) { li = 0; show(1); } }
      let speed = Math.hypot(vx, vz);
      const moving = !hold && speed > 0.8 && secs > 0, ux = moving ? vx / speed : 0, uz = moving ? vz / speed : 0;
      speed = Math.min(speed, B.speed);
      const ahead = moving ? Math.min(speed * secs, 300) : 0, most = moving ? Math.min(speed * (secs + 6), 400) : 0, pace = Math.max(speed, 8);
      const soon = Math.min(speed * SOON, FURTHEST);
      // Even standing, a few metres of slack keep the first steps sharp.
      lead = B.lead ?? REST;
      if (dir) { fx = dir[0]; fz = dir[1]; }
      ax = clampX(x + ux * soon) - x; az = clampZ(z + uz * soon) - z;
      if (!moving) ax = az = 0;
      const start = [], spare = [];
      if (space < whole) {
        let owed = 0;
        for (const c of active) if (c.state === LOADING) owed += sum(cost(c));
        space = uncramp.recover(space, now, sum(geo), owed, x, z);
        st.space = space;
      } else if (st.cramped) uncramp.recover(space, now, 0, 0, x, z);
      const roomy = li === 0 && reach === 1 && sum(geo) < space * ROOMY && geo[3] < room[3] * ROOMY;
      const O = opening();
      let some = around(x, z, O);
      if (pin.on) { const more = [...pin.cells.keys()].filter((c) => c.state === IDLE && !some.includes(c)); if (more.length) some = some.concat(more); }
      for (let i = 0; i < some.length; i++) {
        const c = some[i], far = R(c), edge = far + cfg.margin;
        const pinned = pin.has(c);
        if (!pinned && O?.holds?.(c)) continue;
        const wanted = pinned || !!O?.wants?.(c);
        if (!wanted && c.state === IDLE && !O?.ahead?.(c) && (Math.abs(x - c.x) - c.half >= edge + most || Math.abs(z - c.z0) - c.half >= edge + most)) continue;
        const d = (c.d = dist(c, x, z));
        let near = d, hit = d < edge || wanted ? 0 : -1, lag = 0;
        if (moving && d < edge + most) {
          lag = Math.min(6, (2 * c.weight) / rate);
          // `near` matters only for cells not yet in reach.
          const far = Math.min(most, ahead + speed * lag), steps = hit < 0 ? Math.ceil(far / 16) : 0;
          for (let s = 1; s <= steps; s++) {
            const a = (far * s) / steps, q = dist(c, clampX(x + ux * a), clampZ(z + uz * a));
            if (q < near) near = q;
            if (hit < 0 && q < edge) hit = a;
          }
        }
        if (hit < 0 && O?.ahead?.(c) && (c.state === IDLE || (li === 0 && reach === 1))) hit = 0;
        if (hit >= 0) {
          c.prio = d < far ? -20 + rank(c) : moving ? (hit + cfg.margin) / pace - lag : 0.5;
          if (c.state === IDLE) start.push(c);
          else if (c.state === LOADING) H.hurry(c);
        } else if (c.state !== IDLE) {
          const along = (c.x - x) * ux + (c.z0 - z) * uz;
          let keep = cfg.margin + (moving && along < 0 ? cfg.behind : cfg.keep);
          // A turn or a bend soon brings such cells back.
          if (roomy) keep = Math.max(keep, cfg.margin + Math.max(LINGER, far * LINGER_SHARE));
          if (O?.keeps?.(c)) continue;
          if (near >= far + keep || jump) H.stop(c);
          else { c.slack = near - far; spare.push(c); }
        }
      }
      count();
      spare.sort((a, b) => b.slack - a.slack);
      let s0 = 0;
      const shed = () => {
        if (s0 >= spare.length) return false;
        for (let n = 0; n < 6 && s0 < spare.length; n++) { if (H.stop(spare[s0++]) !== false) st.shed++; }
        count(); dirty = true;
        return true;
      };
      for (const c of start) {
        const r = O?.rank?.(c) ?? -1;
        if (O?.ahead?.(c) && c.d >= R(c) + cfg.margin) c.prio = -18 + Math.min(1, c.d / 400);
        else if (r >= 0 && c.prio < -18) c.prio = -20 + r * 0.3 + Math.min(1, c.d / 250) * 0.3;
      }
      if (O?.prio) for (const c of start) c.prio = O.prio(c) ?? c.prio;
      start.sort((a, b) => a.prio - b.prio);
      if (heldOff.size) lookOff();
      const due = jump || now - looked > EVERY || Math.hypot(x - lx, z - lz) > STEP || ((dirty || owed) && now - looked > 0.3);
      const hard = jump;
      // Over budget, coarser levels take over sooner. Past that, every cell's reach shrinks by the same share.
      const load = () => Math.max(sum(geo) / space, geo[3] / room[3]);
      while (over() && shed());
      while (over() && coarsen());
      if (over()) {
        const V = [...active].filter((c) => c.state === LOADING || c.state === LIVE).sort((p, q) => rank(q) - rank(p));
        let i = 0;
        while (load() > 0.97 && i < V.length) {
          for (let j = 0; j < 4 && i < V.length; j++, i++) { if (H.stop(V[i]) !== false) { reach = Math.min(reach, rank(V[i])); st.cut++; } }
          count();
        }
        reach = Math.max(0.1, reach); easedG = now; dirty = true;
      } else if (reach < 1 && now - easedG > 3 && load() < 0.9) { reach = Math.min(1, reach * 1.05); easedG = now - 2; }
      else if (li > 0 && reach === 1 && now - lodAt > 5 && shown === lods[li]) {
        // What the next finer step would bring back.
        let more = 0;
        for (const c of some) if (c.state === IDLE) { const d = dist(c, x, z); if (d < reachAt(c, lods[li - 1]) + cfg.margin) more += sum(cost(c)); }
        if (sum(geo) + more < space * 0.92) { li--; lodAt = now; }
        else lodAt = now - 3;
      }

      st.held = 0;
      for (const c of start) {
        if (pin.has(c)) {
          if (H.full(c)) break;
          c.est = [0, 1, 2, 3].map((i) => gOf(c, i));
          for (let i = 0; i < 4; i++) geo[i] += add[i];
          for (const m of c.uses ?? []) { models[m].in = true; kept.mark(models[m]); }
          H.start(c);
          continue;
        }
        const must = c.d < R(c) + cfg.margin || !!opening()?.wants?.(c);
        if (reach < 1 && (!must || rank(c) >= reach * 0.97)) { if (!O?.ahead?.(c) || must) st.held++; continue; }
        // Lookahead leaves some room for what is needed now.
        const share = must ? 1 : O?.ahead?.(c) ? 0.9 : 0.95;
        while (!fits(cost(c), share) && shed());
        if (must && c.d < R(c)) while (!fits(cost(c)) && coarsen()) if (c.d >= R(c)) break;
        if (c.d >= R(c) + cfg.margin && !opening()?.wants?.(c) && (must || c.d >= R(c) + cfg.margin + most) && !O?.ahead?.(c)) continue;
        if (!fits(cost(c), share)) {
          if (must || !O?.ahead?.(c)) st.held++;
          if (must && c.d < R(c)) {
            // Make room by giving up what matters clearly less.
            const V = [...active].filter((v) => (v.state === LOADING || v.state === LIVE) && rank(v) * SWAP > rank(c)).sort((p, q) => rank(q) - rank(p));
            if (!V.length) { reach = Math.max(0.1, Math.min(reach, rank(c))); easedG = now; continue; }
            while (V.length && !fits(cost(c))) { for (let j = 0; j < 3 && V.length; j++) { const v = V.shift(); if (H.stop(v) !== false) { reach = Math.min(reach, rank(v)); st.cut++; } } count(); }
            easedG = now; dirty = true;
            if (!fits(cost(c))) { reach = Math.max(0.1, Math.min(reach, rank(c))); continue; }
          } else continue;
        }
        if (H.full(c)) break;
        c.est = [0, 1, 2, 3].map((i) => gOf(c, i));
        for (let i = 0; i < 4; i++) geo[i] += add[i];
        for (const m of c.uses ?? []) { models[m].in = true; kept.mark(models[m]); }
        H.start(c);
      }
      st.reach = +reach.toFixed(2);
      // Finer levels return only once their cells are in.
      if (shown > lods[li]) {
        let wait = false;
        for (const c of active) if (c.state === LOADING && c.d < R(c)) { wait = true; break; }
        if (!wait && !start.some((c) => c.state === IDLE && c.d < R(c))) show(lods[li]);
      }
      // With nothing started the counts above still hold.
      if (due && !hold) { if (start.length) count(); look(hard); choose(hard); count(); }
      else if (start.length) count();
      if (over() || used > budget) st.over++;
      report();
    },
  };

  function report() {
    st.geo = sum(geo); st.peakGeo = Math.max(st.peakGeo, st.geo);
    st.tex = used; st.peakTex = Math.max(st.peakTex, used);
  }
}

// Wrapped here, so that mqkeep.js, where it is present, stays outside and keeps its order.
export const plainGovern = govern;
govern = landmarks(govern);
