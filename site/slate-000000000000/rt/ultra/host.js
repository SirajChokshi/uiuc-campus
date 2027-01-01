import './r-day-list.js';
// Ultra look: composes plugins over the baseline lighting. Loaded only with ?look=ultra. See ULTRA.md.
import { Gpu, FULLSCREEN } from '../shade-gpu.js';
import { instreet } from '../instreet.js';
import { COMMON } from '../shade-common.js';
import { up2 } from '../gc/up2.js';
import { PLUGINS, LANES, SCENERY as DECLARED } from './list.js';
import { watch, pack, signature, forward, SCENERY } from './merge-pack.js';
import * as GB from './engine-gbuf.js';
import { install as wland } from './wland.js';
import { compositeHook } from './merge-mix.js';
import { install as yreed } from './yreed.js';
import * as over from './merge-over.js';
import { Chain } from './engine-chain.js';
import { direct as inroomDirect } from '../inroom.js';
import { createTargets } from './targets.js';
import { joinHours } from './r-glass-hours.js';
import { watchPeek } from './r-glass-peek.js';
import { glassPlugin } from './r-glass-shops.js';
import './r-dayfront-list.js';
import { createMotion, CLEAR } from './motion.js';
import { configure, createEngine, materialWGSL } from './engine-core.js';
import { loadAll, deferWaits } from './boot-load.js';
import { install as gcSun } from '../gc/sun.js';
import { lend } from './mover-sun.js';
import { watch as gcTurf } from '../gc/wturf.js';
import { install as peek } from '../peek.js';

/** Hook signatures. A plugin body sees these arguments; `base` is the result so far. */
export const HOOKS = {
  surface: ['s: Surf', 'Surf'],
  shadow: ['pos: vec3f, n: vec3f, depth: f32, px: vec2f, leaf: bool, base: f32', 'f32'],
  ambient: ['s: Surf, n: vec3f, base: vec3f', 'vec3f'],
  reflect: ['s: Surf, R: vec3f, rough: f32, base: vec3f', 'vec3f'],
  direct: ['s: Surf, n: vec3f, V: vec3f, E: vec3f, base: vec3f', 'vec3f'],
  foliage: ['s: Surf, n: vec3f, V: vec3f, vis: f32, base: vec3f', 'vec3f'],
  air: ['col: vec3f, v: vec3f, dist: f32, base: vec3f', 'vec3f'],
  final: ['s: Surf, px: vec2f, base: vec3f', 'vec3f'],
};
const names = (s) => String(s ?? '').split(/[+.,\s]/).filter(Boolean);
const swap = (src, a, b) => { if (!src.includes(a)) throw new Error(`ultra: hook point missing: ${a}`); return src.replace(a, b); };

export async function compose(app, FRAME_WGSL, baseWGSL, BINDINGS) {
  const Q = app.Q ?? new URLSearchParams(), off = new Set(names(Q.get('off')));
  const list = (Q.has('plugins') ? names(Q.get('plugins')) : PLUGINS).filter((n) => !app.without?.has(n));
  for (const k of names(Q.get('without'))) if (!LANES[k]?.fixed) for (const n of LANES[k]?.plugins ?? [k]) off.add('u-' + n);
  // No screen-space reflections at all: neither r-reflect nor the baseline's.
  const nossr = Q.has('nossr') ? Q.get('nossr') !== '0' : !!app.world?.ultra?.nossr;
  if (nossr) off.add('u-r-reflect');
  const W = watch(app.device, Q);
  // Record shader code inside every wrapper plugins add, so that what they patch in (cars) reaches the G-buffer pipelines.
  const shaders = { code: new WeakMap(), make: app.device.createShaderModule.bind(app.device) };
  app.device.createShaderModule = (desc) => { const m = shaders.make(desc); if (typeof desc.code === 'string' && desc.code.includes('fn uOut(')) shaders.code.set(m, desc.code); return m; };
  const G = new Gpu(app.device);
  const shared = {};
  const ctx = { app, device: app.device, G, FULLSCREEN, FRAME_WGSL, COMMON, GBUF_WGSL: GB.DECODE, shared, Q,
    get: (p) => app.get(`ultra/${p}`) };
  ctx.up2 = up2(app, ctx);
  instreet(app, ctx);
  const mix = compositeHook(ctx); ctx.composite = mix.api;
  over.restore(app);
  const plugs = [], want = list.filter((name) => !off.has('u-' + name) && !off.has(name)), built = deferWaits(G, want);
  const made = await loadAll(app, want, async (name) => {
    const build = (await import(`./${name}.js`)).default, own = Object.assign(Object.create(ctx), { name, get: (f) => app.get(`ultra/${name}/${f}`) });
    const job = glassPlugin(name, build, own);
    // An early drop of a district may lack some plugins' data.
    return app.world?.district ? Promise.resolve(job).catch((e) => { console.warn(`ultra: ${name} left out`, e?.message ?? e); return null; }) : job;
  });
  await built();
  await over.prepare(want);
  over.settle(app);
  made.forEach((p, i) => { if (p) plugs.push({ ...p, name: want[i], sw: app.switch?.('u-' + want[i]) ?? { on: true } }); });
  await gcSun(app, ctx, plugs);
  gcTurf(app, ctx);
  const asks = plugs.map((p) => p.gbuffer);
  if (Q.has('gbuf')) asks.push(Q.get('gbuf') && Q.get('gbuf') !== '1' ? (Q.get('gbuf').includes(',') ? Q.get('gbuf').split(',') : Q.get('gbuf')) : true);
  if (Q.has('motion') && Q.get('motion') !== '0') asks.push(['motion']);
  const gl = await GB.fitted(asks, ctx), gbuf = gl.any;
  yreed(app, ctx, plugs);
  const GBUF_WGSL = ctx.GBUF_WGSL;
  const eng = configure(app, plugs);
  if (gl.motion) eng.motion = ctx.motion = createMotion(app, ctx, plugs);
  ctx.up2?.compose(plugs);

  // Bindings after the baseline's.
  const extra = [];
  wland(app, ctx, plugs, off, eng);
  for (const p of plugs) for (const [decl, entry, resource] of p.bindings ?? []) extra.push({ decl, entry, resource, at: BINDINGS.length + extra.length, owner: p.name });
  // Plugins that only shade their own scenery families stay out of the actors' shader.
  const local = new Set(plugs.filter((p) => p.scenery ?? (SCENERY.has(p.name) || DECLARED.includes(p.name))).map((p) => p.name));
  const build = (plugs) => joinHours(ctx, compose1(plugs));
  const compose1 = (plugs) => {
  let w = baseWGSL;
  const has = (h) => plugs.some((p) => p.hooks?.[h]);
  const args = (h) => HOOKS[h][0].split(',').map((a) => a.trim().split(':')[0]);
  let chain = '';
  for (const h in HOOKS) {
    const [sig, ret] = HOOKS[h], a = args(h), last = a.at(-1);
    let body = `var r = ${last};\n`;
    plugs.forEach((p, i) => {
      if (!p.hooks?.[h]) return;
      chain += `fn u_${h}_${i}(${sig}) -> ${ret} {\n${p.hooks[h]}\n}\n`;
      body += `r = u_${h}_${i}(${[...a.slice(0, -1), 'r'].join(', ')});\n`;
    });
    chain += `fn uHook_${h}(${sig}) -> ${ret} {\n${body}return r;\n}\n`;
  }
  const wrapFn = (fn, sig, ret, call) => { w = swap(w, `fn ${fn}(`, `fn ${fn}Base(`) + `\nfn ${fn}(${sig}) -> ${ret} { return ${call}; }\n`; };
  if (has('surface')) wrapFn('surface', 's: Surf', 'Surf', 'uHook_surface(surfaceBase(s))');
  if (has('shadow')) wrapFn('shShadow', 'pos: vec3f, nrm: vec3f, depth: f32, px: vec2f, leaf: bool', 'f32', 'uHook_shadow(pos, nrm, depth, px, leaf, shShadowBase(pos, nrm, depth, px, leaf))');
  if (has('air')) wrapFn('shAir', 'col: vec3f, v: vec3f, dist: f32, tr: f32', 'vec3f', 'uHook_air(col, v, dist, shAirBase(col, v, dist, tr))');
  w = w.replaceAll('fam >= 6u', '(fam == 6u || fam == 7u)');
  if (has('foliage')) {
    w = w.replace(/shU\.light\.rgb \* (shShadow\([^;]*true\));/g, 'shU.light.rgb * uLeafShadow($1);');
    wrapFn('shLeaves', 's: Surf, n: vec3f, V: vec3f, dist: f32, depth: f32, px: vec2f, kind: u32', 'vec3f', 'uLeaf(s, n, V, shLeavesBase(s, n, V, dist, depth, px, kind))');
    chain = 'var<private> uLeafVis: f32;\nfn uLeafShadow(v: f32) -> f32 { uLeafVis = v; return v; }\nfn uLeaf(s: Surf, n: vec3f, V: vec3f, b: vec3f) -> vec3f { return uHook_foliage(s, n, V, uLeafVis, b); }\n' + chain;
  }
  if (has('direct')) w = swap(w, '  // Families 6', '  dd = uHook_direct(s, n, V, E, dd + ds); ds = vec3f(0.0);\n  // Families 6');
  if (has('ambient')) {
    w = w.replace(/let amb = (shAmbient\([^;]*\));/, 'var amb = $1;\n  amb.irr = uHook_ambient(s, n, amb.irr);');
    w = w.replace(/let amb = (max\(shAmbient\([^;]*\));/, 'let amb = uHook_ambient(s, n, $1);');
  }
  if (has('reflect')) {
    w = w.replace(/(if \(\(fam == 6u \|\| fam == 7u\)\) \{ rad = [^;]*; \})/, '$1\n  rad = uHook_reflect(s, R, rough, rad);');
    w = w.replace(/let coat = (shAround\([^;]*\));/, 'let coat = uHook_reflect(s, Rc, 0.05, $1);');
  }
  if (gbuf) {
    w = swap(w, '  let col = dd + ds + id + is + s.emis;', '  uWeight = w;\n  let col = dd + ds + id + is + s.emis;');
    w = swap(w, 'fn light(s: Surf, px: vec2f) -> vec3f {', GB.encodeWGSL(gl));
  }
  if (has('final')) w = swap(w, '  let o = shEval(s, px);', '  var o = shEval(s, px); o.col = uHook_final(s, px, o.col);');
  const moved = [];
  for (const p of plugs) {
    for (const [fn, mine] of Object.entries(p.replace ?? {})) {
      const sig = signature(w, fn); if (sig) moved.push({ ...sig, mine });
      w = swap(w, `fn ${fn}(`, `fn ${fn}Was(`).replace(new RegExp(`\\b${fn}\\(`, 'g'), `${mine}(`);
    }
    if (p.patch) w = p.patch(w);
  }
  w = extra.filter((e) => plugs.some((p) => p.name === e.owner)).map((e) => `@group(2) @binding(${e.at}) ${e.decl};\n`).join('') + GBUF_WGSL + materialWGSL(eng) + w + '\n' + plugs.map((p) => p.wgsl ?? '').join('\n') + '\n' + chain;
  if (shared.rTod?.refl) w = shared.rTod.refl.join(w); if (shared.rTod?.leaf) w = shared.rTod.leaf.trees(w); if (shared.rTod?.wall) w = shared.rTod.wall.join(w);
  return forward(over.link(w), moved);
  };
  const w0 = plugs.reduce((s, p) => (p.gcLink ? p.gcLink(s) : s), build(plugs)), w = ctx.up2?.foot ? ctx.up2.foot(w0) : w0, side = W && local.size ? plugs.reduce((s, p) => (p.gcLink ? p.gcLink(s) : s), build(plugs.filter((p) => !local.has(p.name)))) : null;

  // Asked for once by the game, which lights its own objects with the same sunlight.
  let lent = w0;
  shared.moverSun = () => { const src = lent; lent = null; try { return src && lend(src, extra, BINDINGS); } catch { return null; } };
  const drop = new Set(plugs.flatMap((p) => p.drop ?? []));
  if (nossr) drop.add('ssr');
  const passes = Object.assign({}, ...plugs.map((p) => p.passes ?? {}));
  // Several plugins may edit one pass.
  for (const k in passes) { const all = plugs.map((p) => p.passes?.[k]).filter(Boolean); if (all.length > 1) passes[k] = (c) => all.reduce((s, f) => f(s), c); }
  if (drop.has('ao')) { const prev = passes.composite; passes.composite = (c) => { c = swap(c, 'col *= k;', ''); return prev ? prev(c) : c; }; }
  ctx.install = (B, t, ed) => { mix.track(t); mix.install(B, drop, ed); };
  const overrides = Object.assign({}, ...plugs.map((p) => p.override ?? {}));
  let packed = null;
  const packer = (B, res, code) => {
    const nm = (s) => /(\w+)\s*:/.exec(s)[1];
    packed = pack(W, [...B.map(([name, decl, entry], at) => ({ name, decl, entry, at, res: overrides[name] ?? res[name] })), ...extra.map((e) => ({ plugin: true, name: nm(e.decl), decl: e.decl, entry: e.entry, at: e.at, res: e.resource }))], code, side);
    ctx.packed = packed?.info ?? null;
    if (packed?.info.moved.length) ctx.repack = W.apply;
    return packed;
  };
  ctx.targetPool = createTargets(Q, plugs, drop, passes);
  return { targets: ctx.targetPool, plugs, extra, wgsl: w, gbuf, drop, overrides, ctx, passes, pack: packer, attach: (api, inner) => attach(app, api, inner, plugs, gl, drop, ctx, passes, eng, shaders) };
}

/** Lets every opaque pipeline that draws through `light` write the G-buffer, whichever engine made it. */
function widen(d, targets, formats, eng, { code, make: mk }) {
  const wide = new WeakMap();
  const mkp = d.createRenderPipelineAsync.bind(d), mkps = d.createRenderPipeline.bind(d);
  const twins = new WeakMap(), widen1 = (src) => src.replace(/(@fragment\s+fn\s+\w+\s*\((?:[^()]|\([^()]*\))*\)\s*->\s*)@location\(0\)\s*vec4f\s*\{([\s\S]*?)\n\}/g, (_, h, b) => `${h}UOut {${b.replace(/return\s+([^;]+);/g, 'return uOut($1);')}\n}`);
  const fix = (desc, still = false) => {
    const f = desc.fragment, src = f && code.get(f.module);
    if (!src || eng.bare || f.targets?.length !== 1 || f.targets[0].blend) return still ? null : desc;
    let m = wide.get(f.module);
    if (!m) {
      const moved = eng.motion?.draw(src);
      wide.set(f.module, (m = mk({ label: 'ultra-gbuf', code: widen1(moved ?? src) })));
      if (moved) twins.set(f.module, mk({ label: 'ultra-gbuf', code: widen1(src) }));
    }
    const targets = [f.targets[0], ...formats.map((format) => ({ format }))];
    // Stand-in without motion, for measuring with g-motion off.
    if (still) { m = twins.get(f.module); if (!m) return null; targets[targets.length - 1].writeMask = 0; }
    return { ...desc, vertex: { ...desc.vertex, module: m }, fragment: { ...f, module: m, targets } };
  };
  d.createRenderPipelineAsync = (desc) => {
    const p = mkp(fix(desc)), off = eng.motion && fix(desc, true);
    return off ? Promise.all([p, mkp(off)]).then(([a, b]) => { eng.motion.pair(a, b); return a; }) : p;
  };
  d.createRenderPipeline = (desc) => mkps(fix(desc));
  const P = GPUCommandEncoder.prototype, begin = P.beginRenderPass;
  P.beginRenderPass = function (desc) {
    const a = desc.colorAttachments;
    if (targets.open && a?.length === 1 && a[0]?.view === targets.color && desc.depthStencilAttachment && !desc.depthStencilAttachment.depthReadOnly) {
      return begin.call(this, { ...desc, colorAttachments: [a[0], ...targets.live.map((g) => ({ view: g.view, loadOp: a[0].loadOp, storeOp: 'store', clearValue: g === eng.motion?.tex ? CLEAR : [0, 0, 0, 0] }))] });
    }
    return begin.call(this, desc);
  };
}

function attach(app, api, inner, plugs, gl, drop, ctx, passes, eng, shaders) {
  const { G } = ctx, T = { g: [], live: [], open: false }, gbuf = gl.any;
  Object.assign(ctx, inner, { G, shade: api });
  const { resize, begin, middle, end } = api;
  let copy = null;
  const cp = G.pass('ultra-copy', '@group(0) @binding(0) var t: texture_2d<f32>;\n@fragment fn fs(i: FsIn) -> @location(0) vec4f { return textureLoad(t, vec2i(i.pos.xy), 0); }', ['rgba16float']);
  const C = ctx.Q.get('chain') === '0' ? null : new Chain(app.device);
  // With nothing left to composite, the sky can be drawn in place and the lit image stays where it was drawn.
  const inPlace = drop.has('composite') && !passes.composite;
  const stage = { pre: plugs.filter((p) => p.pre), mid: plugs.filter((p) => p.mid), hdr: plugs.filter((p) => p.hdr), post: plugs.filter((p) => p.post) };
  let home = null, I = null, nCopy = 0, nSaved = 0;
  const blit = (enc, from) => { nCopy++; let D = copy.get(from); if (!D) copy.set(from, (D = G.draw(cp, home, [from]))); G.run(enc, D); };
  const settle = (enc) => { if (C && C.cur !== home) { blit(enc, C.cur); C.cur = home; } };
  const call = (p, k, enc, f, more) => {
    app.tag = 'u-' + p.name;
    if (!C) return p[k](enc, f, T, more);
    if (!C.safe(p)) settle(enc);
    if (p.chain) T.out = C.cur;
    C.enter(p);
    try { return p[k](enc, f, T, more); } finally { C.leave(); T.out = home; p.ran = true; }
  };
  const later = (list, i) => { for (; i < list.length; i++) if (list[i].sw.on) return true; return false; };
  const poster = () => { for (let i = stage.post.length - 1; i >= 0; i--) if (stage.post[i].sw.on) return stage.post[i]; return null; };
  const hdr = (k, enc, f) => {
    const list = stage[k];
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p.sw.on) continue;
      const r = call(p, k, enc, f);
      if (!r || r === (C ? C.cur : home)) continue;
      if (!C) { if (r !== home) blit(enc, r); continue; }
      if (r === home) { C.cur = home; continue; }
      // Baseline post only reads its input, so the last result always goes through untouched.
      // Earlier results do when their maker allows later stages to draw into them.
      const last = k === 'hdr' && !later(list, i + 1) && !poster();
      if ((last ? p.chain !== false : p.chain) && C.fits(r)) { C.cur = r; C.from = p; nSaved++; } else { blit(enc, r); C.cur = home; }
    }
  };
  api.engine = ctx.engine = createEngine(app, eng, ctx);
  app.instreet?.engine(api.engine);
  ctx.up2?.install(api, { C, T, inPlace, gl });
  const stats = api.stats; // after the engine, which adds its own
  watchPeek(ctx);
  if (gbuf) widen(app.device, T, gl.live, api.engine, shaders);
  const none = gbuf && gl.on.includes(false) ? G.tex('g-none', 1, 1, 'rgba8unorm', { keep: true }) : null;
  api.resize = (w, h) => {
    G.release(); copy = new Map();
    C?.before();
    resize(w, h);
    I = inner.targets();
    home = inPlace ? I.color.view : I.out.view;
    C?.reset(home, w, h);
    const g = gbuf ? gl.on.map((o, i) => (o ? G.tex('g' + i, w, h, gl.formats[i]) : none)) : [];
    Object.assign(T, { w, h, color: I.color.view, out: home, depth: I.depth.view, g, live: g.filter((x) => x !== none), gbufBytes: gl.bytes });
    T.gbuf = g.map((x) => x.view);
    T.motion = null;
    if (ctx.motion) { ctx.motion.resize(w, h); T.live.push(ctx.motion.tex); T.motion = T.gbuf[3] = ctx.motion.tex.view; gl.pack?.attach(T, w, h); }
    if (drop.has('ao') || inPlace) { I.S.ao = []; }
    if (drop.has('ssr') || inPlace) I.S.ssr = [];
    if (inPlace) { I.S.mix = I.S.skyOnly; I.P.per[1] = I.P.per[0]; }
    if (drop.has('smaa')) I.A.pre = [];
    for (const p of plugs) if (p.resize) { app.tag = 'u-' + p.name; if (C) C.owner = p; p.ran = false; p.resize(w, h, T); if (C) C.owner = null; }
    api.targetMB += G.total / 1e6;
  };
  api.begin = (enc, f) => {
    app.plug?.tick(f.eye[0], f.eye[2], f.eye[1]);
    ctx.motion?.before(f);
    const v = begin(enc, f);
    for (let i = 0; i < plugs.length; i++) { const p = plugs[i]; if (p.begin && p.sw.on) { const more = p.begin(enc, f, v); if (Array.isArray(more)) v.push(...more); } }
    ctx.motion?.after(f);
    if (C) C.cur = home;
    nCopy = nSaved = 0;
    H?.run('begin', enc, f, null);
    T.open = true;
    return v;
  };
  const H = app.hooks;
  /** Runs the embedder's hooks on the image as it stands, brought back to its own target. */
  const outside = (k, enc, f) => { if (!H?.has(k)) return; const at = k === 'late' && inroomDirect(app, C); if (at) { H.run(k, enc, f, at); return; } settle(enc); H.run(k, enc, f, inPlace ? I.color : I.out); };
  api.middle = (enc, f) => {
    T.open = false; gl.pack?.unpack(enc);
    H?.run('opaque', enc, f, I.color);
    for (let i = 0; i < stage.pre.length; i++) { const p = stage.pre[i]; if (p.sw.on) { app.tag = 'u-' + p.name; p.pre(enc, f, T); } }
    middle(enc, f);
    hdr('mid', enc, f);
    api.colorView = C ? C.cur : home;
  };
  api.end = (enc, f, target) => {
    if (ctx.motion) { const v = C ? C.cur : home, o = ctx.motion.show(enc, v); if (o !== v) { if (C) C.cur = o; else blit(enc, o); } }
    outside('hdr', enc, f);
    hdr('hdr', enc, f);
    if (ctx.late) { settle(enc); ctx.late(enc, f, T); }
    outside('late', enc, f);
    const o = poster();
    if (o) call(o, 'post', enc, f, target);
    else if (C) { C.enter(null); end(enc, f, target); C.leave(); }
    else end(enc, f, target);
    if (C) C.cur = home;
  };
  api.stats = () => ({ ...stats(), ultra: Object.fromEntries(plugs.map((p) => [p.name, p.stats?.() ?? 1])), engine: { gbufBytes: gl.bytes, copies: nCopy, copiesSaved: nSaved + (inPlace ? 1 : 0), ...(ctx.motion && { motion: ctx.motion.stats() }), ...(app.plug && { plug: app.plug.stats() }), ...(gl.pack && { attach: gl.pack.fit }) } });
  ctx.targetPool?.attach(api, ctx, { C, T, inner, stage });
  api.ultra = ctx;
  app.instreet?.attach(api);
  api.targets = T; api.slots = gl.on;
  peek(app, api);
  const t0 = performance.now();
  return G.ready().then(() => { const t = app.lap?.('pluginPipes', t0); api.resize(app.frame.width, app.frame.height); app.lap?.('resize', t); return api; });
}
