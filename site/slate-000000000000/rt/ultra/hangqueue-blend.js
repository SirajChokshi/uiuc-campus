// The blended pipeline. It holds only the families expected blended and grows by
// those geometry turns out to draw. Where one pipeline would grow too large, the families are shared over a few,
// each drawing its own share of the same list. The pipelines in use keep drawing until their successors exist.
import { BLEND_MOST, cheapest, share } from './hangqueue-plan.js';

const KIND = 'slTab[SL_MAT + o.id.x * 4u + 1u].w';
const ANCHOR = 'let s = slSurf(o, f, dx, dy, px, py);';
const MOST = 4;

const within = (fams) => {
  const w = new Array(8).fill(0);
  for (const f of fams) w[f >> 5] = (w[f >> 5] | (1 << (f & 31))) >>> 0;
  return `var<private> hqTab: array<u32, 8> = array<u32, 8>(${w.map((x) => `${x}u`).join(', ')});\nfn hqIn(f: u32) -> bool { return ((hqTab[f >> 5u] >> (f & 31u)) & 1u) != 0u; }\n`;
};

/** Whether `src` has the slBlend that `only` can narrow. */
export const narrowable = (src) => { const i = src.indexOf('@fragment fn slBlend('); return i >= 0 && src.indexOf(ANCHOR, i) > i && src.includes(KIND); };

/** `src` with slBlend drawing only `fams`, or with `rest` everything but them. */
export function only(src, fams, rest) {
  const i = src.indexOf('@fragment fn slBlend('), j = src.indexOf(ANCHOR, i);
  const test = `if (${rest ? '' : '!'}hqIn(${KIND} & 255u)) { discard; }\n  `;
  return `${src.slice(0, i)}${within(fams)}${src.slice(i, j)}${test}${src.slice(j)}`;
}

/**
 * ctx: { make, module, track, full }. `code(g, plain)` gives the source of a specialization, with `plain` without
 * optional rewrites. With `keep` the first pipeline holds all of `fams`, however large. `fit` (hangkernels.js)
 * specializes each set further.
 * Returns { job, add(f), flush(), pipes() }.
 */
export function blender(desc, ctx, fams, spec, code, info, body, keep = false, fit = null) {
  const most = narrowable(body) ? MOST : 1;
  const made = new Map();
  const build = (src) => {
    let p = made.get(src);
    if (!p) {
      const mod = ctx.module(src);
      made.set(src, (p = ctx.make({ ...desc, vertex: { ...desc.vertex, module: mod }, fragment: { ...desc.fragment, module: mod } })));
    }
    return p;
  };
  // The first part takes whatever the others leave, so no family goes undrawn.
  const compile = (sets) => {
    const others = sets.slice(1).flatMap((g) => g.fams);
    const src = (g, i, plain) => (sets.length === 1 ? code(g, plain) : only(code(g, plain), i ? g.fams : others, !i));
    return Promise.all(sets.map((g, i) => {
      const h = fit ? fit.fit(g) : g;
      if (h === g) return one(g, i);
      // A measuring probe may ask for the untrimmed module too, made through the same wrappers.
      globalThis.__hangkernelsKeep?.push?.(() => ctx.module(src(g, i, false))?.getCompilationInfo?.());
      return build(src(h, i, false)).catch((e) => {
        console.warn('hangkernels: variant failed, trying it without params', e?.message ?? e);
        fit.drop(e);
        return one(g, i);
      });
    }));
    function one(g, i) {
      const first = src(g, i, false);
      return build(first).catch((e) => {
        const again = src(g, i, true);
        if (again === first) throw e;
        console.warn('first2: blend variant failed, trying it plain', e?.message ?? e);
        return build(again);
      });
    }
  };
  const tell = (sets) => { info.blend = Math.max(...sets.map((g) => g.spec.size)); if (sets.length > 1) info.blends = sets.length; };

  let sets = keep ? [spec(fams)] : share(fams.length ? fams : [0], spec, BLEND_MOST, most);
  const have = new Set(sets.flatMap((g) => g.fams)), fresh = new Set();
  let now = null, busy = false, whole = false;
  tell(sets);
  const job = compile(sets).then((l) => { now = l; return l[0]; }, (e) => {
    console.warn('first2: blend variant failed', e?.message ?? e);
    whole = true;
    return ctx.make(desc).then((p) => { now = [p]; return p; });
  });

  const grow = () => {
    if (busy || whole) return;
    const again = fit?.due();
    if (!fresh.size && !again) return;
    busy = true;
    const next = [...sets];
    for (const f of fresh) {
      let at = cheapest(next, f, spec, BLEND_MOST);
      if (at < 0 && next.length < most) { next.push(spec([f])); continue; }
      if (at < 0) at = cheapest(next, f, spec, Infinity);
      next[at] = spec([...next[at].fams, f]);
    }
    if (fresh.size) info.stray = (info.stray ?? 0) + 1;
    fresh.clear();
    ctx.track(job.then(() => (whole ? null : compile(next))).then((l) => {
      if (l) { sets = next; now = l; tell(sets); }
      busy = false; grow();
    }, (e) => { console.warn('first2: wider blend variant failed', e?.message ?? e); busy = false; }));
  };

  fit?.bind(grow);
  return {
    job,
    add(f) { if (!have.has(f)) { have.add(f); fresh.add(f); } },
    flush: grow,
    pipes: () => now,
  };
}
