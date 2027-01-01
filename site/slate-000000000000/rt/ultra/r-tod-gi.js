// Relights gi's baked volume for any hour and weather. Sky light, sun bounce and lamp light are recombined in a
// worker (r-tod-gi-mix.js) and written back into gi's own texture a block at a time, nearest first, so nothing is
// added per pixel. The overall level rides in gi's uniform gain, which follows every frame and carries lightning
// at once. Streamed tiles are relit before they are uploaded, and resident ones that hold light from before a
// jump stay hidden until relit. At 15:45 clear nothing is loaded or written. ?todgi=0 turns it off.
import { lum, plan, input, openSplit, outerCube, gridOf, baseAt, keyOrder, keysOf, cellsOf, keyTiles } from './r-tod-gi-mix.js';
import { follow, upload, clipTiles } from './r-tod-gi-stream.js';
import { reader, sizesOf } from './r-tod-gi-read.js';
import { lampLayer } from './r-tod-gi-lamps.js';
import { core } from './r-tod-gi-core.js';
import { plugOf } from './plug.js';

/** Bytes uploaded per frame while time drifts and after a jump. */
const BUDGET = [1.5 * 2 ** 20, 8 * 2 ** 20];
/** Probes along a chunk of the whole volume and of the coarse tier. */
const CHUNK = 64, FAR = 24, CUBE = 20;
/** Metres around the eye whose light changes together after a jump; blocks in flight; ms of lamp filling a frame. */
const NEAR = 320, FLIGHT = 3, FILL = 1.5;
/** Longest a jump waits for its near blocks, and a settle for the relighting. */
const PATIENCE = 2500, SETTLE = 10000;
const DIR = 'ultra/gi/split/';
const ONE = [1, 1, 1];

/** Whether two inputs differ enough to be worth another pass. */
function differs(a, b) {
  if (!a || !b) return a !== b;
  if (a.moon !== b.moon) return true;
  if (a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1] + a.dir[2] * b.dir[2] < 0.99985) return true; // one degree
  if (Math.abs(a.even - b.even) > 0.02 || Math.abs(a.snow - b.snow) > 0.02 || Math.abs(a.away - b.away) > 0.05 || Math.abs(a.lamps - b.lamps) > 0.02 || a.lampRev !== b.lampRev) return true;
  for (const k of ['key', 'sky', 'gs', 'gb']) for (let c = 0; c < 3; c++) if (Math.abs(a[k][c] - b[k][c]) > 0.03 * Math.max(Math.abs(b[k][c]), k === 'key' ? 0.1 : 0.02)) return true;
  return false;
}

/** Whether going from input a to b is a cut, after which texels of the old light must not show. */
function cuts(a, b, jump, J) {
  if (!a || !b) return (a ?? b).away >= (jump ? 0.2 : 0.5);
  const A = plan(J, a), B = plan(J, b), la = Math.max(lum(...A.mean), 0.01), lb = Math.max(lum(...B.mean), 0.01), q = Math.max(la / lb, lb / la);
  if (q > 1.5) return true;
  return jump && (q > 1.1 || a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1] + a.dir[2] * b.dir[2] < 0.996 || Math.abs(a.even - b.even) > 0.2 || Math.abs(a.lamps - b.lamps) > 0.2);
}

/** The state r-tod.js will read from rEnv on its next frame. */
function ahead(E, home, H, on) {
  const neutral = H.gain.sky.every((v) => v === 1) && H.gain.sun.every((v) => v === 1);
  if (!on || (!E.live && neutral)) return { home: true, jump: true };
  const over = H.overcast?.amount ?? Math.max(E.deck ?? 0, (E.fog ?? 0) * 0.8);
  let off = over;
  for (let c = 0; c < 3; c++) off = Math.max(off, Math.abs(E.keyColor[c] / home.key[c] - 1), Math.abs(E.skyColor[c] / home.sky[c] - 1));
  const d = E.keyDir[0] * home.dir[0] + E.keyDir[1] * home.dir[1] + E.keyDir[2] * home.dir[2];
  return { home: false, jump: true, dir: E.keyDir, key: E.keyColor, sky: E.skyColor, lamps: E.lamps, overcast: over, snow: E.snowCover ?? 0, night: E.night, moon: E.moon, away: Math.min(1, Math.max((1 - d) / 0.002, off / 0.15)) };
}

/** The core in a worker, or here when there is none. */
function connect(lost) {
  const calls = new Map();
  let n = 0, worker = null, here = null, alive = false, dead = false;
  const local = () => { worker = null; here = core(); };
  const answer = (m) => { const c = calls.get(m.n); if (!c) return; calls.delete(m.n); if (m.error) c.no(new Error(m.error)); else c.ok(m); };
  const run = (m) => here(m).then((r) => r?.[0] ?? {});
  const ready = new Promise((ok) => {
    try {
      worker = new Worker(new URL('./r-tod-gi-work.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => { if (data.hello) { alive = true; ok(); } else answer(data); };
      worker.onerror = (e) => {
        console.warn('r-tod-gi: worker failed', e?.message);
        worker?.terminate(); worker = null;
        if (!alive) { local(); ok(); return; }
        dead = true; for (const c of calls.values()) c.no(new Error('worker lost')); calls.clear(); lost();
      };
      worker.postMessage({ op: 'hello' });
    } catch { local(); ok(); }
  });
  return {
    ready,
    get local() { return !!here; },
    send(m, move) {
      if (dead) return;
      if (here) run(m).catch((e) => console.warn('r-tod-gi:', e)); else worker.postMessage(m, move ?? []);
    },
    call(m, move) {
      if (dead) return Promise.reject(new Error('worker lost'));
      if (here) return run(m);
      return new Promise((ok, no) => { m.n = ++n; calls.set(m.n, { ok, no }); worker.postMessage(m, move ?? []); });
    },
  };
}

/** Cuts a side of n probes into nearly equal chunks of about `c`. */
function cut(n, c) {
  const k = Math.max(1, Math.round(n / c)), out = [];
  for (let i = 0; i < k; i++) { const a = Math.round((i * n) / k); out.push([a, Math.round(((i + 1) * n) / k) - a]); }
  return out;
}

export default async (ctx, tod, io) => {
  const gi = ctx.shared.gi, src = gi?.source, tex = gi?.textures?.volume;
  if (!src || !tex || ctx.Q.get('todgi') === '0') return null;
  const M = src.meta, E = tod.env, H = tod.hooks, app = ctx.app;
  const tiers = M.tiers.map((t, i) => ({ x0: t.x0, z0: t.z0, step: t.step, n: t.n, map: t.map, lat: t.lat, lw: t.lw, lh: t.lh, base: !i && M.full ? M.full.base : t.base }));
  const meta = { scale: M.scale, tiers, bounce: M.calibration?.bounce ?? null };
  const write = (d, b, l, z) => ctx.device.queue.writeTexture(d, b, l, z);
  const W = M.win, tileBytes = W ? W.n * W.n * tiers[0].n[1] * 24 : 0;

  // `coming`: tiles being relit ahead of their upload.
  const blocks = new Map(), slots = new Map(), coming = new Map();
  let J = null, terms = false, index = null, loading = null, C = null, gen = 0, dead = false;
  const BAKED = { s: null, P: null, n: 0, era: 0, lamp: 0 };
  let goal = BAKED, shown = BAKED, stage = null, goals = 0, eras = 0, counted = 0, added = false;
  let flying = 0, queue = [], waiters = [], fast = false, driving = false, gain = [1, 1, 1], ms = 0, spent = 0, passes = 0;
  let lampSrc = null, lampVer = -1, lampRev = 0, lampFile = null, lampLevel = 0, lampOwed = false, scratch = null;
  let target = null, seen = -1, wasOn = true, jumped = false, envSeen = -1, early = null, sized = false, lastFrame = -1e9;
  let eye = [app.frame?.eye?.[0] ?? 0, app.frame?.eye?.[2] ?? 0], corner = '', rev = 0, timer = 0, hurry = 0, order = [], sorted = '';
  let worst = 0;
  const sizes = new Map(), reach = new Map(), R = reader((p, init) => app.get(p, init), { size: (p) => sizes.get(p) ?? 0, ahead: (p) => reach.get(p) ?? 0 });

  // ---- blocks of the volume
  const make = (b) => {
    const t = tiers[b.tier];
    Object.assign(b, { gen: ++gen, lit: BAKED, litLamp: 0, lampRev: 0, lamps: false, job: null, out: null, hold: null, off: false,
      box: [t.x0 + b.x * t.step, t.z0 + b.z * t.step, t.x0 + (b.x + b.nx) * t.step, t.z0 + (b.z + b.nz) * t.step] });
    if (index && !b.tier) b.keys = keyTiles(J.grids[0], cellsOf(J.grids[0], t, b));
    blocks.set(b.id, b); sorted = ''; rev++;
    return b;
  };
  const wire = (b) => ({ id: b.id, gen: b.gen, tier: b.tier, x: b.x, z: b.z, nx: b.nx, ny: b.ny, nz: b.nz, src: b.src, shared: b.shared, stride: b.stride, rows: b.rows, first: b.first });
  const hand = (b) => { const s = b.src; C.send({ op: 'add', list: [wire(b)] }, [s.buffer]); b.src = null; };
  const release = (b, data = null) => { const h = b.hold; if (h) { b.hold = null; clearTimeout(h.t); h.ok(data); } };
  const drop = (b) => {
    if (blocks.get(b.id) === b) blocks.delete(b.id);
    if (coming.get(b.id) === b) coming.delete(b.id);
    b.gone = true; release(b); stage?.got.delete(b);
    if (live && !b.src) C.send({ op: 'drop', id: b.id });
    sorted = ''; rev++;
  };
  const fine = (i, j, data) => make({ id: `${i}_${j}`, i, j, tier: 0, x: i * W.n, z: j * W.n, nx: W.n, ny: tiers[0].n[1], nz: W.n, src: data.slice(0, tileBytes), stride: W.n, rows: W.n, first: 0 });
  const slotOf = (i, j) => (i % W.K) + (j % W.K) * W.K;
  const place = (b) => { const s = slotOf(b.i, b.j), was = slots.get(s); if (was && was !== b) drop(was); slots.set(s, b); };

  let stream = null;
  if (W) {
    stream = follow(ctx, src, (i, j, data) => {
      const id = `${i}_${j}`, c = coming.get(id);
      if (c && !c.hold) { coming.delete(id); place(c); c.landed = true; rev++; if (c.late) { upload(write, tex, M, c, c.late); c.late = null; } return; }
      if (c) { coming.delete(id); drop(c); }
      const b = fine(i, j, data); b.landed = true; place(b);
      if (live) { hand(b); added = true; kick(); }
    }, (i, j) => { const s = slotOf(i, j), b = slots.get(s); if (b?.id === `${i}_${j}`) { slots.delete(s); drop(b); } },
    (i, j, data) => {
      look();
      if (!wanted()) return null;
      load();
      const was = blocks.get(`${i}_${j}`); if (was) drop(was);
      const b = fine(i, j, data);
      coming.set(b.id, b);
      const p = new Promise((ok) => { b.hold = { ok, tail: data.length > tileBytes ? data.subarray(tileBytes) : null }; });
      // Scenery must not wait on light for ever. A tile let go early stays hidden until relit.
      b.hold.t = setTimeout(() => { release(b); kick(); }, SETTLE); b.hold.t?.unref?.();
      added = true;
      if (live) hand(b);
      kick();
      return p;
    });
  }

  // ---- fine keys around the window
  const keys = new Map(); // "k:i_j" -> { k, id, in }
  let keysOwed = false;
  const keysFor = (g) => (index ? keysOf(J, g.P) : []);
  function fetchKeys() {
    keysOwed = false;
    if (!index || !C) return;
    const need = keysFor(goal), live = new Set(), ask = [];
    // The whole window at once, so that its keys travel together ahead of the tiles.
    if (stream) for (const id of windowKeys()) live.add(id);
    else for (const b of blocks.values()) if (b.keys) for (const id of b.keys) live.add(id);
    const ext = new Map();
    for (const k of need) for (const id of live) {
      const a = index[k].at[id], key = `${k}:${id}`;
      if (!a) continue;
      const f = DIR + (a[2] ?? index[k].file), x = ext.get(f) ?? ext.set(f, [a[0], 0]).get(f);
      x[0] = Math.min(x[0], a[0]); x[1] = Math.max(x[1], a[0] + a[1]); reach.set(f, x[1] - x[0]);
      if (keys.has(key)) continue;
      const e = { k, id, in: false }; keys.set(key, e); ask.push([e, a]);
    }
    const gone = [];
    for (const [key, e] of keys) if (!live.has(e.id)) { keys.delete(key); if (e.in) gone.push([e.k, e.id]); }
    if (gone.length) C.send({ op: 'unkey', list: gone });
    if (!ask.length) return;
    Promise.all(ask.map(([e, [off, len, f = index[e.k].file]]) => R.read(DIR + f, off, len).then((r) => [e.k, e.id, r.slice()], (err) => { console.warn('r-tod-gi: keys', err?.message ?? err); return null; })))
      .then((list) => { const got = list.filter(Boolean); return got.length ? C.call({ op: 'keys', list: got }, got.map((g) => g[2].buffer)) : null; })
      .catch((err) => console.warn('r-tod-gi: keys', err?.message ?? err))
      .then(() => {
        const late = [];
        for (const [e] of ask) { e.in = true; if (!keys.has(`${e.k}:${e.id}`)) late.push([e.k, e.id]); }
        if (late.length) C.send({ op: 'unkey', list: late });
        kick();
      });
  }
  function windowKeys() {
    const [a, b] = stream.corner(), at = M.tiers[0].tiles?.at, out = new Set();
    if (a < -1e6) return out;
    for (let j = b; j < b + W.K; j++) for (let i = a; i < a + W.K; i++) {
      if (at && !at[`${i}_${j}`]) continue;
      for (const id of keyTiles(J.grids[0], cellsOf(J.grids[0], tiers[0], { x: i * W.n, z: j * W.n, nx: W.n, nz: W.n }))) out.add(id);
    }
    return out;
  }
  const keyed = (b, g) => {
    if (!b.keys) return true;
    for (const k of g.keys) for (const id of b.keys) if (index[k].at[id] && !keys.get(`${k}:${id}`)?.in) return false;
    return true;
  };

  /** Follows the window: tiles outside it rest and give up their keys. */
  function track() {
    if (!stream) return;
    stream.poll();
    const c = stream.corner(), k = c.join();
    if (k === corner && !keysOwed) return;
    corner = k;
    for (const b of blocks.values()) {
      if (b.i === undefined) continue;
      const off = !stream.inside(b.i, b.j);
      if (off && !b.landed) { drop(b); continue; }
      if (off !== b.off) { b.off = off; sorted = ''; rev++; if (off) { b.out = null; stage?.got.delete(b); } }
    }
    fetchKeys();
  }

  // ---- loading
  const load = () => (loading ??= (async () => {
    join();
    const plain = (e) => {
      console.warn('r-tod-gi: no terms, light is only rescaled', e?.message ?? e);
      J = { sky: M.skyUp, light: M.light, mix: 0.7, keys: [{ dir: M.sun }, { dir: M.sun }], anchor: 0 };
      index = null; terms = false;
    };
    let P = null, ord = null;
    const files = {};
    try {
      P = await (await app.get(DIR + 'split.json')).json(); ord = keyOrder(P);
      await Promise.all([...new Set([P.chroma.file, ...P.keys.map((k) => k.coarse.vol.file)])].map(async (f) => { files[f] = await R.whole(DIR + f); }));
    } catch (e) { plain(e); }
    if (!stream && W) {
      // Without a way to the texels only the gain follows; the coarse keys still set its level.
      if (!J) try { J = (await openSplit(P, async (f) => files[f])).J; } catch (e) { plain(e); }
      api.ready = true; kick(); return;
    }
    if (!(await gather())) { if (!J) plain('no texels'); api.ready = true; kick(); return; }
    if (!J) try {
      ({ J } = await C.call({ op: 'open', P, M: meta, files }, Object.values(files)));
      terms = true;
      index = ord.map((k) => P.keys[k].fine.tiles);
      for (const I of index) sizesOf(I, DIR, sizes);
    } catch (e) { plain(e); }
    if (!terms) await C.call({ op: 'init', J, M: meta });
    const list = [];
    for (const [name, data] of shared) C.send({ op: 'src', name, data }, name === 'far' ? [] : [data.buffer]);
    shared.clear();
    for (const b of blocks.values()) {
      if (index && !b.tier) b.keys = keyTiles(J.grids[0], cellsOf(J.grids[0], tiers[0], b));
      if (b.shared) list.push(wire(b)); else hand(b);
    }
    if (list.length) C.send({ op: 'add', list });
    live = true; api.ready = true; seen = -1; keysOwed = true;
    kick();
  })().catch((e) => { console.warn('r-tod-gi:', e); giveUp(); }));
  let live = false;
  const shared = new Map();

  /** Opens the core and lays out the fixed blocks. False when the volume cannot be rewritten. */
  async function gather() {
    let coarse = null;
    if (W) {
      if (stream) try { coarse = await stream.coarse(); } catch (e) { console.warn('r-tod-gi: outer tier', e); stream.clip(null, ''); stream = null; }
      if (!stream) { for (const b of [...blocks.values()]) drop(b); return false; }
    }
    C = connect(giveUp);
    await C.ready;
    if (W) {
      const [nx, ny, nz] = tiers[1].n;
      shared.set('far', coarse);
      for (const [z, h] of cut(nz, FAR)) for (const [x, w] of cut(nx, FAR)) make({ id: `far:${x}:${z}`, tier: 1, x, z, nx: w, ny, nz: h, src: null, shared: 'far', stride: nx, rows: nz, first: (z * nx + x) * 4, whole: true });
    } else {
      const [TW, D] = M.vol.size;
      shared.set('all', src.texels.slice());
      tiers.forEach((t, ti) => {
        const [nx, ny, nz] = t.n, slab = M.tiers[ti].slab;
        for (let z = 0; z < nz; z += CHUNK) for (let x = 0; x < nx; x += CHUNK) make({ id: `${ti}:${x}:${z}`, tier: ti, x, z, nx: Math.min(CHUNK, nx - x), ny, nz: Math.min(CHUNK, nz - z), src: null, shared: 'all', stride: TW, rows: D, first: ((slab * D + z) * TW + x) * 4 });
      });
    }
    return true;
  }
  function giveUp() {
    dead = true; live = false; api.ready = true; stage = null; queue = [];
    for (const b of [...coming.values()]) release(b);
    coming.clear();
    if (shown.P) { shown = goal = BAKED; cubes(null); }
    goal = BAKED;
    stream?.clip(null, 'off');
    for (const f of waiters.splice(0)) f.ok();
  }

  // ---- lamps
  const setLamp = (b, data) => { b.lamps = !!data; C.send({ op: 'lamp', id: b.id, data }, data ? [data.buffer] : []); };
  const gridFor = (b) => {
    if (b.grid) return b.grid;
    const g = gridOf(meta, b), t = tiers[b.tier];
    g.ground = (i, k) => baseAt(t, g.x0 + i * g.step, g.z0 + k * g.step);
    return (b.grid = g);
  };
  const owes = (b) => !!lampSrc && b.lampRev !== lampRev;
  function lampSource() {
    const s = H.lamps, v = s?.version ?? 0;
    if (s === lampSrc && v === lampVer) return;
    lampSrc = s; lampVer = v; lampFile = null; lampRev++; lampLevel = 0;
    if (!s) for (const b of blocks.values()) { if (b.lamps) setLamp(b, null); b.lampRev = lampRev; }
    if (s?.file) {
      const mine = lampRev; lampFile = 'wait';
      lampLayer(s.file, (f) => app.get(f), R, sizes).then((L) => { if (mine === lampRev) lampFile = L; }, (e) => { console.warn('r-tod-gi: lamps', e); if (mine === lampRev) lampFile = 'none'; }).then(kick);
    }
  }
  /** Brightest of every 97th value, counted over the whole coarse tier however it is cut. */
  function peak(b, out) {
    let m = 0;
    if (!b.whole) { for (let i = 1; i < out.length; i += 97) m = Math.max(m, out[i]); return m; }
    const [nx, , nz] = tiers[1].n, row = b.nx * 18;
    for (let y = 0; y < b.ny; y++) for (let z = 0; z < b.nz; z++) {
      const g0 = ((y * nz + b.z + z) * nx + b.x) * 18, o = (y * b.nz + z) * row;
      for (let i = (((1 - g0) % 97) + 97) % 97; i < row; i += 97) m = Math.max(m, out[o + i]);
    }
    return m;
  }
  function fillLamps(budget, only) {
    lampOwed = false;
    if (!lampSrc) return;
    if (lampFile === 'wait') { lampOwed = true; return; }
    const t0 = performance.now();
    let asked = 0;
    for (const b of order) {
      if (!owes(b)) continue;
      if (only && !only(b)) continue;
      if (performance.now() - t0 > budget) { lampOwed = true; return; }
      const g = gridFor(b);
      if (lampFile && lampFile !== 'none' && !lampFile.need(g)) {
        lampOwed = true;
        if (!b.lampWait) { b.lampWait = true; lampFile.wait(g).then(() => { b.lampWait = false; kick(); }); }
        if (++asked > 12) return;
        continue;
      }
      const n = b.nx * b.ny * b.nz * 18;
      if (!scratch || scratch.length < n) scratch = new Float32Array(n);
      const out = scratch.subarray(0, n); out.fill(0);
      let ok = false;
      try { ok = lampFile === 'none' ? false : lampFile ? lampFile.fill(g, out) : !!lampSrc.fill?.(g, out); } catch (e) { console.warn('r-tod-gi: lamps', e); }
      b.lampRev = lampRev;
      if (ok) lampLevel = Math.max(lampLevel, (peak(b, out) / Math.PI / M.scale) * 0.8);
      if (ok || b.lamps) setLamp(b, ok ? out.slice() : null);
    }
  }

  // ---- goals
  const state = () => early ?? tod.state;
  const want = () => {
    const S = state();
    if (S.home || !io.is()) return null;
    const s = input(J, S, tod.home, H);
    // Gains and lamps alone must show too.
    if (s.lamps > 0 || s.gs.some((v) => v !== 1) || s.gb.some((v) => v !== 1) || s.even > 0) s.away = 1;
    s.lampRev = s.lamps > 0 ? lampRev : 0;
    return s;
  };
  const planOf = (s) => plan(J, { ...s, lampLevel: lampLevel * s.lamps });
  /** Whether tiles arriving now need relighting. */
  const wanted = () => !dead && !muted && !!stream && (live ? !!target || !!goal.P || !!shown.P : !state().home && io.is());

  /** Off a frame, reads rEnv when r-tod has not caught up with it. */
  function look() {
    if (sized && E.rev !== undefined && E.rev !== envSeen && E.keyDir) {
      const S = ahead(E, tod.home, H, io.is()), T = tod.state;
      const far = S.home !== T.home || (!S.home && (S.dir[0] * T.dir[0] + S.dir[1] * T.dir[1] + S.dir[2] * T.dir[2] < 0.996 || Math.abs(S.key[1] - T.key[1]) > 0.2 * (T.key[1] + 0.05) || Math.abs(S.sky[1] - T.sky[1]) > 0.2 * (T.sky[1] + 0.005)));
      if (far) { if (early?.rev !== E.rev) { early = S; S.rev = E.rev; seen = -1; } } else if (early) { early = null; seen = -1; }
    }
    if (live) sync();
  }
  function sync() {
    const on = io.is(), v = early ? `e${E.rev}:${H.lamps?.version}` : tod.state.version;
    if (seen !== v || on !== wasOn) {
      seen = v; wasOn = on;
      if ((H.lamps && state().lamps > 0 && !state().home) || (!H.lamps && lampSrc)) lampSource();
      target = want();
      if (state().jump && (differs(target, goal.s))) { fast = true; jumped = true; }
    }
  }

  const dist = (b) => Math.hypot(Math.max(b.box[0] - eye[0], 0, eye[0] - b.box[2]), Math.max(b.box[1] - eye[1], 0, eye[1] - b.box[3]));
  const near = (b) => (W && !b.tier) || b.d <= NEAR;
  function sort() {
    const k = `${Math.round(eye[0] / 16)},${Math.round(eye[1] / 16)}`;
    if (k === sorted) return;
    sorted = k; order = [];
    for (const b of blocks.values()) {
      if (b.off) continue;
      b.d = dist(b);
      // The coarse light under the eye goes with the tiles over it.
      b.rank = b.d + (W && !b.tier ? 0 : 24);
      order.push(b);
    }
    order.sort((a, b) => a.rank - b.rank);
  }

  const lampOf = (b, g) => (g.P?.lamps > 0 ? b.lampRev : 0);
  const stale = (b, g = goal) => (b.lit !== g && !!(b.lit.P || g.P)) || (g.P?.lamps > 0 && b.litLamp !== b.lampRev && !!(b.lamps || b.litHad));
  const current = (b, g = goal) => !stale(b, g) && !(g.P?.lamps > 0 && owes(b));

  function aim(s, cutNow) {
    const P = s ? planOf(s) : null;
    const g = { s, P, n: ++goals, era: cutNow ? ++eras : goal.era, lamp: s?.lamps > 0 ? lampLevel : 0, keys: null };
    g.keys = keysFor(g);
    if (cutNow || stage) { stage = { t0: stage?.t0 ?? performance.now(), got: new Map() }; fast = true; for (const r of queue) r.b.out = null; queue = []; }
    goal = g; spent = 0; jumped = false; rev++;
    if (!stage) show(g);
    fetchKeys();
  }
  function show(g) {
    shown = g; rev++;
    if (g.P || cubed) cubes(g.P);
  }
  let cubed = false;
  const cubes = (P) => {
    cubed = !!P;
    const u = src.uniform, list = [M.open, M.outer ?? M.open];
    list.forEach((c, i) => {
      const o = !P ? c : terms ? outerCube(J, P, c) : c.map((v, k) => (v * P.mean[k % 3]) / P.level);
      for (let f = 0; f < 6; f++) u.set(o.slice(f * 3, f * 3 + 3), CUBE + (i * 6 + f) * 4);
    });
    ctx.device.queue.writeBuffer(src.buffer, CUBE * 4, u, CUBE, 48);
  };

  function choose(all) {
    const lampsOn = target?.lamps > 0;
    if (differs(target, goal.s)) {
      const cutNow = cuts(goal.s, target, jumped, J);
      // While drifting, the near blocks finish one light before the next begins.
      if (!cutNow && !all && goal.P && target && order.some((b) => near(b) && stale(b) && !b.hold)) return;
      if (lampsOn) {
        // The level of the texels follows the brightest lamps; learn those nearby first.
        if (all || cutNow || !(goal.s?.lamps > 0)) {
          fillLamps(all ? Infinity : FILL * 2, all ? null : near);
          waitingSince ||= performance.now();
          if (order.some((b) => (all || near(b)) && owes(b)) && (all || performance.now() - waitingSince < PATIENCE)) { waiting = true; return; }
        }
      }
      waitingSince = 0;
      aim(target, cutNow);
    } else {
      jumped = false;
      // Brighter lamps found farther off widen the range of the texels.
      if (goal.s?.lamps > 0 && !stage && lampLevel > goal.lamp * 1.25 + 0.01 && (!lampOwed || all)) aim(goal.s, false);
    }
  }
  let waiting = false, waitingSince = 0;

  // ---- work
  const open = (b) => {
    if (b.job || b.out || stage?.got.has(b)) return false;
    // While a jump gathers, far blocks wait their turn.
    if (stage && !near(b)) return false;
    if (!stale(b)) { if (b.hold && !stage && !target) deliver(b, null); return false; }
    return !(goal.P?.lamps > 0 && owes(b)) && keyed(b, goal);
  };
  let turn = 0;
  function dispatch() {
    const limit = C.local ? 1 : FLIGHT;
    for (let i = 0; i < order.length; i++) {
      if (flying >= limit || queue.length > 24) return;
      let b = order[i];
      if (!open(b)) continue;
      // While time keeps drifting, one block in four goes to whichever is furthest behind.
      if (!stage && !b.hold && ++turn % 4 === 0) for (const o of order) if (o.lit.n < b.lit.n && open(o)) b = o;
      const job = (b.job = { g: goal, lamp: lampOf(b, goal), had: b.lamps });
      flying++;
      C.call({ op: 'run', id: b.id, P: goal.P }).then((r) => {
        flying--; b.job = null;
        if (b.gone || b.off || !r.b) { kick(); return; }
        spent += r.ms;
        // A result for an earlier light of the same era still serves while drifting.
        if (job.g.era !== goal.era || (stage && job.g !== goal)) { kick(); return; }
        const res = { ...job, b, data: r.b };
        if (stage) stage.got.set(b, res);
        else if (b.hold) put(res);
        else { b.out = res; queue.push(res); }
        kick();
      }, (e) => { flying--; b.job = null; if (!dead) { console.warn('r-tod-gi:', e?.message ?? e); giveUp(); } });
      if (b !== order[i]) i--;
    }
  }
  function deliver(b, data) {
    const h = b.hold;
    if (data && h.tail) { const all = new Uint8Array(tileBytes + h.tail.length); all.set(data); all.set(h.tail, tileBytes); data = all; }
    release(b, data);
  }
  function put({ b, g, lamp, had, data }) {
    if (b.gone) return;
    b.lit = g; b.litLamp = lamp; b.litHad = had && g.P?.lamps > 0; rev++;
    if (b.hold) deliver(b, data);
    else if (b.i !== undefined && !b.landed) b.late = data;
    else upload(write, tex, M, b, data);
  }

  function commit() {
    const got = stage.got; stage = null;
    for (const r of got.values()) put(r);
    for (const b of order) if (b.hold && !goal.P && !stale(b)) deliver(b, null);
    show(goal);
    level();
  }

  function pump(bytes) {
    let n = 0, k = 0;
    while (k < queue.length && n < bytes) { const r = queue[k++]; if (r.b.out !== r) continue; r.b.out = null; if (r.g.era === goal.era && !r.b.off && !r.b.gone) { put(r); n += r.data.length; } }
    if (k) queue = queue.slice(k);
  }

  // ---- gain
  function drive(g) {
    if (!g) { if (driving) { driving = false; gain = [1, 1, 1]; src.drive?.(null); } return; }
    if (driving && g.every((v, c) => Math.abs(v - gain[c]) < 1e-3 * gain[c] + 1e-5)) return;
    driving = true; gain = g;
    if (src.drive) src.drive(g);
    else { src.uniform.set(g.map((v) => v * gi.tune({}).gain), 0); ctx.device.queue.writeBuffer(src.buffer, 0, src.uniform, 0, 3); }
  }
  function level() {
    // Lightning may arrive both ways at once; the stronger counts.
    const S = state(), fl = (E.flash ?? 0) * lum(...E.skyColor) * 1.2, own = H.flash ?? [0, 0, 0];
    const extra = lum(own[0], own[1], own[2]) > fl * 0.886 ? own : [0, 1, 2].map((c) => fl * (0.8 + 0.1 * c));
    const lit = extra[0] + extra[1] + extra[2] > 0 && io.is();
    const sh = shown.P ? shown : null;
    if (!target && !sh && !lit) return drive(null);
    // What the texels hold now, and what this frame asks for.
    const held = sh ? sh.P.mean : ONE, scale = sh ? sh.P.level : 1;
    let now = ONE;
    if (target) { const P = planOf(target); now = P.mean.map((v) => 1 + (v - 1) * P.away); }
    const share = sh && target ? Math.min(1, (J.mix * lum(...sh.P.sky)) / Math.max(sh.P.level, 1e-3)) : J?.mix ?? 0.7;
    drive([0, 1, 2].map((c) => {
      const follow = Math.min(8, Math.max(0.05, now[c] / Math.max(held[c], 1e-4)));
      return scale * follow * (1 + (lit ? (share * extra[c]) / Math.max(S.sky[c], 1e-3) : 0));
    }));
  }

  // ---- what may be seen
  // With r-tod switched off nothing here runs, so nothing may stay hidden.
  let muted = false;
  app.switch?.('u-r-tod', (on) => { muted = !on; if (muted) { for (const b of [...coming.values()]) drop(b); stream?.clip(null, ''); } });
  const ALL = () => true;
  let pendingCut = false;
  function mask() {
    if (!stream || dead || muted) return;
    let hide = null;
    if (!live) {
      const S = state();
      const away = S.lamps > 0 && H.lamps || S.overcast > 0 || S.moon || S.night > 0 ? 1 : S.away;
      if (loading && !api.ready && !S.home && io.is() && away >= (S.jump || jumped ? 0.2 : 0.5)) hide = ALL;
    } else if (pendingCut) hide = ALL;
    else {
      const era = goal.era, T = M.tiers[0].tiles?.at, behind = (b) => b.lit.era !== era && !!(b.lit.P || goal.P);
      let any = !!goal.P && stream.kind === 'fetch';
      if (!any) for (const b of slots.values()) if (!b.off && behind(b)) { any = true; break; }
      if (any) hide = (i, j) => {
        const b = slots.get(slotOf(i, j));
        if (b && b.i === i && b.j === j) return behind(b);
        return !!goal.P && !!T?.[`${i}_${j}`] && !stream.lost?.(i, j);
      };
    }
    if (!hide) { stream.clip(null, ''); return; }
    const t = tiers[0], ei = (eye[0] - t.x0) / stream.size, ej = (eye[1] - t.z0) / stream.size;
    stream.clip((r) => clipTiles(r, hide, ei, ej), hide === ALL ? 'all' : `${rev}:${Math.round(ei * 2)},${Math.round(ej * 2)}:${stream.busy()}`);
  }

  // ---- stepping
  function step(all, frame) {
    if (!api.ready) { mask(); return; }
    sync();
    if (!live) { level(); settle(); return; }
    const t0 = performance.now();
    track(); sort();
    waiting = false;
    choose(all);
    pendingCut = waiting && cuts(goal.s, target, jumped, J);
    if (goal.s?.lamps > 0 || target?.lamps > 0) { if (!waiting) fillLamps(all ? Infinity : FILL * (stage || coming.size ? 2 : 1)); }
    else lampOwed = false;
    dispatch();
    if (stage) {
      const owed = order.some((b) => near(b) && !stage.got.has(b) && !current(b));
      if (!owed || (!all && performance.now() - stage.t0 > PATIENCE)) commit();
    }
    pump(all || hurry ? Infinity : BUDGET[fast ? 1 : 0] * (io.low ? 0.6 : 1));
    dispatch();
    mask();
    if (!stage && !busy()) {
      if (counted !== goal.n || added) { if (counted !== goal.n) ms = spent; counted = goal.n; added = false; passes++; api.version++; fast = false; }
    }
    level();
    settle();
    if (frame) worst = Math.max(worst, performance.now() - t0);
  }
  const busy = () => waiting || !!stage || flying > 0 || queue.length > 0 || order.some((b) => b.hold || !current(b));
  const busyNear = () => waiting || !!stage || order.some((b) => near(b) && (b.hold || !current(b)));

  /** Carries on between frames, and when none are drawn. */
  function kick() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      if (dead) return;
      look();
      const idle = hurry > 0 || performance.now() - lastFrame > 250;
      if (!live) { if (api.ready) step(false, false); else mask(); return; }
      if (idle) step(waiters.some((w) => w.all), false);
      else {
        // Frames are running: only tiles held back move on now.
        track(); sort();
        if (goal.s?.lamps > 0 && coming.size) { const was = lampOwed; fillLamps(FILL, (b) => !!b.hold); lampOwed ||= was; }
        dispatch();
        if (stage && !order.some((b) => near(b) && !stage.got.has(b) && !current(b))) { commit(); mask(); }
      }
      if (!hurry && (idle || coming.size) && (lampOwed || waiting || stage || queue.length) && busy()) kick();
    }, hurry ? 0 : 4);
  }

  function settle() {
    if (!waiters.length) return;
    waiters = waiters.filter((w) => {
      if (live && (target && stream?.busy())) return true;
      if (live && (w.all ? busy() || differs(target, goal.s) || (lampOwed && target?.lamps > 0) : busyNear())) return true;
      w.ok(); return false;
    });
  }
  let opening = 0;
  /** Whether a tile of the window has yet to land. */
  const missing = () => {
    if (!stream || stream.kind !== 'hook' || !target) return false;
    const [a, b] = stream.corner(), T = M.tiers[0].tiles?.at;
    if (a < -1e6 || !T) return false;
    for (let j = b; j < b + W.K; j++) for (let i = a; i < a + W.K; i++) {
      if (!T[`${i}_${j}`]) continue;
      const t = slots.get(slotOf(i, j));
      if ((!t || t.i !== i || t.j !== j) && !coming.has(`${i}_${j}`)) return true;
    }
    return false;
  };
  const until = (all, most = Infinity, boot = false) => new Promise((ok) => {
    hurry++;
    let t = 0;
    const w = { all, opening: boot, ok: () => { clearTimeout(t); hurry--; ok(); } };
    waiters.push(w);
    if (most < Infinity) t = setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); w.ok(); } }, most);
    const tick = () => { if (!waiters.includes(w)) return; look(); step(all, false); if (waiters.includes(w)) setTimeout(tick, 10); };
    tick();
  });

  // Whatever waits for the scenery around a place waits for its light too.
  let joined = false;
  function join() {
    if (joined || !W || !stream) return;
    joined = true;
    plugOf(app).add({
      name: 'r-tod-gi',
      update(x, z, _y, now) {
        eye = [x, z];
        if (!now) { if (live) { track(); if (coming.size) kick(); } return undefined; }
        look();
        if (dead || (state().home && !shown.P && !goal.P)) return Promise.resolve();
        return (async () => {
          let t; await Promise.race([load(), new Promise((ok) => { t = setTimeout(ok, SETTLE); })]); clearTimeout(t);
          if (!live) return;
          await until(false, SETTLE);
        })();
      },
      pending: () => (dead ? 0 : !api.ready ? (loading && !state().home ? 1 : 0) : live && (stage || waiting) ? 1 : 0),
      stats: () => ({ requests: R.stats.requests, keys: keys.size }),
    });
  }

  const api = tod.gi = {
    /** Counts completed relights. */
    version: 0,
    /** True once the terms are loaded. They load when the light first leaves 15:45. */
    ready: false,
    /** Reads what relighting needs before the hour is known. */
    ahead() { if (!dead && io.is()) load(); },
    /** Counts up as relighting advances. */
    get progress() { return rev + keys.size + R.stats.requests + (api.ready ? 1 : 0); },
    /** Relights for the light rEnv holds now, also ahead of the next frame. Resolves once the light near (x, z) is in. */
    async opened(x, z, most = SETTLE) {
      if (dead) return;
      if (Number.isFinite(x + z)) eye = [x, z];
      look();
      if (state().home && !shown.P && !goal.P) return;
      const end = performance.now() + most, mine = ++opening;
      await load();
      while (!dead && live && mine === opening && performance.now() < end) {
        await until(false, end - performance.now(), true);
        if (!missing()) return performance.now() < end ? undefined : false;
        await new Promise((ok) => setTimeout(ok, 10));
      }
      return false;
    },
    /** Lets play go on at its usual pace when the opening light is late. */
    openedEnd() {
      opening++;
      for (const w of waiters.filter((w) => w.opening)) { waiters.splice(waiters.indexOf(w), 1); w.ok(); }
    },
    /** Resolves once the volume shows the current light. */
    async flush() {
      look();
      if (state().home && !shown.P && !goal.P) return;
      await load();
      if (dead) return;
      sync();
      await until(true);
    },
    /** The coarse grid of the terms, which prebaked lamp layers may share. */
    get grid() {
      if (!J?.grids) return null;
      const G = J.grids[0], t = tiers[0];
      return { x0: G.x0, z0: G.z0, step: G.step, nx: G.n[0], ny: G.n[1], nz: G.n[2], heights: G.heights, tile: G.tile, y: (i, j, k) => baseAt(t, G.x0 + i * G.step, G.z0 + k * G.step) + G.heights[j] };
    },
    /** Bytes held and requests made. */
    async usage() {
      const { keys = 0, src: texels = 0, lamps = 0, tiles = 0 } = live ? await C.call({ op: 'bytes' }) : {};
      return { keys, texels, lamps, tiles, cached: R.stats.kept, requests: R.stats.requests + (loading ? 1 : 0), fetched: R.stats.bytes, worst };
    },
  };

  return {
    resize() {
      if (sized) return;
      sized = true;
      // Booting away from 15:45: start before the first frame.
      if (W && stream && E.live && io.is()) { look(); load(); }
    },
    begin(_enc, f) {
      if (f?.eye) eye = [f.eye[0], f.eye[2]];
      sized = true; lastFrame = performance.now(); envSeen = E.rev;
      if (early) { early = null; seen = -1; }
      if (!loading) {
        if (tod.state.home || !io.is()) { if ((E.flash > 0 || H.flash[1] > 0 || driving) && io.is()) level(); return; }
        jumped = !!tod.state.jump;
        load();
      }
      step(false, true);
    },
    stats: () => ({ ready: api.ready, mode: !J ? 'idle' : !live ? 'gain' : terms ? 'terms' : 'rescale', stream: stream?.kind, tiles: [...slots.values()].filter((b) => !b.off).length, blocks: order.length, passes, ms: Math.round(ms), gain: +gain[1].toFixed(3), busy: live && busy(), keys: keys.size, requests: R.stats.requests }),
  };
};
