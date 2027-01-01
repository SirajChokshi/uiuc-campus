import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { HANG, SLAT, SLATS } from './mf-craft-windows-slats.ts';

const T: N = TSL;
const { If, abs, float, floor, fract, max, min, mix, saturate, smoothstep, vec3 } = T;

const pulses = (x: N, d: number): N => floor(x).mul(d).add(min(fract(x), d));
const covered = (x: N, w: N, d: number): N => saturate(pulses(x.add(w.mul(0.5)), d).sub(pulses(x.sub(w.mul(0.5)), d)).div(w));
const under = (x: N, at: N | number, w: N): N => saturate(float(at).sub(x).div(w).add(0.5));

const SWING = 0.3;

export function shadeSlats(g: { tag: N; hang: N; uv: N; du: N; dv: N; Ng: N; Bg: N; tint: N; col: N; rough: N; metal: N; nrm: N; ao: N }) {
  If(abs(g.tag.sub(SLATS)).lessThan(0.5), () => {
    const x = g.uv.x, y = g.uv.y, H = g.hang.negate().sub(HANG).toVar();
    const wx = max(abs(g.du.x).add(abs(g.dv.x)), 2e-4).toVar(), wy = max(abs(g.du.y).add(abs(g.dv.y)), 2e-4).toVar();
    const soft = min(g.tint, vec3(0.78)), base = mix(vec3(T.luminance(soft)), soft, 0.85);

    const c = H.sub(y).div(SLAT).toVar(), w = wy.div(SLAT).toVar();
    const seen = smoothstep(0.5, 0.2, w).toVar();
    const phase = c.mul(Math.PI * 2).toVar(), wave = T.cos(phase).mul(seen).toVar();
    const cord = covered(x.div(0.6).add(0.5), max(wx.div(0.6), 0.002), 0.01).mul(smoothstep(0.012, 0.004, wx));
    const slats = wave.mul(SWING).add(1).mul(cord.mul(0.2).oneMinus());

    const head = min(H.mul(0.15), 0.04).toVar(), foot = min(H.mul(0.1), 0.025).toVar();
    const top = under(H.sub(y), head, wy).toVar(), low = under(y, foot, wy).toVar();
    const rail = max(top, low).toVar();
    const below = mix(0.72, 1, smoothstep(0, 0.12, H.sub(y).sub(head)));
    const lip = mix(0.7, 1.08, under(y.negate(), -0.006, wy));
    const k = mix(slats.mul(below), mix(lip, float(1.05), top), rail);

    g.col.assign(base.mul(k));
    g.rough.assign(0.6);
    g.metal.assign(0);
    g.ao.assign(1);
    g.nrm.assign(T.normalize(g.Ng.add(g.Bg.mul(T.sin(phase).mul(0.2).add(0.1).mul(seen).mul(rail.oneMinus())))));
  });
}
