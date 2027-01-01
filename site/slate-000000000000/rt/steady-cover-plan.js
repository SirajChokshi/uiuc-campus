// Planner side of the rule that nothing is hidden until its replacement is ready.
// It knows which cells are ready, cuts coarse cells along finer ones and keeps the last ready level of every place
// when the engine evicts.
//
// Shrubs and flowerbeds have no far level, so both of their levels could be absent when a car arrived. Their
// coarsest level now loads ahead of the car, behind nearby roads, walls and trees, and a resident plant level stays
// until another level draws the same plants.
import { coverIndex, lastReady } from './steady-cover-index.js';
import { coverPlan } from './steady-cover-split-plan.js';

const LOADING = 1, LIVE = 2;
let I = null, ready = null, gen = null, plants = null, steer = null, registered = null, refused = null, onRefused = null;
/** The keeper of rt/steady-keep.js where the planner has one. */
const keeper = () => globalThis.__steadyKeepOf?.() ?? null;
const SHRUB = /(^|[-_.:])(plants?|shrubs?|bush(es)?|hedges?|flora|growth|crops?|flowerbeds?|grass|mulch|weeds?|ivy)($|[-_.:])/i;
/** Opts shrubs in where they are not. The keeper replaces a registration with the next, so one already there stays. */
function register(K) {
  // Before the keeper exists it cannot tell what is registered.
  if (!K?.register || (K.owned === 0 && K.stats && K.stats.refused === undefined)) return;
  const id = plants.probe;
  if (id < 0 || !K.owns) {
    if (registered === K) return;
    if (!globalThis.__steadyShrubs) { K.register('shrub'); globalThis.__steadyShrubs = true; }
    registered = K;
    return;
  }
  if (K.owns(id) || (registered === K && id === plants.unowned)) return;
  K.register('shrub');
  globalThis.__steadyShrubs = true;
  registered = K;
  if (!K.owns(id)) plants.unowned = id;
}
const st = { kept: 0, plantsKept: 0, plantsAhead: 0 }, bare = new Set();

const PLANTS = /plant|flora|shrub|bush|hedge|flower/;
/** Metres beyond its reach that a plant root loads all around, seconds and metres looked ahead, and slack before it goes. */
const AROUND = 80, SECS = 16, FURTHEST = 390, SLACK = 60, CLOSE = 20;
/** Metres within which roads, walls and trees load before plants. */
const FIRST = 120;
/** Priorities. The governor's reads begin at -20.02, landmarks' end before -20.05 and a landing's at -40. The geometry
 * of a cell reads 0.02 ahead of it, so these stay behind every landmark. */
const LEAD = -20.029, ROOT = -20.0265, FINE = -20.0225, SPREAD = 0.0018;
/** Landmarks with nothing drawn, where the governor alone orders them. Behind the coarsest levels of roam-landmarks.js. */
const BARE = -20.39, BARE_SPREAD = 0.05;
const LANDMARK = /hero|landmark/;

/** Whether cell `c` of a cover index holds shrubs or flowerbeds. */
export const isPlantCell = (c) => !!c && c.layer.kind === 'trees' && !c.part && !c.shade && !c.side && (PLANTS.test(c.tier) || PLANTS.test(String(c.chain ?? '')));

/** Plant cells of `I`. roots: the coarsest level of each place. up, down: id -> coarser and finer plant cells. */
export function plantCells(I) {
  const all = new Set(), roots = [], up = new Map(), down = new Map();
  for (const c of I.cells) if (isPlantCell(c)) all.add(c.id);
  const walk = (id, next) => {
    const seen = new Set(), todo = [...next(id)];
    while (todo.length) {
      const k = todo.pop();
      if (k === id || seen.has(k) || !all.has(k)) continue;
      seen.add(k);
      todo.push(...next(k));
    }
    return [...seen];
  };
  for (const id of all) {
    const u = walk(id, I.coarse);
    up.set(id, u); down.set(id, walk(id, I.fine));
    if (!u.length) roots.push(id);
  }
  const probe = roots.find((id) => SHRUB.test(I.cells[id].tier) && !I.cells[id].layer.empty && !/indoor|interior|inside|shadow|shade|cast|glow|sign|relief/i.test(`${I.cells[id].layer.name} ${I.cells[id].tier}`)) ?? -1;
  return { all, roots, up, down, probe, unowned: -1 };
}

/** The levels of every landmark, coarsest first. */
function landmarkLevels(I) {
  const by = new Map();
  for (const c of I.cells) {
    if (c.part || c.side || !LANDMARK.test(c.layer.name ?? '') || !(c.e.len > 0)) continue;
    const roots = I.root(c.id), k = Math.min(...roots), rank = roots.includes(c.id) ? 1e3 : c.rank;
    const b = by.get(k) ?? by.set(k, new Map()).get(k);
    (b.get(rank) ?? b.set(rank, []).get(rank)).push(c.id);
  }
  return [...by.values()].map((b) => [...b.keys()].sort((p, q) => q - p).map((k) => b.get(k)));
}

export function coverBegin(layers, on) {
  I = on ? coverIndex(layers) : null;
  ready = I && new Uint8Array(I.cells.length);
  gen = I && new Uint32Array(I.cells.length);
  plants = I && plantCells(I);
  st.kept = st.plantsKept = st.plantsAhead = 0;
  steer?.undo();
  steer = null;
  refused = I && new Uint8Array(I.cells.length);
  bare.clear();
  coverPlan(I ? () => (id) => I.split(id) : null);
}

export const coverOf = () => I;
export const coverStats = () => { steer?.hurry(); return { ...st }; };

/** The number of the load of cell `id` the planner sends now. */
export const coverGen = (id) => gen[id];

/**
 * m: { ready: [id, gen, ...], gone: [id, gen, ...] } from the main thread.
 * Only the main thread knows what is on the GPU. An answer about an earlier load of the cell is ignored.
 */
export function coverTold(m) {
  if (ready) {
    const r = m.ready ?? [], g = m.gone ?? [];
    for (let i = 0; i < r.length; i += 2) if (gen[r[i]] === r[i + 1]) ready[r[i]] = 1;
    for (let i = 0; i < g.length; i += 2) if (gen[g[i]] === g[i + 1]) ready[g[i]] = 0;
  }
  const f = m.refused;
  const ids = [];
  for (let i = 0; i < (f?.length ?? 0); i += 2) {
    const id = f[i];
    if (ready) {
      if (gen[id] !== f[i + 1] || refused[id]) continue;
      refused[id] = 1; ready[id] = 0;
    } else bare.add(id);
    ids.push(id);
  }
  if (ids.length) onRefused?.(ids);

  if (m.play === undefined) return;
  if (!ready) return;
  if (m.play) heard.released = true;
  if (!heard.init) {
    heard.booting = !m.play;
    heard.scaled = !!m.scaled;
  }
  heard.playing = !!m.play && !heard.booting;
  steer?.hear();
}

export function coverGone(id) {
  bare.delete(id);
  if (!ready) return;
  ready[id] = 0; refused[id] = 0; gen[id]++;
  steer?.gone(id);
}

/** Whether the renderer found no room for cell `id`. */
export const coverRefused = (id) => (ready ? !!refused[id] : bare.has(id));

/** `f(ids)` hears of the cells the renderer found no room for. */
export const coverOnRefused = (f) => { onRefused = f; };

/** Whether cell `id` is ready to draw. */
export const coverReady = (id) => !!ready?.[id];

/**
 * Whether evicting `id` would leave a place in reach with no ready level.
 * live(id): whether the planner holds it. inReach(id): whether it would be drawn.
 */
export function coverLast(id, live, inReach) {
  return !!I && lastReady(I, id, (k) => live(k) && ready[k] === 1, inReach);
}

const spot = (x, z) => (Math.round(x * 5) + 100000) * 200000 + Math.round(z * 5) + 100000;
const gap = (c, x, z) => Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z0) - c.half, 0));
const whole = (c) => !c.allModels || !c.models || c.models.length >= c.allModels.length;

/** Where the plants of a loaded cell stand. */
function spotsOf(c) {
  const a = c.inst;
  if (!a?.length) return null;
  if (c.plantSpots?.of === a) return c.plantSpots.set;
  const set = new Set();
  for (let i = 0; i < a.length; i += 7) set.add(spot(a[i], a[i + 2]));
  c.plantSpots = { of: a, set };
  return set;
}

/** What the planner was told, kept for every guard made later. */
const heard = { led: false, chose: -1, worker: false, init: false, staged: false, scaled: false, released: false, booting: true, playing: false, x: 0, z: 0, t: -1, vx: 0, vz: 0 };
function moved(x, z, t, jump) {
  const dt = t - heard.t, d = Math.hypot(x - heard.x, z - heard.z);
  if (jump || heard.t < 0 || d > 60) heard.vx = heard.vz = 0;
  else if (dt > 0.01) { const k = 1 - Math.exp(-dt / 0.4); heard.vx += ((x - heard.x) / dt - heard.vx) * k; heard.vz += ((z - heard.z) / dt - heard.vz) * k; }
  heard.x = x; heard.z = z; heard.t = t;
}
function hear(m) {
  if (!m || typeof m !== 'object') return;
  if (m.op === 'init') {
    Object.assign(heard, { init: true, staged: !!m.cfg?.opening && !m.cfg.opening.only, scaled: !!m.cfg?.preset, released: false, booting: true, playing: false, x: m.x, z: m.z, t: m.t ?? 0, vx: 0, vz: 0 });
  } else if (m.op === 'boot-release') { heard.released = true; if (!heard.booting) heard.playing = true; }
  else if (m.op === 'boot') { heard.booting = !!m.on; heard.playing = !heard.booting && (heard.released || !heard.staged); }
  else if (m.op === 'eye') {
    moved(m.x, m.z, m.t, m.jump || m.hop);
    if (!heard.playing) return;
  } else return;
  steer?.hear();
}

/** The planner's messages are read before it acts on them, so that a plan sees the new place. */
function listen() {
  if (typeof globalThis.addEventListener !== 'function' || typeof globalThis.document !== 'undefined') return;
  globalThis.addEventListener('message', (e) => {
    if (e.data?.op === 'init' && e.data.cfg) heard.worker = true;
    if (heard.worker) hear(e.data);
  });
}
listen();

/** Where the planner runs outside a worker, the main thread tells it of the car and of travels. */
const follow = (x, z, t, on) => {
  if (heard.init) return;
  heard.led = true;
  const jumped = Math.hypot(x - heard.x, z - heard.z) > 60;
  if (jumped) moved(x, z, t, true);
  else if (t - heard.t > 0.01) moved(x, z, t, false);
  const playing = on && heard.released;
  if (!jumped && playing === heard.playing && heard.booting === !on && (!playing || t - heard.chose < 0.1)) return;
  heard.booting = !on;
  heard.playing = playing;
  heard.chose = t;
  steer?.hear();
};

function plantSteer(cells, eye, keepOf) {
  const P = plants, roots = P.roots.map((id) => cells[id]), fines = [...P.all].filter((id) => P.up.get(id).length).map((id) => cells[id]);
  const want = new Uint8Array(cells.length), rank = new Map(), asked = new Set(), leads = [], merged = new Set();
  for (const c of I.cells) {
    if (c.part || c.shade || c.side || P.all.has(c.id)) continue;
    if ((c.layer.ground || c.layer.kind === 'trees' || c.layer.kind === 'buildings') && !LANDMARK.test(c.layer.name ?? '') && c.chain !== null && (!c.coarse.length || (c.layer.kind === 'trees' && c.tier === 'far'))) leads.push(cells[c.id]);
  }
  // Merged plants of the coarser level stand at other spots, so the finer level has to come for them.
  for (const c of fines) if (I.cells[c.id].e.clusters > 0 && !(I.cells[c.id].e.insts > 0)) merged.add(c.id);
  let x = 0, z = 0, vx = 0, vz = 0, playing = false, leading = false, at = -1e9;
  const undo = [];
  const restore = (c, k, was, v) => {
    if (was) Object.defineProperty(c, k, 'value' in was ? { ...was, value: v } : was);
    else if (v === undefined) delete c[k];
    else Object.defineProperty(c, k, { configurable: true, enumerable: true, writable: true, value: v });
    if (was && !('value' in was)) c[k] = v;
  };

  const isReady = (k) => cells[k].state === LIVE && ready[k] === 1 && whole(cells[k]);
  const dist = (c) => gap(c, x, z);
  const along = (c, far) => {
    const s = Math.hypot(vx, vz) || 1, ux = vx / s, uz = vz / s;
    const u = Math.max(0, Math.min(far, (c.x - x) * ux + (c.z0 - z) * uz));
    return Math.min(gap(c, x + ux * u, z + uz * u), gap(c, x + ux * far, z + uz * far));
  };
  const baked = (c) => c.plantReach ?? c.reach;

  /** Whether another ready level draws every plant of `c` that is in reach. */
  function replaced(c) {
    const up = P.up.get(c.id), down = P.down.get(c.id);
    const others = up.filter(isReady);
    if (!others.length) {
      if (!down.length) return false;
      for (const k of I.fine(c.id)) if (P.all.has(k) && !isReady(k) && dist(cells[k]) < baked(cells[k])) return false;
      others.push(...down.filter(isReady));
      if (!others.length) return false;
    }
    const mine = spotsOf(c);
    if (!mine) return true;
    const theirs = others.map((k) => spotsOf(cells[k])).filter(Boolean);
    if (!theirs.length) return true;
    const a = c.inst, far = Math.max(baked(c), ...up.map((k) => baked(cells[k])));
    for (let i = 0; i < a.length; i += 7) {
      if (Math.hypot(a[i] - x, a[i + 2] - z) > far) continue;
      const k = spot(a[i], a[i + 2]);
      if (!theirs.some((s) => s.has(k))) return false;
    }
    return true;
  }

  const hold = (c) => {
    // A refused cell draws nothing and has to go before it can be tried again.
    if (refused[c.id]) return false;
    const root = !P.up.get(c.id).length, K = keepOf();
    if (K?.overridden?.(c.id)) return false;
    const shared = !!K?.owns?.(c.id);
    if (c.state === LOADING) return shared ? K.mayDrop?.(c.id, 'away') === false : !!want[c.id] && (root || merged.has(c.id));
    if (c.state !== LIVE) return false;
    const last = (dist(c) < baked(c) || P.up.get(c.id).some((k) => dist(cells[k]) < baked(cells[k]))) && (merged.has(c.id) || !replaced(c));
    if (last) return true;
    if (shared) return K.mayDrop?.(c.id, 'away') === false;
    if (root && heard.released && !playing && dist(c) < baked(c) + AROUND) return true;
    if (want[c.id] && root) return true;
    // The last ready root keeps the plant models that stand in elsewhere.
    if (root && playing && isReady(c.id) && I.cells[c.id].e.insts > 0 && !roots.some((o) => o !== c && I.cells[o.id].e.insts > 0 && isReady(o.id))) return true;
    return dist(c) < baked(c);
  };

  // The governor starts a cell once it is in reach, so a wanted cell is held in reach. What it draws stays as baked.
  const define = (c) => {
    let prio = c.prio, reach = c.reach, ends = c.ends;
    const was = ['prio', 'reach', 'ends'].map((k) => Object.getOwnPropertyDescriptor(c, k));
    Object.defineProperty(c, 'prio', { configurable: true, enumerable: true, get: () => { if (!heard.worker) api.here(); return Math.min(prio, rank.get(c.id) ?? Infinity); }, set: (v) => { prio = v; } });
    Object.defineProperty(c, 'plantReach', { configurable: true, get: () => reach });
    Object.defineProperty(c, 'reach', { configurable: true, enumerable: true, get: () => { if (!heard.worker) api.here(); return want[c.id] && reach > 0 ? Math.max(reach, (dist(c) + 1) * 1.5) : reach; }, set: (v) => { reach = v; } });
    Object.defineProperty(c, 'ends', { configurable: true, enumerable: true, get: () => (want[c.id] && ends !== undefined && (c.presetTold || !heard.scaled) ? Math.max(ends, (dist(c) + 1) * 1.5) : ends), set: (v) => { ends = v; } });
    undo.push(() => {
      delete c.plantReach;
      delete c.plantSpots;
      restore(c, 'prio', was[0], prio); restore(c, 'reach', was[1], reach); restore(c, 'ends', was[2], ends);
    });
  };
  for (const c of roots) define(c);
  for (const c of fines) define(c);
  for (const c of leads) {
    let prio = c.prio;
    const was = Object.getOwnPropertyDescriptor(c, 'prio');
    Object.defineProperty(c, 'prio', {
      configurable: true, enumerable: true,
      get: () => { if (!leading) return prio; const d = dist(c); return d < FIRST ? Math.min(prio, LEAD + (SPREAD * d) / FIRST) : prio; },
      set: (v) => { prio = v; },
    });
    undo.push(() => restore(c, 'prio', was, prio));
  }

  const marks = landmarkLevels(I).map((l) => l.map((ids) => ids.map((id) => cells[id]))), bare = new Map();
  for (const l of marks) for (const ids of l) for (const c of ids) {
    if (P.all.has(c.id)) continue;
    let prio = c.prio;
    const was = Object.getOwnPropertyDescriptor(c, 'prio');
    Object.defineProperty(c, 'prio', {
      configurable: true, enumerable: true,
      // A landmark the opening put off stays put off.
      get: () => (prio < 0 && bare.has(c.id) ? Math.min(prio, bare.get(c.id)) : prio),
      set: (v) => { prio = v; },
    });
    undo.push(() => restore(c, 'prio', was, prio));
  }
  const drawn = (c) => c.state === LIVE && ready[c.id] === 1;

  function choose() {
    rank.clear();
    bare.clear();
    leading = false;
    if (!playing) { want.fill(0); return; }
    keepOf();
    const far = Math.min(FURTHEST, Math.hypot(vx, vz) * SECS);
    // Standing, the governor's own reach is enough.
    const around = far > 20 ? AROUND : 20;
    for (const c of roots) {
      const edge = baked(c) + around + (want[c.id] ? SLACK : 0);
      const near = Math.abs(c.x - x) - c.half < edge + far && Math.abs(c.z0 - z) - c.half < edge + far && (dist(c) < edge || (far > 0 && along(c, far) < edge));
      want[c.id] = near ? 1 : 0;
      if (!near || c.state === LIVE || c.state === 3) continue;
      if (c.state === 0 && keepOf()?.mayStart?.(c.id) === false) { want[c.id] = 0; continue; }
      const down = P.down.get(c.id);
      if (down.length && down.every(isReady)) continue;
      rank.set(c.id, ROOT + SPREAD * Math.min(1, dist(c) / 600));
      leading = true;
    }
    const soon = far * 0.5;
    for (const c of fines) {
      const edge = baked(c) + (far > 20 ? CLOSE : merged.has(c.id) ? 60 : 0) + (want[c.id] ? SLACK * 0.5 : 0), ahead = merged.has(c.id) ? far : soon;
      const near = Math.abs(c.x - x) - c.half < edge + ahead && Math.abs(c.z0 - z) - c.half < edge + ahead && (dist(c) < edge || (ahead > 0 && along(c, ahead) < edge));
      const bare = merged.has(c.id) || !P.up.get(c.id).some((k) => cells[k].state === LIVE);
      // Where the coarser level is drawn, the governor keeps its own order.
      want[c.id] = near && (bare || (want[c.id] && c.state !== 0)) ? 1 : 0;
      if (!near || !bare || c.state === LIVE || c.state === 3) continue;
      if (c.state === 0 && keepOf()?.mayStart?.(c.id) === false) { want[c.id] = 0; continue; }
      rank.set(c.id, (merged.has(c.id) ? ROOT + SPREAD : FINE) + SPREAD * Math.min(1, dist(c) / 300));
      leading = true;
    }
    if (!leading) return;
    for (const l of marks) {
      if (l.some((ids) => ids.every(drawn))) continue;
      const share = Math.min(...l[0].map((c) => dist(c) / Math.max(c.reach, 1)));
      if (share >= 1) continue;
      const next = l.find((ids) => !ids.some((c) => c.state === 3));
      for (const c of next ?? []) if (c.state !== LIVE) bare.set(c.id, BARE + BARE_SPREAD * share);
    }
  }

  const api = {
    hold,
    hear() { place(); playing = heard.playing; choose(); },
    undo() { for (const f of undo.splice(0)) f(); },
    gone(id) { if (P.all.has(id)) delete cells[id].plantSpots; },
    /** Models and textures already asked for follow their cell. */
    hurry() {
      if (!playing) return;
      const now = performance.now();
      if (now - at < 100) return;
      at = now;
      place();
      choose();
      for (const id of rank.keys()) if (cells[id].state === LOADING && !asked.has(id)) { asked.add(id); st.plantsAhead++; }
      for (const id of asked) if (!rank.has(id)) asked.delete(id);
    },
    here() {
      if (heard.worker) return;
      if (!heard.init) {
        const e = eye();
        if (Math.hypot(e[0] - x, e[1] - z) > 60) { moved(e[0], e[1], heard.t, true); place(); choose(); return; }
      }
      [x, z] = eye();
    },
  };
  function place() {
    if (!heard.init && !heard.led && heard.playing) {
      const e = eye(), t = performance.now() / 1000;
      if (heard.t < 0 || t - heard.t > 0.01) moved(e[0], e[1], t, false);
    }
    ({ vx, vz } = heard);
    if (heard.init || heard.t >= 0) ({ x, z } = heard);
    else [x, z] = eye();
  }
  api.hear();
  return api;
}

/** Hands the planner's messages on where no worker listens. */
export const coverHeard = (m) => hear(m);

/** Wraps the eviction of the governor. `eye` gives [x, z], `reach` the reach of a cell. `keep` is the keeper of
 * rt/steady-keep.js where the planner has one. */
export function coverGuard(cells, stop, eye, reach, keep = null) {
  if (!I) return stop;
  const live = (k) => cells[k]?.state === LIVE;
  const inReach = (k) => {
    const c = cells[k], e = eye();
    const dx = Math.max(Math.abs(e[0] - c.x) - c.half, 0), dz = Math.max(Math.abs(e[1] - c.z0) - c.half, 0);
    return Math.hypot(dx, dz) < reach(c);
  };
  const keepOf = () => {
    const K = keep ?? keeper();
    if (plants.all.size) register(K);
    return K;
  };
  steer?.undo();
  keepOf();
  steer = plants.all.size ? plantSteer(cells, eye, keepOf) : null;
  if (!heard.worker) globalThis.__steadyPlantsFollow = follow;
  const guard = (c) => {
    if (steer && plants.all.has(c.id) && (steer.here(), steer.hold(c))) {
      if (!c.plantKept) { c.plantKept = true; st.plantsKept++; }
      st.kept++;
      return false;
    }
    if (c.state === LIVE && coverLast(c.id, live, inReach) && !(plants.all.has(c.id) && keepOf()?.overridden?.(c.id))) {
      st.kept++;
      return false;
    }
    c.plantKept = false;
    stop(c);
    return true;
  };
  return guard;
}
