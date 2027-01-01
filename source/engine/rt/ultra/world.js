import './r-day-list.js';


import { LANES } from './list.js';
import './r-env-list.js';
const names = (s) => String(s ?? '').split(/[+.,\s]/).filter(Boolean);
import './r-dayfront-list.js';
export function apply(world, Q) {
  for (const [k, v] of [...Q]) if (k === 'tier' || k.startsWith('tier.')) Q.set('q' + k.slice(4), v);
  const tier = (k) => Q.get(`q.${k}`) ?? Q.get('q');
  const u = { ...(world.ultra ?? {}) }, out = names(Q.get('without'));
  if (out.length) {
    const gone = new Set(), back = new Set();
    for (const k of out) {
      const L = LANES[k];
      if (!L) { console.warn(`without: no lane ${k}; known: ${Object.keys(LANES).join(' ')}`); continue; }
      if (L.fixed) { console.warn(`without: ${k} replaced baseline layers this build pruned`); continue; }
      L.layers.forEach((l) => gone.add(l)); L.drop.forEach((l) => back.add(l));
      for (const key of L.keys ?? []) delete u[key];
    }
    u.layers = (u.layers ?? []).filter((l) => !gone.has(l));
    u.drop = (u.drop ?? []).filter((l) => !back.has(l));
  }
  const swapTo = {};
  if (!world.district) for (const [k, L] of Object.entries(LANES)) if (tier(k) === 'low') Object.assign(swapTo, L.low ?? {});
  u.layers = (u.layers ?? []).map((l) => swapTo[l] ?? l);
  const drop = new Set([...(u.drop ?? []), ...names(Q.get('drop'))]);
  world.layers = [...new Set([...world.layers, ...(u.layers ?? []), ...names(Q.get('add'))])].filter((n) => !drop.has(n));
  for (const k of ['actors', 'sim', 'rest', 'sun']) if (u[k]) world[k] = u[k];
  if (u.env) world.env = { ...world.env, ...u.env };
}
