import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;

export const FADE_SECONDS = 0.5;

export const fadeClock: N = T.uniform(1).setGroup(T.renderGroup);

let grainNode: N = null;
export function fadeGrain(): N {
  if (grainNode) return grainNode;
  const p = T.floor(T.screenCoordinate.xy);
  const cell = (q: N) => { const c = T.fract(q.mul(0.5)).mul(2); return T.fract(c.x.mul(0.5).add(c.y.mul(0.75))); };
  const q2 = T.floor(p.mul(0.5)), q4 = T.floor(p.mul(0.25));
  return (grainNode = cell(p).add(cell(q2).mul(0.25)).add(cell(q4).mul(0.0625)).add(0.5 / 64));
}
const grain = fadeGrain;

export function fadeCode(t: number, arriving: boolean) {
  const q = Math.round(Math.min(1, Math.max(0, t)) * 4096) / 4096;
  return arriving ? q - 1 : q;
}

export const fadeShare = (code: N): N => T.abs(code).oneMinus();

export function fadeMask(code: N): N {
  const n = grain();
  return n.greaterThanEqual(code).and(n.lessThan(T.float(code).add(1)));
}

export function timedCode(stamp: N, clock: N = fadeClock): N {
  const t = T.floor(T.saturate(clock.sub(T.abs(stamp)).div(FADE_SECONDS)).mul(4096)).div(4096);
  return T.select(stamp.greaterThan(0), t.sub(1), T.select(stamp.lessThan(0), t, T.float(0)));
}

export const timedFadeMask = (stamp: N): N => fadeMask(T.varying(timedCode(stamp)));

export type FadeKind = 'dissolve' | 'blend' | 'switch';

export function fadeKind(m: N): FadeKind {
  if (!m || m.fragmentNode || m.outputNode || m.colorWrite === false || m.isShaderMaterial || m.isRawShaderMaterial || m.userData?.popfade === false) return 'switch';
  if (m.transparent && m.blending === THREE.NormalBlending && !m.alphaToCoverage && !(m.transmission > 0) && !m.transmissionNode && !m.backdropNode) return 'blend';
  return 'dissolve';
}
