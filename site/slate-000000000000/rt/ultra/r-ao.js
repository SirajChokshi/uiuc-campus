// r-ao: screen-space ambient occlusion and contact shadows in place of the baseline's. It traces the depth buffer
// around G-buffer normals before the baseline composite, which multiplies the resulting factor into the lit image.
// Occlusion takes light only from the indirect share that the tags in T.color leave, contact shadows only from the sun's.
// ?raodebug=1 shows the factor applied, 2 visibility, 3 the light seen against open sky, 4 contact shadows.
// Cost switches c-r-ao-trace, c-r-ao-contact, c-r-ao-high, c-r-ao-all.
import * as W from './r-ao-wgsl.js';
import { cost } from './r-cost.js';
import { CONTACT } from './r-shade-ao-contact.js';
import { handoff } from './r-shade-ao-mix.js';
import { wscreenAo } from '../gc/wscreen-ao.js';

export const TUNE = {
  radius: 1.4, gain: 1.6, crease: 1.6, power: 2.7,
  wide: 4.5, wideGain: 1.1, shaded: 0.6, ground: 0.85,
  bounce: 1.0, specular: 0.9, contact: 1.0,
  thick: 0.3, slices: 2, glint: 4.0, stack: 0.5,
  // Gain on the near scale where `gi` holds broad occlusion; grounding and shading on bodies left where `cars` bakes its own.
  giNear: 1.2, carsGround: 0.5, carsBody: 0.75,
};
/** Steps a side of the near trace. The pattern holds still also under temporal anti-aliasing: while driving that keeps
 * too few frames, and none on people, to hide an animated or sparser trace. */
const STEPS = 4;
/** Beside `gi` the outermost step is left out. `gain` and `low` restore the level in each tier. `leaf` is the
 * strength on leaves before that gain, since leaves trace one slice in both tiers. */
const SHORT = { take: 3, gain: 1.08, low: 0.745, leaf: 0.52 };
/** The low tier traces one slice, which reads darker; this brings its level back. */
const LOW_GAIN = 0.72;
const share = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1);

export default async (ctx) => {
  const { G, device, Q, shared, app } = ctx;
  W.withGbuf(ctx.GBUF_WGSL);
  const debug = +(Q.get('raodebug') ?? 0);
  const H = 'rgba16float';
  const C = cost(ctx, ['trace', 'contact']);
  const mix = debug ? null : handoff(ctx, W.MIX);
  shared.rAo = { contact: true };
  const P = {
    prep: G.pass('rao-prep', W.prep(), ['r32float']),
    across: G.pass('rao-across', W.across(), [H]),
    apply: debug ? G.pass('rao-apply', W.apply(true), [H]) : G.pass('rao-apply', W.apply(false), [{ format: H, blend: {
      color: { srcFactor: 'zero', dstFactor: 'src', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }]),
  };
  const variants = new Array(8).fill(null);
  const key = (g, c, h) => (g ? 1 : 0) | (c ? 2 : 0) | (g && h ? 4 : 0);
  const hinted = () => !!(shared.gi?.fine || shared.gi?.movers);
  const make = (v) => {
    if (variants[v]) return;
    const alone = (v & 1) === 1, cars = (v & 2) === 2;
    const wk = 'wide' + cars, rk = 'resolve' + alone;
    if (!alone) { P[wk] ??= G.pass('rao-wide', W.wide(cars), [H]); P.wideBlur ??= G.pass('rao-wide-blur', W.wideBlur(), [H]); }
    P[rk] ??= G.pass('rao-resolve', W.resolve(alone), [H]);
    const near = G.pass('rao-near', W.near(STEPS, alone, cars, (v & 4) === 4, alone ? SHORT.take : STEPS), [H]);
    variants[v] = { alone, cars, near, wide: alone ? null : P[wk], resolve: P[rk], chain: null, bare: null };
  };
  // Every variant a live switch can reach. Neighbours that load later are picked up in `setup`.
  const makeAll = () => { for (const g of shared.gi ? [0, 1] : [0]) for (const c of shared.cars ? [0, 1] : [0]) { make(key(g, c, 0)); make(key(g, c, 1)); } };
  makeAll();

  const buf = G.uniform(128), u = new Float32Array(32), was = new Float32Array(32).fill(-1);
  const t = { ...TUNE };
  const sw = (k) => app.switch?.(k) ?? { on: true };
  const on = sw('ao');
  let ws = null;
  let gi = false, cars = false, giSw = null, carsSw = null, last = null, late = false;

  const write = () => {
    const high = C.is('high'), G2 = gi ? shared.gi : null, fine = G2?.fine, movers = G2?.movers;
    const fade = high ? CONTACT.fade : CONTACT.lowFade, k = gi ? (high ? SHORT.gain : SHORT.low) : high ? 1 : LOW_GAIN;
    const lit = shared.rTod?.shadow?.contact ?? 1;
    u[0] = C.is('trace') ? 1 : 0; u[1] = C.is('contact') && lit > 0 ? 1 : 0; u[2] = debug; u[3] = gi ? SHORT.leaf / k : 0.5;
    u[4] = t.radius; u[5] = t.gain * k; u[6] = t.crease * k; u[7] = t.power;
    u[8] = t.wide; u[9] = t.wideGain; u[10] = t.shaded; u[11] = cars ? 0 : t.ground;
    u[12] = t.bounce; u[13] = t.specular; u[14] = cars ? t.carsGround : 1; u[15] = t.contact * lit;
    u[16] = t.thick; u[17] = high ? t.slices : 1; u[18] = t.glint; u[19] = t.stack;
    u[21] = gi ? t.giNear : 1; u[22] = t.carsBody;
    u[24] = share(fine?.screen); u[25] = fine ? Math.min(fine.reach ?? 1e4, 1e4) || 0 : 0;
    u[26] = share(movers?.ground); u[27] = share(movers?.body);
    u[28] = high ? CONTACT.steps : CONTACT.lowSteps; u[29] = fade[0]; u[30] = fade[1];
    for (let i = 0; i < 32; i++) if (u[i] !== was[i]) { was.set(u); device.queue.writeBuffer(buf, 0, u); return; }
  };

  return C.wrap({
    gbuffer: ['normal', 'albedo'],
    chain: true,
    drop: ['ao'],
    setup({ G: inner }) { makeAll(); mix?.watch(inner); ws = wscreenAo(ctx, { C, debug, near: (h) => W.near(STEPS, true, false, h, SHORT.take) }); },
    resize(w, h, T) {
      const hw = Math.max(1, Math.floor(w / 2)), hh = Math.max(1, Math.floor(h / 2)), qw = Math.max(1, Math.floor(w / W.RAO_WIDE)), qh = Math.max(1, Math.floor(h / W.RAO_WIDE));
      const U = ctx.ubuf, g0 = T.gbuf[0], g1 = T.gbuf[1];
      const z = G.tex('rao-z', hw, hh, 'r32float');
      const a0 = G.tex('rao-a0', hw, hh, H), a1 = G.tex('rao-a1', hw, hh, H), k = G.tex('rao-k', hw, hh, H);
      const prep = G.draw(P.prep, z, [U, null, T.depth, g0]), across = G.draw(P.across, a1, [a0]);
      const broad = {};
      const build = (V) => {
        const near = G.draw(V.near, a0, [U, buf, T.depth, z, T.color, g0]);
        if (V.alone) return (V.chain = V.bare = [prep, near, across, G.draw(V.resolve, k, [U, buf, a1, T.color, g0, g1])]);
        if (!broad.w0) { broad.w0 = G.tex('rao-w0', qw, qh, H); broad.w1 = G.tex('rao-w1', qw, qh, H); broad.blur = G.draw(P.wideBlur, broad.w1, [buf, broad.w0]); }
        const resolve = G.draw(V.resolve, k, [U, buf, a1, broad.w1, T.color, g0, g1]);
        V.bare = [prep, near, across, resolve];
        return (V.chain = [prep, G.draw(V.wide, broad.w0, [U, buf, z, T.color, g0, g1]), broad.blur, near, across, resolve]);
      };
      for (const V of variants) if (V) build(V);
      ws?.resize(T, { z, k, prep, buf, V: variants[key(1, 0, hinted())], full: { across: P.across, a0 } });
      mix?.attach(ctx.targets?.(), k, T.out);
      last = G.draw(P.apply, T.out, [U, null, T.depth, k], { load: true });
      late = false;
    },
    pre(enc, f) {
      late = false;
      if (!on.on || !(C.is('trace') || C.is('contact'))) return;
      let g = false, c = false;
      if (shared.gi) {
        const b = shared.gi.outer ?? shared.gi.bounds, e = f.eye;
        g = (shared.gi.active ? !!shared.gi.active() : (giSw ??= sw('u-gi')).on) && (!b || (e[0] > b[0] && e[2] > b[1] && e[0] < b[2] && e[2] < b[3]));
      }
      if (shared.cars) {
        carsSw ??= [sw('u-cars'), sw('c-cars-all'), sw('c-cars-contact')];
        c = carsSw[0].on && carsSw[1].on && carsSw[2].on && (shared.cars.values?.contact ?? 1) > 0;
      }
      const V = variants[key(g, c, hinted())] ?? variants[0];
      gi = V.alone; cars = V.cars;
      write();
      if (ws?.run(enc, f, V, u)) { late = !mix?.arm(); return; }
      const chain = u[0] ? V.chain : V.bare;
      for (let i = 0; i < chain.length; i++) G.run(enc, chain[i]);
      late = !mix?.arm();
    },
    mid(enc) {
      if (late) { late = false; G.run(enc, last); }
    },
    stats: () => ({ contact: u[1] > 0, trace: u[0] > 0, gi, cars, tier: C.is('high') ? 'high' : 'low', apply: mix?.on ? 'composite' : 'pass' }),
  });
};
