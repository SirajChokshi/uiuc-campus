import { steadyBorrow } from './steady-gi-borrow.js';
// Main-thread side of the opening load inside rt/load.js. app.opening (set by boot-start.js) turns it on.
import { capOf } from './boot-cap.js';
import { capped } from './mqnear.js';
import { LAMPS, readLamps } from './mqnear-lamps.js';
import { MOST, closeReady } from './near-boot-side.js';

/** Fetches the table of a build whose scenery was laid out again. Nothing can load without it. */
export async function laidOut(app) {
  let T = app.bootStart?.layout;
  for (let i = 0; !T && i < 3; i++) {
    try {
      const r = await fetch(new URL(app.world.boot, app.base).href);
      if (r.ok) T = JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).text()).layout;
    } catch { /* tried again */ }
  }
  if (!T) throw new Error('load: the table of the scenery layout is missing');
  app.bootLayout = { ...T, base: app.base };
}

/** Config for the coordinator, or null. */
export function openingCfg(app, R, { mode, freeze, margin, roam }, moves = false) {
  const O = app.opening;
  app.bootStart?.built();
  if (!O || freeze || mode === 'bitmap' || R.shade?.engine?.config.views) { O?.skip(); return null; }
  const T = R.shade?.engine?.tune, C = R.shade?.engine?.config;
  const port = O.port ?? null;
  O.port = null;
  return { steadygi: steadyBorrow(app), index: O.scene, base: app.base, focal: roam?.focal, moved: app.moved, margin, port, moves, view: { ...O.view, margin, lod: T?.lod ?? 1, fade: T?.fade ?? 0, fadeAll: !!C?.fadeAll } };
}

/**
 * L: { R, app, modelH, M, flushRows, send(msg) }.
 * Handles the `boot-*` commands and decides when holding ends.
 */
export function openingSide(L) {
  const { R, app, M } = L, O = app.opening;
  const shown = new Map(), ghosts = new Map();
  let phase = 'hold', timer = 0, seen = O.view.eyes.slice(), nearId = 0, nearAt = null, looked = 0, freed = null, gone = new Promise((ok) => { freed = ok; });
  const [x0, , z0] = O.view.eyes[0];
  app.lateModels = true; app.staging = true;
  const kept = new Map(), fineOf = new Map(), ghostOf = new Set();
  const drop = (id) => { const h = shown.get(id); if (h) { for (const k of h) R.dropPiece(k); shown.delete(id); } fineOf.delete(id); kept.delete(id); ghostOf.delete(id); };
  // A stand-in stays until what it stands for is ready.
  const letGo = (id) => {
    const f = fineOf.get(id);
    if (f !== undefined && app.cover && !ghostOf.has(id) && !app.cover.ready(f) && app.cover.why(f) !== 'missing') { kept.set(id, f); return; }
    drop(id);
  };
  app.cover?.on(() => { for (const [id, f] of [...kept]) if (app.cover.ready(f) || app.cover.why(f) === 'missing') drop(id); });

  const S = {
    get holding() { return phase === 'hold'; },
    get active() { return phase !== 'done'; },
    apply(c) {
      switch (c.op) {
        case 'boot-add': {
          L.flushRows();
          const h = R.addPiece(c.piece, { matBase: c.matBase, modelBase: 0, tagged: c.tagged ?? null, stand: true, fine: c.fine, coarse: c.coarse });
          if (h != null) (shown.get(c.id) ?? shown.set(c.id, []).get(c.id)).push(h);
          if (c.fine !== undefined) fineOf.set(c.id, c.fine);
          if (c.piece?.inst?.count) ghostOf.add(c.id);
          return;
        }
        case 'boot-drop': letGo(c.id); return;
        case 'boot-model': {
          L.flushRows();
          const h = R.addModel(c.piece, { matBase: c.matBase, model: c.model, near: c.near, far: c.far, of: c.of });
          if (h != null) ghosts.set(c.model, h);
          return;
        }
        case 'boot-unmodel': { const h = ghosts.get(c.model); if (h !== undefined) { R.dropPiece(h); ghosts.delete(c.model); } return; }
        case 'boot-levels': {
          const m = L.modelH.get(c.id);
          if (!m) return;
          L.flushRows();
          m.size += c.size; M.geo += c.size;
          for (const l of c.levels) { const h = R.addModel(l.piece, { matBase: c.matBase, model: c.id, near: l.near, far: l.far, group: m.group }); if (h == null) M.refused++; else m.h.push(h); }
          return;
        }
        case 'boot-done':
          for (const id of [...shown.keys()]) drop(id);
          for (const h of ghosts.values()) R.dropPiece(h);
          ghosts.clear();
          phase = 'done'; app.lateModels = false; app.staging = false;
          O.done?.();
          return;
      }
    },
    /** Notes a coarse copy in slot record `s`. */
    placed(s, c) { s.low = c.format; },
    /** Fills a coarse copy in place when the full chain has its class. Otherwise the loader replaces it. */
    refill(s, c) {
      if (!s?.low || s.cls !== c.cls || !c.buf || s.low !== c.format) return false;
      const mips = [];
      for (let l = 0; l + 1 < c.offs.length; l++) mips.push(new Uint8Array(c.buf, c.offs[l], c.offs[l + 1] - c.offs[l]));
      if (R.uploadTexture(c.cls, s.slot, { format: c.format, mips, kind: c.kind }) === false) return false;
      M.used += c.buf.byteLength - s.bytes; s.bytes = c.buf.byteLength; s.low = null;
      if (M.used > M.peakUsed) M.peakUsed = M.used;
      return true;
    },
    /** Before a settle. Returns true when it should wait only for the opening set. */
    settling(frame) {
      const f = app.roam?.anchored ? { eye: frame.car } : frame;
      const eyes = phase === 'hold' ? O.look?.(f.eye[0], f.eye[2]) : null;
      if (phase === 'done') return false;
      if (phase === 'fill') return false;
      if (Math.hypot(f.eye[0] - x0, f.eye[2] - z0) > 80) { S.release(); return false; }
      const fresh = (eyes ?? []).filter((e) => !seen.some((s) => Math.hypot(s[0] - e[0], s[2] - e[2]) < 5 && Math.abs(s[1] - e[1]) < 6 && (s[5] >= Math.PI || (s[3] * e[3] + s[4] * e[4] > 0.99 && s[5] >= e[5] - 0.05))));
      if (fresh.length) { looked++; seen = seen.concat(fresh); L.send({ op: 'boot-look', eyes: fresh }); }
      return true;
    },
    /** Hosts that never release get the rest anyway. */
    booted() { if (phase === 'hold' && !O.manual) timer ||= setTimeout(S.release, 30000); },
    get looked() { return looked; },
    get freed() { return gone; },
    /** Asks for everything around (x, z). */
    near(x, z) {
      if (phase !== 'hold') return 0;
      if (!nearAt || Math.hypot(x - nearAt[0], z - nearAt[1]) > 20) { nearAt = [x, z]; L.send({ op: 'boot-near', id: ++nearId, x, z, ms: capOf(app).leftFor('near') }); }
      return nearId;
    },
    /** Tells the planner that the allowance of the scenery changed. */
    allow() { if (phase === 'hold' && nearId) L.send({ op: 'boot-allow', ms: capOf(app).leftFor('near') }); },
    release() {
      if (phase !== 'hold') return;
      clearTimeout(timer);
      phase = 'fill';
      freed();
      L.send({ op: 'boot-release' });
      L.released?.();
      O.released?.();
    },
  };
  return S;
}

/** Called inside createLoader once its worker exists. */
export function stageLoader(L) {
  const { app, R, cfg, W } = L;
  const opening = openingCfg(app, R, cfg, !!cfg.mips && !R.texMulti); if (opening) opening.view.walls = !!app.cover;
  if (!opening) { if (app.bootLayout) cfg.opening = { only: app.bootLayout }; return null; }
  cfg.opening = opening;
  if (cfg.roam && app.Q?.get('boot') !== 'hold' && opening.view.near) opening.near = true;
  const post = W.postMessage.bind(W);
  W.postMessage = (m, ...rest) => (m.op === 'init' && opening.port ? post(m, [opening.port]) : post(m, ...rest));
  const side = (app.bootSide = openingSide(L));
  app.bootStats = L.stats;
  return {
    apply(c) {
      if (c.op === 'tex') {
        if (side.refill(L.slots.get(c.id), c)) return;
        L.apply(c);
        const s = L.slots.get(c.id);
        if (c.low && s) side.placed(s, c);
      } else if (c.op.startsWith('boot-')) side.apply(c);
      else L.apply(c);
    },
  };
}

/** Adds the opening load's controls to the loader. */
export function withBoot(app, side, loader) {
  const B = app.bootStart;
  const pending = loader.pending.bind(loader), ready = loader.ready.bind(loader), stats = loader.stats.bind(loader);
  Object.defineProperty(loader, 'holding', { get: () => !!side?.holding });
  loader.pending = () => pending() + B.pending();
  if (side) {
    let near = null, nearId = 0, nearLook = 0, round = 0, booted = false, first = null, since = 0, over = false, quit = null;
    const gone = new Promise((ok) => { quit = ok; });
    let asked = 0;
    let spent = 0, closed = null;
    const closeWait = (indoor = false) => (closed ??= closeReady(app, { most: Math.max(0, MOST - spent), stop: () => !indoor && !side.holding }).then((r) => { spent += r.ms; closed = null; return r; }));
    loader.closeReady = () => closeWait(true);
    const complete = (frame, ask = 1) => {
      if (near && ask !== asked) return near;
      const p = app.roam?.anchored ? frame.car : frame.eye, id = side.near(p[0], p[2]);
      if (!id) return null;
      if (id !== nearId || nearLook !== side.looked) {
        nearId = id; nearLook = side.looked;
        since ||= performance.now();
        if (over) { near = Promise.resolve(); return near; }
        let whole = false;
        const mine = ++round;
        const heard = () => !app.bootStats || (app.bootStats().opening?.near?.seq ?? 0) >= id;
        const all = ready(frame).then(async () => {
          if (!heard()) {
            while (side.holding && !heard() && !over && mine === round) await new Promise((ok) => setTimeout(ok, 20));
            if (side.holding && !over && mine === round) await ready(frame);
          }
          await app.ufast?.settle?.();
        }).catch(() => {}).then(() => { whole = true; });
        side.allow();
        near = capOf(app).wait(Promise.race([all, side.freed, gone]), 'near').then(async () => {
          const close = await closeWait();
          if (!whole && side.holding && (mine === round || capOf(app).leftFor('near') <= 0)) { over = true; loader.leave?.(); }
          const n = loader.stats().opening?.near;
          app.nearBoot = { ...(app.nearBoot?.pipesLate && { pipesLate: true }), ms: Math.round(performance.now() - since), cells: n?.cells ?? 0, ahead: n?.ahead ?? 0, left: n?.left ?? 0, refused: n?.refused ?? 0, layers: n?.layers ?? {}, capped: over || !!n?.capped, close };
        });
      }
      return near;
    };
    const settle = (frame) => {
      const held = side.settling(frame), was = nearId, ask = ++asked;
      if (held && was && app.roam && !B.held) {
        const p = app.roam.anchored ? frame.car : frame.eye;
        if (nearLook === side.looked && side.near(p[0], p[2]) === was) return near.then(() => first);
        if (over) {
          nearId = side.near(p[0], p[2]); nearLook = side.looked;
          loader.place?.(frame);
          return closeWait().then(() => first);
        }
        return complete(frame).then(() => first);
      }
      const job = ready(frame).then((v) => { side.booted(); return v; });
      if (!held || !app.roam || B.held) return job;
      // The engine's own first load runs beside the game's. Every settle of the game waits for the neighbourhood.
      if (!booted) { booted = true; return job.then((v) => { first = v; complete(frame); return v; }); }
      return job.then(async (v) => { await complete(frame, ask); return v; });
    };
    loader.ready = settle;
    /** Whether the wait for pipelines that follows a settle begun now comes out of the shared cap. The engine's own first load keeps its wait. */
    loader.capped = () => booted && side.holding && !!app.roam && !B.held;
    loader.pipes = async (job) => {
      if (!since || !side.holding) return job;
      let done = false;
      const v = await capOf(app).wait(Promise.race([Promise.resolve(job).then((x) => { done = true; return x; }), side.freed]), 'near');
      if (!done && side.holding) (app.nearBoot ??= {}).pipesLate = true;
      return v;
    };
    loader.near = () => (near && side.holding ? near.then(() => closeWait()).then(() => {}) : Promise.resolve());
    let lamps = null, lampsAt = null, lampsIn = null;
    /** Reads the lamps around (x, z) beside the scenery. `wait` resolves once they are in, within LAMPS ms. */
    let kept = 0;
    const keep = (ms) => {
      if (ms === kept) return;
      kept = ms; capOf(app).keep('lamps', ms); side.allow();
    };
    side.freed.then(() => { keep(0); lamps = null; });
    /** No lamps are needed, so the scenery may use their share. */
    loader.noLamps = () => keep(0);
    loader.lamps = (x, z, wait) => {
      if (!lamps || Math.hypot(x - lampsAt[0], z - lampsAt[1]) > 20) {
        lampsAt = [x, z];
        if (side.holding) keep(LAMPS);
        const j = readLamps(app, x, z).then(() => { lampsIn = j; if (lamps === j) keep(0); return true; }); lamps = j;
      }
      if (!wait) return Promise.resolve();
      const job = lamps, held = side.holding;
      return (lampsIn === job ? job : held ? capOf(app).wait(capped(job, LAMPS), 'lamps') : capped(job, LAMPS)).then((ok) => {
        if (lamps === job) { if (!held) lamps = null; keep(0); }
        if (app.nearBoot) app.nearBoot.lamps = !!ok;
      });
    };
    const leave = loader.leave?.bind(loader);
    if (leave) loader.leave = (id) => {
      if (id !== undefined && id !== loader.settleId) return;
      if (side.holding && since) { over = true; quit(); }
      leave(id);
    };
    let at = null;
    loader.stats = () => {
      const s = stats();
      if (s.boot && (!at || side.holding)) at = s.boot;
      return { ...s, boot: at ?? s.boot, opening: app.bootStats?.().opening };
    };
  }
  /** Starts loading what the opening view left out. */
  loader.release = () => { if (!B.held) side?.release(); };
  /**
   * Ends the hold and resolves once everything around (x, z) is in. `settle` is the engine's own, which also
   * waits for pipelines.
   */
  loader.settleFull = (x, z, settle) => (app.landing ? app.landing.full(() => whole(x, z, settle)) : whole(x, z, settle));
  let opened = false;
  const whole = (x, z, settle) => {
    const indoor = !opened && loader.holding;
    opened = true;
    if (settle) {
      loader.release();
      // The engine's settle waits for the fill and then for the pipelines its geometry brought in.
      return Promise.all([settle(x, z), B.settled()]).then(() => (indoor ? loader.closeReady?.() : null)).then(() => {});
    }
    const f = { ...app.frame, eye: Float32Array.from(app.frame.eye), car: Float32Array.from(app.frame.car ?? app.frame.eye) };
    const p = app.roam?.anchored ? f.car : f.eye;
    if (Math.hypot(p[0] - x, p[2] - z) > 20) { f.eye[0] = f.car[0] = x; f.eye[2] = f.car[2] = z; }
    loader.release();
    const job = ready(f);
    return Promise.all([job, B.settled()]).then(() => {});
  };
  B.opening?.joined?.(loader);
  return loader;
}
