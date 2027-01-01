import { CYCLE } from './r-env-list.js';
import { deferWaits as bootdWaits } from '../bootd.js';


const NEEDS = {
  gi: [[], ['gi']], 'r-taa': [[], ['rTemporal']], furn: [[], []], road: [['gi'], []], facade: [['gi'], []],
  trees: [['gi'], []], shops: [['gi'], []], cars: [[], ['cars']], 'r-sky': [[], ['rSky']],
  'r-shadow': [['rTemporal'], ['rShadow']], 'r-ao': [['gi', 'cars', 'rShadow'], []], 'r-reflect': [['gi', 'rSky'], []],
  'r-post': [['gi', 'rSky', 'rTemporal'], []],
};

export async function loadAll(app, list, make) {
  const t0 = performance.now();
  for (const n of list) import(`./${n}.js`).catch(() => {});
  const by = new Map(), all = [];
  const serial = app.Q?.get('bootserial') === '1';
  for (const [n] of CYCLE) NEEDS[n] ??= n === 'r-env' ? [[], ['rEnv']] : [['*all'], ['rEnv', '*cycle']];
  for (const n of list) {
    const need = NEEDS[n];
    const before = serial || !need || need[0][0] === '*all' ? [...all] : [...need[0], 'rEnv', '*cycle'].map((k) => by.get(k)).filter(Boolean);
    if (need && !serial) for (const u of by.get('*') ?? []) before.push(u);
    const job = Promise.all(before).then(async () => { const t = performance.now(); try { return await make(n); } finally { app.lap?.('u_' + n, t); } });
    job.catch(() => {});
    all.push(job);
    if (need) for (const k of need[1]) by.set(k, job);
    else by.set('*', [...(by.get('*') ?? []), job]);
  }
  const out = await Promise.all(all);
  app.lap?.('plugins', t0);
  return out;
}

export function deferWaits(G, list) {
  const more = bootdWaits(G, list);
  if (more) return more;
  if (!list.every((n) => NEEDS[n])) return async () => {};
  const ready = G.ready.bind(G);
  G.ready = async () => {};
  return async () => { G.ready = ready; };
}
