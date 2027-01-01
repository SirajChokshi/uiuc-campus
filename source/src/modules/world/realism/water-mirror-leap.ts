import { T, type N } from './water-surface.ts';

const { If, float, vec2, mix, max, smoothstep, abs, length, clamp } = T;

export const SIDE_REACH = 0.08;
export const BEHIND = 40;

export const foldSide = (s: N): N => vec2(abs(s.x).sub(1).abs().oneMinus(), s.y);

export function sideClip(room: N, full: N, ex: N): N {
  return T.saturate(T.min(room.x.add(SIDE_REACH).div(max(abs(full.x), 1e-6)), ex.y));
}

export function edgeKeep(raw: N, ed: N): N {
  return smoothstep(SIDE_REACH * 0.4, SIDE_REACH, max(raw.x.negate(), raw.x.sub(1))).oneMinus().mul(smoothstep(0, 0.06, ed.y));
}

export interface TurfHit {
  c: N; turf: N; hz: N; h1: N; vp: N; Rv: N; d0: N; rad: N; lvl: N; still: N;
  toUV: (q: N) => N; sdist: (s: N) => N; VT: N; sky: number;
}

export function behindTurf({ c, turf, hz, h1, vp, Rv, d0, rad, lvl, still, toUV, sdist, VT, sky }: TurfHit): N {
  const out = c.toVar();
  const k = turf.mul(still).mul(smoothstep(8, 20, d0)).toVar();
  If(k.greaterThan(0.01), () => {
    const s = foldSide(toUV(vp.add(Rv.mul(max(length(h1.sub(vp)).mul(1.5), float(BEHIND)))))).toVar();
    const q = clamp(s, 0.002, 0.998).toVar(), z = sdist(q).toVar();
    const w = k.mul(T.step(z, sky)).mul(smoothstep(hz.mul(0.8), hz.mul(0.95), z)).mul(smoothstep(0, 0.06, s.y)).toVar();
    const l = max(lvl, 1.5).toVar(), o = vec2(0, max(rad, 0.006));
    const b = VT.sample(q).level(l).rgb.mul(0.4).add(VT.sample(q.add(o)).level(l).rgb.mul(0.3)).add(VT.sample(q.sub(o)).level(l).rgb.mul(0.3));
    out.assign(mix(out, b, w));
    turf.mulAssign(w.mul(0.6).oneMinus());
  });
  return out;
}
