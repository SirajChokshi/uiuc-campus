import { askHangqueue, spoil } from './hangqueue.js';

export const SURVEY = 'ultra/dboot/survey.json';
export const PASSES = 'ultra/dboot/passes.json';

export function embedDefaults(Q, query) {
  if (dbootOn(Q) && !new URLSearchParams(query).has('first4')) Q.delete('first4');
}

export const dbootOn = (Q) => !!Q && Q.get('dboot') !== '0';

export const RENEWED = '../../cutover/stall/passes.json';

const renewedBy = new WeakMap();
function renewedOf(app) {
  if (!/\/slate\/data\/$/.test(app.base ?? '')) return Promise.resolve(null);
  if (!renewedBy.has(app)) renewedBy.set(app, (async () => { const r = await fetch(new URL(RENEWED, app.base).href); return r.ok ? r.json() : null; })().catch(() => null));
  return renewedBy.get(app);
}

const unlisted = (r) => r && !r.missing && typeof r.bm !== 'string' && Array.isArray(r.b) && r.b.length > 0;
export function withBlended(s, blended) {
  if (!blended || typeof blended !== 'object' || !s?.layers) return s;
  const layers = {};
  for (const [n, l] of Object.entries(s.layers)) layers[n] = Array.isArray(l) ? l.map((r) => (unlisted(r) && typeof blended[r.key] === 'string' ? { ...r, bm: blended[r.key] } : r)) : l;
  return { ...s, layers };
}

export function fetchSurvey(app) {
  let got = null;
  askHangqueue(app.Q);
  const ready = Promise.resolve().then(() => app.get(SURVEY)).then((r) => r.json()).then(async (s) => {
    if (s?.version !== 2) return got;
    if (app.embedded && Object.values(s.layers ?? {}).some((l) => Array.isArray(l) && l.some(unlisted))) s = withBlended(s, (await renewedOf(app))?.blended);
    got = spoil(s);
    return got;
  }).catch(() => null);
  return { ready, get: () => got };
}

const usable = (R, mode) => (R?.version === 2 && R.modes?.[mode]?.passes && typeof R.modes[mode].passes === 'object' ? R.modes[mode] : null);

export async function fetchPasses(app, mode) {
  const read = async (get) => { try { return usable(await (await get()).json(), mode); } catch { return null; } };
  const renewed = mode === 'embed' ? renewedOf(app).then((R) => usable(R, mode)) : null;
  const baked = read(() => app.get(PASSES));
  const R = await renewed;
  if (R) return { ...R, from: 'release' };
  const B = await baked;
  return B && { ...B, from: 'bake' };
}
