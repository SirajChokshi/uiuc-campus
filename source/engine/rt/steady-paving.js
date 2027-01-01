



export const PAVING = 8;

export const isPaving = (f) => f >= 16 && f <= 19;
const LAID = /^(ground|far|trails)\.(pavers|walk|sidewalk|concrete|asphalt|gravel|path|trail|plaza|brick|street_brick|court|track|clay)|^(plain|far)\.cast$|^plain\.(stone|wood)$/;
export const isLaid = (f, m) => f === 2 && LAID.test(m?.name ?? '');

const ORDER = ['ground', 'hero', 'shops', 'plain', 'props', 'furn', 'walk', 'paving', 'road'];
export function pavingOrder(seen, nameOf) {
  const out = [...seen], at = [], moved = [];
  out.forEach((c, i) => { if (ORDER.includes(nameOf(c))) { at.push(i); moved.push(c); } });
  moved.sort((a, b) => ORDER.indexOf(nameOf(a)) - ORDER.indexOf(nameOf(b)) || a - b);
  at.forEach((i, k) => { out[i] = moved[k]; });
  return out;
}

export function drawOrdered(order, draw, paved) {
  for (const c of order) { draw(c); paved(c); }
}

export const pullable = (desc) => desc?.depthStencil?.depthCompare === 'less' && !!desc.depthStencil.depthWriteEnabled && (desc.fragment?.entryPoint === 'slOpaque' || desc.fragment?.entryPoint === 'lnFs');

export const pulled = (depth) => ({ ...depth, depthBias: (depth.depthBias ?? 0) - PAVING });
export const pulledDesc = (desc) => (pullable(desc) ? { ...desc, depthStencil: pulled(desc.depthStencil) } : desc);

export function pulledTwins(make, track) {
  const of = new WeakMap(), fams = new WeakMap();
  return {
    note(p, desc) { if (p && pullable(desc)) of.set(p, { desc, p: null, job: null }); },
    of(p) {
      const t = p && of.get(p);
      if (!t) return p;
      if (!t.job) track((t.job = make(pulledDesc(t.desc)).then((q) => { t.p = q; }, () => {})));
      return t.p ?? p;
    },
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
