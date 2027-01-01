import type { Ctx } from '../../core/types.ts';
import { Atmosphere } from './atmosphere.ts';
import type { Host } from './features.ts';
import { loadIndoorFeatures, madeAhead } from './load-features.ts';
import { makeCloudNoise } from './noise.ts';
import { QUALITY } from './quality.ts';
import { Sky } from './sky.ts';
import { makeSun } from './sun.ts';
import type { N } from './tsl.ts';


type Loaded = ReturnType<typeof loadIndoorFeatures>;
interface Parts { atmo: Atmosphere; sky: Sky; sun: ReturnType<typeof makeSun>; vis: N}

export const doorParts: { next: Parts | null } = { next: null };

export function takeParts() {
  const p = doorParts.next;
  doorParts.next = null;
  madeAhead.hand = p && p.vis !== undefined ? (h) => { madeAhead.hand = undefined; h.shared.sunVis = p.vis; } : undefined;
  return p;
}

export function* buildParts(ctx: Ctx, env: N): Generator<void, void, void> {
  const offer = env.offer, host: Host = env.host, { renderer, config } = ctx;
  if (!offer?.early || env.indoor) return;
  const q = QUALITY[config.quality] ?? QUALITY.high;
  const atmo = new Atmosphere();
  yield;
  const sky = new Sky(host.noise, makeCloudNoise(ctx.rng('env.clouds'), 8), q.cloudDetail);
  const sun = makeSun(renderer.shadowMap.enabled ? q.cascades : [], q.shadowSize);
  if (sun.cascades) sun.cascades.eager = config.capture;
  const parts: Parts = (doorParts.next = { atmo, sky, sun, vis: undefined });
  if (env.offer !== offer) return;
  yield;
  const names: string[] = [];
  loadIndoorFeatures(host, (n) => { names.push(n); return false; }, offer.early);
  for (const name of names) {
    if (env.offer !== offer || doorParts.next !== parts) return;
    const made: Loaded = offer.early;
    if (made.names.includes(name)) continue;
    const was = { preset: host.preset, atmo: host.atmo, sky: host.sky, sun: host.sun }, outer = host.shared.sunVis;
    const shared = host.shared, stand = Object.getOwnPropertyDescriptor(shared, 'exposure');
    Object.assign(host, { preset: q, atmo, sky, sun });
    if (parts.vis === undefined) delete shared.sunVis; else shared.sunVis = parts.vis;
    if (stand?.get) delete shared.exposure;
    try { offer.early = loadIndoorFeatures(host, (n) => n === name, made); } finally {
      if (stand?.get && !Object.getOwnPropertyDescriptor(shared, 'exposure')) Object.defineProperty(shared, 'exposure', stand);
      parts.vis = shared.sunVis;
      shared.sunVis = outer;
      Object.assign(host, was);
    }
    if (offer.early.names.length > made.names.length) yield;
  }
}
