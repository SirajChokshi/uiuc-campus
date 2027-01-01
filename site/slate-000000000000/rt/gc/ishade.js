// gc-ishade: cheaper variants of gc-lean's class shaders, drawn only while the street is seen from indoors.
// The variants compile beside gc-lean's own pipelines at boot; outdoor frames keep the originals.
// Switches, live under ?gclive=1: gc-ishade. Parts, chosen at load: gc-ishade-refl, -sun, -amb, -surf.
// ?ishade=strong trims further. ?ishade=always draws the variants in every frame, for testing without the game.

import { indoor } from './ishade-wgsl.js';

const PARTS = ['refl', 'sun', 'amb', 'surf'];

/** Binds a pipeline once in a 1x1 pass: on Metal a pipeline's shader is finished at its first bind. */
function warm(d, p, desc) {
  d = d.real ?? d;
  const texs = [], view = (format) => { const t = d.createTexture({ label: 'gc-ishade warm', size: [1, 1], format, usage: 0x10 }); texs.push(t); return t.createView(); };
  try {
    const o = { label: 'gc-ishade warm', colorAttachments: desc.fragment.targets.map((t) => (t ? { view: view(t.format), loadOp: 'clear', storeOp: 'discard' } : null)) };
    if (desc.depthStencil) o.depthStencilAttachment = { view: view(desc.depthStencil.format), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 };
    const e = d.createCommandEncoder({ label: 'gc-ishade warm' }), pass = e.beginRenderPass(o);
    pass.setPipeline(p); pass.end();
    d.queue.submit([e.finish()]);
  } catch { /* the first indoor frame binds it */ }
  for (const t of texs) t.destroy();
}

/** Called by gc-lean. */
export function ishade(app) {
  const Q = app.Q ?? new URLSearchParams();
  const info = { on: false, why: '' };
  app.gc = { ...app.gc, ishade: info };
  let ready = false;
  const sw = app.switch('gc-ishade', (v) => { if (ready) { info.on = v; info.why = v ? '' : 'switched off'; } });
  const mode = (Q.get('ishade') ?? '').split(/[,+ ]/);
  const o = { strong: mode.includes('strong') };
  for (const p of PARTS) o[p] = app.switch(`gc-ishade-${p}`).on;
  const always = mode.includes('always');
  const stop = (why) => { ready = false; info.on = false; info.why = String(why?.message ?? why).slice(0, 200); };
  if (!sw.on) { stop('switched off'); return { stop() {} }; }
  info.classes = {}; info.skipped = {};

  // Doorway views may set app.solo too; only inlight's own frames count.
  const inside = () => always || (!!app.solo && app.solo === globalThis.__inlight?.mine && !globalThis.__door?.view);
  let now = false;

  return {
    stop,
    /** After gc-lean planned its classes. */
    plan(classes) {
      const t0 = performance.now();
      for (const c of classes) {
        if (!c.code || c.homeOnly) continue;
        try {
          const r = indoor(c.code, c.name, o);
          if (!r) continue;
          c.indoor = { code: r.src, pipe: null, job: null };
          info.classes[c.name] = `${Math.round(r.size / 1000)}k ${r.notes.join(' ')}`;
        } catch (e) { info.skipped[c.name] = String(e.message ?? e).slice(0, 160); }
      }
      info.ms = Math.round(performance.now() - t0);
      if (!Object.keys(info.classes).length) return stop('no class to trim');
      ready = true; info.on = sw.on;
    },
    /** compile(label, code) -> Promise<pipeline> */
    make(c, compile, track, desc) {
      const v = c.indoor;
      if (!v || v.job) return;
      v.job = compile(`lean ${c.name} indoor`, v.code).then((p) => { if (desc && app.device) warm(app.device, p, desc); v.pipe = p; }, (e) => { info.skipped[c.name] = String(e.message ?? e).slice(0, 200); console.warn(`ishade ${c.name}: ${e.message}`); });
      v.code = null;
      track(v.job);
    },
    begin() { now = ready && sw.on && inside(); },
    pipe(c) { return (now && c.indoor?.pipe) || c.pipe; },
  };
}
