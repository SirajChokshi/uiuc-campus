import { dayTune } from './r-daygrade-look.js';
// r-post: exposure, gentle local exposure, restrained bloom, a filmic grade and a last anti-aliasing or
// sharpening pass. Replaces the baseline post chain with one compute pass and two full-screen passes.
import { bodyShare } from './r-daygrade-look.js';
import { cost } from './r-cost.js';
import { buildGi, lawnOff, RPOST_GI, RPOST_TUNE, SKY_FROM } from './r-post-gi.js';
import { LOOK, solveCurve } from './r-post-look.js';
import { arrival } from './warrive.js';
import { steadyExposure } from '../steady-nlook-exposure.js';
import * as W from './r-post-wgsl.js';
import { woodsNear } from './wwoods.js';
import { ysharp, sharpenWGSL, SIZE as YSIZE } from './ysharp.js';
import { ywoodUse } from './ywood.js';
import { behindSun, behindLight } from './r-post-gi.js';

/** Levels are stops. */
export const RPOST = {
  meter: {
    /** Metered level expected at 15:45 (the game's) and the exposure there. */
    prior: -2.824, base: 0.05,
    /** Share of a difference made up for in frames [brighter, darker] than expected. */
    adapt: [0.55, 0.62],
    /** Further share made up for in real shade. */
    deep: 0.32, deepFrom: 0.7,
    range: [1.5, 2.8],
    /** Highlights this far over `prior` hold back opening up, which still keeps `keep` of the shortfall. */
    ceiling: 2.4, keep: 0.6,
    sky: 0.5, near: 9, nearWeight: 0.5,
    /** Rates per second, size of differences eased slowly, and fastest change in stops per second. */
    toDark: 0.8, toLight: 1.3, steady: 0.22, fastest: 1.0,
    /** Frames and seconds after a cut during which exposure follows at once. */
    settleFrames: 4, settle: 0.2,
  },
  local: {
    strength: 1,
    /** Four-slice bilateral grid: sizes, level of the first slice, spacing, spread, reach in cells, weight of sky. */
    cells: [96, 54], grid: [64, 36], from: -2.4, step: 1.4, spread: 1.8, reach: 10, sky: 0.5,
    /** Share of the pixel's own level in judging its region. */
    own: 0.3,
    /** Broad shade opens below `open`; broad highlights are held above `hold`. */
    open: -0.5, openShare: 0.5, openMost: 1.0,
    hold: 0.5, holdShare: 0.6, holdMost: 1.0,
    /** Further easing of highlights that opened exposure pushed up, at most `easeMost` of that opening. */
    ease: 1.2, easeShare: 0.6, easeMost: 0.6,
    /** Mild gain on differences inside a region. */
    crisp: 0.3, crispMost: 0.35,
  },
  /** Thresholds are scene luminance; `follow` is the share of exposure that scales the glow. */
  bloom: { strength: 0.45, from: 1.8, knee: 0.8, clamp: 150, wide: 0.6, levels: 4, follow: 0.5 },
  vignette: 0.2,
  /** With temporal anti-aliasing; at most 0.2. */
  sharpen: 0.07,
  aa: { edge: 0.125, floor: 0.05, sub: 0.5 },
};

/** The fixed part of the uniform block. */
function profile(look) {
  const M = RPOST.meter, L = RPOST.local;
  return Float32Array.of(...solveCurve(look), 0, look.lift, look.liftFrom, look.liftMost, 0,
    M.prior, M.base, M.adapt[0], M.adapt[1], M.deep, M.deepFrom, M.range[1], M.keep,
    L.open, L.openShare, L.openMost, L.crisp, L.hold, L.holdShare, L.holdMost, L.crispMost);
}

import { envPost } from './r-env-post.js';

export default async (ctx) => {
  const { G, device: d, app } = ctx, C = RPOST, M = C.meter;
  const temporal = !!ctx.shared.rTemporal;

  // Fixed working size, so cost and look hold across resolutions.
  const f0 = app.frame, aspect = f0 && f0.height ? f0.width / f0.height : 16 / 9;
  const sh = 216, sw = Math.max(64, Math.min(512, Math.round((sh * aspect) / 8) * 8));

  const keep = (name, w, h) => G.tex('rpost.' + name, w, h, 'rgba16float', { usage: 12, keep: true });
  const small = keep('small', sw, sh), info = keep('info', sw, sh);
  const cells = keep('cells', ...C.local.cells), grid = keep('grid', ...C.local.grid);
  const downs = [], ups = [];
  for (let i = 0; i < C.bloom.levels; i++) downs.push(keep('down' + i, sw >> (i + 1), sh >> (i + 1)));
  for (let i = 0; i < C.bloom.levels - 1; i++) ups.push(keep('up' + i, downs[i].w, downs[i].h));

  const crisp = temporal ? ysharp(app, ctx.Q) : null;
  const u = new Float32Array(44 + (crisp ? YSIZE : 0)), ubuf = G.uniform(u.byteLength);
  u[4] = C.bloom.strength; u[5] = C.local.strength; u[6] = C.vignette; u[7] = C.sharpen; u.set(profile(LOOK), 8);
  const curve0 = u[8], curve1 = u[9], woods = woodsNear(app, ctx.Q);
  ywoodUse(ctx.Q);
  const curve2 = u[10], glade = app.switch?.('ycover') ?? { on: true };

  const P = {
    gather: G.compute('rpost-gather', W.gather(C, sw, sh)),
    meter: G.compute('rpost-meter', W.meter(C)),
    cells: G.compute('rpost-cells', W.cells(C)),
    grid: G.compute('rpost-grid', W.grid(C)),
    down: G.compute('rpost-down', W.down(C)),
    up: G.compute('rpost-up', W.up(C)),
    grade: G.pass('rpost-grade', W.grade(C), ['rgba8unorm']),
    last: G.pass('rpost-last', temporal ? (crisp ? sharpenWGSL(W.sharpen(C)) : W.sharpen(C)) : W.antialias(C), [app.format]),
    copy: G.pass('rpost-copy', W.copy(C), [app.format]),
  };
  // c-r-post-local, -glare, -balance, -finish, -form. `all` off leaves metering and the display transform.
  // The low tier gathers fewer samples, halves the local taps and drops glare and sharpening.
  // Without a last step the gi chain draws straight to the canvas.
  const K = cost(ctx, ['local', 'glare', 'balance', 'finish', 'form']);
  const tune = { ...dayTune(ctx, RPOST_TUNE) };
  const body = app.switch?.('tone-body') ?? { on: true }, body0 = u[22];
  const retune = (o = {}) => {
    for (const k in tune) if (Number.isFinite(+o[k]) && o[k] !== null && o[k] !== '') tune[k] = Math.max(0, +o[k]);
    u[36] = Math.max(0, 1 + (tune.colour - 1) * RPOST_GI.colourSpan); u[37] = tune.warmth; u[38] = tune.contrast; u[39] = tune.leaf; u[40] = tune.calm; u[41] = tune.sun; u[42] = tune.dim;
    return { ...tune };
  };
  retune(Object.fromEntries((ctx.Q?.get('rpost') ?? '').split(',').filter(Boolean).map((kv) => kv.split(':'))));
  ctx.shared.rPost = { tune: retune };
  const traced = envPost(ctx, buildGi, G, { ubuf, small, info, sw, sh, rates: M, format: app.format }, RPOST_GI);
  await G.ready();

  const job = (p, out, list, part = null) => ({ pipe: p.pipe, group: G.bind(p, list), x: Math.ceil(out.w / 8), y: Math.ceil(out.h / 8), part, tier: 0 });
  const cdesc = { label: 'rpost.prepare' };
  let fixed = null, jobs = null, grade = null, last = null, copy = null, ldr = null;

  let giSwitch = null, tracedOn = null, chain = null;

  const prev = new Float32Array(6);
  let fresh = true, frames = 0, left = 0, cuts = 0;
  const arrived = app.embedded ? (app.arrive = arrival(app, ctx.shared)) : null;
  const steady = steadyExposure(app, ctx.shared);

  return K.wrap({
    chain: true,
    resize(w, h, T) {
      const ex = ctx.exposure;
      steady?.watch(ctx.shade);
      // Other plugins have all been created by now, whatever their order.
      if (ctx.shared.gi) giSwitch = app.switch?.('u-gi') ?? { on: true };
      // r-sky already steadies its own dome against exposure.
      u[3] = ctx.shared.rSky ? 0 : C.local.easeMost;
      if (!fixed) {
        fixed = [{ pipe: P.meter.pipe, group: G.bind(P.meter, [ubuf, small, info, ex]), x: 1, y: 1, part: null, tier: 0 },
          job(P.cells, cells, [small, info, ex, cells], 'local'), job(P.grid, grid, [cells, G.lin, grid], 'local')];
        for (let i = 0; i < downs.length; i++) fixed.push(job(P.down, downs[i], [i ? downs[i - 1] : small, G.lin, downs[i]], 'glare'));
        for (let i = ups.length - 1; i >= 0; i--) fixed.push(job(P.up, ups[i], [downs[i], ups[i + 1] ?? downs[i + 1], G.lin, ups[i]], 'glare'));
      }
      jobs = [job(P.gather, small, [T.out, T.depth, G.lin, small, info]), ...fixed];
      ldr = G.tex('rpost.ldr', w, h, 'rgba8unorm');
      grade = G.draw(P.grade, ldr, [ubuf, T.out, G.lin, ex, ups[0], grid]);
      chain = giSwitch ? traced(T, ldr, ex) : null;
      crisp?.resize(w, h);
      last = G.draw(P.last, ldr, temporal ? (crisp ? [ldr, ubuf, G.lin] : [ldr, ubuf]) : [ldr, G.lin]);
      copy = G.draw(P.copy, ldr, [ldr]);
    },
    post(enc, f, T, target) {
      const e = f.eye, v = f.view, dt = Math.max(0, f.dt || 0);
      crisp?.fill(u);
      const gi = !!giSwitch?.on && (ctx.shared.gi.active?.() ?? true);
      if (gi !== tracedOn) { tracedOn = gi; fresh = true; }
      // A cut: the eye jumps, the view swings round or temporal history restarts.
      const moved = Math.hypot(e[0] - prev[0], e[1] - prev[1], e[2] - prev[2]);
      const facing = v[2] * prev[3] + v[6] * prev[4] + v[10] * prev[5];
      const rt = ctx.shared.rTemporal;
      const swung = moved > Math.max(4, dt * 120) || facing < 0.7 || !!rt?.reset;
      const cut = (steady ? steady.cut(f, moved, swung) : swung) || fresh || !!chain?.cut?.();
      prev[0] = e[0]; prev[1] = e[1]; prev[2] = e[2]; prev[3] = v[2]; prev[4] = v[6]; prev[5] = v[10];
      u[22] = gi ? (body.on && temporal ? bodyShare(ctx.shared.rEnv, app) : 0) : body0;
      fresh = false;
      if (cut) { frames = M.settleFrames; left = M.settle; cuts++; }
      const at = ctx.AT.post;
      // Depth at SKY_FROM metres, kept short of the far plane.
      const pj = f.proj; u[43] = pj ? Math.min(pj[14] / SKY_FROM - pj[10], 0.999999) : 0.99998;
      if (gi) {
        // Row of the horizon in the middle of the frame, 0 at the top.
        const hl = Math.hypot(v[2], v[10]) || 1, hx = -v[2] / hl, hz = -v[10] / hl;
        const ahead = Math.max(-(v[2] * hx + v[10] * hz), 0.05), rise = v[1] * hx + v[9] * hz;
        u[3] = pj ? Math.min(2, Math.max(-1, 0.5 - (0.5 * rise * pj[5]) / ahead)) : 0.43;
      } else u[3] = ctx.shared.rSky ? 0 : C.local.easeMost;
      // The gi chain has no use for the plain curve; that slot tells it how far the sun is behind the camera.
      u[8] = gi && ctx.U ? behindSun(v, ctx.U.subarray(ctx.AT.sun, ctx.AT.sun + 3)) * behindLight(ctx.shared.rEnv) : curve0;
      const landing = arrived?.track(dt);
      u[0] = dt; u[1] = frames > 0 || left > 0 || ctx.U[at + 1] > 0.5 || landing ? 1 : 0; u[2] = ctx.U[at + 2];
      if (frames > 0) frames--;
      left -= dt;
      const tier = K.is('high') ? 1 : 2, local = K.is('local'), glare = tier === 1 && K.is('glare'), form = local && K.is('form');
      u[4] = glare ? C.bloom.strength : 0; u[5] = local ? C.local.strength : 0;
      u[9] = gi ? woods(e[0], e[2]) : curve1; u[11] = lawnOff(ctx.shared.rEnv);
      u[10] = gi ? (glade.on ? 1 : 0) : curve2;
      u[32] = local ? 1 : 0; u[33] = glare ? 1 : 0; u[34] = K.is('balance') ? 1 : 0; u[35] = form ? 1 : 0;
      d.queue.writeBuffer(ubuf, 0, u);

      const run = gi ? chain.now?.() ?? chain : null;
      const c = enc.beginComputePass(cdesc), list = gi ? run.jobs : jobs;
      for (let i = 0; i < list.length; i++) {
        const j = list[i];
        if ((j.part === 'local' && !local) || (j.part === 'glare' && !glare) || (j.part === 'form' && !form) || (j.tier && j.tier !== tier)) continue;
        c.setPipeline(j.pipe); c.setBindGroup(0, j.group); c.dispatchWorkgroups(j.x, j.y);
      }
      c.end();
      const finish = K.is('finish') && (tier === 1 || !temporal);
      if (gi && !finish) { run.direct.desc.colorAttachments[0].view = target; G.run(enc, run.direct); return; }
      G.run(enc, gi ? run.grade : grade);
      const out = finish ? last : copy;
      out.desc.colorAttachments[0].view = target;
      G.run(enc, out);
    },
    stats: () => ({ look: tracedOn ? 'gi' : 'plain', passes: 3, dispatches: tracedOn ? chain.jobs.length - 2 : jobs?.length ?? 0, last: temporal ? 'sharpen' : 'antialias', cuts, ...(crisp && { ysharp: crisp.stats() }), ...steady?.stats() }),
  });
};
