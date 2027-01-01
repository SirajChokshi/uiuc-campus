import * as TSL from 'three/tsl';
import { channelsLive } from './water-channel.ts';
import { FOAM_STEP, GAIN_UNIT } from './water-channel-mesh.ts';

type N = any;
const T: N = TSL;
const foams = new WeakMap<object, N>();

export function channelAttr(raw: N): N {
  if (!channelsLive) return raw;
  const code = T.floor(raw.x.mul(255).add(0.5)), f = T.floor(code.div(FOAM_STEP));
  const mine = raw.w.mul(255).lessThan(248);
  const out = T.varying(T.vec4(T.select(mine, code.sub(f.mul(FOAM_STEP)).div(255), raw.x), raw.yzw));
  foams.set(out, T.varying(T.select(mine, f.div(15), T.float(0))));
  return out;
}

export function channelFlow(flow: N) {
  if (!channelsLive) return;
  const v = T.length(T.uv()), f = T.length(flow);
  flow.assign(T.select(v.greaterThan(0.5), flow.mul(T.max(v, f).div(T.max(f, 0.05))), flow));
}

export function channelRough(amp: N, attr: N) {
  if (!channelsLive) return;
  const a = attr.w.mul(255);
  amp.mulAssign(T.select(a.greaterThan(248), T.float(1), T.max(a.div(GAIN_UNIT), 0.4)));
}

export function channelFoam({ attr, cover, top, P, gx, gy, Z, time, nearK }: Record<string, N>) {
  if (!channelsLive) return;
  const f = foams.get(attr).toVar();
  T.If(f.greaterThan(0.02), () => {
    const v = T.uv().toVar(), sp = T.length(v).toVar(), dir = v.div(sp.max(0.02)).toVar();
    const ph = time.div(1.2).toVar(), a = T.fract(ph).toVar(), b = T.fract(ph.add(0.5)).toVar(), w = a.mul(2).sub(1).abs().oneMinus().toVar();
    const move = dir.mul(sp.min(1.2).mul(0.9)).toVar();
    const both = (sc: number) => T.mix(Z.sample(P.xz.sub(move.mul(b.sub(0.5))).mul(sc).add(0.37)).grad(gx.mul(sc), gy.mul(sc)), Z.sample(P.xz.sub(move.mul(a.sub(0.5))).mul(sc)).grad(gx.mul(sc), gy.mul(sc)), w);
    const n1 = both(0.55).toVar(), n2 = both(1.4).toVar();
    const grain = n1.y.mul(0.45).add(n1.z.mul(0.3)).add(n2.z.mul(0.25)).sub(0.48).mul(1.5).add(0.5).toVar();
    const amt = T.smoothstep(f.oneMinus().sub(0.25), f.oneMinus().add(0.4), grain).mul(T.smoothstep(0.03, 0.3, f)).toVar();
    const white = T.vec3(0.56, 0.57, 0.54).mul(n2.z.mul(0.3).add(n1.y.mul(0.3)).add(0.68));
    top.assign(T.mix(top, white, T.smoothstep(0, 0.2, amt)));
    cover.assign(T.max(cover, amt.mul(0.85).mul(nearK.mul(0.4).add(0.6))));
  });
}

export function channelTilt(nW: N, P: N) {
  if (!channelsLive) return;
  const g = T.cross(P.dFdx(), P.dFdy()).toVar(), l = T.length(g).max(1e-12);
  const n = g.div(l).mul(T.select(g.y.lessThan(0), T.float(-1), T.float(1))).toVar();
  const k = T.smoothstep(0.97, 0.85, n.y);
  nW.assign(T.normalize(nW.add(T.vec3(n.x, 0, n.z).mul(k).mul(1.2))));
}
