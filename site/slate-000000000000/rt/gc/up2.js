// gc-up2: draws the whole engine frame, movers included, below the canvas size and rebuilds the full frame with a
// temporal resolve derived from r-taa's. r-post then runs at full size.
//
//   ?up2=0.7 | ?up2=0.8x0.9      share of each axis drawn (0.4-1); 0.7 by default, 0.85 is gentler
//   gc-up2                       the whole path. ?off=gc-up2 at load leaves the engine untouched.
//   gc-up2-foot                  material footprints follow the output pixel
//   gc-up2-sharp                 stronger final sharpening
//   gc-up2-cast                  relights history under movers' shadows at rest
//   gc-up2-gait                  clean outlines on the walking player; the game calls app.up2.gait
//   ?gclive=1                    both paths are built and gc-up2 toggles live
//   ?up2tune=narrow:6.5,lift:0.12    overrides of TUNE; app.up2.retune() does the same live
import { Gpu } from '../shade-gpu.js';
import { GAIT, GAIT_ROWS, GAIT_AT, GAIT_LEN, fillGait, placeGait, gaitLane } from './up2-gait.js';
import * as W from './up2-wgsl.js';
import * as Cast from './up2-cast.js';
import { UKERN, UK_ROWS, fillUkern, ukernLane } from './ukern.js';
import { upindoor } from '../upindoor.js';

const SCALE = [0.7, 0.7];
/**
 * Tuning at 0.7 of each axis; `tuned` eases it toward r-taa's as the scale nears 1.
 * At rest: narrow (kernel falloff in output px), still (weight kept), loose and pad (clamp margin, relative and
 * fixed), bodyPad (margin on movers), hold (history kept when the clamp bites), seed (weight of the first frame),
 * open (kernel width at first), blend, rest, calm, fade. Without history: solo, soloCrisp, soloRing.
 * Lawn: blade and lawn (strength on each), turfMix (share of the wide kernel), turfPad, turfLen, turfSway, turfMove.
 * Slow motion on built surfaces: slowLen, slowBox, slowCrisp, slowFresh, slowBoost, slowWide, slowStat, slowRing
 * (factors), slowCubic, slowConf, slowMix, slowTo (px), liftSlow.
 * Change at rest: change and changeDev (thresholds), changeKeep, changeReach, changeMix, changePad, changeAgree.
 * Movers' shadows at rest: cast (strength of relighting, 0 off), castStep and castFollow (change that starts and
 * continues it), castLen and castPad (history length and margin meanwhile), castMost (most gain in stops),
 * castLinger (frames), castLeaf and castTurf (threshold factors on foliage and turf), castTint (colour followed).
 * Moving water, where r-taa marks it: wetLen (factor on r-taa's history length, 0 off), wetMix, wetBox, and
 * wetCrisp (factor on the sharpening of the wide kernel there; 0 leaves that kernel plain).
 * damp: how far wet paving at rest takes r-taa's tight clamp.
 * Final sharpening: sharp and liftMove in motion, sharpRest and lift at rest. phases: length of the jitter cycle.
 * foot, footRest: how far material footprints shrink toward (1) or past the output pixel.
 */
export const TUNE = {
  wide: 4.5, narrow: 6.5, crisp: 0.75, rest: 0.002,
  len: 1.05, tight: 1.2, loose: 1.0, still: 32,
  boost: 2.2, fresh: 1.0, mover: 0.9, reject: 2.5,
  cubic: 0.8, stat: 2.0, ring: 0.5, pad: 0.08,
  seed: 0.5, blend: 0.0, calm: 0.03, open: 0.5,
  solo: 4.0, soloCrisp: 0.6, soloRing: 0.3, bodyPad: 0.1,
  hold: 0.5, fade: 0.25, blade: 1.0, lawn: 0.8,
  slowLen: 2.0, slowBox: 1.4, slowCrisp: 1.1, slowFresh: 0.5,
  slowBoost: 0.6, slowTo: 10.0, slowCubic: 0.7, slowMix: 0.0,
  turfMix: 0.6, turfPad: 0.25, turfLen: 0.8, turfSway: 0.3,
  slowConf: 1.0, slowWide: 1.0, slowStat: 1.0, slowRing: 1.0,
  change: 0.01, changeDev: 0.7, changeKeep: 0.1, changeReach: 3.0,
  changeMix: 0.8, changePad: 0.0, changeAgree: 0.4, turfMove: 1.0,
  cast: 1.0, castLen: 8.0, castPad: 0.3, castMost: 3.0,
  wetLen: 1.0, wetMix: 0.8, wetBox: 1.0, wetCrisp: 2.5,
  castStep: 0.1, castFollow: 0.03, castLinger: 12, castLeaf: 1.5, castTurf: 1.5, castTint: 1.0,
  foot: 1.0, footRest: 1.25, sharp: 0.1, sharpRest: 0.1, lift: 0.12, liftMove: 0.1, liftSlow: 0.25, spread: 1.0, phases: 32,
  damp: 1.0,
  ...UKERN, // turf at rest, see ukern.js
  ...GAIT, // the walking player, see up2-gait.js
};
const KEYS = Object.keys(TUNE).slice(0, 60);
export function tuned(k, over = {}) {
  const s = Math.min(1.2, Math.max(0, (1 - k) / 0.3)), ease = (a, b) => a + (b - a) * s;
  return { ...TUNE, lift: ease(0, TUNE.lift), footRest: ease(1, TUNE.footRest), liftMove: ease(0, TUNE.liftMove), liftSlow: ease(0, TUNE.liftSlow), sharpRest: ease(0.08, TUNE.sharpRest), crisp: ease(0.6, TUNE.crisp), len: ease(0.8, TUNE.len), boost: ease(1.8, TUNE.boost), sharp: ease(0.08, TUNE.sharp), ...over };
}
/** Fills the up2 uniform block for input w x h and output W x H. */
export function fillTune(U, t, w, h, W, H) {
  const rx = W / w, ry = H / h;
  U.set([w, h, 1 / w, 1 / h, rx, ry], 0);
  KEYS.forEach((k, i) => { U[8 + i] = t[k]; });
  // Mean sample weight over where samples fall, so history keeps the length set.
  let s = 0;
  for (let i = 0; i < 256; i++) { const x = (halton(i + 1, 2) - 0.5) * rx, y = (halton(i + 1, 3) - 0.5) * ry; s += Math.max(t.rest, 2 ** (-t.narrow * (x * x + y * y))); }
  U[6] = s / 256;
  let m = 0;
  for (let i = 0; i < 128; i++) { const x = (halton(i + 1, 2) - 0.5) * rx, y = (halton(i + 1, 3) - 0.5) * ry; m += 2 ** (-3 * (x * x + y * y)); }
  U[7] = m / 128;
  if (U.length >= UK_ROWS * 4) fillUkern(U, t, rx, ry);
  if (U.length >= GAIT_ROWS * 4) fillGait(U, t);
  return U;
}
const PROBES = [[0, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };

function mul(a, b, o) {
  for (let c = 0; c < 16; c += 4) for (let r = 0; r < 4; r++) o[c + r] = a[r] * b[c] + a[4 + r] * b[c + 1] + a[8 + r] * b[c + 2] + a[12 + r] * b[c + 3];
  return o;
}
function unrigid(m, o) {
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 4 + r] = m[r * 4 + c];
  for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14]);
  o[3] = o[7] = o[11] = 0; o[15] = 1;
  return o;
}
const shift = (f, jx, jy, w, h) => {
  const sx = (2 * jx) / w, sy = (-2 * jy) / h, P = f.proj, VP = f.viewProj, IV = f.invViewProj;
  P[8] -= sx; P[9] -= sy;
  for (let i = 0; i < 16; i += 4) { VP[i] += sx * VP[i + 3]; VP[i + 1] += sy * VP[i + 3]; }
  for (let i = 0; i < 4; i++) IV[12 + i] -= sx * IV[i] + sy * IV[4 + i];
};

function scaleOf(Q) {
  const v = (Q.get('up2') ?? '').split('x').map(Number);
  const ok = (x) => x >= 0.4 && x <= 1;
  if (!ok(v[0])) return SCALE;
  return [v[0], ok(v[1]) ? v[1] : v[0]];
}

/** Called before plugins load. Returns null when the path stays out. */
/** Calls `take` with every renderer stored on `app`, after whoever was already waiting for it. */
export function awaitRenderer(app, take) {
  const was = Object.getOwnPropertyDescriptor(app, 'renderer');
  let R;
  const mine = { configurable: true, enumerable: true, get: () => R, set(v) {
    if (was?.set) {
      was.set.call(this, v);
      v = was.get.call(this);
      if (Object.getOwnPropertyDescriptor(app, 'renderer')?.set !== mine.set) Object.defineProperty(app, 'renderer', mine);
    }
    R = v;
    take(v);
  } };
  Object.defineProperty(app, 'renderer', mine);
}

export function up2(app, ctx) {
  const Q = ctx.Q;
  if (!app.embedded || !app.switch) return null;
  const live = Q.has('gclive') && Q.get('gclive') !== '0';
  const state = { on: false, why: '' };
  app.gc = { ...app.gc, up2: state };
  let toggle = () => {};
  const sw = app.switch('gc-up2', () => toggle());
  if (!sw.on && !live) { state.why = 'off'; return null; }
  const swFoot = app.switch('gc-up2-foot'), swSharp = app.switch('gc-up2-sharp'), swCast = app.switch('gc-up2-cast');

  const over = {};
  for (const kv of (Q.get('up2tune') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in TUNE && v && Number.isFinite(+v)) over[k] = +v; }
  let [kx, ky] = scaleOf(Q);
  const tune = tuned(Math.sqrt(kx * ky), over);

  // Record r-taa's shaders and let r-post's full-size passes, and the variants other plugins derive from them
  // (`renv-post-*`), read the smaller depth. r-taa's own resolve stays built: indoors the frame is drawn whole.
  const G = ctx.G, pass0 = G.pass.bind(G), code = new Map();
  let broken = '', lifts = false;
  G.pass = (label, src, targets, extra) => {
    if (label.startsWith('rtaa-')) code.set(label, src);
    else if (!broken && (label.startsWith('rpost-') || /post/.test(label)) && typeof src === 'string') {
      try {
        if (label !== 'rpost-last') return pass0(label, W.postDepth(src), targets, extra);
        const more = W.sharpen(src); lifts = more !== src;
        return pass0(label, more, targets, extra);
      } catch (e) { broken = e.message; }
    }
    return pass0(label, src, targets, extra);
  };

  const own = new Gpu(app.device);
  const api = { state, tune, active: false, w: 0, h: 0, W: 0, H: 0, out: null, foot: null, over: null };
  let taa = null, post = null, pipes = null, cast = null, kern = null, limbs = null;
  const fail = (why) => { state.on = false; state.why = String(why).slice(0, 200); taa = null; api.foot = null; };

  /** After plugins are made and before the lighting shader is composed. */
  api.compose = (plugs) => {
    const t = plugs.find((p) => p.name === 'r-taa'), o = plugs.find((p) => p.name === 'r-post');
    if (broken) return fail(broken);
    if (!t?.begin || !t.hdr || !o?.post || !ctx.shared.rTemporal) return fail('needs r-taa and r-post');
    // Stages before r-taa (r-wet) draw at the smaller size like the rest of the frame.
    if (plugs.some((p, i) => (p.hdr && p !== t && i > plugs.indexOf(t)) || (p.post && p !== o))) return fail('another stage runs after r-taa or beside r-post');
    if (!code.has('rtaa-resolve-mv') || !code.has('rtaa-lean-mv')) return fail('r-taa has no motion vectors');
    let full, lean;
    try { full = W.resolve(code.get('rtaa-resolve-mv')); lean = W.resolve(code.get('rtaa-lean-mv'), true); } catch (e) { return fail(e.message); }
    kern = ukernLane(app, live, state);
    if (kern) [full, lean] = kern.build(full, lean);
    limbs = gaitLane(app, live, state);
    if (limbs) [full, lean] = limbs.build(full, lean);
    pipes = { full: own.pass('up2-resolve', full, ['rgba16float']), lean: own.pass('up2-lean', lean, ['rgba16float']), stretch: own.pass('up2-stretch', W.STRETCH, ['rgba16float']),
      lift: own.pass('up2-lift', W.LIFT, ['rgba16float'], { depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' } }) };
    if (app.hooks?.run && (swCast.on || live)) cast = Cast.caster(own);
    taa = t; post = o; api.foot = W.footprints;
  };

  /** Called while the host attaches, before the target pool does. */
  api.install = (shade, o) => {
    api.stages(o);
    if (!taa) return;
    const pool = ctx.targetPool, attach0 = pool.attach;
    pool.attach = (...a) => { attach0.apply(pool, a); api.attach(shade); };
  };

  /** Before the target pool wraps the stages. */
  api.stages = ({ C, T, inPlace, gl }) => {
    if (!taa) return;
    if (!C || inPlace || !gl.motion || !ctx.targetPool) return fail('needs chained targets and motion vectors');
    const T0 = taa, P0 = post, d = app.device, rt = ctx.shared.rTemporal;
    let phases = 8;
    const table = new Float32Array(128);
    for (let i = 0; i < 64; i++) { table[i * 2] = (halton(i + 1, 2) - 0.5) * tune.spread; table[i * 2 + 1] = (halton(i + 1, 3) - 0.5) * tune.spread; }

    const R = new Float32Array(32), rbuf = own.uniform((8 + 12 * 8) * 16);
    const U = new Float32Array(Math.max(W.ROWS, UK_ROWS, GAIT_ROWS) * 4), ubuf = own.uniform(U.byteLength);
    const near = d.createSampler({});
    const toW = new Float64Array(16), M = new Float64Array(16);
    const keep = [new Float32Array(16), new Float32Array(16), new Float32Array(16)];
    const rw = ctx.shared.rWet, wetSw = rw && app.switch('u-r-wet');
    const cBoost = app.switch('c-r-taa-boost'), cRegions = app.switch('c-r-taa-regions'), cHigh = app.switch('c-r-taa-high'), cAll = app.switch('c-high');
    const lowAtLoad = (Q.get('tier.r-taa') ?? Q.get('q.r-taa') ?? Q.get('tier') ?? Q.get('q')) === 'low';
    let hist = null, draws = null, stretch = null, side = 0, jittered = false, resolved = false, frames = 0, postU = null, big = null, cur = 0, calm = 1, drift = 0, follow = false, followed = 0;
    const slots = [...gl.on.map((o, i) => (o ? i : -1)).filter((i) => i >= 0), 3];
    const slotFormat = (i) => (i === 3 ? 'rg16float' : gl.formats[i]);
    // Built ahead, since compiling on first use would stall a frame.
    const slotPipe = own.pass('up2-slots', W.liftSlots(slots.length), slots.map(slotFormat));

    const fill = () => { Object.assign(tune, tuned(Math.sqrt(kx * ky), over)); fillTune(U, tune, api.w, api.h, api.W, api.H); if (!kern?.on) fillUkern(U, tune, api.W / api.w, api.H / api.h, false); fillGait(U, tune, !!limbs?.on); d.queue.writeBuffer(ubuf, 0, U); };
    kern?.watch(() => { if (hist) fill(); });
    limbs?.watch(() => { if (hist) fill(); });
    // The body whose limbs move this frame; it holds for one resolve.
    let walker = null, walked = true;
    api.gait = (b) => { walker = b; };
    placeGait(U, null);
    api.retune = (o) => { Object.assign(over, o); if (hist) fill(); return { ...tune }; };

    const t0 = { resize: T0.resize, begin: T0.begin, hdr: T0.hdr, stats: T0.stats };
    const p0 = { resize: P0.resize, post: P0.post };

    T0.resize = (w, h, T) => {
      own.release(); cast?.drop(); hist = null; big = null; resolved = false; jittered = false; api.out = null;
      if (!api.active) return t0.resize.call(T0, w, h, T);
      // r-taa still tracks the camera and detects cuts; its own targets shrink to a pixel and are never drawn.
      const draw0 = G.draw;
      G.draw = () => ({});
      try { t0.resize.call(T0, 1, 1, T); } finally { G.draw = draw0; }
      hist = [0, 1].map((i) => own.tex('up2-hist' + i, api.W, api.H, 'rgba16float'));
      cast?.resize(w, h, T);
      const fix = cast ? cast.fix : own.tex('up2-cast-none', 1, 1, 'rgba16float');
      const mk = (P, lean) => [0, 1].map((i) => own.draw(P, hist[i], [rbuf, ctx.exposure, T.out, hist[1 - i], T.depth, T.gbuf[0], own.lin, lean ? null : near, T.motion, ubuf, T.color, fix]));
      draws = { full: mk(pipes.full, false), lean: mk(pipes.lean, true) };
      stretch = [0, 1].map((i) => own.draw(pipes.stretch, hist[i], [T.out, own.lin]));
      side = 0; phases = Math.max(8, Math.min(64, Math.round(tune.phases)));
      R.set([api.W, api.H, 1 / api.W, 1 / api.H], 20);
      fill();
    };

    T0.begin = (enc, f, v) => {
      if (!api.active) return t0.begin.call(T0, enc, f, v);
      keep[0].set(f.proj); keep[1].set(f.viewProj); keep[2].set(f.invViewProj);
      const n0 = rt.frame;
      const r = t0.begin.call(T0, enc, f, v);
      jittered = rt.frame !== n0;
      if (!jittered) return r;
      f.proj.set(keep[0]); f.viewProj.set(keep[1]); f.invViewProj.set(keep[2]);
      const k = (n0 % phases) * 2, jx = table[k], jy = table[k + 1];
      R.set(mul(rt.prevViewProj, unrigid(f.view, toW), M), 0);
      // How far the camera carries points 20 m away, in output pixels.
      let far = 0;
      for (const [x, y] of PROBES) {
        const X = (x * 20) / f.proj[0], Y = (y * 20) / f.proj[5], w = M[3] * X + M[7] * Y - M[11] * 20 + M[15];
        if (w <= 0) { far = 1e3; break; }
        far = Math.max(far, Math.hypot((((M[0] * X + M[4] * Y - M[8] * 20 + M[12]) / w - x) * api.W) / 2, (((M[1] * X + M[5] * Y - M[9] * 20 + M[13]) / w - y) * api.H) / 2));
      }
      const want = 1 - Math.min(1, Math.max(0, (far - 0.1) / 1.5));
      calm = rt.reset ? want : calm + (want - calm) * (want < calm ? 0.5 : 0.15);
      api.calm = calm;
      const sl = 1 - Math.min(1, Math.max(0, (far - tune.slowTo * 0.35) / (tune.slowTo * 0.65)));
      drift = rt.reset ? sl : drift + (sl - drift) * 0.3;
      R[16] = f.proj[0]; R[17] = f.proj[5]; R[18] = f.proj[10]; R[19] = f.proj[14];
      R[24] = jx; R[25] = jy; R[26] = rt.reset || !resolved ? 1 : 0;
      R[28] = cBoost.on ? 1 : 0; R[29] = 1; R[30] = cRegions.on ? 1 : 0;
      // Movers' shadows are followed only while the camera rests.
      follow = !!cast && swCast.on && tune.cast > 0 && far < tune.fade && !app.solo && !!app.hooks.has('hdr');
      followed = 0;
      if (!follow) cast?.rest();
      R[31] = follow ? 1 : 0;
      // The same range over which r-wet turns paving glossy.
      R[27] = rw && wetSw.on && rw.snowCover < 0.05 ? Math.min(1, Math.max(0, (rw.wet - 0.2) / 0.2)) * Math.min(1, Math.max(0, tune.damp)) : 0;
      d.queue.writeBuffer(rbuf, 0, R);
      rt.jitter[0] = jx; rt.jitter[1] = jy;
      shift(f, jx, jy, api.w, api.h);
      return r;
    };

    T0.hdr = (enc, f, T) => {
      if (!api.active) return t0.hdr.call(T0, enc, f, T);
      if (!jittered) return undefined;
      jittered = false;
      // r-taa puts back the matrices it saved; its own draws are skipped.
      const run = G.run; G.run = () => {};
      try { t0.hdr.call(T0, enc, f, T); } finally { G.run = run; }
      const low = lowAtLoad || !cHigh.on || !cAll.on, i = side;
      side ^= 1; cur = i;
      if (follow && followed < 2) { if (!followed) cast.rest(); R[31] = 0; d.queue.writeBuffer(rbuf, 124, R, 31, 1); }
      follow = false; followed = 0;
      if (limbs?.ready && (walker || walked)) { placeGait(U, walker, keep[0], api.w, api.h); d.queue.writeBuffer(ubuf, GAIT_AT * 4, U, GAIT_AT, GAIT_LEN); walked = !!walker; }
      walker = null;
      own.run(enc, (low ? draws.lean : draws.full)[i]);
      resolved = true; frames++;
      api.out = hist[i].view;
      return undefined;
    };
    const ensure = (enc) => {
      if (api.out) return;
      // r-taa resolved nothing this frame.
      const i = side; side ^= 1; cur = i;
      const on = C.on; C.on = C.cur !== C.home;
      own.run(enc, stretch[i]); C.on = on;
      api.out = hist[i].view; resolved = false;
    };

    // ---- stages between the resolve and post: `ctx.late` (falling rain, lightning) and outside `late` hooks.
    // They get the frame at full size, in targets made on first use, so the history stays clean.
    const lift = (enc, more) => {
      ensure(enc);
      if (!big) {
        const color = own.tex('up2-over', api.W, api.H, 'rgba16float', { usage: 0x15 }), depth = own.tex('up2-depth', api.W, api.H, 'depth32float');
        const att = { view: depth.view, depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 1 };
        big = { color, depth, done: false, slots: null, draws: hist.map((h) => own.draw(pipes.lift, color, [h, T.depth], { depth: att })),
          T: { ...T, w: api.W, h: api.H, color: color.view, out: color.view, depth: depth.view } };
      }
      if (!big.done) { own.run(enc, big.draws[cur]); big.done = true; api.out = big.color.view; }
      if (more && !big.slots) {
        const src = slots.map((i) => T.gbuf[i]), dst = slots.map((i) => own.tex('up2-g' + i, api.W, api.H, slotFormat(i), { usage: 0x15 }));
        big.slots = { dst, draw: own.draw(slotPipe, dst, src) };
      }
      if (more && !big.slots.done) { own.run(enc, big.slots.draw); big.slots.done = true; }
      return big;
    };
    const H = app.hooks, run0 = H?.run, has0 = H?.has;
    let lateFn = null, lateHook = false, inside = false;
    const stand = (S, enc) => {
      const o = Object.create(S);
      const slot = (i) => { const k = slots.indexOf(i); return k < 0 ? null : lift(enc, true).slots.dst[k]; };
      Object.defineProperties(o, {
        width: { value: api.W }, height: { value: api.H },
        color: { get: () => lift(enc, false).color.view }, colorTexture: { get: () => lift(enc, false).color.t },
        depth: { get: () => lift(enc, false).depth.view }, depthTexture: { get: () => lift(enc, false).depth.t },
        gbuf: { get: () => [0, 1, 2].map((i) => slot(i)?.view ?? null) }, gbufTextures: { get: () => [0, 1, 2].map((i) => slot(i)?.t ?? null) },
        motion: { get: () => slot(3).view }, motionTexture: { get: () => slot(3).t },
      });
      return o;
    };
    if (H) {
      H.has = (k) => (inside && k === 'late' ? false : has0(k));
    }
    if (cast) {
      const all = ctx.shared.daycarGround ? app.switch('c-r-daycar-ground-all') : null;
      H.run = function (k, enc, f, target, shadow) {
        if (k !== 'hdr' || !follow || !api.active || target?.view !== C.home) return run0.call(this, k, enc, f, target, shadow);
        cast.before(enc);
        const r = run0.call(this, k, enc, f, target, shadow);
        followed = cast.after(enc, tune, !!(all?.on && ctx.shared.daycarGround.whole), R[26] > 0.5) ? 2 : 1;
        return r;
      };
    }
    const runLate = (enc, f) => {
      const fn = lateFn, hook = lateHook;
      lateFn = null; lateHook = false;
      if (!fn && !hook) return;
      const w = f.width, h = f.height;
      f.width = api.W; f.height = api.H;
      try {
        if (fn) fn(enc, f, lift(enc, false).T);
        if (hook) {
          // The hook sees the full-size frame; its targets are filled only if it looks at them, so an empty
          // hook costs nothing.
          let o = null; api.over = (S) => (o ??= stand(S, enc));
          try { run0.call(H, 'late', enc, f, null); } finally { api.over = null; }
        }
      } finally { f.width = w; f.height = h; }
    };
    api.hold = (fn, hook) => { lateFn = fn; lateHook = hook; inside = true; if (big) { big.done = false; if (big.slots) big.slots.done = false; } };
    api.drop = () => { inside = false; lateFn = null; lateHook = false; };

    T0.stats = () => (api.active ? { ...t0.stats?.(), up2: frames } : t0.stats?.());

    // r-post binds the lit image as usual; the chain points those bindings at the full-size result.
    P0.resize = (w, h, T) => {
      if (!api.active) return p0.resize.call(P0, w, h, T);
      const draw0 = G.draw;
      postU = null;
      G.draw = function (P, out, list, o) {
        if (P.label === 'rpost-last' && list[1] instanceof GPUBuffer) postU = list[1];
        return draw0.call(G, P, out, list, o);
      };
      try { return p0.resize.call(P0, api.W, api.H, T); } finally { G.draw = draw0; }
    };
    const sharp = new Float32Array(1);
    P0.post = (enc, f, T, target) => {
      if (!api.active) return p0.post.call(P0, enc, f, T, target);
      if (lateFn || lateHook) runLate(enc, f);
      ensure(enc);
      const was = C.cur, on = C.on;
      C.cur = api.out; C.on = true;
      api.out = null;
      try {
        const r = p0.post.call(P0, enc, f, T, target);
        // r-post's sharpening strength, written after its own upload and before the frame is submitted.
        if (postU && swSharp.on) { sharp[0] = W.packSharp(tune.sharp + (tune.sharpRest - tune.sharp) * calm, lifts ? (tune.liftMove + (tune.liftSlow - tune.liftMove) * drift) * (1 - calm) + tune.lift * calm : 0); d.queue.writeBuffer(postU, 28, sharp); }
        return r;
      } finally { C.cur = was; C.on = on; }
    };
  };

  /** After the target pool wraps the host. */
  api.attach = (shade) => {
    if (!taa) return;
    const P0 = post, d = app.device, E = ctx.engine;
    const resize0 = shade.resize, begin0 = shade.begin;
    let bad = '';
    // Indoors the game takes the engine's colour, depth and G-buffer at canvas size and finishes the frame itself.
    const room = upindoor(app, api, () => !bad && (sw.on || !live) && !!P0.sw.on);
    const why = () => bad || (!sw.on && live ? 'off' : app.skipPost || app.only || room.held ? 'indoors: the game composes this frame' : !P0.sw.on ? 'r-post is off' : '');
    const apply = () => {
      const no = why();
      api.active = !no;
      state.on = !no; state.why = no;
      api.w = no ? api.W : Math.max(8, Math.round(api.W * kx));
      api.h = no ? api.H : Math.max(8, Math.round(api.H * ky));
      state.scale = no ? [1, 1] : [kx, ky]; state.size = [api.w, api.h];
      resize0(api.w, api.h);
      if (!no) shade.targetMB += (own.total + (cast?.bytes ?? 0)) / 1e6;
    };
    shade.resize = (w, h) => { api.W = w; api.H = h; apply(); };
    // The embedder stores the renderer on `app` once it is made.
    if (app.renderer) wrapFrame(api, app.renderer);
    else {
      let R;
      awaitRenderer(app, (v) => { if (v && v !== R && v.frame) wrapFrame(api, v); R = v; });
    }
    api.sync = () => { if (api.W && !why() !== api.active) apply(); };
    api.follow = () => { if (room.follow()) api.sync(); };
    toggle = api.sync;
    /** Changes the share of each axis drawn; reallocates targets and restarts history. */
    api.rescale = (x, y = x) => { [kx, ky] = scaleOf(new URLSearchParams({ up2: `${x}x${y}` })); if (api.W) apply(); };
    G.pending.push(own.ready().catch((e) => { bad = String(e?.message ?? e).slice(0, 200); console.warn(`gc-up2: ${bad}`); }));

    // At rest there is time to gather finer texture than one output pixel holds.
    const footK = () => (api.active && swFoot.on ? Math.sqrt(kx * ky) ** (tune.foot + (tune.footRest - tune.foot) * api.calm) : 1);
    api.calm = 1;
    shade.begin = (enc, f) => {
      const v = begin0(enc, f), s = footK();
      if (s !== 1) { const at = ctx.AT.eye + 3; ctx.U[at] *= s; d.queue.writeBuffer(ctx.ubuf, at * 4, ctx.U, at, 1); }
      return v;
    };
    const end0 = shade.end;
    shade.end = (enc, f, target) => {
      if (!api.active) return end0(enc, f, target);
      const fn = ctx.late, hook = !!app.hooks?.has('late');
      if (!fn && !hook) return end0(enc, f, target);
      api.hold(fn, hook);
      if (fn) ctx.late = null;
      try { return end0(enc, f, target); } finally { if (fn) ctx.late = fn; api.drop(); }
    };
    const frame0 = E.frame, knobs0 = E.knobs;
    E.frame = (f) => {
      const s = footK();
      if (s === 1) return frame0(f);
      const b = E.tune.mipBias;
      E.tune.mipBias = b + Math.log2(s);
      try { return frame0(f); } finally { E.tune.mipBias = b; }
    };
    // Small objects are culled by their size on the output.
    E.knobs = (cu, at, f, cap) => { knobs0(cu, at, f, cap); if (api.active && !cap) cu[at + 1] *= api.h / api.H; };
    app.up2 = api;
  };
  return api;
}

/** The renderer sees the drawn size; outside a draw the frame keeps the canvas size. */
function wrapFrame(A, R) {
  const frame = R.frame;
  R.frame = function (enc, f, target, actors) {
    A.follow?.();
    A.sync();
    if (!A.active) return frame.call(this, enc, f, target, actors);
    const w = f.width, h = f.height;
    f.width = A.w; f.height = A.h;
    try { return frame.call(this, enc, f, target, actors); } finally { f.width = w; f.height = h; }
  };
}
