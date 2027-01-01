







export const HEAVY = 20000;
export const STUCK = 10000;
export const COSTLY = 100000;
export const COSTLY_LATE = 40000;
export const YIELD = 1000;
export const CLEAR = 2000;
export const PAUSE = 6000;
export const DRAIN = 20000;
const REST = 0.25, REST_MOST = 250;

const page = () => (globalThis.location ? new URLSearchParams(globalThis.location.search) : null);
export const guardOn = (Q) => Q?.get('guard') !== '0' && page()?.get('guard') !== '0';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms) => { let t; return Promise.race([p, new Promise((r) => { t = setTimeout(() => r(LATE), ms); })]).finally(() => clearTimeout(t)); };
const LATE = Symbol('late');

export const holdable = (d) => !!d && !d.compute && !!d.vertex;

const CUT = 16, MAXG = 8;
function cutOf(label, source) {
  const k = /^ufast ([ce])/.exec(label)?.[1], id = +(/^ufast (\d+)/.exec(source ?? '')?.[1] ?? -1);
  return k && id >= CUT ? { k, set: (id - CUT) % MAXG, ver: Math.floor((id - CUT) / MAXG) } : null;
}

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
    async before() {
      if (dev?.__stallBefore) return dev.__stallBefore();
      let end;
      G.paying(COSTLY, new Promise((ok) => { end = ok; }));
      for (const t = performance.now() + YIELD; busy && performance.now() < t;) await sleep(10);
      return end;
    },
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
    get alone() { return solo > 0; },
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
    pay(p, send) {
      const I = K.pipes.get(p);
      if (!I || off) return send();
      const w = weight(I);
      if (w < COSTLY_LATE || settled.has(p)) return send();
      return lane.run(() => (settled.has(p) ? null : within(pay(w, send, COSTLY), L.stuck))).then(() => { settled.add(p); });
    },
    arm() { armed = true; },
    get armed() { return armed && !off; },
    get busy() { return owed.size > 0; },
    saw(desc) {
      if (!desc?.label || !holdable(desc)) return;
      before.add(String(desc.label));
      const C = cutOf(String(desc.label), sourceOf(desc));
      if (C) before.add(`cut ${C.k} ${C.set} ${C.ver}`);
    },
    hold(p, desc) {
      if (!armed || off || !p || K.used.has(p) || !holdable(desc)) { G.saw(desc); return null; }
      const I = K.pipes.get(p);
      if (!I) return null;
      const w = weight(I);
      if (w < HEAVY || !I.desc) return null;
      W ??= warmer(app.device);
      if (!W.can(I.desc)) return null;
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
    expect(job, desc) {
      if (!armed || off || !holdable(desc)) return;
      const M = K.mods?.get((desc.fragment ?? desc.vertex).module);
      if (M && M.code.length < HEAVY) return;
      const j = Promise.resolve(job).then(() => {}, () => {}).then(() => { coming.delete(j); });
      coming.add(j);
    },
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
