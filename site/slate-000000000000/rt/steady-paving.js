// Keeps paving in front of the grass under it.
//
// Paths and lots lie about 17 mm above grass. From 125 m away that is a few steps of depth, and grass flashes through
// them. The pipelines that draw paving pull it a few steps toward the eye. The steps grow with distance as the
// error does, so paving stays where it is up close. The lead belongs to the material, so it holds where a path lies
// over grass of the neighbouring cell. Decals move with it and keep their lead. Shadow maps and shaders are untouched.

/** Steps of depth paving comes forward. */
export const PAVING = 8;

export const isPaving = (f) => f >= 16 && f <= 19;
const LAID = /^(ground|far|trails)\.(pavers|walk|sidewalk|concrete|asphalt|gravel|path|trail|plaza|brick|street_brick|court|track|clay)|^(plain|far)\.cast$|^plain\.(stone|wood)$/;
/** Pavers, gravel, street brick, courts, tracks, cast concrete and far paths of the ground family. */
export const isLaid = (f, m) => f === 2 && LAID.test(m?.name ?? '');

/** The order in which lists that hold paving draw. The first of two faces at one depth wins. */
const ORDER = ['ground', 'hero', 'shops', 'plain', 'props', 'furn', 'walk', 'paving', 'road'];
/** `seen` with the lists of ORDER in that order. The others keep their places. */
export function pavingOrder(seen, nameOf) {
  const out = [...seen], at = [], moved = [];
  out.forEach((c, i) => { if (ORDER.includes(nameOf(c))) { at.push(i); moved.push(c); } });
  moved.sort((a, b) => ORDER.indexOf(nameOf(a)) - ORDER.indexOf(nameOf(b)) || a - b);
  at.forEach((i, k) => { out[i] = moved[k]; });
  return out;
}

/** Draws each list of `order`, and right after it the paving split out of it. */
export function drawOrdered(order, draw, paved) {
  for (const c of order) { draw(c); paved(c); }
}

/** Whether `desc` draws opaque surfaces in one pass. Prepassed surfaces keep one depth in both of their passes. */
export const pullable = (desc) => desc?.depthStencil?.depthCompare === 'less' && !!desc.depthStencil.depthWriteEnabled && (desc.fragment?.entryPoint === 'slOpaque' || desc.fragment?.entryPoint === 'lnFs');

/** `depth` of a pipeline, moved toward the eye. */
export const pulled = (depth) => ({ ...depth, depthBias: (depth.depthBias ?? 0) - PAVING });
export const pulledDesc = (desc) => (pullable(desc) ? { ...desc, depthStencil: pulled(desc.depthStencil) } : desc);

/** Biased twins of pipelines that draw other surfaces too. A twin is built when first drawn, from the same shader. */
export function pulledTwins(make, track) {
  const of = new WeakMap(), fams = new WeakMap();
  return {
    note(p, desc) { if (p && pullable(desc)) of.set(p, { desc, p: null, job: null }); },
    /** The twin of `p`, or `p` until it is ready. */
    of(p) {
      const t = p && of.get(p);
      if (!t) return p;
      if (!t.job) track((t.job = make(pulledDesc(t.desc)).then((q) => { t.p = q; }, () => {})));
      return t.p ?? p;
    },
    /** Pipelines of paving alone are biased at once. */
    wrap(W) {
      return {
        module(desc) {
          const m = W.module(desc), t = /\/\/fams:([\d,]+);/.exec(desc.code ?? '');
          if (t) fams.set(m, t[1].split(',').map(Number));
          return m;
        },
        make: (desc) => {
          const f = fams.get(desc?.fragment?.module);
          if (f?.length && f.every(isPaving)) return W.make(pulledDesc(desc));
          return Promise.resolve(W.make(desc)).then((p) => { this.note(p, desc); return p; });
        },
      };
    },
  };
}
