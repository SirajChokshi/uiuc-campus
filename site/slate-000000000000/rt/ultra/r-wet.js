// r-wet: weather over the lit image. Overcast light, wet surfaces and puddles with reflections,
// shelter and fog in one screen pass before temporal anti-aliasing; falling rain and lightning after it.
// In clear weather nothing runs. ?rwet=fill:1.3,refl:1,glint:0.3,leaf:0.4 (any key of TUNE) tunes it; ?rwetdebug=1..4.
import { cost } from './r-cost.js';
import { PLUGINS } from './list.js';
import { weather, cover, pass, IDLE, smooth } from './r-wet-core.js';
import { loadCover } from './r-wet-cover.js';
import { shaders, LANES, HEAD, LAMP_AT, bindAt } from './r-wet-wgsl.js';
import { usedEntries } from './r-wet-fall-gpu.js';
import { PARTS } from './r-wet-parts.js';
import { GLINTS } from './r-wet-lamps.js';

export const TUNE = Object.assign({}, ...Object.values(LANES).map((l) => l.TUNE));
const H = 'rgba16float';

export default async (ctx) => {
  const { G, device, Q, shared } = ctx;
  const E = shared.rEnv;
  if (!E) return null;
  const W = weather(ctx), holding = Q.has('rwetflash');
  const C = cost(ctx, ['light', 'wet', 'refl', 'fog', 'fall', 'bolt']);
  const tune = { ...TUNE };
  for (const kv of (Q.get('rwet') ?? '').split(',').filter(Boolean)) { const [k, v] = kv.split(':'); if (k in tune && Number.isFinite(+v)) tune[k] = +v; }
  W.tune = (o) => Object.assign(tune, o);
  W.debug = +(Q.get('rwetdebug') ?? 0);
  W.cover = await loadCover(ctx);
  const lanes = await Promise.all(Object.values(LANES).map((l) => l.make(ctx, W, C)));
  const parts = [];
  for (const make of PARTS) { const p = await make(ctx, W, C); if (p) { parts.push(p); if (p.hold) W.hold = p.hold; } }
  // The game stops drawing its own rain and lightning.
  if (E.owns && parts.length) { E.owns.precip = true; E.owns.lightning = true; }

  const names = (s) => String(s ?? '').split(/[+.,\s]/).filter(Boolean);
  const list = Q.has('plugins') ? names(Q.get('plugins')) : PLUGINS, off = [...names(Q.get('off')), ...names(Q.get('without'))];
  // Until the environment draws its own sky, a plain deck stands in for it.
  const loads = (n) => list.includes(n) && !off.includes(n) && !off.includes('u-' + n), envSky = loads('r-env-sky') && loads('r-sky');
  const standIn = () => (Q.has('rwetsky') ? +Q.get('rwetsky') : envSky ? 0 : 1);

  const gi = shared.gi?.bind ? shared.gi.bind(0, 10) : null, cov = cover(W, 0, 14);
  const S = shaders(ctx, gi, cov, C.low ? 12 : 20, lanes.map((l, i) => l.wgsl?.(0, bindAt(i)) ?? ''));
  const P = { surf: pass(ctx, 'surf', S.surf, [H, H, H]), trace: pass(ctx, 'trace', S.trace, [H]), blur: pass(ctx, 'blur', S.blur, [H]), comp: pass(ctx, 'comp', S.comp, [H]), dry: pass(ctx, 'dry', S.dry, [H]) };
  const u = new Float32Array(LAMP_AT + GLINTS * 8), ubuf = G.uniform(u.byteLength);
  const own = lanes.map((_, i) => u.subarray(HEAD + i * 16, HEAD + i * 16 + 16));
  const shared_ = [];
  if (gi) gi.resources.forEach((r, i) => { shared_[10 + i] = r; });
  cov.resources.forEach((r, i) => { shared_[14 + i] = r; });
  lanes.forEach((l, i) => (l.resources ?? []).forEach((r, j) => { shared_[bindAt(i) + j] = r; }));
  // An automatic layout keeps only what a pass reads.
  const used = {};
  for (const k in P) used[k] = new Set(usedEntries(S[k], 0, 0, Array.from({ length: Math.max(shared_.length, 10) }, () => 1), ['fs']).map((e) => e.binding));
  const bind = (k, out, list) => {
    const l = [...list];
    for (let i = 10; i < shared_.length; i++) l[i] = shared_[i] ?? null;
    return G.draw(P[k], out, Array.from(l, (r, i) => (used[k].has(i) ? r ?? null : null)));
  };
  let draw = false, sent = false, D = null, on = false, glossy = false;
  const put = (i, c, w) => { u[i] = c[0]; u[i + 1] = c[1]; u[i + 2] = c[2]; u[i + 3] = w; };
  const K = { tune, E, shared, put, standIn, lampAt: LAMP_AT, wet: 0, over: 0, glossy: false };
  // Falling rain and lightning go over the resolved image, which temporal anti-aliasing would smear.
  const late = (enc, f, T) => { for (let i = 0; i < parts.length; i++) if (parts[i].active()) parts[i].draw(enc, f, T); };
  const gate = () => { let any = false; if (on) for (let i = 0; i < parts.length; i++) any ||= !!parts[i].active(); if (ctx.shade?.ultra) ctx.shade.ultra.late = any ? late : null; };

  ctx.app.switch?.('u-' + ctx.name, (v) => { if (!v) { on = false; E.rwFog = E.rwVeil = 0; gate(); } });

  return C.wrap({
    gbuffer: ['normal', 'albedo'], chain: true,
    resize(w, h, T) {
      const hw = Math.max(1, Math.ceil(w / 2)), hh = Math.max(1, Math.ceil(h / 2));
      const [a, s, k, t, b] = ['a', 's', 'k', 't', 'b'].map((n) => G.tex('rwet-' + n, hw, hh, H)), out = G.tex('rwet-out', w, h, H);
      const base = [ctx.ubuf, ubuf, T.depth], surf = [...base, T.out, T.gbuf[0], T.gbuf[1], ctx.env.noise, G.rep];
      D = { out, surf: bind('surf', [a, s, k], surf), trace: bind('trace', t, [...base, a, s, G.lin]), blur: bind('blur', b, [...base, t, s]),
        wet: bind('comp', out, [...base, T.out, ctx.env.noise, G.rep, k, s, b]), dry: bind('dry', out, surf) };
      for (const p of parts) p.resize?.(w, h, T);
    },
    begin(enc, f) {
      W.update(f);
      on = (W.active || holding) && C.is('all');
      if (!on) {
        if (sent) { W.flash = 0; W.publish(); sent = false; }
        E.rwFog = E.rwVeil = 0;
        gate(); return;
      }
      W.cover?.follow(f.eye[0], f.eye[2], f.dt, W.snap); W.cover?.shelter(W.link?.shelter, W.ground);
      for (const p of parts) p.begin?.(f);
      W.publish(); sent = W.flash > 0;

      const over = C.is('light') ? smooth(0.15, 1, W.deck) * (1 - smooth(0.2, 0.8, W.night)) : 0, wet = C.is('wet') ? W.wet : 0;
      draw = over > IDLE || wet > IDLE || (C.is('fog') && W.haze > IDLE) || W.flash > IDLE || W.debug > 0;
      glossy = wet > 0.2 && C.is('refl') && !W.debug;
      u[0] = over; u[1] = wet; u[2] = W.rain; u[3] = 0; u[6] = W.ground; u[7] = W.time;
      put(20, E.groundColor, W.debug);
      const ph = ((shared.rTemporal?.frame ?? 0) % 16) * 0.618034; put(24, W.flashDir, ph - Math.floor(ph));
      K.wet = wet; K.over = over; K.glossy = glossy;
      for (let i = 0; i < lanes.length; i++) lanes[i].fill?.(u, own[i], f, K);
      device.queue.writeBuffer(ubuf, 0, u, 0, LAMP_AT + u[42] * 8);
      gate();
    },
    hdr(enc) {
      if (!on || !draw) return undefined;
      if (glossy) { G.run(enc, D.surf); G.run(enc, D.trace); G.run(enc, D.blur); G.run(enc, D.wet); } else G.run(enc, D.dry);
      return D.out.view;
    },
    stats: () => ({ on, glossy, glints: u[42], cover: !!W.cover?.ready, parts: parts.map((p) => p.stats?.() ?? 1) }),
  });
};
