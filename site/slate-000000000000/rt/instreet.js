// instreet: cheaper engine work while the game draws the street seen from inside a building. Nothing here acts
// outdoors. The game marks such frames with `app.instreet.inside = true` around its draw.
//
//   region  temporal resolve and occlusion filters skip what the room's walls cover (instreet-region.js)
//   carve   only clusters that reach the occupied building are searched for scenery to clear (instreet-cull.js)
//   shadow  sun cascades are laid out ahead of a turning view and refreshed less often (instreet-shadow.js)
//   lamps   lamp light gathered on half of its texels (instreet-lamps.js)
//
// `app.instreet.on[part]` switches each part live. ?instreet=off at load installs nothing; ?instreet=-shadow,-lamps
// starts with those off; ?instreet.tune=age:2,lead:0.1 sets single values.
import { watchPasses } from './instreet-pass.js';
import { KINDS, region } from './instreet-region.js';
import { lamps } from './instreet-lamps.js';
import { shadows } from './instreet-shadow.js';
import { Mover } from './ultra/r-tod-shadow-csm.js';
import { knobs, carveWGSL, listedWGSL, LIST, GROUPS } from './instreet-cull.js';

export const PARTS = ['region', 'carve', 'shadow', 'lamps'];
export const TUNE = {
  // shadow: growth allowed toward a turn, scale on refresh ages
  lead: 0.1, age: 3,
  // lamps: scale on the distances at which weaker lamps merge
  lamps: 0.7,
};

export function configure(spec, more) {
  const list = String(spec ?? '').split(',').filter(Boolean), tune = { ...TUNE };
  for (const kv of String(more ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in tune && v !== undefined && v !== '' && Number.isFinite(+v)) tune[k] = +v; }
  return { off: list.includes('off') || list.includes('0'), on: Object.fromEntries(PARTS.map((p) => [p, !list.includes(`-${p}`)])), tune };
}

/** Bounds of the cells of a carved volume that clear anything: [x0, y0, z0, x1, y1, z1]. */
export function extent(v) {
  let x0 = v.w, x1 = -1, z0 = v.h, z1 = -1, lo = Infinity, hi = -Infinity;
  for (let z = 0, o = 0; z < v.h; z++) for (let x = 0; x < v.w; x++, o += 4) {
    const a = v.data[o], b = v.data[o + 1];
    if (!(a <= b)) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
    if (a < lo) lo = a; if (b > hi) hi = b;
  }
  if (x1 < 0) return [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  return [v.x0 + x0 * v.cell, lo, v.z0 + z0 * v.cell, v.x0 + (x1 + 1) * v.cell, hi, v.z0 + (z1 + 1) * v.cell];
}

/** Whether r-wet traces reflections this frame. */
export const mirrors = (W) => !!W && ((W.wet > 0.2 && W.snowCover < 0.05) || W.debug > 0);

const why = (e) => String(e?.message ?? e).slice(0, 160);

/** Called before plugins load. Returns null when switched off at load. */
export function instreet(app, ctx) {
  if (!app.embedded || !app.hooks) return null;
  const Q = ctx.Q, C = configure(Q.get('instreet'), Q.get('instreet.tune'));
  if (C.off) return null;
  const d = app.device, jobs = [];
  const S = (app.instreet = {
    d, ctx, on: C.on, tune: C.tune, inside: false, why: {}, stats: { frames: 0, region: 0, lamps: 0, carve: 0 },
    /** Whether this frame is one drawn from indoors. */
    live: false,
    is: (p) => S.live && S.on[p] && !S.why[p],
    fail(p, e) { if (!S.why[p]) { S.why[p] = why(e); console.warn(`instreet ${p}: ${S.why[p]}`); } },
    job(p, j) { jobs.push(j.catch((e) => S.fail(p, e))); },
    ready: () => Promise.all(jobs),
  });
  const attempt = (p, f) => { try { return f(); } catch (e) { S.fail(p, e); return null; } };

  const W = watchPasses(d, (l) => Object.hasOwn(KINDS, l) || l === 'rn-lamps');
  W.follow(ctx.G);
  const R = attempt('region', () => region(S, W)), L = attempt('lamps', () => lamps(S, W));

  // Beneath the target pool, where draws hold their real targets.
  const take = (G) => {
    const run0 = G.run;
    G.run = function (enc, D) {
      if (S.live && D?.pipe && ((R && S.on.region && R.draw(enc, D)) || (L && S.on.lamps && L.draw(enc, D)))) return;
      return run0.call(this, enc, D);
    };
  };
  take(ctx.G);
  /** The baseline's passes, beneath the wrapper that hands the composite its factor. */
  S.inner = (G) => { W.follow(G); take(G); };

  let list = -1, box = null, listing = false, armed = false, owner = null, H = null, was = false;

  /** Once the scenery engine stands, outside every other wrapper of its culling. */
  S.engine = (eng) => {
    const E = eng;
    if (E.fast?.words) {
      const words0 = E.fast.words;
      E.fast.words = (size, n) => { const w = words0(size, n); list = size + w; return w + 2 * LIST; };
    } else S.fail('carve', 'needs ufast');
    const cull0 = E.cull, knobs0 = E.knobs;
    E.cull = (src) => {
      let s = cull0(src);
      if (list >= 0) s = attempt('carve', () => carveWGSL(s, list)) ?? s;
      return s;
    };
    E.knobs = (cu, at, f, cap) => {
      knobs0(cu, at, f, cap);
      if (cap) { knobs(cu, at, null); return; }
      listing = !!box && armed && S.is('carve');
      knobs(cu, at, listing ? box : null);
    };
  };

  /** Called by inlight's carver with its shader. */
  S.carve = (code, now) => {
    let asked = false, group = null, seen = [], fast = null;
    const build = () => {
      if (asked || list < 0 || S.why.carve) return;
      asked = true;
      const src = attempt('carve', () => listedWGSL(code, list));
      if (!src) return;
      const b = (binding, type) => ({ binding, visibility: 4, buffer: { type } });
      const layout = d.createBindGroupLayout({ entries: [b(0, 'uniform'), b(1, 'read-only-storage'), b(2, 'read-only-storage'), b(3, 'read-only-storage'), b(4, 'read-only-storage'), b(5, 'storage'), b(6, 'read-only-storage')] });
      const pl = d.createPipelineLayout({ bindGroupLayouts: [layout] }), module = d.createShaderModule({ label: 'instreet-carve', code: src });
      S.job('carve', Promise.all(['early', 'late'].map((entryPoint) => d.createComputePipelineAsync({ label: 'instreet-carve', layout: pl, compute: { module, entryPoint } }))).then(([early, late]) => { fast = { layout, early, late }; if (owner === me) armed = true; }));
    };
    // Each carver has pipelines of its own; the one given a volume last is searched.
    const me = { build, set(v) { owner = me; armed = !!fast; box = v ? extent(v) : null; }, run };
    return me;
    /** True when the listed search ran in place of the full one. */
    function run(p, late) {
      if (!listing || owner !== me) return false;
      const n = now();
      const all = [n.ubuf, n.cells, n.verts, n.tab, n.ent, n.idx, n.ctr];
      if (!group || all.some((x, i) => x !== seen[i])) {
        seen = all;
        group = d.createBindGroup({ layout: fast.layout, entries: all.map((buffer, binding) => ({ binding, resource: { buffer } })) });
        n.sync();
      }
      p.setBindGroup(0, group); p.setPipeline(late ? fast.late : fast.early); p.dispatchWorkgroups(GROUPS);
      if (!late) S.stats.carve++;
      return true;
    }
  };

  /** After the host attached its stages. */
  S.attach = (shade) => {
    const resize0 = shade.resize, begin0 = shade.begin, end0 = shade.end;
    shade.resize = (w, h) => { R?.resize(); L?.resize(); return resize0(w, h); };
    shade.begin = (enc, f) => {
      S.live = !!S.inside && !!app.solo && !app.up2?.active;
      if (S.live) { S.stats.frames++; if (!H && !S.why.shadow) H = attempt('shadow', () => shadows(S, Mover)); H?.frame(f); } else if (was) H?.rest();
      was = S.live;
      R?.end();
      return begin0(enc, f);
    };
    shade.end = (enc, f, target) => {
      try { return end0(enc, f, target); } finally {
        if (S.live) { S.stats.region = R?.frames ?? 0; S.stats.lamps = L?.frames ?? 0; }
        R?.end(); S.live = false; listing = false;
      }
    };
    const hooks = app.hooks, hook0 = hooks.run;
    const high = ['c-high', 'c-r-taa-high'].map((k) => app.switch(k)), low = ['tier.r-taa', 'q.r-taa', 'tier', 'q'].map((k) => Q.get(k)).find(Boolean) === 'low';
    hooks.run = function (k, enc, f, target, shadow) {
      hook0.call(this, k, enc, f, target, shadow);
      // The cover is tagged by now. Reflections traced on wet ground read far across the view, so they keep all of
      // it, as does the lean resolve, which has no stand-in.
      if (k === 'opaque' && R && S.is('region') && !low && high[0].on && high[1].on && app.solo?.covered?.() && !mirrors(ctx.shared.rWet)) R.begin(enc, shade.targets, f);
    };
  };
  return S;
}
