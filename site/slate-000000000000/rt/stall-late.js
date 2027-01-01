// Keeps heavy render pipelines that arrive after the engine's warm-up from being first used inside a live frame.
//
// On the virtual GPUs of the cloud Macs a pipeline's shader is finished at its first use, and one scenery pipeline
// takes 0.5 to 2 s there. Scenery pipelines can still be asked for after warm-up: gc-core falls back to its plain
// variants, gc-lean hands groups back to ufast, first2 widens a set, or geometry of a group not seen before arrives.
// first4 warmed those one at a time but counted all of them as used at once, and missed any that arrived while the
// first frame was being submitted. Several then landed in one frame, 4 to 9 s of work in a row, while the texture
// encoder on its own device and the browser's image uploads waited on the same GPU.
//
// Here such a pipeline reaches whoever asked for it only once its first use is paid, alone in a command buffer of
// its own, one pipeline at a time. Meanwhile the caller keeps drawing what it drew before. While a costly one is
// paid, here or by the warm-ups of loading, image uploads keep out from behind it (stall-enc.js).
//
// ?guard=0 (on the page or in the engine's query) turns this off. app.boot.guard reports what happened.

/** Characters of reached code from which a pipeline waits for its first use. */
export const HEAVY = 20000;
/** Longest one first use is waited for, in ms. Past it the GPU is taken for stuck and nothing more is held. */
export const STUCK = 10000;
/** From this weight one first use takes well over a second, and image uploads keep out from behind it. */
export const COSTLY = 100000;
/** The same once the engine has loaded, when frames and uploads already fill the queue. */
export const COSTLY_LATE = 40000;
/** Longest a costly first use waits for the texture encoder's running batch. */
export const YIELD = 1000;
/** Longest a heavy first use waits for the work queued ahead of it. */
export const CLEAR = 2000;
/** Longest the game's frames wait behind one heavy first use. */
export const PAUSE = 6000;
/** Longest the game waits before it reports ready for what is still compiling or being paid. */
export const DRAIN = 20000;
/** Rest after a costly first use, as a share of its cost and at most, so that frames and the encoder get through. */
const REST = 0.25, REST_MOST = 250;

const page = () => (globalThis.location ? new URLSearchParams(globalThis.location.search) : null);
export const guardOn = (Q) => Q?.get('guard') !== '0' && page()?.get('guard') !== '0';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms) => { let t; return Promise.race([p, new Promise((r) => { t = setTimeout(() => r(LATE), ms); })]).finally(() => clearTimeout(t)); };
const LATE = Symbol('late');

/** Every render pipeline compiled in the background. Compute pipelines take effect only when dispatched. */
export const holdable = (d) => !!d && !d.compute && !!d.vertex;

/** first2-scene.js numbers cutout sets from CUT, adding MAXG each time a set grows. */
const CUT = 16, MAXG = 8;
/** The cutout set and version a ufast pipeline was built for, read from its module's label. */
function cutOf(label, source) {
  const k = /^ufast ([ce])/.exec(label)?.[1], id = +(/^ufast (\d+)/.exec(source ?? '')?.[1] ?? -1);
  return k && id >= CUT ? { k, set: (id - CUT) % MAXG, ver: Math.floor((id - CUT) / MAXG) } : null;
}

/**
 * Whether something else is likely drawn while the pipeline `label` is awaited, judged from what was built before.
 * gc-core and gc-lean rebuild under the same label, and first2 grows the blended pipeline and widens cutout sets.
 * `before` holds labels and `cut <kind> <set> <version>` marks. `keeps`: ufast also keeps earlier versions of
 * prepassed sets and across kinds.
 */
export function replaces(label, before, source, keeps = false) {
  const C = cutOf(label, source);
  if (C) {
    if (before.has(`cut ${C.k} ${C.set} ${C.ver}`)) return true;
    for (let v = C.ver - 1; v >= 0; v--) {
      if (keeps ? before.has(`cut c ${C.set} ${v}`) || before.has(`cut e ${C.set} ${v}`) : C.k === 'c' && v === C.ver - 1 && before.has(`cut c ${C.set} ${v}`)) return true;
    }
    return false;
  }
  if (before.has(label)) return true;
  return label === 'slBlend' && [...before].some((l) => l.startsWith('slBlend'));
}
const sourceOf = (desc) => desc.fragment?.module?.label;

/**
 * Keeps image uploads from queuing behind a costly first use. The game, where it listens (`__stallPaying` on the
 * device, src/cutover/stall-guard.ts), holds back the texture encoder and sends its own images another way.
 * Without it the encoder alone is told.
 */
export function encoderGate(dev = null, Channel = globalThis.BroadcastChannel) {
  let out = null, mine = 0, beat = 0, ch = null, busy = 0;
  try {
    ch = Channel && !dev?.__stallBefore ? new Channel('first2-enc') : null; ch?.unref?.();
    if (ch) ch.onmessage = ({ data: m }) => { if (m && m.busy !== undefined) busy = m.busy ? performance.now() : 0; };
  } catch { ch = null; }
  const say = (on) => {
    try {
      if (!out && Channel) { out = new Channel('stall-enc'); out.unref?.(); }
      out?.postMessage({ hold: on ? 1 : 0 });
    } catch {}
  };
  const leave = () => { if (mine && !--mine) { clearInterval(beat); say(false); } };
  const G = {
    /** Holds the encoder back ahead of a costly first use and waits a little for its running batch. Returns what ends the hold. */
    async before() {
      if (dev?.__stallBefore) return dev.__stallBefore();
      let end;
      G.paying(COSTLY, new Promise((ok) => { end = ok; }));
      for (const t = performance.now() + YIELD; busy && performance.now() < t;) await sleep(10);
      return end;
    },
    /** `done` settles when the first use of `w` characters just submitted is paid. Returns `done`. */
    paying(w, done, least = COSTLY) {
      if (w < least) return done;
      const host = dev?.__stallPaying;
      if (host) { host(done); return done; }
      if (!mine++) { say(true); beat = setInterval(() => say(true), 1000); beat?.unref?.(); }
      Promise.resolve(done).then(leave, leave);
      return done;
    },
    close() { clearInterval(beat); if (mine) { mine = 0; say(false); } out?.close(); ch?.close(); out = ch = null; },
  };
  return G;
}

/**
 * One heavy first use on the GPU at a time, for the engine and the game alike (`__stallLane` on the device).
 * Each goes out once the work queued ahead is done, and while it is outstanding the game draws no further frames
 * behind it. Between two of them at least one frame is drawn.
 */
export function oneLane(dev, { clear = CLEAR, pause = PAUSE, game = () => globalThis.game } = {}) {
  let tail = Promise.resolve(), taken = 0, solo = 0, still = 0, drawn = 0, owed = -1, hooked = null;
  const idle = () => {
    try { const q = dev.queue, f = globalThis.GPUQueue?.prototype?.onSubmittedWorkDone; return Promise.resolve(f ? f.call(q) : q.onSubmittedWorkDone()).catch(() => {}); } catch { return Promise.resolve(); }
  };
  const hook = () => {
    const r = game()?.ctx?.renderer, loop = r?.getAnimationLoop?.();
    if (!loop || loop === hooked) return !!loop;
    hooked = function (...a) {
      if (still && performance.now() - still < pause) return undefined;
      drawn++;
      return loop.apply(this, a);
    };
    r.setAnimationLoop(hooked);
    return true;
  };
  return {
    get busy() { return taken > 0; },
    /** Whether a heavy first use of the engine's is waiting or under way. */
    get alone() { return solo > 0; },
    /** Runs `send()`, which submits and resolves once the GPU is done. `alone`: clear the queue first and keep frames out. */
    run(send, alone = true) {
      taken++; if (alone) solo++;
      const turn = tail.then(async () => {
        const live = alone && hook();
        try {
          if (live) {
            for (const end = performance.now() + 100; drawn === owed && performance.now() < end;) await sleep(4);
            still = performance.now();
          }
          if (alone) await within(idle(), clear);
          return await send();
        } finally {
          if (live) { still = 0; owed = drawn; }
          taken--; if (alone) solo--;
        }
      });
      tail = turn.catch(() => {});
      return turn;
    },
  };
}

/**
 * K: first4's tracker. weight(I), warmer() -> { can, bind, free }.
 * Returns { arm(), saw(desc), hold(p, desc) -> Promise|null, idle(), busy }.
 */
export function lateGuard(app, K, { weight, warmer, gate = encoderGate(app.device.real ?? app.device), lane = oneLane(app.device.real ?? app.device), limits = {}, shown = () => typeof window === 'undefined' || !!globalThis.game }) {
  const L = { stuck: STUCK, drain: DRAIN, ...limits };
  const info = (app.boot.guard = { held: 0, paid: 0, k: 0, ms: 0, worst: 0, early: 0, gaveUp: 0, heldMs: 0, drainMs: 0 });
  const coming = new Set(), settled = new WeakSet();
  const todo = [], owed = new Map();
  let armed = false, running = null, W = null, off = false, chars = 0, waits = [];
  const before = new Set();

  const release = (x, paid) => {
    if (x.gone) return;
    x.gone = true;
    owed.delete(x.p);
    if (!paid) { info.early++; K.used.delete(x.p); K.fresh = true; }
    info.heldMs = Math.max(info.heldMs, Math.round(performance.now() - x.at));
    x.ok();
  };

  async function pay(w, send, least) {
    if (w < least) return send();
    const end = await gate.before?.();
    try { return await gate.paying(w, Promise.resolve(send()), least); } finally { end?.(); }
  }

  async function run() {
    W ??= warmer(app.device);
    while (todo.length) {
      // What leaves a hole goes first.
      todo.sort((a, b) => a.covered - b.covered || a.at - b.at);
      const x = todo.shift();
      if (x.gone) continue;
      let r, ms = 0;
      try {
        r = await lane.run(async () => {
          const t = performance.now();
          let got;
          try { got = await within(pay(x.w, () => W.bind([[x.p, x.desc]]), COSTLY_LATE).then(() => true, () => false), L.stuck); } catch { got = false; }
          ms = performance.now() - t;
          return got;
        }, x.w >= COSTLY_LATE);
      } catch { r = false; }
      if (r === LATE) { giveUp(); release(x, false); break; }
      if (r) {
        info.paid++; chars += x.w; info.k = Math.round(chars / 1000); info.ms += Math.round(ms);
        if (ms > info.worst) { info.worst = Math.round(ms); info.worstName = x.name; }
      }
      release(x, r);
      if (todo.length && ms > 50 && app.loadMs && shown()) await sleep(Math.min(REST_MOST, ms * REST));
    }
    if (!off) W.free();
    running = null;
    for (const f of waits.splice(0)) f();
  }

  function giveUp() {
    if (off) return;
    off = true; info.gaveUp = 1;
    for (const x of todo.splice(0)) release(x, false);
  }

  const G = {
    info,
    /** Pays for `p` during loading through `send()`. Heavy ones take their turn. */
    pay(p, send) {
      const I = K.pipes.get(p);
      if (!I || off) return send();
      const w = weight(I);
      if (w < COSTLY_LATE || settled.has(p)) return send();
      return lane.run(() => (settled.has(p) ? null : within(pay(w, send, COSTLY), L.stuck))).then(() => { settled.add(p); });
    },
    /** From now on heavy pipelines wait for their first use. */
    arm() { armed = true; },
    get armed() { return armed && !off; },
    get busy() { return owed.size > 0; },
    /** Notes a pipeline built. */
    saw(desc) {
      if (!desc?.label || !holdable(desc)) return;
      before.add(String(desc.label));
      const C = cutOf(String(desc.label), sourceOf(desc));
      if (C) before.add(`cut ${C.k} ${C.set} ${C.ver}`);
    },
    /** A promise that resolves once `p` may be drawn with, or null when it may at once. */
    hold(p, desc) {
      if (!armed || off || !p || K.used.has(p) || !holdable(desc)) { G.saw(desc); return null; }
      const I = K.pipes.get(p);
      if (!I) return null;
      const w = weight(I);
      if (w < HEAVY || !I.desc) return null;
      W ??= warmer(app.device);
      if (!W.can(I.desc)) return null;
      // Nobody else can draw with it, so it counts as taken care of.
      K.used.add(p);
      info.held++;
      const c = !!desc.label && replaces(String(desc.label), before, sourceOf(desc), !!app.ufast?.keeps);
      return new Promise((ok) => {
        const x = { p, desc: I.desc, w, name: I.name, ok: () => { G.saw(desc); ok(); }, at: performance.now(), covered: c ? 1 : 0, gone: false };
        todo.push(x); owed.set(p, x);
        running ??= Promise.resolve().then(run);
      });
    },
    idle() { return running ? new Promise((ok) => waits.push(ok)) : Promise.resolve(); },
    /** Notes a compile under way whose pipeline may be heavy. */
    expect(job, desc) {
      if (!armed || off || !holdable(desc)) return;
      const M = K.mods?.get((desc.fragment ?? desc.vertex).module);
      if (M && M.code.length < HEAVY) return;
      const j = Promise.resolve(job).then(() => {}, () => {}).then(() => { coming.delete(j); });
      coming.add(j);
    },
    /** Resolves once heavy pipelines asked for so far have compiled and been paid, or after a limit. */
    async drain(more) {
      const t = performance.now();
      const all = (async () => {
        await more?.();
        do { await Promise.all([...coming]); await null; await G.idle(); await more?.(); } while (!off && (coming.size || running));
      })().catch(() => {});
      await within(all, L.drain);
      info.drainMs += Math.round(performance.now() - t);
    },
  };
  const real = app.device.real;
  if (real) try { Object.defineProperty(real, '__stallLane', { value: lane, configurable: true }); } catch {}
  app.device.lost?.then?.(() => { giveUp(); gate.close(); });
  return G;
}
