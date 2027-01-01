
import * as TSL from 'three/tsl';
import { authoredLive } from './water-site.ts';

type N = any;
const T: N = TSL;
const GLOW = T.property('float', 'channelFoam');

function faceOf(P: N): N {
  const g = T.cross(P.dFdx(), P.dFdy()).toVar();
  return g.div(T.length(g).max(1e-12)).mul(T.select(g.y.lessThan(0), T.float(-1), T.float(1))).toVar();
}

export function ultraChannelFoam({ foam, cover, top, P, gx, gy, Z, time, nearK, off, sun }: Record<string, N>) {
  if (!authoredLive) return;
  GLOW.assign(0);
  T.If(foam.greaterThan(0.02), () => {
    const v = T.uv().toVar(), sp = T.length(v).toVar(), dir = T.select(sp.greaterThan(0.02), v.div(sp.max(0.02)), T.vec2(1, 0)).toVar();
    const hold = Z.sample(P.xz.div(17.3).add(T.vec2(0.37, 0.11))).grad(gx.div(17.3), gy.div(17.3)).toVar();
    const patch = T.smoothstep(0.42, 0.68, hold.y.mul(0.7).add(hold.x.mul(0.3)));
    const churn = T.smoothstep(0.58, 0.72, foam).toVar();
    const broken = foam.mul(T.mix(T.float(0.7), patch.mul(1.3).add(0.3), T.smoothstep(0.15, 0.35, foam))).min(0.7);
    const f = T.mix(broken, foam.mul(1.05).min(1), churn).mul(T.mix(0.6, 1, T.smoothstep(0, 0.7, off))).toVar();
    const turn = T.atan(dir.y, dir.x).div(Math.PI / 4).add(8).toVar(), k0 = T.floor(turn).toVar(), mixK = T.smoothstep(0.25, 0.75, turn.sub(k0)).toVar();
    const frame = (k: N) => {
      const ang = k.mul(Math.PI / 4), A = T.vec2(T.cos(ang), T.sin(ang)).toVar(), B = T.vec2(A.y.negate(), A.x).toVar();
      const sg = T.select(T.dot(dir, A).lessThan(0), T.float(-1), T.float(1)).toVar();
      const along = T.dot(P.xz, A).mul(sg).sub(P.y).sub(time.mul(1.1)).toVar(), across = T.dot(P.xz, B).toVar();
      const rot = (g: N) => T.vec2(T.dot(g, B), T.dot(g, A));
      const at = (sx: number, sy: number, o: N, warp: N = T.vec2(0)) => { const sc = T.vec2(sx, sy); return Z.sample(T.vec2(across, along).add(warp).mul(sc).add(o)).grad(rot(gx).mul(sc), rot(gy).mul(sc)); };
      const c = at(0.173, 0.097, T.vec2(0.41, 0.77)).toVar(), warp = c.xy.sub(0.5).mul(T.vec2(0.5, 0.9)).toVar();
      const a = at(0.61, 0.31, T.vec2(0.13, 0.29), warp).toVar(), b = at(0.83, 0.67, T.vec2(0.61, 0.07), warp.mul(0.4)).toVar();
      return T.vec4(a.y.mul(0.65).add(c.y.mul(0.35)), a.z.mul(0.5).add(b.y.mul(0.5)), b.z, b.w);
    };
    const n = T.mix(frame(k0), frame(k0.add(1)), mixK).toVar();
    const grain = n.x.mul(0.45).add(n.y.mul(0.3)).add(n.z.mul(0.25)).sub(0.5).mul(1.6).add(0.5).toVar();
    const lace = T.smoothstep(0.25, 0.75, n.y.mul(0.5).add(n.z.mul(0.3)).add(n.w.mul(0.2))).toVar();
    const threads = T.smoothstep(f.oneMinus().sub(0.2), f.oneMinus().add(0.3), grain).mul(lace.mul(0.55).add(0.45)).mul(T.smoothstep(0.1, 0.45, f).mul(0.4).add(0.6));
    const sheet = T.smoothstep(0.45, 0.8, f).mul(churn).mul(lace.mul(0.2).add(grain.mul(0.2)).add(0.68));
    const amt = T.saturate(T.max(threads, sheet)).mul(T.smoothstep(0.03, 0.2, f)).mul(0.93).mul(nearK.mul(0.4).add(0.6)).toVar();
    const day = T.smoothstep(-0.1, 0.15, sun.y).toVar();
    const clump = T.smoothstep(0.3, 0.7, n.x.mul(0.5).add(n.y.mul(0.3)).add(n.z.mul(0.2)));
    const relief = clump.mul(0.55).add(n.w.mul(0.25)).add(0.55);
    const white = T.mix(T.vec3(0.56, 0.6, 0.6), T.vec3(0.7, 0.71, 0.69), clump).mul(relief).mul(T.mix(0.6, 1, day));
    top.assign(T.mix(top, white, T.smoothstep(0, 0.2, amt)));
    cover.assign(T.max(cover, amt));
    GLOW.assign(amt.mul(day));
  });
}

export function ultraChannelFill({ out, top, irr }: Record<string, N>) {
  if (!authoredLive) return;
  const sky = T.mix(T.vec3(T.luminance(irr)), irr, 0.4);
  out.addAssign(top.mul(sky).mul(GLOW.mul(1.2)));
}

export function ultraChannelTilt({ n, P, authored }: Record<string, N>) {
  if (!authoredLive) return;
  const face = faceOf(P);
  n.assign(T.normalize(n.add(T.vec3(face.x, 0, face.z).mul(T.smoothstep(0.97, 0.85, face.y).mul(authored).mul(1.2)))));
}
