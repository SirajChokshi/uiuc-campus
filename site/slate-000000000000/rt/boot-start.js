// Sets up the opening load for rt/embed.js. Without <data>/boot/ or with ?boot=0 the engine starts as before.
//   ?bootmb=n   megabytes of fine geometry loaded on top of the coarse base before play
//   ?boot=hold  keeps the coarse set, for looking at it
import { bootData, readIndex } from './boot-data.js';
import { taken } from './boot-early.js';
import { serveWorkers } from './boot-hub.js';
import { withBoot } from './boot-side.js';
import { PLUGINS } from './ultra/list.js';
import { dropScene } from './mpold.js';
import { fillScene } from './scale-boot.js';

const names = (s) => String(s ?? '').split(/[+.,\s]/).filter(Boolean);

export const bootIndex = (world, base, Q, get) => (Q.get('boot') === '0' ? Promise.resolve(null) : readIndex(base, world.boot, get));

/**
 * Called before rt/embed.js reads anything; its `fetch` replaces the global one there. Once world.json
 * names boot data they are served from it. The host offers its opening view beforehand as
 * `globalThis.__slateOpening()` returning { at?, eyes, coarse, manual, look?(x, z), joined?(loader) }.
 */
export function bootFor(base, Q, device) {
  const inner = globalThis.fetch, plain = (u, init) => inner.call(globalThis, u, init);
  if (Q.get('boot') === '0') return { attach() {}, fetch: plain };
  const offer = globalThis.__slateOpening ?? null;
  let B = null, index = null, world = null, ready = null, fetched = null, held = { bytes: 0, requests: 0 };
  const layers = [];
  const tally = (n) => { const f = fetched ?? held; f.requests++; f.bytes += n; };
  const raw = async (p, init) => {
    const r = await taken(new URL(p, base).href, init, plain);
    if (!r.ok) throw new Error(`${p}: ${r.status}`);
    tally(+(r.headers.get('content-length') ?? 0));
    return r;
  };
  const serve = async (p) => {
    const r = await B.get(p);
    // Counted where the bytes come over the wire.
    return r.headers.has('content-length') ? new Response(r.body, { status: r.status, statusText: r.statusText, headers: { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream' } }) : r;
  };
  const mine = (input, init) => {
    const url = init || !(typeof input === 'string' || input instanceof URL) ? '' : String(input);
    if (!url.startsWith(base)) return inner.call(globalThis, input, init);
    const p = url.slice(base.length);
    if (!ready && p === 'world.json') {
      const first = taken(url, undefined, plain);
      ready = first.then((r) => (r.ok ? r.clone().json() : null)).then(async (w) => {
        world = w; index = w && await bootIndex(w, base, Q, plain);
        if (index) B = bootStart({ index, base, world, layers, Q, device, get: raw, tally, opening: offer?.() ?? null });
        index = world = null;
      }).catch(() => {});
      return first.then(async (r) => { await ready; return r; });
    }
    if (!ready) return plain(input);
    return ready.then(() => (B ? serve(p) : plain(input)));
  };
  return {
    fetch: mine,
    attach(app) {
      if (!B) return;
      fetched = app.fetched ?? null;
      if (fetched) { fetched.bytes += held.bytes; fetched.requests += held.requests; }
      layers.push(...app.layers);
      B.attach(app);
      app.boot.data = B.stats;
    },
  };
}

/**
 * opening: { eyes: [[x, y, z, dx, dz, half], ...], coarse, manual } from the host.
 * Returns { get } to read data with, and hooks for the stages of createEngine.
 */
export function bootStart({ index, base, world, layers, Q, device, get, tally = () => {}, opening }) {
  const off = new Set(names(Q.get('off'))), list = Q.has('plugins') ? names(Q.get('plugins')) : PLUGINS;
  const on = (n) => list.includes(n) && !off.has(n) && !off.has('u-' + n);
  const plain = !Q.has('without') && !Q.has('matparts') && !Q.has('matskip');
  const coarse = !!opening?.coarse && !off.has('stream');
  const data = bootData({
    base, index, get, device, coarse: coarse && !!device.features?.has('texture-compression-bc'),
    wanted: (f) => { const m = /^ultra\/([^/]+)\//.exec(f); return !m || (on(m[1]) && (plain || m[1] !== 'r-mat')); },
  });
  serveWorkers({ base: new URL(base).href, whole: data.whole, tiled: index.tiled ?? {}, count: tally });
  const scene = { cells: index.cells, levels: index.levels, exact: index.exact ?? {}, tex: index.tex, wide: index.wide, layout: index.layout, box: world.district?.play };
  let O = null, ahead = null, begin = () => {};
  if (coarse && opening.eyes?.length) {
    const view = { eyes: opening.eyes, sun: world.sun ?? [0.4, 0.7, 0.5], budget: (+(Q.get('bootmb') ?? 10)) * 1e6, total: Q.has('bootmb') ? 0 : 45e6, margin: 16, lod: world.ultra?.engine?.lod ?? 1, walls: new URLSearchParams(globalThis.location?.search ?? '').get('steadylatefade') !== '0' };
    O = { scene, view, look: opening.look, manual: !!opening.manual || Q.get('boot') === 'hold', port: null };
    const filled = index.scale ? (O.filled = fillScene(index.scale, scene, base, view.eyes, tally).then((ok) => { if (!ok) O?.skip(); })) : null;
    O.skip = () => { ahead?.terminate(); ahead = null; O = null; data.fill(); };
    O.released = () => { data.fill(); };
    if (opening.at) view.close = [opening.at.x, opening.at.z];
    view.closeLod = +Q.get('e.lod') || view.lod;
    if (!opening.indoors && (world.district ?? world.ultra?.district) && Q.get('roam') !== '0' && Q.get('boot') !== 'hold') view.near = [...(view.close ?? [view.eyes[0][0], view.eyes[0][2]]), +Q.get('e.lod') || view.lod];
    if (plain && Q.get('ahead') !== '0') begin = () => {
      const dirs = on('r-mat') ? index.overlays ?? [] : [];
      Promise.all(dirs.map(async (d) => [d, await (await data.get(d + 'overlay.json')).json()])).then(async (overlays) => {
        if (filled) await filled;
        if (!O || O.late) return;
        const ch = new MessageChannel();
        ahead = new Worker(new URL('./boot-ahead.js', import.meta.url), { type: 'module' });
        ahead.onerror = () => { ahead?.terminate(); };
        const moved = world.moved && { url: new URL(world.moved.file, base).href, at: world.moved.at };
        ahead.postMessage({ port: ch.port2, layers, index: scene, base, moved, view, overlays, most: 120e6 }, [ch.port2]);
        O.port = ch.port1;
      }).catch(() => {});
    };
  }
  /** The renderer exists. */
  function built() { data.built(); if (O) O.late = true; else data.fill(); }
  const self = {
    opening, built, layout: index.layout, held: Q.get('boot') === 'hold',
    get: data.get,
    /** Resolves once the survey is in. Without it the engine loads in full. */
    filled: (app) => app.opening?.filled?.then(() => { if (!O) app.opening = null; }),
    join: (app, loader) => {
      delete scene.parts; delete scene.deps;
      // The loader's worker has answered by now. Only the embedded engine is sure to start no other.
      if (app.embedded && !app.glLoad) { dropScene(scene); layers.length = 0; index = world = null; }
      return withBoot(app, app.bootSide, loader);
    },
    stats: data.stats,
    /** Once the layers are read. */
    attach(app) {
      app.opening = O; app.bootStart = self; begin();
      // The engine starts at the recorded view nearest `at`; the opening is chosen around the host's own start.
      const at = O && opening.at, f = app.frame;
      if (at && f?.eye && Math.hypot(f.eye[0] - at.x, f.eye[2] - at.z) > 30) { f.eye[0] = f.car[0] = at.x; f.eye[2] = f.car[2] = at.z; }
    },
    pending: () => data.pending(),
    settled: () => (Q.get('boot') === 'hold' ? Promise.resolve() : data.fill()),
  };
  return self;
}
